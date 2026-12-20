#!/usr/bin/env node
// Apply every migration to a temporary database, assert the foundation, and
// drop the database. This proves the SQL is self-contained and repeatable.
//
// Local default: the fresh Supabase container on 127.0.0.1:54322.
// CI: set DATABASE_URL to the postgres service.

import { readdirSync, readFileSync } from "node:fs"
import path from "node:path"

import { Client } from "pg"

const baseUrl = process.env.DATABASE_URL ?? "postgres://postgres:postgres@127.0.0.1:54322/postgres"
const migrationsDirectory = path.join(process.cwd(), "supabase", "migrations")
const databaseName = `hivorr_migration_test_${Date.now()}`
const admin = new Client({ connectionString: baseUrl })
let testClient

function assert(condition, message) {
  if (!condition) throw new Error(`database assertion failed: ${message}`)
}

try {
  await admin.connect()
  await admin.query(`create database "${databaseName}"`)

  const url = new URL(baseUrl)
  url.pathname = `/${databaseName}`
  testClient = new Client({ connectionString: url.toString() })
  await testClient.connect()

  const files = readdirSync(migrationsDirectory)
    .filter((file) => file.endsWith(".sql"))
    .sort()

  for (const file of files) {
    const sql = readFileSync(path.join(migrationsDirectory, file), "utf8")
    await testClient.query(sql)
    console.log(`database: applied ${file}`)
  }

  const requiredSchemas = [
    "identity",
    "profile",
    "market",
    "services",
    "errands",
    "logistics",
    "finance",
    "messaging",
    "admin",
    "platform",
    "private",
  ]
  const schemas = await testClient.query(
    "select nspname from pg_namespace where nspname = any($1::text[])",
    [requiredSchemas],
  )
  assert(schemas.rowCount === requiredSchemas.length, "all module schemas exist")

  const tables = await testClient.query(
    "select tablename from pg_tables where schemaname = 'platform'",
  )
  const tableNames = new Set(tables.rows.map((row) => row.tablename))
  for (const table of [
    "audit_log",
    "outbox",
    "idempotency_keys",
    "feature_flags",
    "reference_counters",
  ]) {
    assert(tableNames.has(table), `platform.${table} exists`)
  }

  const adminTables = await testClient.query(
    "select tablename from pg_tables where schemaname = 'admin'",
  )
  const adminTableNames = new Set(adminTables.rows.map((row) => row.tablename))
  for (const table of [
    "permissions",
    "roles",
    "role_permissions",
    "role_assignments",
    "permission_grants",
    "access_denials",
    "departments",
    "staff_profiles",
    "department_members",
    "partner_organisations",
    "partner_representatives",
    "partner_applications",
    "partner_agreements",
    "partner_scopes",
    "approval_requests",
    "approval_steps",
    "approval_decisions",
    "cases",
    "case_events",
    "case_links",
    "case_evidence",
    "case_findings",
    "case_recommendations",
    "case_decisions",
    "case_actions",
    "case_assignments",
    "case_team_members",
    "work_items",
    "configuration_entries",
    "configuration_versions",
    "disputes",
  ]) {
    assert(adminTableNames.has(table), `admin.${table} exists`)
  }

  const platformTables = await testClient.query(
    "select tablename from pg_tables where schemaname = 'platform'",
  )
  const platformTableNames = new Set(platformTables.rows.map((row) => row.tablename))
  for (const table of ["taxonomy_nodes", "taxonomy_attributes"]) {
    assert(platformTableNames.has(table), `platform.${table} exists`)
  }

  // ---- Finance ledger foundation (EP-02-030) ----
  const financeTables = await testClient.query(
    "select tablename from pg_tables where schemaname = 'finance'",
  )
  const financeTableNames = new Set(financeTables.rows.map((row) => row.tablename))
  const expectedFinanceTables = [
    "ledger_accounts",
    "journal_entries",
    "postings",
    "provider_references",
    "escrow_accounts",
    "payout_accounts",
    "payout_requests",
    "collection_accounts",
    "limits",
    "reconciliation_runs",
    "reconciliation_items",
  ]
  for (const table of expectedFinanceTables) {
    assert(financeTableNames.has(table), `finance.${table} exists`)
  }

  const financeColumnResult = await testClient.query(
    `select table_name, column_name, data_type, numeric_precision, numeric_scale
       from information_schema.columns
      where table_schema = 'finance'`,
  )
  const financeColumns = financeColumnResult.rows
  const moneyColumnNames = new Set([
    "amount",
    "provider_total",
    "ledger_total",
    "difference",
    "provider_amount",
    "ledger_amount",
  ])
  const moneyColumns = financeColumns.filter((row) => moneyColumnNames.has(row.column_name))
  assert(moneyColumns.length >= 7, "finance money columns exist")
  for (const column of moneyColumns) {
    assert(
      column.data_type === "numeric" &&
        column.numeric_precision === 20 &&
        column.numeric_scale === 4,
      `finance.${column.table_name}.${column.column_name} is numeric(20,4)`,
    )
  }
  assert(
    !financeColumns.some((row) =>
      ["balance", "available_balance", "wallet_balance"].includes(row.column_name),
    ),
    "no mutable balance column exists in finance",
  )

  const payoutColumns = new Set(
    financeColumns
      .filter((row) => row.table_name === "payout_accounts")
      .map((row) => row.column_name),
  )
  for (const column of [
    "account_number_ciphertext",
    "encryption_key_id",
    "account_number_last4",
    "account_number_fingerprint",
  ]) {
    assert(payoutColumns.has(column), `payout_accounts has ${column}`)
  }
  assert(
    !payoutColumns.has("account_number") && !payoutColumns.has("account_number_plaintext"),
    "payout account numbers are never stored in plaintext",
  )

  const financeRls = await testClient.query(
    `select relname, relrowsecurity
       from pg_class
      where relnamespace = 'finance'::regnamespace and relkind = 'r'`,
  )
  const financeRlsByTable = new Map(financeRls.rows.map((row) => [row.relname, row.relrowsecurity]))
  for (const table of expectedFinanceTables) {
    assert(financeRlsByTable.get(table) === true, `finance.${table} has row level security`)
  }

  // The API role's finance surface, per table. Column-level grants (escrow
  // state, provider-reference status) leave the table-level update privilege
  // false; they are asserted separately below.
  const financeTableGrants = {
    ledger_accounts: { insert: true, update: false, select: true },
    journal_entries: { insert: true, update: false, select: true },
    postings: { insert: true, update: false, select: true },
    provider_references: { insert: true, update: false, select: true },
    escrow_accounts: { insert: true, update: false, select: true },
    payout_accounts: { insert: true, update: true, select: true },
    payout_requests: { insert: true, update: true, select: true },
    collection_accounts: { insert: true, update: false, select: true },
    limits: { insert: true, update: false, select: true },
    reconciliation_runs: { insert: false, update: false, select: false },
    reconciliation_items: { insert: false, update: false, select: false },
  }
  for (const [table, grants] of Object.entries(financeTableGrants)) {
    for (const privilege of ["insert", "update", "select"]) {
      const result = await testClient.query(
        `select has_table_privilege('hivorr_api', 'finance.${table}', '${privilege}') as allowed`,
      )
      assert(
        result.rows[0].allowed === grants[privilege],
        `api role ${privilege} grant on finance.${table} matches the approved surface`,
      )
    }
    const deletion = await testClient.query(
      `select has_table_privilege('hivorr_api', 'finance.${table}', 'delete') as allowed`,
    )
    assert(deletion.rows[0].allowed === false, `api role cannot delete finance.${table}`)
  }

  const escrowStateUpdate = await testClient.query(
    "select has_column_privilege('hivorr_api', 'finance.escrow_accounts', 'state', 'update') as allowed",
  )
  assert(escrowStateUpdate.rows[0].allowed === true, "api role may update the escrow state column")
  for (const column of ["payer_account_id", "ledger_account_id", "currency"]) {
    const mutation = await testClient.query(
      `select has_column_privilege('hivorr_api', 'finance.escrow_accounts', '${column}', 'update') as allowed`,
    )
    assert(mutation.rows[0].allowed === false, `api role cannot rewrite escrow ${column}`)
  }

  const financeViews = await testClient.query(
    "select viewname from pg_views where schemaname = 'finance'",
  )
  const financeViewNames = new Set(financeViews.rows.map((row) => row.viewname))
  for (const view of ["wallet_balances", "wallet_statement"]) {
    assert(financeViewNames.has(view), `finance.${view} exists`)
  }

  const viewOptions = await testClient.query(
    `select relname, reloptions
       from pg_class
      where relnamespace = 'finance'::regnamespace and relkind = 'v'`,
  )
  const optionsByView = new Map(viewOptions.rows.map((row) => [row.relname, row.reloptions ?? []]))
  for (const view of ["wallet_balances", "wallet_statement"]) {
    const options = optionsByView.get(view) ?? []
    assert(options.includes("security_invoker=true"), `finance.${view} is security_invoker`)
    const read = await testClient.query(
      `select has_table_privilege('hivorr_api', 'finance.${view}', 'select') as allowed`,
    )
    assert(read.rows[0].allowed === true, `api may read finance.${view}`)
    for (const privilege of ["insert", "update", "delete"]) {
      const write = await testClient.query(
        `select has_table_privilege('hivorr_api', 'finance.${view}', '${privilege}') as allowed`,
      )
      assert(write.rows[0].allowed === false, `api cannot ${privilege} finance.${view}`)
    }
  }

  const industry = await testClient.query(
    `insert into platform.taxonomy_nodes (taxonomy, level, slug, name)
     values ('profession', 'industry', 'construction', 'Construction')
     returning id`,
  )
  const industryId = industry.rows[0].id
  const profession = await testClient.query(
    `insert into platform.taxonomy_nodes (taxonomy, level, parent_id, slug, name)
     values ('profession', 'profession', $1, 'electrician', 'Electrician')
     returning id`,
    [industryId],
  )
  assert(profession.rowCount === 1, "taxonomy accepts a profession node")

  let duplicateSibling = false
  try {
    await testClient.query(
      `insert into platform.taxonomy_nodes (taxonomy, level, parent_id, slug, name)
       values ('profession', 'profession', $1, 'electrician', 'Electrician 2')`,
      [industryId],
    )
  } catch {
    duplicateSibling = true
  }
  assert(duplicateSibling, "taxonomy rejects a duplicate sibling slug")

  let orphanRejected = false
  try {
    await testClient.query(
      `insert into platform.taxonomy_nodes (taxonomy, level, parent_id, slug, name)
       values ('product', 'category', '00000000-0000-7000-8000-000000000999', 'grocery', 'Grocery')`,
    )
  } catch {
    orphanRejected = true
  }
  assert(orphanRejected, "taxonomy rejects an orphan node")

  let invalidLevelRejected = false
  try {
    await testClient.query(
      `insert into platform.taxonomy_nodes (taxonomy, level, parent_id, slug, name)
       values ('profession', 'category', $1, 'bad-level', 'Bad level')`,
      [industryId],
    )
  } catch {
    invalidLevelRejected = true
  }
  assert(invalidLevelRejected, "taxonomy rejects a cross-taxonomy level")

  const productType = await testClient.query(
    `insert into platform.taxonomy_nodes (taxonomy, level, slug, name)
     values ('product', 'vertical', 'electronics', 'Electronics')
     returning id`,
  )
  const category = await testClient.query(
    `insert into platform.taxonomy_nodes (taxonomy, level, parent_id, slug, name)
     values ('product', 'category', $1, 'audio', 'Audio')
     returning id`,
    [productType.rows[0].id],
  )
  const subcategory = await testClient.query(
    `insert into platform.taxonomy_nodes (taxonomy, level, parent_id, slug, name)
     values ('product', 'subcategory', $1, 'headphones', 'Headphones')
     returning id`,
    [category.rows[0].id],
  )
  const leaf = await testClient.query(
    `insert into platform.taxonomy_nodes (taxonomy, level, parent_id, slug, name)
     values ('product', 'product_type', $1, 'wireless', 'Wireless')
     returning id`,
    [subcategory.rows[0].id],
  )
  await testClient.query(
    `insert into platform.taxonomy_attributes (node_id, key, label, data_type, is_required)
     values ($1, 'colour', 'Colour', 'text', true)`,
    [leaf.rows[0].id],
  )
  const attributes = await testClient.query(
    "select count(*)::int as count from platform.taxonomy_attributes",
  )
  assert(attributes.rows[0].count === 1, "taxonomy accepts a typed attribute")

  let attributeLevelRejected = false
  try {
    await testClient.query(
      `insert into platform.taxonomy_attributes (node_id, key, label, data_type)
       values ($1, 'size', 'Size', 'text')`,
      [category.rows[0].id],
    )
  } catch {
    attributeLevelRejected = true
  }
  assert(attributeLevelRejected, "taxonomy rejects an attribute on a category node")

  const taxonomyWrite = await testClient.query(
    "select has_table_privilege('hivorr_api', 'platform.taxonomy_nodes', 'insert') as allowed",
  )
  assert(taxonomyWrite.rows[0].allowed === false, "api role cannot write taxonomy nodes directly")
  const taxonomyRead = await testClient.query(
    "select has_table_privilege('hivorr_api', 'platform.taxonomy_nodes', 'select') as allowed",
  )
  assert(taxonomyRead.rows[0].allowed === true, "api role may read taxonomy nodes")

  await testClient.query(
    "insert into platform.audit_log (actor_type, environment, action) values ('system', 'test', 'test.action')",
  )
  let appendOnly = false
  try {
    await testClient.query(
      "update platform.audit_log set action = 'changed' where action = 'test.action'",
    )
  } catch {
    appendOnly = true
  }
  assert(appendOnly, "audit_log rejects updates")

  let deleteRejected = false
  try {
    await testClient.query("delete from platform.audit_log where action = 'test.action'")
  } catch {
    deleteRejected = true
  }
  assert(deleteRejected, "audit_log rejects deletes")

  const auditColumns = await testClient.query(
    "select column_name from information_schema.columns where table_schema = 'platform' and table_name = 'audit_log'",
  )
  const auditColumnNames = new Set(auditColumns.rows.map((row) => row.column_name))
  for (const column of [
    "actor_display_name",
    "actor_email",
    "actor_role_keys",
    "actor_role_scopes",
    "capability",
  ]) {
    assert(auditColumnNames.has(column), `audit_log has ${column}`)
  }

  const snapshotAccount = await testClient.query(
    "insert into identity.accounts (legal_name) values ('Audit Snapshot Ltd') returning id",
  )
  const snapshotActor = await testClient.query(
    "insert into identity.users (account_id, email, display_name) values ($1, 'snapshot@example.test', 'Snapshot Actor') returning id",
    [snapshotAccount.rows[0].id],
  )
  const actorId = snapshotActor.rows[0].id
  await testClient.query(
    `insert into admin.role_assignments (user_id, role_id, scope_type)
     select $1, id, 'platform' from admin.roles where key = 'founder'`,
    [actorId],
  )
  await testClient.query(
    `insert into admin.role_assignments (user_id, role_id, scope_type, scope_id)
     select $1, id, 'department', $2 from admin.roles where key = 'support_officer'`,
    [actorId, "00000000-0000-7000-8000-000000000123"],
  )

  const createdByAdmin = await testClient.query(
    `select id from platform.create_taxonomy_node(
       $1, 'profession', 'industry', null, 'legal', 'Legal', null, 1, now()
     )`,
    [actorId],
  )
  assert(createdByAdmin.rowCount === 1, "an authorised administrator can create a taxonomy node")
  const outsider = await testClient.query(
    "insert into identity.users (account_id, email, display_name) values ($1, 'outsider@example.test', 'Outsider') returning id",
    [snapshotAccount.rows[0].id],
  )
  let outsideWriteRejected = false
  try {
    await testClient.query(
      `select id from platform.create_taxonomy_node(
         $1, 'profession', 'industry', null, 'outside', 'Outside', null, 1, now()
       )`,
      [outsider.rows[0].id],
    )
  } catch {
    outsideWriteRejected = true
  }
  assert(outsideWriteRejected, "a user without configuration.write cannot create a taxonomy node")

  const snapshot = await testClient.query(
    "select display_name, email, role_keys, role_scopes from platform.resolve_audit_actor($1)",
    [actorId],
  )
  assert(snapshot.rows.length === 1, "resolve_audit_actor returns one actor")
  assert(
    snapshot.rows[0].display_name === "Snapshot Actor",
    "resolve_audit_actor returns the display name",
  )
  assert(
    JSON.stringify(snapshot.rows[0].role_keys) === JSON.stringify(["founder", "support_officer"]),
    "resolve_audit_actor returns the active role keys",
  )
  const scopes = snapshot.rows[0].role_scopes
  assert(
    Array.isArray(scopes) &&
      scopes.length === 2 &&
      scopes[0].scopeType === "platform" &&
      scopes[1].scopeType === "department" &&
      scopes[1].scopeId === "00000000-0000-7000-8000-000000000123",
    "resolve_audit_actor returns each role with its scope",
  )
  const nonUserActor = await testClient.query(
    "select display_name from platform.resolve_audit_actor('system')",
  )
  assert(nonUserActor.rows.length === 0, "resolve_audit_actor tolerates a non-user actor id")

  await testClient.query(
    "insert into platform.outbox (event_type, aggregate_type, aggregate_id) values ('test.event', 'test', 'aggregate')",
  )
  const pending = await testClient.query(
    "select count(*)::int as count from platform.outbox where processed_at is null",
  )
  assert(pending.rows[0].count === 1, "outbox accepts a pending event")

  const outboxColumns = await testClient.query(
    "select column_name from information_schema.columns where table_schema = 'platform' and table_name = 'outbox'",
  )
  const outboxColumnNames = new Set(outboxColumns.rows.map((row) => row.column_name))
  for (const column of ["locked_at", "locked_by", "dead_lettered_at", "superseded_at"]) {
    assert(outboxColumnNames.has(column), `outbox has ${column}`)
  }
  await testClient.query(
    "insert into platform.outbox (event_type, aggregate_type, aggregate_id) values ('test.superseded', 'test', 'superseded-aggregate')",
  )
  await testClient.query(
    "update platform.outbox set superseded_at = now() where event_type = 'test.superseded'",
  )
  const outboxHealthAfterSupersede = await testClient.query(
    "select pending::int as pending from platform.outbox_health()",
  )
  assert(
    outboxHealthAfterSupersede.rows[0].pending === 1,
    "superseded outbox events are excluded from pending health",
  )
  const workerUpdate = await testClient.query(
    "select has_table_privilege('hivorr_worker', 'platform.outbox', 'update') as allowed",
  )
  assert(workerUpdate.rows[0].allowed === true, "worker role may update outbox delivery state")
  const workerHealth = await testClient.query(
    "select has_function_privilege('hivorr_worker', 'platform.outbox_health()', 'execute') as allowed",
  )
  assert(workerHealth.rows[0].allowed === true, "worker role may read outbox health")
  const workerInsert = await testClient.query(
    "select has_table_privilege('hivorr_worker', 'platform.outbox', 'insert') as allowed",
  )
  assert(workerInsert.rows[0].allowed === false, "worker role cannot produce outbox events")

  const apiInsert = await testClient.query(
    "select has_table_privilege('hivorr_api', 'platform.audit_log', 'insert') as allowed",
  )
  assert(apiInsert.rows[0].allowed === true, "api role may append audit records")
  const apiUpdate = await testClient.query(
    "select has_table_privilege('hivorr_api', 'platform.audit_log', 'update') as allowed",
  )
  assert(apiUpdate.rows[0].allowed === false, "api role cannot update audit records")

  const apiDelete = await testClient.query(
    "select has_table_privilege('hivorr_api', 'platform.audit_log', 'delete') as allowed",
  )
  assert(apiDelete.rows[0].allowed === false, "api role cannot delete audit records")

  const identityTables = await testClient.query(
    "select tablename from pg_tables where schemaname = 'identity'",
  )
  const identityTableNames = new Set(identityTables.rows.map((row) => row.tablename))
  for (const table of [
    "accounts",
    "users",
    "credentials",
    "memberships",
    "grants",
    "devices",
    "sessions",
    "mfa_factors",
    "recovery_codes",
    "tokens",
    "mfa_challenges",
    "refresh_tokens",
  ]) {
    assert(identityTableNames.has(table), `identity.${table} exists`)
  }

  const identityRls = await testClient.query(
    "select tablename, rowsecurity from pg_tables where schemaname = 'identity' order by tablename",
  )
  assert(identityRls.rowCount === 12, "twelve identity tables exist")
  assert(
    identityRls.rows.every((row) => row.rowsecurity === true),
    "every identity table has row-level security enabled",
  )

  const identityComments = await testClient.query(
    "select c.relname, obj_description(c.oid, 'pg_class') as comment from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'identity' and c.relkind = 'r'",
  )
  assert(
    identityComments.rows.every((row) => Boolean(row.comment)),
    "every identity table has a comment",
  )

  const identityForeignKeys = await testClient.query(
    "select count(*)::int as count from pg_constraint c join pg_class t on t.oid = c.conrelid join pg_namespace n on n.oid = t.relnamespace where n.nspname = 'identity' and c.contype = 'f'",
  )
  assert(identityForeignKeys.rows[0].count >= 10, "identity tables declare foreign keys")

  const uuidDefaults = await testClient.query(
    "select count(*)::int as count from information_schema.columns where table_schema = 'identity' and column_name = 'id' and column_default like '%uuidv7%'",
  )
  assert(uuidDefaults.rows[0].count === 11, "identity ids default to UUIDv7")

  const profileTables = await testClient.query(
    "select tablename, rowsecurity from pg_tables where schemaname = 'profile' order by tablename",
  )
  assert(profileTables.rowCount === 8, "eight profile tables exist")
  assert(
    profileTables.rows.every((row) => row.rowsecurity === true),
    "every profile table has row-level security enabled",
  )

  const profileComments = await testClient.query(
    "select c.relname, obj_description(c.oid, 'pg_class') as comment from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'profile' and c.relkind = 'r'",
  )
  assert(
    profileComments.rows.every((row) => Boolean(row.comment)),
    "every profile table has a comment",
  )

  const profileIndexes = await testClient.query(
    "select indexname from pg_indexes where schemaname = 'profile'",
  )
  const profileIndexNames = new Set(profileIndexes.rows.map((row) => row.indexname))
  for (const index of [
    "activity_activations_account_state_idx",
    "activity_activations_activity_state_idx",
  ]) {
    assert(profileIndexNames.has(index), `profile index ${index} exists`)
  }

  const readonlyProfile = await testClient.query(
    "select has_table_privilege('hivorr_readonly', 'profile.profiles', 'select') as allowed",
  )
  assert(readonlyProfile.rows[0].allowed === true, "readonly role may read profiles")
  const apiActivationInsert = await testClient.query(
    "select has_table_privilege('hivorr_api', 'profile.activity_activations', 'insert') as allowed",
  )
  assert(apiActivationInsert.rows[0].allowed === true, "api role may create activations")
  const readonlyContext = await testClient.query(
    "select has_function_privilege('hivorr_readonly', 'platform.current_account_id()', 'execute') as allowed",
  )
  assert(readonlyContext.rows[0].allowed === true, "readonly role may evaluate the account policy")

  const forcedRls = await testClient.query(
    "select n.nspname as schema, c.relname as table_name, c.relforcerowsecurity as forced from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname in ('identity', 'profile') and c.relkind = 'r' order by 1, 2",
  )
  assert(forcedRls.rowCount === 20, "twenty identity/profile tables exist")
  assert(
    forcedRls.rows.every((row) => row.forced === true),
    "every identity and profile table forces row-level security",
  )

  const expectedPolicies = {
    accounts: ["SELECT", "INSERT", "UPDATE"],
    users: ["SELECT", "INSERT", "UPDATE"],
    credentials: ["SELECT", "INSERT", "UPDATE"],
    memberships: ["SELECT", "INSERT", "UPDATE"],
    grants: ["SELECT"],
    devices: ["SELECT", "INSERT", "UPDATE"],
    sessions: ["SELECT", "INSERT", "UPDATE"],
    mfa_factors: ["SELECT", "INSERT", "UPDATE"],
    recovery_codes: ["SELECT", "INSERT", "UPDATE", "DELETE"],
    tokens: ["SELECT", "INSERT", "UPDATE", "DELETE"],
    mfa_challenges: ["SELECT", "INSERT", "UPDATE"],
    refresh_tokens: ["SELECT", "INSERT", "UPDATE"],
    profiles: ["SELECT", "INSERT", "UPDATE"],
    activity_activations: ["SELECT", "INSERT", "UPDATE"],
    businesses: ["SELECT", "INSERT", "UPDATE"],
    verification_lanes: ["SELECT"],
    verification_cases: ["SELECT", "INSERT", "UPDATE"],
    verification_submissions: ["SELECT", "INSERT", "UPDATE"],
    verification_evidence: ["SELECT", "INSERT"],
    verification_decisions: ["SELECT"],
  }
  const policyRows = await testClient.query(
    "select tablename, cmd from pg_policies where schemaname in ('identity', 'profile')",
  )
  const policiesByTable = new Map()
  for (const row of policyRows.rows) {
    const operations = policiesByTable.get(row.tablename) ?? new Set()
    operations.add(row.cmd)
    policiesByTable.set(row.tablename, operations)
  }
  for (const [table, operations] of Object.entries(expectedPolicies)) {
    assert(
      policiesByTable.get(table) instanceof Set &&
        [...policiesByTable.get(table)].sort().join(",") === [...operations].sort().join(","),
      `${table} has one policy per intended operation`,
    )
  }

  const privateHelper = await testClient.query(
    "select proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'private' and p.proname = 'current_account_id'",
  )
  assert(privateHelper.rowCount === 1, "the private account policy helper exists")

  const publicWrapper = await testClient.query(
    "select p.prosecdef as secdef from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'platform' and p.proname = 'current_account_id'",
  )
  assert(publicWrapper.rows[0]?.secdef === true, "the platform policy wrapper is security definer")

  const definerPolicies = await testClient.query(
    "select count(*)::int as count from pg_policies where schemaname = 'identity' and policyname like '%_definer_select'",
  )
  assert(definerPolicies.rows[0].count === 9, "the definer owner has narrow read policies")

  const uuid = await testClient.query(
    "select substring(platform.uuidv7()::text, 15, 1) as version, substring(platform.uuidv7()::text, 20, 1) as variant",
  )
  assert(uuid.rows[0].version === "7", "uuidv7 version nibble is 7")
  assert(["8", "9", "a", "b"].includes(uuid.rows[0].variant), "uuidv7 variant nibble is RFC 9562")

  const account = await testClient.query(
    "insert into identity.accounts default values returning id",
  )
  const accountId = account.rows[0].id
  const user = await testClient.query(
    "insert into identity.users (account_id, email) values ($1, $2) returning id",
    [accountId, "founder@example.test"],
  )
  const userId = user.rows[0].id
  await testClient.query(
    "insert into identity.credentials (user_id, password_hash) values ($1, $2)",
    [userId, "argon2id-placeholder"],
  )
  await testClient.query(
    "insert into identity.memberships (user_id, account_id, role) values ($1, $2, 'owner')",
    [userId, accountId],
  )
  await testClient.query(
    "insert into identity.sessions (user_id, audience, environment, refresh_token_hash, access_token_hash, access_expires_at, idle_expires_at, expires_at) values ($1, 'app', 'test', $2, $3, now() + interval '15 minutes', now() + interval '30 minutes', now() + interval '12 hours')",
    [userId, "refresh-hash-test", "access-hash-test"],
  )
  await testClient.query(
    "insert into identity.grants (user_id, grant_type, scope, environment) values ($1, 'admin', 'admin.audit.read', 'test')",
    [userId],
  )

  const validScope = await testClient.query(
    "select identity.grant_scope_is_valid('admin', 'admin.grant.manage') as valid, identity.grant_scope_is_valid('staff', 'admin.grant.manage') as invalid",
  )
  assert(validScope.rows[0].valid === true, "admin grant may manage grants")
  assert(validScope.rows[0].invalid === false, "a staff grant cannot hold an admin scope")

  const grantColumns = await testClient.query(
    "select column_name from information_schema.columns where table_schema = 'identity' and table_name = 'grants'",
  )
  assert(
    grantColumns.rows.some((row) => row.column_name === "department_id"),
    "grants record the owning department",
  )

  const departments = await testClient.query("select key, name from admin.departments order by key")
  assert(
    JSON.stringify(departments.rows.map((row) => row.name)) ===
      JSON.stringify(["Customer Care", "Financial", "Governance", "Operations"]),
    "the staging departments are seeded",
  )

  let departmentListDenied = false
  try {
    await testClient.query("select * from admin.list_departments($1, 'test')", [userId])
  } catch (error) {
    departmentListDenied = error?.code === "42501"
  }
  assert(departmentListDenied, "the department catalogue requires a grant-read capability")

  let departmentWriteDenied = false
  try {
    await testClient.query(
      "select * from identity.set_grant_department($1, (select id from identity.grants where user_id = $1 limit 1), 'operations', 'test')",
      [userId],
    )
  } catch (error) {
    departmentWriteDenied = error?.code === "42501"
  }
  assert(departmentWriteDenied, "recording a department requires the grant-management capability")

  const roleCatalogueDenied = await testClient
    .query("select * from admin.list_roles($1, 'test')", [userId])
    .then(
      () => false,
      (error) => error?.code === "42501",
    )
  assert(roleCatalogueDenied, "the role catalogue requires a role-management permission")

  const roleAssignmentDenied = await testClient
    .query(
      `select * from admin.assign_role($1, 'founder@example.test', 'auditor', 'platform', null, null, 'test reason', 'test')`,
      [userId],
    )
    .then(
      () => false,
      (error) => error?.code === "42501",
    )
  assert(roleAssignmentDenied, "assigning a role requires admin.role.manage")

  const assignableStaffDenied = await testClient
    .query("select * from admin.list_assignable_staff($1)", [userId])
    .then(
      () => false,
      (error) => error?.code === "42501",
    )
  assert(assignableStaffDenied, "the assignable staff list requires admin.role.manage")

  const accountGovernDenied = await testClient
    .query("select * from admin.govern_user($1, $1, 'suspend', 'test reason')", [userId])
    .then(
      () => false,
      (error) => error?.code === "42501",
    )
  assert(accountGovernDenied, "account governance requires admin.user.manage")

  const notesTable = await testClient.query(
    "select 1 from information_schema.tables where table_schema = 'admin' and table_name = 'user_notes'",
  )
  assert(notesTable.rowCount === 1, "operator notes are stored in admin.user_notes")

  const approvalListDenied = await testClient
    .query("select * from admin.list_approval_requests($1)", [userId])
    .then(
      () => false,
      (error) => error?.code === "42501",
    )
  assert(approvalListDenied, "the approval register requires an approval permission")

  const approvalPermission = await testClient.query(
    "select 1 from admin.permissions where key = 'admin.approval.decide'",
  )
  assert(approvalPermission.rowCount === 1, "the approval decision permission is registered")

  const partnerListDenied = await testClient
    .query("select * from admin.list_partner_organisations($1)", [userId])
    .then(
      () => false,
      (error) => error?.code === "42501",
    )
  assert(partnerListDenied, "the partner register requires a partner permission")

  const partnerPermission = await testClient.query(
    "select 1 from admin.permissions where key = 'admin.partner.manage'",
  )
  assert(partnerPermission.rowCount === 1, "the partner management permission is registered")

  const ownPartner = await testClient.query(
    "select * from admin.list_own_partner_organisations('00000000-0000-7000-8000-000000000000')",
  )
  assert(ownPartner.rowCount === 0, "the partner read model is scoped to the user id")

  const caseListDenied = await testClient
    .query("select * from admin.list_cases($1, '', '', '')", [userId])
    .then(
      () => false,
      (error) => error?.code === "42501",
    )
  assert(caseListDenied, "the case register requires a case permission")

  const evidenceDenied = await testClient
    .query("select * from admin.list_case_evidence($1, '00000000-0000-7000-8000-000000000000')", [
      userId,
    ])
    .then(
      () => false,
      (error) => error?.code === "42501",
    )
  assert(evidenceDenied, "the evidence register requires a case permission")

  const disputeTableGrant = await testClient.query(
    "select has_table_privilege('hivorr_api', 'admin.disputes', 'select') as allowed",
  )
  assert(
    disputeTableGrant.rows[0].allowed === false,
    "the api role has no direct dispute table grant",
  )

  const disputeListDenied = await testClient
    .query("select * from admin.list_disputes($1, null)", [userId])
    .then(
      () => false,
      (error) => error?.code === "42501",
    )
  assert(disputeListDenied, "the dispute register requires a dispute permission")

  const disputeCase = await testClient.query(
    `select * from admin.create_case(
       $1, 'dispute', 'Damaged item', 'Buyer reports damage',
       'normal', 'medium', null, 'open a dispute test case'
     )`,
    [actorId],
  )
  const disputeCaseId = disputeCase.rows[0].id
  const disputeRespondent = await testClient.query(
    "insert into identity.accounts default values returning id",
  )
  const disputeActivityRef = "00000000-0000-7000-8000-00000000d5a0"

  const openedDispute = await testClient.query(
    `select * from admin.open_dispute(
       $1, $2, 'market.buy', $3, $4, $5, 'NGN', 500.0000, null,
       'buyer reports a damaged item'
     )`,
    [actorId, disputeCaseId, disputeActivityRef, accountId, disputeRespondent.rows[0].id],
  )
  const disputeId = openedDispute.rows[0].id
  assert(
    openedDispute.rows[0].status === "OPENED" &&
      openedDispute.rows[0].claimed_amount === "500.0000",
    "a dispute opens with a procedural status and the claimed amount",
  )
  assert(openedDispute.rows[0].reference.startsWith("DSP-"), "a dispute carries its own reference")

  const disputeView = await testClient.query("select * from admin.dispute_view($1, $2)", [
    actorId,
    disputeId,
  ])
  assert(disputeView.rowCount === 1, "a scoped admin can read the dispute")
  assert(disputeView.rows[0].case_id === disputeCaseId, "the dispute points at its case")

  const disputeList = await testClient.query("select * from admin.list_disputes($1, $2)", [
    actorId,
    disputeCaseId,
  ])
  assert(disputeList.rowCount === 1, "the dispute register lists the case")

  const awaitingEvidence = await testClient.query(
    `select * from admin.set_dispute_status(
       $1, $2, 'AWAITING_EVIDENCE', 'request photographs from the buyer'
     )`,
    [actorId, disputeId],
  )
  assert(
    awaitingEvidence.rows[0].status === "AWAITING_EVIDENCE",
    "a procedural status change is allowed",
  )

  const backwardsTransition = await testClient
    .query(
      `select * from admin.set_dispute_status(
         $1, $2, 'OPENED', 'attempt to move backwards'
       )`,
      [actorId, disputeId],
    )
    .then(
      () => false,
      (error) => error?.code === "22023",
    )
  assert(backwardsTransition, "a backwards procedural transition is refused")

  const resolutionStatus = await testClient
    .query(
      `select * from admin.set_dispute_status(
         $1, $2, 'RESOLVED', 'attempt an outcome'
       )`,
      [actorId, disputeId],
    )
    .then(
      () => false,
      (error) => error?.code === "22023",
    )
  assert(resolutionStatus, "no resolved outcome status exists while BD-D03 is open")

  const disputeEvidence = await testClient.query(
    `select * from admin.add_case_evidence(
       $1, $2, 'disputes/evidence-1.pdf', 'damage.pdf', 'application/pdf',
       1024, $3, 'sensitive', 'evidence for the dispute test'
     )`,
    [actorId, disputeCaseId, "a".repeat(64)],
  )
  const disputeEvidenceId = disputeEvidence.rows[0].id
  await testClient.query("select admin.record_dispute_evidence_access($1, $2, $3, 'review')", [
    actorId,
    disputeId,
    disputeEvidenceId,
  ])
  const evidenceAccessed = await testClient.query(
    `select count(*)::int as count
       from admin.case_events
      where case_id = $1 and event_type = 'evidence_accessed'`,
    [disputeCaseId],
  )
  assert(
    evidenceAccessed.rows[0].count === 1,
    "access through a dispute is recorded on the case timeline",
  )

  const foreignEvidence = await testClient
    .query("select admin.record_dispute_evidence_access($1, $2, $3, 'review')", [
      actorId,
      disputeId,
      "00000000-0000-7000-8000-00000000e999",
    ])
    .then(
      () => false,
      (error) => error?.code === "P0002",
    )
  assert(foreignEvidence, "evidence outside the dispute's case cannot be accessed")

  const verificationDenied = await testClient
    .query("select * from admin.list_verification_queue($1, '')", [userId])
    .then(
      () => false,
      (error) => error?.code === "42501",
    )
  assert(verificationDenied, "the verification queue requires admin.verification.review")

  const seededRoles = await testClient.query("select count(*)::int as count from admin.roles")
  assert(seededRoles.rows[0].count === 11, "the eleven governance roles are seeded")

  await testClient.query(
    "insert into profile.profiles (account_id, display_name) values ($1, $2)",
    [accountId, "Founder"],
  )

  let invalidActivityRejected = false
  await testClient.query("begin")
  try {
    await testClient.query(
      "insert into profile.activity_activations (account_id, activity_id) values ($1, 'market.discover')",
      [accountId],
    )
  } catch (error) {
    invalidActivityRejected = error?.code === "23514"
  } finally {
    await testClient.query("rollback")
  }
  assert(invalidActivityRejected, "unknown activity IDs are refused")

  let invalidStateRejected = false
  await testClient.query("begin")
  try {
    await testClient.query(
      "insert into profile.activity_activations (account_id, activity_id, state) values ($1, 'market.buy', 'ON')",
      [accountId],
    )
  } catch (error) {
    invalidStateRejected = error?.code === "23514"
  } finally {
    await testClient.query("rollback")
  }
  assert(invalidStateRejected, "unknown activation states are refused")

  const activities = [
    "market.buy",
    "services.hire",
    "errands.request",
    "market.sell",
    "services.offer",
    "logistics.provide",
  ]
  for (const activity of activities) {
    await testClient.query(
      "insert into profile.activity_activations (account_id, activity_id) values ($1, $2)",
      [accountId, activity],
    )
  }
  const activationCount = await testClient.query(
    "select count(*)::int as count from profile.activity_activations where account_id = $1",
    [accountId],
  )
  assert(activationCount.rows[0].count === 6, "all six activities activate")

  let duplicateActivationRejected = false
  await testClient.query("begin")
  try {
    await testClient.query(
      "insert into profile.activity_activations (account_id, activity_id) values ($1, 'market.buy')",
      [accountId],
    )
  } catch (error) {
    duplicateActivationRejected = error?.code === "23505"
  } finally {
    await testClient.query("rollback")
  }
  assert(duplicateActivationRejected, "activating twice is refused by the unique constraint")

  let duplicateEmailRejected = false
  try {
    await testClient.query("insert into identity.users (account_id, email) values ($1, $2)", [
      accountId,
      "FOUNDER@example.test",
    ])
  } catch {
    duplicateEmailRejected = true
  }
  assert(duplicateEmailRejected, "email uniqueness is case-insensitive")

  let invalidAudienceRejected = false
  try {
    await testClient.query(
      "insert into identity.sessions (user_id, audience, environment, refresh_token_hash, access_token_hash, access_expires_at, idle_expires_at, expires_at) values ($1, 'admin', 'test', $2, $3, now(), now(), now())",
      [userId, "invalid-audience-hash", "invalid-audience-access-hash"],
    )
  } catch {
    invalidAudienceRejected = true
  }
  assert(invalidAudienceRejected, "session audience is constrained")

  const identityAccess = await testClient.query(
    "select has_table_privilege('hivorr_api', 'identity.users', 'select') as allowed",
  )
  assert(identityAccess.rows[0].allowed === true, "api role may read identity users")

  const secondAccount = await testClient.query(
    "insert into identity.accounts default values returning id",
  )
  const secondAccountId = secondAccount.rows[0].id
  const secondUser = await testClient.query(
    "insert into identity.users (account_id, email) values ($1, $2) returning id",
    [secondAccountId, "other@example.test"],
  )
  const secondUserId = secondUser.rows[0].id

  await testClient.query(
    "insert into profile.profiles (account_id, display_name) values ($1, 'Other')",
    [secondAccountId],
  )
  await testClient.query(
    "insert into profile.activity_activations (account_id, activity_id) values ($1, 'market.sell')",
    [secondAccountId],
  )

  await testClient.query(
    "insert into identity.sessions (user_id, audience, environment, refresh_token_hash, access_token_hash, access_expires_at, idle_expires_at, expires_at) values ($1, 'app', 'test', $2, $3, now() + interval '15 minutes', now() + interval '30 minutes', now() + interval '12 hours')",
    [secondUserId, "second-refresh-hash", "second-access-hash"],
  )

  const closedAccount = await testClient.query(
    "insert into identity.accounts default values returning id",
  )
  const closedAccountId = closedAccount.rows[0].id
  const closedUser = await testClient.query(
    "insert into identity.users (account_id, email, status) values ($1, $2, 'closed') returning id",
    [closedAccountId, "closed@example.test"],
  )
  await testClient.query(
    "insert into identity.credentials (user_id, password_hash) values ($1, $2)",
    [closedUser.rows[0].id, "argon2id-placeholder"],
  )

  // ---- Finance ledger fixtures and invariants (EP-02-030) ----
  const walletAccount = await testClient.query(
    `insert into finance.ledger_accounts (kind, owner_type, owner_id, currency)
     values ('user_wallet', 'account', $1, 'NGN')
     returning id`,
    [accountId],
  )
  const walletLedgerId = walletAccount.rows[0].id

  const clearingAccount = await testClient.query(
    `insert into finance.ledger_accounts (kind, owner_type, currency)
     values ('platform_clearing', 'platform', 'NGN')
     returning id`,
  )
  const clearingLedgerId = clearingAccount.rows[0].id

  const escrowRef = "00000000-0000-7000-8000-000000000e5c"
  const escrowLedger = await testClient.query(
    `insert into finance.ledger_accounts (kind, owner_type, owner_id, currency)
     values ('escrow', 'activity', $1, 'NGN')
     returning id`,
    [escrowRef],
  )
  const escrowLedgerId = escrowLedger.rows[0].id

  let unknownKindRejected = false
  try {
    await testClient.query(
      `insert into finance.ledger_accounts (kind, owner_type, owner_id, currency)
       values ('wallet', 'account', $1, 'NGN')`,
      [accountId],
    )
  } catch (error) {
    unknownKindRejected = error?.code === "23514"
  }
  assert(unknownKindRejected, "unknown ledger account kinds are refused")

  await testClient.query("begin")
  const depositEntry = await testClient.query(
    `insert into finance.journal_entries
       (kind, reference, currency, activity_id, idempotency_key, created_by)
     values ('deposit', 'DEP-TEST-0001', 'NGN', 'market.buy',
             'idem-deposit-0001', $1)
     returning id`,
    [userId],
  )
  const depositEntryId = depositEntry.rows[0].id
  await testClient.query(
    `insert into finance.postings
       (entry_id, ledger_account_id, direction, amount, currency, activity_id)
     values ($1, $2, 'debit', 100.0000, 'NGN', 'market.buy')`,
    [depositEntryId, walletLedgerId],
  )
  await testClient.query(
    `insert into finance.postings
       (entry_id, ledger_account_id, direction, amount, currency, activity_id)
     values ($1, $2, 'credit', 100.0000, 'NGN', 'market.buy')`,
    [depositEntryId, clearingLedgerId],
  )
  await testClient.query("commit")

  const derivedBalance = await testClient.query(
    `select coalesce(sum(
              case direction when 'debit' then amount else -amount end
            ), 0)::text as balance
       from finance.postings
      where ledger_account_id = $1`,
    [walletLedgerId],
  )
  assert(derivedBalance.rows[0].balance === "100.0000", "wallet balance is derived from postings")

  await testClient.query("begin")
  const reversalEntry = await testClient.query(
    `insert into finance.journal_entries
       (kind, reference, currency, reverses_entry_id, created_by)
     values ('reversal', 'REV-TEST-0001', 'NGN', $1, $2)
     returning id`,
    [depositEntryId, userId],
  )
  const reversalEntryId = reversalEntry.rows[0].id
  await testClient.query(
    `insert into finance.postings
       (entry_id, ledger_account_id, direction, amount, currency)
     values ($1, $2, 'credit', 100.0000, 'NGN'),
            ($1, $3, 'debit', 100.0000, 'NGN')`,
    [reversalEntryId, walletLedgerId, clearingLedgerId],
  )
  await testClient.query("commit")

  const reversedBalance = await testClient.query(
    `select coalesce(sum(
              case direction when 'debit' then amount else -amount end
            ), 0)::text as balance
       from finance.postings
      where ledger_account_id = $1`,
    [walletLedgerId],
  )
  assert(
    reversedBalance.rows[0].balance === "0.0000",
    "a reversal restores the derived balance without editing a posting",
  )

  let duplicateReversalRejected = false
  try {
    await testClient.query(
      `insert into finance.journal_entries
         (kind, reference, currency, reverses_entry_id)
       values ('reversal', 'REV-TEST-0002', 'NGN', $1)`,
      [depositEntryId],
    )
  } catch (error) {
    duplicateReversalRejected = error?.code === "23505"
  }
  assert(duplicateReversalRejected, "an entry can be reversed only once")

  let unbalancedRejected = false
  await testClient.query("begin")
  try {
    const unbalanced = await testClient.query(
      `insert into finance.journal_entries (kind, reference, currency)
       values ('adjustment', 'ADJ-TEST-0001', 'NGN')
       returning id`,
    )
    await testClient.query(
      `insert into finance.postings
         (entry_id, ledger_account_id, direction, amount, currency)
       values ($1, $2, 'debit', 40.0000, 'NGN')`,
      [unbalanced.rows[0].id, walletLedgerId],
    )
    await testClient.query("commit")
  } catch (error) {
    unbalancedRejected = error?.code === "23514"
    await testClient.query("rollback")
  }
  assert(unbalancedRejected, "the ledger rejects an unbalanced entry")

  let currencyMismatchRejected = false
  await testClient.query("begin")
  try {
    const mismatched = await testClient.query(
      `insert into finance.journal_entries (kind, reference, currency)
       values ('adjustment', 'ADJ-TEST-0002', 'NGN')
       returning id`,
    )
    await testClient.query(
      `insert into finance.postings
         (entry_id, ledger_account_id, direction, amount, currency)
       values ($1, $2, 'debit', 10.0000, 'USD')`,
      [mismatched.rows[0].id, walletLedgerId],
    )
  } catch (error) {
    currencyMismatchRejected = error?.code === "23514"
  } finally {
    await testClient.query("rollback")
  }
  assert(currencyMismatchRejected, "a posting must match its entry currency")

  const depositPosting = await testClient.query(
    "select id from finance.postings where entry_id = $1 and ledger_account_id = $2",
    [depositEntryId, walletLedgerId],
  )
  const depositPostingId = depositPosting.rows[0].id

  let postingUpdateRejected = false
  try {
    await testClient.query("update finance.postings set amount = 1.0000 where id = $1", [
      depositPostingId,
    ])
  } catch (error) {
    postingUpdateRejected = error?.code === "42501"
  }
  assert(postingUpdateRejected, "postings are append-only")

  let entryDeleteRejected = false
  try {
    await testClient.query("delete from finance.journal_entries where id = $1", [depositEntryId])
  } catch (error) {
    entryDeleteRejected = error?.code === "42501"
  }
  assert(entryDeleteRejected, "journal entries are append-only")

  let truncateRejected = false
  try {
    await testClient.query("truncate finance.postings")
  } catch (error) {
    truncateRejected = error?.code === "42501"
  }
  assert(truncateRejected, "ledger tables reject truncate")

  const escrow = await testClient.query(
    `insert into finance.escrow_accounts
       (ledger_account_id, payer_account_id, activity_id, activity_ref, currency)
     values ($1, $2, 'services.hire', $3, 'NGN')
     returning id`,
    [escrowLedgerId, accountId, escrowRef],
  )
  const escrowId = escrow.rows[0].id

  let escrowStateRejected = false
  try {
    await testClient.query("update finance.escrow_accounts set state = 'lost' where id = $1", [
      escrowId,
    ])
  } catch (error) {
    escrowStateRejected = error?.code === "23514"
  }
  assert(escrowStateRejected, "unknown escrow states are refused")

  const payoutAccount = await testClient.query(
    `insert into finance.payout_accounts
       (account_id, bank_code, bank_name, account_name, account_name_normalized,
        account_number_ciphertext, encryption_key_id, account_number_last4,
        account_number_fingerprint, status, verified_at)
     values ($1, '058', 'Test Bank', 'Test Account', 'test account',
             $2, 'test-key-1', '0123', $3, 'verified', now())
     returning id`,
    [accountId, Buffer.alloc(32, 7), "a".repeat(64)],
  )
  assert(payoutAccount.rowCount === 1, "a verified payout account is accepted")

  let unverifiedPayoutRejected = false
  try {
    await testClient.query(
      `insert into finance.payout_accounts
         (account_id, bank_code, bank_name, account_name, account_name_normalized,
          account_number_ciphertext, encryption_key_id, account_number_last4,
          account_number_fingerprint)
       values ($1, '058', 'Test Bank', 'Test Account', 'test account',
               $2, 'test-key-1', '0123', $3)`,
      [accountId, Buffer.alloc(32, 9), "b".repeat(64)],
    )
  } catch (error) {
    unverifiedPayoutRejected = error?.code === "23514"
  }
  assert(unverifiedPayoutRejected, "a payout destination must be verified before it is stored")

  let duplicatePayoutRejected = false
  try {
    await testClient.query(
      `insert into finance.payout_accounts
         (account_id, bank_code, bank_name, account_name, account_name_normalized,
          account_number_ciphertext, encryption_key_id, account_number_last4,
          account_number_fingerprint, status, verified_at)
       values ($1, '058', 'Test Bank', 'Test Account', 'test account',
               $2, 'test-key-1', '0123', $3, 'verified', now())`,
      [accountId, Buffer.alloc(32, 8), "a".repeat(64)],
    )
  } catch (error) {
    duplicatePayoutRejected = error?.code === "23505"
  }
  assert(duplicatePayoutRejected, "duplicate payout destinations are refused")

  // ---- Collection accounts, provider setting and KYC gating (2026-11-26) ----
  const collectionRls = await testClient.query(
    "select relrowsecurity from pg_class where oid = 'finance.collection_accounts'::regclass",
  )
  assert(
    collectionRls.rows[0]?.relrowsecurity === true,
    "collection accounts have row level security",
  )

  for (const privilege of ["select", "insert"]) {
    const allowed = await testClient.query(
      `select has_table_privilege('hivorr_api', 'finance.collection_accounts', '${privilege}') as allowed`,
    )
    assert(allowed.rows[0].allowed === true, `api role may ${privilege} collection accounts`)
  }
  for (const privilege of ["update", "delete"]) {
    const allowed = await testClient.query(
      `select has_table_privilege('hivorr_api', 'finance.collection_accounts', '${privilege}') as allowed`,
    )
    assert(allowed.rows[0].allowed === false, `api role cannot ${privilege} collection accounts`)
  }

  const collectionPolicies = await testClient.query(
    "select cmd from pg_policies where schemaname = 'finance' and tablename = 'collection_accounts'",
  )
  assert(
    JSON.stringify([...new Set(collectionPolicies.rows.map((row) => row.cmd))].sort()) ===
      JSON.stringify(["INSERT", "SELECT"]),
    "collection accounts expose select and insert policies only",
  )

  const collectionColumns = await testClient.query(
    "select column_name from information_schema.columns where table_schema = 'finance' and table_name = 'collection_accounts'",
  )
  const collectionColumnNames = new Set(collectionColumns.rows.map((row) => row.column_name))
  for (const column of [
    "account_id",
    "owner_user_id",
    "provider",
    "account_number",
    "account_name",
    "bank_name",
    "currency",
    "status",
  ]) {
    assert(collectionColumnNames.has(column), `collection accounts store ${column}`)
  }
  assert(
    ![...collectionColumnNames].some((column) => /secret|token|key/i.test(column)),
    "collection accounts hold no provider secret",
  )

  const collectionInsert = await testClient.query(
    `insert into finance.collection_accounts
       (account_id, owner_user_id, provider, reference, account_number,
        account_name, bank_name)
     values ($1, $2, 'paystack', $3, '1234567890', 'Hivorr / Test', 'Titan Trust Bank')
     returning id`,
    [accountId, userId, `COL-${accountId}`],
  )
  assert(collectionInsert.rowCount === 1, "a collection account is stored for the account")

  let duplicateCollectionRejected = false
  try {
    await testClient.query(
      `insert into finance.collection_accounts
         (account_id, owner_user_id, provider, reference, account_number,
          account_name)
       values ($1, $2, 'paystack', $3, '0987654321', 'Hivorr / Other')`,
      [accountId, userId, `COL-other-${accountId}`],
    )
  } catch (error) {
    duplicateCollectionRejected = error?.code === "23505"
  }
  assert(duplicateCollectionRejected, "one collection account per account and provider")

  const providerSetting = await testClient.query(
    "select active_provider, active_mode from platform.payment_provider_setting",
  )
  assert(providerSetting.rowCount === 1, "the provider setting is one row")
  assert(
    providerSetting.rows[0].active_provider === "paystack",
    "Paystack is the default active provider",
  )
  assert(providerSetting.rows[0].active_mode === "test", "the default provider mode is test")

  const providerColumns = await testClient.query(
    "select column_name from information_schema.columns where table_schema = 'platform' and table_name = 'payment_provider_setting'",
  )
  assert(
    !providerColumns.rows.some((row) => /secret|token|key/i.test(row.column_name)),
    "the provider setting holds no secret",
  )

  const providerDirectUpdate = await testClient.query(
    "select has_table_privilege('hivorr_api', 'platform.payment_provider_setting', 'update') as allowed",
  )
  assert(
    providerDirectUpdate.rows[0].allowed === false,
    "the api role cannot update the provider setting directly",
  )

  const providerReadDenied = await testClient
    .query("select * from platform.get_payment_provider($1)", [userId])
    .then(
      () => false,
      (error) => error?.code === "42501",
    )
  assert(providerReadDenied, "reading the provider setting requires admin.configuration.read")

  const providerWriteDenied = await testClient
    .query("select * from platform.set_payment_provider($1, 'vfd', 'test')", [userId])
    .then(
      () => false,
      (error) => error?.code === "42501",
    )
  assert(providerWriteDenied, "switching the provider requires admin.configuration.write")

  const accountColumns = await testClient.query(
    "select column_name, column_default from information_schema.columns where table_schema = 'identity' and table_name = 'accounts'",
  )
  const accountColumnNames = new Set(accountColumns.rows.map((row) => row.column_name))
  for (const column of [
    "kyc_tier",
    "kyc_tier_updated_at",
    "financial_hold_reason",
    "financial_hold_at",
  ]) {
    assert(accountColumnNames.has(column), `identity.accounts has ${column}`)
  }

  const defaultTier = await testClient.query(
    "select kyc_tier from identity.accounts where id = $1",
    [accountId],
  )
  assert(defaultTier.rows[0].kyc_tier === "tier_0", "a new account starts at tier_0")

  let invalidTierRejected = false
  try {
    await testClient.query("update identity.accounts set kyc_tier = 'tier_9' where id = $1", [
      accountId,
    ])
  } catch (error) {
    invalidTierRejected = error?.code === "23514"
  }
  assert(invalidTierRejected, "an unknown KYC tier is refused")

  let invalidHoldRejected = false
  try {
    await testClient.query(
      "update identity.accounts set financial_hold_reason = 'manual' where id = $1",
      [accountId],
    )
  } catch (error) {
    invalidHoldRejected = error?.code === "23514"
  }
  assert(invalidHoldRejected, "only the KYC-upgrade hold reason is representable")

  const cbnWithdrawal = await testClient.query(
    `select tier, amount::text as amount, is_unlimited
       from finance.limits
      where limit_type = 'withdrawal' and period = 'daily'
        and currency = 'NGN' and account_id is null
        and tier in ('tier_1', 'tier_2', 'tier_3')
        and effective_to is null
      order by tier`,
  )
  assert(
    JSON.stringify(cbnWithdrawal.rows.map((row) => [row.tier, row.amount, row.is_unlimited])) ===
      JSON.stringify([
        ["tier_1", "30000.0000", false],
        ["tier_2", "100000.0000", false],
        ["tier_3", "1000000.0000", false],
      ]),
    "the CBN daily withdrawal caps are seeded per tier",
  )

  const cbnDeposits = await testClient.query(
    `select tier, amount::text as amount, is_unlimited
       from finance.limits
      where limit_type = 'deposit'
        and currency = 'NGN' and account_id is null
        and tier in ('tier_1', 'tier_2', 'tier_3')
        and effective_to is null
      order by tier`,
  )
  assert(
    JSON.stringify(cbnDeposits.rows.map((row) => [row.tier, row.amount, row.is_unlimited])) ===
      JSON.stringify([
        ["tier_1", "20000.0000", false],
        ["tier_2", "50000.0000", false],
        ["tier_3", "0.0000", true],
      ]),
    "the CBN single-deposit caps are seeded per tier",
  )

  await testClient.query(
    `insert into finance.provider_references
       (account_id, provider, provider_reference, direction, status, amount,
        currency, journal_entry_id)
     values ($1, 'vfd', 'VFD-TEST-0001', 'deposit', 'posted', 100.0000, 'NGN', $2)`,
    [accountId, depositEntryId],
  )

  let duplicateProviderReferenceRejected = false
  try {
    await testClient.query(
      `insert into finance.provider_references
         (account_id, provider, provider_reference, direction, status, amount,
          currency, journal_entry_id)
       values ($1, 'vfd', 'VFD-TEST-0001', 'deposit', 'posted', 100.0000, 'NGN', $2)`,
      [accountId, depositEntryId],
    )
  } catch (error) {
    duplicateProviderReferenceRejected = error?.code === "23505"
  }
  assert(duplicateProviderReferenceRejected, "provider references are unique per provider")

  await testClient.query(
    `insert into finance.limits
       (tier, limit_type, currency, amount, period)
     values ('tier_1', 'deposit', 'NGN', 50000.0000, 'daily')`,
  )
  await testClient.query(
    `insert into finance.limits
       (account_id, limit_type, currency, amount, period)
     values ($1, 'withdrawal', 'NGN', 1000.0000, 'daily')`,
    [secondAccountId],
  )

  let mixedLimitRejected = false
  try {
    await testClient.query(
      `insert into finance.limits
         (tier, account_id, limit_type, currency, amount, period)
       values ('tier_1', $1, 'payout', 'NGN', 10.0000, 'daily')`,
      [secondAccountId],
    )
  } catch (error) {
    mixedLimitRejected = error?.code === "23514"
  }
  assert(mixedLimitRejected, "a limit targets a tier or an account, never both")

  await testClient.query("begin")
  const walletDepositEntry = await testClient.query(
    `insert into finance.journal_entries
       (kind, reference, currency, created_by)
     values ('deposit', 'WAL-TEST-0001', 'NGN', $1)
     returning id`,
    [userId],
  )
  await testClient.query(
    `insert into finance.postings
       (entry_id, ledger_account_id, direction, amount, currency)
     values ($1, $2, 'debit', 10.0000, 'NGN'),
            ($1, $3, 'credit', 10.0000, 'NGN')`,
    [walletDepositEntry.rows[0].id, walletLedgerId, clearingLedgerId],
  )
  await testClient.query("commit")

  await testClient.query("begin")
  const escrowHoldEntry = await testClient.query(
    `insert into finance.journal_entries
       (kind, reference, currency, activity_id, created_by)
     values ('escrow_hold', 'WAL-TEST-0002', 'NGN', 'services.hire', $1)
     returning id`,
    [userId],
  )
  await testClient.query(
    `insert into finance.postings
       (entry_id, ledger_account_id, direction, amount, currency, activity_id)
     values ($1, $2, 'credit', 3.0000, 'NGN', 'services.hire'),
            ($1, $3, 'debit', 3.0000, 'NGN', 'services.hire')`,
    [escrowHoldEntry.rows[0].id, walletLedgerId, escrowLedgerId],
  )
  await testClient.query("commit")

  const walletBalance = await testClient.query(
    `select currency, available::text, pending::text, total::text,
            withdrawable::text
       from finance.wallet_balances
      where account_id = $1 and currency = 'NGN'`,
    [accountId],
  )
  assert(walletBalance.rowCount === 1, "a wallet balance row is derived")
  assert(walletBalance.rows[0].available === "7.0000", "available is the net of wallet postings")
  assert(walletBalance.rows[0].pending === "3.0000", "pending is the held escrow amount")
  assert(walletBalance.rows[0].total === "10.0000", "total is available plus pending")
  assert(
    walletBalance.rows[0].withdrawable === "7.0000",
    "withdrawable equals available until payout reservations exist",
  )

  const walletStatement = await testClient.query(
    `select reference, entry_kind, direction, signed_amount::text,
            activity_id
       from finance.wallet_statement
      where account_id = $1 and currency = 'NGN'
      order by occurred_at desc, posting_id desc`,
    [accountId],
  )
  assert(
    walletStatement.rowCount === 4,
    "the statement lists every wallet posting, not the counterparty lines",
  )
  const statementTotal = walletStatement.rows.reduce(
    (sum, row) => sum + Number(row.signed_amount),
    0,
  )
  assert(statementTotal === 7, "the statement's signed amounts reconcile to the derived balance")
  const escrowStatement = walletStatement.rows.filter((row) => row.activity_id === "services.hire")
  assert(
    escrowStatement.length === 1 &&
      escrowStatement[0].entry_kind === "escrow_hold" &&
      escrowStatement[0].signed_amount === "-3.0000",
    "statement rows carry activity attribution",
  )

  const emptyAccount = await testClient.query(
    "insert into identity.accounts default values returning id",
  )
  const emptyBalance = await testClient.query(
    "select count(*)::int as count from finance.wallet_balances where account_id = $1",
    [emptyAccount.rows[0].id],
  )
  assert(
    emptyBalance.rows[0].count === 0,
    "an account with no ledger history has no stored wallet row",
  )

  await testClient.query("grant hivorr_api to postgres with set true")
  await testClient.query("begin")
  await testClient.query("set role hivorr_api")
  await testClient.query("select platform.set_identity_context($1, $2)", [accountId, userId])
  const ownUsers = await testClient.query("select count(*)::int as count from identity.users")
  assert(ownUsers.rows[0].count === 1, "rls shows only the current account's users")
  const ownCredentials = await testClient.query(
    "select count(*)::int as count from identity.credentials",
  )
  assert(ownCredentials.rows[0].count === 1, "rls shows only the current user's credential")
  const crossAccountUpdate = await testClient.query(
    "update identity.users set display_name = 'blocked' where id = $1",
    [secondUserId],
  )
  assert(crossAccountUpdate.rowCount === 0, "rls blocks a cross-account update")

  const ownProfile = await testClient.query("select count(*)::int as count from profile.profiles")
  assert(ownProfile.rows[0].count === 1, "rls shows only the current account's profile")
  const ownActivations = await testClient.query(
    "select count(*)::int as count from profile.activity_activations",
  )
  assert(ownActivations.rows[0].count === 6, "rls shows only the current account's activations")
  const profileUpdate = await testClient.query(
    "update profile.profiles set display_name = 'Updated' where account_id = $1",
    [accountId],
  )
  assert(profileUpdate.rowCount === 1, "api may update its own profile")

  const ownSessions = await testClient.query("select count(*)::int as count from identity.sessions")
  assert(ownSessions.rows[0].count === 1, "rls shows only the current user's sessions")

  const ownLedgerAccounts = await testClient.query(
    "select count(*)::int as count from finance.ledger_accounts",
  )
  assert(
    ownLedgerAccounts.rows[0].count === 1,
    "rls shows only the current account's ledger account",
  )

  const ownPostings = await testClient.query("select count(*)::int as count from finance.postings")
  assert(
    ownPostings.rows[0].count === 5,
    "rls shows only postings on the current account's ledger and escrow",
  )

  const ownEntries = await testClient.query(
    "select count(*)::int as count from finance.journal_entries",
  )
  assert(
    ownEntries.rows[0].count === 4,
    "rls shows only journal entries touching the current account",
  )

  const ownProviderReferences = await testClient.query(
    "select count(*)::int as count from finance.provider_references",
  )
  assert(
    ownProviderReferences.rows[0].count === 1,
    "rls shows only provider references linked to the current account",
  )

  const ownEscrowAccounts = await testClient.query(
    "select count(*)::int as count from finance.escrow_accounts",
  )
  assert(
    ownEscrowAccounts.rows[0].count === 1,
    "rls shows only the current account's escrow reservations",
  )

  const ownPayoutAccounts = await testClient.query(
    "select count(*)::int as count from finance.payout_accounts",
  )
  assert(
    ownPayoutAccounts.rows[0].count === 1,
    "rls shows only the current account's payout accounts",
  )

  // Tier rows are visible to every account; the CBN seeds make the count
  // configuration-dependent, so assert the shape rather than a literal.
  const ownLimitRows = await testClient.query("select account_id, tier from finance.limits")
  assert(ownLimitRows.rows.length > 0, "rls shows the tier limits to the current account")
  assert(
    ownLimitRows.rows.every((row) => row.account_id === null && row.tier !== null),
    "rls shows tier limits and no other account's overrides",
  )

  const ownWalletBalance = await testClient.query(
    `select available::text, pending::text, total::text
       from finance.wallet_balances
      where currency = 'NGN'`,
  )
  assert(ownWalletBalance.rowCount === 1, "the wallet view shows only the current account")
  assert(
    ownWalletBalance.rows[0].available === "7.0000" &&
      ownWalletBalance.rows[0].pending === "3.0000" &&
      ownWalletBalance.rows[0].total === "10.0000",
    "the wallet figures reconcile to the current account's postings",
  )

  const ownStatement = await testClient.query(
    "select count(*)::int as count from finance.wallet_statement",
  )
  assert(
    ownStatement.rows[0].count === 4,
    "the statement is owner-scoped and lists only wallet postings",
  )

  let reconciliationReadDenied = false
  await testClient.query("savepoint finance_reconciliation_denied")
  try {
    await testClient.query("select count(*)::int as count from finance.reconciliation_runs")
  } catch (error) {
    reconciliationReadDenied = error?.code === "42501"
    await testClient.query("rollback to savepoint finance_reconciliation_denied")
  }
  assert(reconciliationReadDenied, "reconciliation records require an audited administrator read")

  let ledgerInsertDenied = false
  await testClient.query("savepoint finance_insert_denied")
  try {
    await testClient.query(
      `insert into finance.ledger_accounts (kind, owner_type, owner_id, currency)
       values ('user_wallet', 'account', $1, 'NGN')`,
      [accountId],
    )
  } catch (error) {
    ledgerInsertDenied = error?.code === "42501"
    await testClient.query("rollback to savepoint finance_insert_denied")
  }
  assert(ledgerInsertDenied, "the api role cannot create a ledger account")

  const contextAccount = await testClient.query(
    "select platform.current_account_id() as account_id",
  )
  assert(
    contextAccount.rows[0].account_id === accountId,
    "the identity context is transaction-scoped",
  )

  const unknownLookup = await testClient.query(
    "select * from identity.find_login_credential('nobody@example.test')",
  )
  assert(unknownLookup.rowCount === 0, "pre-auth lookup returns nothing for an unknown email")

  const closedLookup = await testClient.query(
    "select * from identity.find_login_credential('closed@example.test')",
  )
  assert(closedLookup.rowCount === 0, "pre-auth lookup refuses a closed account")

  let crossProfileRejected = false
  await testClient.query("savepoint profile_cross_account")
  try {
    await testClient.query(
      "insert into profile.profiles (account_id, display_name) values ($1, 'Blocked')",
      [secondAccountId],
    )
  } catch (error) {
    crossProfileRejected = error?.code === "42501"
    await testClient.query("rollback to savepoint profile_cross_account")
  }
  assert(crossProfileRejected, "rls blocks a cross-account profile write")

  let grantListDenied = false
  await testClient.query("savepoint grant_list_denied")
  try {
    await testClient.query("select * from identity.list_grants($1, 'test')", [userId])
  } catch (error) {
    grantListDenied = error?.code === "42501"
    await testClient.query("rollback to savepoint grant_list_denied")
  }
  assert(grantListDenied, "grant listing requires a grant-management grant")

  const lookup = await testClient.query(
    "select user_id, account_id from identity.find_login_credential('founder@example.test')",
  )
  assert(lookup.rowCount === 1, "pre-auth lookup returns one credential")
  assert(lookup.rows[0].user_id === userId, "pre-auth lookup returns the right user")
  await testClient.query("reset role")
  await testClient.query("commit")

  // The write path is tested in its own transaction: the service always starts
  // a fresh transaction, sets the identity, inserts the entry and postings, and
  // commits once.
  await testClient.query("begin")
  await testClient.query("set role hivorr_api")
  await testClient.query("select platform.set_identity_context($1, $2)", [accountId, userId])
  const writeContext = await testClient.query("select platform.current_account_id() as account_id")
  assert(
    writeContext.rows[0].account_id === accountId,
    "the write transaction carries the account context",
  )
  const apiEntry = await testClient.query(
    `insert into finance.journal_entries
       (kind, reference, currency, created_by)
     values ('deposit', 'DEP-API-0001', 'NGN', $1)
     returning id`,
    [userId],
  )
  assert(
    apiEntry.rowCount === 1,
    "the api role may append a journal entry with an identity context",
  )
  const apiPostings = await testClient.query(
    `insert into finance.postings
       (entry_id, ledger_account_id, direction, amount, currency)
     values ($1, $2, 'debit', 7.0000, 'NGN'),
            ($1, $3, 'credit', 7.0000, 'NGN')`,
    [apiEntry.rows[0].id, walletLedgerId, clearingLedgerId],
  )
  assert(
    apiPostings.rowCount === 2,
    "the api role may append balanced postings with an identity context",
  )
  await testClient.query("reset role")
  await testClient.query("commit")

  // Escrow lifecycle: the API may open an escrow reservation and flag a
  // dispute, but release, refund and cancellation are disabled until BD-D03.
  const lifecycleRef = "00000000-0000-7000-8000-0000000000aa"
  await testClient.query("begin")
  await testClient.query("set role hivorr_api")
  await testClient.query("select platform.set_identity_context($1, $2)", [accountId, userId])

  let nonEscrowLedgerDenied = false
  await testClient.query("savepoint ledger_kind_guard")
  try {
    await testClient.query(
      `insert into finance.ledger_accounts (kind, owner_type, owner_id, currency)
       values ('user_wallet', 'account', $1, 'NGN')`,
      [accountId],
    )
  } catch (error) {
    nonEscrowLedgerDenied = error?.code === "42501"
    await testClient.query("rollback to savepoint ledger_kind_guard")
  }
  assert(nonEscrowLedgerDenied, "the api may create an escrow ledger account but no other kind")

  const lifecycleLedgerId = (await testClient.query("select platform.uuidv7() as id")).rows[0].id
  await testClient.query(
    `insert into finance.ledger_accounts
       (id, kind, owner_type, owner_id, currency)
     values ($1, 'escrow', 'activity', $2, 'NGN')`,
    [lifecycleLedgerId, lifecycleRef],
  )
  const lifecycleEscrow = await testClient.query(
    `insert into finance.escrow_accounts
       (ledger_account_id, payer_account_id, activity_id, activity_ref, currency)
     values ($1, $2, 'services.hire', $3, 'NGN')
     returning id`,
    [lifecycleLedgerId, accountId, lifecycleRef],
  )
  const lifecycleEscrowId = lifecycleEscrow.rows[0].id
  assert(lifecycleEscrow.rowCount === 1, "the api may open an escrow reservation")

  const disputed = await testClient.query(
    "update finance.escrow_accounts set state = 'disputed' where id = $1",
    [lifecycleEscrowId],
  )
  assert(disputed.rowCount === 1, "a held escrow may be flagged as disputed")

  let releaseDenied = false
  await testClient.query("savepoint escrow_release_guard")
  try {
    await testClient.query("update finance.escrow_accounts set state = 'released' where id = $1", [
      lifecycleEscrowId,
    ])
  } catch (error) {
    releaseDenied = error?.code === "23514"
    await testClient.query("rollback to savepoint escrow_release_guard")
  }
  assert(releaseDenied, "a disputed release requires resolved_at under BD-D03")
  const disputedRelease = await testClient.query(
    `update finance.escrow_accounts
        set state = 'released', resolved_at = now()
      where id = $1
      returning state, resolved_at`,
    [lifecycleEscrowId],
  )
  assert(
    disputedRelease.rowCount === 1 &&
      disputedRelease.rows[0].state === "released" &&
      disputedRelease.rows[0].resolved_at !== null,
    "a disputed release is allowed under BD-D03 with resolved_at",
  )
  const lifecycleRef3 = "00000000-0000-7000-8000-0000000000ac"
  const lifecycleLedgerId3 = (await testClient.query("select platform.uuidv7() as id")).rows[0].id
  await testClient.query(
    `insert into finance.ledger_accounts
       (id, kind, owner_type, owner_id, currency)
     values ($1, 'escrow', 'activity', $2, 'NGN')`,
    [lifecycleLedgerId3, lifecycleRef3],
  )
  const lifecycleEscrow3 = await testClient.query(
    `insert into finance.escrow_accounts
       (ledger_account_id, payer_account_id, activity_id, activity_ref, currency)
     values ($1, $2, 'services.hire', $3, 'NGN')
     returning id`,
    [lifecycleLedgerId3, accountId, lifecycleRef3],
  )
  const refundedEscrow = await testClient.query(
    `update finance.escrow_accounts
        set state = 'refunded', resolved_at = now()
      where id = $1
      returning state, resolved_at`,
    [lifecycleEscrow3.rows[0].id],
  )
  assert(
    refundedEscrow.rowCount === 1 && refundedEscrow.rows[0].state === "refunded",
    "a held escrow may be refunded under BD-D03",
  )
  const lifecycleRef4 = "00000000-0000-7000-8000-0000000000ad"
  const lifecycleLedgerId4 = (await testClient.query("select platform.uuidv7() as id")).rows[0].id
  await testClient.query(
    `insert into finance.ledger_accounts
       (id, kind, owner_type, owner_id, currency)
     values ($1, 'escrow', 'activity', $2, 'NGN')`,
    [lifecycleLedgerId4, lifecycleRef4],
  )
  const lifecycleEscrow4 = await testClient.query(
    `insert into finance.escrow_accounts
       (ledger_account_id, payer_account_id, activity_id, activity_ref, currency)
     values ($1, $2, 'services.hire', $3, 'NGN')
     returning id`,
    [lifecycleLedgerId4, accountId, lifecycleRef4],
  )
  const cancelledEscrow = await testClient.query(
    `update finance.escrow_accounts
        set state = 'cancelled', resolved_at = now()
      where id = $1
      returning state, resolved_at`,
    [lifecycleEscrow4.rows[0].id],
  )
  assert(
    cancelledEscrow.rowCount === 1 && cancelledEscrow.rows[0].state === "cancelled",
    "a held escrow may be cancelled before deliverable submission under BD-D03",
  )

  const lifecycleRef2 = "00000000-0000-7000-8000-0000000000ab"
  const lifecycleLedgerId2 = (await testClient.query("select platform.uuidv7() as id")).rows[0].id
  await testClient.query(
    `insert into finance.ledger_accounts
       (id, kind, owner_type, owner_id, currency)
     values ($1, 'escrow', 'activity', $2, 'NGN')`,
    [lifecycleLedgerId2, lifecycleRef2],
  )
  const lifecycleEscrow2 = await testClient.query(
    `insert into finance.escrow_accounts
       (ledger_account_id, payer_account_id, activity_id, activity_ref, currency)
     values ($1, $2, 'services.hire', $3, 'NGN')
     returning id`,
    [lifecycleLedgerId2, accountId, lifecycleRef2],
  )
  const releasedEscrow = await testClient.query(
    `update finance.escrow_accounts
        set state = 'released', resolved_at = now()
      where id = $1
      returning state, resolved_at`,
    [lifecycleEscrow2.rows[0].id],
  )
  assert(
    releasedEscrow.rowCount === 1 &&
      releasedEscrow.rows[0].state === "released" &&
      releasedEscrow.rows[0].resolved_at !== null,
    "a held escrow may be released under BD-D03",
  )
  let invalidTransitionRejected = false
  await testClient.query("savepoint escrow_invalid_transition")
  try {
    await testClient.query("update finance.escrow_accounts set state = 'held' where id = $1", [
      lifecycleEscrowId,
    ])
  } catch (error) {
    invalidTransitionRejected = error?.code === "23514"
    await testClient.query("rollback to savepoint escrow_invalid_transition")
  }
  assert(invalidTransitionRejected, "an undefined escrow transition is refused")

  const providerReferenceRow = await testClient.query(
    `insert into finance.provider_references
       (account_id, provider, provider_reference, direction, status, amount,
        currency)
     values ($1, 'vfd', 'VFD-API-0001', 'deposit', 'received', 7.0000, 'NGN')
     returning id`,
    [accountId],
  )
  assert(
    providerReferenceRow.rowCount === 1,
    "the api may record a provider reference for its account",
  )

  const linkedProviderReference = await testClient.query(
    `update finance.provider_references
        set status = 'posted',
            journal_entry_id = $1,
            updated_at = now()
      where provider = 'vfd' and provider_reference = 'VFD-API-0001'`,
    [depositEntryId],
  )
  assert(
    linkedProviderReference.rowCount === 1,
    "the api may link a provider reference to its journal entry",
  )

  let duplicateProviderEventRejected = false
  await testClient.query("savepoint provider_reference_duplicate")
  try {
    await testClient.query(
      `insert into finance.provider_references
         (account_id, provider, provider_reference, direction, status, amount,
          currency)
       values ($1, 'vfd', 'VFD-API-0001', 'deposit', 'received', 7.0000, 'NGN')`,
      [accountId],
    )
  } catch (error) {
    duplicateProviderEventRejected = error?.code === "23505"
    await testClient.query("rollback to savepoint provider_reference_duplicate")
  }
  assert(duplicateProviderEventRejected, "a provider reference is stored once")

  await testClient.query("reset role")
  await testClient.query("commit")

  const adjustmentLedger = await testClient.query(
    `insert into finance.ledger_accounts (kind, owner_type, currency)
     values ('adjustment', 'platform', 'NGN')
     returning id`,
  )
  const adjustmentLedgerId = adjustmentLedger.rows[0].id

  await testClient.query("begin")
  const scopedKeyEntry = await testClient.query(
    `insert into finance.journal_entries
       (kind, reference, currency, idempotency_key, created_by)
     values ('adjustment', 'IDEM-SCOPE-0001', 'NGN', 'IDEM-SCOPE-1', $1)
     returning id`,
    [userId],
  )
  await testClient.query(
    `insert into finance.postings
       (entry_id, ledger_account_id, direction, amount, currency)
     values ($1, $2, 'debit', 1.0000, 'NGN'),
            ($1, $3, 'credit', 1.0000, 'NGN')`,
    [scopedKeyEntry.rows[0].id, clearingLedgerId, adjustmentLedgerId],
  )
  await testClient.query("commit")

  let duplicateIdempotencyKeyRejected = false
  try {
    await testClient.query(
      `insert into finance.journal_entries
         (kind, reference, currency, idempotency_key, created_by)
       values ('adjustment', 'IDEM-SCOPE-0002', 'NGN', 'IDEM-SCOPE-1', $1)`,
      [userId],
    )
  } catch (error) {
    duplicateIdempotencyKeyRejected = error?.code === "23505"
  }
  assert(duplicateIdempotencyKeyRejected, "the same creator cannot reuse an idempotency key")

  await testClient.query("begin")
  const otherCreatorEntry = await testClient.query(
    `insert into finance.journal_entries
       (kind, reference, currency, idempotency_key, created_by)
     values ('adjustment', 'IDEM-SCOPE-0003', 'NGN', 'IDEM-SCOPE-1', $1)
     returning id`,
    [secondUserId],
  )
  await testClient.query(
    `insert into finance.postings
       (entry_id, ledger_account_id, direction, amount, currency)
     values ($1, $2, 'debit', 1.0000, 'NGN'),
            ($1, $3, 'credit', 1.0000, 'NGN')`,
    [otherCreatorEntry.rows[0].id, clearingLedgerId, adjustmentLedgerId],
  )
  await testClient.query("commit")
  assert(otherCreatorEntry.rowCount === 1, "two creators may use the same idempotency key")

  await testClient.query("begin")
  await testClient.query("set role hivorr_api")
  await testClient.query("select platform.set_identity_context($1, $2)", [
    secondAccountId,
    secondUserId,
  ])
  const foreignLedgerAccounts = await testClient.query(
    "select count(*)::int as count from finance.ledger_accounts",
  )
  assert(foreignLedgerAccounts.rows[0].count === 0, "rls hides another account's ledger account")
  const foreignPostings = await testClient.query(
    "select count(*)::int as count from finance.postings",
  )
  assert(foreignPostings.rows[0].count === 0, "rls hides another account's postings")
  const foreignLimitRows = await testClient.query("select account_id, tier from finance.limits")
  assert(foreignLimitRows.rows.length > 0, "tier limits are visible to every account")
  assert(
    foreignLimitRows.rows.every(
      (row) => row.account_id === null || row.account_id === secondAccountId,
    ),
    "rls hides another account's limit overrides",
  )
  assert(
    foreignLimitRows.rows.filter((row) => row.account_id === secondAccountId).length === 1,
    "rls shows this account's own override",
  )
  const foreignWallet = await testClient.query(
    "select count(*)::int as count from finance.wallet_balances",
  )
  assert(foreignWallet.rows[0].count === 0, "the wallet view hides another account's figures")
  const foreignStatement = await testClient.query(
    "select count(*)::int as count from finance.wallet_statement",
  )
  assert(
    foreignStatement.rows[0].count === 0,
    "the statement view hides another account's postings",
  )
  const foreignEscrowUpdate = await testClient.query(
    "update finance.escrow_accounts set state = 'disputed' where id = $1",
    [lifecycleEscrowId],
  )
  assert(foreignEscrowUpdate.rowCount === 0, "rls blocks another account's escrow transition")
  const foreignProviderReferences = await testClient.query(
    "select count(*)::int as count from finance.provider_references",
  )
  assert(
    foreignProviderReferences.rows[0].count === 0,
    "rls hides another account's provider references",
  )
  await testClient.query("reset role")
  await testClient.query("commit")

  await testClient.query("begin")
  await testClient.query("set role hivorr_api")
  const noContext = await testClient.query("select count(*)::int as count from identity.users")
  assert(noContext.rows[0].count === 0, "rls denies without an identity context")
  const noContextProfiles = await testClient.query(
    "select count(*)::int as count from profile.profiles",
  )
  assert(noContextProfiles.rows[0].count === 0, "profile rls denies without an identity context")
  const noContextActivations = await testClient.query(
    "select count(*)::int as count from profile.activity_activations",
  )
  assert(
    noContextActivations.rows[0].count === 0,
    "activation rls denies without an identity context",
  )
  const noContextSessions = await testClient.query(
    "select count(*)::int as count from identity.sessions",
  )
  assert(noContextSessions.rows[0].count === 0, "session rls denies without an identity context")
  const noContextLedger = await testClient.query(
    "select count(*)::int as count from finance.ledger_accounts",
  )
  assert(noContextLedger.rows[0].count === 0, "ledger rls denies without an identity context")
  const noContextPostings = await testClient.query(
    "select count(*)::int as count from finance.postings",
  )
  assert(noContextPostings.rows[0].count === 0, "posting rls denies without an identity context")
  const noContextLimits = await testClient.query(
    "select count(*)::int as count from finance.limits",
  )
  assert(noContextLimits.rows[0].count === 0, "limit rls denies without an identity context")
  const noContextWallet = await testClient.query(
    "select count(*)::int as count from finance.wallet_balances",
  )
  assert(noContextWallet.rows[0].count === 0, "wallet view rls denies without an identity context")
  const noContextStatement = await testClient.query(
    "select count(*)::int as count from finance.wallet_statement",
  )
  assert(
    noContextStatement.rows[0].count === 0,
    "statement view rls denies without an identity context",
  )

  let noContextEntryDenied = false
  await testClient.query("savepoint finance_no_context_insert")
  try {
    await testClient.query(
      `insert into finance.journal_entries (kind, reference, currency)
       values ('adjustment', 'ADJ-NO-CONTEXT', 'NGN')`,
    )
  } catch (error) {
    noContextEntryDenied = error?.code === "42501"
    await testClient.query("rollback to savepoint finance_no_context_insert")
  }
  assert(noContextEntryDenied, "the ledger insert policy fails closed without an identity context")
  await testClient.query("reset role")
  await testClient.query("commit")

  await testClient.query("begin")
  await testClient.query("set role hivorr_api")
  await testClient.query("select platform.set_identity_context($1, $2)", [accountId, userId])

  let limitWriteDenied = false
  await testClient.query("savepoint limit_permission_guard")
  try {
    await testClient.query(
      `insert into finance.limits
         (account_id, limit_type, currency, amount, period, effective_from)
       values ($1, 'deposit', 'NGN', 10.0000, 'daily', '2030-01-01')`,
      [accountId],
    )
  } catch (error) {
    limitWriteDenied = error?.code === "42501"
    await testClient.query("rollback to savepoint limit_permission_guard")
  }
  assert(limitWriteDenied, "a user without configuration.write cannot create a limit")

  await testClient.query("reset role")
  await testClient.query("commit")

  await testClient.query("begin")
  await testClient.query("set role hivorr_api")
  await testClient.query("select platform.set_identity_context($1, $2)", [accountId, actorId])
  const writtenLimit = await testClient.query(
    `insert into finance.limits
       (account_id, limit_type, currency, amount, period, effective_from,
        created_by)
     values ($1, 'deposit', 'NGN', 123.0000, 'daily', '2030-01-01', $2)
     returning id`,
    [emptyAccount.rows[0].id, actorId],
  )
  assert(writtenLimit.rowCount === 1, "a configuration writer may add an effective-dated limit")

  let duplicateLimitRejected = false
  await testClient.query("savepoint limit_duplicate_guard")
  try {
    await testClient.query(
      `insert into finance.limits
         (account_id, limit_type, currency, amount, period, effective_from,
          created_by)
       values ($1, 'deposit', 'NGN', 123.0000, 'daily', '2030-01-01', $2)`,
      [emptyAccount.rows[0].id, actorId],
    )
  } catch (error) {
    duplicateLimitRejected = error?.code === "23505"
    await testClient.query("rollback to savepoint limit_duplicate_guard")
  }
  assert(duplicateLimitRejected, "a duplicate limit scope and effective date is refused")

  await testClient.query("reset role")
  await testClient.query("commit")

  await testClient.query("begin")
  await testClient.query("set role hivorr_api")
  await testClient.query("select platform.set_identity_context($1, $2)", [accountId, userId])
  const foreignLimit = await testClient.query(
    "select count(*)::int as count from finance.limits where account_id = $1",
    [emptyAccount.rows[0].id],
  )
  assert(
    foreignLimit.rows[0].count === 0,
    "an ordinary account cannot read another account's limit override",
  )
  await testClient.query("reset role")
  await testClient.query("commit")

  const roleAttributes = await testClient.query(
    "select rolname, rolcanlogin, rolsuper, rolbypassrls, rolcreatedb, rolcreaterole from pg_roles where rolname like 'hivorr_%' order by rolname",
  )
  assert(roleAttributes.rowCount === 5, "five application roles exist")
  for (const role of roleAttributes.rows) {
    assert(role.rolcanlogin === false, `${role.rolname} cannot log in`)
    assert(role.rolsuper === false, `${role.rolname} is not superuser`)
    assert(role.rolbypassrls === false, `${role.rolname} cannot bypass RLS`)
    assert(role.rolcreatedb === false, `${role.rolname} cannot create databases`)
    assert(role.rolcreaterole === false, `${role.rolname} cannot create roles`)
  }

  // The API role has USAGE but not CREATE, and no TRUNCATE or ALTER rights.
  await testClient.query("begin")
  await testClient.query("set role hivorr_api")

  let ddlDenied = false
  await testClient.query("savepoint ddl_probe")
  try {
    await testClient.query("create table identity.ddl_probe (id int)")
  } catch (error) {
    ddlDenied = error?.code === "42501"
    await testClient.query("rollback to savepoint ddl_probe")
  }
  assert(ddlDenied, "api role cannot create tables")

  let alterDenied = false
  await testClient.query("savepoint alter_probe")
  try {
    await testClient.query("alter table platform.audit_log add column probe int")
  } catch (error) {
    alterDenied = error?.code === "42501"
    await testClient.query("rollback to savepoint alter_probe")
  }
  assert(alterDenied, "api role cannot alter tables")

  let truncateDenied = false
  await testClient.query("savepoint truncate_probe")
  try {
    await testClient.query("truncate platform.audit_log")
  } catch (error) {
    truncateDenied = error?.code === "42501"
    await testClient.query("rollback to savepoint truncate_probe")
  }
  assert(truncateDenied, "api role cannot truncate audit records")

  await testClient.query("reset role")
  await testClient.query("commit")

  // A function created after the migrations inherits the closed default.
  await testClient.query(
    "create function platform.default_privilege_probe() returns int language sql as $$ select 1 $$",
  )
  const probe = await testClient.query(
    "select has_function_privilege('hivorr_api', 'platform.default_privilege_probe()', 'execute') as allowed",
  )
  assert(probe.rows[0].allowed === false, "new functions start closed to the api role")
  await testClient.query("drop function platform.default_privilege_probe()")

  const workerIdentity = await testClient.query(
    "select has_table_privilege('hivorr_worker', 'identity.users', 'select') as allowed",
  )
  assert(workerIdentity.rows[0].allowed === false, "worker role cannot read identity users")

  const readonlyAudit = await testClient.query(
    "select has_table_privilege('hivorr_readonly', 'platform.audit_log', 'insert') as allowed",
  )
  assert(readonlyAudit.rows[0].allowed === false, "readonly role cannot append audit records")

  // ---- Verification lanes, cases, submissions, evidence and decisions (EP-02-010) ----
  const lanes = await testClient.query(
    "select key from profile.verification_lanes order by sort_order",
  )
  assert(
    JSON.stringify(lanes.rows.map((row) => row.key)) ===
      JSON.stringify(["identity", "kyc", "trade", "seller", "logistics", "business"]),
    "the six verification lanes are seeded in display order",
  )

  const laneWrite = await testClient.query(
    "select has_table_privilege('hivorr_api', 'profile.verification_lanes', 'insert') as allowed",
  )
  assert(laneWrite.rows[0].allowed === false, "the api role cannot add a verification lane")

  const business = await testClient.query(
    `insert into profile.businesses
       (account_id, trading_name, legal_name, registration_number)
     values ($1, 'Kuti Sema Trading', 'Kuti Sema Enterprises Ltd', 'RC-1234567')
     returning id`,
    [accountId],
  )
  assert(business.rowCount === 1, "a business profile is stored for the account")

  let duplicateBusinessRejected = false
  try {
    await testClient.query(
      `insert into profile.businesses
         (account_id, trading_name, legal_name, registration_number)
       values ($1, 'Second Trading', 'Second Legal Ltd', 'RC-7654321')`,
      [accountId],
    )
  } catch (error) {
    duplicateBusinessRejected = error?.code === "23505"
  }
  assert(duplicateBusinessRejected, "one business profile exists per account")

  let invalidBusinessRejected = false
  try {
    await testClient.query(
      `insert into profile.businesses
         (account_id, trading_name, legal_name, registration_number)
       values ($1, '   ', 'Legal Ltd', 'RC-1')`,
      [secondAccountId],
    )
  } catch (error) {
    invalidBusinessRejected = error?.code === "23514"
  }
  assert(invalidBusinessRejected, "a business requires a trading name")

  let invalidLaneRejected = false
  try {
    await testClient.query(
      "insert into profile.verification_cases (account_id, lane) values ($1, 'address')",
      [accountId],
    )
  } catch (error) {
    invalidLaneRejected = error?.code === "23503"
  }
  assert(invalidLaneRejected, "an unknown verification lane is refused")

  const verificationCase = await testClient.query(
    "insert into profile.verification_cases (account_id, lane) values ($1, 'identity') returning id",
    [accountId],
  )
  const verificationCaseId = verificationCase.rows[0].id

  let duplicateCaseRejected = false
  try {
    await testClient.query(
      "insert into profile.verification_cases (account_id, lane) values ($1, 'identity')",
      [accountId],
    )
  } catch (error) {
    duplicateCaseRejected = error?.code === "23505"
  }
  assert(duplicateCaseRejected, "one verification case exists per account and lane")

  const openSubmission = await testClient.query(
    `insert into profile.verification_submissions
       (case_id, account_id, lane, state, submitted_at)
     values ($1, $2, 'identity', 'SUBMITTED', now()) returning id`,
    [verificationCaseId, accountId],
  )
  const submissionId = openSubmission.rows[0].id

  let secondOpenRejected = false
  try {
    await testClient.query(
      `insert into profile.verification_submissions (case_id, account_id, lane, state)
       values ($1, $2, 'identity', 'DRAFT')`,
      [verificationCaseId, accountId],
    )
  } catch (error) {
    secondOpenRejected = error?.code === "23505"
  }
  assert(secondOpenRejected, "one active submission per lane is enforced")

  await testClient.query(
    "update profile.verification_submissions set state = 'UNDER_REVIEW' where id = $1",
    [submissionId],
  )
  await testClient.query(
    "update profile.verification_submissions set state = 'REJECTED', decided_at = now() where id = $1",
    [submissionId],
  )
  const resubmission = await testClient.query(
    `insert into profile.verification_submissions
       (case_id, account_id, lane, state, submitted_at)
     values ($1, $2, 'identity', 'SUBMITTED', now()) returning id`,
    [verificationCaseId, accountId],
  )
  assert(resubmission.rowCount === 1, "a rejected attempt frees the lane for resubmission")

  let badDigestRejected = false
  try {
    await testClient.query(
      `insert into profile.verification_evidence
         (submission_id, account_id, object_key, content_type, size_bytes, sha256)
       values ($1, $2, 'kyc/bad.pdf', 'application/pdf', 1024, 'not-a-digest')`,
      [submissionId, accountId],
    )
  } catch (error) {
    badDigestRejected = error?.code === "23514"
  }
  assert(badDigestRejected, "evidence requires a sha-256 digest")

  const evidence = await testClient.query(
    `insert into profile.verification_evidence
       (submission_id, account_id, object_key, content_type, size_bytes, sha256)
     values ($1, $2, 'kyc/id.pdf', 'application/pdf', 2048, $3) returning id`,
    [submissionId, accountId, "c".repeat(64)],
  )
  assert(evidence.rowCount === 1, "evidence stores a private object reference")
  const evidenceId = evidence.rows[0].id

  const decision = await testClient.query(
    `insert into profile.verification_decisions
       (case_id, submission_id, account_id, lane, decision, reason_code, reason, decided_by)
     values ($1, $2, $3, 'identity', 'APPROVED', 'evidence_verified',
             'all documents verified', $4)
     returning id`,
    [verificationCaseId, submissionId, accountId, actorId],
  )
  const decisionId = decision.rows[0].id

  let decisionUpdateRejected = false
  try {
    await testClient.query(
      "update profile.verification_decisions set reason = 'edited' where id = $1",
      [decisionId],
    )
  } catch (error) {
    decisionUpdateRejected = error?.code === "P0001"
  }
  assert(decisionUpdateRejected, "verification decisions are append-only")

  const decisionInsert = await testClient.query(
    "select has_table_privilege('hivorr_api', 'profile.verification_decisions', 'insert') as allowed",
  )
  assert(
    decisionInsert.rows[0].allowed === false,
    "the api role cannot record a verification decision directly",
  )

  // The control portal shares the lane vocabulary (CP-019): the review table now
  // references the registry instead of carrying its own list.
  const reviewCase = await testClient.query(
    `select * from admin.create_case(
       $1, 'verification_review', 'Seller verification', 'seller lane review',
       'normal', 'medium', null, 'control review lane test'
     )`,
    [actorId],
  )
  await testClient.query(
    "insert into admin.verification_reviews (case_id, lane) values ($1, 'seller')",
    [reviewCase.rows[0].id],
  )
  const reviewLane = await testClient.query(
    "select lane from admin.verification_reviews where case_id = $1",
    [reviewCase.rows[0].id],
  )
  assert(reviewLane.rows[0].lane === "seller", "a review records an approved lane")

  const legacyReviewCase = await testClient.query(
    `select * from admin.create_case(
       $1, 'verification_review', 'Legacy lane', 'legacy lane review',
       'normal', 'medium', null, 'legacy lane refusal test'
     )`,
    [actorId],
  )
  let legacyLaneRejected = false
  try {
    await testClient.query(
      "insert into admin.verification_reviews (case_id, lane) values ($1, 'address')",
      [legacyReviewCase.rows[0].id],
    )
  } catch (error) {
    legacyLaneRejected = error?.code === "23503"
  }
  assert(legacyLaneRejected, "a control review cannot name a lane outside the approved six")

  // ---- Lane transitions, independence and the review freeze (EP-02-011) ----
  const laneStates = [
    "NOT_STARTED",
    "DRAFT",
    "SUBMITTED",
    "UNDER_REVIEW",
    "APPROVED",
    "REJECTED",
    "EXPIRED",
  ]
  const approvedPairs = new Set([
    "NOT_STARTED->DRAFT",
    "DRAFT->SUBMITTED",
    "DRAFT->NOT_STARTED",
    "SUBMITTED->UNDER_REVIEW",
    "SUBMITTED->DRAFT",
    "SUBMITTED->EXPIRED",
    "UNDER_REVIEW->APPROVED",
    "UNDER_REVIEW->REJECTED",
    "APPROVED->EXPIRED",
    "REJECTED->DRAFT",
    "EXPIRED->DRAFT",
  ])
  for (const from of laneStates) {
    for (const to of laneStates) {
      const result = await testClient.query(
        "select profile.verification_transition_allowed($1, $2) as allowed",
        [from, to],
      )
      assert(
        result.rows[0].allowed === (from === to || approvedPairs.has(`${from}->${to}`)),
        `lane transition ${from}->${to} matches the approved table`,
      )
    }
  }

  const resubmissionId = resubmission.rows[0].id
  let earlyApprovalRejected = false
  try {
    await testClient.query(
      "update profile.verification_submissions set state = 'APPROVED' where id = $1",
      [resubmissionId],
    )
  } catch (error) {
    earlyApprovalRejected = error?.code === "23514"
  }
  assert(earlyApprovalRejected, "a submission cannot be approved before it is under review")

  await testClient.query(
    "update profile.verification_submissions set state = 'UNDER_REVIEW' where id = $1",
    [resubmissionId],
  )

  let frozenRejected = false
  try {
    await testClient.query(
      "update profile.profiles set display_name = 'Changed During Review' where account_id = $1",
      [accountId],
    )
  } catch (error) {
    frozenRejected = error?.code === "23514"
  }
  assert(frozenRejected, "identity fields are frozen while a submission is under review")

  const bioDuringReview = await testClient.query(
    "update profile.profiles set bio = 'updated during review' where account_id = $1 returning bio",
    [accountId],
  )
  assert(bioDuringReview.rowCount === 1, "non-identity profile fields stay editable during review")

  await testClient.query(
    "update profile.verification_submissions set state = 'REJECTED', decided_at = now() where id = $1",
    [resubmissionId],
  )
  const afterReject = await testClient.query(
    "update profile.profiles set display_name = 'Changed After Review' where account_id = $1 returning display_name",
    [accountId],
  )
  assert(afterReject.rowCount === 1, "the freeze lifts after rejection")

  await testClient.query(
    "insert into profile.verification_cases (account_id, lane) values ($1, 'trade')",
    [accountId],
  )
  for (const state of ["DRAFT", "SUBMITTED", "UNDER_REVIEW", "APPROVED"]) {
    await testClient.query(
      "update profile.verification_cases set state = $2 where account_id = $1 and lane = 'identity'",
      [accountId, state],
    )
  }
  const tradeState = await testClient.query(
    "select state from profile.verification_cases where account_id = $1 and lane = 'trade'",
    [accountId],
  )
  assert(tradeState.rows[0].state === "NOT_STARTED", "approving one lane leaves another untouched")

  let reopenRejected = false
  try {
    await testClient.query(
      "update profile.verification_cases set state = 'DRAFT' where account_id = $1 and lane = 'identity'",
      [accountId],
    )
  } catch (error) {
    reopenRejected = error?.code === "23514"
  }
  assert(reopenRejected, "an approved lane cannot be reopened")

  let skippedStateRejected = false
  try {
    await testClient.query(
      "update profile.verification_cases set state = 'APPROVED' where account_id = $1 and lane = 'trade'",
      [accountId],
    )
  } catch (error) {
    skippedStateRejected = error?.code === "23514"
  }
  assert(skippedStateRejected, "a lane cannot skip straight to approved")

  // ---- Evidence scan transitions (EP-02-012, scanning slice) ----
  const scanStates = ["PENDING", "CLEAN", "INFECTED", "FAILED"]
  const approvedScans = new Set(["PENDING->CLEAN", "PENDING->INFECTED", "PENDING->FAILED"])
  for (const from of scanStates) {
    for (const to of scanStates) {
      const result = await testClient.query(
        "select profile.evidence_scan_transition_allowed($1, $2) as allowed",
        [from, to],
      )
      assert(
        result.rows[0].allowed === (from === to || approvedScans.has(`${from}->${to}`)),
        `scan transition ${from}->${to} matches the approved table`,
      )
    }
  }

  const scanDecision = await testClient.query(
    "update profile.verification_evidence set scan_state = 'CLEAN' where id = $1 returning scan_state",
    [evidenceId],
  )
  assert(scanDecision.rows[0].scan_state === "CLEAN", "a pending file may be decided clean")

  let rescannedRejected = false
  try {
    await testClient.query(
      "update profile.verification_evidence set scan_state = 'INFECTED' where id = $1",
      [evidenceId],
    )
  } catch (error) {
    rescannedRejected = error?.code === "23514"
  }
  assert(rescannedRejected, "a decided scan cannot be changed")

  // ---- Scan jobs: claim, lease, result (EP-02-012, scanner slice) ----
  const apiEvidenceUpdate = await testClient.query(
    "select has_table_privilege('hivorr_api', 'profile.verification_evidence', 'update') as allowed",
  )
  assert(
    apiEvidenceUpdate.rows[0].allowed === false,
    "the api role still cannot update evidence directly; scanning goes through the functions",
  )
  for (const role of ["hivorr_api", "hivorr_worker"]) {
    for (const fn of [
      "profile.claim_evidence_for_scan(text,integer,bigint)",
      "profile.record_evidence_scan(uuid,text,text,text)",
      "profile.release_evidence_scan(uuid,text,text)",
    ]) {
      const held = await testClient.query(
        `select has_function_privilege('${role}', '${fn}', 'execute') as allowed`,
      )
      assert(held.rows[0].allowed === true, `${role} may execute ${fn}`)
    }
  }
  const publicClaim = await testClient.query(
    "select has_function_privilege('public', 'profile.claim_evidence_for_scan(text,integer,bigint)', 'execute') as allowed",
  )
  assert(publicClaim.rows[0].allowed === false, "the claim function is not executable by public")

  async function pendingEvidence(key) {
    const created = await testClient.query(
      `insert into profile.verification_evidence
         (submission_id, account_id, object_key, content_type, size_bytes, sha256)
       values ($1, $2, $3, 'application/pdf', 2048, $4) returning id`,
      [submissionId, accountId, key, "e".repeat(64)],
    )
    return created.rows[0].id
  }

  const firstScanId = await pendingEvidence("kyc/scan-one.pdf")
  await testClient.query("begin")
  await testClient.query("set local role hivorr_api")
  const apiClaim = await testClient.query(
    "select * from profile.claim_evidence_for_scan('worker-a', 10, 60000)",
  )
  await testClient.query("commit")
  assert(
    apiClaim.rows.some((row) => row.id === firstScanId),
    "a pending file is claimed through the function, past forced row level security",
  )
  assert(
    apiClaim.rows.every((row) => row.id !== evidenceId),
    "a decided file is never claimed",
  )
  assert(
    apiClaim.rows.find((row) => row.id === firstScanId).attempts === 1,
    "a claim counts one attempt",
  )

  const heldClaim = await testClient.query(
    "select * from profile.claim_evidence_for_scan('worker-b', 10, 60000)",
  )
  assert(
    heldClaim.rows.every((row) => row.id !== firstScanId),
    "a live lease is skipped by another worker",
  )

  let wrongWorkerRejected = false
  try {
    await testClient.query(
      "select profile.record_evidence_scan($1, 'worker-b', 'CLEAN', 'not my claim')",
      [firstScanId],
    )
  } catch (error) {
    wrongWorkerRejected = error?.code === "42501"
  }
  assert(wrongWorkerRejected, "another worker cannot decide a claimed file")

  let invalidScanStateRejected = false
  try {
    await testClient.query("select profile.record_evidence_scan($1, 'worker-a', 'BOGUS', null)", [
      firstScanId,
    ])
  } catch (error) {
    invalidScanStateRejected = error?.code === "22023"
  }
  assert(invalidScanStateRejected, "a scan result must be one of the terminal states")

  const recorded = await testClient.query(
    "select profile.record_evidence_scan($1, 'worker-a', 'CLEAN', 'stream: OK') as state",
    [firstScanId],
  )
  assert(recorded.rows[0].state === "CLEAN", "the holding worker records the result")
  const scannedRow = await testClient.query(
    "select scan_state, scanned_at, scan_claimed_by, scan_detail from profile.verification_evidence where id = $1",
    [firstScanId],
  )
  assert(scannedRow.rows[0].scanned_at !== null, "recording a result stamps the time")
  assert(scannedRow.rows[0].scan_claimed_by === null, "recording a result drops the claim")
  assert(scannedRow.rows[0].scan_detail === "stream: OK", "the scan detail is kept")

  let decidedAgainRejected = false
  try {
    await testClient.query(
      "select profile.record_evidence_scan($1, 'worker-a', 'INFECTED', null)",
      [firstScanId],
    )
  } catch (error) {
    decidedAgainRejected = error?.code === "23514"
  }
  assert(decidedAgainRejected, "a recorded result cannot be replaced")

  const releaseId = await pendingEvidence("kyc/scan-two.pdf")
  const releaseClaim = await testClient.query(
    "select * from profile.claim_evidence_for_scan('worker-a', 10, 60000)",
  )
  assert(
    releaseClaim.rows.some((row) => row.id === releaseId),
    "the next pending file is claimable after the first is decided",
  )
  const foreignRelease = await testClient.query(
    "select profile.release_evidence_scan($1, 'worker-b', 'not mine') as released",
    [releaseId],
  )
  assert(
    foreignRelease.rows[0].released === false,
    "a worker cannot release another worker's claim",
  )
  const ownRelease = await testClient.query(
    "select profile.release_evidence_scan($1, 'worker-a', 'transient scanner outage') as released",
    [releaseId],
  )
  assert(ownRelease.rows[0].released === true, "the holding worker releases its claim")
  const stillPending = await testClient.query(
    "select scan_state from profile.verification_evidence where id = $1",
    [releaseId],
  )
  assert(stillPending.rows[0].scan_state === "PENDING", "a released file stays pending")
  const deferred = await testClient.query(
    "select * from profile.claim_evidence_for_scan('worker-b', 10, 60000)",
  )
  assert(
    !deferred.rows.some((row) => row.id === releaseId),
    "a released file waits out its backoff instead of being re-claimed at once",
  )
  const retryAfter = await testClient.query(
    "select extract(epoch from (scan_next_attempt_at - now()))::double precision as secs from profile.verification_evidence where id = $1",
    [releaseId],
  )
  assert(
    retryAfter.rows[0].secs > 0 && retryAfter.rows[0].secs <= 30,
    "the first release schedules a 30-second backoff",
  )
  await testClient.query(
    "update profile.verification_evidence set scan_next_attempt_at = now() - interval '1 second' where id = $1",
    [releaseId],
  )
  const reclaimed = await testClient.query(
    "select * from profile.claim_evidence_for_scan('worker-b', 10, 60000)",
  )
  assert(
    reclaimed.rows.some((row) => row.id === releaseId),
    "a released file is claimable again once the backoff passes",
  )

  const leaseId = await pendingEvidence("kyc/scan-three.pdf")
  await testClient.query(
    "update profile.verification_evidence set scan_claimed_by = 'worker-dead', scan_claimed_at = now() - interval '2 minutes' where id = $1",
    [leaseId],
  )
  const afterLease = await testClient.query(
    "select * from profile.claim_evidence_for_scan('worker-b', 10, 60000)",
  )
  assert(
    afterLease.rows.some((row) => row.id === leaseId),
    "an expired lease is reclaimed, so a dead worker cannot strand a file",
  )

  let emptyWorkerRejected = false
  try {
    await testClient.query("select * from profile.claim_evidence_for_scan('   ', 10, 60000)")
  } catch (error) {
    emptyWorkerRejected = error?.code === "22023"
  }
  assert(emptyWorkerRejected, "a claim names its worker")

  // ---- Review integration and the immutable decision record (EP-02-015) ----
  async function openLane(lane, options = {}) {
    const created = await testClient.query(
      `insert into profile.verification_cases (account_id, lane, state)
       values ($1, $2, 'SUBMITTED') returning id`,
      [accountId, lane],
    )
    const submission = await testClient.query(
      `insert into profile.verification_submissions
         (case_id, account_id, lane, state, submitted_at, requested_kyc_tier)
       values ($1, $2, $3, 'SUBMITTED', now(), $4) returning id`,
      [created.rows[0].id, accountId, lane, options.requestedTier ?? null],
    )
    return { caseId: created.rows[0].id, submissionId: submission.rows[0].id }
  }

  async function underReview(lane) {
    const opened = await openLane(lane, { requestedTier: lane === "kyc" ? "tier_2" : null })
    const review = await testClient.query(
      "select * from admin.open_verification_review($1, $2, $3, $4)",
      [userId, accountId, opened.submissionId, `${lane} verification`],
    )
    await testClient.query(
      "update profile.verification_submissions set state = 'UNDER_REVIEW' where id = $1",
      [opened.submissionId],
    )
    await testClient.query(
      "update profile.verification_cases set state = 'UNDER_REVIEW' where id = $1",
      [opened.caseId],
    )
    return { ...opened, reviewCaseId: review.rows[0].case_id }
  }

  const seller = await underReview("seller")
  await testClient.query(
    `insert into profile.verification_evidence
       (submission_id, account_id, object_key, content_type, size_bytes, sha256, scan_state)
     values ($1, $2, 'seller/proof.pdf', 'application/pdf', 2048, $3, 'CLEAN')`,
    [seller.submissionId, accountId, "d".repeat(64)],
  )
  const queueRow = await testClient.query(
    "select lane, review_status, evidence_count from admin.list_verification_queue($1, '') q where q.case_id = $2",
    [actorId, seller.reviewCaseId],
  )
  assert(
    queueRow.rows[0]?.lane === "seller" &&
      queueRow.rows[0]?.review_status === "pending" &&
      Number(queueRow.rows[0]?.evidence_count) === 1,
    "the control queue shows the lane and the lane evidence count",
  )

  const subjectApprove = await testClient
    .query(
      "select * from admin.record_verification_decision($1, $2, 'approve', 'self approval attempt')",
      [userId, seller.reviewCaseId],
    )
    .then(
      () => false,
      (error) => error?.code === "42501",
    )
  assert(subjectApprove, "a subject cannot approve their own lane")

  await testClient.query(
    "select * from admin.record_verification_decision($1, $2, 'approve', 'documents verified')",
    [actorId, seller.reviewCaseId],
  )

  const approvedSubmission = await testClient.query(
    "select state, decided_at from profile.verification_submissions where id = $1",
    [seller.submissionId],
  )
  assert(
    approvedSubmission.rows[0].state === "APPROVED" && approvedSubmission.rows[0].decided_at,
    "approval moves the attempt and records when it was decided",
  )
  const approvedLane = await testClient.query(
    "select state from profile.verification_cases where id = $1",
    [seller.caseId],
  )
  assert(approvedLane.rows[0].state === "APPROVED", "approval moves the lane")
  const sellerDecision = await testClient.query(
    `select from_state, to_state, evidence_ids, decided_by, decision
       from profile.verification_decisions where submission_id = $1`,
    [seller.submissionId],
  )
  assert(
    sellerDecision.rows[0].decision === "APPROVED" &&
      sellerDecision.rows[0].from_state === "UNDER_REVIEW" &&
      sellerDecision.rows[0].to_state === "APPROVED" &&
      sellerDecision.rows[0].decided_by === actorId &&
      sellerDecision.rows[0].evidence_ids.length === 1,
    "the decision records actor, prior and next state, and the evidence seen",
  )

  const kyc = await underReview("kyc")
  await testClient.query(
    "select * from admin.record_verification_decision($1, $2, 'approve', 'tier two evidence accepted')",
    [actorId, kyc.reviewCaseId],
  )
  const tier = await testClient.query("select kyc_tier from identity.accounts where id = $1", [
    accountId,
  ])
  assert(tier.rows[0].kyc_tier === "tier_2", "approving the kyc lane sets the requested tier")

  const logistics = await underReview("logistics")
  await testClient.query(
    "select * from admin.record_verification_decision($1, $2, 'reject', 'licence unreadable')",
    [actorId, logistics.reviewCaseId],
  )
  const rejectedLane = await testClient.query(
    "select state from profile.verification_cases where id = $1",
    [logistics.caseId],
  )
  assert(rejectedLane.rows[0].state === "REJECTED", "rejection reopens the lane for resubmission")
  const rejectedDecision = await testClient.query(
    "select decision, to_state from profile.verification_decisions where submission_id = $1",
    [logistics.submissionId],
  )
  assert(
    rejectedDecision.rows[0].decision === "REJECTED" &&
      rejectedDecision.rows[0].to_state === "REJECTED",
    "the rejection is recorded as a decision",
  )

  // ---- Direct decision of a SUBMITTED lane (EP-02-070) ----
  // A lane submission opens its review while still SUBMITTED. The reviewer
  // decision claims it into UNDER_REVIEW inside the same transaction; no manual
  // update may be required for the portal path to work.
  const directAccount = await testClient.query(
    "insert into identity.accounts default values returning id",
  )
  const directAccountId = directAccount.rows[0].id

  async function submittedLane(lane, requestedTier) {
    const created = await testClient.query(
      `insert into profile.verification_cases (account_id, lane, state)
       values ($1, $2, 'SUBMITTED') returning id`,
      [directAccountId, lane],
    )
    const submission = await testClient.query(
      `insert into profile.verification_submissions
         (case_id, account_id, lane, state, submitted_at, requested_kyc_tier)
       values ($1, $2, $3, 'SUBMITTED', now(), $4) returning id`,
      [created.rows[0].id, directAccountId, lane, requestedTier ?? null],
    )
    const review = await testClient.query(
      "select * from admin.open_verification_review($1, $2, $3, $4)",
      [actorId, directAccountId, submission.rows[0].id, `${lane} direct review`],
    )
    const evidence = await testClient.query(
      `insert into profile.verification_evidence
         (submission_id, account_id, object_key, content_type, size_bytes, sha256, scan_state)
       values ($1, $2, $3, 'application/pdf', 2048, $4, 'CLEAN') returning id`,
      [submission.rows[0].id, directAccountId, `${lane}/direct.pdf`, "e".repeat(64)],
    )
    return {
      caseId: created.rows[0].id,
      submissionId: submission.rows[0].id,
      reviewCaseId: review.rows[0].case_id,
      evidenceId: evidence.rows[0].id,
    }
  }

  const directKyc = await submittedLane("kyc", "tier_1")
  const directKycBefore = await testClient.query(
    "select state from profile.verification_submissions where id = $1",
    [directKyc.submissionId],
  )
  assert(
    directKycBefore.rows[0].state === "SUBMITTED",
    "a direct-review lane starts SUBMITTED without a manual UNDER_REVIEW update",
  )
  const directApproval = await testClient.query(
    "select * from admin.record_verification_decision($1, $2, 'approve', 'direct submitted approval')",
    [actorId, directKyc.reviewCaseId],
  )
  assert(
    directApproval.rows[0].review_status === "approved" &&
      directApproval.rows[0].case_status === "DECIDED" &&
      Number(directApproval.rows[0].evidence_count) === 1,
    "approving a SUBMITTED lane returns the decided queue row with its evidence count",
  )
  const directKycSubmission = await testClient.query(
    "select state, frozen_at from profile.verification_submissions where id = $1",
    [directKyc.submissionId],
  )
  assert(
    directKycSubmission.rows[0].state === "APPROVED" && directKycSubmission.rows[0].frozen_at,
    "approving a SUBMITTED lane claims it, freezes it and moves it to APPROVED",
  )
  const directKycLane = await testClient.query(
    "select state from profile.verification_cases where id = $1",
    [directKyc.caseId],
  )
  assert(directKycLane.rows[0].state === "APPROVED", "the SUBMITTED lane case follows approval")
  const directKycDecision = await testClient.query(
    `select from_state, to_state, decision, evidence_ids
       from profile.verification_decisions where submission_id = $1`,
    [directKyc.submissionId],
  )
  assert(
    directKycDecision.rows[0].from_state === "UNDER_REVIEW" &&
      directKycDecision.rows[0].to_state === "APPROVED" &&
      directKycDecision.rows[0].decision === "APPROVED" &&
      directKycDecision.rows[0].evidence_ids.includes(directKyc.evidenceId),
    "the direct decision records UNDER_REVIEW -> APPROVED and the evidence seen",
  )
  const directTier = await testClient.query(
    "select kyc_tier from identity.accounts where id = $1",
    [directAccountId],
  )
  assert(
    directTier.rows[0].kyc_tier === "tier_1",
    "approving a SUBMITTED kyc lane sets the requested tier",
  )

  const directBusiness = await submittedLane("business", null)
  await testClient.query(
    "select * from admin.record_verification_decision($1, $2, 'reject', 'direct submitted rejection')",
    [actorId, directBusiness.reviewCaseId],
  )
  const directRejection = await testClient.query(
    `select s.state as submission_state, c.state as lane_state,
            d.decision, d.from_state, d.to_state
       from profile.verification_submissions s
       join profile.verification_cases c on c.id = s.case_id
       join profile.verification_decisions d on d.submission_id = s.id
      where s.id = $1`,
    [directBusiness.submissionId],
  )
  assert(
    directRejection.rows[0].submission_state === "REJECTED" &&
      directRejection.rows[0].lane_state === "REJECTED" &&
      directRejection.rows[0].decision === "REJECTED" &&
      directRejection.rows[0].from_state === "UNDER_REVIEW" &&
      directRejection.rows[0].to_state === "REJECTED",
    "rejecting a SUBMITTED lane claims it and records UNDER_REVIEW -> REJECTED",
  )

  // ---- Verification review detail and evidence reads (control portal) ----
  const detailAccount = await testClient.query(
    "insert into identity.accounts (legal_name) values ('Detail Applicant') returning id",
  )
  const detailAccountId = detailAccount.rows[0].id
  await testClient.query(
    "insert into profile.profiles (account_id, display_name, locale, timezone) values ($1, 'Detail Applicant', 'en-NG', 'Africa/Lagos')",
    [detailAccountId],
  )
  await testClient.query(
    `insert into profile.businesses
       (account_id, trading_name, legal_name, registration_number, jurisdiction)
     values ($1, 'Detail Trading', 'Detail Trading Ltd', 'RC-222222', 'NG')`,
    [detailAccountId],
  )
  const detailApplicant = await testClient.query(
    `insert into identity.users (account_id, email, phone, display_name, email_verified_at)
     values ($1, 'detail-applicant@example.test', '+2348000000001', 'Detail User', now())
     returning id`,
    [detailAccountId],
  )
  const detailApplicantId = detailApplicant.rows[0].id
  const detailLaneCase = await testClient.query(
    "insert into profile.verification_cases (account_id, lane, state) values ($1, 'kyc', 'SUBMITTED') returning id",
    [detailAccountId],
  )
  const detailSubmission = await testClient.query(
    `insert into profile.verification_submissions
       (case_id, account_id, lane, state, submitted_at, requested_kyc_tier)
     values ($1, $2, 'kyc', 'SUBMITTED', now(), 'tier_2') returning id`,
    [detailLaneCase.rows[0].id, detailAccountId],
  )
  const detailSubmissionId = detailSubmission.rows[0].id
  const detailEvidenceIds = {}
  for (const [name, docKind, scanState, sha] of [
    ["clean", "id_document", "CLEAN", "1".repeat(64)],
    ["pending", "selfie", "PENDING", "2".repeat(64)],
    ["infected", "address_proof", "INFECTED", "3".repeat(64)],
    ["failed", "supporting", "FAILED", "4".repeat(64)],
  ]) {
    const inserted = await testClient.query(
      `insert into profile.verification_evidence
         (submission_id, account_id, object_key, doc_kind, content_type, size_bytes, sha256, scan_state)
       values ($1, $2, $3, $4, 'application/pdf', 2048, $5, $6) returning id`,
      [detailSubmissionId, detailAccountId, `kyc/detail-${name}.pdf`, docKind, sha, scanState],
    )
    detailEvidenceIds[name] = inserted.rows[0].id
  }
  const detailReview = await testClient.query(
    "select * from admin.open_verification_review($1, $2, $3, 'KYC detail review')",
    [detailApplicantId, detailAccountId, detailSubmissionId],
  )
  const detailReviewCaseId = detailReview.rows[0].case_id

  for (const fn of [
    "admin.verification_review_detail(uuid,uuid)",
    "admin.verification_review_evidence(uuid,uuid)",
    "admin.verification_review_evidence_read(uuid,uuid,uuid)",
  ]) {
    const publicExecute = await testClient.query(
      `select has_function_privilege('public', '${fn}', 'execute') as allowed`,
    )
    const apiExecute = await testClient.query(
      `select has_function_privilege('hivorr_api', '${fn}', 'execute') as allowed`,
    )
    const readonlyExecute = await testClient.query(
      `select has_function_privilege('hivorr_readonly', '${fn}', 'execute') as allowed`,
    )
    assert(publicExecute.rows[0].allowed === false, `${fn} is closed to public`)
    assert(apiExecute.rows[0].allowed === true, `${fn} is executable by the api role`)
    assert(readonlyExecute.rows[0].allowed === false, `${fn} is closed to readonly`)
  }

  for (const call of [
    `select * from admin.verification_review_detail('${outsider.rows[0].id}', '${detailReviewCaseId}')`,
    `select * from admin.verification_review_evidence('${outsider.rows[0].id}', '${detailReviewCaseId}')`,
    `select * from admin.verification_review_evidence_read('${outsider.rows[0].id}', '${detailReviewCaseId}', '${detailEvidenceIds.clean}')`,
  ]) {
    const denied = await testClient.query(call).then(
      () => false,
      (error) => error?.code === "42501",
    )
    assert(denied, "verification review detail reads require admin.verification.review")
  }

  const detailRow = await testClient.query(
    "select * from admin.verification_review_detail($1, $2)",
    [actorId, detailReviewCaseId],
  )
  assert(
    detailRow.rows[0].reference === detailReview.rows[0].reference &&
      detailRow.rows[0].lane === "kyc" &&
      detailRow.rows[0].review_status === "pending" &&
      detailRow.rows[0].submission_id === detailSubmissionId &&
      detailRow.rows[0].submission_state === "SUBMITTED" &&
      detailRow.rows[0].requested_kyc_tier === "tier_2" &&
      detailRow.rows[0].legal_name === "Detail Applicant" &&
      detailRow.rows[0].profile_display_name === "Detail Applicant" &&
      detailRow.rows[0].applicant_email === "detail-applicant@example.test" &&
      detailRow.rows[0].applicant_phone === "+2348000000001" &&
      detailRow.rows[0].business_trading_name === "Detail Trading" &&
      detailRow.rows[0].business_registration_number === "RC-222222",
    "the detail function returns the case, review, submission and applicant context",
  )
  assert(
    !("object_key" in detailRow.rows[0]) &&
      !("storage_key" in detailRow.rows[0]) &&
      !("scan_detail" in detailRow.rows[0]),
    "the detail function exposes no object key or scan internals",
  )

  const detailEvidence = await testClient.query(
    "select * from admin.verification_review_evidence($1, $2)",
    [actorId, detailReviewCaseId],
  )
  assert(
    detailEvidence.rows.length === 4 &&
      detailEvidence.rows.every((row) => row.source === "submission") &&
      new Set(detailEvidence.rows.map((row) => row.scan_state)).size === 4 &&
      detailEvidence.rows.every((row) => !("object_key" in row) && !("storage_key" in row)),
    "the evidence function returns submission metadata with scan states and no object key",
  )

  const detailCleanRead = await testClient.query(
    "select * from admin.verification_review_evidence_read($1, $2, $3)",
    [actorId, detailReviewCaseId, detailEvidenceIds.clean],
  )
  assert(
    detailCleanRead.rows[0].object_key === "kyc/detail-clean.pdf" &&
      detailCleanRead.rows[0].submission_id === detailSubmissionId &&
      detailCleanRead.rows[0].lane === "kyc" &&
      detailCleanRead.rows[0].scan_state === "CLEAN" &&
      detailCleanRead.rows[0].doc_kind === "id_document",
    "the read resolver returns the object key only for clean submitted evidence",
  )

  for (const state of ["pending", "infected", "failed"]) {
    const refused = await testClient
      .query("select * from admin.verification_review_evidence_read($1, $2, $3)", [
        actorId,
        detailReviewCaseId,
        detailEvidenceIds[state],
      ])
      .then(
        () => false,
        (error) =>
          error?.code === "23514" &&
          String(error?.message).includes("verification_evidence_not_clean"),
      )
    assert(refused, `the read resolver refuses ${state} evidence`)
  }

  const foreignEvidenceRead = await testClient
    .query("select * from admin.verification_review_evidence_read($1, $2, $3)", [
      actorId,
      detailReviewCaseId,
      directKyc.evidenceId,
    ])
    .then(
      () => false,
      (error) => error?.code === "P0002",
    )
  assert(foreignEvidenceRead, "evidence from another submission cannot be read through a case")

  const wrongCaseForEvidence = await testClient
    .query("select * from admin.verification_review_evidence_read($1, $2, $3)", [
      actorId,
      directKyc.reviewCaseId,
      detailEvidenceIds.clean,
    ])
    .then(
      () => false,
      (error) => error?.code === "P0002",
    )
  assert(wrongCaseForEvidence, "a case cannot read evidence from a different submission")

  const supportCase = await testClient.query(
    `insert into admin.cases (reference, case_type, title)
     values ('CASE-NON-VERIFICATION-READ', 'support', 'Support case') returning id`,
  )
  for (const [sql, params] of [
    ["select * from admin.verification_review_detail($1, $2)", [actorId, supportCase.rows[0].id]],
    ["select * from admin.verification_review_evidence($1, $2)", [actorId, supportCase.rows[0].id]],
    [
      "select * from admin.verification_review_evidence_read($1, $2, $3)",
      [actorId, supportCase.rows[0].id, detailEvidenceIds.clean],
    ],
  ]) {
    const refused = await testClient.query(sql, params).then(
      () => false,
      (error) => error?.code === "P0002",
    )
    assert(
      refused,
      "a non-verification case is not readable through the verification detail surface",
    )
  }

  const manualReviewCase = await testClient.query(
    `insert into admin.cases (reference, case_type, title)
     values ('CASE-MANUAL-VERIFICATION', 'verification_review', 'Manual verification') returning id`,
  )
  const manualReviewCaseId = manualReviewCase.rows[0].id
  const manualEvidence = await testClient.query(
    `select * from admin.add_case_evidence(
       $1, $2, 'cases/manual-id.pdf', 'manual-id.pdf', 'application/pdf', 1024, $3,
       'sensitive', 'manual verification evidence'
     )`,
    [actorId, manualReviewCaseId, "5".repeat(64)],
  )
  const manualDetail = await testClient.query(
    "select * from admin.verification_review_detail($1, $2)",
    [actorId, manualReviewCaseId],
  )
  assert(
    manualDetail.rows[0].submission_id === null && manualDetail.rows[0].account_id === null,
    "a control-created verification case has no applicant or submission",
  )
  const manualEvidenceList = await testClient.query(
    "select * from admin.verification_review_evidence($1, $2)",
    [actorId, manualReviewCaseId],
  )
  assert(
    manualEvidenceList.rows.length === 1 &&
      manualEvidenceList.rows[0].source === "case" &&
      manualEvidenceList.rows[0].file_name === "manual-id.pdf" &&
      manualEvidenceList.rows[0].scan_state === null &&
      manualEvidenceList.rows[0].evidence_status === "active",
    "manual case evidence is listed as read-only metadata with no scan state",
  )
  const manualReadRefused = await testClient
    .query("select * from admin.verification_review_evidence_read($1, $2, $3)", [
      actorId,
      manualReviewCaseId,
      manualEvidence.rows[0].id,
    ])
    .then(
      () => false,
      (error) => error?.code === "P0002",
    )
  assert(manualReadRefused, "unscanned manual case evidence is never signed from this path")

  // ---- C3: table-driven cross-lane independence (EP-02-011) ----
  // For every lane and both reviewer outcomes, decide one lane and re-read all
  // six states: only the decided lane may move, and only its decision is written.
  const laneKeys = ["identity", "kyc", "trade", "seller", "logistics", "business"]
  const backgroundStates = ["DRAFT", "SUBMITTED", "APPROVED", "REJECTED", "EXPIRED"]
  const decisionCases = [
    { decision: "approve", expected: "APPROVED" },
    { decision: "reject", expected: "REJECTED" },
  ]
  for (const targetLane of laneKeys) {
    for (const { decision, expected } of decisionCases) {
      const probeAccount = await testClient.query(
        "insert into identity.accounts default values returning id",
      )
      const probeAccountId = probeAccount.rows[0].id
      const before = {}
      let backgroundIndex = 0
      let probeReviewCaseId
      for (const lane of laneKeys) {
        if (lane === targetLane) {
          const created = await testClient.query(
            `insert into profile.verification_cases (account_id, lane, state)
             values ($1, $2, 'SUBMITTED') returning id`,
            [probeAccountId, lane],
          )
          const submission = await testClient.query(
            `insert into profile.verification_submissions
               (case_id, account_id, lane, state, submitted_at)
             values ($1, $2, $3, 'SUBMITTED', now()) returning id`,
            [created.rows[0].id, probeAccountId, lane],
          )
          const review = await testClient.query(
            "select * from admin.open_verification_review($1, $2, $3, $4)",
            [actorId, probeAccountId, submission.rows[0].id, `${lane} independence probe`],
          )
          probeReviewCaseId = review.rows[0].case_id
          await testClient.query(
            "update profile.verification_submissions set state = 'UNDER_REVIEW' where id = $1",
            [submission.rows[0].id],
          )
          await testClient.query(
            "update profile.verification_cases set state = 'UNDER_REVIEW' where id = $1",
            [created.rows[0].id],
          )
          before[lane] = "UNDER_REVIEW"
        } else {
          const state = backgroundStates[backgroundIndex % backgroundStates.length]
          backgroundIndex += 1
          await testClient.query(
            "insert into profile.verification_cases (account_id, lane, state) values ($1, $2, $3)",
            [probeAccountId, lane, state],
          )
          before[lane] = state
        }
      }
      await testClient.query("select * from admin.record_verification_decision($1, $2, $3, $4)", [
        actorId,
        probeReviewCaseId,
        decision,
        `table-driven ${decision} probe`,
      ])
      const afterRows = await testClient.query(
        "select lane, state from profile.verification_cases where account_id = $1",
        [probeAccountId],
      )
      const after = Object.fromEntries(afterRows.rows.map((row) => [row.lane, row.state]))
      const untouched = laneKeys.filter((lane) => lane !== targetLane)
      assert(
        after[targetLane] === expected,
        `table-driven: ${decision} of the ${targetLane} lane moves only that lane to ${expected}`,
      )
      assert(
        untouched.every((lane) => after[lane] === before[lane]),
        `table-driven: ${decision} of the ${targetLane} lane leaves every other lane state unchanged`,
      )
      const decisions = await testClient.query(
        "select lane from profile.verification_decisions where account_id = $1",
        [probeAccountId],
      )
      assert(
        decisions.rowCount === 1 && decisions.rows[0].lane === targetLane,
        `table-driven: ${decision} of the ${targetLane} lane records one decision for that lane only`,
      )
    }
  }

  // ---- Verification override with dual control (EP-02-016) ----
  const approver = await testClient.query(
    "insert into identity.users (account_id, email, display_name) values ($1, 'approver@example.test', 'Approver') returning id",
    [accountId],
  )
  const approverId = approver.rows[0].id
  await testClient.query(
    `insert into admin.role_assignments (user_id, role_id, scope_type)
     select $1, id, 'platform' from admin.roles where key = 'founder'`,
    [approverId],
  )

  const override = await testClient.query(
    "select * from admin.request_verification_override($1, $2, 'REJECTED', 'licence was misread')",
    [actorId, seller.reviewCaseId],
  )
  const overrideId = override.rows[0].id
  assert(
    override.rows[0].action_type === "verification_override" &&
      override.rows[0].status === "pending" &&
      override.rows[0].requester_user_id === actorId,
    "an override request is pending and names its requester",
  )

  const selfApproval = await testClient
    .query("select * from admin.decide_approval($1, $2, 'approve', 'self approval')", [
      actorId,
      overrideId,
    ])
    .then(
      () => false,
      (error) => error?.code === "42501",
    )
  assert(selfApproval, "the requester cannot approve their own override")

  await testClient.query(
    "select * from admin.decide_approval($1, $2, 'approve', 'misread confirmed')",
    [approverId, overrideId],
  )
  const overriddenCase = await testClient.query(
    "select state from profile.verification_cases where id = $1",
    [seller.caseId],
  )
  assert(
    overriddenCase.rows[0].state === "REJECTED",
    "an approved override moves the lane despite the transition table",
  )
  const overrideDecision = await testClient.query(
    `select decided_by, requested_by, from_state, to_state, reason_code
       from profile.verification_decisions
      where submission_id = $1 and reason_code = 'verification_override'`,
    [seller.submissionId],
  )
  assert(
    overrideDecision.rows[0].decided_by === approverId &&
      overrideDecision.rows[0].requested_by === actorId &&
      overrideDecision.rows[0].from_state === "APPROVED" &&
      overrideDecision.rows[0].to_state === "REJECTED",
    "the override records both actors and the prior and next state",
  )

  const secondOverride = await testClient.query(
    "select * from admin.request_verification_override($1, $2, 'APPROVED', 'appeal upheld')",
    [actorId, seller.reviewCaseId],
  )
  await testClient.query(
    "select * from admin.decide_approval($1, $2, 'reject', 'not enough evidence')",
    [approverId, secondOverride.rows[0].id],
  )
  const unchangedCase = await testClient.query(
    "select state from profile.verification_cases where id = $1",
    [seller.caseId],
  )
  assert(
    unchangedCase.rows[0].state === "REJECTED",
    "a rejected override leaves the lane unchanged",
  )

  // ---- Payout eligibility in RLS (EP-02-054) ----
  const policySources = await testClient.query(
    "select coalesce(qual, '') || coalesce(with_check, '') as expression from pg_policies",
  )
  assert(
    !policySources.rows.some((row) => row.expression.includes("auth.uid")),
    "no policy uses auth.uid()",
  )

  const destination = await testClient.query(
    "select id from finance.payout_accounts where account_id = $1 and status = 'verified' limit 1",
    [accountId],
  )
  const destinationId = destination.rows[0].id

  async function attemptPayout(destination, suffix) {
    await testClient.query("begin")
    try {
      await testClient.query("set role hivorr_api")
      await testClient.query("select platform.set_identity_context($1, $2)", [accountId, userId])
      await testClient.query("savepoint payout_probe")
      try {
        await testClient.query(
          `insert into finance.payout_requests
             (reference, account_id, payout_account_id, amount, currency,
              idempotency_key, requested_by)
           values ($1, $2, $3, 10.0000, 'NGN', $4, $5)`,
          [`PAY-PROBE${suffix}`, accountId, destination, `idem-probe-${suffix}`, userId],
        )
        await testClient.query("rollback to savepoint payout_probe")
        return { allowed: true, code: null }
      } catch (error) {
        await testClient.query("rollback to savepoint payout_probe")
        return { allowed: false, code: error?.code }
      }
    } finally {
      await testClient.query("rollback")
    }
  }

  const eligiblePayout = await attemptPayout(destinationId, "00001")
  assert(eligiblePayout.allowed, `an eligible payout request passes RLS (${eligiblePayout.code})`)

  // A destination can only be inserted verified; disabling it is the reachable
  // "not usable" state, and RLS must refuse it.
  const disabledDestination = await testClient.query(
    `insert into finance.payout_accounts
       (account_id, bank_code, bank_name, account_name, account_name_normalized,
        account_number_ciphertext, encryption_key_id, account_number_last4,
        account_number_fingerprint, status, verified_at)
     values ($1, '058', 'Disabled Bank', 'Disabled Account', 'disabled account',
             $2, 'test-key-1', '2222', $3, 'verified', now())
     returning id`,
    [accountId, Buffer.alloc(32, 11), "b".repeat(64)],
  )
  const disabledDestinationId = disabledDestination.rows[0].id
  await testClient.query("update finance.payout_accounts set status = 'disabled' where id = $1", [
    disabledDestinationId,
  ])
  const disabledPayout = await attemptPayout(disabledDestinationId, "00002")
  assert(
    !disabledPayout.allowed && disabledPayout.code === "42501",
    "a disabled destination is refused by RLS",
  )

  const unboundPayout = await attemptPayout(globalThis.crypto.randomUUID(), "00006")
  assert(
    !unboundPayout.allowed && (unboundPayout.code === "23503" || unboundPayout.code === "42501"),
    "a payout request with no bound destination is refused",
  )

  const otherDestination = await testClient.query(
    `insert into finance.payout_accounts
       (account_id, bank_code, bank_name, account_name, account_name_normalized,
        account_number_ciphertext, encryption_key_id, account_number_last4,
        account_number_fingerprint, status, verified_at)
     values ($1, '058', 'Other Bank', 'Other Account', 'other account',
             $2, 'test-key-1', '4321', $3, 'verified', now())
     returning id`,
    [secondAccountId, Buffer.alloc(32, 9), "e".repeat(64)],
  )
  const mismatchedPayout = await attemptPayout(otherDestination.rows[0].id, "00003")
  assert(
    !mismatchedPayout.allowed && mismatchedPayout.code === "42501",
    "a destination owned by another account is refused by RLS",
  )

  await testClient.query("update identity.accounts set kyc_tier = 'tier_0' where id = $1", [
    accountId,
  ])
  const tierZeroPayout = await attemptPayout(destinationId, "00004")
  assert(
    !tierZeroPayout.allowed && tierZeroPayout.code === "42501",
    "a tier_0 account cannot write a payout request",
  )

  const tierZeroBinding = await testClient
    .query("begin")
    .then(async () => {
      await testClient.query("set role hivorr_api")
      await testClient.query("select platform.set_identity_context($1, $2)", [accountId, userId])
      return testClient
        .query(
          `insert into finance.payout_accounts
             (account_id, bank_code, bank_name, account_name, account_name_normalized,
              account_number_ciphertext, encryption_key_id, account_number_last4,
              account_number_fingerprint, status, verified_at)
           values ($1, '058', 'Tier Zero Bank', 'Tier Zero', 'tier zero',
                   $2, 'test-key-1', '1111', $3, 'verified', now())`,
          [accountId, Buffer.alloc(32, 10), "f".repeat(64)],
        )
        .then(
          () => false,
          (error) => error?.code === "42501",
        )
    })
    .finally(async () => {
      await testClient.query("rollback")
    })
  assert(tierZeroBinding, "a tier_0 account cannot bind a payout destination")

  await testClient.query("update identity.accounts set kyc_tier = 'tier_2' where id = $1", [
    accountId,
  ])
  await testClient.query(
    "update identity.accounts set financial_hold_reason = 'kyc_upgrade_required', financial_hold_at = now() where id = $1",
    [accountId],
  )
  const heldPayout = await attemptPayout(destinationId, "00005")
  assert(
    !heldPayout.allowed && heldPayout.code === "42501",
    "an account on a financial hold cannot write a payout request",
  )
  await testClient.query(
    "update identity.accounts set financial_hold_reason = null, financial_hold_at = null where id = $1",
    [accountId],
  )

  // A decided attempt must record when it was decided, and nothing else may.
  const businessCase = await testClient.query(
    "insert into profile.verification_cases (account_id, lane) values ($1, 'business') returning id",
    [accountId],
  )
  const businessSubmission = await testClient.query(
    `insert into profile.verification_submissions
       (case_id, account_id, lane, state, submitted_at)
     values ($1, $2, 'business', 'SUBMITTED', now()) returning id`,
    [businessCase.rows[0].id, accountId],
  )
  const businessSubmissionId = businessSubmission.rows[0].id
  await testClient.query(
    "update profile.verification_submissions set state = 'UNDER_REVIEW' where id = $1",
    [businessSubmissionId],
  )
  let undatedDecisionRejected = false
  try {
    await testClient.query(
      "update profile.verification_submissions set state = 'APPROVED' where id = $1",
      [businessSubmissionId],
    )
  } catch (error) {
    undatedDecisionRejected = error?.code === "23514"
  }
  assert(undatedDecisionRejected, "a decided attempt must record its decision time")

  let strayDecisionTimeRejected = false
  try {
    await testClient.query(
      "update profile.verification_submissions set decided_at = now() where id = $1",
      [businessSubmissionId],
    )
  } catch (error) {
    strayDecisionTimeRejected = error?.code === "23514"
  }
  assert(strayDecisionTimeRejected, "only a decided attempt carries a decision time")

  await testClient.query("begin")
  await testClient.query("set role hivorr_api")
  await testClient.query("select platform.set_identity_context($1, $2)", [accountId, userId])
  const ownCase = await testClient.query(
    "select count(*)::int as count from profile.verification_cases where id = $1",
    [verificationCaseId],
  )
  assert(ownCase.rows[0].count === 1, "an account reads its own verification case")
  const ownEvidence = await testClient.query(
    "select count(*)::int as count from profile.verification_evidence where id = $1",
    [evidenceId],
  )
  assert(ownEvidence.rows[0].count === 1, "an account reads its own evidence reference")
  const ownDecision = await testClient.query(
    "select count(*)::int as count from profile.verification_decisions where id = $1",
    [decisionId],
  )
  assert(ownDecision.rows[0].count === 1, "an account reads its own verification decision")
  const lanesVisible = await testClient.query(
    "select count(*)::int as count from profile.verification_lanes",
  )
  assert(lanesVisible.rows[0].count === 6, "every authenticated account reads the lane registry")
  const ownBusiness = await testClient.query(
    "select count(*)::int as count from profile.businesses",
  )
  assert(ownBusiness.rows[0].count === 1, "an account reads its own business profile")

  await testClient.query("select platform.set_identity_context($1, $2)", [
    secondAccountId,
    secondUserId,
  ])
  const foreignCase = await testClient.query(
    "select count(*)::int as count from profile.verification_cases",
  )
  assert(foreignCase.rows[0].count === 0, "rls hides another account's verification case")
  const foreignVerificationEvidence = await testClient.query(
    "select count(*)::int as count from profile.verification_evidence",
  )
  assert(
    foreignVerificationEvidence.rows[0].count === 0,
    "rls hides another account's evidence reference",
  )
  const foreignDecision = await testClient.query(
    "select count(*)::int as count from profile.verification_decisions",
  )
  assert(foreignDecision.rows[0].count === 0, "rls hides another account's verification decision")
  const foreignBusiness = await testClient.query(
    "select count(*)::int as count from profile.businesses",
  )
  assert(foreignBusiness.rows[0].count === 0, "rls hides another account's business profile")

  let crossAccountInsertRejected = false
  await testClient.query("savepoint verification_insert_guard")
  try {
    await testClient.query(
      "insert into profile.verification_cases (account_id, lane) values ($1, 'trade')",
      [accountId],
    )
  } catch (error) {
    crossAccountInsertRejected = error?.code === "42501"
    await testClient.query("rollback to savepoint verification_insert_guard")
  }
  assert(crossAccountInsertRejected, "rls refuses a case written for another account")
  // ---- Deposit payer-name match and manual review (EP-02-051) ----
  const payerNameColumns = await testClient.query(
    `select column_name
       from information_schema.columns
      where table_schema = 'finance'
        and table_name = 'provider_references'
        and column_name in ('payer_name_raw', 'payer_name_normalized', 'failure_reason')`,
  )
  assert(
    payerNameColumns.rowCount === 3,
    "provider_references stores the raw payer name, its normalised form and the failure reason",
  )

  for (const column of ["payer_name_raw", "payer_name_normalized", "failure_reason"]) {
    const granted = await testClient.query(
      `select has_column_privilege('hivorr_api', 'finance.provider_references', '${column}', 'update') as allowed`,
    )
    assert(granted.rows[0].allowed === true, `api role may write provider reference ${column}`)
  }
  for (const column of [
    "provider",
    "provider_reference",
    "direction",
    "amount",
    "currency",
    "account_id",
    "created_at",
  ]) {
    const granted = await testClient.query(
      `select has_column_privilege('hivorr_api', 'finance.provider_references', '${column}', 'update') as allowed`,
    )
    assert(
      granted.rows[0].allowed === false,
      `api role cannot rewrite provider reference ${column}`,
    )
  }
  for (const column of ["status", "journal_entry_id", "updated_at"]) {
    const granted = await testClient.query(
      `select has_column_privilege('hivorr_api', 'finance.provider_references', '${column}', 'update') as allowed`,
    )
    assert(granted.rows[0].allowed === true, `api role keeps its narrow update on ${column}`)
  }

  const payerExceptionIndex = await testClient.query(
    `select indexdef
       from pg_indexes
      where schemaname = 'admin'
        and tablename = 'cases'
        and indexname = 'cases_provider_reference_exception_unique'`,
  )
  assert(
    payerExceptionIndex.rowCount === 1 &&
      /case_type = 'financial_exception'/i.test(payerExceptionIndex.rows[0].indexdef) &&
      /subject_type = 'provider_reference'/i.test(payerExceptionIndex.rows[0].indexdef),
    "one financial-exception case exists per provider reference",
  )

  const reviewFunction = await testClient.query(
    `select p.prosecdef as secdef,
            p.proconfig as config
       from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'finance' and p.proname = 'queue_deposit_review'`,
  )
  assert(reviewFunction.rowCount === 1, "finance.queue_deposit_review exists")
  assert(reviewFunction.rows[0].secdef === true, "queue_deposit_review is security definer")
  assert(
    Array.isArray(reviewFunction.rows[0].config) &&
      reviewFunction.rows[0].config.some((entry) => String(entry).startsWith("search_path=")),
    "queue_deposit_review pins its search path",
  )
  const reviewPublicExecute = await testClient.query(
    "select has_function_privilege('public', 'finance.queue_deposit_review(uuid,text,text,text,text)', 'execute') as allowed",
  )
  assert(
    reviewPublicExecute.rows[0].allowed === false,
    "queue_deposit_review is not executable by public",
  )
  const reviewApiExecute = await testClient.query(
    "select has_function_privilege('hivorr_api', 'finance.queue_deposit_review(uuid,text,text,text,text)', 'execute') as allowed",
  )
  assert(reviewApiExecute.rows[0].allowed === true, "api role may queue a deposit review")
  const reviewReadonlyExecute = await testClient.query(
    "select has_function_privilege('hivorr_readonly', 'finance.queue_deposit_review(uuid,text,text,text,text)', 'execute') as allowed",
  )
  assert(
    reviewReadonlyExecute.rows[0].allowed === false,
    "readonly role cannot queue a deposit review",
  )

  await testClient.query("reset role")

  const reviewReferenceRow = await testClient.query(
    `insert into finance.provider_references
       (account_id, provider, provider_reference, direction, status, amount,
        currency, payer_name_raw, payer_name_normalized)
     values ($1, 'paystack', 'PS-REVIEW-0001', 'deposit', 'received', 10.0000,
             'NGN', 'Wrong Payer', 'PAYER WRONG')
     returning id`,
    [accountId],
  )
  const reviewReferenceId = reviewReferenceRow.rows[0].id

  const constraintReferenceRow = await testClient.query(
    `insert into finance.provider_references
       (account_id, provider, provider_reference, direction, status, amount, currency)
     values ($1, 'paystack', 'PS-REVIEW-CONSTRAINT-1', 'deposit', 'received', 10.0000, 'NGN')
     returning id`,
    [accountId],
  )
  const constraintReferenceId = constraintReferenceRow.rows[0].id

  await testClient.query("begin")

  let invalidFailureReasonRejected = false
  await testClient.query("savepoint invalid_failure_reason")
  try {
    await testClient.query(
      `update finance.provider_references
          set status = 'failed', failure_reason = 'not-a-reason'
        where id = $1`,
      [constraintReferenceId],
    )
  } catch (error) {
    invalidFailureReasonRejected = error?.code === "23514"
    await testClient.query("rollback to savepoint invalid_failure_reason")
  }
  assert(invalidFailureReasonRejected, "provider reference failure reasons are constrained")

  let strandedFailureReasonRejected = false
  await testClient.query("savepoint stranded_failure_reason")
  try {
    await testClient.query(
      "update finance.provider_references set failure_reason = 'kyc_required' where id = $1",
      [constraintReferenceId],
    )
  } catch (error) {
    strandedFailureReasonRejected = error?.code === "23514"
    await testClient.query("rollback to savepoint stranded_failure_reason")
  }
  assert(strandedFailureReasonRejected, "only a failed reference carries a failure reason")

  await testClient.query("commit")

  const payoutReferenceRow = await testClient.query(
    `insert into finance.provider_references
       (account_id, provider, provider_reference, direction, status, amount, currency)
     values ($1, 'paystack', 'PS-PAYOUT-0001', 'payout', 'received', 10.0000, 'NGN')
     returning id`,
    [accountId],
  )
  const payoutReferenceId = payoutReferenceRow.rows[0].id

  const failedReferenceRow = await testClient.query(
    `insert into finance.provider_references
       (account_id, provider, provider_reference, direction, status, amount,
        currency, failure_reason)
     values ($1, 'paystack', 'PS-FAILED-0001', 'deposit', 'failed', 10.0000,
             'NGN', 'kyc_required')
     returning id`,
    [accountId],
  )
  const failedReferenceId = failedReferenceRow.rows[0].id

  await testClient.query("begin")
  await testClient.query("set role hivorr_api")
  await testClient.query("select platform.set_identity_context($1, $2)", [accountId, userId])

  let invalidReviewReasonRejected = false
  await testClient.query("savepoint review_invalid_reason")
  try {
    await testClient.query(
      "select * from finance.queue_deposit_review($1, 'not_a_review_reason', null, null, null)",
      [reviewReferenceId],
    )
  } catch (error) {
    invalidReviewReasonRejected = error?.code === "22023"
    await testClient.query("rollback to savepoint review_invalid_reason")
  }
  assert(invalidReviewReasonRejected, "queue_deposit_review accepts only the three review reasons")

  await testClient.query("select platform.set_identity_context($1, $2)", [
    secondAccountId,
    secondUserId,
  ])
  let foreignReviewRejected = false
  await testClient.query("savepoint review_foreign_account")
  try {
    await testClient.query(
      `select * from finance.queue_deposit_review(
         $1, 'payer_name_mismatch', 'Wrong Payer', 'PAYER WRONG', 'KUTI SEMA')`,
      [reviewReferenceId],
    )
  } catch (error) {
    foreignReviewRejected = error?.code === "P0002"
    await testClient.query("rollback to savepoint review_foreign_account")
  }
  assert(foreignReviewRejected, "queue_deposit_review refuses a reference owned by another account")
  await testClient.query("select platform.set_identity_context($1, $2)", [accountId, userId])

  const firstReview = await testClient.query(
    `select case_id, case_reference, created
       from finance.queue_deposit_review(
         $1, 'payer_name_mismatch', 'Wrong Payer', 'PAYER WRONG', 'KUTI SEMA')`,
    [reviewReferenceId],
  )
  assert(firstReview.rowCount === 1, "queue_deposit_review returns the review case")
  assert(
    firstReview.rows[0].created === true &&
      /^CASE-[0-9A-Z]{9}$/.test(firstReview.rows[0].case_reference),
    "queue_deposit_review creates a case with a CASE reference",
  )
  const reviewCaseId = firstReview.rows[0].case_id
  const reviewCaseReference = firstReview.rows[0].case_reference

  const replayReview = await testClient.query(
    `select case_id, case_reference, created
       from finance.queue_deposit_review(
         $1, 'payer_name_mismatch', 'Another Name', 'ANOTHER NAME', 'KUTI SEMA')`,
    [reviewReferenceId],
  )
  assert(
    replayReview.rows[0].case_id === reviewCaseId &&
      replayReview.rows[0].case_reference === reviewCaseReference &&
      replayReview.rows[0].created === false,
    "a repeated review keeps the first case, event and links",
  )

  let conflictingReviewReasonRejected = false
  await testClient.query("savepoint review_reason_conflict")
  try {
    await testClient.query(
      "select * from finance.queue_deposit_review($1, 'legal_name_missing', null, null, 'KUTI SEMA')",
      [reviewReferenceId],
    )
  } catch (error) {
    conflictingReviewReasonRejected = error?.code === "23514"
    await testClient.query("rollback to savepoint review_reason_conflict")
  }
  assert(conflictingReviewReasonRejected, "a reference cannot change its review reason")

  let postedReviewRejected = false
  await testClient.query("savepoint review_posted_reference")
  try {
    await testClient.query(
      `select * from finance.queue_deposit_review(
         $1, 'payer_name_mismatch', 'Wrong Payer', 'PAYER WRONG', 'KUTI SEMA')`,
      [providerReferenceRow.rows[0].id],
    )
  } catch (error) {
    postedReviewRejected = error?.code === "23514"
    await testClient.query("rollback to savepoint review_posted_reference")
  }
  assert(postedReviewRejected, "a posted provider reference cannot be queued for review")

  let payoutReviewRejected = false
  await testClient.query("savepoint review_payout_reference")
  try {
    await testClient.query(
      `select * from finance.queue_deposit_review(
         $1, 'payer_name_mismatch', 'Wrong Payer', 'PAYER WRONG', 'KUTI SEMA')`,
      [payoutReferenceId],
    )
  } catch (error) {
    payoutReviewRejected = error?.code === "23514"
    await testClient.query("rollback to savepoint review_payout_reference")
  }
  assert(payoutReviewRejected, "a payout provider reference cannot be queued for deposit review")

  let conflictingFailureReasonRejected = false
  await testClient.query("savepoint review_failure_conflict")
  try {
    await testClient.query(
      `select * from finance.queue_deposit_review(
         $1, 'payer_name_mismatch', 'Wrong Payer', 'PAYER WRONG', 'KUTI SEMA')`,
      [failedReferenceId],
    )
  } catch (error) {
    conflictingFailureReasonRejected = error?.code === "23514"
    await testClient.query("rollback to savepoint review_failure_conflict")
  }
  assert(conflictingFailureReasonRejected, "a failed reference keeps its existing failure reason")

  await testClient.query("reset role")

  const queuedReference = await testClient.query(
    `select status, failure_reason, payer_name_raw, payer_name_normalized
       from finance.provider_references
      where id = $1`,
    [reviewReferenceId],
  )
  assert(
    queuedReference.rows[0].status === "failed" &&
      queuedReference.rows[0].failure_reason === "payer_name_mismatch" &&
      queuedReference.rows[0].payer_name_raw === "Wrong Payer" &&
      queuedReference.rows[0].payer_name_normalized === "PAYER WRONG",
    "queue_deposit_review fails the reference and keeps the first recorded payer name",
  )

  const queuedCase = await testClient.query(
    `select id, reference, case_type, category, status, priority, severity,
            sensitivity, subject_type, subject_id, queue_key, created_by
       from admin.cases
      where id = $1`,
    [reviewCaseId],
  )
  assert(queuedCase.rowCount === 1, "the financial-exception case exists")
  assert(
    queuedCase.rows[0].reference === reviewCaseReference &&
      queuedCase.rows[0].case_type === "financial_exception" &&
      queuedCase.rows[0].status === "OPEN" &&
      queuedCase.rows[0].priority === "high" &&
      queuedCase.rows[0].severity === "high" &&
      queuedCase.rows[0].sensitivity === "sensitive" &&
      queuedCase.rows[0].subject_type === "provider_reference" &&
      queuedCase.rows[0].subject_id === reviewReferenceId &&
      queuedCase.rows[0].queue_key === "finance.deposit_review" &&
      queuedCase.rows[0].created_by === null,
    "the review case is a system-opened sensitive financial exception",
  )

  const queuedCaseCount = await testClient.query(
    `select count(*)::int as count
       from admin.cases
      where case_type = 'financial_exception'
        and subject_type = 'provider_reference'
        and subject_id = $1::text`,
    [reviewReferenceId],
  )
  assert(queuedCaseCount.rows[0].count === 1, "the reference has exactly one review case")

  const queuedEvents = await testClient.query(
    `select event_type, summary, detail
       from admin.case_events
      where case_id = $1`,
    [reviewCaseId],
  )
  assert(
    queuedEvents.rowCount === 1 && queuedEvents.rows[0].event_type === "created",
    "the review case has one created event",
  )
  const eventDetail = queuedEvents.rows[0].detail
  assert(
    eventDetail.reason === "payer_name_mismatch" &&
      eventDetail.provider_reference_id === reviewReferenceId &&
      eventDetail.provider_reference === "PS-REVIEW-0001" &&
      eventDetail.payer_name_raw === "Wrong Payer" &&
      eventDetail.payer_name_normalized === "PAYER WRONG" &&
      eventDetail.legal_name_normalized === "KUTI SEMA",
    "the created event records the match inputs and reason",
  )

  const queuedLinks = await testClient.query(
    `select entity_type, entity_id, link_role
       from admin.case_links
      where case_id = $1
      order by entity_type`,
    [reviewCaseId],
  )
  assert(
    queuedLinks.rowCount === 2 &&
      queuedLinks.rows[0].entity_type === "account" &&
      queuedLinks.rows[0].entity_id === accountId &&
      queuedLinks.rows[0].link_role === "payer_account" &&
      queuedLinks.rows[1].entity_type === "provider_reference" &&
      queuedLinks.rows[1].entity_id === reviewReferenceId &&
      queuedLinks.rows[1].link_role === "subject",
    "the review case links the provider reference and its payer account",
  )

  await testClient.query("rollback")

  // ---- Professional services schema, constraints and RLS (EP-03-010) ----
  const servicesTables = await testClient.query(
    "select tablename from pg_tables where schemaname = 'services' order by tablename",
  )
  const servicesTableNames = new Set(servicesTables.rows.map((row) => row.tablename))
  const expectedServicesTables = [
    "appointments",
    "applications",
    "availability_windows",
    "deliverable_evidence",
    "deliverables",
    "dispute_evidence",
    "earnings_entries",
    "engagements",
    "evidence_references",
    "fee_configurations",
    "jobs",
    "milestones",
    "portfolio_items",
    "portfolio_media_uploads",
    "review_responses",
    "reviews",
    "service_listings",
  ]
  for (const table of expectedServicesTables) {
    assert(servicesTableNames.has(table), `services.${table} exists`)
  }

  const servicesRls = await testClient.query(
    `select c.relname, c.relrowsecurity as enabled, c.relforcerowsecurity as forced
       from pg_class c
      where c.relnamespace = 'services'::regnamespace and c.relkind = 'r'`,
  )
  const servicesRlsByTable = new Map(servicesRls.rows.map((row) => [row.relname, row]))
  for (const table of expectedServicesTables) {
    const row = servicesRlsByTable.get(table)
    assert(row?.enabled === true, `services.${table} enables row level security`)
    assert(row?.forced === true, `services.${table} forces row level security`)
  }

  const servicesComments = await testClient.query(
    `select c.relname, obj_description(c.oid, 'pg_class') as comment
       from pg_class c
      where c.relnamespace = 'services'::regnamespace and c.relkind = 'r'`,
  )
  assert(
    servicesComments.rows.every((row) => Boolean(row.comment)),
    "every services table has a comment",
  )

  const expectedServicesPolicies = {
    fee_configurations: ["SELECT"],
    service_listings: ["SELECT", "INSERT", "UPDATE"],
    portfolio_items: ["SELECT", "INSERT", "UPDATE"],
    jobs: ["SELECT", "INSERT", "UPDATE"],
    applications: ["SELECT", "INSERT", "UPDATE"],
    engagements: ["SELECT", "INSERT", "UPDATE"],
    milestones: ["SELECT", "INSERT", "UPDATE"],
    evidence_references: ["SELECT", "INSERT", "UPDATE"],
    deliverables: ["SELECT", "INSERT", "UPDATE"],
    deliverable_evidence: ["SELECT", "INSERT"],
    appointments: ["SELECT", "INSERT", "UPDATE"],
    availability_windows: ["SELECT", "INSERT", "UPDATE"],
    portfolio_media_uploads: ["SELECT", "INSERT"],
    reviews: ["SELECT", "INSERT", "UPDATE"],
    review_responses: ["SELECT", "INSERT"],
    earnings_entries: ["SELECT", "INSERT"],
    dispute_evidence: ["SELECT", "INSERT"],
  }
  const servicesPolicyRows = await testClient.query(
    "select tablename, cmd from pg_policies where schemaname = 'services'",
  )
  const servicesPoliciesByTable = new Map()
  for (const row of servicesPolicyRows.rows) {
    const operations = servicesPoliciesByTable.get(row.tablename) ?? new Set()
    operations.add(row.cmd)
    servicesPoliciesByTable.set(row.tablename, operations)
  }
  for (const [table, operations] of Object.entries(expectedServicesPolicies)) {
    assert(
      servicesPoliciesByTable.get(table) instanceof Set &&
        [...servicesPoliciesByTable.get(table)].sort().join(",") ===
          [...operations].sort().join(","),
      `${table} has one policy per intended operation`,
    )
  }

  for (const table of expectedServicesTables) {
    const deletion = await testClient.query(
      `select has_table_privilege('hivorr_api', 'services.${table}', 'delete') as allowed`,
    )
    assert(deletion.rows[0].allowed === false, `api role cannot delete services.${table}`)
    const readonlySelect = await testClient.query(
      `select has_table_privilege('hivorr_readonly', 'services.${table}', 'select') as allowed`,
    )
    assert(readonlySelect.rows[0].allowed === true, `readonly may select services.${table}`)
  }
  for (const table of ["fee_configurations", "earnings_entries"]) {
    const insert = await testClient.query(
      `select has_table_privilege('hivorr_api', 'services.${table}', 'insert') as allowed`,
    )
    assert(insert.rows[0].allowed === false, `api role cannot directly insert services.${table}`)
  }
  for (const [table, column, allowed] of [
    ["service_listings", "status", true],
    ["service_listings", "professional_account_id", false],
    ["portfolio_items", "status", true],
    ["portfolio_items", "professional_account_id", false],
    ["jobs", "status", true],
    ["jobs", "client_account_id", false],
    ["applications", "status", true],
    ["applications", "professional_account_id", false],
    ["engagements", "status", true],
    ["engagements", "terms_reference", false],
    ["engagements", "total_amount", false],
    ["engagements", "currency", false],
    ["engagements", "release_arrangement", false],
    ["engagements", "terms_snapshot", false],
    ["milestones", "status", true],
    ["milestones", "amount", false],
    ["deliverables", "status", true],
    ["deliverables", "description", false],
    ["appointments", "status", true],
    ["appointments", "engagement_id", false],
    ["appointments", "reschedule_reason", true],
    ["appointments", "cancel_reason", true],
    ["availability_windows", "active", true],
    ["availability_windows", "professional_account_id", false],
    ["reviews", "status", false],
    ["reviews", "rating", false],
    ["reviews", "moderation_reason", false],
    ["reviews", "moderated_by", false],
    ["evidence_references", "scan_state", false],
  ]) {
    const result = await testClient.query(
      `select has_column_privilege('hivorr_api', 'services.${table}', '${column}', 'update') as allowed`,
    )
    assert(
      result.rows[0].allowed === allowed,
      `api role update grant on services.${table}.${column} is ${allowed}`,
    )
  }

  const earningsSummaryView = await testClient.query(
    `select reloptions from pg_class
      where relnamespace = 'services'::regnamespace and relname = 'earnings_summary' and relkind = 'v'`,
  )
  assert(
    earningsSummaryView.rowCount === 1 &&
      (earningsSummaryView.rows[0].reloptions ?? []).includes("security_invoker=true"),
    "services.earnings_summary is security_invoker",
  )
  const earningsSummaryGrant = await testClient.query(
    "select has_table_privilege('hivorr_api', 'services.earnings_summary', 'select') as allowed",
  )
  assert(earningsSummaryGrant.rows[0].allowed === true, "api may read earnings_summary")
  const ratingSummaryView = await testClient.query(
    `select reloptions from pg_class
      where relnamespace = 'services'::regnamespace and relname = 'rating_summary' and relkind = 'v'`,
  )
  assert(
    ratingSummaryView.rowCount === 1 &&
      (ratingSummaryView.rows[0].reloptions ?? []).includes("security_invoker=true"),
    "services.rating_summary is security_invoker",
  )
  const ratingSummaryGrant = await testClient.query(
    "select has_table_privilege('hivorr_api', 'services.rating_summary', 'select') as allowed",
  )
  assert(ratingSummaryGrant.rows[0].allowed === true, "api may read rating_summary")
  const engagementCountGrant = await testClient.query(
    "select has_function_privilege('hivorr_api', 'services.public_completed_engagement_count(uuid)', 'execute') as allowed",
  )
  assert(
    engagementCountGrant.rows[0].allowed === true,
    "api may execute the completed-engagement count helper",
  )
  for (const fn of [
    "identity.public_active_account_ids(uuid[])",
    "identity.public_account_kyc_tier(uuid)",
    "profile.public_account_service_eligibility(uuid[])",
    "services.public_completed_client_engagement_count(uuid)",
    "services.claim_evidence_for_scan(text, integer, bigint)",
    "services.record_evidence_scan(uuid, text, text, text)",
    "services.release_evidence_scan(uuid, text, text)",
    "services.deliverable_evidence_metadata(uuid)",
    "services.evidence_read_for_participant(uuid, uuid)",
    "services.reveal_due_reviews(uuid)",
    "services.moderate_review(uuid, uuid, text)",
    "services.public_rating_summary(uuid[])",
    "services.record_earnings_entry(uuid, uuid, uuid, uuid, text, numeric, numeric, numeric)",
    "services.dispute_evidence_metadata(uuid)",
    "services.dispute_evidence_read(uuid, uuid)",
    "services.appointment_overlap_exists(uuid, uuid, timestamptz, timestamptz, uuid)",
    "admin.party_services_dispute_view(uuid, uuid)",
    "admin.list_party_services_disputes(uuid, uuid)",
    "admin.services_dispute_view(uuid, uuid)",
    "admin.open_party_services_dispute(uuid, uuid, uuid, text)",
    "admin.add_party_dispute_evidence(uuid, uuid, text, text, text, bigint, text)",
    "admin.set_services_dispute_status(uuid, uuid, text, text)",
    "admin.request_service_dispute_outcome(uuid, uuid, text, numeric, numeric, text)",
    "admin.decide_service_dispute_outcome(uuid, uuid, text, text)",
    "platform.append_outbox_event(text, text, text, jsonb)",
    "finance.ensure_wallet_account(uuid, text)",
    "finance.ensure_ledger_account(text, text, uuid, text)",
    "finance.escrow_held_amount(uuid)",
    "finance.activity_escrow_summary(text, uuid[])",
    "finance.dispute_escrow_view(uuid)",
    "finance.apply_dispute_escrow_transition(uuid, text, uuid, text, text)",
  ]) {
    const grant = await testClient.query(
      "select has_function_privilege('hivorr_api', $1, 'execute') as allowed",
      [fn],
    )
    assert(grant.rows[0].allowed === true, `api may execute ${fn}`)
  }
  for (const fn of [
    "services.due_milestone_releases(integer)",
    "services.record_earnings_entry(uuid, uuid, uuid, uuid, text, numeric, numeric, numeric)",
    "identity.public_account_kyc_tier(uuid)",
    "profile.public_account_service_eligibility(uuid[])",
    "platform.append_outbox_event(text, text, text, jsonb)",
    "platform.set_identity_context(uuid, uuid)",
    "platform.current_account_id()",
    "platform.current_user_id()",
    "finance.ensure_wallet_account(uuid, text)",
    "finance.ensure_ledger_account(text, text, uuid, text)",
    "finance.escrow_held_amount(uuid)",
    "identity.account_financial_hold(uuid)",
    "private.services_engagement_participant(uuid)",
    "private.services_milestone_participant(uuid)",
  ]) {
    const grant = await testClient.query(
      "select has_function_privilege('hivorr_worker', $1, 'execute') as allowed",
      [fn],
    )
    assert(grant.rows[0].allowed === true, `worker may execute ${fn}`)
  }
  for (const [table, privilege, allowed] of [
    ["services.engagements", "select", true],
    ["services.milestones", "select", true],
    ["services.fee_configurations", "select", true],
    ["services.earnings_entries", "select", false],
    ["services.earnings_entries", "insert", false],
    ["finance.escrow_accounts", "select", true],
    ["finance.journal_entries", "insert", true],
    ["finance.postings", "insert", true],
    ["platform.idempotency_keys", "insert", true],
    ["platform.outbox", "insert", false],
  ]) {
    const grant = await testClient.query(
      `select has_table_privilege('hivorr_worker', '${table}', '${privilege}') as allowed`,
    )
    assert(grant.rows[0].allowed === allowed, `worker ${privilege} grant on ${table} is ${allowed}`)
  }
  for (const [table, column, allowed] of [
    ["services.engagements", "status", true],
    ["services.engagements", "total_amount", false],
    ["services.milestones", "status", true],
    ["services.milestones", "amount", false],
    ["services.fee_configurations", "rate_bps", false],
    ["finance.escrow_accounts", "state", true],
    ["finance.escrow_accounts", "payer_account_id", false],
  ]) {
    const grant = await testClient.query(
      `select has_column_privilege('hivorr_worker', '${table}', '${column}', 'update') as allowed`,
    )
    assert(
      grant.rows[0].allowed === allowed,
      `worker update grant on ${table}.${column} is ${allowed}`,
    )
  }

  const servicesIndexes = await testClient.query(
    "select indexname, indexdef from pg_indexes where schemaname = 'services'",
  )
  const servicesIndexMap = new Map(servicesIndexes.rows.map((row) => [row.indexname, row.indexdef]))
  for (const index of [
    "applications_active_idx",
    "engagements_active_job_idx",
    "milestones_one_active_review_idx",
  ]) {
    assert(servicesIndexMap.has(index), `services index ${index} exists`)
  }
  assert(
    /where.*status.*DRAFT.*SUBMITTED.*SHORTLISTED.*ACCEPTED/i.test(
      servicesIndexMap.get("applications_active_idx") ?? "",
    ),
    "applications enforce one active application per job and applicant",
  )

  const svcClient = await testClient.query(
    "insert into identity.accounts (legal_name) values ('Services Client') returning id",
  )
  const svcClientId = svcClient.rows[0].id
  const svcClientUser = await testClient.query(
    "insert into identity.users (account_id, email) values ($1, 'svc-client@example.test') returning id",
    [svcClientId],
  )
  const svcClientUserId = svcClientUser.rows[0].id
  const svcProfessional = await testClient.query(
    "insert into identity.accounts (legal_name) values ('Services Professional') returning id",
  )
  const svcProfessionalId = svcProfessional.rows[0].id
  const svcProfessionalUser = await testClient.query(
    "insert into identity.users (account_id, email) values ($1, 'svc-pro@example.test') returning id",
    [svcProfessionalId],
  )
  const svcProfessionalUserId = svcProfessionalUser.rows[0].id
  const svcOutsider = await testClient.query(
    "insert into identity.accounts (legal_name) values ('Services Outsider') returning id",
  )
  const svcOutsiderId = svcOutsider.rows[0].id
  const svcOutsiderUser = await testClient.query(
    "insert into identity.users (account_id, email) values ($1, 'svc-outsider@example.test') returning id",
    [svcOutsiderId],
  )
  const svcOutsiderUserId = svcOutsiderUser.rows[0].id
  await testClient.query(
    "insert into profile.activity_activations (account_id, activity_id, state) values ($1, 'services.offer', 'ACTIVE')",
    [svcProfessionalId],
  )
  await testClient.query(
    "insert into profile.activity_activations (account_id, activity_id, state) values ($1, 'services.hire', 'ACTIVE')",
    [svcClientId],
  )
  await testClient.query(
    "insert into profile.verification_cases (account_id, lane, state) values ($1, 'identity', 'APPROVED'), ($1, 'trade', 'APPROVED')",
    [svcProfessionalId],
  )

  const svcJob = await testClient.query(
    `insert into services.jobs
       (client_account_id, title, description, budget_amount, currency)
     values ($1, 'Fix leaking sink', 'Kitchen sink leaks under the cabinet', 5000.0000, 'NGN')
     returning id, status, published_at`,
    [svcClientId],
  )
  const svcJobId = svcJob.rows[0].id
  assert(
    svcJob.rows[0].status === "DRAFT" && svcJob.rows[0].published_at === null,
    "a new job starts as a private draft",
  )

  let invalidJobTransition = false
  try {
    await testClient.query("update services.jobs set status = 'CLOSED' where id = $1", [svcJobId])
  } catch (error) {
    invalidJobTransition = error?.code === "23514"
  }
  assert(invalidJobTransition, "an illegal job transition is refused")
  const openedJob = await testClient.query(
    "update services.jobs set status = 'OPEN' where id = $1 returning published_at",
    [svcJobId],
  )
  assert(openedJob.rows[0].published_at !== null, "opening a job stamps published_at")

  let selfApplicationRejected = false
  try {
    await testClient.query(
      `insert into services.applications (job_id, professional_account_id, cover_note)
       values ($1, $2, 'Applying to my own job')`,
      [svcJobId, svcClientId],
    )
  } catch (error) {
    selfApplicationRejected =
      error?.code === "23514" && String(error?.message).includes("self_application_forbidden")
  }
  assert(selfApplicationRejected, "an account cannot apply to its own job")

  const svcApplication = await testClient.query(
    `insert into services.applications (job_id, professional_account_id, cover_note)
     values ($1, $2, 'I can fix this today')
     returning id`,
    [svcJobId, svcProfessionalId],
  )
  const svcApplicationId = svcApplication.rows[0].id
  let duplicateApplicationRejected = false
  try {
    await testClient.query(
      `insert into services.applications (job_id, professional_account_id, cover_note)
       values ($1, $2, 'Second active application')`,
      [svcJobId, svcProfessionalId],
    )
  } catch (error) {
    duplicateApplicationRejected = error?.code === "23505"
  }
  assert(duplicateApplicationRejected, "one active application per job and applicant is enforced")

  const submittedApplication = await testClient.query(
    "update services.applications set status = 'SUBMITTED' where id = $1 returning submitted_at",
    [svcApplicationId],
  )
  assert(
    submittedApplication.rows[0].submitted_at !== null,
    "submitting an application stamps submitted_at",
  )
  let invalidApplicationTransition = false
  try {
    await testClient.query("update services.applications set status = 'DRAFT' where id = $1", [
      svcApplicationId,
    ])
  } catch (error) {
    invalidApplicationTransition = error?.code === "23514"
  }
  assert(invalidApplicationTransition, "an illegal application transition is refused")
  await testClient.query("update services.applications set status = 'ACCEPTED' where id = $1", [
    svcApplicationId,
  ])

  let selfEngagementRejected = false
  try {
    await testClient.query(
      `insert into services.engagements
         (job_id, application_id, client_account_id, professional_account_id, title,
          total_amount, currency, release_arrangement, terms_reference)
       values ($1, $2, $3, $3, 'Fix leaking sink', 5000.0000, 'NGN', 'milestone', 'terms-1')`,
      [svcJobId, svcApplicationId, svcClientId],
    )
  } catch (error) {
    selfEngagementRejected =
      error?.code === "23514" && String(error?.message).includes("self_engagement_forbidden")
  }
  assert(selfEngagementRejected, "an account cannot be both parties to an engagement")

  await testClient.query("begin")
  await testClient.query(
    `insert into services.engagements
       (job_id, application_id, client_account_id, professional_account_id, title,
        total_amount, currency, release_arrangement, terms_reference)
     values ($1, $2, $3, $4, 'Fix leaking sink', 5000.0000, 'NGN', 'milestone', 'terms-1')`,
    [svcJobId, svcApplicationId, svcClientId, svcProfessionalId],
  )
  let engagementWithoutMilestoneRejected = false
  await testClient.query("savepoint engagement_without_milestone")
  try {
    await testClient.query("set constraints all immediate")
    await testClient.query("rollback to savepoint engagement_without_milestone")
  } catch (error) {
    engagementWithoutMilestoneRejected =
      error?.code === "23514" && String(error?.message).includes("engagement_requires_milestone")
    await testClient.query("rollback to savepoint engagement_without_milestone")
  }
  assert(engagementWithoutMilestoneRejected, "an engagement requires at least one milestone")
  await testClient.query("rollback")

  await testClient.query("begin")
  const svcEngagement = await testClient.query(
    `insert into services.engagements
       (job_id, application_id, client_account_id, professional_account_id, title,
        total_amount, currency, release_arrangement, terms_reference)
     values ($1, $2, $3, $4, 'Fix leaking sink', 5000.0000, 'NGN', 'milestone', 'terms-1')
     returning id`,
    [svcJobId, svcApplicationId, svcClientId, svcProfessionalId],
  )
  const svcEngagementId = svcEngagement.rows[0].id
  await testClient.query(
    `insert into services.milestones (engagement_id, sequence, title, amount, currency)
     values ($1, 1, 'Full repair', 4000.0000, 'NGN')`,
    [svcEngagementId],
  )
  let milestoneTotalMismatchRejected = false
  await testClient.query("savepoint milestone_total_mismatch")
  try {
    await testClient.query("set constraints all immediate")
    await testClient.query("rollback to savepoint milestone_total_mismatch")
  } catch (error) {
    milestoneTotalMismatchRejected =
      error?.code === "23514" &&
      String(error?.message).includes("engagement_milestone_total_mismatch")
    await testClient.query("rollback to savepoint milestone_total_mismatch")
  }
  assert(milestoneTotalMismatchRejected, "milestone amounts must sum to the engagement total")
  await testClient.query("rollback")

  await testClient.query("begin")
  const svcEngagement2 = await testClient.query(
    `insert into services.engagements
       (job_id, application_id, client_account_id, professional_account_id, title,
        total_amount, currency, release_arrangement, terms_reference)
     values ($1, $2, $3, $4, 'Fix leaking sink', 5000.0000, 'NGN', 'milestone', 'terms-1')
     returning id`,
    [svcJobId, svcApplicationId, svcClientId, svcProfessionalId],
  )
  const svcEngagementId2 = svcEngagement2.rows[0].id
  const svcMilestone2 = await testClient.query(
    `insert into services.milestones (engagement_id, sequence, title, amount, currency)
     values ($1, 1, 'Full repair', 5000.0000, 'NGN')
     returning id`,
    [svcEngagementId2],
  )
  const svcMilestoneId = svcMilestone2.rows[0].id
  await testClient.query("set constraints all immediate")
  await testClient.query("commit")

  let duplicateEngagementRejected = false
  try {
    await testClient.query(
      `insert into services.engagements
         (job_id, application_id, client_account_id, professional_account_id, title,
          total_amount, currency, release_arrangement, terms_reference)
       values ($1, $2, $3, $4, 'Duplicate engagement', 5000.0000, 'NGN', 'milestone', 'terms-2')`,
      [svcJobId, svcApplicationId, svcClientId, svcProfessionalId],
    )
  } catch (error) {
    duplicateEngagementRejected = error?.code === "23505"
  }
  assert(duplicateEngagementRejected, "one engagement per application is enforced")

  let engagementTermsImmutable = false
  try {
    await testClient.query(
      "update services.engagements set terms_snapshot = '{\"tampered\":true}'::jsonb where id = $1",
      [svcEngagementId2],
    )
  } catch (error) {
    engagementTermsImmutable =
      error?.code === "23514" && String(error?.message).includes("engagement_terms_immutable")
  }
  assert(engagementTermsImmutable, "engagement terms snapshot is immutable")
  let engagementAmountImmutable = false
  try {
    await testClient.query("update services.engagements set total_amount = 1.0000 where id = $1", [
      svcEngagementId2,
    ])
  } catch (error) {
    engagementAmountImmutable =
      error?.code === "23514" && String(error?.message).includes("engagement_terms_immutable")
  }
  assert(engagementAmountImmutable, "engagement monetary terms are immutable")

  await testClient.query("update services.engagements set status = 'ACTIVE' where id = $1", [
    svcEngagementId2,
  ])
  await testClient.query("update services.milestones set status = 'FUNDED' where id = $1", [
    svcMilestoneId,
  ])
  const svcEvidence = await testClient.query(
    `insert into services.evidence_references
       (owner_account_id, object_key, content_type, size_bytes, sha256)
     values ($1, 'services/evidence/1.pdf', 'application/pdf', 1024, $2)
     returning id`,
    [svcProfessionalId, "a".repeat(64)],
  )
  const svcEvidenceId = svcEvidence.rows[0].id
  const claimedEvidence = await testClient.query(
    "select id from services.claim_evidence_for_scan($1, 10, 60000)",
    ["db-probe"],
  )
  assert(
    claimedEvidence.rows.some((row) => row.id === svcEvidenceId),
    "services delivery evidence can be claimed for scanning",
  )
  const recordedEvidence = await testClient.query(
    "select services.record_evidence_scan($1, $2, 'CLEAN', 'probe') as state",
    [svcEvidenceId, "db-probe"],
  )
  assert(
    recordedEvidence.rows[0]?.state === "CLEAN",
    "services delivery evidence scan records a clean verdict",
  )
  let clientDeliverableRejected = false
  try {
    await testClient.query(
      `insert into services.deliverables
         (milestone_id, submitted_by_account_id, description)
       values ($1, $2, 'Client trying to submit')`,
      [svcMilestoneId, svcClientId],
    )
  } catch (error) {
    clientDeliverableRejected =
      error?.code === "23514" &&
      String(error?.message).includes("deliverable_submitter_not_professional")
  }
  assert(clientDeliverableRejected, "only the engagement professional submits deliverables")
  const svcDeliverable = await testClient.query(
    `insert into services.deliverables (milestone_id, submitted_by_account_id, description)
     values ($1, $2, 'Repair complete with before and after photos')
     returning id, status`,
    [svcMilestoneId, svcProfessionalId],
  )
  const svcDeliverableId = svcDeliverable.rows[0].id
  assert(svcDeliverable.rows[0].status === "SUBMITTED", "a new deliverable starts submitted")
  await testClient.query(
    `insert into services.deliverable_evidence (deliverable_id, evidence_id)
     values ($1, $2)`,
    [svcDeliverableId, svcEvidenceId],
  )
  let deliverableContentImmutable = false
  try {
    await testClient.query(
      "update services.deliverables set description = 'Rewritten' where id = $1",
      [svcDeliverableId],
    )
  } catch (error) {
    deliverableContentImmutable = error?.code === "23514"
  }
  assert(deliverableContentImmutable, "deliverable content is immutable")
  const acceptedDeliverable = await testClient.query(
    "update services.deliverables set status = 'ACCEPTED' where id = $1 returning reviewed_at",
    [svcDeliverableId],
  )
  assert(
    acceptedDeliverable.rows[0].reviewed_at !== null,
    "accepting a deliverable stamps reviewed_at",
  )
  let evidenceLinkMutationRejected = false
  try {
    await testClient.query(
      "update services.deliverable_evidence set evidence_id = evidence_id where deliverable_id = $1",
      [svcDeliverableId],
    )
  } catch (error) {
    evidenceLinkMutationRejected = error?.code === "42501"
  }
  assert(evidenceLinkMutationRejected, "deliverable evidence links are append-only")

  await testClient.query("update services.milestones set status = 'SUBMITTED' where id = $1", [
    svcMilestoneId,
  ])
  let invalidMilestoneTransition = false
  try {
    await testClient.query("update services.milestones set status = 'FUNDED' where id = $1", [
      svcMilestoneId,
    ])
  } catch (error) {
    invalidMilestoneTransition = error?.code === "23514"
  }
  assert(invalidMilestoneTransition, "an illegal milestone transition is refused")
  await testClient.query("update services.milestones set status = 'APPROVED' where id = $1", [
    svcMilestoneId,
  ])
  const releasedMilestone = await testClient.query(
    "update services.milestones set status = 'RELEASED' where id = $1 returning released_at",
    [svcMilestoneId],
  )
  assert(releasedMilestone.rows[0].released_at !== null, "releasing a milestone stamps released_at")

  const completedEngagement = await testClient.query(
    `update services.engagements
        set status = 'COMPLETED'
      where id = $1
      returning completed_at, review_window_closes_at`,
    [svcEngagementId2],
  )
  const completedAt = new Date(completedEngagement.rows[0].completed_at)
  const windowCloses = new Date(completedEngagement.rows[0].review_window_closes_at)
  assert(
    completedEngagement.rows[0].completed_at !== null &&
      windowCloses.getTime() - completedAt.getTime() === 14 * 24 * 60 * 60 * 1000,
    "completing an engagement opens a 14-day review window",
  )

  const svcAppointment = await testClient.query(
    `insert into services.appointments
       (engagement_id, starts_at, ends_at, timezone, created_by_account_id)
     values ($1, now() + interval '2 days', now() + interval '2 days 1 hour', 'Africa/Lagos', $2)
     returning id, status`,
    [svcEngagementId2, svcClientId],
  )
  const svcAppointmentId = svcAppointment.rows[0].id
  assert(svcAppointment.rows[0].status === "SCHEDULED", "a new appointment starts scheduled")
  let invalidAppointmentRejected = false
  try {
    await testClient.query(
      `insert into services.appointments
         (engagement_id, starts_at, ends_at, timezone, created_by_account_id)
       values ($1, now() + interval '3 days', now() + interval '2 days', 'Africa/Lagos', $2)`,
      [svcEngagementId2, svcClientId],
    )
  } catch (error) {
    invalidAppointmentRejected = error?.code === "23514"
  }
  assert(invalidAppointmentRejected, "an appointment must end after it starts")

  let overlappingAppointmentRejected = false
  try {
    await testClient.query(
      `insert into services.appointments
         (engagement_id, starts_at, ends_at, timezone, created_by_account_id)
       values ($1, now() + interval '2 days 30 minutes', now() + interval '2 days 1 hour 30 minutes', 'Africa/Lagos', $2)`,
      [svcEngagementId2, svcProfessionalId],
    )
  } catch (error) {
    overlappingAppointmentRejected = error?.code === "23P01"
  }
  assert(
    overlappingAppointmentRejected,
    "overlapping active appointments for a participant are refused",
  )

  let nonParticipantAppointmentRejected = false
  try {
    await testClient.query(
      `insert into services.appointments
         (engagement_id, starts_at, ends_at, timezone, created_by_account_id)
       values ($1, now() + interval '2 days 8 hours', now() + interval '2 days 9 hours', 'Africa/Lagos', $2)`,
      [svcEngagementId2, svcOutsiderId],
    )
  } catch (error) {
    nonParticipantAppointmentRejected =
      error?.code === "23514" &&
      String(error?.message).includes("appointment_creator_not_participant")
  }
  assert(
    nonParticipantAppointmentRejected,
    "only an engagement participant can create an appointment",
  )

  let offsetAppointmentTimezoneRejected = false
  try {
    await testClient.query(
      `insert into services.appointments
         (engagement_id, starts_at, ends_at, timezone, created_by_account_id)
       values ($1, now() + interval '2 days 10 hours', now() + interval '2 days 11 hours', '+01:00', $2)`,
      [svcEngagementId2, svcClientId],
    )
  } catch (error) {
    offsetAppointmentTimezoneRejected = error?.code === "23514"
  }
  assert(offsetAppointmentTimezoneRejected, "appointment timezone refuses fixed-offset strings")

  let rescheduleWithoutReasonRejected = false
  try {
    await testClient.query(
      `update services.appointments
          set starts_at = now() + interval '2 days 2 hours',
              ends_at = now() + interval '2 days 3 hours',
              status = 'RESCHEDULED'
        where id = $1`,
      [svcAppointmentId],
    )
  } catch (error) {
    rescheduleWithoutReasonRejected = error?.code === "23514"
  }
  assert(rescheduleWithoutReasonRejected, "rescheduling an appointment requires a reason")
  const rescheduledAppointment = await testClient.query(
    `update services.appointments
        set starts_at = now() + interval '2 days 2 hours',
            ends_at = now() + interval '2 days 3 hours',
            status = 'RESCHEDULED',
            reschedule_reason = 'Client asked to move'
      where id = $1
      returning status, reschedule_reason`,
    [svcAppointmentId],
  )
  assert(
    rescheduledAppointment.rows[0]?.status === "RESCHEDULED" &&
      rescheduledAppointment.rows[0]?.reschedule_reason === "Client asked to move",
    "a reschedule with a reason records the reason",
  )

  const secondAppointment = await testClient.query(
    `insert into services.appointments
       (engagement_id, starts_at, ends_at, timezone, created_by_account_id)
     values ($1, now() + interval '2 days 5 hours', now() + interval '2 days 6 hours', 'Africa/Lagos', $2)
     returning id, status`,
    [svcEngagementId2, svcProfessionalId],
  )
  const secondAppointmentId = secondAppointment.rows[0].id
  assert(
    secondAppointment.rows[0].status === "SCHEDULED",
    "a non-overlapping appointment is created",
  )

  let overlappingRescheduleRejected = false
  try {
    await testClient.query(
      `update services.appointments
          set starts_at = now() + interval '2 days 2 hours 30 minutes',
              ends_at = now() + interval '2 days 3 hours 30 minutes',
              status = 'RESCHEDULED',
              reschedule_reason = 'Try to overlap'
        where id = $1`,
      [secondAppointmentId],
    )
  } catch (error) {
    overlappingRescheduleRejected = error?.code === "23P01"
  }
  assert(overlappingRescheduleRejected, "rescheduling into an overlapping slot is refused")

  let cancelWithoutReasonRejected = false
  try {
    await testClient.query("update services.appointments set status = 'CANCELLED' where id = $1", [
      secondAppointmentId,
    ])
  } catch (error) {
    cancelWithoutReasonRejected = error?.code === "23514"
  }
  assert(cancelWithoutReasonRejected, "cancelling an appointment requires a reason")
  const cancelledAppointment = await testClient.query(
    `update services.appointments
        set status = 'CANCELLED', cancel_reason = 'Client asked to cancel'
      where id = $1
      returning status, cancel_reason`,
    [secondAppointmentId],
  )
  assert(
    cancelledAppointment.rows[0]?.status === "CANCELLED" &&
      cancelledAppointment.rows[0]?.cancel_reason === "Client asked to cancel",
    "a cancellation with a reason records the reason",
  )
  let terminalCancelledUpdateRejected = false
  try {
    await testClient.query(
      "update services.appointments set cancel_reason = 'Changed again' where id = $1",
      [secondAppointmentId],
    )
  } catch (error) {
    terminalCancelledUpdateRejected = error?.code === "23514"
  }
  assert(terminalCancelledUpdateRejected, "a cancelled appointment is terminal and immutable")

  const completedAppointment = await testClient.query(
    "update services.appointments set status = 'COMPLETED' where id = $1 returning status",
    [svcAppointmentId],
  )
  assert(
    completedAppointment.rows[0]?.status === "COMPLETED",
    "a rescheduled appointment can complete",
  )
  let invalidAppointmentTransition = false
  try {
    await testClient.query("update services.appointments set status = 'CANCELLED' where id = $1", [
      svcAppointmentId,
    ])
  } catch (error) {
    invalidAppointmentTransition = error?.code === "23514"
  }
  assert(invalidAppointmentTransition, "a completed appointment is terminal")

  const replacementAppointment = await testClient.query(
    `insert into services.appointments
       (engagement_id, starts_at, ends_at, timezone, created_by_account_id)
     values ($1, now() + interval '2 days 5 hours', now() + interval '2 days 6 hours', 'Africa/Lagos', $2)
     returning id`,
    [svcEngagementId2, svcClientId],
  )
  assert(
    replacementAppointment.rowCount === 1,
    "a cancelled appointment does not block a replacement in the same slot",
  )
  await testClient.query(
    `update services.appointments
        set status = 'CANCELLED', cancel_reason = 'Replaced'
      where id = $1`,
    [replacementAppointment.rows[0].id],
  )

  const svcAvailability = await testClient.query(
    `insert into services.availability_windows
       (professional_account_id, day_of_week, local_start_time, local_end_time, timezone)
     values ($1, 1, '09:00', '17:00', 'Africa/Lagos')
     returning id, active`,
    [svcProfessionalId],
  )
  const svcAvailabilityId = svcAvailability.rows[0].id
  assert(svcAvailability.rows[0].active === true, "an availability window starts active")
  let invalidAvailabilityWindowRejected = false
  try {
    await testClient.query(
      `insert into services.availability_windows
         (professional_account_id, day_of_week, local_start_time, local_end_time, timezone)
       values ($1, 1, '17:00', '09:00', 'Africa/Lagos')`,
      [svcProfessionalId],
    )
  } catch (error) {
    invalidAvailabilityWindowRejected = error?.code === "23514"
  }
  assert(invalidAvailabilityWindowRejected, "an availability window must end after it starts")
  let invalidAvailabilityDayRejected = false
  try {
    await testClient.query(
      `insert into services.availability_windows
         (professional_account_id, day_of_week, local_start_time, local_end_time, timezone)
       values ($1, 8, '09:00', '17:00', 'Africa/Lagos')`,
      [svcProfessionalId],
    )
  } catch (error) {
    invalidAvailabilityDayRejected = error?.code === "23514"
  }
  assert(invalidAvailabilityDayRejected, "availability dayOfWeek is limited to ISO 1–7")
  let offsetAvailabilityTimezoneRejected = false
  try {
    await testClient.query(
      `insert into services.availability_windows
         (professional_account_id, day_of_week, local_start_time, local_end_time, timezone)
       values ($1, 2, '09:00', '17:00', '+01:00')`,
      [svcProfessionalId],
    )
  } catch (error) {
    offsetAvailabilityTimezoneRejected = error?.code === "23514"
  }
  assert(offsetAvailabilityTimezoneRejected, "availability timezone refuses fixed-offset strings")

  const svcReview = await testClient.query(
    `insert into services.reviews
       (engagement_id, reviewer_account_id, rating, comment)
     values ($1, $2, 4, 'Good work')
     returning id, status, reviewee_account_id`,
    [svcEngagementId2, svcClientId],
  )
  const svcReviewId = svcReview.rows[0].id
  assert(
    svcReview.rows[0].status === "SUBMITTED" &&
      svcReview.rows[0].reviewee_account_id === svcProfessionalId,
    "a review starts submitted and derives the reviewee",
  )
  let duplicateReviewRejected = false
  try {
    await testClient.query(
      `insert into services.reviews (engagement_id, reviewer_account_id, rating)
       values ($1, $2, 5)`,
      [svcEngagementId2, svcClientId],
    )
  } catch (error) {
    duplicateReviewRejected = error?.code === "23505"
  }
  assert(duplicateReviewRejected, "one review per party per engagement is enforced")
  let outOfRangeRatingRejected = false
  try {
    await testClient.query(
      `insert into services.reviews (engagement_id, reviewer_account_id, rating)
       values ($1, $2, 6)`,
      [svcEngagementId2, svcProfessionalId],
    )
  } catch (error) {
    outOfRangeRatingRejected = error?.code === "23514"
  }
  assert(outOfRangeRatingRejected, "a rating outside 1-5 is refused")

  // Double-blind visibility before reveal through the API role.
  await testClient.query("begin")
  await testClient.query("set role hivorr_api")
  await testClient.query("select platform.set_identity_context($1, $2)", [
    svcProfessionalId,
    svcProfessionalUserId,
  ])
  const hiddenFromCounterparty = await testClient.query(
    "select count(*)::int as count from services.reviews where id = $1",
    [svcReviewId],
  )
  await testClient.query("select platform.set_identity_context($1, $2)", [
    svcOutsiderId,
    svcOutsiderUserId,
  ])
  const hiddenFromOutsider = await testClient.query(
    "select count(*)::int as count from services.reviews where id = $1",
    [svcReviewId],
  )
  await testClient.query("select platform.set_identity_context($1, $2)", [
    svcClientId,
    svcClientUserId,
  ])
  const visibleToReviewer = await testClient.query(
    "select count(*)::int as count from services.reviews where id = $1",
    [svcReviewId],
  )
  await testClient.query("rollback")
  assert(
    hiddenFromCounterparty.rows[0].count === 0,
    "a submitted review is hidden from the counterparty",
  )
  assert(hiddenFromOutsider.rows[0].count === 0, "a submitted review is hidden from the public")
  assert(visibleToReviewer.rows[0].count === 1, "a reviewer reads their own submitted review")

  await testClient.query("begin")
  await testClient.query("select platform.set_identity_context($1, $2)", [
    svcClientId,
    svcClientUserId,
  ])
  const revealNotDue = await testClient.query(
    "select review_id from services.reveal_due_reviews($1)",
    [svcEngagementId2],
  )
  await testClient.query("rollback")
  assert(
    revealNotDue.rowCount === 0,
    "a single submitted review stays hidden while the review window is open",
  )

  await testClient.query("begin")
  await testClient.query("select platform.set_identity_context($1, $2)", [
    svcClientId,
    svcClientUserId,
  ])
  await testClient.query(
    "update services.engagements set completed_at = now() - interval '15 days' where id = $1",
    [svcEngagementId2],
  )
  const revealWindowClosed = await testClient.query(
    "select review_id, trigger_reason from services.reveal_due_reviews($1)",
    [svcEngagementId2],
  )
  const revealedByWindow = await testClient.query(
    "select status, revealed_at from services.reviews where id = $1",
    [svcReviewId],
  )
  await testClient.query("update services.engagements set completed_at = $2 where id = $1", [
    svcEngagementId2,
    completedAt,
  ])
  const reopenedWindow = await testClient.query(
    "select review_window_closes_at from services.engagements where id = $1",
    [svcEngagementId2],
  )
  await testClient.query("commit")
  assert(
    revealWindowClosed.rowCount === 1 &&
      revealWindowClosed.rows[0].review_id === svcReviewId &&
      revealWindowClosed.rows[0].trigger_reason === "WINDOW_CLOSED",
    "closing the review window reveals a submitted review",
  )
  assert(
    revealedByWindow.rows[0].status === "REVEALED" && revealedByWindow.rows[0].revealed_at !== null,
    "window-closed reveal stamps revealed_at",
  )
  assert(
    new Date(reopenedWindow.rows[0].review_window_closes_at).getTime() === windowCloses.getTime(),
    "restoring completion restores the 14-day review window",
  )

  const svcReview2 = await testClient.query(
    `insert into services.reviews (engagement_id, reviewer_account_id, rating)
     values ($1, $2, 5) returning id`,
    [svcEngagementId2, svcProfessionalId],
  )
  const svcReview2Id = svcReview2.rows[0].id
  let reviewContentImmutable = false
  try {
    await testClient.query("update services.reviews set rating = 1 where id = $1", [svcReviewId])
  } catch (error) {
    reviewContentImmutable = error?.code === "23514"
  }
  assert(reviewContentImmutable, "review content is immutable")
  let responseBeforeRevealRejected = false
  try {
    await testClient.query(
      `insert into services.review_responses (review_id, responder_account_id, body)
       values ($1, $2, 'Thanks')`,
      [svcReview2Id, svcClientId],
    )
  } catch (error) {
    responseBeforeRevealRejected = error?.code === "23514"
  }
  assert(responseBeforeRevealRejected, "a response is accepted only after the review is revealed")
  await testClient.query("begin")
  await testClient.query("select platform.set_identity_context($1, $2)", [
    svcClientId,
    svcClientUserId,
  ])
  const revealBoth = await testClient.query(
    "select review_id, trigger_reason from services.reveal_due_reviews($1)",
    [svcEngagementId2],
  )
  await testClient.query("commit")
  assert(
    revealBoth.rowCount === 1 &&
      revealBoth.rows[0].review_id === svcReview2Id &&
      revealBoth.rows[0].trigger_reason === "BOTH_SUBMITTED",
    "both submitted reviews reveal together",
  )
  const svcResponse = await testClient.query(
    `insert into services.review_responses (review_id, responder_account_id, body)
     values ($1, $2, 'Thanks') returning id`,
    [svcReviewId, svcProfessionalId],
  )
  let duplicateResponseRejected = false
  try {
    await testClient.query(
      `insert into services.review_responses (review_id, responder_account_id, body)
       values ($1, $2, 'Second response')`,
      [svcReviewId, svcProfessionalId],
    )
  } catch (error) {
    duplicateResponseRejected = error?.code === "23505"
  }
  assert(duplicateResponseRejected, "one response per review is enforced")
  let responseMutationRejected = false
  try {
    await testClient.query("update services.review_responses set body = 'Edited' where id = $1", [
      svcResponse.rows[0].id,
    ])
  } catch (error) {
    responseMutationRejected = error?.code === "42501"
  }
  assert(responseMutationRejected, "review responses are immutable")
  let moderationReasonRequired = false
  try {
    await testClient.query("update services.reviews set status = 'MODERATED' where id = $1", [
      svcReview2Id,
    ])
  } catch (error) {
    moderationReasonRequired = error?.code === "23514"
  }
  assert(moderationReasonRequired, "moderating a review requires a reason")

  await testClient.query("begin")
  await testClient.query("select platform.set_identity_context($1, $2)", [
    svcClientId,
    svcClientUserId,
  ])
  let moderationDenied = false
  try {
    await testClient.query("select * from services.moderate_review($1, $2, $3)", [
      svcClientUserId,
      svcReview2Id,
      "policy",
    ])
  } catch (error) {
    moderationDenied = error?.code === "42501"
  }
  await testClient.query("rollback")
  assert(moderationDenied, "moderation requires admin.dispute.resolve")

  await testClient.query("begin")
  await testClient.query("select platform.set_identity_context($1, $2)", [
    snapshotAccount.rows[0].id,
    actorId,
  ])
  const moderatedReview = await testClient.query(
    "select id, status, previous_status, changed from services.moderate_review($1, $2, $3)",
    [actorId, svcReview2Id, "policy"],
  )
  const moderatedRow = await testClient.query(
    "select moderated_by, moderation_reason from services.reviews where id = $1",
    [svcReview2Id],
  )
  const repeatedModeration = await testClient.query(
    "select status, changed from services.moderate_review($1, $2, $3)",
    [actorId, svcReview2Id, "policy"],
  )
  await testClient.query("commit")
  assert(
    moderatedReview.rows[0]?.status === "MODERATED" &&
      moderatedReview.rows[0]?.previous_status === "REVEALED" &&
      moderatedReview.rows[0]?.changed === true &&
      moderatedRow.rows[0]?.moderated_by === actorId &&
      moderatedRow.rows[0]?.moderation_reason === "policy",
    "a permitted moderator hides a review with a reason",
  )
  assert(repeatedModeration.rows[0]?.changed === false, "repeated moderation is a no-op")

  const svcEarningsEntry = await testClient.query(
    "select id from finance.journal_entries where reference = 'DEP-API-0001' limit 1",
  )
  assert(svcEarningsEntry.rowCount === 1, "the ledger has a journal entry for the earnings probe")
  const earningsLedgerEntryId = svcEarningsEntry.rows[0].id
  const svcEarnings = await testClient.query(
    `insert into services.earnings_entries
       (engagement_id, milestone_id, professional_account_id, ledger_entry_id,
        currency, gross_amount, fee_amount, net_amount)
     values ($1, $2, $3, $4, 'NGN', 5000.0000, 0.0000, 5000.0000)
     returning id`,
    [svcEngagementId2, svcMilestoneId, svcProfessionalId, earningsLedgerEntryId],
  )
  let earningsBalanceRejected = false
  try {
    await testClient.query(
      `insert into services.earnings_entries
         (engagement_id, milestone_id, professional_account_id, ledger_entry_id,
          currency, gross_amount, fee_amount, net_amount)
       values ($1, $2, $3, $4, 'NGN', 5000.0000, 100.0000, 4000.0000)`,
      [svcEngagementId2, svcMilestoneId, svcProfessionalId, earningsLedgerEntryId],
    )
  } catch (error) {
    earningsBalanceRejected = error?.code === "23514"
  }
  assert(earningsBalanceRejected, "earnings gross must equal fee plus net")
  let earningsMutationRejected = false
  try {
    await testClient.query(
      "update services.earnings_entries set net_amount = 1.0000 where id = $1",
      [svcEarnings.rows[0].id],
    )
  } catch (error) {
    earningsMutationRejected = error?.code === "42501"
  }
  assert(earningsMutationRejected, "earnings entries are append-only")
  const feeRows = await testClient.query(
    "select count(*)::int as count from services.fee_configurations",
  )
  assert(feeRows.rows[0].count === 0, "no fee configuration row is seeded")

  // Earnings projection write path and fee-revenue account provisioning (EP-03-031).
  const otherLedgerEntry = await testClient.query(
    "select id from finance.journal_entries where id <> $1 order by id limit 1",
    [earningsLedgerEntryId],
  )
  assert(
    otherLedgerEntry.rowCount === 1,
    "another ledger entry exists for the earnings function probe",
  )
  const earningsProbeLedgerEntryId = otherLedgerEntry.rows[0].id

  await testClient.query("begin")
  await testClient.query("set local role hivorr_api")
  await testClient.query("select platform.set_identity_context($1, $2)", [
    svcProfessionalId,
    svcProfessionalUserId,
  ])
  const recordedEarnings = await testClient.query(
    `select services.record_earnings_entry($1, $2, $3, $4, 'NGN', 1000.0000, 50.0000, 950.0000) as id`,
    [earningsProbeLedgerEntryId, svcEngagementId2, svcMilestoneId, svcProfessionalId],
  )
  const replayedEarnings = await testClient.query(
    `select services.record_earnings_entry($1, $2, $3, $4, 'NGN', 1000.0000, 50.0000, 950.0000) as id`,
    [earningsProbeLedgerEntryId, svcEngagementId2, svcMilestoneId, svcProfessionalId],
  )
  let conflictingEarningsRejected = false
  await testClient.query("savepoint earnings_function_conflict")
  try {
    await testClient.query(
      `select services.record_earnings_entry($1, $2, $3, $4, 'NGN', 1000.0000, 100.0000, 900.0000)`,
      [earningsProbeLedgerEntryId, svcEngagementId2, svcMilestoneId, svcProfessionalId],
    )
  } catch (error) {
    conflictingEarningsRejected = error?.code === "23514"
    await testClient.query("rollback to savepoint earnings_function_conflict")
  }
  await testClient.query("rollback")
  assert(
    recordedEarnings.rows[0]?.id && recordedEarnings.rows[0].id === replayedEarnings.rows[0]?.id,
    "record_earnings_entry is idempotent per ledger entry",
  )
  assert(conflictingEarningsRejected, "record_earnings_entry refuses a conflicting replay")

  const expectedTier = await testClient.query(
    "select kyc_tier from identity.accounts where id = $1",
    [svcProfessionalId],
  )
  const kycTierProbe = await testClient.query(
    "select identity.public_account_kyc_tier($1) as tier",
    [svcProfessionalId],
  )
  assert(
    kycTierProbe.rows[0]?.tier === expectedTier.rows[0]?.kyc_tier,
    "public_account_kyc_tier returns the account tier label",
  )

  await testClient.query("begin")
  await testClient.query("set local role hivorr_api")
  await testClient.query("select platform.set_identity_context($1, $2)", [
    svcProfessionalId,
    svcProfessionalUserId,
  ])
  const feeAccount = await testClient.query(
    "select finance.ensure_ledger_account('fee_revenue', 'platform', null::uuid, 'NGN') as id",
  )
  const feeAccountAgain = await testClient.query(
    "select finance.ensure_ledger_account('fee_revenue', 'platform', null::uuid, 'NGN') as id",
  )
  let feeAccountOwnerRejected = false
  await testClient.query("savepoint fee_account_owner_guard")
  try {
    await testClient.query(
      "select finance.ensure_ledger_account('fee_revenue', 'account', null::uuid, 'NGN')",
    )
  } catch (error) {
    feeAccountOwnerRejected = error?.code === "22023"
    await testClient.query("rollback to savepoint fee_account_owner_guard")
  }
  await testClient.query("rollback")
  assert(
    feeAccount.rows[0]?.id && feeAccount.rows[0].id === feeAccountAgain.rows[0]?.id,
    "ensure_ledger_account provisions one fee_revenue account per currency",
  )
  assert(feeAccountOwnerRejected, "fee_revenue accounts must be platform-owned")

  // RLS allow/deny probes through the API role and real account contexts.
  await testClient.query("begin")
  await testClient.query("set role hivorr_api")
  await testClient.query("select platform.set_identity_context($1, $2)", [
    svcProfessionalId,
    svcProfessionalUserId,
  ])
  const svcListing = await testClient.query(
    `insert into services.service_listings
       (professional_account_id, title, description, rate_amount, currency)
     values ($1, 'Plumbing repair', 'Fixes leaks and drains', 15000.0000, 'NGN')
     returning id`,
    [svcProfessionalId],
  )
  const svcListingId = svcListing.rows[0].id
  const publishedListing = await testClient.query(
    `update services.service_listings
        set status = 'PUBLISHED', published_at = now()
      where id = $1 returning status`,
    [svcListingId],
  )
  assert(publishedListing.rows[0].status === "PUBLISHED", "the owner may publish a listing")
  const draftListing = await testClient.query(
    `insert into services.service_listings
       (professional_account_id, title, description, rate_amount, currency)
     values ($1, 'Private draft', 'Not published yet', 1000.0000, 'NGN')
     returning id`,
    [svcProfessionalId],
  )
  const draftListingId = draftListing.rows[0].id
  const portfolioUploadKey = "public-media/portfolio/01900000-0000-7000-8000-00000000a001.jpg"
  const publishedPortfolioUploadKey =
    "public-media/portfolio/01900000-0000-7000-8000-00000000a002.jpg"
  const svcPortfolioUpload = await testClient.query(
    `insert into services.portfolio_media_uploads
       (owner_account_id, media_key, content_type, size_bytes)
     values ($1, $2, 'image/jpeg', 2048)
     returning id`,
    [svcProfessionalId, portfolioUploadKey],
  )
  assert(svcPortfolioUpload.rowCount === 1, "the professional may register a public-media upload")
  const svcPortfolio = await testClient.query(
    `insert into services.portfolio_items (professional_account_id, title, media_key)
     values ($1, 'Bathroom refit', $2)
     returning id`,
    [svcProfessionalId, portfolioUploadKey],
  )
  assert(svcPortfolio.rowCount === 1, "the professional may create a portfolio item")

  for (const [label, badMediaKey] of [
    ["private bucket", `private-documents/portfolio/${svcProfessionalId}/bathroom.jpg`],
    ["url", `https://example.test/public-media/portfolio/${svcProfessionalId}/bathroom.jpg`],
    ["non-image", `public-media/portfolio/${svcProfessionalId}/bathroom.svg`],
    ["unregistered key", "public-media/portfolio/01900000-0000-7000-8000-00000000b001.jpg"],
  ]) {
    let rejected = false
    await testClient.query("savepoint portfolio_media_key_guard")
    try {
      await testClient.query(
        `insert into services.portfolio_items (professional_account_id, title, media_key)
         values ($1, 'Bad portfolio media', $2)`,
        [svcProfessionalId, badMediaKey],
      )
    } catch (error) {
      rejected = error?.code === "23514"
      await testClient.query("rollback to savepoint portfolio_media_key_guard")
    }
    assert(rejected, `portfolio media key rejects ${label}`)
  }

  let portfolioInitialPublishedRejected = false
  await testClient.query("savepoint portfolio_initial_status_guard")
  try {
    await testClient.query(
      `insert into services.portfolio_items
         (professional_account_id, title, media_key, status)
       values ($1, 'Published on insert', $2, 'PUBLISHED')`,
      [svcProfessionalId, portfolioUploadKey],
    )
  } catch (error) {
    portfolioInitialPublishedRejected = error?.code === "23514"
    await testClient.query("rollback to savepoint portfolio_initial_status_guard")
  }
  assert(portfolioInitialPublishedRejected, "a portfolio item must start as DRAFT")

  await testClient.query(
    `insert into services.portfolio_media_uploads
       (owner_account_id, media_key, content_type, size_bytes)
     values ($1, $2, 'image/jpeg', 4096)`,
    [svcProfessionalId, publishedPortfolioUploadKey],
  )
  const svcPublishedPortfolio = await testClient.query(
    `insert into services.portfolio_items (professional_account_id, title, media_key)
     values ($1, 'Kitchen refit', $2)
     returning id`,
    [svcProfessionalId, publishedPortfolioUploadKey],
  )
  const svcPublishedPortfolioId = svcPublishedPortfolio.rows[0].id
  await testClient.query("update services.portfolio_items set status = 'PUBLISHED' where id = $1", [
    svcPublishedPortfolioId,
  ])
  const unpublishedPortfolio = await testClient.query(
    "update services.portfolio_items set status = 'DRAFT' where id = $1 returning status",
    [svcPublishedPortfolioId],
  )
  assert(
    unpublishedPortfolio.rows[0]?.status === "DRAFT",
    "a published portfolio item may be unpublished to DRAFT",
  )
  await testClient.query("update services.portfolio_items set status = 'PUBLISHED' where id = $1", [
    svcPublishedPortfolioId,
  ])

  const svcArchivedPortfolio = await testClient.query(
    `insert into services.portfolio_items (professional_account_id, title)
     values ($1, 'Archived work')
     returning id`,
    [svcProfessionalId],
  )
  const svcArchivedPortfolioId = svcArchivedPortfolio.rows[0].id
  await testClient.query("update services.portfolio_items set status = 'ARCHIVED' where id = $1", [
    svcArchivedPortfolioId,
  ])
  let archivedPortfolioMutationRejected = false
  await testClient.query("savepoint portfolio_archived_guard")
  try {
    await testClient.query("update services.portfolio_items set title = 'Edited' where id = $1", [
      svcArchivedPortfolioId,
    ])
  } catch (error) {
    archivedPortfolioMutationRejected = error?.code === "23514"
    await testClient.query("rollback to savepoint portfolio_archived_guard")
  }
  assert(archivedPortfolioMutationRejected, "an archived portfolio item is terminal and immutable")

  await testClient.query("select platform.set_identity_context($1, $2)", [
    svcOutsiderId,
    svcOutsiderUserId,
  ])
  const outsiderPublished = await testClient.query(
    "select count(*)::int as count from services.service_listings where id = $1",
    [svcListingId],
  )
  assert(outsiderPublished.rows[0].count === 1, "a published listing is publicly visible")
  const outsiderDraft = await testClient.query(
    "select count(*)::int as count from services.service_listings where id = $1",
    [draftListingId],
  )
  assert(outsiderDraft.rows[0].count === 0, "rls hides a professional's draft listing")
  const outsiderPortfolio = await testClient.query(
    "select count(*)::int as count from services.portfolio_items where id = $1",
    [svcPortfolio.rows[0].id],
  )
  assert(outsiderPortfolio.rows[0].count === 0, "rls hides a draft portfolio item")
  const outsiderPublishedPortfolio = await testClient.query(
    "select count(*)::int as count from services.portfolio_items where id = $1",
    [svcPublishedPortfolioId],
  )
  assert(
    outsiderPublishedPortfolio.rows[0].count === 1,
    "a published portfolio item is publicly visible",
  )
  const outsiderPortfolioUpdate = await testClient.query(
    "update services.portfolio_items set title = 'Forged' where id = $1 returning id",
    [svcPublishedPortfolioId],
  )
  assert(
    outsiderPortfolioUpdate.rowCount === 0,
    "rls refuses a portfolio update from another account",
  )
  const outsiderPortfolioUploads = await testClient.query(
    "select count(*)::int as count from services.portfolio_media_uploads",
  )
  assert(
    outsiderPortfolioUploads.rows[0].count === 0,
    "rls hides public-media upload records from another account",
  )
  let crossPortfolioInsertRejected = false
  await testClient.query("savepoint services_portfolio_insert_guard")
  try {
    await testClient.query(
      `insert into services.portfolio_items (professional_account_id, title)
       values ($1, 'Forged portfolio')`,
      [svcProfessionalId],
    )
  } catch (error) {
    crossPortfolioInsertRejected = error?.code === "42501"
    await testClient.query("rollback to savepoint services_portfolio_insert_guard")
  }
  assert(crossPortfolioInsertRejected, "rls refuses a portfolio item written for another account")
  let crossPortfolioUploadRejected = false
  await testClient.query("savepoint services_portfolio_upload_guard")
  try {
    await testClient.query(
      `insert into services.portfolio_media_uploads
         (owner_account_id, media_key, content_type, size_bytes)
       values ($1, 'public-media/portfolio/01900000-0000-7000-8000-00000000b002.jpg', 'image/jpeg', 1024)`,
      [svcProfessionalId],
    )
  } catch (error) {
    crossPortfolioUploadRejected = error?.code === "42501"
    await testClient.query("rollback to savepoint services_portfolio_upload_guard")
  }
  assert(
    crossPortfolioUploadRejected,
    "rls refuses a portfolio media upload registered for another account",
  )
  let crossListingInsertRejected = false
  await testClient.query("savepoint services_listing_insert_guard")
  try {
    await testClient.query(
      `insert into services.service_listings
         (professional_account_id, title, description, rate_amount, currency)
       values ($1, 'Forged listing', 'Written for another account', 1000.0000, 'NGN')`,
      [svcProfessionalId],
    )
  } catch (error) {
    crossListingInsertRejected = error?.code === "42501"
    await testClient.query("rollback to savepoint services_listing_insert_guard")
  }
  assert(crossListingInsertRejected, "rls refuses a listing written for another professional")

  const outsiderJob = await testClient.query(
    "select count(*)::int as count from services.jobs where id = $1",
    [svcJobId],
  )
  assert(outsiderJob.rows[0].count === 1, "an open job is visible to an authenticated account")
  const outsiderJobUpdate = await testClient.query(
    "update services.jobs set title = 'Forged job title' where id = $1 returning id",
    [svcJobId],
  )
  assert(outsiderJobUpdate.rowCount === 0, "rls refuses a job update from another account")
  const outsiderApplication = await testClient.query(
    "select count(*)::int as count from services.applications where id = $1",
    [svcApplicationId],
  )
  assert(
    outsiderApplication.rows[0].count === 0,
    "rls hides a job application from another professional",
  )
  const outsiderDeliverable = await testClient.query(
    "select count(*)::int as count from services.deliverables where id = $1",
    [svcDeliverableId],
  )
  assert(outsiderDeliverable.rows[0].count === 0, "rls hides a deliverable from a non-participant")
  const outsiderAppointment = await testClient.query(
    "select count(*)::int as count from services.appointments where id = $1",
    [svcAppointmentId],
  )
  assert(outsiderAppointment.rows[0].count === 0, "rls hides an appointment from a non-participant")
  const outsiderAppointmentUpdate = await testClient.query(
    "update services.appointments set note = 'tampered' where id = $1 returning id",
    [svcAppointmentId],
  )
  assert(
    outsiderAppointmentUpdate.rowCount === 0,
    "rls refuses an appointment update from a non-participant",
  )
  const outsiderAvailability = await testClient.query(
    "select count(*)::int as count from services.availability_windows where id = $1",
    [svcAvailabilityId],
  )
  assert(
    outsiderAvailability.rows[0].count === 0,
    "rls hides an availability window from another account",
  )
  let crossAvailabilityInsertRejected = false
  await testClient.query("savepoint services_availability_insert_guard")
  try {
    await testClient.query(
      `insert into services.availability_windows
         (professional_account_id, day_of_week, local_start_time, local_end_time, timezone)
       values ($1, 2, '09:00', '17:00', 'Africa/Lagos')`,
      [svcProfessionalId],
    )
  } catch (error) {
    crossAvailabilityInsertRejected = error?.code === "42501"
    await testClient.query("rollback to savepoint services_availability_insert_guard")
  }
  assert(
    crossAvailabilityInsertRejected,
    "rls refuses an availability window written for another account",
  )
  const outsiderAvailabilityUpdate = await testClient.query(
    "update services.availability_windows set active = false where id = $1 returning id",
    [svcAvailabilityId],
  )
  assert(
    outsiderAvailabilityUpdate.rowCount === 0,
    "rls refuses an availability update from another account",
  )
  const outsiderEvidence = await testClient.query(
    "select count(*)::int as count from services.evidence_references where id = $1",
    [svcEvidenceId],
  )
  assert(
    outsiderEvidence.rows[0].count === 0,
    "rls hides private delivery evidence metadata from a non-owner",
  )
  const outsiderDeliverableMetadata = await testClient.query(
    "select count(*)::int as count from services.deliverable_evidence_metadata($1)",
    [svcDeliverableId],
  )
  assert(
    outsiderDeliverableMetadata.rows[0].count === 0,
    "deliverable evidence metadata is participant-only",
  )
  const outsiderEvidenceRead = await testClient.query(
    "select count(*)::int as count from services.evidence_read_for_participant($1, $2)",
    [svcEngagementId2, svcEvidenceId],
  )
  assert(
    outsiderEvidenceRead.rows[0].count === 0,
    "private evidence read lookup is participant-only",
  )
  const outsiderEngagement = await testClient.query(
    "select count(*)::int as count from services.engagements where id = $1",
    [svcEngagementId2],
  )
  assert(outsiderEngagement.rows[0].count === 0, "rls hides an engagement from a non-party")
  const outsiderEngagementUpdate = await testClient.query(
    "update services.engagements set status = 'ACTIVE' where id = $1 returning id",
    [svcEngagementId2],
  )
  assert(
    outsiderEngagementUpdate.rowCount === 0,
    "rls refuses an engagement update from a non-party",
  )
  const outsiderCompletedCount = await testClient.query(
    "select services.public_completed_engagement_count($1::uuid) as count",
    [svcProfessionalId],
  )
  assert(
    outsiderCompletedCount.rows[0].count === 1,
    "public discovery helper returns only the completed-engagement count",
  )
  const outsiderActiveAccounts = await testClient.query(
    "select count(*)::int as count from identity.public_active_account_ids(array[$1::uuid, $2::uuid])",
    [svcProfessionalId, svcClientId],
  )
  assert(
    outsiderActiveAccounts.rows[0].count === 2,
    "public active-account lookup returns active accounts",
  )
  const outsiderEligibility = await testClient.query(
    "select offer_active, hire_active, identity_approved, trade_approved from profile.public_account_service_eligibility(array[$1::uuid])",
    [svcProfessionalId],
  )
  assert(
    outsiderEligibility.rows[0]?.offer_active === true &&
      outsiderEligibility.rows[0]?.hire_active === false &&
      outsiderEligibility.rows[0]?.identity_approved === true &&
      outsiderEligibility.rows[0]?.trade_approved === true,
    "public profile eligibility returns boolean flags for the candidate account",
  )
  const outsiderClientEligibility = await testClient.query(
    "select offer_active, hire_active from profile.public_account_service_eligibility(array[$1::uuid])",
    [svcClientId],
  )
  assert(
    outsiderClientEligibility.rows[0]?.offer_active === false &&
      outsiderClientEligibility.rows[0]?.hire_active === true,
    "public profile eligibility reports the client Hire activation",
  )
  const outsiderClientCompletedCount = await testClient.query(
    "select services.public_completed_client_engagement_count($1::uuid) as count",
    [svcClientId],
  )
  assert(
    outsiderClientCompletedCount.rows[0].count === 1,
    "public client-engagement count helper returns the completed count",
  )
  const outsiderReview = await testClient.query(
    "select count(*)::int as count from services.reviews where id = $1",
    [svcReviewId],
  )
  assert(outsiderReview.rows[0].count === 1, "a revealed review is publicly visible")
  const outsiderModeratedReview = await testClient.query(
    "select count(*)::int as count from services.reviews where id = $1",
    [svcReview2Id],
  )
  assert(
    outsiderModeratedReview.rows[0].count === 0,
    "rls hides a moderated review from the public",
  )
  const professionalRating = await testClient.query(
    "select review_count, rating_average::text as average from services.public_rating_summary(array[$1::uuid])",
    [svcProfessionalId],
  )
  assert(
    professionalRating.rowCount === 1 &&
      professionalRating.rows[0].review_count === 1 &&
      professionalRating.rows[0].average === "4.00",
    "public rating summary aggregates revealed reviews only",
  )
  const professionalRatingView = await testClient.query(
    "select review_count, rating_average::text as average from services.rating_summary where reviewee_account_id = $1",
    [svcProfessionalId],
  )
  assert(
    professionalRatingView.rowCount === 1 &&
      professionalRatingView.rows[0].review_count === 1 &&
      professionalRatingView.rows[0].average === "4.00",
    "rating_summary view exposes the revealed aggregate under owner RLS",
  )
  const clientRating = await testClient.query(
    "select count(*)::int as count from services.public_rating_summary(array[$1::uuid])",
    [svcClientId],
  )
  assert(clientRating.rows[0].count === 0, "moderated reviews are excluded from aggregate ratings")
  const outsiderEarnings = await testClient.query(
    "select count(*)::int as count from services.earnings_entries",
  )
  assert(outsiderEarnings.rows[0].count === 0, "rls hides earnings from another account")

  await testClient.query("select platform.set_identity_context($1, $2)", [
    svcProfessionalId,
    svcProfessionalUserId,
  ])
  const ownDraft = await testClient.query(
    "select count(*)::int as count from services.service_listings where id = $1",
    [draftListingId],
  )
  assert(ownDraft.rows[0].count === 1, "the owner reads their own draft listing")
  const ownEngagement = await testClient.query(
    "select count(*)::int as count from services.engagements where id = $1",
    [svcEngagementId2],
  )
  assert(ownEngagement.rows[0].count === 1, "a party reads their own engagement")
  const ownApplication = await testClient.query(
    "select count(*)::int as count from services.applications where id = $1",
    [svcApplicationId],
  )
  assert(ownApplication.rows[0].count === 1, "the applicant reads their own application")
  const ownMilestone = await testClient.query(
    "select count(*)::int as count from services.milestones where id = $1",
    [svcMilestoneId],
  )
  assert(ownMilestone.rows[0].count === 1, "a party reads the engagement milestones")
  const ownDeliverable = await testClient.query(
    "select count(*)::int as count from services.deliverables where id = $1",
    [svcDeliverableId],
  )
  assert(ownDeliverable.rows[0].count === 1, "a party reads the engagement deliverables")
  const ownAppointment = await testClient.query(
    "select count(*)::int as count from services.appointments where id = $1",
    [svcAppointmentId],
  )
  assert(ownAppointment.rows[0].count === 1, "a party reads their engagement appointment")
  const ownAvailability = await testClient.query(
    "select count(*)::int as count from services.availability_windows where id = $1",
    [svcAvailabilityId],
  )
  assert(ownAvailability.rows[0].count === 1, "an owner reads their own availability window")
  const ownPortfolio = await testClient.query(
    "select count(*)::int as count from services.portfolio_items where id = $1",
    [svcPortfolio.rows[0].id],
  )
  assert(ownPortfolio.rows[0].count === 1, "an owner reads their own portfolio item")
  const ownAvailabilityUpdate = await testClient.query(
    "update services.availability_windows set active = false where id = $1 returning active",
    [svcAvailabilityId],
  )
  assert(
    ownAvailabilityUpdate.rowCount === 1 && ownAvailabilityUpdate.rows[0].active === false,
    "an owner deactivates their own availability window",
  )
  const ownDeliverableMetadata = await testClient.query(
    "select count(*)::int as count from services.deliverable_evidence_metadata($1)",
    [svcDeliverableId],
  )
  assert(
    ownDeliverableMetadata.rows[0].count === 1,
    "a party reads deliverable evidence metadata without object keys",
  )
  const ownEvidenceRead = await testClient.query(
    "select count(*)::int as count from services.evidence_read_for_participant($1, $2)",
    [svcEngagementId2, svcEvidenceId],
  )
  assert(
    ownEvidenceRead.rows[0].count === 1,
    "a party resolves the private evidence read reference",
  )
  const ownEarnings = await testClient.query(
    "select count(*)::int as count from services.earnings_entries where id = $1",
    [svcEarnings.rows[0].id],
  )
  assert(ownEarnings.rows[0].count === 1, "the professional reads their own earnings")
  const earningsSummary = await testClient.query(
    "select gross_amount::text from services.earnings_summary where milestone_id = $1",
    [svcMilestoneId],
  )
  assert(
    earningsSummary.rowCount === 1 && earningsSummary.rows[0].gross_amount === "5000.0000",
    "earnings_summary is owner-scoped and derives the total",
  )
  let earningsInsertDenied = false
  await testClient.query("savepoint services_earnings_insert_guard")
  try {
    await testClient.query(
      `insert into services.earnings_entries
         (engagement_id, milestone_id, professional_account_id, ledger_entry_id,
          currency, gross_amount, fee_amount, net_amount)
       values ($1, $2, $3, $4, 'NGN', 1.0000, 0.0000, 1.0000)`,
      [svcEngagementId2, svcMilestoneId, svcProfessionalId, earningsLedgerEntryId],
    )
  } catch (error) {
    earningsInsertDenied = error?.code === "42501"
    await testClient.query("rollback to savepoint services_earnings_insert_guard")
  }
  assert(earningsInsertDenied, "the api role cannot insert an earnings projection directly")
  const feeRead = await testClient.query(
    "select count(*)::int as count from services.fee_configurations",
  )
  assert(feeRead.rowCount === 1, "an authenticated account may read fee configuration rows")

  await testClient.query("select platform.set_identity_context($1, $2)", [
    svcClientId,
    svcClientUserId,
  ])
  const clientModeratedReview = await testClient.query(
    "select count(*)::int as count from services.reviews where id = $1",
    [svcReview2Id],
  )
  assert(
    clientModeratedReview.rows[0].count === 0,
    "rls hides a moderated review from the reviewed party",
  )
  const clientOwnReview = await testClient.query(
    "select count(*)::int as count from services.reviews where id = $1",
    [svcReviewId],
  )
  assert(clientOwnReview.rows[0].count === 1, "a reviewer reads their own review")
  const clientApplication = await testClient.query(
    "select count(*)::int as count from services.applications where id = $1",
    [svcApplicationId],
  )
  assert(clientApplication.rows[0].count === 1, "the job owner reads applications to the job")
  const clientEngagement = await testClient.query(
    "select count(*)::int as count from services.engagements where id = $1",
    [svcEngagementId2],
  )
  assert(clientEngagement.rows[0].count === 1, "the client reads their engagement")
  const clientDeliverable = await testClient.query(
    "select count(*)::int as count from services.deliverables where id = $1",
    [svcDeliverableId],
  )
  assert(clientDeliverable.rows[0].count === 1, "the client reads the engagement deliverable")
  const clientDeliverableMetadata = await testClient.query(
    "select count(*)::int as count from services.deliverable_evidence_metadata($1)",
    [svcDeliverableId],
  )
  assert(
    clientDeliverableMetadata.rows[0].count === 1,
    "the client reads linked deliverable evidence metadata",
  )
  const clientEvidenceRead = await testClient.query(
    "select count(*)::int as count from services.evidence_read_for_participant($1, $2)",
    [svcEngagementId2, svcEvidenceId],
  )
  assert(
    clientEvidenceRead.rows[0].count === 1,
    "the client resolves linked clean evidence for signed read",
  )
  let crossJobInsertRejected = false
  await testClient.query("savepoint services_job_insert_guard")
  try {
    await testClient.query(
      `insert into services.jobs
         (client_account_id, title, description, budget_amount, currency)
       values ($1, 'Forged job', 'Written for another account', 100.0000, 'NGN')`,
      [svcProfessionalId],
    )
  } catch (error) {
    crossJobInsertRejected = error?.code === "42501"
    await testClient.query("rollback to savepoint services_job_insert_guard")
  }
  assert(crossJobInsertRejected, "rls refuses a job written for another client")
  let deleteListingDenied = false
  await testClient.query("savepoint services_delete_guard")
  try {
    await testClient.query("delete from services.service_listings where id = $1", [svcListingId])
  } catch (error) {
    deleteListingDenied = error?.code === "42501"
    await testClient.query("rollback to savepoint services_delete_guard")
  }
  assert(deleteListingDenied, "the api role cannot delete a service listing")
  await testClient.query("reset role")
  await testClient.query("rollback")

  // ---- Messaging schema, RLS, constraints and attachment scanning (EP-03-040) ----
  const messagingTables = await testClient.query(
    "select tablename from pg_tables where schemaname = 'messaging' order by tablename",
  )
  const messagingTableNames = new Set(messagingTables.rows.map((row) => row.tablename))
  for (const table of [
    "message_attachments",
    "messages",
    "notification_delivery_attempts",
    "notification_templates",
    "notifications",
    "thread_participants",
    "thread_read_states",
    "threads",
  ]) {
    assert(messagingTableNames.has(table), `messaging.${table} exists`)
  }
  const messagingRls = await testClient.query(
    `select c.relname, c.relrowsecurity as enabled, c.relforcerowsecurity as forced
       from pg_class c
      where c.relnamespace = 'messaging'::regnamespace and c.relkind = 'r'`,
  )
  const messagingRlsByTable = new Map(messagingRls.rows.map((row) => [row.relname, row]))
  for (const table of messagingTableNames) {
    const row = messagingRlsByTable.get(table)
    assert(row?.enabled === true, `messaging.${table} enables row level security`)
    assert(row?.forced === true, `messaging.${table} forces row level security`)
  }
  const messagingComments = await testClient.query(
    `select c.relname, obj_description(c.oid, 'pg_class') as comment
       from pg_class c
      where c.relnamespace = 'messaging'::regnamespace and c.relkind = 'r'`,
  )
  assert(
    messagingComments.rows.every((row) => Boolean(row.comment)),
    "every messaging table has a comment",
  )
  const expectedMessagingPolicies = {
    threads: ["SELECT", "INSERT", "UPDATE"],
    thread_participants: ["SELECT", "INSERT"],
    messages: ["SELECT", "INSERT"],
    thread_read_states: ["SELECT", "INSERT", "UPDATE"],
    message_attachments: ["SELECT", "INSERT", "UPDATE"],
    notification_templates: ["SELECT"],
    notifications: ["SELECT", "INSERT", "UPDATE"],
    notification_delivery_attempts: ["SELECT", "INSERT", "UPDATE"],
  }
  const messagingPolicyRows = await testClient.query(
    "select tablename, cmd from pg_policies where schemaname = 'messaging'",
  )
  const messagingPoliciesByTable = new Map()
  for (const row of messagingPolicyRows.rows) {
    const operations = messagingPoliciesByTable.get(row.tablename) ?? new Set()
    operations.add(row.cmd)
    messagingPoliciesByTable.set(row.tablename, operations)
  }
  for (const [table, operations] of Object.entries(expectedMessagingPolicies)) {
    assert(
      messagingPoliciesByTable.get(table) instanceof Set &&
        [...messagingPoliciesByTable.get(table)].sort().join(",") ===
          [...operations].sort().join(","),
      `messaging.${table} has one policy per intended operation`,
    )
  }
  for (const table of messagingTableNames) {
    const deletion = await testClient.query(
      `select has_table_privilege('hivorr_api', 'messaging.${table}', 'delete') as allowed`,
    )
    assert(deletion.rows[0].allowed === false, `api role cannot delete messaging.${table}`)
    const readonlySelect = await testClient.query(
      `select has_table_privilege('hivorr_readonly', 'messaging.${table}', 'select') as allowed`,
    )
    const readonlyAllowed =
      table !== "notification_templates" && table !== "notification_delivery_attempts"
    assert(
      readonlySelect.rows[0].allowed === readonlyAllowed,
      `readonly select grant on messaging.${table} is ${readonlyAllowed}`,
    )
    const apiSelect = await testClient.query(
      `select has_table_privilege('hivorr_api', 'messaging.${table}', 'select') as allowed`,
    )
    const apiSelectAllowed =
      table === "notifications" ||
      table === "threads" ||
      table === "thread_participants" ||
      table === "messages" ||
      table === "thread_read_states" ||
      table === "message_attachments"
    assert(
      apiSelect.rows[0].allowed === apiSelectAllowed,
      `api select grant on messaging.${table} is ${apiSelectAllowed}`,
    )
    const workerSelect = await testClient.query(
      `select has_table_privilege('hivorr_worker', 'messaging.${table}', 'select') as allowed`,
    )
    assert(
      workerSelect.rows[0].allowed === false,
      `worker has no direct select on messaging.${table}`,
    )
  }
  for (const [table, column, allowed] of [
    ["threads", "updated_at", true],
    ["threads", "created_by_account_id", false],
    ["thread_participants", "account_id", false],
    ["messages", "body", false],
    ["thread_read_states", "last_read_message_id", true],
    ["thread_read_states", "account_id", false],
    ["message_attachments", "scan_state", false],
    ["message_attachments", "object_key", false],
    ["notifications", "read_at", true],
    ["notifications", "title", false],
    ["notifications", "body", false],
    ["notifications", "recipient_account_id", false],
    ["notifications", "event_id", false],
  ]) {
    const result = await testClient.query(
      `select has_column_privilege('hivorr_api', 'messaging.${table}', '${column}', 'update') as allowed`,
    )
    assert(
      result.rows[0].allowed === allowed,
      `api role update grant on messaging.${table}.${column} is ${allowed}`,
    )
  }
  for (const fn of [
    "messaging.claim_attachments_for_scan(text, integer, bigint)",
    "messaging.record_attachment_scan(uuid, text, text, text)",
    "messaging.release_attachment_scan(uuid, text, text)",
  ]) {
    for (const role of ["hivorr_api", "hivorr_worker"]) {
      const grant = await testClient.query(
        "select has_function_privilege($1, $2, 'execute') as allowed",
        [role, fn],
      )
      assert(grant.rows[0].allowed === true, `${role} may execute ${fn}`)
    }
    const publicGrant = await testClient.query(
      "select has_function_privilege('public', $1, 'execute') as allowed",
      [fn],
    )
    assert(publicGrant.rows[0].allowed === false, `public cannot execute ${fn}`)
  }
  for (const fn of [
    "private.messaging_thread_participant(uuid)",
    "private.messaging_message_participant(uuid)",
    "private.messaging_thread_created_by_current(uuid)",
  ]) {
    const grant = await testClient.query(
      "select has_function_privilege('hivorr_api', $1, 'execute') as allowed",
      [fn],
    )
    assert(grant.rows[0].allowed === true, `api may execute ${fn}`)
  }
  for (const fn of [
    "identity.notification_contact(uuid)",
    "messaging.notification_template(text, text)",
    "messaging.ingest_notification(uuid, text, uuid, text, integer, text, text)",
    "messaging.list_notification_attempts(uuid)",
    "messaging.record_notification_attempt(uuid, text, integer, text, text, text)",
  ]) {
    const workerGrant = await testClient.query(
      "select has_function_privilege('hivorr_worker', $1, 'execute') as allowed",
      [fn],
    )
    assert(workerGrant.rows[0].allowed === true, `worker may execute ${fn}`)
    for (const role of ["hivorr_api", "public"]) {
      const denied = await testClient.query(
        "select has_function_privilege($1, $2, 'execute') as allowed",
        [role, fn],
      )
      assert(denied.rows[0].allowed === false, `${role} cannot execute ${fn}`)
    }
  }

  await testClient.query("begin")
  await testClient.query("set role hivorr_api")
  await testClient.query("select platform.set_identity_context($1, $2)", [
    svcClientId,
    svcClientUserId,
  ])
  const msgThread = await testClient.query(
    `insert into messaging.threads (context_type, context_id, created_by_account_id)
     values ('engagement', $1, $2)
     returning id`,
    [svcEngagementId2, svcClientId],
  )
  const msgThreadId = msgThread.rows[0].id
  await testClient.query(
    `insert into messaging.thread_participants (thread_id, account_id)
     values ($1, $2), ($1, $3)`,
    [msgThreadId, svcClientId, svcProfessionalId],
  )
  await testClient.query("set constraints all immediate")
  const msgMessage = await testClient.query(
    `insert into messaging.messages (thread_id, sender_account_id, body)
     values ($1, $2, 'Hello from the client')
     returning id`,
    [msgThreadId, svcClientId],
  )
  const msgMessageId = msgMessage.rows[0].id
  const msgRead = await testClient.query(
    `insert into messaging.thread_read_states (thread_id, account_id, last_read_message_id, last_read_at)
     values ($1, $2, $3, now())
     returning last_read_message_id`,
    [msgThreadId, svcClientId, msgMessageId],
  )
  assert(
    msgRead.rows[0]?.last_read_message_id === msgMessageId,
    "a participant may mark a thread read",
  )
  const msgUploadId = "01900000-0000-7000-8000-0000000000c1"
  const msgAttachment = await testClient.query(
    `insert into messaging.message_attachments
       (message_id, owner_account_id, bucket, object_key, file_name,
        content_type, size_bytes, sha256)
     values ($1, $2, 'private-documents', $3, 'plans.pdf',
             'application/pdf', 2048, $4)
     returning id, scan_state`,
    [
      msgMessageId,
      svcClientId,
      `messaging/${msgThreadId}/${msgMessageId}/${msgUploadId}`,
      "a".repeat(64),
    ],
  )
  const msgAttachmentId = msgAttachment.rows[0].id
  assert(
    msgAttachment.rows[0]?.scan_state === "PENDING",
    "a message attachment starts pending scan",
  )

  let thirdParticipantRejected = false
  await testClient.query("savepoint messaging_participant_guard")
  try {
    await testClient.query(
      "insert into messaging.thread_participants (thread_id, account_id) values ($1, $2)",
      [msgThreadId, svcOutsiderId],
    )
  } catch (error) {
    thirdParticipantRejected = error?.code === "23514" || error?.code === "42501"
    await testClient.query("rollback to savepoint messaging_participant_guard")
  }
  assert(thirdParticipantRejected, "a context thread cannot take a third participant")

  let duplicateThreadRejected = false
  await testClient.query("savepoint messaging_thread_guard")
  try {
    await testClient.query(
      `insert into messaging.threads (context_type, context_id, created_by_account_id)
       values ('engagement', $1, $2)`,
      [svcEngagementId2, svcClientId],
    )
  } catch (error) {
    duplicateThreadRejected = error?.code === "23505"
    await testClient.query("rollback to savepoint messaging_thread_guard")
  }
  assert(duplicateThreadRejected, "one thread per context is enforced")

  let messageUpdateRejected = false
  await testClient.query("savepoint messaging_message_guard")
  try {
    await testClient.query("update messaging.messages set body = 'Edited' where id = $1", [
      msgMessageId,
    ])
  } catch (error) {
    messageUpdateRejected = error?.code === "42501"
    await testClient.query("rollback to savepoint messaging_message_guard")
  }
  assert(messageUpdateRejected, "messages are append-only for the api role")

  await testClient.query("select platform.set_identity_context($1, $2)", [
    svcProfessionalId,
    svcProfessionalUserId,
  ])
  const proReadsThread = await testClient.query(
    "select count(*)::int as count from messaging.threads where id = $1",
    [msgThreadId],
  )
  assert(proReadsThread.rows[0].count === 1, "the other participant reads the thread")
  const proReadsMessage = await testClient.query(
    "select count(*)::int as count from messaging.messages where id = $1",
    [msgMessageId],
  )
  assert(proReadsMessage.rows[0].count === 1, "the other participant reads messages")
  const proReadsAttachment = await testClient.query(
    "select count(*)::int as count from messaging.message_attachments where id = $1",
    [msgAttachmentId],
  )
  assert(proReadsAttachment.rows[0].count === 1, "the other participant reads attachment metadata")
  const proReply = await testClient.query(
    `insert into messaging.messages (thread_id, sender_account_id, body)
     values ($1, $2, 'Reply from the professional')
     returning id`,
    [msgThreadId, svcProfessionalId],
  )
  assert(proReply.rowCount === 1, "the other participant may send a message")

  let nonSenderAttachmentRejected = false
  await testClient.query("savepoint messaging_attachment_owner_guard")
  try {
    await testClient.query(
      `insert into messaging.message_attachments
         (message_id, owner_account_id, bucket, object_key, file_name,
          content_type, size_bytes, sha256)
       values ($1, $2, 'private-documents', $3, 'other.pdf',
               'application/pdf', 1024, $4)`,
      [
        msgMessageId,
        svcProfessionalId,
        `messaging/${msgThreadId}/${msgMessageId}/01900000-0000-7000-8000-0000000000c2`,
        "b".repeat(64),
      ],
    )
  } catch (error) {
    nonSenderAttachmentRejected = error?.code === "23514"
    await testClient.query("rollback to savepoint messaging_attachment_owner_guard")
  }
  assert(nonSenderAttachmentRejected, "only the message sender can attach files")

  const claimedAttachments = await testClient.query(
    "select id from messaging.claim_attachments_for_scan($1, 10, 60000)",
    ["db-probe"],
  )
  assert(
    claimedAttachments.rows.some((row) => row.id === msgAttachmentId),
    "messaging attachments can be claimed for scanning",
  )
  const recordedAttachment = await testClient.query(
    "select messaging.record_attachment_scan($1, $2, 'CLEAN', 'probe') as state",
    [msgAttachmentId, "db-probe"],
  )
  assert(
    recordedAttachment.rows[0]?.state === "CLEAN",
    "messaging attachment scan records a verdict",
  )

  await testClient.query("select platform.set_identity_context($1, $2)", [
    svcOutsiderId,
    svcOutsiderUserId,
  ])
  const outsiderThread = await testClient.query(
    "select count(*)::int as count from messaging.threads where id = $1",
    [msgThreadId],
  )
  assert(outsiderThread.rows[0].count === 0, "rls hides a thread from a non-participant")
  const outsiderMessages = await testClient.query(
    "select count(*)::int as count from messaging.messages where thread_id = $1",
    [msgThreadId],
  )
  assert(outsiderMessages.rows[0].count === 0, "rls hides messages from a non-participant")
  const outsiderAttachments = await testClient.query(
    "select count(*)::int as count from messaging.message_attachments where message_id = $1",
    [msgMessageId],
  )
  assert(outsiderAttachments.rows[0].count === 0, "rls hides attachments from a non-participant")
  let outsiderSendRejected = false
  await testClient.query("savepoint messaging_outsider_send_guard")
  try {
    await testClient.query(
      `insert into messaging.messages (thread_id, sender_account_id, body)
       values ($1, $2, 'Forged message')`,
      [msgThreadId, svcOutsiderId],
    )
  } catch (error) {
    outsiderSendRejected = error?.code === "42501" || error?.code === "23514"
    await testClient.query("rollback to savepoint messaging_outsider_send_guard")
  }
  assert(outsiderSendRejected, "rls and triggers refuse a message from a non-participant")
  await testClient.query("reset role")
  await testClient.query("rollback")

  // ---- Notification templates, delivery attempts and owner-only RLS (EP-03-041) ----
  const notificationTemplateCount = await testClient.query(
    "select count(*)::int as count, count(distinct key)::int as keys from messaging.notification_templates where version = 1",
  )
  assert(
    notificationTemplateCount.rows[0].count === 48,
    "v1 notification templates are seeded for 16 event types and 3 channels",
  )
  assert(
    notificationTemplateCount.rows[0].keys === 16,
    "every notification event type has a template",
  )

  await testClient.query("begin")
  const notificationEventId = "01900000-0000-7000-8000-0000000000d1"
  await testClient.query("set role hivorr_worker")
  const notificationContact = await testClient.query(
    "select email, phone from identity.notification_contact($1)",
    [svcClientId],
  )
  assert(
    notificationContact.rows[0]?.email === "svc-client@example.test",
    "worker contact lookup returns the active account email",
  )
  const ingestedNotification = await testClient.query(
    `select id, template_key, template_version, title, body, created
       from messaging.ingest_notification($1, $2, $3, $4, 1, $5, $6)`,
    [
      notificationEventId,
      "milestone.submitted",
      svcClientId,
      "milestone.submitted",
      "Deliverable submitted",
      "A deliverable has been submitted for your review.",
    ],
  )
  const notificationId = ingestedNotification.rows[0].id
  assert(ingestedNotification.rows[0].created === true, "worker ingestion creates one notification")
  const replayedNotification = await testClient.query(
    `select id, template_version, title, created
       from messaging.ingest_notification($1, $2, $3, $4, 1, $5, $6)`,
    [
      notificationEventId,
      "milestone.submitted",
      svcClientId,
      "milestone.submitted",
      "Replayed title",
      "Replayed body",
    ],
  )
  assert(
    replayedNotification.rows[0]?.id === notificationId &&
      replayedNotification.rows[0]?.created === false &&
      replayedNotification.rows[0]?.title === "Deliverable submitted",
    "replaying ingestion returns the original notification without a duplicate",
  )
  const inAppAttempts = await testClient.query(
    `select channel, status, attempt_number
       from messaging.list_notification_attempts($1)`,
    [notificationId],
  )
  assert(
    inAppAttempts.rows.length === 1 &&
      inAppAttempts.rows[0].channel === "in_app" &&
      inAppAttempts.rows[0].status === "SENT",
    "ingestion records one in-app SENT attempt",
  )
  const failedEmailAttempt = await testClient.query(
    `select id, status, failure_code
       from messaging.record_notification_attempt($1, 'email', 1, 'FAILED', null, 'PROVIDER_ERROR')`,
    [notificationId],
  )
  assert(
    failedEmailAttempt.rows[0]?.status === "FAILED",
    "worker records a failed delivery attempt",
  )
  const sentEmailAttempt = await testClient.query(
    `select id, status, failure_code
       from messaging.record_notification_attempt($1, 'email', 1, 'SENT', null, null)`,
    [notificationId],
  )
  assert(
    sentEmailAttempt.rows[0]?.id === failedEmailAttempt.rows[0]?.id &&
      sentEmailAttempt.rows[0]?.status === "SENT" &&
      sentEmailAttempt.rows[0]?.failure_code === null,
    "same-attempt replay updates the attempt without a duplicate row",
  )
  const keptSentAttempt = await testClient.query(
    `select status
       from messaging.record_notification_attempt($1, 'email', 1, 'FAILED', null, 'PROVIDER_ERROR')`,
    [notificationId],
  )
  assert(keptSentAttempt.rows[0]?.status === "SENT", "a SENT attempt is never downgraded")
  const secondAttempt = await testClient.query(
    `select attempt_number
       from messaging.record_notification_attempt($1, 'email', 2, 'SENT', null, null)`,
    [notificationId],
  )
  assert(
    secondAttempt.rows[0]?.attempt_number === 2,
    "a later outbox attempt records attempt number two",
  )
  await testClient.query("reset role")

  await testClient.query(
    `insert into messaging.notification_templates (key, version, channel, subject, body_template)
     values ('milestone.submitted', 2, 'in_app', 'Deliverable submitted v2',
             'Version two body for {{status}}.')`,
  )
  const latestTemplate = await testClient.query(
    "select version, body_template from messaging.notification_template('milestone.submitted', 'in_app')",
  )
  assert(latestTemplate.rows[0]?.version === 2, "notification_template returns the latest version")

  let notificationDeleteRejected = false
  await testClient.query("savepoint notification_retain_guard")
  try {
    await testClient.query("delete from messaging.notifications where id = $1", [notificationId])
  } catch (error) {
    notificationDeleteRejected = error?.code === "42501"
    await testClient.query("rollback to savepoint notification_retain_guard")
  }
  assert(notificationDeleteRejected, "notification rows are retained; no delete path exists")

  await testClient.query("set role hivorr_api")
  await testClient.query("select platform.set_identity_context($1, $2)", [
    svcClientId,
    svcClientUserId,
  ])
  const ownNotification = await testClient.query(
    "select count(*)::int as count from messaging.notifications where id = $1",
    [notificationId],
  )
  assert(ownNotification.rows[0].count === 1, "a recipient reads their own notification")
  const markedNotification = await testClient.query(
    "update messaging.notifications set read_at = now() where id = $1 returning read_at",
    [notificationId],
  )
  assert(
    markedNotification.rows[0]?.read_at !== null,
    "a recipient marks their own notification read",
  )
  let readAtRewriteRejected = false
  await testClient.query("savepoint notification_read_at_guard")
  try {
    await testClient.query(
      "update messaging.notifications set read_at = now() + interval '1 minute' where id = $1",
      [notificationId],
    )
  } catch (error) {
    readAtRewriteRejected = error?.code === "23514"
    await testClient.query("rollback to savepoint notification_read_at_guard")
  }
  assert(readAtRewriteRejected, "a notification read marker cannot be rewritten once set")
  let notificationInsertRejected = false
  await testClient.query("savepoint notification_insert_guard")
  try {
    await testClient.query(
      `insert into messaging.notifications
         (event_id, event_type, recipient_account_id, template_key, template_version, title, body)
       values ($1, 'milestone.submitted', $2, 'milestone.submitted', 1, 'Forged', 'Forged')`,
      ["01900000-0000-7000-8000-0000000000d2", svcClientId],
    )
  } catch (error) {
    notificationInsertRejected = error?.code === "42501"
    await testClient.query("rollback to savepoint notification_insert_guard")
  }
  assert(notificationInsertRejected, "the api role cannot insert notifications directly")
  let notificationTitleUpdateRejected = false
  await testClient.query("savepoint notification_title_guard")
  try {
    await testClient.query("update messaging.notifications set title = 'Changed' where id = $1", [
      notificationId,
    ])
  } catch (error) {
    notificationTitleUpdateRejected = error?.code === "42501"
    await testClient.query("rollback to savepoint notification_title_guard")
  }
  assert(notificationTitleUpdateRejected, "the api role cannot change notification content")
  await testClient.query("select platform.set_identity_context($1, $2)", [
    svcProfessionalId,
    svcProfessionalUserId,
  ])
  const otherNotification = await testClient.query(
    "select count(*)::int as count from messaging.notifications where id = $1",
    [notificationId],
  )
  assert(otherNotification.rows[0].count === 0, "rls hides a notification from another account")
  const otherMark = await testClient.query(
    "update messaging.notifications set read_at = now() where id = $1",
    [notificationId],
  )
  assert(otherMark.rowCount === 0, "another account cannot mark a notification read")
  await testClient.query("reset role")
  await testClient.query("rollback")

  console.log(
    "database: OK â€” schemas, platform tables, identity spine, roles, append-only audit, services and messaging schema verified",
  )
} finally {
  if (testClient) await testClient.end()
  if (admin) {
    await admin.query(`drop database if exists "${databaseName}" with (force)`)
    await admin.end()
  }
}
