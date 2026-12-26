import type { OpenApiDocument, OpenApiOperation, OpenApiParameter } from "./types"

const METHODS = ["get", "post", "put", "patch", "delete"] as const

const STREAM_HELPER = String.raw`  function compactHeaders(headers?: Record<string, string | undefined>): Record<string, string> {
    const result: Record<string, string> = {}
    for (const [key, value] of Object.entries(headers ?? {})) {
      if (value !== undefined && value !== "") result[key] = value
    }
    return result
  }

  async function* streamEvents<T>(
    path: string,
    headers?: Record<string, string | undefined>,
  ): AsyncGenerator<T, void, void> {
    const requestHeaders = compactHeaders(headers)
    const response = await fetchImpl(baseUrl + path, {
      method: "GET",
      credentials,
      headers: Object.keys(requestHeaders).length > 0 ? requestHeaders : undefined,
    })
    if (!response.ok || !response.body) {
      const text = await response.text()
      let parsed: unknown
      if (text) {
        try {
          parsed = JSON.parse(text)
        } catch {
          parsed = undefined
        }
      }
      const envelope = parsed as ApiErrorBody | undefined
      const message =
        envelope?.error?.message ??
        "Hivorr API request failed with status " + response.status
      throw new ApiClientError(response.status, {
        error: {
          code: envelope?.error?.code ?? "INTERNAL_ERROR",
          message,
          ...(envelope?.error?.correlationId
            ? { correlationId: envelope.error.correlationId }
            : {}),
        },
      })
    }
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ""
    try {
      while (true) {
        const chunk = await reader.read()
        if (chunk.done) break
        buffer += decoder.decode(chunk.value, { stream: true })
        let boundary = buffer.indexOf("\n\n")
        while (boundary !== -1) {
          const frame = buffer.slice(0, boundary)
          buffer = buffer.slice(boundary + 2)
          boundary = buffer.indexOf("\n\n")
          let eventName = "message"
          const dataLines: string[] = []
          for (const rawLine of frame.split("\n")) {
            const line = rawLine.endsWith("\r") ? rawLine.slice(0, -1) : rawLine
            if (line.length === 0 || line.startsWith(":")) continue
            const colon = line.indexOf(":")
            const field = colon === -1 ? line : line.slice(0, colon)
            const rawValue = colon === -1 ? "" : line.slice(colon + 1)
            const value = rawValue.startsWith(" ") ? rawValue.slice(1) : rawValue
            if (field === "event") eventName = value
            else if (field === "data") dataLines.push(value)
          }
          if (dataLines.length === 0) continue
          if (eventName === "tracking") {
            yield JSON.parse(dataLines.join("\n")) as T
          } else if (eventName === "error") {
            let parsed: unknown
            try {
              parsed = JSON.parse(dataLines.join("\n"))
            } catch {
              parsed = undefined
            }
            const envelope = parsed as ApiErrorBody | undefined
            throw new ApiClientError(
              500,
              envelope ?? {
                error: {
                  code: "INTERNAL_ERROR",
                  message: "The tracking stream ended with an error.",
                },
              },
            )
          }
        }
      }
    } finally {
      await reader.cancel().catch(() => undefined)
      reader.releaseLock()
    }
  }`

function pascal(value: string): string {
  return value.length > 0 ? `${value[0]?.toUpperCase()}${value.slice(1)}` : value
}

/**
 * Convert the JSON Schema subset this contract uses into a TypeScript type.
 * It covers objects, arrays, enums, unions, literals and nullables; a `$ref`
 * is not produced because the generator inlines every schema.
 */
function tsType(schema: unknown): string {
  if (!schema || typeof schema !== "object") return "unknown"
  const value = schema as Record<string, unknown>

  if (value.const !== undefined) return JSON.stringify(value.const)
  if (Array.isArray(value.enum)) {
    return value.enum.map((entry) => JSON.stringify(entry)).join(" | ") || "never"
  }
  if (Array.isArray(value.anyOf)) {
    return value.anyOf.map(tsType).join(" | ")
  }
  if (Array.isArray(value.oneOf)) {
    return value.oneOf.map(tsType).join(" | ")
  }
  if (Array.isArray(value.allOf)) {
    return value.allOf.map(tsType).join(" & ")
  }

  const type = value.type
  if (Array.isArray(type)) {
    return type.map((entry) => tsType({ ...value, type: entry })).join(" | ")
  }

  switch (type) {
    case "string":
      return "string"
    case "integer":
    case "number":
      return "number"
    case "boolean":
      return "boolean"
    case "null":
      return "null"
    case "array":
      return `(${tsType(value.items)})[]`
    case "object":
      return objectType(value)
    default:
      return "unknown"
  }
}

