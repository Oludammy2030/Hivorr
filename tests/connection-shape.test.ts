import { describe, expect, it } from "vitest"

import { describeConnectionShape } from "../scripts/lib/connection-shape.mjs"

const password = "S3NT1NEL-PW-DO-NOT-ECHO"

/** No field may ever contain the password, the database name or the raw value. */
function expectNoSecretLeak(shape, secrets: string[]) {
  const rendered = [
    shape.host,
    shape.port,
    shape.role,
    shape.finding,
    shape.form,
    shape.strictParse,
  ]
    .filter((value) => typeof value === "string")
    .join(" ")
  for (const secret of secrets) expect(rendered).not.toContain(secret)
}

describe("connection shape reporting", () => {
  it("reports the host, port and role of a well-formed pooler URL", () => {
    const shape = describeConnectionShape(
      `postgresql://hivorr_api_login:${password}@aws-1-eu-west-3.pooler.supabase.com:5432/postgres`,
    )
    expect(shape).toMatchObject({
      strictParse: "accepted",
      form: "url",
      host: "aws-1-eu-west-3.pooler.supabase.com",
      port: "5432",
      role: "hivorr_api_login",
      finding: null,
    })
    expectNoSecretLeak(shape, [password, "postgres"])
  })

  it("flags an invalid percent escape even though the strict parser tolerates it", () => {
    const shape = describeConnectionShape(
      `postgresql://hivorr_api_login:${password}@aws-1-eu-west-3%zz.pooler.supabase.com:5432/postgres`,
    )
    expect(shape.strictParse).toBe("accepted")
    expect(shape.invalidPercentEscape).toBe(true)
    expect(shape.form).toBe("url")
    expect(shape.host).toContain("aws-1-eu-west-3")
    expect(shape.role).toBe("hivorr_api_login")
    expectNoSecretLeak(shape, [password])
  })

  it("reports the driver's view when a strict parser rejects whitespace in the host", () => {
    const shape = describeConnectionShape(
      `postgresql://hivorr_api_login:${password}@aws-1 eu-west-3.pooler.supabase.com:5432/postgres`,
    )
    expect(shape.strictParse).toBe("rejected")
    expect(shape.whitespace).toBe(true)
    expect(shape.form).toBe("url")
    expect(shape.host).toContain("aws-1")
    expect(shape.finding).toContain("driver accepts")
    expectNoSecretLeak(shape, [password])
  })

  it("says a value with no scheme is not a connection string, without echoing it", () => {
    const shape = describeConnectionShape(
      `host=aws-1-eu-west-3.pooler.supabase.com user=hivorr_api_login password=${password}`,
    )
    expect(shape).toMatchObject({
      claimsUrl: false,
      form: "not-a-connection-string",
      host: null,
      role: null,
    })
    expect(shape.finding).toContain("no scheme")
    expectNoSecretLeak(shape, [password, "hivorr_api_login"])
  })

  it("treats a value wrapped in an env assignment as not a connection string", () => {
    const shape = describeConnectionShape(
      `DATABASE_URL=postgresql://hivorr_api_login:${password}@aws-1-eu-west-3.pooler.supabase.com:5432/postgres`,
    )
    expect(shape.claimsUrl).toBe(false)
    expect(shape.form).toBe("not-a-connection-string")
    expect(shape.host).toBeNull()
    expectNoSecretLeak(shape, [password])
  })

  it("accepts a trailing newline the strict parser strips, and reports it", () => {
    const shape = describeConnectionShape(
      `postgresql://hivorr_api_login:${password}@aws-1-eu-west-3.pooler.supabase.com:5432/postgres\n`,
    )
    expect(shape.strictParse).toBe("accepted")
    expect(shape.whitespace).toBe(true)
    expect(shape.host).toBe("aws-1-eu-west-3.pooler.supabase.com")
    expectNoSecretLeak(shape, [password])
  })

  it("explains a role the policy cannot decode instead of reporting a clean shape", () => {
    const shape = describeConnectionShape(
      `postgresql://hivorr_api%_login:${password}@aws-1-eu-west-3.pooler.supabase.com:5432/postgres`,
    )
    expect(shape.form).toBe("url")
    expect(shape.role).toBe("hivorr_api%_login")
    expect(shape.finding).toContain("not valid UTF-8")
    expectNoSecretLeak(shape, [password])
  })

  it("says a value neither parser accepts is unparseable, not a wrong project", () => {
    const shape = describeConnectionShape(
      `postgresql://hivorr_api_login:FAKE#${password}@aws-1-eu-west-3.pooler.supabase.com:5432/postgres`,
    )
    expect(shape.claimsUrl).toBe(true)
    expect(shape.form).toBe("unparseable")
    expect(shape.host).toBeNull()
    expect(shape.finding).toContain("cannot parse")
    expectNoSecretLeak(shape, [password])
  })

  it("describes an absent value without pretending it is a credential", () => {
    expect(describeConnectionShape(undefined)).toMatchObject({
      length: 0,
      claimsUrl: false,
      form: "not-a-connection-string",
    })
  })
})
