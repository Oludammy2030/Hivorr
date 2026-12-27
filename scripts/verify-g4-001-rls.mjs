#!/usr/bin/env node
// G4-001 direct PostgreSQL runtime RLS probe.
// Connects with the runtime login provided in DATABASE_URL and executes
// allow/deny checks inside a rolled-back transaction. Prints sanitized JSON
// only; never prints connection strings or passwords.
//
// Usage (inside staging API container, as hivorr_api_login):
//   node scripts/verify-g4-001-rls.mjs --mode api --expected-role hivorr_api_login \
//     --buyer-account <uuid> --buyer-user <uuid> --outsider-account <uuid> \
//     --outsider-user <uuid> --order-id <uuid>
// Usage (inside staging worker container, as hivorr_worker_login):
//   node scripts/verify-g4-001-rls.mjs --mode worker --expected-role hivorr_worker_login

import { Client } from "pg"

import { buildProbeClientConfig, evaluateProbeTls } from "./lib/probe-connection.mjs"

const args = process.argv.slice(2)
function flag(name) {
  const index = args.indexOf(name)
  return index >= 0 ? args[index + 1] : undefined
}

const mode = flag("--mode")
const expectedRole = flag("--expected-role")
if (!["api", "worker"].includes(mode) || !expectedRole) {
  console.error("usage: verify-g4-001-rls.mjs --mode api|worker --expected-role <role> [...]")
  process.exit(2)
}
const required =
  mode === "api"
    ? ["--buyer-account", "--buyer-user", "--outsider-account", "--outsider-user", "--order-id"]
    : []
const values = Object.fromEntries(
  required.map((name) => {
    const value = flag(name)
    if (!value) {
      console.error(`missing required argument ${name}`)
      process.exit(2)
    }
    return [name.slice(2), value]
  }),
)

const databaseUrl =
  mode === "worker"
    ? process.env.WORKER_DATABASE_URL || process.env.DATABASE_URL
    : process.env.DATABASE_URL
if (!databaseUrl) {
  console.error(
    mode === "worker"
      ? "WORKER_DATABASE_URL or DATABASE_URL is required"
      : "DATABASE_URL is required",
  )
  process.exit(2)
}

const checks = []
function check(name, pass, detail) {
  checks.push({ name, pass: Boolean(pass), ...(detail ? { detail } : {}) })
}

let probeConnection
try {
  probeConnection = buildProbeClientConfig(databaseUrl, {
    databaseSslCa: process.env.DATABASE_SSL_CA,
  })
} catch (error) {
  console.error(`probe configuration error: ${error?.message ?? error}`)
  process.exit(2)
}
const client = new Client(probeConnection.config)
const caSource = probeConnection.provenance.caSource

async function expectSqlState(name, sql, expectedStates) {
  await client.query("savepoint probe")
  try {
    await client.query(sql)
    check(name, false, "statement unexpectedly succeeded")
  } catch (error) {
    const code = error?.code ?? "unknown"
    check(name, expectedStates.includes(code), `sqlstate=${code}`)
  } finally {
    await client.query("rollback to savepoint probe")
  }
}

async function rowCount(sql, params = []) {
  const result = await client.query(sql, params)
  return result.rowCount ?? 0
}

async function scalarCount(sql, params = []) {
  const result = await client.query(sql, params)
  return Number(result.rows[0]?.count ?? -1)
}

async function timeCheck(name, fn) {
  try {
    await fn()
  } catch (error) {
    check(
      name,
      false,
      `unexpected_error=${error?.code ?? "unknown"}: ${String(error?.message ?? error).slice(0, 120)}`,
    )
  }
}