function objectType(schema: Record<string, unknown>): string {
  const properties =
    schema.properties && typeof schema.properties === "object"
      ? (schema.properties as Record<string, unknown>)
      : {}
  const required = new Set(Array.isArray(schema.required) ? (schema.required as string[]) : [])

  const fields = Object.entries(properties).map(([name, property]) => {
    const optional = required.has(name) ? "" : "?"
    return `${JSON.stringify(name)}${optional}: ${tsType(property)}`
  })

  if (schema.additionalProperties && typeof schema.additionalProperties === "object") {
    fields.push(`[key: string]: ${tsType(schema.additionalProperties)}`)
  }

  return fields.length > 0 ? `{ ${fields.join("; ")} }` : "Record<string, unknown>"
}

function responseStatuses(operation: OpenApiOperation): number[] {
  const statuses = Object.keys(operation.responses).filter((status) => status.startsWith("2"))
  for (const expected of operation["x-hivorr-expected"] ?? []) {
    const key = String(expected)
    if (!statuses.includes(key)) statuses.push(key)
  }
  return statuses.map(Number)
}

function eventStreamSchema(operation: OpenApiOperation): unknown | undefined {
  for (const status of responseStatuses(operation)) {
    const schema = operation.responses[String(status)]?.content?.["text/event-stream"]?.schema
    if (schema !== undefined) return schema
  }
  return undefined
}

function responseType(operation: OpenApiOperation): string {
  const streamSchema = eventStreamSchema(operation)
  if (streamSchema !== undefined) {
    return `AsyncIterable<${tsType(streamSchema)}>`
  }
  const types = responseStatuses(operation)
    .map((status) => operation.responses[String(status)]?.content?.["application/json"]?.schema)
    .filter((schema): schema is unknown => schema !== undefined)
    .map(tsType)

  const unique = [...new Set(types)]
  if (unique.length === 0) return "void"
  return unique.join(" | ")
}

function requestType(operation: OpenApiOperation): string | undefined {
  const schema = operation.requestBody?.content?.["application/json"]?.schema
  return schema === undefined ? undefined : tsType(schema)
}

function pathExpression(
  path: string,
  pathParameters: readonly OpenApiParameter[],
  queryParameters: readonly OpenApiParameter[],
): string {
  if (pathParameters.length === 0 && queryParameters.length === 0) return JSON.stringify(path)
  const expression = path.replace(
    /\{([^}]+)\}/g,
    (_match, name: string) => `\${encodeURIComponent(params.${name})}`,
  )
  const query = queryParameters.length > 0 ? `\${queryString(query)}` : ""
  return `\`${expression}${query}\``
}

/**
 * Generate the typed client from the document. The output is deterministic and
 * committed; `tests/openapi-contract.test.ts` fails when it drifts.
 */
