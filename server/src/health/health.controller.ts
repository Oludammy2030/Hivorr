import { Controller, Get, Inject, ServiceUnavailableException } from "@nestjs/common"

import { API_CONFIG, type ApiConfig } from "../config"
import { Audience } from "../common/audience"
import { DatabaseService } from "../db/database.service"

/**
 * Liveness and readiness.
 *
 * `live` says the process is up. `ready` says it can serve: the pool answers and
 * the application schemas hold tables. Reporting ready without touching the
 * database would be a false claim — a process is healthy long before it can do
 * anything useful.
 *
 * The probe reads `information_schema`, which needs no grant of its own and
 * shows exactly the tables this role can see. It deliberately does not read
 * `platform.schema_migrations`: that table belongs to the migration runner and
 * is not granted to the application role, and the deploy pipeline already
 * verifies the migration history. Readiness answers "can I serve?", not "is the
 * history correct?".
 *
 * The query is bounded by a short timeout, so a struggling database fails
 * readiness quickly instead of hanging the check.
 */
const READY_TIMEOUT_MS = 2_000
const APPLICATION_SCHEMAS = "('identity','profile','finance','admin','platform')"

@Controller("health")
@Audience("public")
export class HealthController {
  constructor(
    @Inject(API_CONFIG) private readonly config: ApiConfig,
    @Inject(DatabaseService) private readonly database: DatabaseService,
  ) {}

  @Get()
  live() {
    return {
      status: "ok",
      service: "hivorr-api",
      version: "v1",
      environment: this.config.environment,
      releaseSha: this.config.releaseSha,
      releaseDigest: this.config.releaseDigest,
      time: new Date().toISOString(),
    }
  }

  @Get("live")
  liveness() {
    return this.live()
  }

  @Get("ready")
  async readiness() {
    const base = {
      service: "hivorr-api",
      environment: this.config.environment,
      releaseSha: this.config.releaseSha,
      time: new Date().toISOString(),
    }

    try {
      const result = await this.withTimeout(
        this.database.pool.query<{ tables: number }>(
          `select count(*)::int as tables
             from information_schema.tables
            where table_schema in ${APPLICATION_SCHEMAS}`,
        ),
      )
      if ((result.rows[0]?.tables ?? 0) === 0) {
        throw new ServiceUnavailableException({
          ...base,
          status: "not_ready",
          checks: { configuration: "ok", database: "unavailable" },
        })
      }
      return {
        ...base,
        status: "ready",
        checks: { configuration: "ok", database: "ok" },
      }
    } catch (error) {
      if (error instanceof ServiceUnavailableException) throw error
      throw new ServiceUnavailableException({
        ...base,
        status: "not_ready",
        checks: { configuration: "ok", database: "unavailable" },
      })
    }
  }

  /** A readiness probe must answer, not wait. */
  private async withTimeout<T>(work: Promise<T>): Promise<T> {
    let timer: NodeJS.Timeout | undefined
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject(new Error("readiness check timed out")), READY_TIMEOUT_MS)
    })
    try {
      return await Promise.race([work, timeout])
    } finally {
      if (timer) clearTimeout(timer)
    }
  }
}
