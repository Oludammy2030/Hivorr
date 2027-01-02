import "reflect-metadata"

import { Readable } from "node:stream"

import fastifyCookie from "@fastify/cookie"
import { NestFactory } from "@nestjs/core"
import { FastifyAdapter, type NestFastifyApplication } from "@nestjs/platform-fastify"

import { AppModule } from "./app.module"
import { resolveCorrelationId } from "./common/correlation"
import { createLogger } from "./common/logger"
import { setRateLimitStore } from "./common/rate-limiter"
import { loadConfig, type ApiConfig } from "./config"
import { DatabaseService } from "./db/database.service"
import { PostgresRateLimitStore } from "./db/rate-limit-store"

export interface CreatedApplication {
  readonly app: NestFastifyApplication
  readonly config: ApiConfig
}

export async function createApplication(
  config: ApiConfig = loadConfig(),
): Promise<CreatedApplication> {
  const adapter = new FastifyAdapter({
    trustProxy: config.trustProxy,
    bodyLimit: 1_048_576,
    requestTimeout: 15_000,
  })

  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule.register(config),
    adapter,
    { logger: config.logLevel === "silent" ? false : ["error", "warn"] },
  )

  await app.register(fastifyCookie)
  app.setGlobalPrefix("v1")

  if (config.corsAllowedOrigins.length > 0) {
    app.enableCors({
      origin: [...config.corsAllowedOrigins],
      credentials: true,
    })
  }

  // Shared rate-limit store (EP-02 M-02): every API instance consumes the same
  // Postgres-backed fixed windows. Direct controller unit tests that bypass
  // createApplication keep the bounded in-memory implementation.
  const database = app.get(DatabaseService)
  setRateLimitStore(new PostgresRateLimitStore(database.pool))

  const instance = app.getHttpAdapter().getInstance()
  instance.addHook("onClose", (_instance, done) => {
    setRateLimitStore(null)
    done()
  })
  instance.addHook("preParsing", (request, _reply, payload, done) => {
    const chunks: Buffer[] = []
    payload.on("data", (chunk: Buffer | string) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
    })
    payload.on("error", (error) => done(error, undefined))
    payload.on("end", () => {
      const rawBody = Buffer.concat(chunks)
      ;(request as typeof request & { rawBody?: Buffer }).rawBody = rawBody
      done(null, Readable.from(rawBody))
    })
  })
  instance.addHook("onRequest", (request, reply, done) => {
    const header = request.headers["x-correlation-id"]
    const candidate = Array.isArray(header) ? header[0] : header
    const correlationId = resolveCorrelationId(candidate)
    reply.header("x-correlation-id", correlationId)
    ;(request as typeof request & { correlationId: string }).correlationId = correlationId
    done()
  })

  const requestLogger = createLogger({
    service: "hivorr-api",
    environment: config.environment,
    level: config.logLevel,
  })
  instance.addHook("onResponse", (request, reply, done) => {
    const route = (request.url ?? "").split("?")[0]
    if (!route.startsWith("/v1/health")) {
      requestLogger.info("http.request", {
        method: request.method,
        route,
        statusCode: reply.statusCode,
        durationMs: Math.round(reply.elapsedTime),
        correlationId: (request as typeof request & { correlationId?: string }).correlationId,
      })
    }
    done()
  })

  app.enableShutdownHooks()
  return { app, config }
}
