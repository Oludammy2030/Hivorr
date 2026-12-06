import { connect, type Socket } from "node:net"

import {
  type MalwareScanner,
  type ScanInput,
  type ScanOutcome,
  TerminalScanError,
  TransientScanError,
} from "./types"

/**
 * ClamAV adapter (EP-02-012), speaking clamd's INSTREAM protocol.
 *
 * INSTREAM is a length-prefixed stream: `zINSTREAM\0`, then each chunk as a
 * 4-byte big-endian length followed by the bytes, then a zero length. clamd
 * answers with a single NUL-terminated line: `stream: OK`,
 * `stream: <signature> FOUND`, or an error.
 *
 * The document never leaves the network: the worker streams it from private
 * storage straight into clamd.
 */

const COMMAND = Buffer.from("zINSTREAM\0", "utf8")
const TERMINATOR = Buffer.alloc(4)
const MAX_RESPONSE_BYTES = 4_096
const NUL = 0

export interface ClamAvOptions {
  readonly host: string
  readonly port: number
  readonly timeoutMs: number
}

export interface ClamAvDependencies {
  readonly connectImpl?: typeof connect
}

function lengthPrefix(length: number): Buffer {
  const prefix = Buffer.alloc(4)
  prefix.writeUInt32BE(length, 0)
  return prefix
}

function writeAll(socket: Socket, buffer: Buffer): Promise<void> {
  return new Promise((resolve, reject) => {
    const onError = (error: Error): void => reject(error)
    socket.once("error", onError)
    const flushed = socket.write(buffer, () => {
      socket.off("error", onError)
      resolve()
    })
    if (!flushed) {
      socket.once("drain", () => undefined)
    }
  })
}

/** `stream: OK`, `stream: <signature> FOUND`, or an unrecognised answer. */
export function parseClamAvResponse(raw: string): ScanOutcome {
  const text = raw.replace(/\0[\s\S]*$/, "").trim()
  if (/^stream: OK$/i.test(text)) return { kind: "clean", detail: "stream: OK" }

  const found = /^stream: (.+) FOUND$/i.exec(text)
  if (found) return { kind: "infected", detail: found[1].slice(0, 200) }

  return { kind: "error", detail: text.slice(0, 200) || "empty scanner response" }
}

export class ClamAvScanner implements MalwareScanner {
  readonly provider = "clamav"
  readonly configured = true

  private readonly connectImpl: typeof connect

  constructor(
    private readonly options: ClamAvOptions,
    dependencies: ClamAvDependencies = {},
  ) {
    this.connectImpl = dependencies.connectImpl ?? connect
  }

  async scan(input: ScanInput): Promise<ScanOutcome> {
    return new Promise<ScanOutcome>((resolve, reject) => {
      const socket = this.connectImpl({
        host: this.options.host,
        port: this.options.port,
      })
      socket.setTimeout(this.options.timeoutMs)

      let settled = false
      let response = Buffer.alloc(0)

      const settle = (): boolean => {
        if (settled) return false
        settled = true
        socket.destroy()
        return true
      }
      const fail = (error: Error): void => {
        if (settle()) reject(error)
      }
      const succeed = (outcome: ScanOutcome): void => {
        if (settle()) resolve(outcome)
      }

      socket.on("error", (error: Error) => {
        fail(new TransientScanError(`ClamAV connection failed: ${error.message}`))
      })
      socket.on("timeout", () => {
        fail(new TransientScanError(`ClamAV did not answer within ${this.options.timeoutMs} ms`))
      })
      socket.on("data", (chunk: Buffer) => {
        response = Buffer.concat([response, chunk])
        if (response.length > MAX_RESPONSE_BYTES) {
          succeed({ kind: "error", detail: "scanner response was too long" })
          return
        }
        if (response.includes(NUL)) succeed(parseClamAvResponse(response.toString("utf8")))
      })

      socket.on("connect", () => {
        void (async () => {
          try {
            await writeAll(socket, COMMAND)
            let total = 0
            for await (const chunk of input.stream) {
              total += chunk.byteLength
              if (total > input.maxBytes) {
                throw new TerminalScanError(
                  `the object is larger than its declared ${input.maxBytes} bytes`,
                )
              }
              await writeAll(socket, lengthPrefix(chunk.byteLength))
              await writeAll(socket, Buffer.from(chunk))
            }
            await writeAll(socket, TERMINATOR)
          } catch (error) {
            if (error instanceof TerminalScanError) {
              fail(error)
              return
            }
            fail(
              new TransientScanError(
                error instanceof Error ? error.message : "the object stream failed",
              ),
            )
          }
        })()
      })
    })
  }
}
