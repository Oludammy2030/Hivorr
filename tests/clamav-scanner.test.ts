import { createServer, type Server, type Socket } from "node:net"

import { afterEach, describe, expect, it } from "vitest"

import {
  ClamAvScanner,
  parseClamAvResponse,
  TerminalScanError,
  TransientScanError,
} from "../server/src/integrations/scanner"

/**
 * The fake speaks clamd's INSTREAM protocol for real, over a socket, so the
 * adapter is tested against the wire format rather than a mock of itself.
 */
interface FakeClamd {
  readonly port: number
  readonly received: () => Buffer
  readonly connections: () => number
  readonly close: () => Promise<void>
}

function startClamd(options: { reply?: string; silent?: boolean }): Promise<FakeClamd> {
  return new Promise((resolve, reject) => {
    let received = Buffer.alloc(0)
    let connections = 0

    const server: Server = createServer((socket: Socket) => {
      connections += 1
      let buffer = Buffer.alloc(0)
      let inStream = false

      socket.on("error", () => undefined)
      socket.on("data", (chunk: Buffer) => {
        buffer = Buffer.concat([buffer, chunk])

        if (!inStream) {
          const end = buffer.indexOf(0)
          if (end === -1) return
          if (buffer.subarray(0, end).toString("utf8") !== "zINSTREAM") {
            socket.destroy()
            return
          }
          buffer = buffer.subarray(end + 1)
          inStream = true
        }

        for (;;) {
          if (buffer.length < 4) return
          const length = buffer.readUInt32BE(0)
          if (length === 0) {
            buffer = buffer.subarray(4)
            if (!options.silent) socket.end(`${options.reply ?? "stream: OK"}\0`)
            return
          }
          if (buffer.length < 4 + length) return
          received = Buffer.concat([received, buffer.subarray(4, 4 + length)])
          buffer = buffer.subarray(4 + length)
        }
      })
    })

    server.on("error", reject)
    server.listen(0, "127.0.0.1", () => {
      const address = server.address()
      if (!address || typeof address === "string") {
        reject(new Error("no port"))
        return
      }
      resolve({
        port: address.port,
        received: () => received,
        connections: () => connections,
        close: () =>
          new Promise<void>((done) => {
            server.close(() => done())
          }),
      })
    })
  })
}

function scanner(port: number, timeoutMs = 2_000): ClamAvScanner {
  return new ClamAvScanner({ host: "127.0.0.1", port, timeoutMs })
}

async function* bytes(...parts: (string | Uint8Array)[]): AsyncGenerator<Uint8Array> {
  for (const part of parts) yield typeof part === "string" ? Buffer.from(part) : part
}

const open: FakeClamd[] = []

afterEach(async () => {
  await Promise.all(open.splice(0).map((fake) => fake.close()))
})

async function clamd(options: Parameters<typeof startClamd>[0]): Promise<FakeClamd> {
  const fake = await startClamd(options)
  open.push(fake)
  return fake
}

describe("clamd INSTREAM", () => {
  it("reports a clean stream and sends the bytes intact", async () => {
    const fake = await clamd({ reply: "stream: OK" })

    const outcome = await scanner(fake.port).scan({
      stream: bytes("%PDF-1.7", "\n", "body"),
      maxBytes: 1_024,
    })

    expect(outcome).toEqual({ kind: "clean", detail: "stream: OK" })
    expect(fake.received().toString("utf8")).toBe("%PDF-1.7\nbody")
  })

  it("reports the signature that matched", async () => {
    const fake = await clamd({ reply: "stream: Eicar-Test-Signature FOUND" })

    const outcome = await scanner(fake.port).scan({
      stream: bytes("X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR"),
      maxBytes: 1_024,
    })

    expect(outcome).toEqual({ kind: "infected", detail: "Eicar-Test-Signature" })
  })

  it("treats an engine error as a verdict, not a crash", async () => {
    const fake = await clamd({ reply: "stream: INSTREAM size limit exceeded. ERROR" })

    const outcome = await scanner(fake.port).scan({
      stream: bytes("data"),
      maxBytes: 1_024,
    })

    expect(outcome).toEqual({
      kind: "error",
      detail: "stream: INSTREAM size limit exceeded. ERROR",
    })
  })

  it("refuses a stream bigger than the declared size", async () => {
    const fake = await clamd({ reply: "stream: OK" })

    await expect(
      scanner(fake.port).scan({
        stream: bytes("12345678"),
        maxBytes: 4,
      }),
    ).rejects.toBeInstanceOf(TerminalScanError)
    expect(fake.received()).toHaveLength(0)
  })

  it("times out as transient when the engine never answers", async () => {
    const fake = await clamd({ silent: true })

    await expect(
      scanner(fake.port, 100).scan({ stream: bytes("data"), maxBytes: 1_024 }),
    ).rejects.toBeInstanceOf(TransientScanError)
  })

  it("fails transient when nothing is listening", async () => {
    const fake = await clamd({ reply: "stream: OK" })
    const port = fake.port
    await fake.close()
    open.pop()

    await expect(
      scanner(port, 500).scan({ stream: bytes("data"), maxBytes: 1_024 }),
    ).rejects.toBeInstanceOf(TransientScanError)
  })

  it("survives a stream that throws midway without deciding clean", async () => {
    const fake = await clamd({ reply: "stream: OK" })

    async function* broken(): AsyncGenerator<Uint8Array> {
      yield Buffer.from("partial")
      throw new Error("R2 dropped the connection")
    }

    await expect(
      scanner(fake.port).scan({ stream: broken(), maxBytes: 1_024 }),
    ).rejects.toBeInstanceOf(TransientScanError)
    // The socket is torn down, never terminated with a zero length, so clamd
    // sees an incomplete stream and volunteers no verdict.
    expect(fake.received().toString("utf8")).not.toContain("partial")
  })
})

describe("clamd response parsing", () => {
  it("reads a NUL-terminated reply", () => {
    expect(parseClamAvResponse("stream: OK\0")).toEqual({
      kind: "clean",
      detail: "stream: OK",
    })
  })

  it("keeps only the signature for an infection", () => {
    expect(parseClamAvResponse("stream: Win.Test.EICAR_HDB-1 FOUND\0")).toEqual({
      kind: "infected",
      detail: "Win.Test.EICAR_HDB-1",
    })
  })

  it("does not mistake an unknown reply for clean", () => {
    const outcome = parseClamAvResponse("stream: something new\0")
    expect(outcome.kind).toBe("error")
  })
})