export function buildClient(document: OpenApiDocument): string {
  const aliases: string[] = []
  const methods: string[] = []

  for (const [path, pathItem] of Object.entries(document.paths)) {
    for (const method of METHODS) {
      const operation = pathItem[method]
      if (!operation) continue

      const name = pascal(operation.operationId)
      const request = requestType(operation)
      if (request) {
        aliases.push(`export type ${name}Request = ${request}`)
      }
      aliases.push(`export type ${name}Response = ${responseType(operation)}`)

      const pathParameters = (operation.parameters ?? []).filter(
        (parameter) => parameter.in === "path",
      )
      const queryParameters = (operation.parameters ?? []).filter(
        (parameter) => parameter.in === "query",
      )
      const headerParameters = (operation.parameters ?? []).filter(
        (parameter) => parameter.in === "header",
      )
      const args: string[] = []
      if (pathParameters.length > 0) {
        args.push(
          `params: { ${pathParameters.map((parameter) => `${parameter.name}: string`).join("; ")} }`,
        )
      }
      if (queryParameters.length > 0) {
        // A required query parameter makes the whole argument required;
        // every field is a string because that is what a query string carries.
        const required = queryParameters.some((parameter) => parameter.required)
        const fields = queryParameters
          .map((parameter) => `${parameter.name}${parameter.required ? "" : "?"}: string`)
          .join("; ")
        args.push(`query${required ? "" : "?"}: { ${fields} }`)
      }
      if (request) {
        const optional = operation.requestBody?.required === false
        args.push(`input${optional ? "?" : ""}: ${name}Request`)
      }
      if (headerParameters.length > 0) {
        const headerRequired = headerParameters.some((parameter) => parameter.required === true)
        const fields = headerParameters
          .map(
            (parameter) =>
              `${JSON.stringify(parameter.name)}${parameter.required ? "" : "?"}: string`,
          )
          .join("; ")
        args.push(`headers${headerRequired ? "" : "?"}: { ${fields} }`)
      }

      const streamSchema = eventStreamSchema(operation)
      if (streamSchema !== undefined) {
        methods.push(
          [
            `    ${operation.operationId}: (${args.join(", ")}) =>`,
            `      streamEvents<${tsType(streamSchema)}>(`,
            `        ${pathExpression(path, pathParameters, queryParameters)},`,
            `        ${headerParameters.length > 0 ? "headers" : "undefined"},`,
            `      ),`,
          ].join("\n"),
        )
        continue
      }

      const statuses = responseStatuses(operation).join(", ")
      methods.push(
        [
          `    ${operation.operationId}: (${args.join(", ")}) =>`,
          `      request<${name}Response>(`,
          `        "${method.toUpperCase()}",`,
          `        ${pathExpression(path, pathParameters, queryParameters)},`,
          `        ${request ? "input" : "undefined"},`,
          `        [${statuses}],`,
          ...(headerParameters.length > 0 ? ["        headers,"] : []),
          `      ),`,
        ].join("\n"),
      )
    }
  }

  return [
    "// AUTO-GENERATED from openapi/openapi.json by server/src/openapi/client.ts.",
    "// Do not edit by hand. Run `pnpm openapi:generate`.",
    "",
    "export interface ApiErrorBody {",
    "  error: {",
    "    code: string",
    "    message: string",
    "    correlationId?: string",
    "  }",
    "}",
    "",
    "export class ApiClientError extends Error {",
    "  readonly status: number",
    "  readonly code: string",
    "  readonly correlationId?: string",
    "",
    "  constructor(status: number, body: ApiErrorBody) {",
    "    super(body.error.message)",
    '    this.name = "ApiClientError"',
    "    this.status = status",
    "    this.code = body.error.code",
    "    if (body.error.correlationId) this.correlationId = body.error.correlationId",
    "  }",
    "}",
    "",
    "export interface HivorrClientOptions {",
    "  readonly baseUrl: string",
    "  readonly fetch?: typeof globalThis.fetch",
    "  readonly credentials?: RequestCredentials",
    "}",
    "",
    'type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE"',
    "",
    "function queryString(values: Record<string, string | undefined> | undefined): string {",
    '  if (values === undefined) return ""',
    "  const parts: string[] = []",
    "  for (const [key, value] of Object.entries(values)) {",
    '    if (value !== undefined && value !== "") {',
    "      parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(value)}`)",
    "    }",
    "  }",
    '  return parts.length === 0 ? "" : `?${parts.join("&")}`',
    "}",
    "",
    ...aliases.flatMap((alias) => [alias, ""]),
    "export function createHivorrClient(options: HivorrClientOptions) {",
    "  const fetchImpl = options.fetch ?? globalThis.fetch",
    '  const baseUrl = options.baseUrl.replace(/\\/+$/, "")',
    '  const credentials = options.credentials ?? "include"',
    "",
    "  async function request<T>(",
    "    method: HttpMethod,",
    "    path: string,",
    "    body: unknown,",
    "    expected: readonly number[],",
    "    headers?: Record<string, string | undefined>,",
    "  ): Promise<T> {",
    "    const requestHeaders: Record<string, string> = {",
    '      ...(body === undefined ? {} : { "content-type": "application/json" }),',
    "      ...compactHeaders(headers),",
    "    }",
    "    const response = await fetchImpl(`${baseUrl}${path}`, {",
    "      method,",
    "      credentials,",
    "      headers: Object.keys(requestHeaders).length > 0 ? requestHeaders : undefined,",
    "      ...(body === undefined ? {} : { body: JSON.stringify(body) }),",
    "    })",
    "",
    "    const text = await response.text()",
    "    let parsed: unknown",
    "    if (text) {",
    "      try {",
    "        parsed = JSON.parse(text)",
    "      } catch {",
    "        parsed = undefined",
    "      }",
    "    }",
    "",
    "    if (!response.ok && !expected.includes(response.status)) {",
    "      const envelope = parsed as ApiErrorBody | undefined",
    "      const message =",
    "        envelope?.error?.message ??",
    "        `Hivorr API request failed with status ${response.status}`",
    "      throw new ApiClientError(response.status, {",
    "        error: {",
    '          code: envelope?.error?.code ?? "INTERNAL_ERROR",',
    "          message,",
    "          ...(envelope?.error?.correlationId",
    "            ? { correlationId: envelope.error.correlationId }",
    "            : {}),",
    "        },",
    "      })",
    "    }",
    "",
    "    return parsed as T",
    "  }",
    "",
    ...STREAM_HELPER.split("\n"),
    "",
    "  return {",
    ...methods,
    "  }",
    "}",
    "",
  ].join("\n")
}