try {
  await client.connect()

  const tlsStateResult = await client.query(
    "select ssl, version, cipher, bits from pg_stat_ssl where pid = pg_backend_pid()",
  )
  const tlsState = tlsStateResult.rows[0]
  const tlsEvaluation = evaluateProbeTls({
    effectiveSsl: client.connectionParameters?.ssl,
    stream: client.connection?.stream,
    backendSsl: tlsState,
  })
  const certificateVerification = tlsEvaluation.certificateVerification
  const verificationConfigured = tlsEvaluation.verificationConfigured
  const observedTls = tlsEvaluation.observed
  check(
    "connection uses TLS with certificate verification enabled",
    certificateVerification,
    `clientEncrypted=${observedTls.client.encrypted} clientAuthorized=${observedTls.client.authorized} protocol=${observedTls.client.protocol ?? "none"} verification=${verificationConfigured} caSource=${caSource} backendSsl=${observedTls.backend.ssl}`,
  )

  const identity = await client.query(
    `select current_user as current_user, session_user, r.rolsuper, r.rolbypassrls,
            r.rolcanlogin, r.rolcreatedb, r.rolcreaterole, r.rolinherit, r.rolreplication
     from pg_roles r where r.rolname = current_user`,
  )
  const me = identity.rows[0]
  check(
    "connected as expected runtime login",
    me?.current_user === expectedRole,
    `current_user=${me?.current_user ?? "none"}`,
  )
  check("runtime login is not superuser", me?.rolsuper === false)
  check("runtime login has NOBYPASSRLS", me?.rolbypassrls === false)
  check("runtime login cannot create databases", me?.rolcreatedb === false)
  check("runtime login cannot create roles", me?.rolcreaterole === false)
  check("runtime login inherits its expected group role grants", me?.rolinherit === true)
  check("runtime login cannot replicate", me?.rolreplication === false)

  const memberships = await client.query(
    `select r.rolname as role
     from pg_auth_members am join pg_roles r on r.oid = am.roleid join pg_roles m on m.oid = am.member
     where m.rolname = current_user order by 1`,
  )
  check(
    "runtime login has only expected group membership",
    memberships.rows.length === 1 &&
      memberships.rows[0].role === (mode === "api" ? "hivorr_api" : "hivorr_worker"),
    `groups=${memberships.rows.map((row) => row.role).join(",")}`,
  )

  const reverseMemberships = await client.query(
    `select m.rolname as member, am.admin_option, am.inherit_option, am.set_option
     from pg_auth_members am
     join pg_roles r on r.oid = am.roleid
     join pg_roles m on m.oid = am.member
     where r.rolname = current_user
     order by 1`,
  )
  const reverseMembers = reverseMemberships.rows
  const reverseUsable = reverseMembers.filter((row) => row.inherit_option || row.set_option)
  const reverseNonPlatform = reverseMembers.filter(
    (row) => row.member !== "postgres" || row.admin_option !== true,
  )
  check(
    "no role can inherit or SET ROLE to the runtime login",
    reverseUsable.length === 0,
    `members=${reverseMembers.map((row) => row.member).join(",") || "none"}`,
  )
  check(
    "reverse memberships are limited to the platform postgres admin grant",
    reverseNonPlatform.length === 0,
    `members=${reverseMembers.map((row) => row.member).join(",") || "none"}`,
  )

  if (mode === "worker") {
    await timeCheck("worker can execute allowed read-only health function", async () => {
      const healthRows = await client.query("select * from platform.outbox_health()")
      check("worker can execute allowed read-only health function", healthRows.rows.length === 1)
    })
    const allowedPrivileges = await client.query(
      `select has_table_privilege(current_user, 'market.stores', 'SELECT') as stores_select,
              has_table_privilege(current_user, 'platform.outbox', 'INSERT') as outbox_insert,
              has_table_privilege(current_user, 'finance.ledger_accounts', 'SELECT') as ledger_select,
              has_schema_privilege(current_user, 'market', 'CREATE') as market_create`,
    )
    check(
      "worker login has no direct store/ledger SELECT or outbox INSERT or schema CREATE",
      allowedPrivileges.rows[0]?.stores_select === false &&
        allowedPrivileges.rows[0]?.outbox_insert === false &&
        allowedPrivileges.rows[0]?.ledger_select === false &&
        allowedPrivileges.rows[0]?.market_create === false,
    )
  }

  await client.query("begin")

  await expectSqlState(
    "runtime login cannot create tables (DDL denied)",
    "create table market.g4_001_ddl_probe (id int)",
    ["42501"],
  )
  await expectSqlState(
    "runtime login cannot SET ROLE hivorr_migrator",
    "set role hivorr_migrator",
    ["42501"],
  )
  await expectSqlState(
    "runtime login cannot SET ROLE hivorr_breakglass",
    "set role hivorr_breakglass",
    ["42501"],
  )

  if (mode === "api") {
    await expectSqlState("API login cannot SET ROLE hivorr_worker", "set role hivorr_worker", [
      "42501",
    ])

    await client.query("select platform.set_identity_context($1::uuid, $2::uuid)", [
      values["outsider-account"],
      values["outsider-user"],
    ])
    check(
      "outsider context cannot read buyer account",
      (await scalarCount("select count(*)::int as count from identity.accounts where id = $1", [
        values["buyer-account"],
      ])) === 0,
    )
    check(
      "outsider context cannot read buyer user",
      (await scalarCount("select count(*)::int as count from identity.users where id = $1", [
        values["buyer-user"],
      ])) === 0,
    )
    check(
      "outsider context cannot read buyer order",
      (await scalarCount("select count(*)::int as count from market.orders where id = $1", [
        values["order-id"],
      ])) === 0,
    )
    check(
      "outsider context cannot update buyer order (0 rows)",
      (await rowCount("update market.orders set status = status where id = $1", [
        values["order-id"],
      ])) === 0,
    )
    await expectSqlState(
      "outsider context cannot insert cart for buyer (RLS with check)",
      `insert into market.carts (buyer_account_id) values ('${values["buyer-account"]}'::uuid)`,
      ["42501"],
    )

    await client.query("select platform.set_identity_context($1::uuid, $2::uuid)", [
      values["buyer-account"],
      values["buyer-user"],
    ])
    check(
      "buyer context can read own account",
      (await scalarCount("select count(*)::int as count from identity.accounts where id = $1", [
        values["buyer-account"],
      ])) === 1,
    )
    check(
      "buyer context can read own user",
      (await scalarCount("select count(*)::int as count from identity.users where id = $1", [
        values["buyer-user"],
      ])) === 1,
    )
    check(
      "buyer context can read own order",
      (await scalarCount("select count(*)::int as count from market.orders where id = $1", [
        values["order-id"],
      ])) === 1,
    )

    await client.query("select platform.set_identity_context(null::uuid, null::uuid)")
    check(
      "unset identity context fails closed on identity.accounts",
      (await scalarCount("select count(*)::int as count from identity.accounts")) === 0,
    )
    check(
      "unset identity context fails closed on market.orders",
      (await scalarCount("select count(*)::int as count from market.orders")) === 0,
    )

    const workerHealth = await client.query(
      "select has_function_privilege(current_user, 'platform.outbox_health()', 'EXECUTE') as allowed",
    )
    check(
      "API login cannot execute worker-only outbox health function",
      workerHealth.rows[0]?.allowed === false,
    )
  } else {
    await expectSqlState("worker login cannot SET ROLE hivorr_api", "set role hivorr_api", [
      "42501",
    ])
    await expectSqlState(
      "worker direct table read on identity.accounts denied by privilege",
      "select count(*)::int from identity.accounts",
      ["42501"],
    )
  }

  await client.query("rollback")
  const failed = checks.filter((item) => !item.pass)
  console.log(
    JSON.stringify(
      {
        capturedAt: new Date().toISOString(),
        mode,
        expectedRole,
        tls: {
          certificateVerification,
          effectiveSslRejectUnauthorized: verificationConfigured,
          caSource,
          observed: observedTls,
        },
        reverseMemberships: reverseMembers.map((row) => ({
          member: row.member,
          adminOption: row.admin_option,
          inheritOption: row.inherit_option,
          setOption: row.set_option,
        })),
        checks,
        failed: failed.length,
        pass: checks.length - failed.length,
      },
      null,
      2,
    ),
  )
  process.exit(failed.length === 0 ? 0 : 1)
} catch (error) {
  console.error(
    "probe runtime error:",
    String(error?.message ?? error).replace(/postgres(?:ql)?:\/\/[^\s]+/g, "[redacted]"),
  )
  await client.query("rollback").catch(() => {})
  process.exit(1)
} finally {
  await client.end().catch(() => {})
}
