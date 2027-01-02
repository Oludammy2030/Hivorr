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

async function expectDbSqlState(sql, params, expectedCode, label) {
  await testClient.query("savepoint probe_expected_error")
  let observed = null
  try {
    await testClient.query(sql, params)
  } catch (error) {
    observed = error?.code ?? "unknown"
  } finally {
    await testClient.query("rollback to savepoint probe_expected_error")
  }
  assert(
    observed === expectedCode,
    `${label} (expected SQLSTATE ${expectedCode}, observed ${observed})`,
  )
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
    "split_settlements",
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
    split_settlements: { insert: false, update: false, select: true },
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
  const outboxHealthDefiner = await testClient.query(
    `select p.prosecdef as definer,
            coalesce(array_to_string(p.proconfig, ','), '') as config
       from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'platform' and p.proname = 'outbox_health'`,
  )
  assert(
    outboxHealthDefiner.rows[0]?.definer === true &&
      String(outboxHealthDefiner.rows[0]?.config).includes('search_path=""'),
    "platform.outbox_health is security definer with empty search_path",
  )
  const unpinnedServicesDefiners = await testClient.query(
    `select count(*)::int as count
       from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
      where p.prosecdef
        and n.nspname = 'services'
        and not exists (
          select 1 from unnest(coalesce(p.proconfig, array[]::text[])) cfg
           where cfg like 'search_path=%'
        )`,
  )
  assert(
    unpinnedServicesDefiners.rows[0]?.count === 0,
    "every services security-definer function pins search_path",
  )
  const outboxHealthGrants = await testClient.query(
    `select has_function_privilege('public', 'platform.outbox_health()', 'execute') as public_allowed,
            has_function_privilege('hivorr_readonly', 'platform.outbox_health()', 'execute') as readonly_allowed`,
  )
  assert(
    outboxHealthGrants.rows[0]?.public_allowed === false &&
      outboxHealthGrants.rows[0]?.readonly_allowed === true,
    "outbox_health keeps PUBLIC execute revoked and readonly execute granted",
  )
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

  await testClient.query("begin")
  await testClient.query("select platform.set_identity_context($1, $2)", [
    snapshotAccount.rows[0].id,
    actorId,
  ])
  const matchedActorPermission = await testClient.query(
    "select admin.actor_holds_platform_permission($1, 'admin.user.manage') as allowed",
    [actorId],
  )
  await testClient.query("select platform.set_identity_context($1, $2)", [accountId, userId])
  const mismatchedActorPermission = await testClient.query(
    "select admin.actor_holds_platform_permission($1, 'admin.user.manage') as allowed",
    [actorId],
  )
  await testClient.query("rollback")
  assert(
    matchedActorPermission.rows[0]?.allowed === true,
    "actor-bound admin helpers allow the matching session actor with permission",
  )
  assert(
    mismatchedActorPermission.rows[0]?.allowed === false,
    "actor-bound admin helpers reject an actor parameter that differs from the session user",
  )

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
    "select rolname, rolcanlogin, rolsuper, rolbypassrls, rolcreatedb, rolcreaterole, rolinherit, rolreplication from pg_roles where rolname like 'hivorr_%' order by rolname",
  )
  assert(
    roleAttributes.rowCount === 7,
    "five application roles and two constrained login roles exist",
  )
  const loginRoles = new Set(["hivorr_api_login", "hivorr_worker_login"])
  const expectedLoginMembership = new Map([
    ["hivorr_api_login", "hivorr_api"],
    ["hivorr_worker_login", "hivorr_worker"],
  ])
  for (const role of roleAttributes.rows) {
    assert(
      role.rolcanlogin === loginRoles.has(role.rolname),
      `${role.rolname} login attribute matches the constrained login model`,
    )
    assert(role.rolsuper === false, `${role.rolname} is not superuser`)
    assert(role.rolbypassrls === false, `${role.rolname} cannot bypass RLS`)
    assert(role.rolcreatedb === false, `${role.rolname} cannot create databases`)
    assert(role.rolcreaterole === false, `${role.rolname} cannot create roles`)
    assert(role.rolreplication === false, `${role.rolname} cannot replicate`)
    if (loginRoles.has(role.rolname)) {
      assert(role.rolinherit === true, `${role.rolname} inherits its group role grants`)
    }
  }
  for (const loginRole of loginRoles) {
    const memberships = await testClient.query(
      `select r.rolname as role
         from pg_auth_members am
         join pg_roles r on r.oid = am.roleid
         join pg_roles m on m.oid = am.member
        where m.rolname = $1
        order by r.rolname`,
      [loginRole],
    )
    assert(
      memberships.rowCount === 1 &&
        memberships.rows[0].role === expectedLoginMembership.get(loginRole),
      `${loginRole} has only the expected single role membership (${expectedLoginMembership.get(loginRole)}) and no membership drift`,
    )
  }

  const roleMembershipEdges = await testClient.query(
    `select r.rolname as role, m.rolname as member
       from pg_auth_members am
       join pg_roles r on r.oid = am.roleid
       join pg_roles m on m.oid = am.member
      where r.rolname like 'hivorr_%' or m.rolname like 'hivorr_%'
      order by r.rolname, m.rolname`,
  )
  const edges = roleMembershipEdges.rows.map((row) => `${row.role}->${row.member}`)
  // This harness deliberately grants `hivorr_api` to `postgres` with SET so it
  // can impersonate the API group role for RLS checks; that temporary fixture
  // edge is expected. Every other edge touching a hivorr_% role must be one of
  // the two constrained login grants, and nothing may be a member of a login
  // role (no reverse membership).
  const expectedEdges = new Set([
    "hivorr_api->hivorr_api_login",
    "hivorr_worker->hivorr_worker_login",
  ])
  const unexpectedEdges = edges.filter(
    (edge) => edge !== "hivorr_api->postgres" && !expectedEdges.has(edge),
  )
  assert(
    unexpectedEdges.length === 0 &&
      edges.includes("hivorr_api->hivorr_api_login") &&
      edges.includes("hivorr_worker->hivorr_worker_login") &&
      roleMembershipEdges.rows.every(
        (row) => row.role !== "hivorr_api_login" && row.role !== "hivorr_worker_login",
      ),
    "the only hivorr_% role-membership edges are the two constrained login grants (plus the harness postgres SET fixture); no reverse or transitive membership drift exists",
  )

  const loginMemberships = await testClient.query(
    `select
       pg_has_role('hivorr_api_login', 'hivorr_api', 'USAGE') as api_inherits_api,
       pg_has_role('hivorr_api_login', 'hivorr_worker', 'USAGE') as api_inherits_worker,
       pg_has_role('hivorr_worker_login', 'hivorr_worker', 'USAGE') as worker_inherits_worker,
       pg_has_role('hivorr_worker_login', 'hivorr_api', 'USAGE') as worker_inherits_api`,
  )
  assert(loginMemberships.rows[0].api_inherits_api === true, "api login inherits the api role")
  assert(
    loginMemberships.rows[0].api_inherits_worker === false,
    "api login cannot use worker grants",
  )
  assert(
    loginMemberships.rows[0].worker_inherits_worker === true,
    "worker login inherits the worker role",
  )
  assert(
    loginMemberships.rows[0].worker_inherits_api === false,
    "worker login cannot use api grants",
  )
  assert(
    (
      await testClient.query(
        "select has_table_privilege('hivorr_api_login', 'platform.audit_log', 'insert') as allowed",
      )
    ).rows[0].allowed === true,
    "api login inherits the api audit append grant",
  )
  assert(
    (
      await testClient.query(
        "select has_table_privilege('hivorr_worker_login', 'identity.users', 'select') as allowed",
      )
    ).rows[0].allowed === false,
    "worker login cannot read identity users",
  )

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
      assert(
        held.rows[0].allowed === (role === "hivorr_worker"),
        `${role} ${role === "hivorr_worker" ? "may" : "cannot"} execute ${fn}`,
      )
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
  await expectDbSqlState(
    "select * from profile.claim_evidence_for_scan('worker-a', 10, 60000)",
    [],
    "42501",
    "the api role cannot claim profile evidence for scanning",
  )
  await testClient.query("rollback")
  await testClient.query("begin")
  await testClient.query("set local role hivorr_worker")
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
    assert(
      readonlySelect.rows[0].allowed === false,
      `readonly cannot select services.${table} directly`,
    )
  }
  for (const view of [
    "readonly_public_service_listings",
    "readonly_public_jobs",
    "readonly_public_fee_configurations",
  ]) {
    const viewSelect = await testClient.query(
      `select has_table_privilege('hivorr_readonly', 'services.${view}', 'select') as allowed`,
    )
    assert(viewSelect.rows[0].allowed === true, `readonly may select services.${view}`)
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
    "services.claim_evidence_for_scan(text, integer, bigint)",
    "services.record_evidence_scan(uuid, text, text, text)",
    "services.release_evidence_scan(uuid, text, text)",
    "services.record_milestone_auto_release_attempt(uuid, boolean, text, integer)",
  ]) {
    const apiGrant = await testClient.query(
      "select has_function_privilege('hivorr_api', $1, 'execute') as allowed",
      [fn],
    )
    const workerGrant = await testClient.query(
      "select has_function_privilege('hivorr_worker', $1, 'execute') as allowed",
      [fn],
    )
    assert(apiGrant.rows[0].allowed === false, `api cannot execute ${fn}`)
    assert(workerGrant.rows[0].allowed === true, `worker may execute ${fn}`)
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
  const seededFeeRows = await testClient.query(
    "select count(*)::int as count from services.fee_configurations",
  )
  assert(seededFeeRows.rows[0].count === 0, "no fee configuration row is seeded")
  const svcFeeConfig = await testClient.query(
    `insert into services.fee_configurations (rate_bps, currency, effective_from)
     values (500, 'NGN', now() - interval '1 day')
     returning id`,
  )
  const svcFeeConfigId = svcFeeConfig.rows[0].id
  const fundedMilestone = await testClient.query(
    `update services.milestones
        set status = 'FUNDED'
      where id = $1
      returning fee_configuration_id, fee_rate_bps, fee_pinned_at`,
    [svcMilestoneId],
  )
  assert(
    fundedMilestone.rows[0]?.fee_configuration_id === svcFeeConfigId &&
      fundedMilestone.rows[0]?.fee_rate_bps === 500 &&
      fundedMilestone.rows[0]?.fee_pinned_at !== null,
    "funding pins the single effective fee configuration and rate",
  )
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
  assert(feeRows.rows[0].count === 1, "only the explicit probe fee configuration exists")

  // Earnings projection write path and fee-revenue account provisioning (EP-03-031).
  let earningsWallet = await testClient.query(
    `select id from finance.ledger_accounts
      where kind = 'user_wallet' and owner_type = 'account'
        and owner_id = $1 and currency = 'NGN'
      limit 1`,
    [svcProfessionalId],
  )
  if (earningsWallet.rowCount === 0) {
    earningsWallet = await testClient.query(
      `insert into finance.ledger_accounts (kind, owner_type, owner_id, currency)
       values ('user_wallet', 'account', $1, 'NGN')
       returning id`,
      [svcProfessionalId],
    )
  }
  const earningsCounterAccount = await testClient.query(
    `select id from finance.ledger_accounts
      where currency = 'NGN' and is_active = true and id <> $1
      order by id limit 1`,
    [earningsWallet.rows[0].id],
  )
  assert(
    earningsCounterAccount.rowCount === 1,
    "a counter ledger account exists for the earnings probe",
  )
  await testClient.query("begin")
  const earningsProbeEntry = await testClient.query(
    `insert into finance.journal_entries
       (kind, reference, currency, activity_id, idempotency_key)
     values ('escrow_release', $1, 'NGN', 'services.hire', $2)
     returning id`,
    [`SVC-REL-PROBE-${Date.now()}`, `svc-rel-probe-${Date.now()}`],
  )
  const earningsProbeLedgerEntryId = earningsProbeEntry.rows[0].id
  await testClient.query(
    `insert into finance.postings
       (entry_id, ledger_account_id, direction, amount, currency, activity_id)
     values ($1, $2, 'debit', 950.0000, 'NGN', 'services.hire'),
            ($1, $3, 'credit', 950.0000, 'NGN', 'services.hire')`,
    [earningsProbeLedgerEntryId, earningsWallet.rows[0].id, earningsCounterAccount.rows[0].id],
  )
  await testClient.query("commit")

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
      `select services.record_earnings_entry($1, $2, $3, $4, 'NGN', 1050.0000, 100.0000, 950.0000)`,
      [earningsProbeLedgerEntryId, svcEngagementId2, svcMilestoneId, svcProfessionalId],
    )
  } catch (error) {
    conflictingEarningsRejected = error?.code === "23514"
    await testClient.query("rollback to savepoint earnings_function_conflict")
  }
  await expectDbSqlState(
    `select services.record_earnings_entry($1, $2, $3, $4, 'NGN', 100.0000, 0.0000, 100.0000)`,
    [earningsLedgerEntryId, svcEngagementId2, svcMilestoneId, svcProfessionalId],
    "22023",
    "record_earnings_entry rejects a non-release ledger entry",
  )
  await expectDbSqlState(
    `select services.record_earnings_entry($1, $2, $3, $4, 'NGN', 100.0000, 0.0000, 100.0000)`,
    [earningsProbeLedgerEntryId, svcEngagementId2, svcMilestoneId, svcProfessionalId],
    "22023",
    "record_earnings_entry rejects a mismatched payee wallet debit",
  )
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
  await testClient.query("reset role")
  await testClient.query("update identity.users set status = 'suspended' where account_id = $1", [
    svcProfessionalId,
  ])
  await testClient.query("set role hivorr_api")
  const suspendedProfessionalEligibility = await testClient.query(
    "select offer_active, hire_active, identity_approved, trade_approved from profile.public_account_service_eligibility(array[$1::uuid])",
    [svcProfessionalId],
  )
  await testClient.query("reset role")
  await testClient.query("update identity.users set status = 'active' where account_id = $1", [
    svcProfessionalId,
  ])
  assert(
    suspendedProfessionalEligibility.rows[0]?.offer_active === false &&
      suspendedProfessionalEligibility.rows[0]?.identity_approved === false &&
      suspendedProfessionalEligibility.rows[0]?.trade_approved === false,
    "suspended user accounts are ineligible for discovery and release earnings",
  )
  await testClient.query("update identity.accounts set status = 'suspended' where id = $1", [
    svcProfessionalId,
  ])
  await testClient.query("set role hivorr_api")
  const suspendedAccountEligibility = await testClient.query(
    "select offer_active, identity_approved, trade_approved from profile.public_account_service_eligibility(array[$1::uuid])",
    [svcProfessionalId],
  )
  await testClient.query("reset role")
  await testClient.query("update identity.accounts set status = 'active' where id = $1", [
    svcProfessionalId,
  ])
  await testClient.query("set role hivorr_api")
  assert(
    suspendedAccountEligibility.rows[0]?.offer_active === false &&
      suspendedAccountEligibility.rows[0]?.identity_approved === false &&
      suspendedAccountEligibility.rows[0]?.trade_approved === false,
    "suspended or closed accounts are ineligible for discovery and release earnings",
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
  await expectDbSqlState(
    `select services.appointment_overlap_exists($1::uuid, $2::uuid, now(), now() + interval '1 hour', null)`,
    [svcProfessionalId, svcOutsiderId],
    "42501",
    "appointment overlap rejects account pairs without an engagement",
  )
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

  // ---- G4-009 Wave B probes: scan roles, readonly projections, dispute escrow boundary ----
  await testClient.query("begin")
  const waveBPendingEvidence = await testClient.query(
    `insert into services.evidence_references
       (owner_account_id, object_key, content_type, size_bytes, sha256)
     values ($1, $2, 'application/pdf', 1024, $3)
     returning id`,
    [
      svcProfessionalId,
      `services/${svcEngagementId2}/${svcProfessionalId}/wave-b-probe.pdf`,
      "b".repeat(64),
    ],
  )
  const waveBEvidenceId = waveBPendingEvidence.rows[0].id
  await testClient.query("set local role hivorr_api")
  await expectDbSqlState(
    "select * from services.claim_evidence_for_scan('wave-b-api', 10, 60000)",
    [],
    "42501",
    "the api role cannot claim services delivery evidence for scanning",
  )
  await testClient.query("reset role")
  await testClient.query("set local role hivorr_worker")
  const waveBClaimed = await testClient.query(
    "select id from services.claim_evidence_for_scan('wave-b-worker', 10, 60000)",
  )
  assert(
    waveBClaimed.rows.some((row) => row.id === waveBEvidenceId),
    "worker role claims services delivery evidence for scanning",
  )
  const waveBRecorded = await testClient.query(
    "select services.record_evidence_scan($1, $2, 'CLEAN', 'probe') as state",
    [waveBEvidenceId, "wave-b-worker"],
  )
  assert(
    waveBRecorded.rows[0]?.state === "CLEAN",
    "worker role records services delivery evidence scan verdict",
  )
  await testClient.query("reset role")
  await testClient.query("rollback")

  await testClient.query("begin")
  const waveBPublicListing = await testClient.query(
    `insert into services.service_listings
       (professional_account_id, title, description, rate_amount, currency)
     values ($1, 'Public probe listing', 'Visible public listing', 1234.0000, 'NGN')
     returning id`,
    [svcProfessionalId],
  )
  const waveBPublicListingId = waveBPublicListing.rows[0].id
  await testClient.query(
    `update services.service_listings
        set status = 'PUBLISHED', published_at = now()
      where id = $1`,
    [waveBPublicListingId],
  )
  const waveBDraftListing = await testClient.query(
    `insert into services.service_listings
       (professional_account_id, title, description, rate_amount, currency)
     values ($1, 'Draft probe listing', 'Hidden draft listing', 1234.0000, 'NGN')
     returning id`,
    [svcProfessionalId],
  )
  const waveBOpenJob = await testClient.query(
    `insert into services.jobs
       (client_account_id, title, description, budget_amount, currency)
     values ($1, 'Open probe job', 'Visible open job', 4321.0000, 'NGN')
     returning id`,
    [svcClientId],
  )
  const waveBOpenJobId = waveBOpenJob.rows[0].id
  await testClient.query("update services.jobs set status = 'OPEN' where id = $1", [waveBOpenJobId])
  const waveBDraftJob = await testClient.query(
    `insert into services.jobs
       (client_account_id, title, description, budget_amount, currency)
     values ($1, 'Draft probe job', 'Hidden draft job', 4321.0000, 'NGN')
     returning id`,
    [svcClientId],
  )
  await testClient.query("set local role hivorr_readonly")
  const waveBReadonlyListings = await testClient.query(
    "select id from services.readonly_public_service_listings where id = any($1::uuid[])",
    [[waveBPublicListingId, waveBDraftListing.rows[0].id]],
  )
  const waveBReadonlyJobs = await testClient.query(
    "select id from services.readonly_public_jobs where id = any($1::uuid[])",
    [[waveBOpenJobId, waveBDraftJob.rows[0].id]],
  )
  await testClient.query("reset role")
  await testClient.query("rollback")
  assert(
    waveBReadonlyListings.rows.length === 1 &&
      waveBReadonlyListings.rows[0].id === waveBPublicListingId,
    "readonly public listing projection exposes only PUBLISHED listings",
  )
  assert(
    waveBReadonlyJobs.rows.length === 1 && waveBReadonlyJobs.rows[0].id === waveBOpenJobId,
    "readonly public jobs projection exposes only OPEN jobs",
  )

  await testClient.query("begin")
  const waveBEscrowLedger = await testClient.query(
    `insert into finance.ledger_accounts (kind, owner_type, owner_id, currency)
     values ('escrow', 'activity', $1::uuid, 'NGN')
     returning id`,
    [svcMilestoneId],
  )
  const waveBEscrow = await testClient.query(
    `insert into finance.escrow_accounts
       (ledger_account_id, payer_account_id, activity_id, activity_ref, currency)
     values ($1::uuid, $2::uuid, 'services.hire', $3::uuid, 'NGN')
     returning id`,
    [waveBEscrowLedger.rows[0].id, svcClientId, svcMilestoneId],
  )
  const waveBEscrowId = waveBEscrow.rows[0].id
  await testClient.query("set local role hivorr_api")
  await testClient.query("select platform.set_identity_context($1, $2)", [
    svcClientId,
    svcClientUserId,
  ])
  const waveBDisputed = await testClient.query(
    `select state from finance.apply_dispute_escrow_transition(
       $1::uuid, 'services.hire', $2::uuid, 'disputed', 'wave b probe'
     )`,
    [waveBEscrowId, svcMilestoneId],
  )
  assert(waveBDisputed.rows[0]?.state === "disputed", "a party may open the disputed escrow state")
  await expectDbSqlState(
    `select * from finance.apply_dispute_escrow_transition(
       $1::uuid, 'services.hire', $2::uuid, 'released', 'party release attempt'
     )`,
    [waveBEscrowId, svcMilestoneId],
    "42501",
    "a party cannot apply a terminal release escrow transition",
  )
  await testClient.query("select platform.set_identity_context($1, $2)", [
    snapshotAccount.rows[0].id,
    actorId,
  ])
  const waveBReleased = await testClient.query(
    `select state from finance.apply_dispute_escrow_transition(
       $1::uuid, 'services.hire', $2::uuid, 'released', 'control release probe'
     )`,
    [waveBEscrowId, svcMilestoneId],
  )
  assert(
    waveBReleased.rows[0]?.state === "released",
    "an authorised control operator may apply a terminal escrow transition",
  )
  await testClient.query("reset role")
  await testClient.query("rollback")

  // ---- G4-009 Wave C probes: milestone auto-release backoff and read metadata ----
  const waveCDefinerPolicy = await testClient.query(
    `select count(*)::int as count
       from pg_policies
      where schemaname = 'services'
        and tablename = 'milestones'
        and policyname = 'milestones_definer_update'
        and cmd = 'UPDATE'
        and qual = 'true'
        and with_check = 'true'
        and 'hivorr_migrator' = any(roles)
        and 'postgres' = any(roles)`,
  )
  assert(
    waveCDefinerPolicy.rows[0]?.count === 1,
    "milestones_definer_update policy lets the non-bypass definer owner persist backoff",
  )
  for (const fn of [
    "services.evidence_read_for_participant(uuid, uuid)",
    "services.dispute_evidence_read(uuid, uuid)",
  ]) {
    const resultShape = await testClient.query(
      `select pg_get_function_result('${fn}'::regprocedure) as shape`,
    )
    const shape = String(resultShape.rows[0]?.shape ?? "")
    assert(
      shape.includes("content_type") && shape.includes("scan_state"),
      `${fn} returns content_type and scan_state for signed reads`,
    )
    for (const role of ["hivorr_api", "hivorr_readonly"]) {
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
    assert(publicGrant.rows[0].allowed === false, `${fn} stays closed to public`)
  }
  for (const role of ["hivorr_api", "hivorr_readonly", "public"]) {
    const grant = await testClient.query(
      "select has_function_privilege($1, 'services.record_milestone_auto_release_attempt(uuid, boolean, text, integer)', 'execute') as allowed",
      [role],
    )
    assert(
      grant.rows[0].allowed === false,
      `${role} cannot execute record_milestone_auto_release_attempt`,
    )
  }
  await testClient.query("begin")
  await testClient.query("set local role hivorr_api")
  await expectDbSqlState(
    "select services.record_milestone_auto_release_attempt($1::uuid, false, 'RELEASE_ERROR', 60000)",
    [svcMilestoneId],
    "42501",
    "the api role cannot record milestone auto-release attempts",
  )
  await testClient.query("reset role")
  await testClient.query("set local role hivorr_worker")
  const waveCAttempt = await testClient.query(
    "select services.record_milestone_auto_release_attempt($1::uuid, false, 'RELEASE_ERROR', 60000) as recorded",
    [svcMilestoneId],
  )
  assert(
    waveCAttempt.rows[0]?.recorded === true,
    "worker records a failed milestone auto-release attempt",
  )
  await testClient.query("reset role")
  const waveCBackoff = await testClient.query(
    `select auto_release_attempts as attempts,
            auto_release_next_attempt_at as next_attempt_at,
            auto_release_last_reason as reason
       from services.milestones where id = $1`,
    [svcMilestoneId],
  )
  assert(
    waveCBackoff.rows[0]?.attempts === 1 &&
      waveCBackoff.rows[0]?.next_attempt_at !== null &&
      waveCBackoff.rows[0]?.reason === "RELEASE_ERROR",
    "failed auto-release attempt persists attempts, future backoff and reason",
  )
  await testClient.query("set local role hivorr_worker")
  const waveCCleared = await testClient.query(
    "select services.record_milestone_auto_release_attempt($1::uuid, true, 'AUTO_RELEASE_WINDOW_ELAPSED', 60000) as recorded",
    [svcMilestoneId],
  )
  await testClient.query("reset role")
  const waveCClearedRow = await testClient.query(
    `select auto_release_attempts as attempts,
            auto_release_next_attempt_at as next_attempt_at,
            auto_release_last_reason as reason
       from services.milestones where id = $1`,
    [svcMilestoneId],
  )
  assert(
    waveCCleared.rows[0]?.recorded === true &&
      waveCClearedRow.rows[0]?.attempts === 0 &&
      waveCClearedRow.rows[0]?.next_attempt_at === null &&
      waveCClearedRow.rows[0]?.reason === "AUTO_RELEASE_WINDOW_ELAPSED",
    "successful auto-release attempt clears attempts and backoff",
  )
  await testClient.query("rollback")

  // ---- G4-009 M-10 probes: milestone fee snapshot pinning ----
  const m10Columns = await testClient.query(
    `select column_name, col_description('services.milestones'::regclass, ordinal_position) as comment
       from information_schema.columns
      where table_schema = 'services' and table_name = 'milestones'
        and column_name in ('fee_configuration_id', 'fee_rate_bps', 'fee_pinned_at')`,
  )
  assert(
    m10Columns.rowCount === 3 && m10Columns.rows.every((row) => Boolean(row.comment)),
    "milestone fee snapshot columns exist with comments",
  )
  const m10Constraints = await testClient.query(
    `select conname from pg_constraint
      where conrelid = 'services.milestones'::regclass
        and conname in ('milestones_fee_pin_shape', 'milestones_fee_rate_range')`,
  )
  assert(m10Constraints.rowCount === 2, "milestone fee snapshot shape and range constraints exist")
  const m10DefinerPolicy = await testClient.query(
    `select count(*)::int as count
       from pg_policies
      where schemaname = 'services'
        and tablename = 'fee_configurations'
        and policyname = 'fee_configurations_definer_select'
        and cmd = 'SELECT'
        and qual = 'true'
        and 'hivorr_migrator' = any(roles)
        and 'postgres' = any(roles)`,
  )
  assert(
    m10DefinerPolicy.rows[0]?.count === 1,
    "fee_configurations_definer_select lets the owner definer read fee configuration rows under forced RLS",
  )
  for (const role of ["hivorr_api", "hivorr_worker"]) {
    for (const column of ["fee_configuration_id", "fee_rate_bps", "fee_pinned_at"]) {
      const updateGrant = await testClient.query(
        `select has_column_privilege($1, 'services.milestones', $2, 'update') as allowed`,
        [role, column],
      )
      assert(
        updateGrant.rows[0]?.allowed === false,
        `${role} has no update grant on services.milestones.${column}`,
      )
      const selectGrant = await testClient.query(
        `select has_column_privilege($1, 'services.milestones', $2, 'select') as allowed`,
        [role, column],
      )
      assert(
        selectGrant.rows[0]?.allowed === true,
        `${role} inherits select on services.milestones.${column}`,
      )
    }
  }

  await testClient.query("begin")
  const m10Job = await testClient.query(
    `insert into services.jobs (client_account_id, title, description, budget_amount, currency)
     values ($1, 'M-10 fee pin probe', 'Probe engagement for fee snapshot pinning', 1000.0000, 'NGN')
     returning id`,
    [svcClientId],
  )
  const m10JobId = m10Job.rows[0].id
  await testClient.query("update services.jobs set status = 'OPEN' where id = $1", [m10JobId])
  const m10Application = await testClient.query(
    `insert into services.applications (job_id, professional_account_id, cover_note)
     values ($1, $2, 'Probe application')
     returning id`,
    [m10JobId, svcProfessionalId],
  )
  const m10ApplicationId = m10Application.rows[0].id
  await testClient.query("update services.applications set status = 'SUBMITTED' where id = $1", [
    m10ApplicationId,
  ])
  await testClient.query("update services.applications set status = 'ACCEPTED' where id = $1", [
    m10ApplicationId,
  ])
  const m10Engagement = await testClient.query(
    `insert into services.engagements
       (job_id, application_id, client_account_id, professional_account_id, title,
        total_amount, currency, release_arrangement, terms_reference)
     values ($1, $2, $3, $4, 'M-10 fee pin probe', 1000.0000, 'NGN', 'milestone', 'm10-terms')
     returning id`,
    [m10JobId, m10ApplicationId, svcClientId, svcProfessionalId],
  )
  const m10EngagementId = m10Engagement.rows[0].id
  const m10Milestone = await testClient.query(
    `insert into services.milestones (engagement_id, sequence, title, amount, currency)
     values ($1, 1, 'M-10 milestone', 1000.0000, 'NGN')
     returning id`,
    [m10EngagementId],
  )
  const m10MilestoneId = m10Milestone.rows[0].id
  await testClient.query("update services.engagements set status = 'ACTIVE' where id = $1", [
    m10EngagementId,
  ])

  await testClient.query("savepoint m10_premature_insert")
  let m10PrematureInsertRejected = false
  try {
    await testClient.query(
      `insert into services.milestones
         (engagement_id, sequence, title, amount, currency,
          fee_configuration_id, fee_rate_bps, fee_pinned_at)
       values ($1, 2, 'Forged snapshot', 100.0000, 'NGN', $2, 500, now())`,
      [m10EngagementId, svcFeeConfigId],
    )
  } catch (error) {
    m10PrematureInsertRejected =
      error?.code === "23514" && String(error?.message).includes("milestone_fee_pin_premature")
  }
  await testClient.query("rollback to savepoint m10_premature_insert")
  assert(m10PrematureInsertRejected, "a new milestone cannot supply a fee snapshot")

  await testClient.query("savepoint m10_forged_update")
  let m10ForgedPinRejected = false
  try {
    await testClient.query(
      `update services.milestones
          set status = 'FUNDED',
              fee_configuration_id = $2,
              fee_rate_bps = 500,
              fee_pinned_at = now()
        where id = $1`,
      [m10MilestoneId, svcFeeConfigId],
    )
  } catch (error) {
    m10ForgedPinRejected =
      error?.code === "23514" && String(error?.message).includes("milestone_fee_pin_managed")
  }
  await testClient.query("rollback to savepoint m10_forged_update")
  assert(m10ForgedPinRejected, "callers cannot supply a fee snapshot while funding")

  // Funding through the real API role under FORCE RLS exercises the
  // security-definer trigger reading fee_configurations with the definer
  // policy. Temporarily hand the trigger to the non-BYPASSRLS migrator owner
  // so the forced-RLS policy is actually exercised; the savepoint rollback
  // restores the original owner.
  await testClient.query("savepoint m10_api_role_pin")
  await testClient.query(
    "alter function private.validate_services_milestone() owner to hivorr_migrator",
  )
  await testClient.query("grant usage, create on schema private to hivorr_migrator")
  await testClient.query("grant usage on schema services to hivorr_migrator")
  await testClient.query(
    "grant select on services.fee_configurations, services.engagements to hivorr_migrator",
  )
  await testClient.query("set local role hivorr_api")
  await testClient.query("select platform.set_identity_context($1, $2)", [
    svcClientId,
    svcClientUserId,
  ])
  const m10ApiPinned = await testClient.query(
    `update services.milestones
        set status = 'FUNDED'
      where id = $1
      returning fee_configuration_id, fee_rate_bps, fee_pinned_at`,
    [m10MilestoneId],
  )
  assert(
    m10ApiPinned.rows[0]?.fee_configuration_id === svcFeeConfigId &&
      m10ApiPinned.rows[0]?.fee_rate_bps === 500 &&
      m10ApiPinned.rows[0]?.fee_pinned_at !== null,
    "the API role funds a milestone and the non-bypass definer trigger pins it under FORCE RLS",
  )
  await expectDbSqlState(
    "update services.milestones set fee_rate_bps = 0 where id = $1",
    [m10MilestoneId],
    "42501",
    "the API role cannot update the pinned fee rate",
  )
  await testClient.query("reset role")
  await testClient.query("rollback to savepoint m10_api_role_pin")

  await testClient.query("savepoint m10_api_premature_insert")
  await testClient.query("set local role hivorr_api")
  await testClient.query("select platform.set_identity_context($1, $2)", [
    svcClientId,
    svcClientUserId,
  ])
  await expectDbSqlState(
    `insert into services.milestones
       (engagement_id, sequence, title, amount, currency,
        fee_configuration_id, fee_rate_bps, fee_pinned_at)
     values ($1, 2, 'API forged snapshot', 100.0000, 'NGN', $2, 500, now())`,
    [m10EngagementId, svcFeeConfigId],
    "23514",
    "the API role cannot insert a milestone with a fee snapshot",
  )
  await testClient.query("reset role")
  await testClient.query("rollback to savepoint m10_api_premature_insert")

  await testClient.query("savepoint m10_worker_role_pin")
  await testClient.query("set local role hivorr_worker")
  await expectDbSqlState(
    "update services.milestones set fee_configuration_id = $2 where id = $1",
    [m10MilestoneId, svcFeeConfigId],
    "42501",
    "the worker role cannot update the pinned fee configuration",
  )
  await testClient.query("reset role")
  await testClient.query("rollback to savepoint m10_worker_role_pin")

  await testClient.query("savepoint m10_missing_config")
  await testClient.query(
    `update services.fee_configurations
        set effective_from = now() + interval '1 day'
      where id = $1`,
    [svcFeeConfigId],
  )
  let m10MissingRejected = false
  try {
    await testClient.query("update services.milestones set status = 'FUNDED' where id = $1", [
      m10MilestoneId,
    ])
  } catch (error) {
    m10MissingRejected =
      error?.code === "23514" && String(error?.message).includes("milestone_fee_config_missing")
  }
  await testClient.query("rollback to savepoint m10_missing_config")
  assert(m10MissingRejected, "funding fails closed when no effective fee configuration applies")

  await testClient.query("savepoint m10_ambiguous_config")
  await testClient.query(
    `insert into services.fee_configurations (rate_bps, currency, effective_from)
     values (700, 'NGN', now() - interval '12 hours')`,
  )
  let m10AmbiguousRejected = false
  try {
    await testClient.query("update services.milestones set status = 'FUNDED' where id = $1", [
      m10MilestoneId,
    ])
  } catch (error) {
    m10AmbiguousRejected =
      error?.code === "23514" && String(error?.message).includes("milestone_fee_config_ambiguous")
  }
  await testClient.query("rollback to savepoint m10_ambiguous_config")
  assert(m10AmbiguousRejected, "funding fails closed when fee configurations are ambiguous")

  const m10Pinned = await testClient.query(
    `update services.milestones
        set status = 'FUNDED'
      where id = $1
      returning fee_configuration_id, fee_rate_bps, fee_pinned_at`,
    [m10MilestoneId],
  )
  assert(
    m10Pinned.rows[0]?.fee_configuration_id === svcFeeConfigId &&
      m10Pinned.rows[0]?.fee_rate_bps === 500 &&
      m10Pinned.rows[0]?.fee_pinned_at !== null,
    "funding pins the single effective fee configuration, rate and database time",
  )
  await testClient.query("savepoint m10_immutable_pin")
  let m10PinImmutableRejected = false
  try {
    await testClient.query("update services.milestones set fee_rate_bps = 600 where id = $1", [
      m10MilestoneId,
    ])
  } catch (error) {
    m10PinImmutableRejected =
      error?.code === "23514" && String(error?.message).includes("milestone_fee_pin_immutable")
  }
  await testClient.query("rollback to savepoint m10_immutable_pin")
  assert(m10PinImmutableRejected, "the pinned fee snapshot is immutable after funding")
  for (const [column, value] of [
    ["fee_configuration_id", "null"],
    ["fee_pinned_at", "now() + interval '1 second'"],
  ]) {
    await testClient.query("savepoint m10_immutable_pin_column")
    let rejected = false
    try {
      await testClient.query(`update services.milestones set ${column} = ${value} where id = $1`, [
        m10MilestoneId,
      ])
    } catch (error) {
      rejected =
        error?.code === "23514" && String(error?.message).includes("milestone_fee_pin_immutable")
    }
    await testClient.query("rollback to savepoint m10_immutable_pin_column")
    assert(rejected, `the pinned ${column} is immutable after funding`)
  }

  // Guarded constraints and FK are enforced, not merely declared.
  await testClient.query("savepoint m10_shape_constraint")
  await testClient.query("set constraints all immediate")
  await testClient.query("alter table services.milestones disable trigger milestones_validate")
  await expectDbSqlState(
    "update services.milestones set fee_pinned_at = null where id = $1",
    [m10MilestoneId],
    "23514",
    "the snapshot shape constraint rejects a partial snapshot",
  )
  await testClient.query("rollback to savepoint m10_shape_constraint")

  await testClient.query("savepoint m10_range_constraint")
  await testClient.query("set constraints all immediate")
  await testClient.query("alter table services.milestones disable trigger milestones_validate")
  await expectDbSqlState(
    "update services.milestones set fee_rate_bps = 10001 where id = $1",
    [m10MilestoneId],
    "23514",
    "the snapshot range constraint rejects a rate above 10000 bps",
  )
  await testClient.query("rollback to savepoint m10_range_constraint")

  await testClient.query("savepoint m10_fk_restrict")
  await expectDbSqlState(
    "delete from services.fee_configurations where id = $1",
    [svcFeeConfigId],
    "23503",
    "a fee configuration referenced by a pinned milestone cannot be deleted",
  )
  await testClient.query("rollback to savepoint m10_fk_restrict")
  await testClient.query("rollback")

  // ---- G4-009 EP-02 L-02 probes: payout request cancel/expiry ----
  const l02Column = await testClient.query(
    `select is_nullable, column_default
       from information_schema.columns
      where table_schema = 'finance' and table_name = 'payout_requests'
        and column_name = 'expires_at'`,
  )
  assert(
    l02Column.rowCount === 1 && l02Column.rows[0].is_nullable === "NO",
    "payout_requests.expires_at exists and is not null",
  )
  const l02Constraints = await testClient.query(
    `select conname from pg_constraint
      where conrelid = 'finance.payout_requests'::regclass
        and conname in ('payout_requests_status_check',
                        'payout_requests_expiry_window',
                        'payout_requests_terminal_completion')`,
  )
  assert(l02Constraints.rowCount === 3, "payout request expiry/status/completion constraints exist")
  const l02StatusConstraint = await testClient.query(
    `select pg_get_constraintdef(oid) as def from pg_constraint
      where conrelid = 'finance.payout_requests'::regclass
        and conname = 'payout_requests_status_check'`,
  )
  assert(
    String(l02StatusConstraint.rows[0]?.def).includes("'EXPIRED'"),
    "payout request status check includes EXPIRED",
  )
  const l02ExpiryIndex = await testClient.query(
    `select indexname from pg_indexes
      where schemaname = 'finance' and tablename = 'payout_requests'
        and indexname = 'payout_requests_requested_expiry_idx'`,
  )
  assert(l02ExpiryIndex.rowCount === 1, "payout request expiry lookup index exists")
  for (const [fn, signature] of [
    ["finance.due_payout_request_expiries(integer)", "integer"],
    ["finance.expire_payout_request(uuid)", "uuid"],
  ]) {
    const shape = await testClient.query(
      "select pg_get_function_result($1::regprocedure) as result",
      [fn],
    )
    assert(shape.rowCount === 1, `${fn} exists (${signature})`)
    for (const [role, allowed] of [
      ["hivorr_worker", true],
      ["hivorr_api", false],
      ["hivorr_readonly", false],
      ["public", false],
    ]) {
      const grant = await testClient.query(
        "select has_function_privilege($1, $2, 'execute') as allowed",
        [role, fn],
      )
      assert(grant.rows[0]?.allowed === allowed, `${role} execute on ${fn} is ${allowed}`)
    }
  }

  for (const privilege of ["select", "insert", "update", "delete"]) {
    const workerGrant = await testClient.query(
      `select has_table_privilege('hivorr_worker', 'finance.payout_requests', $1) as allowed`,
      [privilege],
    )
    assert(
      workerGrant.rows[0]?.allowed === false,
      `the worker holds no direct ${privilege} grant on finance.payout_requests`,
    )
  }

  await testClient.query("begin")
  await testClient.query(
    `update identity.accounts
        set kyc_tier = 'tier_1', financial_hold_reason = null, financial_hold_at = null
      where id = $1`,
    [svcClientId],
  )
  const l02PayoutAccount = await testClient.query(
    `insert into finance.payout_accounts
       (account_id, bank_code, bank_name, account_name, account_name_normalized,
        account_number_ciphertext, encryption_key_id, account_number_last4,
        account_number_fingerprint, status, verified_at)
     values ($1, '058', 'L02 Bank', 'L02 Account', 'l02 account',
             $2, 'test-key-1', '4321', $3, 'verified', now())
     returning id`,
    [svcClientId, Buffer.alloc(32, 21), "c".repeat(64)],
  )
  const l02PayoutAccountId = l02PayoutAccount.rows[0].id
  const l02InsertRequest = async (suffix, options = {}) => {
    const forgedExpiry = options.forgedExpiry ?? false
    return testClient.query(
      `insert into finance.payout_requests
         (reference, account_id, payout_account_id, amount, currency,
          idempotency_key, requested_by, expires_at)
       values ($1, $2, $3, 10.0000, 'NGN', $4, $5,
               ${forgedExpiry ? "now() + interval '90 days'" : "default"})
       returning id, status, created_at, expires_at,
                 extract(epoch from expires_at - created_at)::int as expiry_seconds`,
      [
        `PAY-L02PROBE${suffix}`,
        svcClientId,
        l02PayoutAccountId,
        `l02-idem-${suffix}`,
        svcClientUserId,
      ],
    )
  }

  await testClient.query("set local role hivorr_api")
  await testClient.query("select platform.set_identity_context($1, $2)", [
    svcClientId,
    svcClientUserId,
  ])
  const l02Request1 = await l02InsertRequest("0001", { forgedExpiry: true })
  assert(
    l02Request1.rows[0]?.status === "REQUESTED" && l02Request1.rows[0]?.expiry_seconds === 86400,
    "a requested payout gets a trigger-managed 24-hour expiry regardless of supplied expires_at",
  )
  const l02Request1Id = l02Request1.rows[0].id
  const l02Cancelled = await testClient.query(
    `update finance.payout_requests
        set status = 'CANCELLED', completed_at = now(), updated_at = now()
      where id = $1
      returning status, completed_at`,
    [l02Request1Id],
  )
  assert(
    l02Cancelled.rows[0]?.status === "CANCELLED" && l02Cancelled.rows[0]?.completed_at !== null,
    "the owner can cancel a REQUESTED payout",
  )
  await expectDbSqlState(
    `update finance.payout_requests
        set status = 'CANCELLED', completed_at = now(), updated_at = now()
      where id = $1`,
    [l02Request1Id],
    "23514",
    "a terminal cancelled payout cannot transition again",
  )

  const l02Request2 = await l02InsertRequest("0002")
  const l02Request2Id = l02Request2.rows[0].id
  await expectDbSqlState(
    `update finance.payout_requests
        set status = 'EXPIRED', completed_at = now(), updated_at = now()
      where id = $1`,
    [l02Request2Id],
    "23514",
    "a requested payout cannot expire before its expires_at deadline",
  )
  await expectDbSqlState(
    `update finance.payout_requests
        set status = 'CANCELLED', updated_at = now()
      where id = $1`,
    [l02Request2Id],
    "23514",
    "a cancelled payout requires completed_at",
  )
  await expectDbSqlState(
    "update finance.payout_requests set expires_at = now() + interval '2 days' where id = $1",
    [l02Request2Id],
    "42501",
    "the payout expiry deadline is immutable after creation",
  )
  await expectDbSqlState(
    "update finance.payout_requests set provider_reference = 'FORGED-REF' where id = $1",
    [l02Request2Id],
    "42501",
    "a REQUESTED payout cannot be given provider evidence directly",
  )
  await testClient.query("savepoint l02_reserved_fields")
  let l02ReservedFieldsRejected = false
  try {
    await testClient.query(
      `update finance.payout_requests
          set status = 'RESERVED', provider_reference = 'FORGED-RESERVE'
        where id = $1`,
      [l02Request2Id],
    )
  } catch (error) {
    l02ReservedFieldsRejected =
      error?.code === "23514" &&
      String(error?.message).includes("payout_request_reserved_fields_invalid")
  }
  await testClient.query("rollback to savepoint l02_reserved_fields")
  assert(l02ReservedFieldsRejected, "reserving a payout cannot carry provider evidence")

  const l02Request3 = await l02InsertRequest("0003")
  const l02Request3Id = l02Request3.rows[0].id
  await testClient.query("select platform.set_identity_context($1, $2)", [
    svcProfessionalId,
    svcProfessionalUserId,
  ])
  const l02OutsiderCancel = await testClient.query(
    `update finance.payout_requests
        set status = 'CANCELLED', completed_at = now(), updated_at = now()
      where id = $1
      returning id`,
    [l02Request3Id],
  )
  assert(l02OutsiderCancel.rowCount === 0, "RLS refuses another account's payout cancellation")
  await testClient.query("reset role")
  const l02StillRequested = await testClient.query(
    "select status from finance.payout_requests where id = $1",
    [l02Request3Id],
  )
  assert(l02StillRequested.rows[0]?.status === "REQUESTED", "the refused cancel leaves REQUESTED")

  await testClient.query("savepoint l02_expire_probe")
  await testClient.query("set constraints all immediate")
  await testClient.query(
    "alter table finance.payout_requests disable trigger payout_requests_validate_transition",
  )
  await testClient.query(
    `update finance.payout_requests
        set created_at = now() - interval '25 hours',
            expires_at = now() - interval '1 hour'
      where id = $1`,
    [l02Request3Id],
  )
  await testClient.query(
    "alter table finance.payout_requests enable trigger payout_requests_validate_transition",
  )
  await testClient.query("set local role hivorr_api")
  await testClient.query("select platform.set_identity_context($1, $2)", [
    svcClientId,
    svcClientUserId,
  ])
  await expectDbSqlState(
    `update finance.payout_requests
        set status = 'EXPIRED', completed_at = now(), updated_at = now()
      where id = $1`,
    [l02Request3Id],
    "42501",
    "the API role cannot expire a due requested payout directly without the worker expiry path",
  )
  await testClient.query("reset role")
  await testClient.query("set local role hivorr_worker")
  const l02Due = await testClient.query(
    "select request_id from finance.due_payout_request_expiries(100)",
  )
  assert(
    l02Due.rows.some((row) => row.request_id === l02Request3Id),
    "the worker due lookup returns a REQUESTED payout past its expiry deadline",
  )
  const l02Expired = await testClient.query(
    `select request_id, request_status, completed_at
       from finance.expire_payout_request($1::uuid)`,
    [l02Request3Id],
  )
  assert(
    l02Expired.rows[0]?.request_id === l02Request3Id &&
      l02Expired.rows[0]?.request_status === "EXPIRED" &&
      l02Expired.rows[0]?.completed_at !== null,
    "the worker expiry function atomically expires one due REQUESTED payout",
  )
  const l02DueAfter = await testClient.query(
    "select request_id from finance.due_payout_request_expiries(100)",
  )
  assert(
    !l02DueAfter.rows.some((row) => row.request_id === l02Request3Id),
    "an expired payout leaves the worker due list",
  )
  await testClient.query("reset role")
  await testClient.query("rollback to savepoint l02_expire_probe")
  await testClient.query("rollback")

  // ---- G4-009 EP-02 M-02 probes: shared rate-limit store ----
  const rateLimitTable = await testClient.query(
    `select c.relrowsecurity as enabled, c.relforcerowsecurity as forced
       from pg_class c
      where c.relnamespace = 'platform'::regnamespace
        and c.relname = 'rate_limit_buckets'`,
  )
  assert(
    rateLimitTable.rows[0]?.enabled === true && rateLimitTable.rows[0]?.forced === true,
    "platform.rate_limit_buckets exists with forced RLS",
  )
  for (const role of [
    "hivorr_api",
    "hivorr_worker",
    "hivorr_readonly",
    "hivorr_breakglass",
    "public",
  ]) {
    for (const privilege of ["select", "insert", "update", "delete"]) {
      const tableGrant = await testClient.query(
        `select has_table_privilege($1, 'platform.rate_limit_buckets', $2) as allowed`,
        [role, privilege],
      )
      assert(
        tableGrant.rows[0]?.allowed === false,
        `${role} holds no direct ${privilege} grant on platform.rate_limit_buckets`,
      )
    }
  }
  const rateLimitPolicy = await testClient.query(
    `select count(*)::int as count
       from pg_policies
      where schemaname = 'platform'
        and tablename = 'rate_limit_buckets'
        and policyname = 'rate_limit_buckets_definer_all'
        and 'hivorr_migrator' = any(roles)
        and 'postgres' = any(roles)`,
  )
  assert(
    rateLimitPolicy.rows[0]?.count === 1,
    "rate_limit_buckets_definer_all covers the definer owner roles",
  )
  for (const [role, allowed] of [
    ["hivorr_api", true],
    ["hivorr_worker", false],
    ["hivorr_readonly", false],
    ["hivorr_breakglass", false],
    ["public", false],
  ]) {
    const functionGrant = await testClient.query(
      "select has_function_privilege($1, 'platform.consume_rate_limit(text, integer, integer)', 'execute') as allowed",
      [role],
    )
    assert(
      functionGrant.rows[0]?.allowed === allowed,
      `${role} execute on platform.consume_rate_limit is ${allowed}`,
    )
  }
  for (const [fn, allowedRoles] of [
    ["platform.consume_rate_limit(text, integer, integer)", ["hivorr_api"]],
    ["platform.prune_rate_limit_buckets(integer)", ["hivorr_worker"]],
  ]) {
    for (const [role, allowed] of [
      ["hivorr_api", allowedRoles.includes("hivorr_api")],
      ["hivorr_worker", allowedRoles.includes("hivorr_worker")],
      ["hivorr_readonly", false],
      ["hivorr_breakglass", false],
      ["public", false],
    ]) {
      const grant = await testClient.query(
        "select has_function_privilege($1, $2, 'execute') as allowed",
        [role, fn],
      )
      assert(grant.rows[0]?.allowed === allowed, `${role} execute on ${fn} is ${allowed}`)
    }
    const metadata = await testClient.query(
      `select p.prosecdef as definer,
              coalesce(array_to_string(p.proconfig, ','), '') as config,
              pg_get_userbyid(p.proowner) as owner
         from pg_proc p
        where p.oid = $1::regprocedure`,
      [fn],
    )
    const row = metadata.rows[0]
    assert(
      row?.definer === true &&
        String(row?.config).includes('search_path=""') &&
        ["hivorr_migrator", "postgres"].includes(row?.owner),
      `${fn} is security definer with pinned search_path and approved owner`,
    )
  }
  const rateLimitFunctionShape = await testClient.query(
    "select pg_get_function_result('platform.consume_rate_limit(text, integer, integer)'::regprocedure) as result",
  )
  assert(
    String(rateLimitFunctionShape.rows[0]?.result).includes("allowed") &&
      String(rateLimitFunctionShape.rows[0]?.result).includes("retry_after_seconds"),
    "consume_rate_limit returns allowed/retry-after/remaining",
  )

  await testClient.query("begin")
  await testClient.query("set local role hivorr_api")
  const rateLimitKey = `probe-rate-limit-${Date.now()}`
  const rateFirst = await testClient.query(
    "select allowed, retry_after_seconds, remaining from platform.consume_rate_limit($1, 60000, 2)",
    [rateLimitKey],
  )
  const rateSecond = await testClient.query(
    "select allowed, retry_after_seconds, remaining from platform.consume_rate_limit($1, 60000, 2)",
    [rateLimitKey],
  )
  const rateThird = await testClient.query(
    "select allowed, retry_after_seconds, remaining from platform.consume_rate_limit($1, 60000, 2)",
    [rateLimitKey],
  )
  assert(
    rateFirst.rows[0]?.allowed === true &&
      rateFirst.rows[0]?.remaining === 1 &&
      rateSecond.rows[0]?.allowed === true &&
      rateSecond.rows[0]?.remaining === 0 &&
      rateThird.rows[0]?.allowed === false &&
      rateThird.rows[0]?.remaining === 0 &&
      rateThird.rows[0]?.retry_after_seconds >= 1,
    "the shared limiter allows up to max and denies with retry-after",
  )
  await expectDbSqlState(
    "select * from platform.consume_rate_limit('', 60000, 2)",
    [],
    "22023",
    "an empty rate-limit key is rejected",
  )
  await expectDbSqlState(
    "select * from platform.consume_rate_limit('probe-invalid-window', 500, 2)",
    [],
    "22023",
    "an invalid rate-limit window is rejected",
  )
  await expectDbSqlState(
    "select * from platform.consume_rate_limit('probe-invalid-max', 60000, 0)",
    [],
    "22023",
    "an invalid rate-limit max is rejected",
  )
  await expectDbSqlState(
    "select * from platform.consume_rate_limit(null, 60000, 2)",
    [],
    "22023",
    "a null rate-limit key is rejected",
  )
  await expectDbSqlState(
    "select * from platform.consume_rate_limit(repeat('k', 401), 60000, 2)",
    [],
    "22023",
    "an overlong rate-limit key is rejected",
  )
  await expectDbSqlState(
    "select * from platform.consume_rate_limit('probe-max-window', 3600001, 2)",
    [],
    "22023",
    "an overlong rate-limit window is rejected",
  )
  await expectDbSqlState(
    "select * from platform.consume_rate_limit('probe-max-count', 60000, 100001)",
    [],
    "22023",
    "an oversized rate-limit max is rejected",
  )
  const rateBoundary = await testClient.query(
    `select allowed, remaining
       from platform.consume_rate_limit(repeat('k', 400), 3600000, 100000)`,
    [],
  )
  assert(
    rateBoundary.rows[0]?.allowed === true && rateBoundary.rows[0]?.remaining === 99999,
    "rate-limit validation accepts the upper boundary values",
  )
  await expectDbSqlState(
    "select count(*) from platform.rate_limit_buckets",
    [],
    "42501",
    "the API role cannot read rate-limit buckets directly",
  )
  await testClient.query("reset role")
  await testClient.query(
    "update platform.rate_limit_buckets set reset_at = now() - interval '1 second' where limit_key = $1",
    [rateLimitKey],
  )
  await testClient.query("set local role hivorr_api")
  const rateAfterExpiry = await testClient.query(
    "select allowed, retry_after_seconds, remaining from platform.consume_rate_limit($1, 60000, 2)",
    [rateLimitKey],
  )
  assert(
    rateAfterExpiry.rows[0]?.allowed === true && rateAfterExpiry.rows[0]?.remaining === 1,
    "an expired shared rate-limit window starts fresh",
  )
  await testClient.query("reset role")

  const pruneStaleOne = `probe-stale-one-${Date.now()}`
  const pruneStaleTwo = `probe-stale-two-${Date.now()}`
  const pruneBoundary = `probe-boundary-${Date.now()}`
  const pruneActive = `probe-active-${Date.now()}`
  await testClient.query(
    `insert into platform.rate_limit_buckets (limit_key, count, reset_at, updated_at)
     values ($1, 1, now() - interval '2 hours', now() - interval '2 hours'),
            ($2, 1, now() - interval '2 hours', now() - interval '2 hours'),
            ($3, 1, now() - interval '30 minutes', now() - interval '30 minutes'),
            ($4, 1, now() + interval '1 hour', now())`,
    [pruneStaleOne, pruneStaleTwo, pruneBoundary, pruneActive],
  )
  await testClient.query("set local role hivorr_worker")
  const prunedClamped = await testClient.query(
    "select platform.prune_rate_limit_buckets(0) as deleted",
  )
  assert(
    Number(prunedClamped.rows[0]?.deleted) === 1,
    "the worker prune clamps a zero limit to one row",
  )
  const pruned = await testClient.query("select platform.prune_rate_limit_buckets(100) as deleted")
  assert(Number(pruned.rows[0]?.deleted) === 1, "the worker prunes remaining stale buckets")
  const prunedNull = await testClient.query(
    "select platform.prune_rate_limit_buckets(null) as deleted",
  )
  assert(Number(prunedNull.rows[0]?.deleted) === 0, "the worker prune accepts a null limit")
  await testClient.query("reset role")
  const pruneRemaining = await testClient.query(
    `select limit_key from platform.rate_limit_buckets
      where limit_key in ($1, $2, $3, $4)`,
    [pruneStaleOne, pruneStaleTwo, pruneBoundary, pruneActive],
  )
  const remainingKeys = new Set(pruneRemaining.rows.map((row) => row.limit_key))
  assert(
    pruneRemaining.rowCount === 2 &&
      remainingKeys.has(pruneBoundary) &&
      remainingKeys.has(pruneActive),
    "rate-limit pruning removes only buckets stale for over one hour and keeps active/boundary rows",
  )
  await testClient.query("set local role hivorr_api")
  await expectDbSqlState(
    "select platform.prune_rate_limit_buckets(10)",
    [],
    "42501",
    "the API role cannot invoke worker rate-limit pruning",
  )
  await testClient.query("reset role")
  await testClient.query("rollback")

  // ---- G4-009 EP-02-044 probes: durable webhook inbox ----
  const webhookTable = await testClient.query(
    `select c.relrowsecurity as enabled, c.relforcerowsecurity as forced
       from pg_class c
      where c.relnamespace = 'finance'::regnamespace
        and c.relname = 'webhook_inbox_events'`,
  )
  assert(
    webhookTable.rows[0]?.enabled === true && webhookTable.rows[0]?.forced === true,
    "finance.webhook_inbox_events exists with forced RLS",
  )
  for (const role of [
    "hivorr_api",
    "hivorr_worker",
    "hivorr_readonly",
    "hivorr_breakglass",
    "public",
  ]) {
    for (const privilege of ["select", "insert", "update", "delete"]) {
      const tableGrant = await testClient.query(
        "select has_table_privilege($1, 'finance.webhook_inbox_events', $2) as allowed",
        [role, privilege],
      )
      assert(
        tableGrant.rows[0]?.allowed === false,
        `${role} holds no direct ${privilege} grant on finance.webhook_inbox_events`,
      )
    }
  }
  const webhookPolicy = await testClient.query(
    `select count(*)::int as count
       from pg_policies
      where schemaname = 'finance'
        and tablename = 'webhook_inbox_events'
        and policyname = 'webhook_inbox_events_definer_all'
        and 'hivorr_migrator' = any(roles)
        and 'postgres' = any(roles)`,
  )
  assert(webhookPolicy.rows[0]?.count === 1, "webhook inbox definer policy covers owner roles")

  for (const [fn, allowedRoles] of [
    ["finance.enqueue_webhook_event(text, text, bytea, text)", ["hivorr_api"]],
    ["finance.resolve_collection_account(text)", ["hivorr_worker"]],
    ["finance.claim_webhook_events(integer, integer, text)", ["hivorr_worker"]],
    ["finance.complete_webhook_event(uuid, text, text, text, text)", ["hivorr_worker"]],
    [
      "finance.reschedule_webhook_event(uuid, text, timestamptz, boolean, text, text)",
      ["hivorr_worker"],
    ],
    ["finance.requeue_webhook_event(uuid)", ["hivorr_worker"]],
    ["finance.webhook_inbox_health()", ["hivorr_worker"]],
  ]) {
    for (const [role, allowed] of [
      ["hivorr_api", allowedRoles.includes("hivorr_api")],
      ["hivorr_worker", allowedRoles.includes("hivorr_worker")],
      ["hivorr_readonly", false],
      ["hivorr_breakglass", false],
      ["public", false],
    ]) {
      const grant = await testClient.query(
        "select has_function_privilege($1, $2, 'execute') as allowed",
        [role, fn],
      )
      assert(grant.rows[0]?.allowed === allowed, `${role} execute on ${fn} is ${allowed}`)
    }
    const metadata = await testClient.query(
      `select p.prosecdef as definer,
              coalesce(array_to_string(p.proconfig, ','), '') as config,
              pg_get_userbyid(p.proowner) as owner
         from pg_proc p
        where p.oid = $1::regprocedure`,
      [fn],
    )
    const row = metadata.rows[0]
    assert(
      row?.definer === true &&
        String(row?.config).includes('search_path=""') &&
        ["hivorr_migrator", "postgres"].includes(row?.owner),
      `${fn} is security definer with pinned search_path and approved owner`,
    )
  }
  for (const fn of [
    "finance.queue_deposit_review(uuid, text, text, text, text)",
    "identity.set_kyc_upgrade_hold(uuid)",
  ]) {
    const grant = await testClient.query(
      "select has_function_privilege('hivorr_worker', $1, 'execute') as allowed",
      [fn],
    )
    assert(grant.rows[0]?.allowed === true, `worker can execute ${fn}`)
  }
  const expectedWorkerPolicies = [
    "accounts_worker_select",
    "limits_worker_select",
    "provider_references_worker_select",
    "provider_references_worker_insert",
    "provider_references_worker_update",
    "ledger_accounts_worker_select",
    "journal_entries_worker_select",
    "postings_worker_select",
  ]
  const workerPolicyCount = await testClient.query(
    `select count(distinct policyname)::int as count
       from pg_policies
      where policyname = any($1::text[])
        and 'hivorr_worker' = any(roles)`,
    [expectedWorkerPolicies],
  )
  assert(
    Number(workerPolicyCount.rows[0]?.count) === expectedWorkerPolicies.length,
    "worker least-privilege RLS policies cover the deposit posting tables",
  )

  await testClient.query("begin")
  await testClient.query("set local role hivorr_api")
  const webhookRaw = Buffer.from('{"event":"charge.success","probe":true}')
  const webhookDigest = "a".repeat(64)
  const webhookKey = `probe-webhook-${Date.now()}`
  const webhookEnqueued = await testClient.query(
    `select event_id, duplicate
       from finance.enqueue_webhook_event($1, $2, $3, $4)`,
    ["paystack", webhookKey, webhookRaw, webhookDigest],
  )
  const webhookEventId = webhookEnqueued.rows[0]?.event_id
  assert(
    Boolean(webhookEventId) && webhookEnqueued.rows[0]?.duplicate === false,
    "the API enqueues a raw webhook event once",
  )
  const webhookDuplicate = await testClient.query(
    `select event_id, duplicate
       from finance.enqueue_webhook_event($1, $2, $3, $4)`,
    ["paystack", webhookKey, webhookRaw, webhookDigest],
  )
  assert(
    webhookDuplicate.rows[0]?.event_id === webhookEventId &&
      webhookDuplicate.rows[0]?.duplicate === true,
    "a duplicate webhook delivery returns the existing event without a second row",
  )
  await testClient.query("reset role")
  const webhookCount = await testClient.query(
    "select count(*)::int as count from finance.webhook_inbox_events where provider = 'paystack' and event_key = $1",
    [webhookKey],
  )
  assert(
    Number(webhookCount.rows[0]?.count) === 1,
    "duplicate delivery persists exactly one inbox row",
  )
  await testClient.query("set local role hivorr_api")
  await expectDbSqlState(
    "select * from finance.enqueue_webhook_event('Bad Provider', $1, $2, $3)",
    ["probe-bad-provider", webhookRaw, webhookDigest],
    "22023",
    "an invalid webhook provider is rejected",
  )
  await expectDbSqlState(
    "select * from finance.enqueue_webhook_event('paystack', $1, $2, $3)",
    ["probe-oversized", Buffer.alloc(1_048_577), webhookDigest],
    "22023",
    "an oversized webhook body is rejected",
  )
  await expectDbSqlState(
    "select * from finance.enqueue_webhook_event('paystack', $1, $2, $3)",
    ["", webhookRaw, webhookDigest],
    "22023",
    "an empty webhook event key is rejected",
  )
  await expectDbSqlState(
    "select * from finance.enqueue_webhook_event('paystack', $1, $2, $3)",
    ["probe-empty-body", Buffer.alloc(0), webhookDigest],
    "22023",
    "an empty webhook body is rejected",
  )
  await expectDbSqlState(
    "select * from finance.enqueue_webhook_event('paystack', $1, $2, $3)",
    ["probe-bad-digest", webhookRaw, "not-a-digest"],
    "22023",
    "an invalid webhook payload digest is rejected",
  )
  await expectDbSqlState(
    "select count(*) from finance.webhook_inbox_events",
    [],
    "42501",
    "the API role cannot read webhook inbox rows directly",
  )
  await expectDbSqlState(
    "select * from finance.claim_webhook_events(10, 60000, 'probe-worker')",
    [],
    "42501",
    "the API role cannot claim webhook inbox events",
  )
  await expectDbSqlState(
    "select count(*) from finance.resolve_collection_account('0000000000')",
    [],
    "42501",
    "the API role cannot execute the worker collection lookup",
  )
  await testClient.query("reset role")

  await testClient.query("set local role hivorr_worker")
  await expectDbSqlState(
    "select * from finance.enqueue_webhook_event('paystack', 'probe-worker', $1, $2)",
    [webhookRaw, webhookDigest],
    "42501",
    "the worker role cannot enqueue webhook events",
  )
  await expectDbSqlState(
    "select count(*) from finance.webhook_inbox_events",
    [],
    "42501",
    "the worker role cannot read webhook inbox rows directly",
  )
  await expectDbSqlState(
    "select * from finance.claim_webhook_events(0, 60000, 'probe-worker')",
    [],
    "22023",
    "claim rejects a zero batch limit",
  )
  await expectDbSqlState(
    "select * from finance.claim_webhook_events(10, 500, 'probe-worker')",
    [],
    "22023",
    "claim rejects a lease shorter than one second",
  )
  await expectDbSqlState(
    "select * from finance.claim_webhook_events(101, 60000, 'probe-worker')",
    [],
    "22023",
    "claim rejects an oversized batch limit",
  )
  await expectDbSqlState(
    "select * from finance.claim_webhook_events(10, 3600001, 'probe-worker')",
    [],
    "22023",
    "claim rejects a lease longer than one hour",
  )
  await expectDbSqlState(
    "select * from finance.claim_webhook_events(10, 60000, '')",
    [],
    "22023",
    "claim rejects an empty worker id",
  )
  const webhookPendingHealth = await testClient.query(
    "select pending, processing, oldest_pending_at from finance.webhook_inbox_health()",
  )
  assert(
    Number(webhookPendingHealth.rows[0]?.pending) === 1 &&
      webhookPendingHealth.rows[0]?.oldest_pending_at !== null,
    "health reports pending events and the oldest pending timestamp",
  )
  const webhookClaimed = await testClient.query(
    `select id, provider, event_key, encode(raw_body, 'hex') as raw_hex,
            payload_sha256, attempts
       from finance.claim_webhook_events(10, 60000, 'probe-worker')`,
  )
  assert(
    webhookClaimed.rowCount === 1 &&
      webhookClaimed.rows[0]?.id === webhookEventId &&
      webhookClaimed.rows[0]?.provider === "paystack" &&
      webhookClaimed.rows[0]?.event_key === webhookKey &&
      webhookClaimed.rows[0]?.raw_hex === webhookRaw.toString("hex") &&
      webhookClaimed.rows[0]?.payload_sha256 === webhookDigest &&
      Number(webhookClaimed.rows[0]?.attempts) === 1,
    "the worker claims a due event with exact raw bytes and increments attempts",
  )
  await expectDbSqlState(
    "select finance.complete_webhook_event($1, 'probe-worker', 'processing', 'posted', null)",
    [webhookEventId],
    "22023",
    "completion rejects a non-terminal status",
  )
  const webhookCompleted = await testClient.query(
    "select finance.complete_webhook_event($1, 'probe-worker', 'completed', 'posted', 'charge.success') as ok",
    [webhookEventId],
  )
  assert(webhookCompleted.rows[0]?.ok === true, "the worker completes a processed event")
  const webhookCompletedAgain = await testClient.query(
    "select finance.complete_webhook_event($1, 'probe-worker', 'completed', 'posted', null) as ok",
    [webhookEventId],
  )
  assert(
    webhookCompletedAgain.rows[0]?.ok === false,
    "a stale completion after the status changed does not overwrite it",
  )
  const webhookTerminalRequeue = await testClient.query(
    "select finance.requeue_webhook_event($1) as ok",
    [webhookEventId],
  )
  assert(webhookTerminalRequeue.rows[0]?.ok === true, "the worker requeues a completed event")
  const webhookRequeueAgain = await testClient.query(
    "select finance.requeue_webhook_event($1) as ok",
    [webhookEventId],
  )
  assert(webhookRequeueAgain.rows[0]?.ok === false, "requeue refuses a non-terminal received event")
  await testClient.query("reset role")
  const webhookReplayTrace = await testClient.query(
    `select status, replay_count, replayed_at, last_error
       from finance.webhook_inbox_events where id = $1`,
    [webhookEventId],
  )
  assert(
    webhookReplayTrace.rows[0]?.status === "received" &&
      Number(webhookReplayTrace.rows[0]?.replay_count) === 1 &&
      webhookReplayTrace.rows[0]?.replayed_at !== null &&
      webhookReplayTrace.rows[0]?.last_error === null,
    "requeue records replay trace metadata and clears the prior error",
  )
  await testClient.query("set local role hivorr_worker")
  const webhookHealth = await testClient.query(
    "select pending, processing, ignored, dead_lettered from finance.webhook_inbox_health()",
  )
  assert(
    Number(webhookHealth.rows[0]?.pending) === 1 &&
      Number(webhookHealth.rows[0]?.processing) === 0 &&
      Number(webhookHealth.rows[0]?.ignored) === 0 &&
      Number(webhookHealth.rows[0]?.dead_lettered) === 0,
    "webhook inbox health counts show the requeued event pending",
  )
  const webhookReclaimed = await testClient.query(
    "select id, attempts from finance.claim_webhook_events(10, 60000, 'probe-worker')",
  )
  assert(
    webhookReclaimed.rowCount === 1 &&
      webhookReclaimed.rows[0]?.id === webhookEventId &&
      Number(webhookReclaimed.rows[0]?.attempts) === 1,
    "a requeued event is claimable again with a fresh attempt count",
  )
  const webhookRescheduled = await testClient.query(
    `select finance.reschedule_webhook_event($1, 'probe-worker', clock_timestamp() + interval '1 hour', false, 'temporary failure', 'PROVIDER_UNAVAILABLE') as ok`,
    [webhookEventId],
  )
  assert(webhookRescheduled.rows[0]?.ok === true, "the worker reschedules a transient failure")
  const webhookNotDue = await testClient.query(
    "select count(*)::int as count from finance.claim_webhook_events(10, 60000, 'probe-worker')",
  )
  assert(
    Number(webhookNotDue.rows[0]?.count) === 0,
    "a rescheduled event is not claimed before its available_at time",
  )
  await testClient.query("reset role")
  await testClient.query(
    `update finance.webhook_inbox_events
        set status = 'processing',
            available_at = clock_timestamp(),
            locked_at = clock_timestamp() - interval '2 minutes',
            locked_until = clock_timestamp() - interval '1 minute',
            locked_by = 'old-worker'
      where id = $1`,
    [webhookEventId],
  )
  await testClient.query("set local role hivorr_worker")
  const webhookLeaseReclaimed = await testClient.query(
    "select id, attempts from finance.claim_webhook_events(10, 60000, 'probe-worker-2')",
  )
  assert(
    webhookLeaseReclaimed.rowCount === 1 &&
      webhookLeaseReclaimed.rows[0]?.id === webhookEventId &&
      Number(webhookLeaseReclaimed.rows[0]?.attempts) === 2,
    "an expired processing lease is reclaimable by another worker",
  )
  const webhookLiveLease = await testClient.query(
    "select count(*)::int as count from finance.claim_webhook_events(10, 60000, 'probe-worker-3')",
  )
  assert(
    Number(webhookLiveLease.rows[0]?.count) === 0,
    "a live processing lease is not reclaimed by another worker",
  )
  const webhookStaleComplete = await testClient.query(
    "select finance.complete_webhook_event($1, 'probe-worker', 'completed', 'posted', null) as ok",
    [webhookEventId],
  )
  assert(
    webhookStaleComplete.rows[0]?.ok === false,
    "the original worker cannot complete after its lease was reclaimed",
  )
  const webhookDead = await testClient.query(
    `select finance.reschedule_webhook_event($1, 'probe-worker-2', clock_timestamp(), true, 'permanent failure', 'ProviderRejected') as ok`,
    [webhookEventId],
  )
  assert(webhookDead.rows[0]?.ok === true, "the worker dead-letters a permanent failure")
  const webhookDeadHealth = await testClient.query(
    "select dead_lettered from finance.webhook_inbox_health()",
  )
  assert(
    Number(webhookDeadHealth.rows[0]?.dead_lettered) === 1,
    "health reports dead-lettered webhook events",
  )
  await testClient.query("reset role")
  const webhookRow = await testClient.query(
    "select status, result_code, last_error, processed_at from finance.webhook_inbox_events where id = $1",
    [webhookEventId],
  )
  assert(
    webhookRow.rows[0]?.status === "dead_lettered" &&
      webhookRow.rows[0]?.result_code === "ProviderRejected" &&
      webhookRow.rows[0]?.last_error === "permanent failure" &&
      webhookRow.rows[0]?.processed_at !== null,
    "dead-lettered webhook events retain their terminal state and sanitised error",
  )
  const unknownCollection = await testClient.query(
    "select count(*)::int as count from finance.resolve_collection_account('0000000000')",
  )
  assert(
    Number(unknownCollection.rows[0]?.count) === 0,
    "collection lookup returns no row for an unknown reference",
  )
  await expectDbSqlState(
    "delete from finance.webhook_inbox_events where id = $1",
    [webhookEventId],
    "42501",
    "webhook inbox rows cannot be deleted",
  )
  await expectDbSqlState(
    "update finance.webhook_inbox_events set raw_body = $2 where id = $1",
    [webhookEventId, Buffer.from("tampered")],
    "42501",
    "webhook inbox raw bytes are immutable",
  )
  await expectDbSqlState(
    "truncate table finance.webhook_inbox_events",
    [],
    "42501",
    "webhook inbox table cannot be truncated",
  )
  await testClient.query("rollback")

  // ---- G4-009 EP-02-044 probes: worker RLS/least-privilege negative checks ----
  await testClient.query("begin")
  const probeAccountA = (
    await testClient.query(
      "insert into identity.accounts (legal_name, kyc_tier) values ('Webhook Probe A', 'tier_1') returning id",
    )
  ).rows[0].id
  const probeAccountB = (
    await testClient.query(
      "insert into identity.accounts (legal_name, kyc_tier) values ('Webhook Probe B', 'tier_1') returning id",
    )
  ).rows[0].id
  const probeUserA = (
    await testClient.query(
      "insert into identity.users (account_id, email) values ($1, $2) returning id",
      [probeAccountA, `webhook-probe-a-${Date.now()}@example.test`],
    )
  ).rows[0].id
  const probeUserB = (
    await testClient.query(
      "insert into identity.users (account_id, email) values ($1, $2) returning id",
      [probeAccountB, `webhook-probe-b-${Date.now()}@example.test`],
    )
  ).rows[0].id
  await testClient.query(
    `insert into finance.collection_accounts
       (account_id, owner_user_id, provider, reference, provider_customer_code,
        account_number, account_name, status)
     values
       ($1, $2, 'paystack', $3, 'CUS_PROBE_A', '9999999901', 'Webhook Probe A', 'active'),
       ($4, $5, 'paystack', $6, 'CUS_PROBE_B', '9999999902', 'Webhook Probe B', 'disabled')`,
    [
      probeAccountA,
      probeUserA,
      `probe-col-a-${Date.now()}`,
      probeAccountB,
      probeUserB,
      `probe-col-b-${Date.now()}`,
    ],
  )
  await testClient.query(
    `insert into finance.provider_references
       (account_id, provider, provider_reference, direction, status, amount, currency)
     values
       ($1, 'paystack', $2, 'deposit', 'received', 1, 'NGN'),
       ($3, 'paystack', $4, 'deposit', 'received', 1, 'NGN')`,
    [probeAccountA, `probe-owner-a-${Date.now()}`, probeAccountB, `probe-owner-b-${Date.now()}`],
  )
  await testClient.query(
    `insert into finance.limits
       (tier, limit_type, currency, amount, period, effective_from)
     values ('tier_99', 'deposit', 'NGN', 1000, 'per_transaction', now() - interval '1 day')`,
  )
  await testClient.query(
    `insert into finance.limits
       (account_id, limit_type, currency, amount, period, effective_from)
     values
       ($1, 'deposit', 'NGN', 1000, 'daily', now() - interval '1 day'),
       ($2, 'deposit', 'NGN', 1000, 'daily', now() - interval '1 day')`,
    [probeAccountA, probeAccountB],
  )
  await testClient.query("set local role hivorr_worker")
  await testClient.query("select platform.set_identity_context($1, $2)", [
    probeAccountA,
    probeUserA,
  ])
  const workerAccounts = await testClient.query("select id from identity.accounts order by id")
  assert(
    workerAccounts.rowCount === 1 && workerAccounts.rows[0]?.id === probeAccountA,
    "worker identity context exposes only the current account row",
  )
  const workerReferences = await testClient.query(
    "select account_id from finance.provider_references",
  )
  assert(
    workerReferences.rows.every((row) => row.account_id === probeAccountA) &&
      workerReferences.rowCount === 1,
    "worker identity context exposes only the current account provider references",
  )
  await expectDbSqlState(
    "update finance.provider_references set amount = 2 where account_id = $1",
    [probeAccountA],
    "42501",
    "worker cannot update immutable provider reference amount",
  )
  await expectDbSqlState(
    `insert into finance.provider_references
       (account_id, provider, provider_reference, direction, status, amount, currency)
     values ($1, 'paystack', $2, 'deposit', 'received', 1, 'NGN')`,
    [probeAccountB, `probe-cross-account-${Date.now()}`],
    "42501",
    "worker cannot insert a provider reference for another account",
  )
  await expectDbSqlState(
    "select identity.set_kyc_upgrade_hold($1)",
    [probeAccountB],
    "42501",
    "worker cannot place a hold on another account",
  )
  await testClient.query("select identity.set_kyc_upgrade_hold($1)", [probeAccountA])
  const workerLimits = await testClient.query("select account_id from finance.limits")
  assert(
    workerLimits.rows.some((row) => row.account_id === probeAccountA) &&
      workerLimits.rows.every((row) => row.account_id !== probeAccountB),
    "worker identity context exposes tier and own limits but not another account override",
  )
  await testClient.query("reset role")
  const collectionByNumber = await testClient.query(
    "select account_id from finance.resolve_collection_account('9999999901')",
  )
  assert(
    collectionByNumber.rows[0]?.account_id === probeAccountA,
    "active collection account resolves by account number",
  )
  const collectionByCode = await testClient.query(
    "select account_id from finance.resolve_collection_account('CUS_PROBE_A')",
  )
  assert(
    collectionByCode.rows[0]?.account_id === probeAccountA,
    "active collection account resolves by provider customer code",
  )
  const disabledCollection = await testClient.query(
    "select count(*)::int as count from finance.resolve_collection_account('9999999902')",
  )
  assert(
    Number(disabledCollection.rows[0]?.count) === 0,
    "disabled collection account does not resolve",
  )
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
    thread_participants: ["SELECT", "INSERT", "DELETE"],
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
      assert(
        grant.rows[0].allowed === (role === "hivorr_worker"),
        `${role} ${role === "hivorr_worker" ? "may" : "cannot"} execute ${fn}`,
      )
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
    "messaging.claim_commerce_thread(text, uuid, uuid)",
    "messaging.sync_commerce_thread_participants(uuid)",
    "messaging.sync_commerce_message_participants(uuid)",
    "messaging.commerce_threads_for_current_account()",
    "logistics.delivery_messaging_context(uuid)",
  ]) {
    const apiGrant = await testClient.query(
      "select has_function_privilege('hivorr_api', $1, 'execute') as allowed",
      [fn],
    )
    assert(apiGrant.rows[0].allowed === true, `api may execute ${fn}`)
    for (const role of ["public", "hivorr_readonly"]) {
      const denied = await testClient.query(
        "select has_function_privilege($1, $2, 'execute') as allowed",
        [role, fn],
      )
      assert(denied.rows[0].allowed === false, `${role} cannot execute ${fn}`)
    }
  }
  for (const fn of [
    "private.messaging_context_participants(text, uuid)",
    "private.messaging_sync_commerce_thread(uuid)",
  ]) {
    for (const role of ["public", "hivorr_api", "hivorr_readonly"]) {
      const denied = await testClient.query(
        "select has_function_privilege($1, $2, 'execute') as allowed",
        [role, fn],
      )
      assert(denied.rows[0].allowed === false, `${role} cannot execute ${fn} directly`)
    }
  }
  for (const fn of [
    "identity.notification_contact(uuid)",
    "messaging.notification_template(text, text)",
    "messaging.notification_template_version(text, integer, text)",
    "messaging.notification_by_event_recipient(uuid, uuid)",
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
  const financePartyLookup = await testClient.query(
    "select has_function_privilege('hivorr_api', 'finance.split_settlement_notification_parties(uuid)', 'execute') as allowed",
  )
  assert(
    financePartyLookup.rows[0].allowed === true,
    "api may execute the narrow split-settlement notification party lookup",
  )
  for (const role of ["public", "hivorr_readonly", "hivorr_worker"]) {
    const denied = await testClient.query(
      "select has_function_privilege($1, 'finance.split_settlement_notification_parties(uuid)', 'execute') as allowed",
      [role],
    )
    assert(
      denied.rows[0].allowed === false,
      `${role} cannot execute the split-settlement notification party lookup`,
    )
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

  await testClient.query("reset role")
  await testClient.query("set role hivorr_worker")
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
  await testClient.query("reset role")
  await testClient.query("set role hivorr_api")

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

  // ---- Commerce context messaging constraints and RLS (EP-04-042) ----
  await testClient.query("begin")
  const commerceFourth = await testClient.query(
    "insert into identity.accounts (legal_name) values ('Commerce Fourth') returning id",
  )
  const commerceFourthId = commerceFourth.rows[0].id
  const commerceFourthUser = await testClient.query(
    "insert into identity.users (account_id, email) values ($1, 'commerce-fourth@example.test') returning id",
    [commerceFourthId],
  )
  const commerceFourthUserId = commerceFourthUser.rows[0].id
  await testClient.query("set role hivorr_api")
  await testClient.query("select platform.set_identity_context($1, $2)", [
    svcClientId,
    svcClientUserId,
  ])
  const commerceThread = await testClient.query(
    `insert into messaging.threads (context_type, context_id, created_by_account_id)
     values ('order', $1, $2)
     returning id`,
    ["01900000-0000-7000-8000-0000000000a1", svcClientId],
  )
  const commerceThreadId = commerceThread.rows[0].id
  await testClient.query(
    `insert into messaging.thread_participants (thread_id, account_id)
     values ($1, $2), ($1, $3), ($1, $4)`,
    [commerceThreadId, svcClientId, svcProfessionalId, svcOutsiderId],
  )
  await testClient.query("set constraints all immediate")
  const commerceParticipants = await testClient.query(
    "select count(*)::int as count from messaging.thread_participants where thread_id = $1",
    [commerceThreadId],
  )
  assert(
    commerceParticipants.rows[0].count === 3,
    "a commerce context thread accepts three derived participants",
  )
  let fourthParticipantRejected = false
  await testClient.query("savepoint commerce_participant_guard")
  try {
    await testClient.query(
      "insert into messaging.thread_participants (thread_id, account_id) values ($1, $2)",
      [commerceThreadId, commerceFourthId],
    )
  } catch (error) {
    fourthParticipantRejected = error?.code === "23514"
    await testClient.query("rollback to savepoint commerce_participant_guard")
  }
  assert(fourthParticipantRejected, "a commerce context thread refuses a fourth participant")
  let unknownContextRejected = false
  await testClient.query("savepoint commerce_context_guard")
  try {
    await testClient.query(
      `insert into messaging.threads (context_type, context_id, created_by_account_id)
       values ('cart', $1, $2)`,
      ["01900000-0000-7000-8000-0000000000a2", svcClientId],
    )
  } catch (error) {
    unknownContextRejected = error?.code === "23514"
    await testClient.query("rollback to savepoint commerce_context_guard")
  }
  assert(unknownContextRejected, "only approved messaging contexts are stored")
  const commerceMessage = await testClient.query(
    `insert into messaging.messages (thread_id, sender_account_id, body)
     values ($1, $2, 'Commerce context probe')
     returning id`,
    [commerceThreadId, svcClientId],
  )
  const commerceMessageId = commerceMessage.rows[0].id
  await testClient.query("select platform.set_identity_context($1, $2)", [
    svcOutsiderId,
    svcOutsiderUserId,
  ])
  const commerceParticipantRead = await testClient.query(
    "select count(*)::int as count from messaging.messages where id = $1",
    [commerceMessageId],
  )
  assert(
    commerceParticipantRead.rows[0].count === 1,
    "a third commerce participant reads the thread message",
  )
  const commerceNoContextSync = await testClient.query(
    `select count(*)::int as count
       from messaging.sync_commerce_thread_participants($1::uuid)`,
    [commerceThreadId],
  )
  assert(
    commerceNoContextSync.rows[0].count === 0,
    "commerce participant sync exposes no thread when the owning context is absent",
  )
  await testClient.query("select platform.set_identity_context($1, $2)", [
    commerceFourthId,
    commerceFourthUserId,
  ])
  const commerceOutsiderThread = await testClient.query(
    "select count(*)::int as count from messaging.threads where id = $1",
    [commerceThreadId],
  )
  assert(
    commerceOutsiderThread.rows[0].count === 0,
    "rls hides a commerce thread from a non-participant",
  )
  const commerceOutsiderMessages = await testClient.query(
    "select count(*)::int as count from messaging.messages where thread_id = $1",
    [commerceThreadId],
  )
  assert(
    commerceOutsiderMessages.rows[0].count === 0,
    "rls hides commerce messages from a non-participant",
  )
  let commerceOutsiderSendRejected = false
  await testClient.query("savepoint commerce_outsider_guard")
  try {
    await testClient.query(
      `insert into messaging.messages (thread_id, sender_account_id, body)
       values ($1, $2, 'Forged commerce message')`,
      [commerceThreadId, commerceFourthId],
    )
  } catch (error) {
    commerceOutsiderSendRejected = error?.code === "42501" || error?.code === "23514"
    await testClient.query("rollback to savepoint commerce_outsider_guard")
  }
  assert(
    commerceOutsiderSendRejected,
    "rls and triggers refuse a commerce message from a non-participant",
  )
  await testClient.query("reset role")
  await testClient.query("rollback")

  // ---- Notification templates, delivery attempts and owner-only RLS (EP-03-041, EP-04-043) ----
  const notificationTemplateCount = await testClient.query(
    "select count(*)::int as count, count(distinct key)::int as keys from messaging.notification_templates where version = 1",
  )
  assert(
    notificationTemplateCount.rows[0].count === 159,
    "v1 notification templates are seeded for 53 event types and 3 channels",
  )
  assert(
    notificationTemplateCount.rows[0].keys === 53,
    "every notification event type has a template",
  )
  const notificationTemplateCoverage = await testClient.query(
    `select count(*)::int as keys
       from (
         select key
           from messaging.notification_templates
          where version = 1
          group by key
         having count(*) = 3
            and array_agg(channel order by channel) = array['email', 'in_app', 'sms']::text[]
       ) complete`,
  )
  assert(
    notificationTemplateCoverage.rows[0].keys === 53,
    "every v1 notification event type has in_app, email and sms templates",
  )
  const commerceNotificationKeys = await testClient.query(
    `select count(*)::int as count
       from messaging.notification_templates
      where version = 1
        and key in (
          'market.order_placed', 'market.order_paid', 'market.order_accepted',
          'market.order_ready_for_dispatch', 'market.order_dispatched', 'market.order_delivered',
          'market.order_completed', 'market.order_cancelled', 'market.invoice_issued',
          'errand.draft_created', 'errand.draft_updated', 'errand.submitted', 'errand.assigned',
          'errand.progressed', 'errand.delivered', 'errand.cancelled', 'errand.completed',
          'logistics.dispatch_offered', 'logistics.assignment_accepted',
          'logistics.assignment_started', 'logistics.assignment_completed',
          'logistics.assignment_cancelled', 'logistics.assignment_expired',
          'logistics.delivery_progressed', 'logistics.delivery_completed',
          'escrow.split_funded', 'escrow.split_released', 'escrow.split_funding_denied',
          'escrow.split_release_denied', 'escrow.split_refund_requested',
          'escrow.split_refund_rejected', 'escrow.split_refunded', 'escrow.split_reversed',
          'commerce.rating_submitted', 'commerce.rating_revealed',
          'commerce.rating_response_posted', 'commerce.rating_moderated'
        )`,
  )
  assert(
    commerceNotificationKeys.rows[0].count === 111,
    "EP-04 commerce notification templates cover 37 event types across 3 channels",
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
  const existingNotification = await testClient.query(
    `select id, template_key, template_version, title
       from messaging.notification_by_event_recipient($1, $2)`,
    [notificationEventId, svcClientId],
  )
  assert(
    existingNotification.rows[0]?.id === notificationId &&
      existingNotification.rows[0]?.template_version === 1 &&
      existingNotification.rows[0]?.title === "Deliverable submitted",
    "worker lookup returns the pinned existing notification for replay",
  )
  const commerceTemplate = await testClient.query(
    `select subject, body_template
       from messaging.notification_template_version('market.order_placed', 1, 'in_app')`,
  )
  assert(
    commerceTemplate.rows[0]?.subject === "Order placed",
    "worker pinned template lookup returns the EP-04 v1 template",
  )
  const commerceNotification = await testClient.query(
    `select id, event_type, template_key, template_version, created
       from messaging.ingest_notification($1, 'market.order_placed', $2, 'market.order_placed', 1, $3, $4)`,
    [
      "01900000-0000-7000-8000-0000000000d3",
      svcProfessionalId,
      commerceTemplate.rows[0].subject,
      commerceTemplate.rows[0].body_template,
    ],
  )
  assert(
    commerceNotification.rows[0]?.event_type === "market.order_placed" &&
      commerceNotification.rows[0]?.template_version === 1 &&
      commerceNotification.rows[0]?.created === true,
    "worker ingestion accepts an EP-04 notification event type",
  )
  const missingPinnedTemplate = await testClient.query(
    `select version
       from messaging.notification_template_version('market.order_placed', 99, 'in_app')`,
  )
  assert(
    missingPinnedTemplate.rows.length === 0,
    "pinned template lookup returns no row for a missing version",
  )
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
  await testClient.query("set role hivorr_worker")
  const pinnedTemplate = await testClient.query(
    "select version, body_template from messaging.notification_template_version('milestone.submitted', 1, 'in_app')",
  )
  assert(
    pinnedTemplate.rows[0]?.version === 1 &&
      pinnedTemplate.rows[0]?.body_template ===
        "A deliverable has been submitted for your review. Open Hivorr to review it.",
    "pinned template lookup keeps version 1 after version 2 is published",
  )
  await testClient.query("reset role")

  let unknownNotificationEventRejected = false
  await testClient.query("savepoint notification_event_type_guard")
  try {
    await testClient.query(
      `insert into messaging.notifications
         (event_id, event_type, recipient_account_id, template_key, template_version, title, body)
       values ($1, 'market.order_unknown', $2, 'market.order_unknown', 1, 'Forged', 'Forged')`,
      ["01900000-0000-7000-8000-0000000000d4", svcClientId],
    )
  } catch (error) {
    unknownNotificationEventRejected = error?.code === "23514"
    await testClient.query("rollback to savepoint notification_event_type_guard")
  }
  assert(
    unknownNotificationEventRejected,
    "notification event_type constraint rejects an undeclared event type",
  )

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

  // ---- Local Market commerce schema, constraints and RLS (EP-04-010) ----
  const marketTables = await testClient.query(
    "select tablename from pg_tables where schemaname = 'market' order by tablename",
  )
  const marketTableNames = marketTables.rows.map((row) => row.tablename)
  const expectedMarketTables = [
    "cart_items",
    "carts",
    "delivery_fee_configurations",
    "fulfilments",
    "inventory",
    "inventory_movements",
    "invoices",
    "order_events",
    "order_items",
    "order_rating_responses",
    "order_ratings",
    "orders",
    "product_media",
    "product_media_uploads",
    "products",
    "seller_commission_configurations",
    "store_pickup_locations",
    "stores",
  ]
  assert(
    JSON.stringify(marketTableNames) === JSON.stringify(expectedMarketTables),
    "the market schema has exactly the eighteen commerce tables",
  )

  const marketRls = await testClient.query(
    `select c.relname, c.relrowsecurity as enabled, c.relforcerowsecurity as forced
       from pg_class c
      where c.relnamespace = 'market'::regnamespace and c.relkind = 'r'`,
  )
  const marketRlsByTable = new Map(marketRls.rows.map((row) => [row.relname, row]))
  for (const table of expectedMarketTables) {
    const row = marketRlsByTable.get(table)
    assert(row?.enabled === true, `market.${table} enables row level security`)
    assert(row?.forced === true, `market.${table} forces row level security`)
  }

  const marketComments = await testClient.query(
    `select c.relname, obj_description(c.oid, 'pg_class') as comment
       from pg_class c
      where c.relnamespace = 'market'::regnamespace and c.relkind = 'r'`,
  )
  for (const row of marketComments.rows) {
    assert(
      typeof row.comment === "string" && row.comment.trim().length > 0,
      `market.${row.relname} has a table comment`,
    )
  }

  const expectedMarketPolicies = {
    stores: ["SELECT", "INSERT", "UPDATE"],
    store_pickup_locations: ["SELECT", "INSERT", "UPDATE"],
    products: ["SELECT", "INSERT", "UPDATE"],
    product_media: ["SELECT", "INSERT", "UPDATE"],
    product_media_uploads: ["SELECT", "INSERT"],
    delivery_fee_configurations: ["SELECT"],
    seller_commission_configurations: ["SELECT"],
    inventory: ["SELECT", "INSERT", "UPDATE"],
    inventory_movements: ["SELECT", "INSERT"],
    carts: ["SELECT", "INSERT", "UPDATE"],
    cart_items: ["SELECT", "INSERT", "UPDATE", "DELETE"],
    orders: ["SELECT", "INSERT", "UPDATE"],
    order_items: ["SELECT", "INSERT"],
    fulfilments: ["SELECT", "INSERT", "UPDATE"],
    order_events: ["SELECT", "INSERT"],
    invoices: ["SELECT", "INSERT"],
    order_rating_responses: ["SELECT", "INSERT"],
    order_ratings: ["SELECT", "INSERT"],
  }
  const marketPolicyRows = await testClient.query(
    "select tablename, cmd from pg_policies where schemaname = 'market' and policyname not like '%_definer_%' order by tablename, cmd",
  )
  const marketPoliciesByTable = new Map()
  for (const row of marketPolicyRows.rows) {
    const commands = marketPoliciesByTable.get(row.tablename) ?? []
    commands.push(row.cmd)
    marketPoliciesByTable.set(row.tablename, commands)
  }
  for (const [table, commands] of Object.entries(expectedMarketPolicies)) {
    assert(
      JSON.stringify(marketPoliciesByTable.get(table) ?? []) ===
        JSON.stringify([...commands].sort()),
      `market.${table} has one policy per permitted operation`,
    )
  }
  const marketDefinerPolicies = await testClient.query(
    "select count(*)::int as count from pg_policies where schemaname = 'market' and policyname like '%_definer_%'",
  )
  assert(
    marketDefinerPolicies.rows[0].count === 17,
    "market has narrow definer read/write policies for the pool read model, dispatch assignment, seller fulfilment, delivery completion linkage, fee configuration writes, commerce ratings and cart-scoped pickup read",
  )
  const pickupDefinerPolicy = await testClient.query(
    `select roles::text[] as roles, cmd, qual
       from pg_policies
      where schemaname = 'market'
        and tablename = 'store_pickup_locations'
        and policyname = 'store_pickup_locations_definer_select'`,
  )
  assert(
    pickupDefinerPolicy.rowCount === 1 &&
      pickupDefinerPolicy.rows[0].cmd === "SELECT" &&
      pickupDefinerPolicy.rows[0].roles.includes("hivorr_migrator") &&
      pickupDefinerPolicy.rows[0].roles.includes("postgres"),
    "store pickup definer select policy lets the security-definer function read under the production migrator role",
  )

  const marketForeignKeys = await testClient.query(
    `select c.conname, c.confdeltype, n.nspname as target_schema, rt.relname as target_table
       from pg_constraint c
       join pg_class t on t.oid = c.conrelid
       join pg_namespace tn on tn.oid = t.relnamespace
       join pg_class rt on rt.oid = c.confrelid
       join pg_namespace n on n.oid = rt.relnamespace
      where tn.nspname = 'market' and c.contype = 'f'`,
  )
  assert(marketForeignKeys.rowCount > 0, "market tables declare foreign keys")
  for (const row of marketForeignKeys.rows) {
    assert(
      ["identity", "profile", "market"].includes(row.target_schema),
      `market FK ${row.conname} targets an approved identifier schema (${row.target_schema}.${row.target_table})`,
    )
    assert(row.confdeltype === "r", `market FK ${row.conname} uses on delete restrict`)
  }

  const marketIndexes = await testClient.query(
    "select indexname, indexdef from pg_indexes where schemaname = 'market'",
  )
  const marketIndexMap = new Map(marketIndexes.rows.map((row) => [row.indexname, row.indexdef]))
  for (const index of [
    "carts_one_active_per_buyer_idx",
    "fulfilments_one_active_per_order_idx",
    "products_store_sku_idx",
    "orders_cart_idx",
    "orders_buyer_idx",
    "orders_seller_idx",
    "order_events_order_idx",
    "inventory_movements_product_idx",
    "inventory_movements_order_idx",
    "inventory_movements_store_idx",
  ]) {
    assert(marketIndexMap.has(index), `market index ${index} exists`)
  }
  assert(
    /where.*status.*ACTIVE/i.test(marketIndexMap.get("carts_one_active_per_buyer_idx") ?? ""),
    "carts enforce one active cart per buyer",
  )
  assert(
    /where.*status.*PENDING.*ACCEPTED.*READY_FOR_DISPATCH.*DISPATCHED/i.test(
      marketIndexMap.get("fulfilments_one_active_per_order_idx") ?? "",
    ),
    "fulfilments enforce one active fulfilment per order",
  )

  const marketTriggers = await testClient.query(
    `select tgname from pg_trigger
      where tgrelid in (
        select c.oid from pg_class c
         where c.relnamespace = 'market'::regnamespace and c.relkind = 'r'
      ) and not tgisinternal`,
  )
  const marketTriggerNames = new Set(marketTriggers.rows.map((row) => row.tgname))
  for (const trigger of [
    "stores_validate",
    "products_validate",
    "product_media_validate",
    "product_media_upload_guard",
    "inventory_validate",
    "cart_items_validate",
    "orders_validate",
    "orders_status_transition",
    "orders_items_total_check",
    "order_items_validate",
    "order_items_total_check",
    "order_items_append_only",
    "order_events_append_only",
    "invoices_append_only",
    "orders_invoice_reference_immutable",
    "inventory_movements_validate",
    "inventory_movements_append_only",
    "order_ratings_validate",
    "fulfilments_validate",
    "fulfilments_status_transition",
    "invoices_validate",
    "stores_retain",
    "products_retain",
    "product_media_retain",
    "inventory_retain",
    "carts_retain",
    "orders_retain",
    "fulfilments_retain",
    "order_ratings_retain",
  ]) {
    assert(marketTriggerNames.has(trigger), `market trigger ${trigger} exists`)
  }

  const marketTablePrivileges = await testClient.query(
    `select t.table_name,
            has_table_privilege('hivorr_api', 'market.' || t.table_name, 'select') as api_select,
            has_table_privilege('hivorr_api', 'market.' || t.table_name, 'insert') as api_insert,
            has_table_privilege('hivorr_api', 'market.' || t.table_name, 'update') as api_update,
            has_table_privilege('hivorr_api', 'market.' || t.table_name, 'delete') as api_delete,
            has_table_privilege('hivorr_api', 'market.' || t.table_name, 'truncate') as api_truncate,
            has_table_privilege('hivorr_readonly', 'market.' || t.table_name, 'select') as readonly_select,
            has_table_privilege('hivorr_readonly', 'market.' || t.table_name, 'insert') as readonly_insert,
            has_table_privilege('hivorr_readonly', 'market.' || t.table_name, 'update') as readonly_update,
            has_table_privilege('hivorr_readonly', 'market.' || t.table_name, 'delete') as readonly_delete
       from information_schema.tables t
      where t.table_schema = 'market' and t.table_type = 'BASE TABLE'`,
  )
  const marketPrivilegesByTable = new Map(
    marketTablePrivileges.rows.map((row) => [row.table_name, row]),
  )
  for (const table of expectedMarketTables) {
    const privileges = marketPrivilegesByTable.get(table)
    assert(privileges?.api_select === true, `api may select market.${table}`)
    assert(privileges?.api_insert === false, `api insert on market.${table} is column-scoped only`)
    assert(privileges?.api_update === false, `api update on market.${table} is column-scoped only`)
    assert(
      privileges?.api_delete === (table === "cart_items"),
      `api delete on market.${table} is ${table === "cart_items"}`,
    )
    assert(privileges?.api_truncate === false, `api cannot truncate market.${table}`)
    assert(
      privileges?.readonly_select ===
        [
          "stores",
          "products",
          "product_media",
          "inventory",
          "delivery_fee_configurations",
          "seller_commission_configurations",
        ].includes(table),
      `readonly select on market.${table} follows the narrow allowlist`,
    )
    assert(privileges?.readonly_insert === false, `readonly cannot insert market.${table}`)
    assert(privileges?.readonly_update === false, `readonly cannot update market.${table}`)
    assert(privileges?.readonly_delete === false, `readonly cannot delete market.${table}`)
  }
  const pickupFunction = await testClient.query(
    `select p.prosecdef as security_definer,
            p.proconfig as config,
            pg_get_function_result(p.oid) as result
       from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'market' and p.proname = 'store_pickup_address'`,
  )
  assert(
    pickupFunction.rowCount === 1 &&
      pickupFunction.rows[0].security_definer === true &&
      Array.isArray(pickupFunction.rows[0].config) &&
      pickupFunction.rows[0].config.some((entry) => String(entry).startsWith("search_path=")) &&
      /address_line1.*city.*state.*country/.test(pickupFunction.rows[0].result) &&
      !/address_line2|postal_code/.test(pickupFunction.rows[0].result),
    "store_pickup_address is security definer with pinned search_path and only minimal pickup fields",
  )
  for (const [role, expected] of [
    ["hivorr_readonly", false],
    ["hivorr_worker", false],
    ["hivorr_api", true],
  ]) {
    const result = await testClient.query(
      `select has_function_privilege($1, 'market.store_pickup_address(uuid)', 'execute') as allowed`,
      [role],
    )
    assert(
      result.rows[0].allowed === expected,
      `${role} store_pickup_address execute privilege is ${expected}`,
    )
  }
  for (const [column, privilege, expected] of [
    ["address_line1", "insert", true],
    ["city", "insert", true],
    ["store_id", "insert", true],
    ["created_at", "insert", false],
    ["address_line1", "update", true],
    ["store_id", "update", false],
    ["created_at", "update", false],
  ]) {
    const result = await testClient.query(
      `select has_column_privilege('hivorr_api', 'market.store_pickup_locations', $1, $2) as allowed`,
      [column, privilege],
    )
    assert(
      result.rows[0].allowed === expected,
      `hivorr_api ${privilege} on store_pickup_locations.${column} is ${expected}`,
    )
  }
  for (const privilege of ["insert", "update", "delete", "truncate"]) {
    const result = await testClient.query(
      `select has_table_privilege('hivorr_api', 'market.store_pickup_locations', $1) as allowed`,
      [privilege],
    )
    assert(
      result.rows[0].allowed === false,
      `hivorr_api table-level ${privilege} on store_pickup_locations is false (column-scoped or absent)`,
    )
  }
  const pickupReadonly = await testClient.query(
    "select has_table_privilege('hivorr_readonly', 'market.store_pickup_locations', 'select') as allowed",
  )
  assert(pickupReadonly.rows[0].allowed === false, "readonly role has no pickup-location access")
  const readonlyMarketSchema = await testClient.query(
    "select has_schema_privilege('hivorr_readonly', 'market', 'usage') as allowed",
  )
  assert(
    readonlyMarketSchema.rows[0].allowed === true,
    "readonly role has usage on the market schema",
  )

  const marketColumnPrivileges = [
    ["stores", "owner_account_id", "insert", true],
    ["stores", "business_id", "insert", true],
    ["stores", "name", "insert", true],
    ["stores", "status", "insert", false],
    ["stores", "id", "insert", false],
    ["stores", "name", "update", true],
    ["stores", "status", "update", true],
    ["stores", "owner_account_id", "update", false],
    ["stores", "business_id", "update", false],
    ["products", "store_id", "insert", true],
    ["products", "title", "insert", true],
    ["products", "price_amount", "insert", true],
    ["products", "currency", "insert", true],
    ["products", "weight_kg", "insert", true],
    ["products", "status", "insert", false],
    ["products", "seller_account_id", "insert", false],
    ["products", "published_at", "insert", false],
    ["products", "title", "update", true],
    ["products", "price_amount", "update", true],
    ["products", "status", "update", true],
    ["products", "seller_account_id", "update", false],
    ["products", "store_id", "update", false],
    ["products", "published_at", "update", false],
    ["product_media", "product_id", "insert", true],
    ["product_media", "media_key", "insert", true],
    ["product_media", "content_type", "insert", true],
    ["product_media", "size_bytes", "insert", true],
    ["product_media", "position", "insert", true],
    ["product_media", "store_id", "insert", false],
    ["product_media", "id", "insert", false],
    ["product_media", "position", "update", true],
    ["product_media", "media_key", "update", false],
    ["product_media", "store_id", "update", false],
    ["product_media_uploads", "owner_account_id", "insert", true],
    ["product_media_uploads", "media_key", "insert", true],
    ["product_media_uploads", "content_type", "insert", true],
    ["product_media_uploads", "size_bytes", "insert", true],
    ["product_media_uploads", "id", "insert", false],
    ["product_media_uploads", "created_at", "insert", false],
    ["product_media_uploads", "media_key", "update", false],
    ["delivery_fee_configurations", "base_fee", "insert", false],
    ["delivery_fee_configurations", "base_fee", "update", false],
    ["seller_commission_configurations", "seller_commission_bps", "insert", false],
    ["seller_commission_configurations", "seller_commission_bps", "update", false],
    ["inventory", "product_id", "insert", true],
    ["inventory", "available_quantity", "insert", true],
    ["inventory", "store_id", "insert", false],
    ["inventory", "reserved_quantity", "insert", false],
    ["inventory", "available_quantity", "update", true],
    ["inventory", "reserved_quantity", "update", true],
    ["inventory", "store_id", "update", false],
    ["inventory", "product_id", "update", false],
    ["carts", "buyer_account_id", "insert", true],
    ["carts", "status", "insert", false],
    ["carts", "store_id", "insert", false],
    ["carts", "store_id", "update", true],
    ["carts", "status", "update", true],
    ["carts", "buyer_account_id", "update", false],
    ["cart_items", "cart_id", "insert", true],
    ["cart_items", "product_id", "insert", true],
    ["cart_items", "quantity", "insert", true],
    ["cart_items", "store_id", "insert", false],
    ["cart_items", "unit_price_amount", "insert", false],
    ["cart_items", "currency", "insert", false],
    ["cart_items", "quantity", "update", true],
    ["cart_items", "unit_price_amount", "update", false],
    ["cart_items", "store_id", "update", false],
    ["cart_items", "product_id", "update", false],
    ["orders", "buyer_account_id", "insert", true],
    ["orders", "store_id", "insert", true],
    ["orders", "rider_account_id", "insert", true],
    ["orders", "cart_id", "insert", true],
    ["orders", "item_subtotal", "insert", true],
    ["orders", "delivery_fee", "insert", true],
    ["orders", "buyer_payment", "insert", true],
    ["orders", "currency", "insert", true],
    ["orders", "delivery_address", "insert", true],
    ["orders", "invoice_reference", "insert", true],
    ["orders", "seller_account_id", "insert", false],
    ["orders", "status", "insert", false],
    ["orders", "placed_at", "insert", false],
    ["orders", "rider_account_id", "update", true],
    ["orders", "status", "update", true],
    ["orders", "invoice_reference", "update", true],
    ["orders", "buyer_payment", "update", false],
    ["orders", "item_subtotal", "update", false],
    ["orders", "delivery_address", "update", false],
    ["orders", "buyer_account_id", "update", false],
    ["orders", "seller_account_id", "update", false],
    ["orders", "paid_at", "update", false],
    ["orders", "dispatched_at", "update", false],
    ["order_items", "order_id", "insert", true],
    ["order_items", "product_id", "insert", true],
    ["order_items", "quantity", "insert", true],
    ["order_items", "store_id", "insert", false],
    ["order_items", "product_title", "insert", false],
    ["order_items", "unit_price_amount", "insert", false],
    ["order_items", "line_subtotal", "insert", false],
    ["order_items", "currency", "insert", false],
    ["order_items", "quantity", "update", false],
    ["fulfilments", "order_id", "insert", true],
    ["fulfilments", "store_id", "insert", false],
    ["fulfilments", "status", "insert", false],
    ["fulfilments", "accepted_at", "insert", false],
    ["fulfilments", "status", "update", true],
    ["fulfilments", "delivered_at", "update", false],
    ["fulfilments", "cancelled_at", "update", false],
    ["fulfilments", "store_id", "update", false],
    ["fulfilments", "order_id", "update", false],
    ["order_events", "order_id", "insert", true],
    ["order_events", "status", "insert", true],
    ["order_events", "summary", "insert", true],
    ["order_events", "actor_account_id", "insert", true],
    ["order_events", "id", "insert", false],
    ["order_events", "occurred_at", "insert", false],
    ["order_events", "summary", "update", false],
    ["invoices", "order_id", "insert", true],
    ["invoices", "store_id", "insert", true],
    ["invoices", "seller_account_id", "insert", true],
    ["invoices", "reference", "insert", true],
    ["invoices", "currency", "insert", true],
    ["invoices", "item_subtotal", "insert", true],
    ["invoices", "delivery_fee", "insert", true],
    ["invoices", "buyer_payment", "insert", true],
    ["invoices", "issued_at", "insert", false],
    ["invoices", "reference", "update", false],
    ["inventory_movements", "product_id", "insert", true],
    ["inventory_movements", "order_id", "insert", true],
    ["inventory_movements", "movement_type", "insert", true],
    ["inventory_movements", "quantity", "insert", true],
    ["inventory_movements", "available_delta", "insert", true],
    ["inventory_movements", "reserved_delta", "insert", true],
    ["inventory_movements", "actor_account_id", "insert", true],
    ["inventory_movements", "store_id", "insert", false],
    ["inventory_movements", "id", "insert", false],
    ["inventory_movements", "created_at", "insert", false],
    ["inventory_movements", "quantity", "update", false],
    ["inventory_movements", "movement_type", "update", false],
    ["order_ratings", "order_id", "insert", true],
    ["order_ratings", "rater_account_id", "insert", true],
    ["order_ratings", "target_account_id", "insert", true],
    ["order_ratings", "target_role", "insert", true],
    ["order_ratings", "rating", "insert", true],
    ["order_ratings", "comment", "insert", true],
    ["order_ratings", "status", "insert", false],
    ["order_ratings", "status", "update", false],
    ["order_ratings", "rater_role", "insert", false],
    ["order_ratings", "rater_role", "update", false],
    ["order_ratings", "revealed_at", "insert", false],
    ["order_ratings", "moderated_at", "insert", false],
    ["order_ratings", "moderation_reason", "insert", false],
    ["order_ratings", "moderated_by", "insert", false],
    ["order_rating_responses", "rating_id", "insert", true],
    ["order_rating_responses", "responder_account_id", "insert", true],
    ["order_rating_responses", "body", "insert", true],
    ["order_rating_responses", "id", "insert", false],
    ["order_rating_responses", "created_at", "insert", false],
    ["order_rating_responses", "body", "update", false],
  ]
  for (const [table, column, operation, allowed] of marketColumnPrivileges) {
    const result = await testClient.query(
      `select has_column_privilege('hivorr_api', 'market.${table}', '${column}', '${operation}') as allowed`,
    )
    assert(
      result.rows[0].allowed === allowed,
      `api ${operation} on market.${table}.${column} is ${allowed}`,
    )
  }

  const mktSeller = await testClient.query(
    "insert into identity.accounts (legal_name) values ('Market Seller') returning id",
  )
  const mktSellerId = mktSeller.rows[0].id
  const mktSellerUser = await testClient.query(
    "insert into identity.users (account_id, email) values ($1, 'mkt-seller@example.test') returning id",
    [mktSellerId],
  )
  const mktSellerUserId = mktSellerUser.rows[0].id
  const mktBuyer = await testClient.query(
    "insert into identity.accounts (legal_name) values ('Market Buyer') returning id",
  )
  const mktBuyerId = mktBuyer.rows[0].id
  const mktBuyerUser = await testClient.query(
    "insert into identity.users (account_id, email) values ($1, 'mkt-buyer@example.test') returning id",
    [mktBuyerId],
  )
  const mktBuyerUserId = mktBuyerUser.rows[0].id
  const mktRider = await testClient.query(
    "insert into identity.accounts (legal_name) values ('Market Rider') returning id",
  )
  const mktRiderId = mktRider.rows[0].id
  const mktRiderUser = await testClient.query(
    "insert into identity.users (account_id, email) values ($1, 'mkt-rider@example.test') returning id",
    [mktRiderId],
  )
  const mktRiderUserId = mktRiderUser.rows[0].id
  const mktOutsider = await testClient.query(
    "insert into identity.accounts (legal_name) values ('Market Outsider') returning id",
  )
  const mktOutsiderId = mktOutsider.rows[0].id
  const mktOutsiderUser = await testClient.query(
    "insert into identity.users (account_id, email) values ($1, 'mkt-outsider@example.test') returning id",
    [mktOutsiderId],
  )
  const mktOutsiderUserId = mktOutsiderUser.rows[0].id
  const mktOtherSeller = await testClient.query(
    "insert into identity.accounts (legal_name) values ('Market Other Seller') returning id",
  )
  const mktOtherSellerId = mktOtherSeller.rows[0].id
  const mktOtherSellerUser = await testClient.query(
    "insert into identity.users (account_id, email) values ($1, 'mkt-other-seller@example.test') returning id",
    [mktOtherSellerId],
  )
  const mktOtherSellerUserId = mktOtherSellerUser.rows[0].id

  const mktSellerBusiness = await testClient.query(
    `insert into profile.businesses (account_id, trading_name, legal_name, registration_number)
     values ($1, 'Zuri Craft House', 'Zuri Craft House Ltd', 'RC-MKT-001') returning id`,
    [mktSellerId],
  )
  const mktSellerBusinessId = mktSellerBusiness.rows[0].id
  const mktBuyerBusiness = await testClient.query(
    `insert into profile.businesses (account_id, trading_name, legal_name, registration_number)
     values ($1, 'Buyer Ventures', 'Buyer Ventures Ltd', 'RC-MKT-002') returning id`,
    [mktBuyerId],
  )
  const mktBuyerBusinessId = mktBuyerBusiness.rows[0].id

  await testClient.query("begin")
  await testClient.query("set role hivorr_api")
  await testClient.query("select platform.set_identity_context($1, $2)", [
    mktSellerId,
    mktSellerUserId,
  ])

  const mktFeeConfigCount = await testClient.query(
    "select count(*)::int as count from market.delivery_fee_configurations",
  )
  assert(mktFeeConfigCount.rows[0].count === 0, "market fee configuration is readable and unseeded")
  let apiFeeConfigWriteRejected = false
  await testClient.query("savepoint market_fee_config_write_guard")
  try {
    await testClient.query(
      `insert into market.seller_commission_configurations
         (seller_commission_bps, currency, effective_from)
       values (500, 'NGN', now())`,
    )
  } catch (error) {
    apiFeeConfigWriteRejected = error?.code === "42501"
    await testClient.query("rollback to savepoint market_fee_config_write_guard")
  }
  assert(apiFeeConfigWriteRejected, "the api role cannot write market fee configuration")

  let storeBusinessMismatchRejected = false
  await testClient.query("savepoint market_store_business_guard")
  try {
    await testClient.query(
      `insert into market.stores (owner_account_id, business_id, name, description)
       values ($1, $2, 'Wrong Business Store', 'Mismatched business owner')`,
      [mktSellerId, mktBuyerBusinessId],
    )
  } catch (error) {
    storeBusinessMismatchRejected =
      error?.code === "23514" && String(error?.message).includes("store_business_owner_mismatch")
    await testClient.query("rollback to savepoint market_store_business_guard")
  }
  assert(
    storeBusinessMismatchRejected,
    "a store cannot reference another account's business profile",
  )

  const mktStore = await testClient.query(
    `insert into market.stores (owner_account_id, business_id, name, description)
     values ($1, $2, 'Zuri Craft House', 'Homeware from Lagos')
     returning id, status, owner_account_id`,
    [mktSellerId, mktSellerBusinessId],
  )
  const mktStoreId = mktStore.rows[0].id
  assert(
    mktStore.rows[0].status === "ACTIVE" && mktStore.rows[0].owner_account_id === mktSellerId,
    "a new store starts ACTIVE for its owner",
  )

  const mktProductDraft = await testClient.query(
    `insert into market.products
       (store_id, title, description, category_id, price_amount, currency, weight_kg, sku)
     values ($1, 'Indigo Basket', 'Handwoven storage basket',
             '01900000-0000-7000-8000-00000000c001', 25000.0000, 'NGN', 1.500, 'ZURI-001')
     returning id, status, published_at, seller_account_id`,
    [mktStoreId],
  )
  const mktProductId = mktProductDraft.rows[0].id
  assert(
    mktProductDraft.rows[0].status === "DRAFT" &&
      mktProductDraft.rows[0].published_at === null &&
      mktProductDraft.rows[0].seller_account_id === mktSellerId,
    "a new product starts as a private draft with seller derived from the store",
  )

  let privateMediaRejected = false
  await testClient.query("savepoint market_product_media_guard")
  try {
    await testClient.query(
      `insert into market.product_media (product_id, media_key, content_type, size_bytes)
       values ($1, 'private-documents/market/forged.jpg', 'image/jpeg', 2048)`,
      [mktProductId],
    )
  } catch (error) {
    privateMediaRejected = error?.code === "23514"
    await testClient.query("rollback to savepoint market_product_media_guard")
  }
  assert(privateMediaRejected, "product media rejects private-documents keys")

  const mktMediaUpload = await testClient.query(
    `insert into market.product_media_uploads
       (owner_account_id, media_key, content_type, size_bytes)
     values ($1, 'public-media/products/01900000-0000-7000-8000-00000000a001.jpg',
             'image/jpeg', 2048)
     returning owner_account_id, media_key`,
    [mktSellerId],
  )
  const mktMediaKey = mktMediaUpload.rows[0].media_key
  assert(
    mktMediaUpload.rows[0].owner_account_id === mktSellerId &&
      /^public-media\/products\/[0-9a-f-]{36}\.jpg$/.test(mktMediaKey),
    "a seller can register an owned public-media product upload key",
  )
  const mktUploadVisible = await testClient.query(
    "select count(*)::int as count from market.product_media_uploads where media_key = $1",
    [mktMediaKey],
  )
  assert(
    mktUploadVisible.rows[0].count === 1,
    "the owner can read their registered product media upload",
  )

  const mktMedia = await testClient.query(
    `insert into market.product_media
       (product_id, media_key, content_type, size_bytes, position)
     values ($1, $2, 'image/jpeg', 2048, 0)
     returning id, store_id, position`,
    [mktProductId, mktMediaKey],
  )
  const mktMediaId = mktMedia.rows[0].id
  assert(
    mktMedia.rows[0].store_id === mktStoreId && mktMedia.rows[0].position === 0,
    "product media derives its store from the owning product and the registered upload",
  )

  const mktInventory = await testClient.query(
    `insert into market.inventory (product_id, available_quantity)
     values ($1, 10)
     returning product_id, store_id, reserved_quantity`,
    [mktProductId],
  )
  assert(
    mktInventory.rows[0].store_id === mktStoreId && mktInventory.rows[0].reserved_quantity === 0,
    "inventory derives its store and starts with zero reserved stock",
  )

  let negativeInventoryRejected = false
  await testClient.query("savepoint market_inventory_guard")
  try {
    await testClient.query(
      "update market.inventory set available_quantity = -1 where product_id = $1",
      [mktProductId],
    )
  } catch (error) {
    negativeInventoryRejected = error?.code === "23514"
    await testClient.query("rollback to savepoint market_inventory_guard")
  }
  assert(negativeInventoryRejected, "negative stock is rejected")

  await testClient.query("select platform.set_identity_context($1, $2)", [
    mktBuyerId,
    mktBuyerUserId,
  ])
  const buyerDraftProduct = await testClient.query(
    "select count(*)::int as count from market.products where id = $1",
    [mktProductId],
  )
  assert(buyerDraftProduct.rows[0].count === 0, "rls hides a draft product from a buyer")

  await testClient.query("select platform.set_identity_context($1, $2)", [
    mktSellerId,
    mktSellerUserId,
  ])
  const mktPublishedProduct = await testClient.query(
    "update market.products set status = 'PUBLISHED' where id = $1 returning status, published_at",
    [mktProductId],
  )
  assert(
    mktPublishedProduct.rows[0].status === "PUBLISHED" &&
      mktPublishedProduct.rows[0].published_at !== null,
    "publishing a product stamps published_at server-side",
  )

  await testClient.query("select platform.set_identity_context($1, $2)", [
    mktBuyerId,
    mktBuyerUserId,
  ])
  const buyerPublishedProduct = await testClient.query(
    "select count(*)::int as count, max(seller_account_id::text) as seller from market.products where id = $1",
    [mktProductId],
  )
  assert(
    buyerPublishedProduct.rows[0].count === 1 &&
      buyerPublishedProduct.rows[0].seller === mktSellerId,
    "a signed-in buyer reads a published product with its store seller",
  )
  const buyerProductUpdate = await testClient.query(
    "update market.products set price_amount = 1.0000 where id = $1",
    [mktProductId],
  )
  assert(buyerProductUpdate.rowCount === 0, "rls refuses a product update from a non-owner")

  await testClient.query("select platform.set_identity_context($1, $2)", [
    mktOtherSellerId,
    mktOtherSellerUserId,
  ])
  let crossSellerProductRejected = false
  await testClient.query("savepoint market_product_owner_guard")
  try {
    await testClient.query(
      `insert into market.products
         (store_id, title, description, category_id, price_amount, currency, weight_kg)
       values ($1, 'Foreign Draft', 'Attempted product in another store',
               '01900000-0000-7000-8000-00000000c001', 12000.0000, 'NGN', 0.750)`,
      [mktStoreId],
    )
  } catch (error) {
    crossSellerProductRejected = error?.code === "42501"
    await testClient.query("rollback to savepoint market_product_owner_guard")
  }
  assert(crossSellerProductRejected, "rls refuses a product insert into another seller's store")

  const mktOtherStore = await testClient.query(
    `insert into market.stores (owner_account_id, name, description)
     values ($1, 'Other Store', 'A second store') returning id`,
    [mktOtherSellerId],
  )
  const mktOtherStoreId = mktOtherStore.rows[0].id
  const mktOtherProductDraft = await testClient.query(
    `insert into market.products
       (store_id, title, description, category_id, price_amount, currency, weight_kg)
     values ($1, 'Other Product', 'From another store',
             '01900000-0000-7000-8000-00000000c001', 10000.0000, 'NGN', 0.500)
     returning id, status`,
    [mktOtherStoreId],
  )
  const mktOtherProductId = mktOtherProductDraft.rows[0].id
  assert(mktOtherProductDraft.rows[0].status === "DRAFT", "a second store product starts DRAFT")
  const mktOtherProductPublished = await testClient.query(
    "update market.products set status = 'PUBLISHED' where id = $1 returning status",
    [mktOtherProductId],
  )
  assert(
    mktOtherProductPublished.rows[0].status === "PUBLISHED",
    "the second product can be published by its owner",
  )

  let foreignMediaUploadRejected = false
  await testClient.query("savepoint market_media_owner_guard")
  try {
    await testClient.query(
      `insert into market.product_media
         (product_id, media_key, content_type, size_bytes, position)
       values ($1, $2, 'image/jpeg', 2048, 0)`,
      [mktOtherProductId, mktMediaKey],
    )
  } catch (error) {
    foreignMediaUploadRejected =
      error?.code === "23514" && String(error?.message).includes("product_media_not_owned")
    await testClient.query("rollback to savepoint market_media_owner_guard")
  }
  assert(
    foreignMediaUploadRejected,
    "a product cannot reference another seller's registered media upload",
  )

  let unregisteredMediaRejected = false
  await testClient.query("savepoint market_media_unregistered_guard")
  try {
    await testClient.query(
      `insert into market.product_media
         (product_id, media_key, content_type, size_bytes, position)
       values ($1, 'public-media/products/01900000-0000-7000-8000-00000000a099.jpg',
               'image/jpeg', 2048, 0)`,
      [mktOtherProductId],
    )
  } catch (error) {
    unregisteredMediaRejected =
      error?.code === "23514" && String(error?.message).includes("product_media_not_registered")
    await testClient.query("rollback to savepoint market_media_unregistered_guard")
  }
  assert(unregisteredMediaRejected, "a product media row requires a registered upload key")

  await testClient.query("select platform.set_identity_context($1, $2)", [
    mktBuyerId,
    mktBuyerUserId,
  ])
  const mktCart = await testClient.query(
    "insert into market.carts (buyer_account_id) values ($1) returning id, status",
    [mktBuyerId],
  )
  const mktCartId = mktCart.rows[0].id
  assert(mktCart.rows[0].status === "ACTIVE", "a new cart starts ACTIVE")

  let secondCartRejected = false
  await testClient.query("savepoint market_cart_unique_guard")
  try {
    await testClient.query("insert into market.carts (buyer_account_id) values ($1)", [mktBuyerId])
  } catch (error) {
    secondCartRejected = error?.code === "23505"
    await testClient.query("rollback to savepoint market_cart_unique_guard")
  }
  assert(secondCartRejected, "one active cart per buyer is enforced")

  let crossAccountCartRejected = false
  await testClient.query("savepoint market_cart_owner_guard")
  try {
    await testClient.query("insert into market.carts (buyer_account_id) values ($1)", [mktSellerId])
  } catch (error) {
    crossAccountCartRejected = error?.code === "42501"
    await testClient.query("rollback to savepoint market_cart_owner_guard")
  }
  assert(crossAccountCartRejected, "rls refuses a cart insert for another account")

  const mktCartItem = await testClient.query(
    `insert into market.cart_items (cart_id, product_id, quantity)
     values ($1, $2, 2)
     returning id, store_id, unit_price_amount::text, currency, quantity`,
    [mktCartId, mktProductId],
  )
  const mktCartItemId = mktCartItem.rows[0].id
  assert(
    mktCartItem.rows[0].store_id === mktStoreId &&
      mktCartItem.rows[0].unit_price_amount === "25000.0000" &&
      mktCartItem.rows[0].currency === "NGN" &&
      mktCartItem.rows[0].quantity === 2,
    "cart item store, price and currency are derived from the product",
  )
  const mktCartBound = await testClient.query("select store_id from market.carts where id = $1", [
    mktCartId,
  ])
  assert(mktCartBound.rows[0].store_id === mktStoreId, "the first cart item binds the cart store")

  let mixedStoreCartRejected = false
  await testClient.query("savepoint market_cart_store_guard")
  try {
    await testClient.query(
      "insert into market.cart_items (cart_id, product_id, quantity) values ($1, $2, 1)",
      [mktCartId, mktOtherProductId],
    )
  } catch (error) {
    mixedStoreCartRejected =
      error?.code === "23514" && String(error?.message).includes("cart_store_mismatch")
    await testClient.query("rollback to savepoint market_cart_store_guard")
  }
  assert(mixedStoreCartRejected, "a cart cannot contain products from two stores")

  await testClient.query("select platform.set_identity_context($1, $2)", [
    mktSellerId,
    mktSellerUserId,
  ])
  const pickupInsert = await testClient.query(
    `insert into market.store_pickup_locations
       (store_id, address_line1, address_line2, city, state, country, postal_code)
     values ($1, '18 Admiralty Way', 'Suite 4', 'Lagos', 'Lagos', 'NG', '106104')
     returning store_id, address_line1`,
    [mktStoreId],
  )
  assert(
    pickupInsert.rowCount === 1 && pickupInsert.rows[0].address_line1 === "18 Admiralty Way",
    "the store owner can insert its pickup location",
  )
  const ownerPickupRead = await testClient.query(
    "select count(*)::int as count from market.store_pickup_locations where store_id = $1",
    [mktStoreId],
  )
  assert(ownerPickupRead.rows[0].count === 1, "the store owner reads its pickup location")

  await testClient.query("select platform.set_identity_context($1, $2)", [
    mktOtherSellerId,
    mktOtherSellerUserId,
  ])
  await testClient.query(
    `insert into market.store_pickup_locations
       (store_id, address_line1, city, state, country)
     values ($1, '99 Other Seller Road', 'Lagos', 'Lagos', 'NG')`,
    [mktOtherStoreId],
  )

  await testClient.query("select platform.set_identity_context($1, $2)", [
    mktBuyerId,
    mktBuyerUserId,
  ])
  const buyerPickupFunction = await testClient.query(
    "select address_line1, city, state, country from market.store_pickup_address($1)",
    [mktStoreId],
  )
  assert(
    buyerPickupFunction.rowCount === 1 &&
      buyerPickupFunction.rows[0].address_line1 === "18 Admiralty Way" &&
      buyerPickupFunction.rows[0].city === "Lagos" &&
      Object.keys(buyerPickupFunction.rows[0]).sort().join(",") ===
        "address_line1,city,country,state",
    "a buyer with an ACTIVE cart for the store receives only the minimal pickup origin fields",
  )
  const buyerOtherStorePickup = await testClient.query(
    "select count(*)::int as count from market.store_pickup_address($1)",
    [mktOtherStoreId],
  )
  assert(
    buyerOtherStorePickup.rows[0].count === 0,
    "the cart-scoped pickup function denies a store not bound to the buyer's active cart",
  )
  const buyerDirectPickup = await testClient.query(
    "select count(*)::int as count from market.store_pickup_locations where store_id = $1",
    [mktStoreId],
  )
  assert(
    buyerDirectPickup.rows[0].count === 0,
    "owner-only RLS hides pickup locations from the buyer except through the cart-scoped function",
  )

  await testClient.query("select platform.set_identity_context($1, $2)", [
    mktSellerId,
    mktSellerUserId,
  ])
  const ownerUpdatePickup = await testClient.query(
    "update market.store_pickup_locations set address_line2 = 'Suite 5' where store_id = $1",
    [mktStoreId],
  )
  assert(ownerUpdatePickup.rowCount === 1, "the store owner can update its pickup location")

  let pickupDeleteRejected = false
  await testClient.query("savepoint market_pickup_delete_guard")
  try {
    await testClient.query("delete from market.store_pickup_locations where store_id = $1", [
      mktStoreId,
    ])
  } catch (error) {
    pickupDeleteRejected = error?.code === "42501"
    await testClient.query("rollback to savepoint market_pickup_delete_guard")
  }
  assert(pickupDeleteRejected, "the API role has no delete path for pickup locations")

  await testClient.query("select platform.set_identity_context($1, $2)", [
    mktOutsiderId,
    mktOutsiderUserId,
  ])
  let outsiderPickupInsertRejected = false
  await testClient.query("savepoint market_pickup_outsider_guard")
  try {
    await testClient.query(
      `insert into market.store_pickup_locations
         (store_id, address_line1, city, state, country)
       values ($1, '1 Intruder Road', 'Lagos', 'Lagos', 'NG')`,
      [mktOtherStoreId],
    )
  } catch (error) {
    outsiderPickupInsertRejected = error?.code === "42501"
    await testClient.query("rollback to savepoint market_pickup_outsider_guard")
  }
  assert(
    outsiderPickupInsertRejected,
    "owner-only RLS refuses a pickup location insert for another seller's store",
  )
  const outsiderPickupRead = await testClient.query(
    "select count(*)::int as count from market.store_pickup_locations",
  )
  assert(
    outsiderPickupRead.rows[0].count === 0,
    "owner-only RLS hides pickup locations from an outsider",
  )
  const outsiderPickupUpdate = await testClient.query(
    "update market.store_pickup_locations set city = 'Abuja' where store_id = $1",
    [mktStoreId],
  )
  assert(
    outsiderPickupUpdate.rowCount === 0,
    "an outsider cannot update another seller's pickup location",
  )
  const outsiderPickupFunction = await testClient.query(
    "select count(*)::int as count from market.store_pickup_address($1)",
    [mktStoreId],
  )
  assert(
    outsiderPickupFunction.rows[0].count === 0,
    "an outsider with no active cart for the store gets no pickup origin from the function",
  )

  await testClient.query("select platform.set_identity_context(null::uuid, null::uuid)")
  const anonymousPickupFunction = await testClient.query(
    "select count(*)::int as count from market.store_pickup_address($1)",
    [mktStoreId],
  )
  assert(
    anonymousPickupFunction.rows[0].count === 0,
    "the pickup function fails closed without an authenticated account context",
  )

  await testClient.query("select platform.set_identity_context($1, $2)", [
    mktOutsiderId,
    mktOutsiderUserId,
  ])
  const outsiderCartRead = await testClient.query(
    "select count(*)::int as count from market.carts where id = $1",
    [mktCartId],
  )
  assert(outsiderCartRead.rows[0].count === 0, "rls hides a cart from another account")
  const outsiderCartItemsRead = await testClient.query(
    "select count(*)::int as count from market.cart_items where cart_id = $1",
    [mktCartId],
  )
  assert(outsiderCartItemsRead.rows[0].count === 0, "rls hides cart items from another account")
  const outsiderMediaUploads = await testClient.query(
    "select count(*)::int as count from market.product_media_uploads",
  )
  assert(
    outsiderMediaUploads.rows[0].count === 0,
    "rls hides product media uploads from another account",
  )
  let outsiderMediaUploadInsertRejected = false
  await testClient.query("savepoint market_outsider_media_upload_guard")
  try {
    await testClient.query(
      `insert into market.product_media_uploads
         (owner_account_id, media_key, content_type, size_bytes)
       values ($1, 'public-media/products/01900000-0000-7000-8000-00000000a002.jpg',
               'image/jpeg', 2048)`,
      [mktSellerId],
    )
  } catch (error) {
    outsiderMediaUploadInsertRejected = error?.code === "42501"
    await testClient.query("rollback to savepoint market_outsider_media_upload_guard")
  }
  assert(
    outsiderMediaUploadInsertRejected,
    "rls refuses a media upload registered for another account",
  )
  const outsiderCartItemUpdate = await testClient.query(
    "update market.cart_items set quantity = 5 where id = $1",
    [mktCartItemId],
  )
  assert(outsiderCartItemUpdate.rowCount === 0, "rls refuses an update to another account's cart")
  const outsiderCartItemDelete = await testClient.query(
    "delete from market.cart_items where id = $1",
    [mktCartItemId],
  )
  assert(outsiderCartItemDelete.rowCount === 0, "rls refuses a delete of another account's cart")

  let outsiderCartItemInsertRejected = false
  await testClient.query("savepoint market_outsider_cart_guard")
  try {
    await testClient.query(
      "insert into market.cart_items (cart_id, product_id, quantity) values ($1, $2, 1)",
      [mktCartId, mktProductId],
    )
  } catch (error) {
    outsiderCartItemInsertRejected = error?.code === "42501"
    await testClient.query("rollback to savepoint market_outsider_cart_guard")
  }
  assert(
    outsiderCartItemInsertRejected,
    "rls refuses a cart item insert into another account's cart",
  )
  const outsiderPublishedProduct = await testClient.query(
    "select count(*)::int as count from market.products where id = $1",
    [mktProductId],
  )
  assert(
    outsiderPublishedProduct.rows[0].count === 1,
    "a signed-in non-owner reads a published product",
  )
  const outsiderActiveStore = await testClient.query(
    "select count(*)::int as count from market.stores where id = $1",
    [mktOtherStoreId],
  )
  assert(
    outsiderActiveStore.rows[0].count === 1,
    "an ACTIVE storefront is discoverable to signed-in accounts",
  )

  await testClient.query("reset role")

  let selfOrderRejected = false
  await testClient.query("savepoint market_order_self_guard")
  try {
    await testClient.query(
      `insert into market.orders
         (buyer_account_id, store_id, item_subtotal, delivery_fee, buyer_payment, delivery_address)
       values ($1, $2, 100.0000, 0.0000, 100.0000, '{}'::jsonb)`,
      [mktSellerId, mktStoreId],
    )
  } catch (error) {
    selfOrderRejected = error?.code === "23514"
    await testClient.query("rollback to savepoint market_order_self_guard")
  }
  assert(selfOrderRejected, "an account cannot buy from its own store")

  let riderOverlapRejected = false
  await testClient.query("savepoint market_order_rider_guard")
  try {
    await testClient.query(
      `insert into market.orders
         (buyer_account_id, store_id, rider_account_id, item_subtotal, delivery_fee,
          buyer_payment, delivery_address)
       values ($1, $2, $1, 100.0000, 0.0000, 100.0000, '{}'::jsonb)`,
      [mktBuyerId, mktStoreId],
    )
  } catch (error) {
    riderOverlapRejected = error?.code === "23514"
    await testClient.query("rollback to savepoint market_order_rider_guard")
  }
  assert(riderOverlapRejected, "buyer, seller and rider must be distinct accounts")

  let orderCurrencyRejected = false
  await testClient.query("savepoint market_order_currency_guard")
  try {
    await testClient.query(
      `insert into market.orders
         (buyer_account_id, store_id, item_subtotal, delivery_fee, buyer_payment,
          currency, delivery_address)
       values ($1, $2, 100.0000, 0.0000, 100.0000, 'USD', '{}'::jsonb)`,
      [mktBuyerId, mktStoreId],
    )
  } catch (error) {
    orderCurrencyRejected = error?.code === "23514"
    await testClient.query("rollback to savepoint market_order_currency_guard")
  }
  assert(orderCurrencyRejected, "orders are NGN only")

  let orderTotalRejected = false
  await testClient.query("savepoint market_order_total_guard")
  try {
    await testClient.query(
      `insert into market.orders
         (buyer_account_id, store_id, item_subtotal, delivery_fee, buyer_payment, delivery_address)
       values ($1, $2, 100.0000, 10.0000, 100.0000, '{}'::jsonb)`,
      [mktBuyerId, mktStoreId],
    )
  } catch (error) {
    orderTotalRejected = error?.code === "23514"
    await testClient.query("rollback to savepoint market_order_total_guard")
  }
  assert(orderTotalRejected, "buyer_payment must equal item_subtotal plus delivery_fee")

  let emptyOrderRejected = false
  await testClient.query("savepoint market_order_empty_guard")
  try {
    const emptyOrder = await testClient.query(
      `insert into market.orders
         (buyer_account_id, store_id, item_subtotal, delivery_fee, buyer_payment, delivery_address)
       values ($1, $2, 100.0000, 0.0000, 100.0000, '{}'::jsonb) returning id`,
      [mktBuyerId, mktStoreId],
    )
    assert(Boolean(emptyOrder.rows[0].id), "empty order insert succeeds before deferred checks")
    await testClient.query("set constraints all immediate")
  } catch (error) {
    emptyOrderRejected =
      error?.code === "23514" && String(error?.message).includes("order_items_required")
    await testClient.query("rollback to savepoint market_order_empty_guard")
  }
  await testClient.query("set constraints all deferred")
  assert(emptyOrderRejected, "an order requires at least one order item")

  let orderItemsMismatchRejected = false
  await testClient.query("savepoint market_order_items_sum_guard")
  try {
    const mismatchedOrder = await testClient.query(
      `insert into market.orders
         (buyer_account_id, store_id, item_subtotal, delivery_fee, buyer_payment, delivery_address)
       values ($1, $2, 1000.0000, 0.0000, 1000.0000, '{}'::jsonb) returning id`,
      [mktBuyerId, mktStoreId],
    )
    await testClient.query(
      `insert into market.order_items (order_id, product_id, quantity)
       values ($1, $2, 1)`,
      [mismatchedOrder.rows[0].id, mktProductId],
    )
    await testClient.query("set constraints all immediate")
  } catch (error) {
    orderItemsMismatchRejected =
      error?.code === "23514" && String(error?.message).includes("order_items_total_mismatch")
    await testClient.query("rollback to savepoint market_order_items_sum_guard")
  }
  await testClient.query("set constraints all deferred")
  assert(orderItemsMismatchRejected, "order items must sum to the order item_subtotal")

  await testClient.query("set role hivorr_api")
  await testClient.query("select platform.set_identity_context($1, $2)", [
    mktBuyerId,
    mktBuyerUserId,
  ])
  const mktOrder = await testClient.query(
    `insert into market.orders
       (buyer_account_id, store_id, cart_id, item_subtotal, delivery_fee,
        buyer_payment, currency, delivery_address)
     values ($1, $2, $3, 50000.0000, 800.0000, 50800.0000, 'NGN',
             '{"city":"Lagos","addressLine1":"12 Marina Road"}'::jsonb)
     returning id, status, seller_account_id, placed_at`,
    [mktBuyerId, mktStoreId, mktCartId],
  )
  const mktOrderId = mktOrder.rows[0].id
  assert(
    mktOrder.rows[0].status === "PENDING_PAYMENT" &&
      mktOrder.rows[0].seller_account_id === mktSellerId &&
      mktOrder.rows[0].placed_at !== null,
    "a new order starts PENDING_PAYMENT with seller derived from the store",
  )

  let duplicateOrderForCartRejected = false
  await testClient.query("savepoint market_order_cart_unique_guard")
  try {
    await testClient.query(
      `insert into market.orders
         (buyer_account_id, store_id, cart_id, item_subtotal, delivery_fee,
          buyer_payment, delivery_address)
       values ($1, $2, $3, 50000.0000, 800.0000, 50800.0000, '{}'::jsonb)`,
      [mktBuyerId, mktStoreId, mktCartId],
    )
  } catch (error) {
    duplicateOrderForCartRejected = error?.code === "23505"
    await testClient.query("rollback to savepoint market_order_cart_unique_guard")
  }
  assert(duplicateOrderForCartRejected, "one order per checked-out cart is enforced")

  await testClient.query("select platform.set_identity_context($1, $2)", [
    mktOutsiderId,
    mktOutsiderUserId,
  ])
  let outsiderOrderItemInsertRejected = false
  await testClient.query("savepoint market_outsider_order_item_guard")
  try {
    await testClient.query(
      "insert into market.order_items (order_id, product_id, quantity) values ($1, $2, 1)",
      [mktOrderId, mktProductId],
    )
  } catch (error) {
    outsiderOrderItemInsertRejected = error?.code === "42501"
    await testClient.query("rollback to savepoint market_outsider_order_item_guard")
  }
  assert(outsiderOrderItemInsertRejected, "rls refuses an order item insert by a non-buyer")
  await testClient.query("select platform.set_identity_context($1, $2)", [
    mktBuyerId,
    mktBuyerUserId,
  ])

  const mktOrderItem = await testClient.query(
    `insert into market.order_items (order_id, product_id, quantity)
     values ($1, $2, 2)
     returning id, store_id, product_title, sku, unit_price_amount::text,
               line_subtotal::text, currency`,
    [mktOrderId, mktProductId],
  )
  const mktOrderItemId = mktOrderItem.rows[0].id
  assert(
    mktOrderItem.rows[0].store_id === mktStoreId &&
      mktOrderItem.rows[0].product_title === "Indigo Basket" &&
      mktOrderItem.rows[0].sku === "ZURI-001" &&
      mktOrderItem.rows[0].unit_price_amount === "25000.0000" &&
      mktOrderItem.rows[0].line_subtotal === "50000.0000" &&
      mktOrderItem.rows[0].currency === "NGN",
    "order item snapshot is derived from the published product by trigger",
  )
  await testClient.query("set constraints all immediate")
  await testClient.query("set constraints all deferred")

  await testClient.query("select platform.set_identity_context($1, $2)", [
    mktBuyerId,
    mktBuyerUserId,
  ])
  let buyerMovementInsertRejected = false
  await testClient.query("savepoint market_buyer_movement_insert_guard")
  try {
    await testClient.query(
      `insert into market.inventory_movements
         (product_id, order_id, movement_type, quantity, available_delta,
          reserved_delta, actor_account_id)
       values ($1, $2, 'RESERVATION', 1, -1, 1, $3)`,
      [mktProductId, mktOrderId, mktBuyerId],
    )
  } catch (error) {
    buyerMovementInsertRejected = error?.code === "42501"
    await testClient.query("rollback to savepoint market_buyer_movement_insert_guard")
  }
  assert(buyerMovementInsertRejected, "rls refuses an inventory movement insert by a non-seller")

  await testClient.query("select platform.set_identity_context($1, $2)", [
    mktSellerId,
    mktSellerUserId,
  ])
  const mktMovement = await testClient.query(
    `insert into market.inventory_movements
       (product_id, order_id, movement_type, quantity, available_delta,
        reserved_delta, actor_account_id)
     values ($1, $2, 'RESERVATION', 1, -1, 1, $3)
     returning id, store_id, movement_type, quantity, available_delta, reserved_delta`,
    [mktProductId, mktOrderId, mktSellerId],
  )
  const mktMovementId = mktMovement.rows[0].id
  assert(
    mktMovement.rows[0].store_id === mktStoreId &&
      mktMovement.rows[0].movement_type === "RESERVATION" &&
      mktMovement.rows[0].quantity === 1 &&
      mktMovement.rows[0].available_delta === -1 &&
      mktMovement.rows[0].reserved_delta === 1,
    "a seller stock movement derives its store and records reservation deltas",
  )
  let invalidMovementRejected = false
  await testClient.query("savepoint market_movement_invalid_guard")
  try {
    await testClient.query(
      `insert into market.inventory_movements
         (product_id, order_id, movement_type, quantity, available_delta,
          reserved_delta, actor_account_id)
       values ($1, $2, 'COMMIT', 1, 0, 1, $3)`,
      [mktProductId, mktOrderId, mktSellerId],
    )
  } catch (error) {
    invalidMovementRejected = error?.code === "23514"
    await testClient.query("rollback to savepoint market_movement_invalid_guard")
  }
  assert(invalidMovementRejected, "inventory movement deltas must match the movement type")
  const sellerMovements = await testClient.query(
    "select count(*)::int as count from market.inventory_movements where order_id = $1",
    [mktOrderId],
  )
  assert(sellerMovements.rows[0].count === 1, "the seller reads their own stock movements")
  await testClient.query("select platform.set_identity_context($1, $2)", [
    mktOutsiderId,
    mktOutsiderUserId,
  ])
  const outsiderMovements = await testClient.query(
    "select count(*)::int as count from market.inventory_movements where order_id = $1",
    [mktOrderId],
  )
  assert(outsiderMovements.rows[0].count === 0, "rls hides stock movements from an outsider")
  await testClient.query("select platform.set_identity_context($1, $2)", [
    mktBuyerId,
    mktBuyerUserId,
  ])
  const buyerMovements = await testClient.query(
    "select count(*)::int as count from market.inventory_movements where order_id = $1",
    [mktOrderId],
  )
  assert(buyerMovements.rows[0].count === 0, "rls hides stock movements from the buyer")

  let earlyRatingRejected = false
  await testClient.query("savepoint market_rating_early_guard")
  try {
    await testClient.query(
      `insert into market.order_ratings
         (order_id, rater_account_id, target_account_id, target_role, rating, comment)
       values ($1, $2, $3, 'seller', 5, 'Too early')`,
      [mktOrderId, mktBuyerId, mktSellerId],
    )
  } catch (error) {
    earlyRatingRejected =
      error?.code === "23514" && String(error?.message).includes("rating_context_not_completed")
    await testClient.query("rollback to savepoint market_rating_early_guard")
  }
  assert(earlyRatingRejected, "a rating is accepted only after order completion")

  let invalidOrderTransitionRejected = false
  await testClient.query("savepoint market_order_transition_guard")
  try {
    await testClient.query("update market.orders set status = 'ACCEPTED' where id = $1", [
      mktOrderId,
    ])
  } catch (error) {
    invalidOrderTransitionRejected =
      error?.code === "23514" && String(error?.message).includes("market_order_transition_invalid")
    await testClient.query("rollback to savepoint market_order_transition_guard")
  }
  assert(invalidOrderTransitionRejected, "illegal order state transitions fail")

  const mktPaidOrder = await testClient.query(
    "update market.orders set status = 'PAID' where id = $1 returning paid_at",
    [mktOrderId],
  )
  assert(mktPaidOrder.rows[0].paid_at !== null, "PAID stamps paid_at")

  let buyerCannotAlterAmount = false
  await testClient.query("savepoint market_order_amount_guard")
  try {
    await testClient.query("update market.orders set buyer_payment = 1.0000 where id = $1", [
      mktOrderId,
    ])
  } catch (error) {
    buyerCannotAlterAmount = error?.code === "42501"
    await testClient.query("rollback to savepoint market_order_amount_guard")
  }
  assert(buyerCannotAlterAmount, "the api role cannot alter order money columns")

  await testClient.query("select platform.set_identity_context($1, $2)", [
    mktSellerId,
    mktSellerUserId,
  ])
  const mktAcceptedOrder = await testClient.query(
    "update market.orders set status = 'ACCEPTED' where id = $1 returning accepted_at",
    [mktOrderId],
  )
  assert(mktAcceptedOrder.rows[0].accepted_at !== null, "ACCEPTED stamps accepted_at")
  await testClient.query("update market.orders set status = 'READY_FOR_DISPATCH' where id = $1", [
    mktOrderId,
  ])

  const mktFulfilment = await testClient.query(
    "insert into market.fulfilments (order_id) values ($1) returning id, store_id, status",
    [mktOrderId],
  )
  const mktFulfilmentId = mktFulfilment.rows[0].id
  assert(
    mktFulfilment.rows[0].status === "PENDING" && mktFulfilment.rows[0].store_id === mktStoreId,
    "a new fulfilment starts PENDING with store derived from the order",
  )

  let duplicateFulfilmentRejected = false
  await testClient.query("savepoint market_fulfilment_unique_guard")
  try {
    await testClient.query("insert into market.fulfilments (order_id) values ($1)", [mktOrderId])
  } catch (error) {
    duplicateFulfilmentRejected = error?.code === "23505"
    await testClient.query("rollback to savepoint market_fulfilment_unique_guard")
  }
  assert(duplicateFulfilmentRejected, "one active fulfilment per order is enforced")

  let invalidFulfilmentTransitionRejected = false
  await testClient.query("savepoint market_fulfilment_transition_guard")
  try {
    await testClient.query("update market.fulfilments set status = 'DISPATCHED' where id = $1", [
      mktFulfilmentId,
    ])
  } catch (error) {
    invalidFulfilmentTransitionRejected =
      error?.code === "23514" &&
      String(error?.message).includes("market_fulfilment_transition_invalid")
    await testClient.query("rollback to savepoint market_fulfilment_transition_guard")
  }
  assert(invalidFulfilmentTransitionRejected, "illegal fulfilment transitions fail")

  await testClient.query("update market.fulfilments set status = 'ACCEPTED' where id = $1", [
    mktFulfilmentId,
  ])
  await testClient.query(
    "update market.fulfilments set status = 'READY_FOR_DISPATCH' where id = $1",
    [mktFulfilmentId],
  )
  await testClient.query("update market.fulfilments set status = 'DISPATCHED' where id = $1", [
    mktFulfilmentId,
  ])
  let postDispatchFulfilmentCancelRejected = false
  await testClient.query("savepoint market_fulfilment_cancel_guard")
  try {
    await testClient.query("update market.fulfilments set status = 'CANCELLED' where id = $1", [
      mktFulfilmentId,
    ])
  } catch (error) {
    postDispatchFulfilmentCancelRejected =
      error?.code === "23514" &&
      String(error?.message).includes("market_fulfilment_transition_invalid")
    await testClient.query("rollback to savepoint market_fulfilment_cancel_guard")
  }
  assert(postDispatchFulfilmentCancelRejected, "fulfilment cancellation is refused after dispatch")
  const mktDeliveredFulfilment = await testClient.query(
    "update market.fulfilments set status = 'DELIVERED' where id = $1 returning delivered_at",
    [mktFulfilmentId],
  )
  assert(
    mktDeliveredFulfilment.rows[0].delivered_at !== null,
    "DELIVERED stamps the fulfilment delivered_at",
  )

  const mktDispatchedOrder = await testClient.query(
    `update market.orders
        set status = 'DISPATCHED', rider_account_id = $1
      where id = $2
      returning dispatched_at, seller_account_id`,
    [mktRiderId, mktOrderId],
  )
  assert(
    mktDispatchedOrder.rows[0].dispatched_at !== null &&
      mktDispatchedOrder.rows[0].seller_account_id === mktSellerId,
    "dispatching assigns a distinct rider without replacing the seller",
  )
  let postDispatchOrderCancelRejected = false
  await testClient.query("savepoint market_order_cancel_guard")
  try {
    await testClient.query("update market.orders set status = 'CANCELLED' where id = $1", [
      mktOrderId,
    ])
  } catch (error) {
    postDispatchOrderCancelRejected =
      error?.code === "23514" && String(error?.message).includes("market_order_transition_invalid")
    await testClient.query("rollback to savepoint market_order_cancel_guard")
  }
  assert(postDispatchOrderCancelRejected, "post-dispatch cancellation is dispute-only")
  const mktDeliveredOrder = await testClient.query(
    "update market.orders set status = 'DELIVERED' where id = $1 returning delivered_at",
    [mktOrderId],
  )
  assert(mktDeliveredOrder.rows[0].delivered_at !== null, "DELIVERED stamps delivered_at")

  await testClient.query("select platform.set_identity_context($1, $2)", [
    mktBuyerId,
    mktBuyerUserId,
  ])
  const mktCompletedOrder = await testClient.query(
    "update market.orders set status = 'COMPLETED' where id = $1 returning completed_at",
    [mktOrderId],
  )
  assert(
    mktCompletedOrder.rows[0].completed_at !== null,
    "buyer confirmation completes the delivered order",
  )

  const mktEvent = await testClient.query(
    `insert into market.order_events (order_id, status, summary, actor_account_id)
     values ($1, 'PAID', 'Buyer paid into escrow', $2) returning id, occurred_at`,
    [mktOrderId, mktBuyerId],
  )
  const mktEventId = mktEvent.rows[0].id
  assert(Boolean(mktEventId), "a participant can append an order event")

  let apiEventUpdateRejected = false
  await testClient.query("savepoint market_event_grant_guard")
  try {
    await testClient.query("update market.order_events set summary = 'Changed' where id = $1", [
      mktEventId,
    ])
  } catch (error) {
    apiEventUpdateRejected = error?.code === "42501"
    await testClient.query("rollback to savepoint market_event_grant_guard")
  }
  assert(apiEventUpdateRejected, "the api role has no update path on order events")

  await testClient.query("select platform.set_identity_context($1, $2)", [
    mktSellerId,
    mktSellerUserId,
  ])
  let invoiceMismatchRejected = false
  await testClient.query("savepoint market_invoice_mismatch_guard")
  try {
    await testClient.query(
      `insert into market.invoices
         (order_id, store_id, seller_account_id, reference, currency,
          item_subtotal, delivery_fee, buyer_payment)
       values ($1, $2, $3, 'INV-MKT-0001', 'NGN', 50000.0000, 800.0000, 50000.0000)`,
      [mktOrderId, mktStoreId, mktSellerId],
    )
  } catch (error) {
    invoiceMismatchRejected =
      error?.code === "23514" && String(error?.message).includes("invoice_order_mismatch")
    await testClient.query("rollback to savepoint market_invoice_mismatch_guard")
  }
  assert(invoiceMismatchRejected, "an invoice must match the order totals")

  const mktInvoice = await testClient.query(
    `insert into market.invoices
       (order_id, store_id, seller_account_id, reference, currency,
        item_subtotal, delivery_fee, buyer_payment)
     values ($1, $2, $3, 'INV-MKT-0001', 'NGN', 50000.0000, 800.0000, 50800.0000)
     returning id, reference, issued_at`,
    [mktOrderId, mktStoreId, mktSellerId],
  )
  const mktInvoiceId = mktInvoice.rows[0].id
  assert(
    mktInvoice.rows[0].reference === "INV-MKT-0001" && mktInvoice.rows[0].issued_at !== null,
    "an immutable invoice can be issued by the order seller",
  )

  let duplicateInvoiceRejected = false
  await testClient.query("savepoint market_invoice_unique_guard")
  try {
    await testClient.query(
      `insert into market.invoices
         (order_id, store_id, seller_account_id, reference, currency,
          item_subtotal, delivery_fee, buyer_payment)
       values ($1, $2, $3, 'INV-MKT-0002', 'NGN', 50000.0000, 800.0000, 50800.0000)`,
      [mktOrderId, mktStoreId, mktSellerId],
    )
  } catch (error) {
    duplicateInvoiceRejected = error?.code === "23505"
    await testClient.query("rollback to savepoint market_invoice_unique_guard")
  }
  assert(duplicateInvoiceRejected, "one invoice per order is enforced")

  await testClient.query("select platform.set_identity_context($1, $2)", [
    mktBuyerId,
    mktBuyerUserId,
  ])
  const mktRating = await testClient.query(
    `insert into market.order_ratings
       (order_id, rater_account_id, target_account_id, target_role, rating, comment)
     values ($1, $2, $3, 'seller', 5, 'Well packed')
     returning id, status`,
    [mktOrderId, mktBuyerId, mktSellerId],
  )
  const mktRatingId = mktRating.rows[0].id
  assert(mktRating.rows[0].status === "SUBMITTED", "a rating is stored SUBMITTED")

  let duplicateRatingRejected = false
  await testClient.query("savepoint market_rating_unique_guard")
  try {
    await testClient.query(
      `insert into market.order_ratings
         (order_id, rater_account_id, target_account_id, target_role, rating)
       values ($1, $2, $3, 'seller', 4)`,
      [mktOrderId, mktBuyerId, mktSellerId],
    )
  } catch (error) {
    duplicateRatingRejected = error?.code === "23505"
    await testClient.query("rollback to savepoint market_rating_unique_guard")
  }
  assert(duplicateRatingRejected, "one rating per party per order is enforced")

  let ratingRoleMismatchRejected = false
  await testClient.query("savepoint market_rating_role_guard")
  try {
    await testClient.query(
      `insert into market.order_ratings
         (order_id, rater_account_id, target_account_id, target_role, rating)
       values ($1, $2, $3, 'buyer', 4)`,
      [mktOrderId, mktBuyerId, mktSellerId],
    )
  } catch (error) {
    ratingRoleMismatchRejected =
      error?.code === "23514" && String(error?.message).includes("rating_pair_invalid")
    await testClient.query("rollback to savepoint market_rating_role_guard")
  }
  assert(ratingRoleMismatchRejected, "rating target role/account mismatches are rejected")

  let selfRatingRejected = false
  await testClient.query("savepoint market_rating_self_guard")
  try {
    await testClient.query(
      `insert into market.order_ratings
         (order_id, rater_account_id, target_account_id, target_role, rating)
       values ($1, $2, $2, 'buyer', 5)`,
      [mktOrderId, mktBuyerId],
    )
  } catch (error) {
    selfRatingRejected = error?.code === "23514"
    await testClient.query("rollback to savepoint market_rating_self_guard")
  }
  assert(selfRatingRejected, "a party cannot rate their own account")

  for (const table of [
    "orders",
    "order_items",
    "fulfilments",
    "order_events",
    "invoices",
    "order_ratings",
  ]) {
    const participantCount = await testClient.query(
      `select count(*)::int as count from market.${table} where ${table === "orders" ? "id" : "order_id"} = $1`,
      [mktOrderId],
    )
    assert(participantCount.rows[0].count === 1, `the buyer reads their own ${table} row`)
  }

  const cartItemDelete = await testClient.query("delete from market.cart_items where id = $1", [
    mktCartItemId,
  ])
  assert(cartItemDelete.rowCount === 1, "a buyer can remove an item from their own cart")

  await testClient.query("select platform.set_identity_context($1, $2)", [
    mktRiderId,
    mktRiderUserId,
  ])
  const riderOrderRead = await testClient.query(
    "select count(*)::int as count from market.orders where id = $1",
    [mktOrderId],
  )
  assert(riderOrderRead.rows[0].count === 1, "the assigned rider reads the order")

  await testClient.query("select platform.set_identity_context($1, $2)", [
    mktSellerId,
    mktSellerUserId,
  ])
  const sellerCartRead = await testClient.query(
    "select count(*)::int as count from market.carts where id = $1",
    [mktCartId],
  )
  assert(sellerCartRead.rows[0].count === 0, "rls hides a buyer cart from the seller")

  await testClient.query("select platform.set_identity_context($1, $2)", [
    mktOutsiderId,
    mktOutsiderUserId,
  ])
  for (const table of [
    "orders",
    "order_items",
    "fulfilments",
    "order_events",
    "invoices",
    "order_ratings",
  ]) {
    const outsiderCount = await testClient.query(
      `select count(*)::int as count from market.${table}`,
    )
    assert(outsiderCount.rows[0].count === 0, `rls hides market.${table} from an outsider`)
  }
  const outsiderOrderUpdate = await testClient.query(
    "update market.orders set status = 'CANCELLED' where id = $1",
    [mktOrderId],
  )
  assert(outsiderOrderUpdate.rowCount === 0, "rls refuses an order update from an outsider")

  let outsiderOrderInsertRejected = false
  await testClient.query("savepoint market_outsider_order_guard")
  try {
    await testClient.query(
      `insert into market.orders
         (buyer_account_id, store_id, item_subtotal, delivery_fee, buyer_payment, delivery_address)
       values ($1, $2, 100.0000, 0.0000, 100.0000, '{}'::jsonb)`,
      [mktBuyerId, mktOtherStoreId],
    )
  } catch (error) {
    outsiderOrderInsertRejected = error?.code === "42501"
    await testClient.query("rollback to savepoint market_outsider_order_guard")
  }
  assert(outsiderOrderInsertRejected, "rls refuses an order insert for another buyer")

  let lockedOrderItemRejected = false
  await testClient.query("savepoint market_outsider_order_item_lock_guard")
  try {
    await testClient.query(
      "insert into market.order_items (order_id, product_id, quantity) values ($1, $2, 1)",
      [mktOrderId, mktProductId],
    )
  } catch (error) {
    lockedOrderItemRejected =
      error?.code === "23514" && String(error?.message).includes("order_items_locked")
    await testClient.query("rollback to savepoint market_outsider_order_item_lock_guard")
  }
  assert(lockedOrderItemRejected, "order items cannot be added after the order leaves payment")

  await testClient.query("reset role")

  let orderItemUpdateRejected = false
  await testClient.query("savepoint market_order_item_update_guard")
  try {
    await testClient.query("update market.order_items set quantity = 3 where id = $1", [
      mktOrderItemId,
    ])
  } catch (error) {
    orderItemUpdateRejected =
      error?.code === "42501" && String(error?.message).includes("market_record_append_only")
    await testClient.query("rollback to savepoint market_order_item_update_guard")
  }
  assert(orderItemUpdateRejected, "order items are immutable and append-only")

  let orderItemDeleteRejected = false
  await testClient.query("savepoint market_order_item_delete_guard")
  try {
    await testClient.query("delete from market.order_items where id = $1", [mktOrderItemId])
  } catch (error) {
    orderItemDeleteRejected = error?.code === "42501"
    await testClient.query("rollback to savepoint market_order_item_delete_guard")
  }
  assert(orderItemDeleteRejected, "order items cannot be deleted")

  let eventUpdateRejected = false
  await testClient.query("savepoint market_event_append_only_guard")
  try {
    await testClient.query("update market.order_events set summary = 'Changed' where id = $1", [
      mktEventId,
    ])
  } catch (error) {
    eventUpdateRejected =
      error?.code === "42501" && String(error?.message).includes("market_record_append_only")
    await testClient.query("rollback to savepoint market_event_append_only_guard")
  }
  assert(eventUpdateRejected, "order events are append-only even for the table owner")

  let invoiceUpdateRejected = false
  await testClient.query("savepoint market_invoice_append_only_guard")
  try {
    await testClient.query("update market.invoices set reference = 'INV-CHANGED' where id = $1", [
      mktInvoiceId,
    ])
  } catch (error) {
    invoiceUpdateRejected =
      error?.code === "42501" && String(error?.message).includes("market_record_append_only")
    await testClient.query("rollback to savepoint market_invoice_append_only_guard")
  }
  assert(invoiceUpdateRejected, "invoices are append-only records")

  let movementUpdateRejected = false
  await testClient.query("savepoint market_movement_append_only_guard")
  try {
    await testClient.query("update market.inventory_movements set quantity = 2 where id = $1", [
      mktMovementId,
    ])
  } catch (error) {
    movementUpdateRejected =
      error?.code === "42501" && String(error?.message).includes("market_record_append_only")
    await testClient.query("rollback to savepoint market_movement_append_only_guard")
  }
  assert(movementUpdateRejected, "inventory movements are append-only even for the owner")

  let movementDeleteRejected = false
  await testClient.query("savepoint market_movement_delete_guard")
  try {
    await testClient.query("delete from market.inventory_movements where id = $1", [mktMovementId])
  } catch (error) {
    movementDeleteRejected =
      error?.code === "42501" && String(error?.message).includes("market_record_append_only")
    await testClient.query("rollback to savepoint market_movement_delete_guard")
  }
  assert(movementDeleteRejected, "inventory movements cannot be deleted")

  let ratingContentUpdateRejected = false
  await testClient.query("savepoint market_rating_content_guard")
  try {
    await testClient.query("update market.order_ratings set rating = 1 where id = $1", [
      mktRatingId,
    ])
  } catch (error) {
    ratingContentUpdateRejected =
      error?.code === "23514" && String(error?.message).includes("rating_content_immutable")
    await testClient.query("rollback to savepoint market_rating_content_guard")
  }
  assert(ratingContentUpdateRejected, "rating content is immutable after submission")

  const moderatedRating = await testClient.query(
    `update market.order_ratings
        set status = 'MODERATED',
            moderation_reason = 'Probe moderation',
            moderated_by = $2
      where id = $1
      returning status, moderated_at is not null as stamped`,
    [mktRatingId, mktOutsiderUserId],
  )
  assert(
    moderatedRating.rows[0].status === "MODERATED" && moderatedRating.rows[0].stamped === true,
    "the MODERATED rating state requires a moderation reason, actor and timestamp",
  )

  for (const [table, column, id] of [
    ["stores", "id", mktStoreId],
    ["products", "id", mktProductId],
    ["product_media", "id", mktMediaId],
    ["inventory", "product_id", mktProductId],
    ["carts", "id", mktCartId],
    ["orders", "id", mktOrderId],
    ["fulfilments", "id", mktFulfilmentId],
    ["order_ratings", "id", mktRatingId],
  ]) {
    let retainRejected = false
    await testClient.query(`savepoint market_retain_${table}_guard`)
    try {
      await testClient.query(`delete from market.${table} where ${column} = $1`, [id])
    } catch (error) {
      retainRejected =
        error?.code === "42501" && String(error?.message).includes("market_record_retained")
      await testClient.query(`rollback to savepoint market_retain_${table}_guard`)
    }
    assert(retainRejected, `market.${table} records are retained; no delete path exists`)
  }

  await testClient.query(
    "update market.orders set invoice_reference = 'INV-MKT-0001' where id = $1",
    [mktOrderId],
  )
  let invoiceReferenceMutationRejected = false
  await testClient.query("savepoint market_invoice_reference_immutable_guard")
  try {
    await testClient.query(
      "update market.orders set invoice_reference = 'INV-CHANGED' where id = $1",
      [mktOrderId],
    )
  } catch (error) {
    invoiceReferenceMutationRejected =
      error?.code === "23514" &&
      String(error?.message).includes("order_invoice_reference_immutable")
    await testClient.query("rollback to savepoint market_invoice_reference_immutable_guard")
  }
  assert(invoiceReferenceMutationRejected, "orders.invoice_reference is immutable once issued")

  // ---- Commerce order ratings: D-04-09 rules, RLS, reveal and aggregates (EP-04-040) ----

  const ratingOrderColumns = await testClient.query(
    `select column_name
       from information_schema.columns
      where table_schema = 'market'
        and table_name = 'order_ratings'
        and column_name in (
          'rater_account_id', 'target_account_id', 'target_role', 'rater_role',
          'revealed_at', 'moderated_at', 'moderation_reason', 'moderated_by'
        )`,
  )
  assert(
    ratingOrderColumns.rowCount === 8,
    "the EP-04-010 order_ratings placeholder is extended with D-04-09 role, reveal and moderation columns",
  )
  const ratingFunctionDefs = await testClient.query(
    `select p.proname,
            p.prosecdef as definer,
            coalesce(array_to_string(p.proconfig, ','), '') as config
       from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
      where (n.nspname = 'market' and p.proname in (
               'reveal_due_order_ratings', 'reveal_all_due_order_ratings',
               'moderate_order_rating', 'public_order_rating_summary'
             ))
         or (n.nspname = 'errands' and p.proname in (
               'reveal_due_errand_ratings', 'reveal_all_due_errand_ratings',
               'moderate_errand_rating',
               'public_errand_rating_summary', 'errand_rating_context'
             ))
         or (n.nspname = 'private' and p.proname in (
               'validate_market_order_rating', 'validate_market_order_rating_response',
               'validate_errand_rating', 'validate_errand_rating_response'
             ))`,
  )
  assert(
    ratingFunctionDefs.rowCount === 13,
    "rating reveal, aggregate-refresh, moderation, aggregate and validation functions exist",
  )
  for (const row of ratingFunctionDefs.rows) {
    assert(row.definer === true, `rating function ${row.proname} is security definer`)
    assert(row.config.includes("search_path="), `rating function ${row.proname} pins search_path`)
  }
  const ratingFunctionGrants = await testClient.query(
    `select has_function_privilege('hivorr_api', 'market.reveal_due_order_ratings(uuid)', 'execute') as api_reveal_order,
            has_function_privilege('hivorr_api', 'errands.reveal_due_errand_ratings(uuid)', 'execute') as api_reveal_errand,
            has_function_privilege('hivorr_api', 'market.reveal_all_due_order_ratings()', 'execute') as api_reveal_all_order,
            has_function_privilege('hivorr_api', 'errands.reveal_all_due_errand_ratings()', 'execute') as api_reveal_all_errand,
            has_function_privilege('hivorr_worker', 'market.reveal_all_due_order_ratings()', 'execute') as worker_reveal_all_order,
            has_function_privilege('hivorr_worker', 'errands.reveal_all_due_errand_ratings()', 'execute') as worker_reveal_all_errand,
            has_function_privilege('hivorr_readonly', 'market.reveal_all_due_order_ratings()', 'execute') as readonly_reveal_all_order,
            has_function_privilege('hivorr_api', 'market.moderate_order_rating(uuid, uuid, text)', 'execute') as api_moderate_order,
            has_function_privilege('hivorr_api', 'errands.moderate_errand_rating(uuid, uuid, text)', 'execute') as api_moderate_errand,
            has_function_privilege('hivorr_api', 'market.public_order_rating_summary(uuid[])', 'execute') as api_summary_order,
            has_function_privilege('hivorr_api', 'errands.public_errand_rating_summary(uuid[])', 'execute') as api_summary_errand,
            has_function_privilege('hivorr_readonly', 'market.public_order_rating_summary(uuid[])', 'execute') as readonly_summary_order,
            has_function_privilege('hivorr_readonly', 'market.reveal_due_order_ratings(uuid)', 'execute') as readonly_reveal_order,
            has_function_privilege('hivorr_worker', 'market.moderate_order_rating(uuid, uuid, text)', 'execute') as worker_moderate_order,
            has_function_privilege('hivorr_worker', 'errands.moderate_errand_rating(uuid, uuid, text)', 'execute') as worker_moderate_errand`,
  )
  const ratingGrants = ratingFunctionGrants.rows[0]
  assert(
    ratingGrants.api_reveal_order === true &&
      ratingGrants.api_reveal_errand === true &&
      ratingGrants.api_reveal_all_order === true &&
      ratingGrants.api_reveal_all_errand === true &&
      ratingGrants.api_moderate_order === true &&
      ratingGrants.api_moderate_errand === true &&
      ratingGrants.api_summary_order === true &&
      ratingGrants.api_summary_errand === true &&
      ratingGrants.readonly_summary_order === true,
    "rating functions grant the intended API and aggregate read model execute rights",
  )
  assert(
    ratingGrants.readonly_reveal_order === false &&
      ratingGrants.worker_reveal_all_order === false &&
      ratingGrants.worker_reveal_all_errand === false &&
      ratingGrants.readonly_reveal_all_order === false &&
      ratingGrants.worker_moderate_order === false &&
      ratingGrants.worker_moderate_errand === false,
    "rating participant reveal/aggregate-refresh and moderation functions stay off readonly, worker and public roles",
  )
  const ratingViewDefs = await testClient.query(
    `select n.nspname as schema_name, c.relname, c.reloptions as options,
            has_table_privilege('hivorr_api', n.nspname || '.' || c.relname, 'select') as api_select,
            has_table_privilege('hivorr_readonly', n.nspname || '.' || c.relname, 'select') as readonly_select
       from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
      where c.relkind = 'v'
        and ((n.nspname = 'market' and c.relname = 'order_rating_summary')
          or (n.nspname = 'errands' and c.relname = 'errand_rating_summary'))`,
  )
  assert(ratingViewDefs.rowCount === 2, "order and errand aggregate rating views exist")
  for (const row of ratingViewDefs.rows) {
    assert(
      (row.options ?? []).includes("security_invoker=true"),
      `${row.schema_name}.${row.relname} is security_invoker`,
    )
    assert(row.api_select === true, `hivorr_api can select ${row.schema_name}.${row.relname}`)
    assert(
      row.readonly_select === false,
      `hivorr_readonly cannot select ${row.schema_name}.${row.relname}`,
    )
  }

  const ratingRevealShapes = await testClient.query(
    `select pg_get_function_result('market.reveal_all_due_order_ratings()'::regprocedure) as order_result,
            pg_get_function_result('errands.reveal_all_due_errand_ratings()'::regprocedure) as errand_result`,
  )
  assert(
    !ratingRevealShapes.rows[0].order_result.includes("rating integer") &&
      !ratingRevealShapes.rows[0].order_result.includes("comment") &&
      !ratingRevealShapes.rows[0].errand_result.includes("rating integer") &&
      !ratingRevealShapes.rows[0].errand_result.includes("comment"),
    "aggregate-refresh reveal functions return only transitioned identifiers/metadata, never rating value or comment",
  )
  await testClient.query("select platform.set_identity_context(null::uuid, null::uuid)")
  await expectDbSqlState(
    "select * from market.reveal_all_due_order_ratings()",
    [],
    "42501",
    "unset context cannot call the order aggregate-refresh reveal function",
  )
  await expectDbSqlState(
    "select * from errands.reveal_all_due_errand_ratings()",
    [],
    "42501",
    "unset context cannot call the errand aggregate-refresh reveal function",
  )

  await testClient.query("select platform.set_identity_context($1, $2)", [
    mktSellerId,
    mktSellerUserId,
  ])
  const ratingOrder = await testClient.query(
    `insert into market.orders
       (buyer_account_id, store_id, item_subtotal, delivery_fee, buyer_payment, delivery_address)
     values ($1, $2, 25000.0000, 0.0000, 25000.0000, '{}'::jsonb)
     returning id, status`,
    [mktBuyerId, mktStoreId],
  )
  const ratingOrderId = ratingOrder.rows[0].id
  assert(
    ratingOrder.rows[0].status === "PENDING_PAYMENT",
    "the rating probe order starts PENDING_PAYMENT",
  )
  await testClient.query(
    "insert into market.order_items (order_id, product_id, quantity) values ($1, $2, 1)",
    [ratingOrderId, mktProductId],
  )
  await testClient.query("update market.orders set status = 'PAID' where id = $1", [ratingOrderId])
  await testClient.query("update market.orders set status = 'ACCEPTED' where id = $1", [
    ratingOrderId,
  ])
  await testClient.query("update market.orders set status = 'READY_FOR_DISPATCH' where id = $1", [
    ratingOrderId,
  ])
  await testClient.query(
    "update market.orders set status = 'DISPATCHED', rider_account_id = $2 where id = $1",
    [ratingOrderId, mktRiderId],
  )
  await testClient.query("update market.orders set status = 'DELIVERED' where id = $1", [
    ratingOrderId,
  ])

  await testClient.query("set local role hivorr_api")
  await testClient.query("select platform.set_identity_context($1, $2)", [
    mktBuyerId,
    mktBuyerUserId,
  ])
  let incompleteOrderRatingRejected = false
  await testClient.query("savepoint rating_incomplete_order_guard")
  try {
    await testClient.query(
      `insert into market.order_ratings
         (order_id, rater_account_id, target_account_id, target_role, rating, comment)
       values ($1, $2, $3, 'seller', 5, 'Too early')`,
      [ratingOrderId, mktBuyerId, mktSellerId],
    )
  } catch (error) {
    incompleteOrderRatingRejected =
      error?.code === "23514" && String(error?.message).includes("rating_context_not_completed")
    await testClient.query("rollback to savepoint rating_incomplete_order_guard")
  }
  assert(incompleteOrderRatingRejected, "a delivered but uncompleted order rejects ratings")
  await testClient.query("reset role")
  const completedRatingOrder = await testClient.query(
    "update market.orders set status = 'COMPLETED' where id = $1 returning completed_at",
    [ratingOrderId],
  )
  assert(
    completedRatingOrder.rows[0].completed_at !== null,
    "the rating probe order completes with a server timestamp",
  )

  await testClient.query("set local role hivorr_api")
  await testClient.query("select platform.set_identity_context($1, $2)", [
    mktBuyerId,
    mktBuyerUserId,
  ])
  for (const [ratingValue, comment, pattern] of [
    [6, null, /order_ratings_rating_check/],
    [0, null, /order_ratings_rating_check/],
    [5, "See private-documents/market/evidence", /order_ratings_comment_check/],
    [5, "Contact buyer@example.test", /order_ratings_comment_check/],
    [5, "https://storage.example/signed", /order_ratings_comment_check/],
  ]) {
    let ratingConstraintRejected = false
    await testClient.query("savepoint rating_constraint_guard")
    try {
      await testClient.query(
        `insert into market.order_ratings
           (order_id, rater_account_id, target_account_id, target_role, rating, comment)
         values ($1, $2, $3, 'seller', $4, $5)`,
        [ratingOrderId, mktBuyerId, mktSellerId, ratingValue, comment],
      )
    } catch (error) {
      ratingConstraintRejected = error?.code === "23514" && pattern.test(String(error?.message))
      await testClient.query("rollback to savepoint rating_constraint_guard")
    }
    assert(
      ratingConstraintRejected,
      `invalid D-04-09 order rating content (${pattern.source}) is rejected`,
    )
  }

  let invalidOrderPairRejected = false
  await testClient.query("savepoint rating_order_pair_guard")
  try {
    await testClient.query(
      `insert into market.order_ratings
         (order_id, rater_account_id, target_account_id, target_role, rating)
       values ($1, $2, $3, 'buyer', 5)`,
      [ratingOrderId, mktBuyerId, mktSellerId],
    )
  } catch (error) {
    invalidOrderPairRejected =
      error?.code === "23514" && String(error?.message).includes("rating_pair_invalid")
    await testClient.query("rollback to savepoint rating_order_pair_guard")
  }
  assert(
    invalidOrderPairRejected,
    "the order rating pair matrix rejects a buyer-to-buyer-role target",
  )

  const buyerSellerRating = await testClient.query(
    `insert into market.order_ratings
       (order_id, rater_account_id, target_account_id, target_role, rating, comment)
     values ($1, $2, $3, 'seller', 5, 'Well packed and on time')
     returning id, status, rater_role`,
    [ratingOrderId, mktBuyerId, mktSellerId],
  )
  const buyerSellerRatingId = buyerSellerRating.rows[0].id
  assert(
    buyerSellerRating.rows[0].status === "SUBMITTED" &&
      buyerSellerRating.rows[0].rater_role === "buyer",
    "the buyer-to-seller order rating starts SUBMITTED with a server-derived buyer role",
  )
  let duplicateOrderRatingRejected = false
  await testClient.query("savepoint rating_order_duplicate_guard")
  try {
    await testClient.query(
      `insert into market.order_ratings
         (order_id, rater_account_id, target_account_id, target_role, rating)
       values ($1, $2, $3, 'seller', 4)`,
      [ratingOrderId, mktBuyerId, mktSellerId],
    )
  } catch (error) {
    duplicateOrderRatingRejected = error?.code === "23505"
    await testClient.query("rollback to savepoint rating_order_duplicate_guard")
  }
  assert(duplicateOrderRatingRejected, "one order rating per rater per target role is enforced")

  const buyerRiderRating = await testClient.query(
    `insert into market.order_ratings
       (order_id, rater_account_id, target_account_id, target_role, rating, comment)
     values ($1, $2, $3, 'rider', 4, 'Careful delivery')
     returning id, status, rater_role`,
    [ratingOrderId, mktBuyerId, mktRiderId],
  )
  const buyerRiderRatingId = buyerRiderRating.rows[0].id
  assert(
    buyerRiderRating.rows[0].status === "SUBMITTED" &&
      buyerRiderRating.rows[0].rater_role === "buyer",
    "a buyer may also submit a separate rating for the order rider",
  )

  await testClient.query("select platform.set_identity_context($1, $2)", [
    mktSellerId,
    mktSellerUserId,
  ])
  const sellerSubmittedHidden = await testClient.query(
    "select count(*)::int as count from market.order_ratings where order_id = $1",
    [ratingOrderId],
  )
  assert(
    sellerSubmittedHidden.rows[0].count === 0,
    "the counterparty cannot read SUBMITTED order ratings before reveal",
  )
  await testClient.query("select platform.set_identity_context($1, $2)", [
    mktOutsiderId,
    mktOutsiderUserId,
  ])
  const outsiderSubmittedHidden = await testClient.query(
    "select count(*)::int as count from market.order_ratings where order_id = $1",
    [ratingOrderId],
  )
  assert(
    outsiderSubmittedHidden.rows[0].count === 0,
    "an outsider cannot read SUBMITTED order ratings",
  )
  const preRevealOrderSummary = await testClient.query(
    "select count(*)::int as count from market.public_order_rating_summary(array[$1::uuid])",
    [mktSellerId],
  )
  assert(
    preRevealOrderSummary.rows[0].count === 0,
    "SUBMITTED order ratings are excluded from server-computed aggregates",
  )
  let apiOrderRatingUpdateRejected = false
  await testClient.query("savepoint rating_api_mutation_guard")
  try {
    await testClient.query("update market.order_ratings set comment = 'Edited' where id = $1", [
      buyerSellerRatingId,
    ])
  } catch (error) {
    apiOrderRatingUpdateRejected = error?.code === "42501"
    await testClient.query("rollback to savepoint rating_api_mutation_guard")
  }
  assert(
    apiOrderRatingUpdateRejected,
    "the api role has no direct update path on submitted order ratings",
  )

  await testClient.query("select platform.set_identity_context($1, $2)", [
    mktBuyerId,
    mktBuyerUserId,
  ])
  const buyerOwnSubmitted = await testClient.query(
    "select count(*)::int as count from market.order_ratings where order_id = $1",
    [ratingOrderId],
  )
  assert(buyerOwnSubmitted.rows[0].count === 2, "a rater reads their own SUBMITTED order ratings")

  await testClient.query("select platform.set_identity_context($1, $2)", [
    mktSellerId,
    mktSellerUserId,
  ])
  let sellerRiderPairRejected = false
  await testClient.query("savepoint rating_seller_rider_guard")
  try {
    await testClient.query(
      `insert into market.order_ratings
         (order_id, rater_account_id, target_account_id, target_role, rating)
       values ($1, $2, $3, 'rider', 5)`,
      [ratingOrderId, mktSellerId, mktRiderId],
    )
  } catch (error) {
    sellerRiderPairRejected =
      error?.code === "23514" && String(error?.message).includes("rating_pair_invalid")
    await testClient.query("rollback to savepoint rating_seller_rider_guard")
  }
  assert(sellerRiderPairRejected, "seller-to-rider order ratings are not an allowed D-04-09 pair")
  const sellerBuyerRating = await testClient.query(
    `insert into market.order_ratings
       (order_id, rater_account_id, target_account_id, target_role, rating, comment)
     values ($1, $2, $3, 'buyer', 4, 'Paid promptly')
     returning id, status, rater_role`,
    [ratingOrderId, mktSellerId, mktBuyerId],
  )
  const sellerBuyerRatingId = sellerBuyerRating.rows[0].id
  assert(
    sellerBuyerRating.rows[0].rater_role === "seller",
    "seller-to-buyer derives the seller role",
  )
  await testClient.query("select platform.set_identity_context($1, $2)", [
    mktOutsiderId,
    mktOutsiderUserId,
  ])
  await expectDbSqlState(
    "select * from market.reveal_due_order_ratings($1::uuid)",
    [ratingOrderId],
    "42501",
    "an outsider cannot reveal order ratings for another account's order",
  )
  assert(
    (
      await testClient.query(
        "select count(*)::int as count from market.reveal_all_due_order_ratings()",
      )
    ).rows[0].count === 0,
    "the aggregate-refresh reveal only touches the caller's own order contexts",
  )
  await testClient.query("select platform.set_identity_context($1, $2)", [
    mktSellerId,
    mktSellerUserId,
  ])
  await expectDbSqlState(
    "select * from market.reveal_due_order_ratings(null::uuid)",
    [],
    "42501",
    "null-context order rating reveal is refused",
  )
  await expectDbSqlState(
    "select * from market.reveal_due_order_ratings('00000000-0000-4000-8000-000000000001'::uuid)",
    [],
    "42501",
    "a foreign or unknown order id cannot be revealed by a non-participant",
  )
  const orderPairRevealed = await testClient.query(
    "select rating_id, trigger_reason from market.reveal_due_order_ratings($1::uuid) order by rating_id",
    [ratingOrderId],
  )
  const orderPairRevealedIds = new Set(orderPairRevealed.rows.map((row) => row.rating_id))
  assert(
    orderPairRevealed.rowCount === 2 &&
      orderPairRevealedIds.has(buyerSellerRatingId) &&
      orderPairRevealedIds.has(sellerBuyerRatingId) &&
      orderPairRevealed.rows.every((row) => row.trigger_reason === "BOTH_SUBMITTED"),
    "buyer-seller ratings reveal together once both submit",
  )
  const buyerRiderStillHidden = await testClient.query(
    "select count(*)::int as count from market.order_ratings where id = $1",
    [buyerRiderRatingId],
  )
  assert(
    buyerRiderStillHidden.rows[0].count === 0,
    "revealing one pair leaves the other pair hidden while its counterparty has not submitted",
  )
  const sellerReadsRevealedCounterparty = await testClient.query(
    "select count(*)::int as count from market.order_ratings where id = $1",
    [buyerSellerRatingId],
  )
  assert(
    sellerReadsRevealedCounterparty.rows[0].count === 1,
    "the reviewed party can read a revealed order rating",
  )
  const sellerCannotReadOtherPair = await testClient.query(
    "select count(*)::int as count from market.order_ratings where id = $1",
    [buyerRiderRatingId],
  )
  assert(
    sellerCannotReadOtherPair.rows[0].count === 0,
    "a non-counterparty cannot read an unrevealed pair rating",
  )
  await testClient.query("select platform.set_identity_context($1, $2)", [
    mktOutsiderId,
    mktOutsiderUserId,
  ])
  assert(
    (
      await testClient.query(
        "select count(*)::int as count from market.order_ratings where order_id = $1",
        [ratingOrderId],
      )
    ).rows[0].count === 0,
    "an outsider cannot read another account's revealed order ratings",
  )

  await testClient.query("select platform.set_identity_context($1, $2)", [
    mktRiderId,
    mktRiderUserId,
  ])
  let riderSellerPairRejected = false
  await testClient.query("savepoint rating_rider_seller_guard")
  try {
    await testClient.query(
      `insert into market.order_ratings
         (order_id, rater_account_id, target_account_id, target_role, rating)
       values ($1, $2, $3, 'seller', 5)`,
      [ratingOrderId, mktRiderId, mktSellerId],
    )
  } catch (error) {
    riderSellerPairRejected =
      error?.code === "23514" && String(error?.message).includes("rating_pair_invalid")
    await testClient.query("rollback to savepoint rating_rider_seller_guard")
  }
  assert(riderSellerPairRejected, "rider-to-seller order ratings are not an allowed D-04-09 pair")
  const riderBuyerRating = await testClient.query(
    `insert into market.order_ratings
       (order_id, rater_account_id, target_account_id, target_role, rating, comment)
     values ($1, $2, $3, 'buyer', 3, 'Smooth handoff')
     returning id, status, rater_role`,
    [ratingOrderId, mktRiderId, mktBuyerId],
  )
  const riderBuyerRatingId = riderBuyerRating.rows[0].id
  assert(riderBuyerRating.rows[0].rater_role === "rider", "rider-to-buyer derives the rider role")
  const riderPairRevealed = await testClient.query(
    "select rating_id, trigger_reason from market.reveal_due_order_ratings($1::uuid) order by rating_id",
    [ratingOrderId],
  )
  const riderPairRevealedIds = new Set(riderPairRevealed.rows.map((row) => row.rating_id))
  assert(
    riderPairRevealed.rowCount === 2 &&
      riderPairRevealedIds.has(buyerRiderRatingId) &&
      riderPairRevealedIds.has(riderBuyerRatingId) &&
      riderPairRevealed.rows.every((row) => row.trigger_reason === "BOTH_SUBMITTED"),
    "buyer-rider ratings reveal together once both submit",
  )

  const orderAggregates = await testClient.query(
    `select target_account_id, target_role, rating_count, rating_average::text as rating_average
       from market.public_order_rating_summary(array[$1::uuid, $2::uuid, $3::uuid])
      order by target_role`,
    [mktSellerId, mktBuyerId, mktRiderId],
  )
  assert(
    orderAggregates.rowCount === 3 &&
      orderAggregates.rows[0].target_role === "buyer" &&
      orderAggregates.rows[0].rating_count === 2 &&
      Number(orderAggregates.rows[0].rating_average) === 3.5 &&
      orderAggregates.rows[1].target_role === "rider" &&
      orderAggregates.rows[1].rating_count === 1 &&
      Number(orderAggregates.rows[1].rating_average) === 4 &&
      orderAggregates.rows[2].target_role === "seller" &&
      orderAggregates.rows[2].rating_count === 1 &&
      Number(orderAggregates.rows[2].rating_average) === 5,
    "server-computed order aggregates return buyer, rider and seller counts and averages",
  )
  const orderAggregateView = await testClient.query(
    `select target_role, rating_count, rating_average::text as rating_average
       from market.order_rating_summary
      where target_account_id = any(array[$1::uuid, $2::uuid, $3::uuid]::uuid[])
      order by target_role`,
    [mktSellerId, mktBuyerId, mktRiderId],
  )
  assert(
    orderAggregateView.rowCount === 3 &&
      orderAggregateView.rows[0].rating_count === 2 &&
      Number(orderAggregateView.rows[0].rating_average) === 3.5,
    "the security_invoker order aggregate view exposes the same revealed aggregates",
  )

  await testClient.query("select platform.set_identity_context($1, $2)", [
    mktSellerId,
    mktSellerUserId,
  ])
  const orderRatingResponse = await testClient.query(
    `insert into market.order_rating_responses (rating_id, responder_account_id, body)
     values ($1, $2, 'Thank you for the kind feedback') returning id, body`,
    [buyerSellerRatingId, mktSellerId],
  )
  assert(
    orderRatingResponse.rows[0].id !== undefined,
    "the reviewed party can respond once to a revealed order rating",
  )
  let duplicateOrderResponseRejected = false
  await testClient.query("savepoint rating_response_duplicate_guard")
  try {
    await testClient.query(
      `insert into market.order_rating_responses (rating_id, responder_account_id, body)
       values ($1, $2, 'Second response')`,
      [buyerSellerRatingId, mktSellerId],
    )
  } catch (error) {
    duplicateOrderResponseRejected = error?.code === "23505"
    await testClient.query("rollback to savepoint rating_response_duplicate_guard")
  }
  assert(duplicateOrderResponseRejected, "one order rating response per rating is enforced")
  await testClient.query("select platform.set_identity_context($1, $2)", [
    mktBuyerId,
    mktBuyerUserId,
  ])
  let nonTargetOrderResponseRejected = false
  await testClient.query("savepoint rating_response_responder_guard")
  try {
    await testClient.query(
      `insert into market.order_rating_responses (rating_id, responder_account_id, body)
       values ($1, $2, 'Not the reviewed party')`,
      [buyerSellerRatingId, mktBuyerId],
    )
  } catch (error) {
    nonTargetOrderResponseRejected = error?.code === "42501" || error?.code === "23514"
    await testClient.query("rollback to savepoint rating_response_responder_guard")
  }
  assert(nonTargetOrderResponseRejected, "only the reviewed party may respond to an order rating")
  await testClient.query("select platform.set_identity_context($1, $2)", [
    mktRiderId,
    mktRiderUserId,
  ])
  let privateOrderResponseRejected = false
  await testClient.query("savepoint rating_response_private_guard")
  try {
    await testClient.query(
      `insert into market.order_rating_responses (rating_id, responder_account_id, body)
       values ($1, $2, 'See private-documents/market/proof')`,
      [buyerRiderRatingId, mktRiderId],
    )
  } catch (error) {
    privateOrderResponseRejected =
      error?.code === "23514" &&
      String(error?.message).includes("order_rating_responses_body_check")
    await testClient.query("rollback to savepoint rating_response_private_guard")
  }
  assert(privateOrderResponseRejected, "order rating responses reject private-document references")
  let apiOrderResponseUpdateRejected = false
  await testClient.query("savepoint rating_response_api_update_guard")
  try {
    await testClient.query(
      "update market.order_rating_responses set body = 'Edited' where id = $1",
      [orderRatingResponse.rows[0].id],
    )
  } catch (error) {
    apiOrderResponseUpdateRejected = error?.code === "42501"
    await testClient.query("rollback to savepoint rating_response_api_update_guard")
  }
  assert(apiOrderResponseUpdateRejected, "the api role cannot update an order rating response")
  await testClient.query("select platform.set_identity_context($1, $2)", [
    mktOutsiderId,
    mktOutsiderUserId,
  ])
  assert(
    (
      await testClient.query(
        "select count(*)::int as count from market.order_rating_responses where id = $1",
        [orderRatingResponse.rows[0].id],
      )
    ).rows[0].count === 0,
    "an outsider cannot read another account's revealed order rating response",
  )

  await testClient.query("select platform.set_identity_context($1, $2)", [
    mktBuyerId,
    mktBuyerUserId,
  ])
  let unpermittedOrderModerationRejected = false
  await testClient.query("savepoint rating_order_moderation_permission_guard")
  try {
    await testClient.query("select * from market.moderate_order_rating($1, $2, $3)", [
      mktBuyerUserId,
      buyerSellerRatingId,
      "Abusive language",
    ])
  } catch (error) {
    unpermittedOrderModerationRejected = error?.code === "42501"
    await testClient.query("rollback to savepoint rating_order_moderation_permission_guard")
  }
  assert(
    unpermittedOrderModerationRejected,
    "order rating moderation requires admin.dispute.resolve",
  )

  await testClient.query("select platform.set_identity_context($1, $2)", [
    snapshotAccount.rows[0].id,
    actorId,
  ])
  const moderatedOrderRating = await testClient.query(
    "select id, status, previous_status, changed, moderation_reason from market.moderate_order_rating($1, $2, $3)",
    [actorId, buyerSellerRatingId, "Abusive language"],
  )
  assert(
    moderatedOrderRating.rows[0]?.status === "MODERATED" &&
      moderatedOrderRating.rows[0]?.previous_status === "REVEALED" &&
      moderatedOrderRating.rows[0]?.changed === true &&
      moderatedOrderRating.rows[0]?.moderation_reason === "Abusive language",
    "a permitted moderator hides an order rating with a reason",
  )
  const repeatOrderModeration = await testClient.query(
    "select status, changed from market.moderate_order_rating($1, $2, $3)",
    [actorId, buyerSellerRatingId, "Abusive language"],
  )
  assert(
    repeatOrderModeration.rows[0]?.changed === false,
    "repeated order rating moderation is a no-op",
  )

  const moderatedOrderSummary = await testClient.query(
    "select count(*)::int as count from market.public_order_rating_summary(array[$1::uuid])",
    [mktSellerId],
  )
  assert(
    moderatedOrderSummary.rows[0].count === 0,
    "MODERATED order ratings are excluded from server-computed aggregates",
  )
  const moderatedOrderView = await testClient.query(
    "select count(*)::int as count from market.order_rating_summary where target_account_id = $1",
    [mktSellerId],
  )
  assert(
    moderatedOrderView.rows[0].count === 0,
    "MODERATED order ratings are excluded from the aggregate view",
  )
  await testClient.query("select platform.set_identity_context($1, $2)", [
    mktSellerId,
    mktSellerUserId,
  ])
  const moderatedHiddenFromTarget = await testClient.query(
    "select count(*)::int as count from market.order_ratings where id = $1",
    [buyerSellerRatingId],
  )
  assert(
    moderatedHiddenFromTarget.rows[0].count === 0,
    "a MODERATED order rating is hidden from its target",
  )
  await testClient.query("select platform.set_identity_context($1, $2)", [
    mktOutsiderId,
    mktOutsiderUserId,
  ])
  const moderatedHiddenFromPublic = await testClient.query(
    "select count(*)::int as count from market.order_ratings where id = $1",
    [buyerSellerRatingId],
  )
  assert(
    moderatedHiddenFromPublic.rows[0].count === 0,
    "a MODERATED order rating is hidden from the public",
  )
  await testClient.query("select platform.set_identity_context($1, $2)", [
    mktBuyerId,
    mktBuyerUserId,
  ])
  const moderatedVisibleToRater = await testClient.query(
    "select status from market.order_ratings where id = $1",
    [buyerSellerRatingId],
  )
  assert(
    moderatedVisibleToRater.rows[0]?.status === "MODERATED",
    "the rater retains visibility of their own MODERATED order rating",
  )

  await testClient.query("reset role")
  let orderResponseMutationRejected = false
  await testClient.query("savepoint rating_response_append_only_guard")
  try {
    await testClient.query(
      "update market.order_rating_responses set body = 'Edited' where id = $1",
      [orderRatingResponse.rows[0].id],
    )
  } catch (error) {
    orderResponseMutationRejected =
      error?.code === "42501" && String(error?.message).includes("rating_response_append_only")
    await testClient.query("rollback to savepoint rating_response_append_only_guard")
  }
  assert(
    orderResponseMutationRejected,
    "order rating responses are append-only even for the table owner",
  )

  await testClient.query("rollback")

  // ---- Errands requester schema, constraints and RLS (EP-04-014) ----
  const errandsTables = await testClient.query(
    "select tablename from pg_tables where schemaname = 'errands' order by tablename",
  )
  const errandsTableNames = errandsTables.rows.map((row) => row.tablename)
  const expectedErrandsTables = [
    "errand_events",
    "errand_rating_responses",
    "errand_ratings",
    "errand_request_details",
    "errand_requests",
  ]
  assert(
    JSON.stringify(errandsTableNames) === JSON.stringify(expectedErrandsTables),
    "the errands schema has exactly errand requests, details, events and rating tables",
  )
  const errandsRls = await testClient.query(
    `select c.relname, c.relrowsecurity as enabled, c.relforcerowsecurity as forced
       from pg_class c
      where c.relnamespace = 'errands'::regnamespace and c.relkind = 'r'`,
  )
  const errandsRlsByTable = new Map(errandsRls.rows.map((row) => [row.relname, row]))
  const errandsComments = await testClient.query(
    `select c.relname, obj_description(c.oid, 'pg_class') as comment
       from pg_class c
      where c.relnamespace = 'errands'::regnamespace and c.relkind = 'r'`,
  )
  for (const table of expectedErrandsTables) {
    const row = errandsRlsByTable.get(table)
    assert(row?.enabled === true, `errands.${table} enables row level security`)
    assert(row?.forced === true, `errands.${table} forces row level security`)
    const commentRow = errandsComments.rows.find((entry) => entry.relname === table)
    assert(
      typeof commentRow?.comment === "string" && commentRow.comment.trim().length > 0,
      `errands.${table} has a table comment`,
    )
  }
  const expectedErrandsPolicies = {
    errand_events: ["INSERT", "SELECT"],
    errand_rating_responses: ["INSERT", "SELECT"],
    errand_ratings: ["INSERT", "SELECT"],
    errand_request_details: ["INSERT", "SELECT", "UPDATE"],
    errand_requests: ["INSERT", "SELECT", "UPDATE"],
  }
  const errandsPolicyRows = await testClient.query(
    "select tablename, cmd from pg_policies where schemaname = 'errands' and policyname not like '%_definer_%' order by tablename, cmd",
  )
  const errandsPoliciesByTable = new Map()
  for (const row of errandsPolicyRows.rows) {
    const commands = errandsPoliciesByTable.get(row.tablename) ?? []
    commands.push(row.cmd)
    errandsPoliciesByTable.set(row.tablename, commands)
  }
  for (const [table, commands] of Object.entries(expectedErrandsPolicies)) {
    assert(
      JSON.stringify(errandsPoliciesByTable.get(table) ?? []) ===
        JSON.stringify([...commands].sort()),
      `errands.${table} has one policy per permitted operation`,
    )
  }
  const errandsDefinerPolicies = await testClient.query(
    "select count(*)::int as count from pg_policies where schemaname = 'errands' and policyname like '%_definer_%'",
  )
  assert(
    errandsDefinerPolicies.rows[0].count === 6,
    "errands has narrow definer read/write policies for dispatch, lifecycle linkage and ratings",
  )
  const errandsForeignKeys = await testClient.query(
    `select c.conname, c.confdeltype, n.nspname as target_schema, rt.relname as target_table
       from pg_constraint c
       join pg_class t on t.oid = c.conrelid
       join pg_namespace tn on tn.oid = t.relnamespace
       join pg_class rt on rt.oid = c.confrelid
       join pg_namespace n on n.oid = rt.relnamespace
      where tn.nspname = 'errands' and c.contype = 'f'`,
  )
  assert(errandsForeignKeys.rowCount > 0, "errands tables declare foreign keys")
  for (const row of errandsForeignKeys.rows) {
    assert(
      ["identity", "errands"].includes(row.target_schema),
      `errands FK ${row.conname} targets an approved schema (${row.target_schema}.${row.target_table})`,
    )
    assert(row.confdeltype === "r", `errands FK ${row.conname} uses on delete restrict`)
  }
  const errandsIndexes = await testClient.query(
    "select indexname from pg_indexes where schemaname = 'errands'",
  )
  const errandsIndexNames = new Set(errandsIndexes.rows.map((row) => row.indexname))
  for (const index of [
    "errand_requests_requester_created_idx",
    "errand_requests_requester_status_idx",
    "errand_requests_pool_idx",
    "errand_request_details_requester_idx",
    "errand_events_errand_idx",
    "errand_ratings_errand_idx",
    "errand_ratings_rater_idx",
    "errand_ratings_target_idx",
    "errand_rating_responses_responder_idx",
  ]) {
    assert(errandsIndexNames.has(index), `errands index ${index} exists`)
  }
  const errandsTriggers = await testClient.query(
    `select tgname from pg_trigger
      where tgrelid in (
        select c.oid from pg_class c
         where c.relnamespace = 'errands'::regnamespace and c.relkind = 'r'
      ) and not tgisinternal`,
  )
  const errandsTriggerNames = new Set(errandsTriggers.rows.map((row) => row.tgname))
  for (const trigger of [
    "errand_requests_touch_updated_at",
    "errand_request_details_touch_updated_at",
    "errand_requests_validate",
    "errand_request_details_validate",
    "errand_events_validate",
    "errand_events_append_only",
    "errand_requests_retain",
    "errand_request_details_retain",
    "errand_ratings_validate",
    "errand_ratings_retain",
    "errand_rating_responses_validate",
    "errand_rating_responses_append_only",
  ]) {
    assert(errandsTriggerNames.has(trigger), `errands trigger ${trigger} exists`)
  }
  const errandsTablePrivileges = await testClient.query(
    `select t.table_name,
            has_table_privilege('hivorr_api', 'errands.' || t.table_name, 'select') as api_select,
            has_table_privilege('hivorr_api', 'errands.' || t.table_name, 'insert') as api_insert,
            has_table_privilege('hivorr_api', 'errands.' || t.table_name, 'update') as api_update,
            has_table_privilege('hivorr_api', 'errands.' || t.table_name, 'delete') as api_delete,
            has_table_privilege('hivorr_api', 'errands.' || t.table_name, 'truncate') as api_truncate,
            has_table_privilege('hivorr_readonly', 'errands.' || t.table_name, 'select') as readonly_select,
            has_table_privilege('hivorr_readonly', 'errands.' || t.table_name, 'insert') as readonly_insert
       from information_schema.tables t
      where t.table_schema = 'errands' and t.table_type = 'BASE TABLE'`,
  )
  const errandsPrivilegesByTable = new Map(
    errandsTablePrivileges.rows.map((row) => [row.table_name, row]),
  )
  for (const table of expectedErrandsTables) {
    const privileges = errandsPrivilegesByTable.get(table)
    assert(privileges?.api_select === true, `api may select errands.${table}`)
    assert(privileges?.api_insert === false, `api insert on errands.${table} is column-scoped only`)
    assert(privileges?.api_update === false, `api update on errands.${table} is column-scoped only`)
    assert(privileges?.api_delete === false, `api cannot delete errands.${table}`)
    assert(privileges?.api_truncate === false, `api cannot truncate errands.${table}`)
    assert(privileges?.readonly_select === false, `readonly cannot select errands.${table}`)
    assert(privileges?.readonly_insert === false, `readonly cannot insert errands.${table}`)
  }
  for (const [table, column, operation, allowed] of [
    ["errand_requests", "requester_account_id", "insert", true],
    ["errand_requests", "title", "insert", true],
    ["errand_requests", "status", "insert", false],
    ["errand_requests", "quoted_fee_amount", "insert", false],
    ["errand_requests", "assigned_provider_account_id", "insert", false],
    ["errand_requests", "status", "update", true],
    ["errand_requests", "quoted_fee_amount", "update", true],
    ["errand_requests", "distance_km", "update", true],
    ["errand_requests", "assigned_provider_account_id", "update", true],
    ["errand_requests", "requester_account_id", "update", false],
    ["errand_requests", "created_at", "update", false],
    ["errand_requests", "distance_km", "insert", false],
    ["errand_request_details", "errand_id", "insert", true],
    ["errand_request_details", "description", "insert", true],
    ["errand_request_details", "pickup_address", "insert", true],
    ["errand_request_details", "cancellation_reason", "insert", false],
    ["errand_request_details", "cancellation_reason", "update", true],
    ["errand_request_details", "description", "update", true],
    ["errand_request_details", "requester_account_id", "update", false],
    ["errand_events", "errand_id", "insert", true],
    ["errand_events", "status", "insert", true],
    ["errand_events", "summary", "insert", true],
    ["errand_events", "occurred_at", "insert", false],
    ["errand_events", "status", "update", false],
    ["errand_events", "summary", "update", false],
    ["errand_ratings", "errand_id", "insert", true],
    ["errand_ratings", "rater_account_id", "insert", true],
    ["errand_ratings", "target_account_id", "insert", true],
    ["errand_ratings", "target_role", "insert", true],
    ["errand_ratings", "rating", "insert", true],
    ["errand_ratings", "comment", "insert", true],
    ["errand_ratings", "status", "insert", false],
    ["errand_ratings", "rater_role", "insert", false],
    ["errand_ratings", "revealed_at", "insert", false],
    ["errand_ratings", "moderated_at", "insert", false],
    ["errand_ratings", "moderation_reason", "insert", false],
    ["errand_ratings", "moderated_by", "insert", false],
    ["errand_ratings", "rating", "update", false],
    ["errand_rating_responses", "rating_id", "insert", true],
    ["errand_rating_responses", "responder_account_id", "insert", true],
    ["errand_rating_responses", "body", "insert", true],
    ["errand_rating_responses", "id", "insert", false],
    ["errand_rating_responses", "created_at", "insert", false],
    ["errand_rating_responses", "body", "update", false],
  ]) {
    const result = await testClient.query(
      `select has_column_privilege('hivorr_api', 'errands.${table}', '${column}', '${operation}') as allowed`,
    )
    assert(
      result.rows[0].allowed === allowed,
      `api ${operation} on errands.${table}.${column} is ${allowed}`,
    )
  }

  await testClient.query("begin")
  const errRequester = await testClient.query(
    "insert into identity.accounts (legal_name, kyc_tier) values ('Errand Requester', 'tier_1') returning id",
  )
  const errRequesterId = errRequester.rows[0].id
  const errRequesterUser = await testClient.query(
    "insert into identity.users (account_id, email) values ($1, 'errand-requester@example.test') returning id",
    [errRequesterId],
  )
  const errRequesterUserId = errRequesterUser.rows[0].id
  const errProvider = await testClient.query(
    "insert into identity.accounts (legal_name, kyc_tier) values ('Errand Provider', 'tier_0') returning id",
  )
  const errProviderId = errProvider.rows[0].id
  const errProviderUser = await testClient.query(
    "insert into identity.users (account_id, email) values ($1, 'errand-provider@example.test') returning id",
    [errProviderId],
  )
  const errProviderUserId = errProviderUser.rows[0].id
  const errOutsider = await testClient.query(
    "insert into identity.accounts (legal_name) values ('Errand Outsider') returning id",
  )
  const errOutsiderId = errOutsider.rows[0].id
  const errOutsiderUser = await testClient.query(
    "insert into identity.users (account_id, email) values ($1, 'errand-outsider@example.test') returning id",
    [errOutsiderId],
  )
  const errOutsiderUserId = errOutsiderUser.rows[0].id
  await testClient.query(
    `insert into profile.activity_activations (account_id, activity_id, state)
     values ($1, 'errands.request', 'ACTIVE'), ($2, 'logistics.provide', 'ACTIVE')`,
    [errRequesterId, errProviderId],
  )
  const errPickup = JSON.stringify({
    recipientName: "Amara Diallo",
    phone: "+2348000000000",
    addressLine1: "12 Marina Road",
    city: "Lagos",
    state: "Lagos",
    country: "NG",
  })
  const errDropoff = JSON.stringify({
    recipientName: "Tunde Bakare",
    phone: "+2348000000001",
    addressLine1: "15 Adeola Odeku Street",
    city: "Abuja",
    state: "FCT",
    country: "NG",
  })

  await testClient.query("savepoint errands_probe")
  await testClient.query("set local role hivorr_api")
  await testClient.query("select platform.set_identity_context($1, $2)", [
    errRequesterId,
    errRequesterUserId,
  ])
  const errCreated = await testClient.query(
    `insert into errands.errand_requests
       (requester_account_id, title, pickup_area, dropoff_area, weight_kg, currency)
     values ($1, 'Pick up sealed documents', 'Lagos, Lagos', 'Abuja, FCT', 1.500, 'NGN')
     returning id, status, refund_route, submitted_at, created_at`,
    [errRequesterId],
  )
  const errRequestId = errCreated.rows[0].id
  assert(errCreated.rows[0].status === "DRAFT", "errand starts in DRAFT")
  assert(errCreated.rows[0].refund_route === null, "draft errand has no refund route")
  await testClient.query(
    `insert into errands.errand_request_details
       (errand_id, requester_account_id, description, pickup_address, dropoff_address)
     values ($1, $2, 'Collect the sealed envelope.', $3::jsonb, $4::jsonb)`,
    [errRequestId, errRequesterId, errPickup, errDropoff],
  )
  const errDraftEvent = await testClient.query(
    `insert into errands.errand_events (errand_id, status, summary, actor_account_id)
     values ($1, 'DRAFT', 'Errand draft created', $2) returning id`,
    [errRequestId, errRequesterId],
  )
  const errDraftEventId = errDraftEvent.rows[0].id
  assert(
    (
      await testClient.query(
        "select count(*)::int as count from errands.errand_requests where id = $1",
        [errRequestId],
      )
    ).rows[0].count === 1,
    "owner reads own errand request",
  )
  assert(
    (
      await testClient.query(
        "select count(*)::int as count from errands.errand_request_details where errand_id = $1",
        [errRequestId],
      )
    ).rows[0].count === 1,
    "owner reads own exact details",
  )

  await testClient.query("select platform.set_identity_context($1, $2)", [
    errProviderId,
    errProviderUserId,
  ])
  for (const table of ["errand_requests", "errand_request_details", "errand_events"]) {
    const hidden = await testClient.query(`select count(*)::int as count from errands.${table}`)
    assert(hidden.rows[0].count === 0, `rls hides draft ${table} from a non-owner`)
  }
  const outsiderUpdate = await testClient.query(
    "update errands.errand_requests set title = 'Hijacked' where id = $1",
    [errRequestId],
  )
  assert(outsiderUpdate.rowCount === 0, "rls refuses another account's errand update")
  let outsiderInsertRejected = false
  await testClient.query("savepoint errands_outsider_insert_guard")
  try {
    await testClient.query(
      `insert into errands.errand_requests
         (requester_account_id, title, pickup_area, dropoff_area, weight_kg, currency)
       values ($1, 'Forged errand', 'Lagos, Lagos', 'Lagos, Lagos', 1.000, 'NGN')`,
      [errOutsiderId],
    )
  } catch (error) {
    outsiderInsertRejected = error?.code === "42501"
    await testClient.query("rollback to savepoint errands_outsider_insert_guard")
  }
  assert(outsiderInsertRejected, "rls refuses an errand insert for another account")

  await testClient.query("select platform.set_identity_context($1, $2)", [
    errRequesterId,
    errRequesterUserId,
  ])
  const errUpdated = await testClient.query(
    "update errands.errand_requests set title = 'Deliver sealed envelope' where id = $1 returning title",
    [errRequestId],
  )
  assert(errUpdated.rows[0].title === "Deliver sealed envelope", "owner edits draft title")
  let illegalDraftTransitionRejected = false
  await testClient.query("savepoint errands_transition_guard")
  try {
    await testClient.query(
      "update errands.errand_requests set status = 'COMPLETED' where id = $1",
      [errRequestId],
    )
  } catch (error) {
    illegalDraftTransitionRejected =
      error?.code === "23514" && String(error?.message).includes("errand_transition_invalid")
    await testClient.query("rollback to savepoint errands_transition_guard")
  }
  assert(
    illegalDraftTransitionRejected,
    "illegal DRAFT -> COMPLETED transition is refused by trigger",
  )

  const errSubmitted = await testClient.query(
    `update errands.errand_requests
        set status = 'SUBMITTED', distance_km = 5.000,
            quoted_fee_amount = 700.0000, quoted_rider_payout = 560.0000
      where id = $1 returning status, submitted_at, distance_km, quoted_fee_amount`,
    [errRequestId],
  )
  assert(errSubmitted.rows[0].status === "SUBMITTED", "owner submits quoted draft")
  assert(errSubmitted.rows[0].submitted_at !== null, "submission stamps submitted_at")
  const errSubmittedEvent = await testClient.query(
    `insert into errands.errand_events (errand_id, status, summary, actor_account_id)
     values ($1, 'SUBMITTED', 'Errand submitted to the shared request pool', $2) returning id`,
    [errRequestId, errRequesterId],
  )
  void errSubmittedEvent

  await testClient.query("select platform.set_identity_context($1, $2)", [
    errProviderId,
    errProviderUserId,
  ])
  const providerPoolView = await testClient.query(
    `select id, pickup_area, dropoff_area, title, weight_kg, distance_km,
            quoted_fee_amount, quoted_rider_payout, currency
       from errands.errand_requests where id = $1`,
    [errRequestId],
  )
  assert(providerPoolView.rowCount === 1, "submitted pool-safe errand row is readable by provider")
  assert(providerPoolView.rows[0].pickup_area === "Lagos, Lagos", "provider sees only safe area")
  assert(
    (await testClient.query("select count(*)::int as count from errands.errand_request_details"))
      .rows[0].count === 0,
    "rls hides exact errand details from provider",
  )
  assert(
    (await testClient.query("select count(*)::int as count from errands.errand_events")).rows[0]
      .count === 0,
    "rls hides errand events from provider",
  )
  const providerUpdate = await testClient.query(
    "update errands.errand_requests set title = 'Provider edit' where id = $1",
    [errRequestId],
  )
  assert(providerUpdate.rowCount === 0, "provider cannot mutate the errand request")

  await testClient.query("select platform.set_identity_context($1, $2)", [
    errRequesterId,
    errRequesterUserId,
  ])
  const errCancelled = await testClient.query(
    `update errands.errand_requests
        set status = 'CANCELLED', refund_route = 'FULL_REFUND'
      where id = $1 returning status, refund_route, cancelled_at`,
    [errRequestId],
  )
  assert(errCancelled.rows[0].status === "CANCELLED", "owner cancels before assignment")
  assert(
    errCancelled.rows[0].refund_route === "FULL_REFUND",
    "pre-assignment cancel records full refund route",
  )
  assert(errCancelled.rows[0].cancelled_at !== null, "cancellation stamps cancelled_at")
  const errReason = await testClient.query(
    "update errands.errand_request_details set cancellation_reason = 'Changed my mind' where errand_id = $1 returning cancellation_reason",
    [errRequestId],
  )
  assert(
    errReason.rows[0].cancellation_reason === "Changed my mind",
    "owner records cancellation reason",
  )
  await testClient.query(
    `insert into errands.errand_events (errand_id, status, summary, actor_account_id)
     values ($1, 'CANCELLED', 'Errand cancelled before provider assignment', $2)`,
    [errRequestId, errRequesterId],
  )

  let detailImmutableRejected = false
  await testClient.query("savepoint errands_detail_immutable_guard")
  try {
    await testClient.query(
      "update errands.errand_request_details set description = 'Changed after submit' where errand_id = $1",
      [errRequestId],
    )
  } catch (error) {
    detailImmutableRejected =
      error?.code === "23514" && String(error?.message).includes("errand_details_immutable")
    await testClient.query("rollback to savepoint errands_detail_immutable_guard")
  }
  assert(detailImmutableRejected, "errand description/addresses are immutable after leaving DRAFT")

  let eventMismatchRejected = false
  await testClient.query("savepoint errands_event_mismatch_guard")
  try {
    await testClient.query(
      `insert into errands.errand_events (errand_id, status, summary, actor_account_id)
       values ($1, 'SUBMITTED', 'Wrong status event', $2)`,
      [errRequestId, errRequesterId],
    )
  } catch (error) {
    eventMismatchRejected =
      error?.code === "23514" && String(error?.message).includes("errand_event_status_mismatch")
    await testClient.query("rollback to savepoint errands_event_mismatch_guard")
  }
  assert(eventMismatchRejected, "errand event status must match the current request status")

  await testClient.query("reset role")
  let errandEventUpdateRejected = false
  await testClient.query("savepoint errands_event_append_only_guard")
  try {
    await testClient.query("update errands.errand_events set summary = 'Rewritten' where id = $1", [
      errDraftEventId,
    ])
  } catch (error) {
    errandEventUpdateRejected =
      error?.code === "42501" && String(error?.message).includes("errand_record_append_only")
    await testClient.query("rollback to savepoint errands_event_append_only_guard")
  }
  assert(errandEventUpdateRejected, "errand events are append-only even for the table owner")
  let errandEventDeleteRejected = false
  await testClient.query("savepoint errands_event_delete_guard")
  try {
    await testClient.query("delete from errands.errand_events where id = $1", [errDraftEventId])
  } catch (error) {
    errandEventDeleteRejected = error?.code === "42501"
    await testClient.query("rollback to savepoint errands_event_delete_guard")
  }
  assert(errandEventDeleteRejected, "errand events cannot be deleted")
  for (const table of ["errand_requests", "errand_request_details"]) {
    let retainedRejected = false
    await testClient.query(`savepoint errands_retain_${table}_guard`)
    try {
      await testClient.query(
        table === "errand_requests"
          ? "delete from errands.errand_requests where id = $1"
          : "delete from errands.errand_request_details where errand_id = $1",
        [errRequestId],
      )
    } catch (error) {
      retainedRejected =
        error?.code === "42501" && String(error?.message).includes("errand_record_retained")
      await testClient.query(`rollback to savepoint errands_retain_${table}_guard`)
    }
    assert(retainedRejected, `errands.${table} records are retained; no delete path exists`)
  }

  await testClient.query("set role hivorr_api")
  await testClient.query("select platform.set_identity_context($1, $2)", [
    errRequesterId,
    errRequesterUserId,
  ])
  let selfAssignmentRejected = false
  await testClient.query("savepoint errands_self_assignment_guard")
  try {
    await testClient.query(
      `insert into errands.errand_requests
         (requester_account_id, title, pickup_area, dropoff_area, weight_kg, currency)
       values ($1, 'Self assignment guard', 'Lagos, Lagos', 'Lagos, Lagos', 1.000, 'NGN')`,
      [errRequesterId],
    )
    const selfRequest = await testClient.query(
      "select id from errands.errand_requests where title = 'Self assignment guard'",
    )
    await testClient.query(
      "update errands.errand_requests set assigned_provider_account_id = $2 where id = $1",
      [selfRequest.rows[0].id, errRequesterId],
    )
  } catch (error) {
    selfAssignmentRejected = error?.code === "23514"
    await testClient.query("rollback to savepoint errands_self_assignment_guard")
  }
  assert(selfAssignmentRejected, "database refuses assigning the requester as its own provider")

  let cancelAfterAssignmentRejected = false
  await testClient.query("savepoint errands_cancel_after_assignment_guard")
  try {
    await testClient.query(
      `insert into errands.errand_requests
         (requester_account_id, title, pickup_area, dropoff_area, weight_kg, currency)
       values ($1, 'Assigned cancel guard', 'Lagos, Lagos', 'Lagos, Lagos', 1.000, 'NGN')`,
      [errRequesterId],
    )
    const assignedRequest = await testClient.query(
      "select id from errands.errand_requests where title = 'Assigned cancel guard'",
    )
    const assignedId = assignedRequest.rows[0].id
    await testClient.query(
      `update errands.errand_requests
          set status = 'SUBMITTED', distance_km = 5.000,
              quoted_fee_amount = 700.0000, quoted_rider_payout = 560.0000
        where id = $1`,
      [assignedId],
    )
    await testClient.query(
      `update errands.errand_requests
          set status = 'ASSIGNED', assigned_provider_account_id = $2
        where id = $1`,
      [assignedId, errProviderId],
    )
    await testClient.query(
      `update errands.errand_requests
          set status = 'CANCELLED', refund_route = 'FULL_REFUND'
        where id = $1`,
      [assignedId],
    )
  } catch (error) {
    cancelAfterAssignmentRejected =
      error?.code === "23514" &&
      (String(error?.message).includes("errand_cancel_after_assignment") ||
        String(error?.message).includes("errand_transition_invalid"))
    await testClient.query("rollback to savepoint errands_cancel_after_assignment_guard")
  }
  assert(
    cancelAfterAssignmentRejected,
    "assigned errands cannot be cancelled directly (dispute-only boundary)",
  )

  // Errand lifecycle linkage and participant projection (EP-04-023).
  await testClient.query("select platform.set_identity_context($1, $2)", [
    errRequesterId,
    errRequesterUserId,
  ])
  const lcCreated = await testClient.query(
    `insert into errands.errand_requests
       (requester_account_id, title, pickup_area, dropoff_area, weight_kg, currency)
     values ($1, 'Lifecycle probe errand', 'Lagos, Lagos', 'Abuja, FCT', 1.500, 'NGN')
     returning id`,
    [errRequesterId],
  )
  const lcErrandId = lcCreated.rows[0].id
  await testClient.query(
    `update errands.errand_requests
        set status = 'SUBMITTED', distance_km = 5.000,
            quoted_fee_amount = 700.0000, quoted_rider_payout = 560.0000
      where id = $1`,
    [lcErrandId],
  )
  await testClient.query("select platform.set_identity_context($1, $2)", [
    errProviderId,
    errProviderUserId,
  ])
  await testClient.query("select * from errands.assign_errand_provider($1::uuid, $2::uuid)", [
    lcErrandId,
    errProviderId,
  ])
  const lcProviderDirect = await testClient.query(
    "select count(*)::int as count from errands.errand_requests where id = $1",
    [lcErrandId],
  )
  assert(
    lcProviderDirect.rows[0].count === 0,
    "assigned provider direct table read remains RLS-hidden",
  )
  const lcProviderView = await testClient.query(
    "select status from errands.errand_participant_lifecycle($1::uuid)",
    [lcErrandId],
  )
  assert(
    lcProviderView.rowCount === 1 && lcProviderView.rows[0].status === "ASSIGNED",
    "assigned provider reads minimal participant lifecycle through the definer function",
  )
  const lcProviderEventsBefore = await testClient.query(
    "select count(*)::int as count from errands.errand_participant_events($1::uuid)",
    [lcErrandId],
  )
  assert(
    lcProviderEventsBefore.rows[0].count === 1,
    "participant events include the assignment event",
  )
  const lcProgress = await testClient.query(
    "select status, previous_status, transitioned from errands.record_delivery_progress($1::uuid, $2::uuid)",
    [lcErrandId, errProviderId],
  )
  assert(
    lcProgress.rows[0].status === "IN_PROGRESS" &&
      lcProgress.rows[0].previous_status === "ASSIGNED" &&
      lcProgress.rows[0].transitioned === true,
    "delivery progress advances an assigned errand to IN_PROGRESS",
  )
  const lcProgressReplay = await testClient.query(
    "select status, transitioned from errands.record_delivery_progress($1::uuid, $2::uuid)",
    [lcErrandId, errProviderId],
  )
  assert(
    lcProgressReplay.rows[0].status === "IN_PROGRESS" &&
      lcProgressReplay.rows[0].transitioned === false,
    "delivery progress lifecycle transition is idempotent",
  )
  let lcWrongProviderRejected = false
  await testClient.query("savepoint errand_lifecycle_provider_guard")
  try {
    await testClient.query("select platform.set_identity_context($1, $2)", [
      errRequesterId,
      errRequesterUserId,
    ])
    await testClient.query("select * from errands.record_delivery_completion($1::uuid, $2::uuid)", [
      lcErrandId,
      errProviderId,
    ])
  } catch (error) {
    lcWrongProviderRejected = error?.code === "42501"
    await testClient.query("rollback to savepoint errand_lifecycle_provider_guard")
  }
  assert(lcWrongProviderRejected, "only the assigned provider can advance the errand lifecycle")
  await testClient.query("select platform.set_identity_context($1, $2)", [
    errProviderId,
    errProviderUserId,
  ])
  const lcComplete = await testClient.query(
    "select status, previous_status, transitioned, delivered_at from errands.record_delivery_completion($1::uuid, $2::uuid)",
    [lcErrandId, errProviderId],
  )
  assert(
    lcComplete.rows[0].status === "DELIVERED" &&
      lcComplete.rows[0].transitioned === true &&
      lcComplete.rows[0].delivered_at !== null,
    "delivery completion advances errand to DELIVERED with server delivered_at",
  )
  const lcCompleteReplay = await testClient.query(
    "select transitioned from errands.record_delivery_completion($1::uuid, $2::uuid)",
    [lcErrandId, errProviderId],
  )
  assert(
    lcCompleteReplay.rows[0].transitioned === false,
    "delivery completion transition is idempotent",
  )
  await testClient.query("select platform.set_identity_context($1, $2)", [
    errRequesterId,
    errRequesterUserId,
  ])
  const lcRequesterView = await testClient.query(
    "select status, delivered_at from errands.errand_participant_lifecycle($1::uuid)",
    [lcErrandId],
  )
  assert(
    lcRequesterView.rowCount === 1 &&
      lcRequesterView.rows[0].status === "DELIVERED" &&
      lcRequesterView.rows[0].delivered_at !== null,
    "requester reads participant lifecycle after delivery completion",
  )
  const lcEventStatuses = await testClient.query(
    "select status from errands.errand_participant_events($1::uuid) order by occurred_at asc, id asc",
    [lcErrandId],
  )
  assert(
    JSON.stringify(lcEventStatuses.rows.map((row) => row.status)) ===
      JSON.stringify(["ASSIGNED", "IN_PROGRESS", "DELIVERED"]),
    "errand lifecycle events are append-only and ordered",
  )
  await testClient.query("select platform.set_identity_context($1, $2)", [
    errOutsiderId,
    errOutsiderUserId,
  ])
  assert(
    (
      await testClient.query(
        "select count(*)::int as count from errands.errand_participant_lifecycle($1::uuid)",
        [lcErrandId],
      )
    ).rows[0].count === 0,
    "outsider cannot read the participant lifecycle projection",
  )
  assert(
    (
      await testClient.query(
        "select count(*)::int as count from errands.errand_participant_events($1::uuid)",
        [lcErrandId],
      )
    ).rows[0].count === 0,
    "outsider cannot read participant errand events",
  )

  // ---- Errand ratings: D-04-09 rules, RLS, reveal, response and aggregates (EP-04-040) ----

  await testClient.query("reset role")
  const ratingErrandCompleted = await testClient.query(
    "update errands.errand_requests set status = 'COMPLETED' where id = $1 returning status, completed_at",
    [lcErrandId],
  )
  assert(
    ratingErrandCompleted.rows[0].status === "COMPLETED" &&
      ratingErrandCompleted.rows[0].completed_at !== null,
    "the rating probe errand completes with a recorded timestamp",
  )

  await testClient.query("set local role hivorr_api")
  await testClient.query("select platform.set_identity_context($1, $2)", [
    errRequesterId,
    errRequesterUserId,
  ])
  for (const [ratingValue, comment, pattern] of [
    [6, null, /errand_ratings_rating_check/],
    [5, "Email rider@example.test", /errand_ratings_comment_check/],
    [5, "See private-documents/errands/proof", /errand_ratings_comment_check/],
  ]) {
    let errandRatingConstraintRejected = false
    await testClient.query("savepoint errand_rating_constraint_guard")
    try {
      await testClient.query(
        `insert into errands.errand_ratings
           (errand_id, rater_account_id, target_account_id, target_role, rating, comment)
         values ($1, $2, $3, 'rider', $4, $5)`,
        [lcErrandId, errRequesterId, errProviderId, ratingValue, comment],
      )
    } catch (error) {
      errandRatingConstraintRejected =
        error?.code === "23514" && pattern.test(String(error?.message))
      await testClient.query("rollback to savepoint errand_rating_constraint_guard")
    }
    assert(
      errandRatingConstraintRejected,
      `invalid D-04-09 errand rating content (${pattern.source}) is rejected`,
    )
  }
  let invalidErrandPairRejected = false
  await testClient.query("savepoint errand_rating_pair_guard")
  try {
    await testClient.query(
      `insert into errands.errand_ratings
         (errand_id, rater_account_id, target_account_id, target_role, rating)
       values ($1, $2, $3, 'requester', 5)`,
      [lcErrandId, errRequesterId, errProviderId],
    )
  } catch (error) {
    invalidErrandPairRejected =
      error?.code === "23514" && String(error?.message).includes("rating_pair_invalid")
    await testClient.query("rollback to savepoint errand_rating_pair_guard")
  }
  assert(invalidErrandPairRejected, "a requester can only rate the assigned rider on an errand")
  const requesterRiderRating = await testClient.query(
    `insert into errands.errand_ratings
       (errand_id, rater_account_id, target_account_id, target_role, rating, comment)
     values ($1, $2, $3, 'rider', 5, 'Handled with care')
     returning id, status, rater_role`,
    [lcErrandId, errRequesterId, errProviderId],
  )
  const requesterRiderRatingId = requesterRiderRating.rows[0].id
  assert(
    requesterRiderRating.rows[0].status === "SUBMITTED" &&
      requesterRiderRating.rows[0].rater_role === "requester",
    "the requester-to-rider errand rating starts SUBMITTED with a server-derived requester role",
  )
  let duplicateErrandRatingRejected = false
  await testClient.query("savepoint errand_rating_duplicate_guard")
  try {
    await testClient.query(
      `insert into errands.errand_ratings
         (errand_id, rater_account_id, target_account_id, target_role, rating)
       values ($1, $2, $3, 'rider', 4)`,
      [lcErrandId, errRequesterId, errProviderId],
    )
  } catch (error) {
    duplicateErrandRatingRejected = error?.code === "23505"
    await testClient.query("rollback to savepoint errand_rating_duplicate_guard")
  }
  assert(duplicateErrandRatingRejected, "one errand rating per rater per target role is enforced")

  await testClient.query("select platform.set_identity_context($1, $2)", [
    errProviderId,
    errProviderUserId,
  ])
  const riderSubmittedHidden = await testClient.query(
    "select count(*)::int as count from errands.errand_ratings where errand_id = $1",
    [lcErrandId],
  )
  assert(
    riderSubmittedHidden.rows[0].count === 0,
    "the assigned rider cannot read a SUBMITTED errand rating before reveal",
  )
  await testClient.query("select platform.set_identity_context($1, $2)", [
    errOutsiderId,
    errOutsiderUserId,
  ])
  const outsiderErrandHidden = await testClient.query(
    "select count(*)::int as count from errands.errand_ratings where errand_id = $1",
    [lcErrandId],
  )
  assert(
    outsiderErrandHidden.rows[0].count === 0,
    "an outsider cannot read SUBMITTED errand ratings",
  )
  const preRevealErrandSummary = await testClient.query(
    "select count(*)::int as count from errands.public_errand_rating_summary(array[$1::uuid])",
    [errProviderId],
  )
  assert(
    preRevealErrandSummary.rows[0].count === 0,
    "SUBMITTED errand ratings are excluded from server-computed aggregates",
  )

  await testClient.query("select platform.set_identity_context($1, $2)", [
    errProviderId,
    errProviderUserId,
  ])
  const riderRequesterRating = await testClient.query(
    `insert into errands.errand_ratings
       (errand_id, rater_account_id, target_account_id, target_role, rating, comment)
     values ($1, $2, $3, 'requester', 4, 'Clear pickup notes')
     returning id, status, rater_role`,
    [lcErrandId, errProviderId, errRequesterId],
  )
  const riderRequesterRatingId = riderRequesterRating.rows[0].id
  assert(
    riderRequesterRating.rows[0].rater_role === "rider",
    "rider-to-requester derives the rider role",
  )
  await testClient.query("select platform.set_identity_context($1, $2)", [
    errOutsiderId,
    errOutsiderUserId,
  ])
  await expectDbSqlState(
    "select * from errands.reveal_due_errand_ratings($1::uuid)",
    [lcErrandId],
    "42501",
    "an outsider cannot reveal errand ratings for another account's errand",
  )
  assert(
    (
      await testClient.query(
        "select count(*)::int as count from errands.reveal_all_due_errand_ratings()",
      )
    ).rows[0].count === 0,
    "the aggregate-refresh errand reveal only touches the caller's own errand contexts",
  )
  await testClient.query("select platform.set_identity_context($1, $2)", [
    errProviderId,
    errProviderUserId,
  ])
  await expectDbSqlState(
    "select * from errands.reveal_due_errand_ratings(null::uuid)",
    [],
    "42501",
    "null-context errand rating reveal is refused",
  )
  await expectDbSqlState(
    "select * from errands.reveal_due_errand_ratings('00000000-0000-4000-8000-000000000002'::uuid)",
    [],
    "42501",
    "a foreign or unknown errand id cannot be revealed by a non-participant",
  )
  const errandPairRevealed = await testClient.query(
    "select rating_id, trigger_reason from errands.reveal_due_errand_ratings($1::uuid) order by rating_id",
    [lcErrandId],
  )
  const errandRevealedIds = new Set(errandPairRevealed.rows.map((row) => row.rating_id))
  assert(
    errandPairRevealed.rowCount === 2 &&
      errandRevealedIds.has(requesterRiderRatingId) &&
      errandRevealedIds.has(riderRequesterRatingId) &&
      errandPairRevealed.rows.every((row) => row.trigger_reason === "BOTH_SUBMITTED"),
    "errand requester-rider ratings reveal together once both submit",
  )
  const riderReadsRevealedRequesterRating = await testClient.query(
    "select status from errands.errand_ratings where id = $1",
    [requesterRiderRatingId],
  )
  assert(
    riderReadsRevealedRequesterRating.rows[0]?.status === "REVEALED",
    "the assigned rider reads the revealed requester rating",
  )
  await testClient.query("select platform.set_identity_context($1, $2)", [
    errOutsiderId,
    errOutsiderUserId,
  ])
  assert(
    (
      await testClient.query(
        "select count(*)::int as count from errands.errand_ratings where errand_id = $1",
        [lcErrandId],
      )
    ).rows[0].count === 0,
    "an outsider cannot read another account's revealed errand ratings",
  )
  await testClient.query("select platform.set_identity_context($1, $2)", [
    errProviderId,
    errProviderUserId,
  ])
  const errandAggregates = await testClient.query(
    `select target_account_id, target_role, rating_count, rating_average::text as rating_average
       from errands.public_errand_rating_summary(array[$1::uuid, $2::uuid])
      order by target_role`,
    [errRequesterId, errProviderId],
  )
  assert(
    errandAggregates.rowCount === 2 &&
      errandAggregates.rows[0].target_role === "requester" &&
      errandAggregates.rows[0].rating_count === 1 &&
      Number(errandAggregates.rows[0].rating_average) === 4 &&
      errandAggregates.rows[1].target_role === "rider" &&
      errandAggregates.rows[1].rating_count === 1 &&
      Number(errandAggregates.rows[1].rating_average) === 5,
    "server-computed errand aggregates return requester and rider counts and averages",
  )
  const errandAggregateView = await testClient.query(
    `select target_role, rating_count, rating_average::text as rating_average
       from errands.errand_rating_summary
      where target_account_id = any(array[$1::uuid, $2::uuid]::uuid[])
      order by target_role`,
    [errRequesterId, errProviderId],
  )
  assert(
    errandAggregateView.rowCount === 2 &&
      errandAggregateView.rows[0].rating_count === 1 &&
      Number(errandAggregateView.rows[0].rating_average) === 4,
    "the security_invoker errand aggregate view exposes revealed aggregates",
  )

  await testClient.query("select platform.set_identity_context($1, $2)", [
    errRequesterId,
    errRequesterUserId,
  ])
  const errandRatingResponse = await testClient.query(
    `insert into errands.errand_rating_responses (rating_id, responder_account_id, body)
     values ($1, $2, 'Thank you for the update') returning id, body`,
    [riderRequesterRatingId, errRequesterId],
  )
  assert(
    errandRatingResponse.rows[0].id !== undefined,
    "the reviewed party can respond once to a revealed errand rating",
  )
  let duplicateErrandResponseRejected = false
  await testClient.query("savepoint errand_response_duplicate_guard")
  try {
    await testClient.query(
      `insert into errands.errand_rating_responses (rating_id, responder_account_id, body)
       values ($1, $2, 'Second errand response')`,
      [riderRequesterRatingId, errRequesterId],
    )
  } catch (error) {
    duplicateErrandResponseRejected = error?.code === "23505"
    await testClient.query("rollback to savepoint errand_response_duplicate_guard")
  }
  assert(duplicateErrandResponseRejected, "one errand rating response per rating is enforced")
  await testClient.query("select platform.set_identity_context($1, $2)", [
    errOutsiderId,
    errOutsiderUserId,
  ])
  assert(
    (
      await testClient.query(
        "select count(*)::int as count from errands.errand_rating_responses where id = $1",
        [errandRatingResponse.rows[0].id],
      )
    ).rows[0].count === 0,
    "an outsider cannot read another account's revealed errand rating response",
  )
  await testClient.query("select platform.set_identity_context($1, $2)", [
    errProviderId,
    errProviderUserId,
  ])
  let nonTargetErrandResponseRejected = false
  await testClient.query("savepoint errand_response_responder_guard")
  try {
    await testClient.query(
      `insert into errands.errand_rating_responses (rating_id, responder_account_id, body)
       values ($1, $2, 'Not the reviewed party')`,
      [riderRequesterRatingId, errProviderId],
    )
  } catch (error) {
    nonTargetErrandResponseRejected = error?.code === "42501" || error?.code === "23514"
    await testClient.query("rollback to savepoint errand_response_responder_guard")
  }
  assert(nonTargetErrandResponseRejected, "only the reviewed party may respond to an errand rating")
  let privateErrandResponseRejected = false
  await testClient.query("savepoint errand_response_private_guard")
  try {
    await testClient.query(
      `insert into errands.errand_rating_responses (rating_id, responder_account_id, body)
       values ($1, $2, 'See private-documents/errands/proof')`,
      [requesterRiderRatingId, errProviderId],
    )
  } catch (error) {
    privateErrandResponseRejected =
      error?.code === "23514" &&
      String(error?.message).includes("errand_rating_responses_body_check")
    await testClient.query("rollback to savepoint errand_response_private_guard")
  }
  assert(
    privateErrandResponseRejected,
    "errand rating responses reject private-document references",
  )
  let apiErrandResponseUpdateRejected = false
  await testClient.query("savepoint errand_response_api_update_guard")
  try {
    await testClient.query(
      "update errands.errand_rating_responses set body = 'Edited' where id = $1",
      [errandRatingResponse.rows[0].id],
    )
  } catch (error) {
    apiErrandResponseUpdateRejected = error?.code === "42501"
    await testClient.query("rollback to savepoint errand_response_api_update_guard")
  }
  assert(apiErrandResponseUpdateRejected, "the api role cannot update an errand rating response")

  let unpermittedErrandModerationRejected = false
  await testClient.query("savepoint errand_rating_moderation_permission_guard")
  try {
    await testClient.query("select * from errands.moderate_errand_rating($1, $2, $3)", [
      errProviderUserId,
      requesterRiderRatingId,
      "Abusive language",
    ])
  } catch (error) {
    unpermittedErrandModerationRejected = error?.code === "42501"
    await testClient.query("rollback to savepoint errand_rating_moderation_permission_guard")
  }
  assert(
    unpermittedErrandModerationRejected,
    "errand rating moderation requires admin.dispute.resolve",
  )

  await testClient.query("select platform.set_identity_context($1, $2)", [
    snapshotAccount.rows[0].id,
    actorId,
  ])
  const moderatedErrandRating = await testClient.query(
    "select id, status, previous_status, changed, moderation_reason from errands.moderate_errand_rating($1, $2, $3)",
    [actorId, requesterRiderRatingId, "Abusive language"],
  )
  assert(
    moderatedErrandRating.rows[0]?.status === "MODERATED" &&
      moderatedErrandRating.rows[0]?.previous_status === "REVEALED" &&
      moderatedErrandRating.rows[0]?.changed === true &&
      moderatedErrandRating.rows[0]?.moderation_reason === "Abusive language",
    "a permitted moderator hides an errand rating with a reason",
  )
  const repeatErrandModeration = await testClient.query(
    "select status, changed from errands.moderate_errand_rating($1, $2, $3)",
    [actorId, requesterRiderRatingId, "Abusive language"],
  )
  assert(
    repeatErrandModeration.rows[0]?.changed === false,
    "repeated errand rating moderation is a no-op",
  )
  const moderatedErrandRiderSummary = await testClient.query(
    "select count(*)::int as count from errands.public_errand_rating_summary(array[$1::uuid])",
    [errProviderId],
  )
  assert(
    moderatedErrandRiderSummary.rows[0].count === 0,
    "MODERATED errand ratings are excluded from server-computed aggregates",
  )
  const moderatedErrandRequesterSummary = await testClient.query(
    "select rating_count from errands.public_errand_rating_summary(array[$1::uuid])",
    [errRequesterId],
  )
  assert(
    moderatedErrandRequesterSummary.rows[0]?.rating_count === 1,
    "moderating one pair's errand rating leaves the other revealed aggregate intact",
  )
  await testClient.query("select platform.set_identity_context($1, $2)", [
    errProviderId,
    errProviderUserId,
  ])
  const moderatedErrandHiddenFromTarget = await testClient.query(
    "select count(*)::int as count from errands.errand_ratings where id = $1",
    [requesterRiderRatingId],
  )
  assert(
    moderatedErrandHiddenFromTarget.rows[0].count === 0,
    "a MODERATED errand rating is hidden from its target",
  )
  await testClient.query("select platform.set_identity_context($1, $2)", [
    errRequesterId,
    errRequesterUserId,
  ])
  const moderatedErrandVisibleToRater = await testClient.query(
    "select status from errands.errand_ratings where id = $1",
    [requesterRiderRatingId],
  )
  assert(
    moderatedErrandVisibleToRater.rows[0]?.status === "MODERATED",
    "the rater retains visibility of their own MODERATED errand rating",
  )

  await testClient.query("reset role")
  let errandRatingContentImmutable = false
  await testClient.query("savepoint errand_rating_content_immutable_guard")
  try {
    await testClient.query("update errands.errand_ratings set rating = 1 where id = $1", [
      riderRequesterRatingId,
    ])
  } catch (error) {
    errandRatingContentImmutable =
      error?.code === "23514" && String(error?.message).includes("rating_content_immutable")
    await testClient.query("rollback to savepoint errand_rating_content_immutable_guard")
  }
  assert(errandRatingContentImmutable, "errand rating content is immutable after submission")
  let errandRatingDeleteRejected = false
  await testClient.query("savepoint errand_rating_retain_guard")
  try {
    await testClient.query("delete from errands.errand_ratings where id = $1", [
      riderRequesterRatingId,
    ])
  } catch (error) {
    errandRatingDeleteRejected =
      error?.code === "42501" && String(error?.message).includes("errand_record_retained")
    await testClient.query("rollback to savepoint errand_rating_retain_guard")
  }
  assert(errandRatingDeleteRejected, "errand ratings are retained; no delete path exists")
  let errandResponseMutationRejected = false
  await testClient.query("savepoint errand_response_append_only_guard")
  try {
    await testClient.query(
      "update errands.errand_rating_responses set body = 'Edited' where id = $1",
      [errandRatingResponse.rows[0].id],
    )
  } catch (error) {
    errandResponseMutationRejected =
      error?.code === "42501" && String(error?.message).includes("rating_response_append_only")
    await testClient.query("rollback to savepoint errand_response_append_only_guard")
  }
  assert(
    errandResponseMutationRejected,
    "errand rating responses are append-only even for the table owner",
  )

  await testClient.query("reset role")
  await testClient.query("rollback")

  // ---- Logistics provider profile schema, constraints and RLS (EP-04-015) ----
  const logisticsTables = await testClient.query(
    "select tablename from pg_tables where schemaname = 'logistics' order by tablename",
  )
  const expectedLogisticsTables = [
    "assignments",
    "deliveries",
    "delivery_confirmation_codes",
    "delivery_events",
    "delivery_evidence",
    "delivery_legs",
    "delivery_stops",
    "provider_availability_events",
    "provider_profiles",
  ]
  assert(
    JSON.stringify(logisticsTables.rows.map((row) => row.tablename)) ===
      JSON.stringify(expectedLogisticsTables),
    "the logistics schema has exactly assignments, deliveries, delivery_confirmation_codes, delivery_evidence, delivery_events, delivery_legs, delivery_stops, provider_profiles and provider_availability_events tables",
  )
  const logisticsRls = await testClient.query(
    `select c.relname, c.relrowsecurity as enabled, c.relforcerowsecurity as forced
       from pg_class c
      where c.relnamespace = 'logistics'::regnamespace and c.relkind = 'r'`,
  )
  const logisticsRlsByTable = new Map(logisticsRls.rows.map((row) => [row.relname, row]))
  const logisticsComments = await testClient.query(
    `select c.relname, obj_description(c.oid, 'pg_class') as comment
       from pg_class c
      where c.relnamespace = 'logistics'::regnamespace and c.relkind = 'r'`,
  )
  for (const table of expectedLogisticsTables) {
    const row = logisticsRlsByTable.get(table)
    assert(row?.enabled === true, `logistics.${table} enables row level security`)
    assert(row?.forced === true, `logistics.${table} forces row level security`)
    const commentRow = logisticsComments.rows.find((entry) => entry.relname === table)
    assert(
      typeof commentRow?.comment === "string" && commentRow.comment.trim().length > 0,
      `logistics.${table} has a table comment`,
    )
  }
  const expectedLogisticsPolicies = {
    assignments: ["INSERT", "SELECT", "UPDATE"],
    deliveries: ["INSERT", "SELECT", "UPDATE"],
    delivery_confirmation_codes: ["INSERT", "SELECT", "UPDATE"],
    delivery_evidence: ["INSERT", "SELECT"],
    delivery_events: ["INSERT", "SELECT"],
    delivery_legs: ["INSERT", "SELECT", "UPDATE"],
    delivery_stops: ["INSERT", "SELECT", "UPDATE"],
    provider_availability_events: ["INSERT", "SELECT"],
    provider_profiles: ["INSERT", "SELECT", "UPDATE"],
  }
  const logisticsPolicyRows = await testClient.query(
    "select tablename, cmd from pg_policies where schemaname = 'logistics' and policyname not like '%_definer_%' order by tablename, cmd",
  )
  const logisticsPoliciesByTable = new Map()
  for (const row of logisticsPolicyRows.rows) {
    const commands = logisticsPoliciesByTable.get(row.tablename) ?? []
    commands.push(row.cmd)
    logisticsPoliciesByTable.set(row.tablename, commands)
  }
  for (const [table, commands] of Object.entries(expectedLogisticsPolicies)) {
    assert(
      JSON.stringify(logisticsPoliciesByTable.get(table) ?? []) ===
        JSON.stringify([...commands].sort()),
      `logistics.${table} has one policy per permitted operation`,
    )
  }
  const logisticsDefinerPolicies = await testClient.query(
    "select count(*)::int as count from pg_policies where schemaname = 'logistics' and policyname like '%_definer_%'",
  )
  assert(
    logisticsDefinerPolicies.rows[0].count === 12,
    "logistics has narrow definer read/write policies for dispatch, expiry, delivery helpers and confirmation state",
  )
  const confirmationDefinerFunctions = await testClient.query(
    `select p.proname,
            p.prosecdef,
            coalesce(array_to_string(p.proconfig, ','), '') as config,
            has_function_privilege('hivorr_api', p.oid, 'execute') as api_execute,
            has_function_privilege('hivorr_worker', p.oid, 'execute') as worker_execute,
            has_function_privilege('hivorr_readonly', p.oid, 'execute') as readonly_execute,
            has_function_privilege('public', p.oid, 'execute') as public_execute
       from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'logistics'
        and p.proname in (
          'initialize_delivery_confirmation',
          'ensure_delivery_confirmation',
          'record_delivery_confirmation_failure',
          'consume_delivery_confirmation'
        )
      order by p.proname`,
  )
  assert(
    JSON.stringify(confirmationDefinerFunctions.rows.map((row) => row.proname)) ===
      JSON.stringify(["consume_delivery_confirmation", "record_delivery_confirmation_failure"]),
    "only the two G4-008 POD confirmation definer helpers exist in the logistics schema",
  )
  for (const row of confirmationDefinerFunctions.rows) {
    assert(
      row.prosecdef === true && row.config.includes("search_path="),
      `POD confirmation definer helper ${row.proname} pins search_path`,
    )
    assert(
      row.api_execute === true &&
        row.worker_execute === false &&
        row.readonly_execute === false &&
        row.public_execute === false,
      `POD confirmation definer helper ${row.proname} has API-only execute grants`,
    )
  }
  const confirmationTriggerSecurity = await testClient.query(
    `select p.prosecdef
       from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'private'
        and p.proname = 'validate_logistics_delivery_confirmation_code'`,
  )
  assert(
    confirmationTriggerSecurity.rows[0]?.prosecdef === false,
    "confirmation validation trigger runs as security invoker",
  )
  const logisticsForeignKeys = await testClient.query(
    `select c.conname, c.confdeltype, n.nspname as target_schema, rt.relname as target_table
       from pg_constraint c
       join pg_class t on t.oid = c.conrelid
       join pg_namespace tn on tn.oid = t.relnamespace
       join pg_class rt on rt.oid = c.confrelid
       join pg_namespace n on n.oid = rt.relnamespace
      where tn.nspname = 'logistics' and c.contype = 'f'`,
  )
  assert(logisticsForeignKeys.rowCount > 0, "logistics tables declare foreign keys")
  for (const row of logisticsForeignKeys.rows) {
    assert(
      ["identity", "logistics"].includes(row.target_schema),
      `logistics FK ${row.conname} targets an approved schema (${row.target_schema}.${row.target_table})`,
    )
    assert(row.confdeltype === "r", `logistics FK ${row.conname} uses on delete restrict`)
  }
  const logisticsIndexes = await testClient.query(
    "select indexname from pg_indexes where schemaname = 'logistics'",
  )
  const logisticsIndexNames = new Set(logisticsIndexes.rows.map((row) => row.indexname))
  for (const index of [
    "provider_profiles_availability_idx",
    "provider_availability_events_profile_idx",
    "assignments_one_offered_per_provider_context_idx",
    "assignments_one_active_per_context_idx",
    "assignments_one_active_per_provider_idx",
    "assignments_context_idx",
    "assignments_provider_idx",
    "assignments_expiry_idx",
    "deliveries_context_idx",
    "deliveries_provider_idx",
    "deliveries_requester_idx",
    "delivery_stops_delivery_status_idx",
    "delivery_legs_one_active_per_delivery_idx",
    "delivery_legs_delivery_status_idx",
    "delivery_events_delivery_time_idx",
    "delivery_evidence_delivery_idx",
    "delivery_evidence_scan_queue_idx",
    "delivery_confirmation_codes_locked_idx",
  ]) {
    assert(logisticsIndexNames.has(index), `logistics index ${index} exists`)
  }
  const logisticsTriggers = await testClient.query(
    `select tgname from pg_trigger
      where tgrelid in (
        select c.oid from pg_class c
         where c.relnamespace = 'logistics'::regnamespace and c.relkind = 'r'
      ) and not tgisinternal`,
  )
  const logisticsTriggerNames = new Set(logisticsTriggers.rows.map((row) => row.tgname))
  for (const trigger of [
    "provider_profiles_touch_updated_at",
    "provider_profiles_validate",
    "provider_availability_events_validate",
    "provider_availability_events_append_only",
    "provider_profiles_retain",
    "assignments_touch_updated_at",
    "assignments_validate",
    "assignments_retain",
    "deliveries_touch_updated_at",
    "deliveries_validate",
    "deliveries_retain",
    "delivery_stops_touch_updated_at",
    "delivery_stops_validate",
    "delivery_stops_retain",
    "delivery_legs_touch_updated_at",
    "delivery_legs_validate",
    "delivery_legs_retain",
    "delivery_events_validate",
    "delivery_events_append_only",
    "delivery_evidence_validate",
    "delivery_evidence_retain",
    "delivery_confirmation_codes_validate",
    "delivery_confirmation_codes_retain",
  ]) {
    assert(logisticsTriggerNames.has(trigger), `logistics trigger ${trigger} exists`)
  }
  const logisticsTablePrivileges = await testClient.query(
    `select t.table_name,
            has_table_privilege('hivorr_api', 'logistics.' || t.table_name, 'select') as api_select,
            has_table_privilege('hivorr_api', 'logistics.' || t.table_name, 'insert') as api_insert,
            has_table_privilege('hivorr_api', 'logistics.' || t.table_name, 'update') as api_update,
            has_table_privilege('hivorr_api', 'logistics.' || t.table_name, 'delete') as api_delete,
            has_table_privilege('hivorr_api', 'logistics.' || t.table_name, 'truncate') as api_truncate,
            has_table_privilege('hivorr_readonly', 'logistics.' || t.table_name, 'select') as readonly_select,
            has_table_privilege('hivorr_worker', 'logistics.' || t.table_name, 'select') as worker_select
       from information_schema.tables t
      where t.table_schema = 'logistics' and t.table_type = 'BASE TABLE'`,
  )
  const logisticsPrivilegesByTable = new Map(
    logisticsTablePrivileges.rows.map((row) => [row.table_name, row]),
  )
  for (const table of expectedLogisticsTables) {
    const privileges = logisticsPrivilegesByTable.get(table)
    if (table === "delivery_confirmation_codes") {
      assert(
        privileges?.api_select === false,
        "api has no table-level select on logistics.delivery_confirmation_codes (column grants only)",
      )
      assert(
        privileges?.api_insert === false,
        "api has no table-level insert on logistics.delivery_confirmation_codes (column grants only)",
      )
      assert(
        privileges?.api_update === false,
        "api has no table-level update on logistics.delivery_confirmation_codes (column grants only)",
      )
      assert(
        privileges?.api_delete === false,
        "api cannot delete logistics.delivery_confirmation_codes",
      )
      assert(
        privileges?.api_truncate === false,
        "api cannot truncate logistics.delivery_confirmation_codes",
      )
      assert(
        privileges?.readonly_select === false,
        "readonly cannot select logistics.delivery_confirmation_codes",
      )
      assert(
        privileges?.worker_select === false,
        "worker cannot select logistics.delivery_confirmation_codes",
      )
      continue
    }
    assert(privileges?.api_select === true, `api may select logistics.${table}`)
    assert(
      privileges?.api_insert === false,
      `api insert on logistics.${table} is column-scoped only`,
    )
    assert(
      privileges?.api_update === false,
      `api update on logistics.${table} is column-scoped only`,
    )
    assert(privileges?.api_delete === false, `api cannot delete logistics.${table}`)
    assert(privileges?.api_truncate === false, `api cannot truncate logistics.${table}`)
    assert(privileges?.readonly_select === false, `readonly cannot select logistics.${table}`)
    assert(privileges?.worker_select === false, `worker cannot select logistics.${table}`)
  }
  for (const [table, column, operation, allowed] of [
    ["provider_profiles", "account_id", "insert", true],
    ["provider_profiles", "display_name", "insert", true],
    ["provider_profiles", "service_area_text", "insert", true],
    ["provider_profiles", "transport_type", "insert", true],
    ["provider_profiles", "availability", "insert", true],
    ["provider_profiles", "active", "insert", false],
    ["provider_profiles", "availability_changed_at", "insert", false],
    ["provider_profiles", "display_name", "update", true],
    ["provider_profiles", "service_area_text", "update", true],
    ["provider_profiles", "transport_type", "update", true],
    ["provider_profiles", "availability", "update", true],
    ["provider_profiles", "account_id", "update", false],
    ["provider_profiles", "active", "update", false],
    ["provider_profiles", "created_at", "update", false],
    ["provider_availability_events", "provider_profile_id", "insert", true],
    ["provider_availability_events", "provider_account_id", "insert", true],
    ["provider_availability_events", "availability", "insert", true],
    ["provider_availability_events", "previous_availability", "insert", true],
    ["provider_availability_events", "actor_account_id", "insert", true],
    ["provider_availability_events", "occurred_at", "insert", false],
    ["provider_availability_events", "availability", "update", false],
    ["provider_availability_events", "provider_profile_id", "update", false],
    ["assignments", "context_type", "insert", true],
    ["assignments", "context_id", "insert", true],
    ["assignments", "provider_account_id", "insert", true],
    ["assignments", "requester_account_id", "insert", true],
    ["assignments", "seller_account_id", "insert", true],
    ["assignments", "status", "insert", true],
    ["assignments", "expires_at", "insert", true],
    ["assignments", "id", "insert", false],
    ["assignments", "accepted_at", "insert", false],
    ["assignments", "started_at", "insert", false],
    ["assignments", "completed_at", "insert", false],
    ["assignments", "cancelled_at", "insert", false],
    ["delivery_confirmation_codes", "delivery_id", "select", true],
    ["delivery_confirmation_codes", "code_hash", "select", true],
    ["delivery_confirmation_codes", "key_id", "select", true],
    ["delivery_confirmation_codes", "failed_attempts", "select", true],
    ["delivery_confirmation_codes", "locked_until", "select", true],
    ["delivery_confirmation_codes", "used_at", "select", true],
    ["delivery_confirmation_codes", "invalidated_at", "select", true],
    ["delivery_confirmation_codes", "created_at", "select", false],
    ["delivery_confirmation_codes", "delivery_id", "insert", true],
    ["delivery_confirmation_codes", "code_hash", "insert", true],
    ["delivery_confirmation_codes", "key_id", "insert", true],
    ["delivery_confirmation_codes", "failed_attempts", "insert", false],
    ["delivery_confirmation_codes", "failed_attempts", "update", false],
    ["delivery_confirmation_codes", "locked_until", "update", false],
    ["delivery_confirmation_codes", "used_at", "update", false],
    ["delivery_confirmation_codes", "invalidated_at", "update", false],
    ["delivery_confirmation_codes", "code_hash", "update", false],
    ["delivery_confirmation_codes", "key_id", "update", false],
    ["delivery_confirmation_codes", "delivery_id", "update", false],
    ["assignments", "status", "update", true],
    ["assignments", "accepted_at", "update", false],
    ["assignments", "cancelled_at", "update", false],
    ["assignments", "expires_at", "update", false],
    ["deliveries", "assignment_id", "insert", true],
    ["deliveries", "context_type", "insert", true],
    ["deliveries", "context_id", "insert", true],
    ["deliveries", "requester_account_id", "insert", true],
    ["deliveries", "provider_account_id", "insert", true],
    ["deliveries", "status", "insert", false],
    ["deliveries", "proof_note", "insert", false],
    ["deliveries", "completed_at", "insert", false],
    ["deliveries", "status", "update", true],
    ["deliveries", "proof_note", "update", true],
    ["deliveries", "completed_at", "update", false],
    ["deliveries", "proof_recorded_at", "update", false],
    ["deliveries", "provider_account_id", "update", false],
    ["delivery_stops", "delivery_id", "insert", true],
    ["delivery_stops", "sequence", "insert", true],
    ["delivery_stops", "label", "insert", true],
    ["delivery_stops", "status", "insert", false],
    ["delivery_stops", "completed_at", "insert", false],
    ["delivery_stops", "status", "update", true],
    ["delivery_stops", "label", "update", false],
    ["delivery_legs", "delivery_id", "insert", true],
    ["delivery_legs", "sequence", "insert", true],
    ["delivery_legs", "status", "insert", false],
    ["delivery_legs", "started_at", "insert", false],
    ["delivery_legs", "status", "update", true],
    ["delivery_legs", "started_at", "update", false],
    ["delivery_events", "delivery_id", "insert", true],
    ["delivery_events", "context_type", "insert", true],
    ["delivery_events", "context_id", "insert", true],
    ["delivery_events", "sequence", "insert", true],
    ["delivery_events", "event_type", "insert", true],
    ["delivery_events", "delivery_status", "insert", true],
    ["delivery_events", "stop_sequence", "insert", true],
    ["delivery_events", "occurred_at", "insert", false],
    ["delivery_events", "event_type", "update", false],
    ["delivery_evidence", "delivery_id", "insert", true],
    ["delivery_evidence", "uploader_account_id", "insert", true],
    ["delivery_evidence", "bucket", "insert", true],
    ["delivery_evidence", "object_key", "insert", true],
    ["delivery_evidence", "content_type", "insert", true],
    ["delivery_evidence", "size_bytes", "insert", true],
    ["delivery_evidence", "sha256", "insert", true],
    ["delivery_evidence", "scan_state", "insert", false],
    ["delivery_evidence", "scanned_at", "insert", false],
    ["delivery_evidence", "scan_state", "update", false],
    ["delivery_evidence", "object_key", "update", false],
  ]) {
    const result = await testClient.query(
      `select has_column_privilege('hivorr_api', 'logistics.${table}', '${column}', '${operation}') as allowed`,
    )
    assert(
      result.rows[0].allowed === allowed,
      `api ${operation} on logistics.${table}.${column} is ${allowed}`,
    )
  }

  await testClient.query("begin")
  const lgpOwner = await testClient.query(
    "insert into identity.accounts (legal_name, kyc_tier) values ('Logistics Provider Probe', 'tier_1') returning id",
  )
  const lgpOwnerId = lgpOwner.rows[0].id
  const lgpOwnerUser = await testClient.query(
    "insert into identity.users (account_id, email) values ($1, 'logistics-probe@example.test') returning id",
    [lgpOwnerId],
  )
  const lgpOwnerUserId = lgpOwnerUser.rows[0].id
  const lgpOutsider = await testClient.query(
    "insert into identity.accounts (legal_name, kyc_tier) values ('Logistics Outsider Probe', 'tier_1') returning id",
  )
  const lgpOutsiderId = lgpOutsider.rows[0].id
  const lgpOutsiderUser = await testClient.query(
    "insert into identity.users (account_id, email) values ($1, 'logistics-outsider-probe@example.test') returning id",
    [lgpOutsiderId],
  )
  const lgpOutsiderUserId = lgpOutsiderUser.rows[0].id

  await testClient.query("savepoint logistics_profile_probe")
  await testClient.query("set local role hivorr_api")
  await testClient.query("select platform.set_identity_context($1, $2)", [
    lgpOwnerId,
    lgpOwnerUserId,
  ])
  const lgpProfile = await testClient.query(
    `insert into logistics.provider_profiles
       (account_id, display_name, service_area_text, transport_type, availability)
     values ($1, '  Kemi Adisa  ', '  Lagos Island  ', 'MOTORCYCLE', 'AVAILABLE')
     returning id, account_id, display_name, active, availability_changed_at`,
    [lgpOwnerId],
  )
  const lgpProfileId = lgpProfile.rows[0].id
  assert(lgpProfile.rows[0].active === true, "provider profile active flag is server-owned true")
  assert(
    lgpProfile.rows[0].display_name === "Kemi Adisa" &&
      lgpProfile.rows[0].availability_changed_at !== null,
    "provider profile text is trimmed and status timestamp is server-stamped",
  )
  const lgpInitialEvent = await testClient.query(
    `insert into logistics.provider_availability_events
       (provider_profile_id, provider_account_id, availability, previous_availability, actor_account_id)
     values ($1, $2, 'AVAILABLE', null, $2) returning id`,
    [lgpProfileId, lgpOwnerId],
  )
  const lgpEventId = lgpInitialEvent.rows[0].id
  assert(
    (
      await testClient.query(
        "select count(*)::int as count from logistics.provider_profiles where id = $1",
        [lgpProfileId],
      )
    ).rows[0].count === 1,
    "provider owner reads own profile",
  )
  await testClient.query(
    "update logistics.provider_profiles set availability = 'BUSY' where id = $1",
    [lgpProfileId],
  )
  await testClient.query(
    `insert into logistics.provider_availability_events
       (provider_profile_id, provider_account_id, availability, previous_availability, actor_account_id)
     values ($1, $2, 'BUSY', 'AVAILABLE', $2)`,
    [lgpProfileId, lgpOwnerId],
  )
  let lgpInvalidAvailabilityRejected = false
  await testClient.query("savepoint logistics_availability_check_guard")
  try {
    await testClient.query(
      "update logistics.provider_profiles set availability = 'ONLINE' where id = $1",
      [lgpProfileId],
    )
  } catch (error) {
    lgpInvalidAvailabilityRejected = error?.code === "23514"
    await testClient.query("rollback to savepoint logistics_availability_check_guard")
  }
  assert(
    lgpInvalidAvailabilityRejected,
    "provider availability state constraint rejects unknown values",
  )

  await testClient.query("select platform.set_identity_context($1, $2)", [
    lgpOutsiderId,
    lgpOutsiderUserId,
  ])
  assert(
    (
      await testClient.query(
        "select count(*)::int as count from logistics.provider_profiles where id = $1",
        [lgpProfileId],
      )
    ).rows[0].count === 0,
    "rls hides provider profiles from another account",
  )
  assert(
    (
      await testClient.query(
        "select count(*)::int as count from logistics.provider_availability_events",
      )
    ).rows[0].count === 0,
    "rls hides provider availability events from another account",
  )
  const lgpOutsiderUpdate = await testClient.query(
    "update logistics.provider_profiles set display_name = 'Hijacked' where id = $1",
    [lgpProfileId],
  )
  assert(lgpOutsiderUpdate.rowCount === 0, "rls refuses another account's provider profile update")
  assert(
    (
      await testClient.query(
        "select display_name from logistics.provider_profiles where id is not null",
      )
    ).rowCount === 0,
    "rls hides all rows from an account without a profile",
  )
  let lgpOutsiderProfileInsertRejected = false
  await testClient.query("savepoint logistics_profile_outsider_insert_guard")
  try {
    await testClient.query(
      `insert into logistics.provider_profiles
         (account_id, display_name, service_area_text, transport_type, availability)
       values ($1, 'Forged Provider', 'Lagos Island', 'MOTORCYCLE', 'AVAILABLE')`,
      [lgpOwnerId],
    )
  } catch (error) {
    lgpOutsiderProfileInsertRejected = error?.code === "42501"
    await testClient.query("rollback to savepoint logistics_profile_outsider_insert_guard")
  }
  assert(lgpOutsiderProfileInsertRejected, "rls refuses forging a profile for another account")
  let lgpOutsiderEventInsertRejected = false
  await testClient.query("savepoint logistics_event_outsider_insert_guard")
  try {
    await testClient.query(
      `insert into logistics.provider_availability_events
         (provider_profile_id, provider_account_id, availability, previous_availability, actor_account_id)
       values ($1, $2, 'OFFLINE', 'BUSY', $2)`,
      [lgpProfileId, lgpOutsiderId],
    )
  } catch (error) {
    lgpOutsiderEventInsertRejected = error?.code === "42501" || error?.code === "23514"
    await testClient.query("rollback to savepoint logistics_event_outsider_insert_guard")
  }
  assert(
    lgpOutsiderEventInsertRejected,
    "rls refuses availability events for another account's profile",
  )

  await testClient.query("reset role")
  const lgpActiveGuard = async (sql, params, expectedMessage) => {
    let rejected = false
    await testClient.query("savepoint logistics_guard")
    try {
      await testClient.query(sql, params)
    } catch (error) {
      rejected = error?.code === "23514" && String(error?.message).includes(expectedMessage)
      await testClient.query("rollback to savepoint logistics_guard")
    }
    assert(rejected, `logistics guard rejected with ${expectedMessage}`)
  }
  await lgpActiveGuard(
    "update logistics.provider_profiles set active = false where id = $1",
    [lgpProfileId],
    "provider_profile_active_immutable",
  )
  await lgpActiveGuard(
    "update logistics.provider_profiles set account_id = $2 where id = $1",
    [lgpProfileId, lgpOutsiderId],
    "provider_profile_identity_immutable",
  )
  await lgpActiveGuard(
    `insert into logistics.provider_availability_events
       (provider_profile_id, provider_account_id, availability, previous_availability, actor_account_id)
     values ($1, $2, 'OFFLINE', 'BUSY', $2)`,
    [lgpProfileId, lgpOwnerId],
    "provider_availability_state_mismatch",
  )
  await lgpActiveGuard(
    `insert into logistics.provider_availability_events
       (provider_profile_id, provider_account_id, availability, previous_availability, actor_account_id)
     values ($1, $2, 'BUSY', 'OFFLINE', $2)`,
    [lgpProfileId, lgpOwnerId],
    "provider_availability_previous_invalid",
  )
  let lgpEventUpdateRejected = false
  await testClient.query("savepoint logistics_event_update_guard")
  try {
    await testClient.query(
      "update logistics.provider_availability_events set availability = 'OFFLINE' where id = $1",
      [lgpEventId],
    )
  } catch (error) {
    lgpEventUpdateRejected =
      error?.code === "42501" && String(error?.message).includes("logistics_record_append_only")
    await testClient.query("rollback to savepoint logistics_event_update_guard")
  }
  assert(lgpEventUpdateRejected, "logistics availability events are append-only")
  let lgpEventDeleteRejected = false
  await testClient.query("savepoint logistics_event_delete_guard")
  try {
    await testClient.query("delete from logistics.provider_availability_events where id = $1", [
      lgpEventId,
    ])
  } catch (error) {
    lgpEventDeleteRejected = error?.code === "42501"
    await testClient.query("rollback to savepoint logistics_event_delete_guard")
  }
  assert(lgpEventDeleteRejected, "logistics availability events cannot be deleted")
  let lgpProfileDeleteRejected = false
  await testClient.query("savepoint logistics_profile_delete_guard")
  try {
    await testClient.query("delete from logistics.provider_profiles where id = $1", [lgpProfileId])
  } catch (error) {
    lgpProfileDeleteRejected =
      error?.code === "42501" && String(error?.message).includes("logistics_record_retained")
    await testClient.query("rollback to savepoint logistics_profile_delete_guard")
  }
  assert(lgpProfileDeleteRejected, "logistics provider profiles are retained; no delete path")
  await testClient.query("rollback")

  // ---- Market order delivery-pool snapshot fields (EP-04-015) ----
  const orderSnapshotColumns = await testClient.query(
    `select column_name, is_nullable
       from information_schema.columns
      where table_schema = 'market' and table_name = 'orders'
        and column_name in ('delivery_distance_km', 'delivery_weight_kg', 'pickup_area', 'quoted_rider_payout')
      order by column_name`,
  )
  assert(
    JSON.stringify(orderSnapshotColumns.rows.map((row) => row.column_name)) ===
      JSON.stringify([
        "delivery_distance_km",
        "delivery_weight_kg",
        "pickup_area",
        "quoted_rider_payout",
      ]),
    "market.orders carries the four delivery-pool snapshot columns",
  )
  for (const row of orderSnapshotColumns.rows) {
    assert(
      row.is_nullable === "YES",
      `market.orders.${row.column_name} is nullable for legacy rows`,
    )
  }
  const orderSnapshotIndex = await testClient.query(
    "select indexname from pg_indexes where schemaname = 'market' and indexname = 'orders_pool_dispatch_idx'",
  )
  assert(orderSnapshotIndex.rowCount === 1, "market orders pool dispatch partial index exists")
  const orderSnapshotTrigger = await testClient.query(
    `select tgname from pg_trigger
      where tgrelid = 'market.orders'::regclass and tgname = 'orders_pool_snapshot_guard'`,
  )
  assert(orderSnapshotTrigger.rowCount === 1, "market order snapshot immutability trigger exists")
  const orderPoolFunction = await testClient.query(
    `select p.prosecdef as secdef,
            exists (
              select 1 from unnest(p.proconfig) as cfg
               where cfg like 'search_path=%'
            ) as pinned,
            has_function_privilege(
              'hivorr_api',
              'market.delivery_request_pool_page(uuid, timestamptz, uuid, integer)',
              'execute'
            ) as api_execute,
            has_function_privilege(
              'hivorr_readonly',
              'market.delivery_request_pool_page(uuid, timestamptz, uuid, integer)',
              'execute'
            ) as readonly_execute
       from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'market' and p.proname = 'delivery_request_pool_page'`,
  )
  assert(
    orderPoolFunction.rows[0]?.secdef === true &&
      orderPoolFunction.rows[0]?.pinned === true &&
      orderPoolFunction.rows[0]?.api_execute === true &&
      orderPoolFunction.rows[0]?.readonly_execute === false,
    "market delivery pool function is security definer with pinned search_path and API-only execute",
  )
  for (const column of [
    "delivery_distance_km",
    "delivery_weight_kg",
    "pickup_area",
    "quoted_rider_payout",
  ]) {
    const insertAllowed = await testClient.query(
      `select has_column_privilege('hivorr_api', 'market.orders', '${column}', 'insert') as allowed`,
    )
    const updateAllowed = await testClient.query(
      `select has_column_privilege('hivorr_api', 'market.orders', '${column}', 'update') as allowed`,
    )
    assert(insertAllowed.rows[0].allowed === true, `api may insert market.orders.${column}`)
    assert(updateAllowed.rows[0].allowed === false, `api cannot update market.orders.${column}`)
  }

  await testClient.query("begin")
  const mktSnapBuyer = await testClient.query(
    "insert into identity.accounts (legal_name) values ('Snapshot Buyer') returning id",
  )
  const mktSnapBuyerId = mktSnapBuyer.rows[0].id
  const mktSnapSeller = await testClient.query(
    "insert into identity.accounts (legal_name) values ('Snapshot Seller') returning id",
  )
  const mktSnapSellerId = mktSnapSeller.rows[0].id
  const mktSnapStore = await testClient.query(
    "insert into market.stores (owner_account_id, name) values ($1, 'Snapshot Store') returning id",
    [mktSnapSellerId],
  )
  const mktSnapStoreId = mktSnapStore.rows[0].id
  const mktSnapOrder = await testClient.query(
    `insert into market.orders
       (buyer_account_id, store_id, item_subtotal, delivery_fee, buyer_payment, delivery_address)
     values ($1, $2, 100.0000, 10.0000, 110.0000, '{}'::jsonb)
     returning id`,
    [mktSnapBuyerId, mktSnapStoreId],
  )
  const mktSnapOrderId = mktSnapOrder.rows[0].id
  await testClient.query(
    `update market.orders
        set delivery_distance_km = 5.000,
            delivery_weight_kg = 1.500,
            pickup_area = 'Snapshot Store',
            quoted_rider_payout = 8.0000
      where id = $1`,
    [mktSnapOrderId],
  )
  let orderSnapshotImmutableRejected = false
  await testClient.query("savepoint market_order_snapshot_immutable_guard")
  try {
    await testClient.query("update market.orders set quoted_rider_payout = 9.0000 where id = $1", [
      mktSnapOrderId,
    ])
  } catch (error) {
    orderSnapshotImmutableRejected =
      error?.code === "23514" && String(error?.message).includes("order_pool_snapshot_immutable")
    await testClient.query("rollback to savepoint market_order_snapshot_immutable_guard")
  }
  assert(orderSnapshotImmutableRejected, "order pool snapshot is immutable once populated")
  let orderSnapshotPartialRejected = false
  await testClient.query("savepoint market_order_snapshot_partial_guard")
  try {
    await testClient.query(
      `insert into market.orders
         (buyer_account_id, store_id, item_subtotal, delivery_fee, buyer_payment,
          delivery_address, delivery_distance_km)
       values ($1, $2, 100.0000, 10.0000, 110.0000, '{}'::jsonb, 5.000)`,
      [mktSnapBuyerId, mktSnapStoreId],
    )
  } catch (error) {
    orderSnapshotPartialRejected =
      error?.code === "23514" &&
      String(error?.message).includes("orders_delivery_pool_snapshot_complete")
    await testClient.query("rollback to savepoint market_order_snapshot_partial_guard")
  }
  assert(
    orderSnapshotPartialRejected,
    "order pool snapshot columns must be all-null or all-present",
  )
  await testClient.query("rollback")

  // ---- Dispatch and assignment helper functions (EP-04-020) ----
  const dispatchHelperFunctions = [
    ["profile.public_logistics_eligibility(uuid[])", true],
    ["finance.public_verified_payout_account_ids(uuid[])", true],
    ["market.order_dispatch_context(uuid)", false],
    ["market.assign_order_rider(uuid, uuid)", false],
    ["market.release_order_inventory(uuid)", false],
    ["errands.errand_dispatch_context(uuid)", false],
    ["errands.assign_errand_provider(uuid, uuid)", false],
    ["errands.record_delivery_progress(uuid, uuid)", false],
    ["errands.record_delivery_completion(uuid, uuid)", false],
    ["errands.errand_participant_lifecycle(uuid)", false],
    ["errands.errand_participant_events(uuid)", false],
    ["profile.public_seller_eligibility(uuid[])", true],
    ["admin.activity_has_open_dispute(text, uuid)", true],
    ["market.record_order_delivery_completed(uuid, uuid)", false],
    ["finance.split_settlement_summary(text, uuid[])", true],
    ["finance.list_split_settlement_reconciliation(uuid, text, uuid, integer)", false],
    ["finance.split_release_reversal_target(uuid)", false],
    ["market.order_release_context(uuid, uuid)", true],
    ["errands.errand_release_context(uuid, uuid)", true],
    [
      "admin.request_split_refund(uuid, uuid, text, numeric, numeric, numeric, numeric, text)",
      false,
    ],
    ["admin.decide_split_refund(uuid, uuid, text, text)", false],
    ["logistics.public_dispatch_provider_profiles(text, uuid)", false],
    ["logistics.public_active_assignment_provider_ids(text, uuid, uuid[])", false],
    ["logistics.public_context_active_assignment(text, uuid)", false],
    ["logistics.cancel_competing_dispatch_offers(uuid)", false],
    ["logistics.expire_due_dispatch_offers(text, uuid, timestamptz, integer)", true],
    ["private.logistics_delivery_participant(uuid)", false],
    ["private.logistics_delivery_provider(uuid)", false],
    ["logistics.claim_evidence_for_scan(text, integer, bigint)", true],
    ["logistics.record_evidence_scan(uuid, text, text, text)", true],
    ["logistics.release_evidence_scan(uuid, text, text)", true],
  ]
  for (const [signature, workerAllowed] of dispatchHelperFunctions) {
    const metadata = await testClient.query(
      `select p.prosecdef as secdef,
              exists (
                select 1 from unnest(coalesce(p.proconfig, array[]::text[])) as cfg
                 where cfg like 'search_path=%'
              ) as pinned,
              has_function_privilege('hivorr_api', p.oid, 'execute') as api_execute,
              has_function_privilege('hivorr_readonly', p.oid, 'execute') as readonly_execute,
              has_function_privilege('hivorr_worker', p.oid, 'execute') as worker_execute
         from pg_proc p
        where p.oid = $1::regprocedure`,
      [signature],
    )
    const row = metadata.rows[0]
    const apiAllowed =
      !signature.includes("claim_evidence_for_scan") &&
      !signature.includes("record_evidence_scan") &&
      !signature.includes("release_evidence_scan")
    assert(
      row?.secdef === true &&
        row?.pinned === true &&
        row?.api_execute === apiAllowed &&
        row?.readonly_execute === false &&
        row?.worker_execute === workerAllowed,
      `${signature} is security definer with pinned search_path and least-privilege execute`,
    )
  }

  // ---- Logistics assignments RLS, constraints and lifecycle (EP-04-020) ----
  await testClient.query("begin")
  const asgProviderA = await testClient.query(
    "insert into identity.accounts (legal_name, kyc_tier) values ('Assignment Provider A', 'tier_1') returning id",
  )
  const asgProviderAId = asgProviderA.rows[0].id
  const asgProviderB = await testClient.query(
    "insert into identity.accounts (legal_name, kyc_tier) values ('Assignment Provider B', 'tier_1') returning id",
  )
  const asgProviderBId = asgProviderB.rows[0].id
  const asgRequester = await testClient.query(
    "insert into identity.accounts (legal_name, kyc_tier) values ('Assignment Requester', 'tier_1') returning id",
  )
  const asgRequesterId = asgRequester.rows[0].id
  const asgSeller = await testClient.query(
    "insert into identity.accounts (legal_name, kyc_tier) values ('Assignment Seller', 'tier_1') returning id",
  )
  const asgSellerId = asgSeller.rows[0].id
  const asgOutsider = await testClient.query(
    "insert into identity.accounts (legal_name, kyc_tier) values ('Assignment Outsider', 'tier_1') returning id",
  )
  const asgOutsiderId = asgOutsider.rows[0].id
  const asgProviderC = await testClient.query(
    "insert into identity.accounts (legal_name, kyc_tier) values ('Assignment Provider C', 'tier_1') returning id",
  )
  const asgProviderCId = asgProviderC.rows[0].id
  const asgUser = async (accountId, email) => {
    const user = await testClient.query(
      "insert into identity.users (account_id, email) values ($1, $2) returning id",
      [accountId, email],
    )
    return user.rows[0].id
  }
  const asgRequesterUserId = await asgUser(asgRequesterId, "assignment-requester@example.test")
  const asgProviderAUserId = await asgUser(asgProviderAId, "assignment-provider-a@example.test")
  const asgProviderBUserId = await asgUser(asgProviderBId, "assignment-provider-b@example.test")
  const asgProviderCUserId = await asgUser(asgProviderCId, "assignment-provider-c@example.test")
  const asgOutsiderUserId = await asgUser(asgOutsiderId, "assignment-outsider@example.test")
  const asgSellerUserId = await asgUser(asgSellerId, "assignment-seller@example.test")

  const asgContext1 = "01900000-0000-7000-8000-00000000a101"
  const asgContext2 = "01900000-0000-7000-8000-00000000a102"
  const asgContext3 = "01900000-0000-7000-8000-00000000a103"
  const asgErrandContext = "01900000-0000-7000-8000-00000000a104"

  // Real order/errand context rows for the G4-004/G4-005 direct SQL probes.
  const asgStore = await testClient.query(
    `insert into market.stores (owner_account_id, name)
     values ($1, 'Assignment Probe Store')
     returning id`,
    [asgSellerId],
  )
  await testClient.query(
    `insert into market.orders
       (id, buyer_account_id, seller_account_id, store_id, status,
        item_subtotal, delivery_fee, buyer_payment, delivery_address)
     values ($1, $2, $3, $4, 'PENDING_PAYMENT', 100.0000, 0.0000, 100.0000, '{}'::jsonb)`,
    [asgContext1, asgRequesterId, asgSellerId, asgStore.rows[0].id],
  )
  await testClient.query(
    `insert into errands.errand_requests
       (id, requester_account_id, title, pickup_area, dropoff_area, weight_kg, status)
     values ($1, $2, 'Assignment Probe Errand', 'Lagos', 'Abuja', 1.000, 'DRAFT')`,
    [asgErrandContext, asgRequesterId],
  )
  await testClient.query(
    `insert into logistics.provider_profiles
       (account_id, display_name, service_area_text, transport_type, availability)
     values
       ($1, 'Provider A', 'Lagos', 'MOTORCYCLE', 'AVAILABLE'),
       ($2, 'Provider B', 'Lagos', 'MOTORCYCLE', 'AVAILABLE')`,
    [asgProviderAId, asgProviderBId],
  )

  await testClient.query("set local role hivorr_api")
  await testClient.query("select platform.set_identity_context($1, $2)", [
    asgRequesterId,
    asgRequesterUserId,
  ])
  const asgOfferA = await testClient.query(
    `insert into logistics.assignments
       (context_type, context_id, provider_account_id, requester_account_id,
        seller_account_id, status, expires_at)
     values ('order', $1, $2, $3, $4, 'OFFERED', now() + interval '2 minutes')
     returning id, status, accepted_at`,
    [asgContext1, asgProviderAId, asgRequesterId, asgSellerId],
  )
  const asgOfferAId = asgOfferA.rows[0].id
  const asgOfferB = await testClient.query(
    `insert into logistics.assignments
       (context_type, context_id, provider_account_id, requester_account_id,
        seller_account_id, status, expires_at)
     values ('order', $1, $2, $3, $4, 'OFFERED', now() + interval '2 minutes')
     returning id`,
    [asgContext1, asgProviderBId, asgRequesterId, asgSellerId],
  )
  const asgOfferBId = asgOfferB.rows[0].id
  assert(
    asgOfferA.rows[0].status === "OFFERED" && asgOfferA.rows[0].accepted_at === null,
    "dispatch offers start OFFERED without acceptance timestamps",
  )
  assert(
    (
      await testClient.query(
        "select count(*)::int as count from logistics.assignments where id = any($1::uuid[])",
        [[asgOfferAId, asgOfferBId]],
      )
    ).rows[0].count === 2,
    "requester identity sees its request's dispatch offers",
  )

  await testClient.query("select platform.set_identity_context($1, $2)", [
    asgProviderAId,
    asgProviderAUserId,
  ])
  assert(
    (
      await testClient.query(
        "select count(*)::int as count from logistics.assignments where context_id = $1",
        [asgContext1],
      )
    ).rows[0].count === 1,
    "provider A sees only its own offer, not the competing provider's offer",
  )
  const asgAcceptedA = await testClient.query(
    `update logistics.assignments
        set status = 'ACCEPTED'
      where id = $1
      returning status, accepted_at`,
    [asgOfferAId],
  )
  assert(
    asgAcceptedA.rows[0].status === "ACCEPTED" && asgAcceptedA.rows[0].accepted_at !== null,
    "provider acceptance transitions its own offer and stamps accepted_at server-side",
  )

  await testClient.query("select platform.set_identity_context($1, $2)", [
    asgProviderBId,
    asgProviderBUserId,
  ])
  let asgContextUniqueRejected = false
  await testClient.query("savepoint assignment_context_unique_guard")
  try {
    await testClient.query("update logistics.assignments set status = 'ACCEPTED' where id = $1", [
      asgOfferBId,
    ])
  } catch (error) {
    asgContextUniqueRejected =
      error?.code === "23505" &&
      String(error?.constraint ?? error?.message).includes("assignments_one_active_per_context_idx")
    await testClient.query("rollback to savepoint assignment_context_unique_guard")
  }
  assert(
    asgContextUniqueRejected,
    "only one active assignment per order/errand is enforceable by partial unique index",
  )

  // G4-004/G4-005 direct SQL caller-binding probes.
  await testClient.query("select platform.set_identity_context($1, $2)", [
    asgRequesterId,
    asgRequesterUserId,
  ])
  assert(
    (
      await testClient.query(
        "select count(*)::int as count from market.order_dispatch_context($1::uuid)",
        [asgContext1],
      )
    ).rows[0].count === 1,
    "the order buyer/requester reads its dispatch context",
  )
  assert(
    (
      await testClient.query(
        "select count(*)::int as count from errands.errand_dispatch_context($1::uuid)",
        [asgErrandContext],
      )
    ).rows[0].count === 1,
    "the errand requester reads its dispatch context",
  )
  const asgProfilesAsOwner = await testClient.query(
    "select count(*)::int as count from logistics.public_dispatch_provider_profiles('order', $1::uuid)",
    [asgContext1],
  )
  assert(
    asgProfilesAsOwner.rows[0].count === 2,
    "request owner reads dispatch provider profiles for its own context",
  )
  const asgActiveAsOwner = await testClient.query(
    "select account_id from logistics.public_active_assignment_provider_ids('order', $1::uuid, $2::uuid[])",
    [asgContext1, [asgProviderAId, asgProviderBId]],
  )
  assert(
    asgActiveAsOwner.rowCount === 1 && asgActiveAsOwner.rows[0].account_id === asgProviderAId,
    "request owner reads active-assignment eligibility for its own dispatch context",
  )
  assert(
    (
      await testClient.query(
        "select logistics.public_context_active_assignment('order', $1::uuid) as active",
        [asgContext1],
      )
    ).rows[0].active === true,
    "request owner reads active-assignment status for its own dispatch context",
  )

  await testClient.query("select platform.set_identity_context($1, $2)", [
    asgOutsiderId,
    asgOutsiderUserId,
  ])
  assert(
    (
      await testClient.query(
        "select count(*)::int as count from market.order_dispatch_context($1::uuid)",
        [asgContext1],
      )
    ).rows[0].count === 0,
    "an arbitrary authenticated account cannot read another account's order dispatch context",
  )
  assert(
    (
      await testClient.query(
        "select count(*)::int as count from errands.errand_dispatch_context($1::uuid)",
        [asgErrandContext],
      )
    ).rows[0].count === 0,
    "an arbitrary authenticated account cannot read another account's errand dispatch context",
  )
  assert(
    (
      await testClient.query(
        "select count(*)::int as count from logistics.public_dispatch_provider_profiles('order', $1::uuid)",
        [asgContext1],
      )
    ).rows[0].count === 0,
    "an arbitrary authenticated account cannot read dispatch provider profiles",
  )
  assert(
    (
      await testClient.query(
        "select count(*)::int as count from logistics.public_active_assignment_provider_ids('order', $1::uuid, $2::uuid[])",
        [asgContext1, [asgProviderAId, asgProviderBId]],
      )
    ).rows[0].count === 0,
    "an arbitrary authenticated account cannot read active-assignment provider ids",
  )
  assert(
    (
      await testClient.query(
        "select logistics.public_context_active_assignment('order', $1::uuid) as active",
        [asgContext1],
      )
    ).rows[0].active === false,
    "an arbitrary authenticated account cannot read dispatch context active status",
  )
  await testClient.query("select platform.set_identity_context($1, $2)", [
    asgProviderBId,
    asgProviderBUserId,
  ])
  assert(
    (
      await testClient.query(
        "select count(*)::int as count from market.order_dispatch_context($1::uuid)",
        [asgContext1],
      )
    ).rows[0].count === 1,
    "a provider holding an OFFERED assignment reads that order's dispatch context",
  )
  assert(
    (
      await testClient.query(
        "select count(*)::int as count from logistics.public_dispatch_provider_profiles('order', $1::uuid)",
        [asgContext1],
      )
    ).rows[0].count === 2,
    "a provider holding an OFFERED assignment reads dispatch provider profiles for that context",
  )
  await expectDbSqlState(
    "select * from logistics.cancel_competing_dispatch_offers($1::uuid)",
    [asgOfferAId],
    "42501",
    "a non-winning provider cannot cancel competing dispatch offers for another assignment",
  )
  await testClient.query("select platform.set_identity_context($1, $2)", [
    asgOutsiderId,
    asgOutsiderUserId,
  ])
  await expectDbSqlState(
    "select * from logistics.cancel_competing_dispatch_offers($1::uuid)",
    [asgOfferAId],
    "42501",
    "an outsider cannot cancel competing dispatch offers",
  )
  await testClient.query("select platform.set_identity_context($1, $2)", [
    asgProviderAId,
    asgProviderAUserId,
  ])
  const asgCompeting = await testClient.query(
    "select * from logistics.cancel_competing_dispatch_offers($1)",
    [asgOfferAId],
  )
  assert(
    asgCompeting.rowCount === 1 &&
      asgCompeting.rows[0].id === asgOfferBId &&
      asgCompeting.rows[0].cancelled_at !== null,
    "winning acceptance cancels competing offers atomically",
  )
  await testClient.query("select platform.set_identity_context($1, $2)", [
    asgProviderBId,
    asgProviderBUserId,
  ])
  const asgCancelledFresh = await testClient.query(
    "select status, cancelled_at from logistics.assignments where id = $1",
    [asgOfferBId],
  )
  assert(
    asgCancelledFresh.rows[0].status === "CANCELLED" &&
      asgCancelledFresh.rows[0].cancelled_at !== null,
    "competing offer is CANCELLED with a server timestamp",
  )

  // Constrained-login probes for G4-004/G4-005 (actual hivorr_api_login).
  await testClient.query("select platform.set_identity_context($1, $2)", [
    asgRequesterId,
    asgRequesterUserId,
  ])
  await testClient.query(
    `insert into logistics.assignments
       (context_type, context_id, provider_account_id, requester_account_id,
        seller_account_id, status, expires_at)
     values ('errand', $1, $2, $3, null, 'OFFERED', now() + interval '2 minutes')`,
    [asgErrandContext, asgProviderCId, asgRequesterId],
  )
  await testClient.query("reset role")
  await testClient.query("set session authorization hivorr_api_login")
  await testClient.query("select platform.set_identity_context($1, $2)", [
    asgSellerId,
    asgSellerUserId,
  ])
  assert(
    (
      await testClient.query(
        "select count(*)::int as count from market.order_dispatch_context($1::uuid)",
        [asgContext1],
      )
    ).rows[0].count === 1,
    "the order seller reads its dispatch context under the API login",
  )
  await testClient.query("select platform.set_identity_context($1, $2)", [
    asgProviderCId,
    asgProviderCUserId,
  ])
  assert(
    (
      await testClient.query(
        "select count(*)::int as count from errands.errand_dispatch_context($1::uuid)",
        [asgErrandContext],
      )
    ).rows[0].count === 1,
    "a provider holding an OFFERED errand assignment reads that errand's dispatch context",
  )
  assert(
    (
      await testClient.query(
        "select logistics.public_context_active_assignment('errand', $1::uuid) as active",
        [asgErrandContext],
      )
    ).rows[0].active === false,
    "an OFFERED-only errand context has no accepted active assignment yet",
  )
  await testClient.query("select platform.set_identity_context($1, $2)", [
    asgProviderBId,
    asgProviderBUserId,
  ])
  assert(
    (
      await testClient.query(
        "select logistics.public_context_active_assignment('order', $1::uuid) as active",
        [asgContext1],
      )
    ).rows[0].active === true,
    "a provider with cancelled assignment history still sees the context accepted conflict",
  )
  assert(
    (
      await testClient.query(
        "select count(*)::int as count from logistics.public_active_assignment_provider_ids('order', $1::uuid, $2::uuid[])",
        [asgContext1, [asgProviderAId, asgProviderBId]],
      )
    ).rows[0].count === 0,
    "a cancelled provider cannot read active-assignment ids for another provider",
  )
  await testClient.query("select platform.set_identity_context($1, $2)", [
    asgProviderAId,
    asgProviderAUserId,
  ])
  const asgActiveIdsUnderLogin = await testClient.query(
    "select account_id from logistics.public_active_assignment_provider_ids('order', $1::uuid, $2::uuid[]) order by account_id",
    [asgContext1, [asgProviderAId, asgProviderBId]],
  )
  assert(
    asgActiveIdsUnderLogin.rowCount === 1 &&
      asgActiveIdsUnderLogin.rows[0].account_id === asgProviderAId,
    `active-assignment provider ids exclude cancelled providers under the API login (rows=${JSON.stringify(asgActiveIdsUnderLogin.rows)})`,
  )
  await testClient.query("select platform.set_identity_context($1, $2)", [
    asgOutsiderId,
    asgOutsiderUserId,
  ])
  assert(
    (
      await testClient.query(
        "select count(*)::int as count from market.order_dispatch_context($1::uuid)",
        [asgContext1],
      )
    ).rows[0].count === 0,
    "an API login outsider receives no order dispatch context row",
  )
  assert(
    (
      await testClient.query(
        "select count(*)::int as count from errands.errand_dispatch_context($1::uuid)",
        [asgErrandContext],
      )
    ).rows[0].count === 0,
    "an API login outsider receives no errand dispatch context row",
  )
  await testClient.query("select platform.set_identity_context(null::uuid, null::uuid)")
  assert(
    (
      await testClient.query(
        "select count(*)::int as count from market.order_dispatch_context($1::uuid)",
        [asgContext1],
      )
    ).rows[0].count === 0 &&
      (
        await testClient.query(
          "select count(*)::int as count from errands.errand_dispatch_context($1::uuid)",
          [asgErrandContext],
        )
      ).rows[0].count === 0 &&
      (
        await testClient.query(
          "select count(*)::int as count from logistics.public_dispatch_provider_profiles('order', $1::uuid)",
          [asgContext1],
        )
      ).rows[0].count === 0 &&
      (
        await testClient.query(
          "select count(*)::int as count from logistics.public_active_assignment_provider_ids('order', $1::uuid, $2::uuid[])",
          [asgContext1, [asgProviderAId, asgProviderBId]],
        )
      ).rows[0].count === 0 &&
      (
        await testClient.query(
          "select logistics.public_context_active_assignment('order', $1::uuid) as active",
          [asgContext1],
        )
      ).rows[0].active === false,
    "unset identity context receives no dispatch context rows or active-assignment data",
  )
  await expectDbSqlState(
    "select * from logistics.cancel_competing_dispatch_offers($1::uuid)",
    [asgOfferAId],
    "42501",
    "unset identity context cannot cancel competing dispatch offers",
  )
  await testClient.query("reset session authorization")
  await testClient.query("set local role hivorr_api")
  await testClient.query("select platform.set_identity_context($1, $2)", [
    asgRequesterId,
    asgRequesterUserId,
  ])
  const asgOfferSecond = await testClient.query(
    `insert into logistics.assignments
       (context_type, context_id, provider_account_id, requester_account_id,
        seller_account_id, status, expires_at)
     values ('order', $1, $2, $3, $4, 'OFFERED', now() + interval '2 minutes')
     returning id`,
    [asgContext2, asgProviderAId, asgRequesterId, asgSellerId],
  )
  const asgOfferSecondId = asgOfferSecond.rows[0].id
  await testClient.query("select platform.set_identity_context($1, $2)", [
    asgProviderAId,
    asgProviderAUserId,
  ])
  let asgProviderUniqueRejected = false
  await testClient.query("savepoint assignment_provider_unique_guard")
  try {
    await testClient.query("update logistics.assignments set status = 'ACCEPTED' where id = $1", [
      asgOfferSecondId,
    ])
  } catch (error) {
    asgProviderUniqueRejected =
      error?.code === "23505" &&
      String(error?.constraint ?? error?.message).includes(
        "assignments_one_active_per_provider_idx",
      )
    await testClient.query("rollback to savepoint assignment_provider_unique_guard")
  }
  assert(asgProviderUniqueRejected, "one provider cannot hold two active assignments concurrently")

  let asgInvalidTransitionRejected = false
  await testClient.query("savepoint assignment_transition_guard")
  try {
    await testClient.query("update logistics.assignments set status = 'EXPIRED' where id = $1", [
      asgOfferAId,
    ])
  } catch (error) {
    asgInvalidTransitionRejected =
      error?.code === "23514" &&
      String(error?.message).includes("logistics_assignment_transition_invalid")
    await testClient.query("rollback to savepoint assignment_transition_guard")
  }
  assert(asgInvalidTransitionRejected, "illegal assignment transitions are refused by trigger")

  let asgServerStampRejected = false
  await testClient.query("savepoint assignment_timestamp_guard")
  try {
    await testClient.query("update logistics.assignments set accepted_at = now() where id = $1", [
      asgOfferAId,
    ])
  } catch (error) {
    asgServerStampRejected = error?.code === "42501" || error?.code === "23514"
    await testClient.query("rollback to savepoint assignment_timestamp_guard")
  }
  assert(asgServerStampRejected, "clients cannot stamp assignment lifecycle timestamps")

  await testClient.query("select platform.set_identity_context($1, $2)", [
    asgOutsiderId,
    asgOutsiderUserId,
  ])
  assert(
    (await testClient.query("select count(*)::int as count from logistics.assignments")).rows[0]
      .count === 0,
    "rls hides all assignments from non-participant accounts",
  )
  const asgOutsiderUpdate = await testClient.query(
    "update logistics.assignments set status = 'CANCELLED' where id = $1",
    [asgOfferSecondId],
  )
  assert(asgOutsiderUpdate.rowCount === 0, "rls refuses another account's assignment status update")

  await testClient.query("select platform.set_identity_context($1, $2)", [
    asgRequesterId,
    asgRequesterUserId,
  ])
  let asgSelfOfferRejected = false
  await testClient.query("savepoint assignment_self_offer_guard")
  try {
    await testClient.query(
      `insert into logistics.assignments
         (context_type, context_id, provider_account_id, requester_account_id,
          seller_account_id, status, expires_at)
       values ('order', $1, $2, $2, $3, 'OFFERED', now() + interval '2 minutes')`,
      [asgContext3, asgRequesterId, asgSellerId],
    )
  } catch (error) {
    asgSelfOfferRejected = error?.code === "23514"
    await testClient.query("rollback to savepoint assignment_self_offer_guard")
  }
  assert(asgSelfOfferRejected, "requester/buyer account cannot be offered its own request")
  let asgSelfSellerRejected = false
  await testClient.query("savepoint assignment_self_seller_guard")
  try {
    await testClient.query(
      `insert into logistics.assignments
         (context_type, context_id, provider_account_id, requester_account_id,
          seller_account_id, status, expires_at)
       values ('order', $1, $2, $3, $2, 'OFFERED', now() + interval '2 minutes')`,
      [asgContext3, asgSellerId, asgRequesterId],
    )
  } catch (error) {
    asgSelfSellerRejected = error?.code === "23514"
    await testClient.query("rollback to savepoint assignment_self_seller_guard")
  }
  assert(asgSelfSellerRejected, "order seller account cannot be offered its own order")

  const asgExpiredOffer = await testClient.query(
    `insert into logistics.assignments
       (context_type, context_id, provider_account_id, requester_account_id,
        seller_account_id, status, offered_at, expires_at)
     values ('order', $1, $2, $3, $4, 'OFFERED',
             now() - interval '5 minutes', now() - interval '1 minute')
     returning id`,
    [asgContext3, asgProviderBId, asgRequesterId, asgSellerId],
  )
  assert(asgExpiredOffer.rowCount === 1, "due offer fixture is recorded")

  // G4-005 expiry probes under the actual constrained runtime logins
  // (`session_user` not superuser `postgres`), not `set local role`.
  await testClient.query("reset role")
  await testClient.query("set session authorization hivorr_api_login")
  await testClient.query("select platform.set_identity_context($1, $2)", [
    asgOutsiderId,
    asgOutsiderUserId,
  ])
  await expectDbSqlState(
    "select * from logistics.expire_due_dispatch_offers('order', $1, now(), 100)",
    [asgContext3],
    "42501",
    "an API login outsider without a worker role or context assignment cannot expire dispatch offers",
  )
  await testClient.query("select platform.set_identity_context($1, $2)", [
    asgRequesterId,
    asgRequesterUserId,
  ])
  await expectDbSqlState(
    "select * from logistics.expire_due_dispatch_offers('order', $1, now(), 100)",
    [asgContext3],
    "42501",
    "the request owner without an assignment cannot expire dispatch offers through the API login",
  )
  await testClient.query("select platform.set_identity_context($1, $2)", [
    asgProviderAId,
    asgProviderAUserId,
  ])
  const asgFutureNotExpiredApi = await testClient.query(
    "select * from logistics.expire_due_dispatch_offers('order', $1, $2::timestamptz, 100)",
    [asgContext2, "2099-01-01T00:00:00.000Z"],
  )
  assert(
    asgFutureNotExpiredApi.rowCount === 0,
    "an API assignment holder cannot pass a future due time to expire not-yet-due offers",
  )
  await testClient.query("select platform.set_identity_context($1, $2)", [
    asgProviderBId,
    asgProviderBUserId,
  ])
  const asgExpiredRows = await testClient.query(
    `select id, provider_account_id, reassignment_hint_needed
       from logistics.expire_due_dispatch_offers('order', $1, $2::timestamptz, 100)`,
    [asgContext3, "2099-01-01T00:00:00.000Z"],
  )
  assert(
    asgExpiredRows.rowCount === 1 &&
      asgExpiredRows.rows[0].provider_account_id === asgProviderBId &&
      asgExpiredRows.rows[0].reassignment_hint_needed === true,
    "the assigned provider accepting an expired offer expires due offers and reports hint eligibility through the API login",
  )
  await expectDbSqlState(
    "select * from logistics.expire_due_dispatch_offers('order', $1, now(), 100)",
    [asgContext1],
    "42501",
    "an API login provider with no assignment on another context cannot expire its offers",
  )
  await testClient.query("reset session authorization")
  await testClient.query("set session authorization hivorr_worker_login")
  await testClient.query("select platform.set_identity_context($1, $2)", [
    asgOutsiderId,
    asgOutsiderUserId,
  ])
  const asgExpiredByWorker = await testClient.query(
    "select * from logistics.expire_due_dispatch_offers('order', $1, $2::timestamptz, 100)",
    [asgContext2, "2099-01-01T00:00:00.000Z"],
  )
  assert(
    asgExpiredByWorker.rowCount === 1 &&
      asgExpiredByWorker.rows[0].provider_account_id === asgProviderAId,
    "the constrained worker login can expire due offers using the scheduled due time",
  )
  await testClient.query("reset session authorization")
  await testClient.query("set local role hivorr_api")
  await testClient.query("select platform.set_identity_context($1, $2)", [
    asgRequesterId,
    asgRequesterUserId,
  ])
  const asgExpiredReplay = await testClient.query(
    "select * from logistics.expire_due_dispatch_offers('order', $1, now(), 100)",
    [asgContext3],
  )
  assert(asgExpiredReplay.rowCount === 0, "dispatch-offer expiry is idempotent on replay")
  const asgExpiredStatus = await testClient.query(
    "select status from logistics.assignments where id = $1",
    [asgExpiredOffer.rows[0].id],
  )
  assert(asgExpiredStatus.rows[0].status === "EXPIRED", "due offer is marked EXPIRED")
  const asgActiveExpiry = await testClient.query(
    "select * from logistics.expire_due_dispatch_offers('order', $1, now(), 100)",
    [asgContext1],
  )
  assert(asgActiveExpiry.rowCount === 0, "expiry never touches already active/cancelled offers")

  await testClient.query("reset role")
  let asgDeleteRejected = false
  await testClient.query("savepoint assignment_delete_guard")
  try {
    await testClient.query("delete from logistics.assignments where id = $1", [asgOfferAId])
  } catch (error) {
    asgDeleteRejected =
      error?.code === "42501" && String(error?.message).includes("logistics_record_retained")
    await testClient.query("rollback to savepoint assignment_delete_guard")
  }
  assert(asgDeleteRejected, "assignments are retained; no delete path")
  await testClient.query("rollback")

  // ---- Delivery legs, stops, tracking and private proof metadata (EP-04-021) ----
  await testClient.query("begin")
  const dlvRequester = await testClient.query(
    "insert into identity.accounts (legal_name, kyc_tier) values ('Delivery Requester', 'tier_1') returning id",
  )
  const dlvRequesterId = dlvRequester.rows[0].id
  const dlvProvider = await testClient.query(
    "insert into identity.accounts (legal_name, kyc_tier) values ('Delivery Rider', 'tier_1') returning id",
  )
  const dlvProviderId = dlvProvider.rows[0].id
  const dlvSeller = await testClient.query(
    "insert into identity.accounts (legal_name, kyc_tier) values ('Delivery Seller', 'tier_1') returning id",
  )
  const dlvSellerId = dlvSeller.rows[0].id
  const dlvOutsider = await testClient.query(
    "insert into identity.accounts (legal_name, kyc_tier) values ('Delivery Outsider', 'tier_1') returning id",
  )
  const dlvOutsiderId = dlvOutsider.rows[0].id
  const dlvUser = async (accountId, email) => {
    const user = await testClient.query(
      "insert into identity.users (account_id, email) values ($1, $2) returning id",
      [accountId, email],
    )
    return user.rows[0].id
  }
  const dlvRequesterUserId = await dlvUser(dlvRequesterId, "delivery-probe-requester@example.test")
  const dlvProviderUserId = await dlvUser(dlvProviderId, "delivery-probe-rider@example.test")
  const dlvOutsiderUserId = await dlvUser(dlvOutsiderId, "delivery-probe-outsider@example.test")
  const dlvContextId = "01900000-0000-7000-8000-00000000d501"
  const dlvAssignment = await testClient.query(
    `insert into logistics.assignments
       (context_type, context_id, provider_account_id, requester_account_id,
        seller_account_id, status, offered_at, expires_at)
     values ('order', $1, $2, $3, $4, 'OFFERED', now(), now() + interval '10 minutes')
     returning id`,
    [dlvContextId, dlvProviderId, dlvRequesterId, dlvSellerId],
  )
  const dlvAssignmentId = dlvAssignment.rows[0].id

  await testClient.query("set local role hivorr_api")
  await testClient.query("select platform.set_identity_context($1, $2)", [
    dlvProviderId,
    dlvProviderUserId,
  ])
  await testClient.query("update logistics.assignments set status = 'ACCEPTED' where id = $1", [
    dlvAssignmentId,
  ])
  const dlvDelivery = await testClient.query(
    `insert into logistics.deliveries
       (assignment_id, context_type, context_id, requester_account_id, provider_account_id)
     values ($1, 'order', $2, $3, $4)
     returning id, status`,
    [dlvAssignmentId, dlvContextId, dlvRequesterId, dlvProviderId],
  )
  const dlvDeliveryId = dlvDelivery.rows[0].id
  assert(
    dlvDelivery.rows[0].status === "ASSIGNED",
    "delivery starts in server-owned ASSIGNED state",
  )
  await testClient.query(
    `insert into logistics.delivery_confirmation_codes (delivery_id, code_hash, key_id)
     values ($1, $2, $3)`,
    [dlvDeliveryId, "a".repeat(64), "v1"],
  )
  const dlvConfirmationRiderRead = await testClient.query(
    "select code_hash, key_id, failed_attempts from logistics.delivery_confirmation_codes where delivery_id = $1",
    [dlvDeliveryId],
  )
  assert(
    dlvConfirmationRiderRead.rows[0]?.key_id === "v1" &&
      dlvConfirmationRiderRead.rows[0]?.failed_attempts === 0,
    "assigned rider reads own confirmation state through forced RLS",
  )
  let dlvConfirmationCodeHashUpdateRejected = false
  await testClient.query("savepoint delivery_confirmation_hash_guard")
  try {
    await testClient.query(
      "update logistics.delivery_confirmation_codes set code_hash = $2 where delivery_id = $1",
      [dlvDeliveryId, "b".repeat(64)],
    )
  } catch (error) {
    dlvConfirmationCodeHashUpdateRejected = error?.code === "42501"
    await testClient.query("rollback to savepoint delivery_confirmation_hash_guard")
  }
  assert(
    dlvConfirmationCodeHashUpdateRejected,
    "api cannot update confirmation code hash or key identity columns",
  )
  let dlvDuplicateDeliveryRejected = false
  await testClient.query("savepoint delivery_duplicate_guard")
  try {
    await testClient.query(
      `insert into logistics.deliveries
         (assignment_id, context_type, context_id, requester_account_id, provider_account_id)
       values ($1, 'order', $2, $3, $4)`,
      [dlvAssignmentId, dlvContextId, dlvRequesterId, dlvProviderId],
    )
  } catch (error) {
    dlvDuplicateDeliveryRejected = error?.code === "23505"
    await testClient.query("rollback to savepoint delivery_duplicate_guard")
  }
  assert(dlvDuplicateDeliveryRejected, "one delivery per accepted assignment is enforced")
  const dlvStopOne = await testClient.query(
    `insert into logistics.delivery_stops (delivery_id, sequence, label)
     values ($1, 1, '  Lagos Storefront  ') returning id, sequence, label, status`,
    [dlvDeliveryId],
  )
  const dlvStopOneId = dlvStopOne.rows[0].id
  assert(
    dlvStopOne.rows[0].label === "Lagos Storefront" && dlvStopOne.rows[0].status === "PENDING",
    "stop label is trimmed and stop starts PENDING",
  )
  const dlvStopTwo = await testClient.query(
    `insert into logistics.delivery_stops (delivery_id, sequence, label)
     values ($1, 2, 'Lagos, Lagos') returning id`,
    [dlvDeliveryId],
  )
  const dlvStopTwoId = dlvStopTwo.rows[0].id
  const dlvLeg = await testClient.query(
    `insert into logistics.delivery_legs (delivery_id, sequence)
     values ($1, 1) returning id, status`,
    [dlvDeliveryId],
  )
  const dlvLegId = dlvLeg.rows[0].id
  assert(dlvLeg.rows[0].status === "PENDING", "delivery leg starts PENDING")
  const dlvEventOne = await testClient.query(
    `insert into logistics.delivery_events
       (delivery_id, context_type, context_id, sequence, event_type,
        delivery_status, stop_sequence)
     values ($1, 'order', $2, 1, 'DELIVERY_STATUS_CHANGED', 'ASSIGNED', null)
     returning id, sequence, occurred_at`,
    [dlvDeliveryId, dlvContextId],
  )
  assert(
    dlvEventOne.rows[0].sequence === 1 && dlvEventOne.rows[0].occurred_at !== null,
    "initial delivery tracking event is sequence 1 with server timestamp",
  )
  let dlvEventSequenceRejected = false
  await testClient.query("savepoint delivery_event_sequence_guard")
  try {
    await testClient.query(
      `insert into logistics.delivery_events
         (delivery_id, context_type, context_id, sequence, event_type,
          delivery_status, stop_sequence)
       values ($1, 'order', $2, 3, 'DELIVERY_PROGRESS', 'ASSIGNED', null)`,
      [dlvDeliveryId, dlvContextId],
    )
  } catch (error) {
    dlvEventSequenceRejected =
      error?.code === "23514" && String(error?.message).includes("delivery_event_sequence_invalid")
    await testClient.query("rollback to savepoint delivery_event_sequence_guard")
  }
  assert(dlvEventSequenceRejected, "delivery tracking event sequence must be contiguous")

  await testClient.query("select platform.set_identity_context($1, $2)", [
    dlvRequesterId,
    dlvRequesterUserId,
  ])
  assert(
    (
      await testClient.query(
        "select count(*)::int as count from logistics.deliveries where id = $1",
        [dlvDeliveryId],
      )
    ).rows[0].count === 1,
    "requester/buyer participant reads the delivery",
  )
  assert(
    (
      await testClient.query(
        "select count(*)::int as count from logistics.delivery_stops where delivery_id = $1",
        [dlvDeliveryId],
      )
    ).rows[0].count === 2 &&
      (
        await testClient.query(
          "select count(*)::int as count from logistics.delivery_legs where delivery_id = $1",
          [dlvDeliveryId],
        )
      ).rows[0].count === 1 &&
      (
        await testClient.query(
          "select count(*)::int as count from logistics.delivery_events where delivery_id = $1",
          [dlvDeliveryId],
        )
      ).rows[0].count === 1,
    "requester participant reads delivery stops, legs and tracking events",
  )
  assert(
    (
      await testClient.query("update logistics.deliveries set status = 'PICKED_UP' where id = $1", [
        dlvDeliveryId,
      ])
    ).rowCount === 0 &&
      (
        await testClient.query(
          "update logistics.delivery_stops set status = 'ARRIVED' where id = $1",
          [dlvStopOneId],
        )
      ).rowCount === 0,
    "rls refuses requester/buyer delivery or stop progression updates",
  )
  assert(
    (
      await testClient.query(
        "select count(*)::int as count from logistics.delivery_confirmation_codes where delivery_id = $1",
        [dlvDeliveryId],
      )
    ).rows[0].count === 1,
    "requester participant reads confirmation key-id metadata under forced RLS",
  )
  let dlvRequesterConfirmationUpdateRejected = false
  await testClient.query("savepoint delivery_confirmation_requester_update_guard")
  try {
    await testClient.query(
      "update logistics.delivery_confirmation_codes set failed_attempts = 1 where delivery_id = $1",
      [dlvDeliveryId],
    )
  } catch (error) {
    dlvRequesterConfirmationUpdateRejected = error?.code === "42501"
    await testClient.query("rollback to savepoint delivery_confirmation_requester_update_guard")
  }
  assert(
    dlvRequesterConfirmationUpdateRejected,
    "api has no direct confirmation-state update grant for requester or rider",
  )
  let dlvRequesterConfirmationInsertRejected = false
  await testClient.query("savepoint delivery_confirmation_requester_insert_guard")
  try {
    await testClient.query(
      `insert into logistics.delivery_confirmation_codes (delivery_id, code_hash, key_id)
       values ($1, $2, $3)`,
      [dlvDeliveryId, "d".repeat(64), "v1"],
    )
  } catch (error) {
    dlvRequesterConfirmationInsertRejected = error?.code === "42501"
    await testClient.query("rollback to savepoint delivery_confirmation_requester_insert_guard")
  }
  assert(dlvRequesterConfirmationInsertRejected, "rls refuses requester confirmation-state insert")

  await testClient.query("select platform.set_identity_context($1, $2)", [
    dlvOutsiderId,
    dlvOutsiderUserId,
  ])
  for (const table of [
    "deliveries",
    "delivery_stops",
    "delivery_legs",
    "delivery_events",
    "delivery_evidence",
    "delivery_confirmation_codes",
  ]) {
    assert(
      (await testClient.query(`select count(*)::int as count from logistics.${table}`)).rows[0]
        .count === 0,
      `rls hides logistics.${table} from non-participants`,
    )
  }
  assert(
    (
      await testClient.query("update logistics.deliveries set status = 'CANCELLED' where id = $1", [
        dlvDeliveryId,
      ])
    ).rowCount === 0,
    "rls refuses another account's delivery update",
  )
  let dlvOutsiderConfirmationUpdateRejected = false
  await testClient.query("savepoint delivery_confirmation_outsider_update_guard")
  try {
    await testClient.query(
      "update logistics.delivery_confirmation_codes set failed_attempts = 1 where delivery_id = $1",
      [dlvDeliveryId],
    )
  } catch (error) {
    dlvOutsiderConfirmationUpdateRejected = error?.code === "42501"
    await testClient.query("rollback to savepoint delivery_confirmation_outsider_update_guard")
  }
  assert(
    dlvOutsiderConfirmationUpdateRejected,
    "api has no direct confirmation-state update grant for non-riders",
  )
  let dlvOutsiderConfirmationInsertRejected = false
  await testClient.query("savepoint delivery_confirmation_outsider_insert_guard")
  try {
    await testClient.query(
      `insert into logistics.delivery_confirmation_codes (delivery_id, code_hash, key_id)
       values ($1, $2, $3)`,
      [dlvDeliveryId, "e".repeat(64), "v1"],
    )
  } catch (error) {
    dlvOutsiderConfirmationInsertRejected = error?.code === "42501"
    await testClient.query("rollback to savepoint delivery_confirmation_outsider_insert_guard")
  }
  assert(dlvOutsiderConfirmationInsertRejected, "rls refuses non-rider confirmation-state insert")
  let dlvOutsiderStopInsertRejected = false
  await testClient.query("savepoint delivery_outsider_stop_insert_guard")
  try {
    await testClient.query(
      "insert into logistics.delivery_stops (delivery_id, sequence, label) values ($1, 3, 'Forged')",
      [dlvDeliveryId],
    )
  } catch (error) {
    dlvOutsiderStopInsertRejected = error?.code === "42501"
    await testClient.query("rollback to savepoint delivery_outsider_stop_insert_guard")
  }
  assert(dlvOutsiderStopInsertRejected, "rls refuses another account's stop insert")

  await testClient.query("select platform.set_identity_context($1, $2)", [
    dlvProviderId,
    dlvProviderUserId,
  ])
  let dlvOutOfOrderStopRejected = false
  await testClient.query("savepoint delivery_stop_order_guard")
  try {
    await testClient.query("update logistics.delivery_stops set status = 'ARRIVED' where id = $1", [
      dlvStopTwoId,
    ])
  } catch (error) {
    dlvOutOfOrderStopRejected =
      error?.code === "23514" && String(error?.message).includes("delivery_stop_out_of_order")
    await testClient.query("rollback to savepoint delivery_stop_order_guard")
  }
  assert(
    dlvOutOfOrderStopRejected,
    "later delivery stop cannot arrive before earlier stops complete",
  )
  await testClient.query("update logistics.delivery_stops set status = 'ARRIVED' where id = $1", [
    dlvStopOneId,
  ])
  await testClient.query("update logistics.delivery_stops set status = 'COMPLETED' where id = $1", [
    dlvStopOneId,
  ])
  const dlvStoppedOne = await testClient.query(
    "select status, completed_at from logistics.delivery_stops where id = $1",
    [dlvStopOneId],
  )
  assert(
    dlvStoppedOne.rows[0].status === "COMPLETED" && dlvStoppedOne.rows[0].completed_at !== null,
    "stop completion stamps completed_at server-side",
  )
  let dlvIllegalDeliveryTransitionRejected = false
  await testClient.query("savepoint delivery_transition_guard")
  try {
    await testClient.query("update logistics.deliveries set status = 'DELIVERED' where id = $1", [
      dlvDeliveryId,
    ])
  } catch (error) {
    dlvIllegalDeliveryTransitionRejected =
      error?.code === "23514" && String(error?.message).includes("delivery_transition_invalid")
    await testClient.query("rollback to savepoint delivery_transition_guard")
  }
  assert(dlvIllegalDeliveryTransitionRejected, "illegal delivery status transitions are refused")

  await testClient.query("update logistics.deliveries set status = 'PICKED_UP' where id = $1", [
    dlvDeliveryId,
  ])
  await testClient.query("update logistics.deliveries set status = 'IN_TRANSIT' where id = $1", [
    dlvDeliveryId,
  ])
  await testClient.query(
    "update logistics.delivery_legs set status = 'IN_PROGRESS' where id = $1",
    [dlvLegId],
  )
  const dlvLegStarted = await testClient.query(
    "select status, started_at from logistics.delivery_legs where id = $1",
    [dlvLegId],
  )
  assert(
    dlvLegStarted.rows[0].status === "IN_PROGRESS" && dlvLegStarted.rows[0].started_at !== null,
    "delivery leg start stamps started_at server-side",
  )
  const dlvLegTwo = await testClient.query(
    "insert into logistics.delivery_legs (delivery_id, sequence) values ($1, 2) returning id",
    [dlvDeliveryId],
  )
  let dlvActiveLegUniqueRejected = false
  await testClient.query("savepoint delivery_leg_active_guard")
  try {
    await testClient.query(
      "update logistics.delivery_legs set status = 'IN_PROGRESS' where id = $1",
      [dlvLegTwo.rows[0].id],
    )
  } catch (error) {
    dlvActiveLegUniqueRejected =
      error?.code === "23505" &&
      String(error?.constraint ?? error?.message).includes(
        "delivery_legs_one_active_per_delivery_idx",
      )
    await testClient.query("rollback to savepoint delivery_leg_active_guard")
  }
  assert(dlvActiveLegUniqueRejected, "one active delivery leg per delivery/assignment is enforced")
  await testClient.query("update logistics.delivery_stops set status = 'ARRIVED' where id = $1", [
    dlvStopTwoId,
  ])
  await testClient.query("update logistics.delivery_stops set status = 'COMPLETED' where id = $1", [
    dlvStopTwoId,
  ])
  await testClient.query("update logistics.delivery_legs set status = 'COMPLETED' where id = $1", [
    dlvLegId,
  ])
  await testClient.query("update logistics.deliveries set status = 'ARRIVED' where id = $1", [
    dlvDeliveryId,
  ])
  let dlvProofRequiredRejected = false
  await testClient.query("savepoint delivery_proof_required_guard")
  try {
    await testClient.query("update logistics.deliveries set status = 'DELIVERED' where id = $1", [
      dlvDeliveryId,
    ])
  } catch (error) {
    dlvProofRequiredRejected =
      error?.code === "23514" && String(error?.message).includes("proof_of_delivery_photo_required")
    await testClient.query("rollback to savepoint delivery_proof_required_guard")
  }
  assert(dlvProofRequiredRejected, "completion requires clean JPEG/PNG proof-of-delivery photo")

  const dlvEvidence = await testClient.query(
    `insert into logistics.delivery_evidence
       (delivery_id, uploader_account_id, bucket, object_key,
        content_type, size_bytes, sha256)
     values ($1, $2, 'private-documents', $3, 'image/jpeg', 2048, $4)
     returning id, scan_state, scan_attempts, scanned_at`,
    [
      dlvDeliveryId,
      dlvProviderId,
      `logistics/${dlvDeliveryId}/${dlvProviderId}/probe-evidence`,
      "c".repeat(64),
    ],
  )
  const dlvEvidenceId = dlvEvidence.rows[0].id
  assert(
    dlvEvidence.rows[0].scan_state === "PENDING" &&
      dlvEvidence.rows[0].scan_attempts === 0 &&
      dlvEvidence.rows[0].scanned_at === null,
    "delivery evidence starts server-owned PENDING with no scan result",
  )
  let dlvEvidencePdfRejected = false
  await testClient.query("savepoint delivery_evidence_pdf_guard")
  try {
    await testClient.query(
      `insert into logistics.delivery_evidence
         (delivery_id, uploader_account_id, bucket, object_key,
          content_type, size_bytes, sha256)
       values ($1, $2, 'private-documents', $3, 'application/pdf', 2048, $4)`,
      [
        dlvDeliveryId,
        dlvProviderId,
        `logistics/${dlvDeliveryId}/${dlvProviderId}/probe-pdf`,
        "f".repeat(64),
      ],
    )
  } catch (error) {
    dlvEvidencePdfRejected =
      error?.code === "23514" && String(error?.message).includes("delivery_evidence_photo_only")
    await testClient.query("rollback to savepoint delivery_evidence_pdf_guard")
  }
  assert(dlvEvidencePdfRejected, "new delivery evidence refuses non-JPEG/PNG photos")
  let dlvEvidenceDirectUpdateRejected = false
  await testClient.query("savepoint delivery_evidence_update_guard")
  try {
    await testClient.query(
      "update logistics.delivery_evidence set scan_state = 'CLEAN' where id = $1",
      [dlvEvidenceId],
    )
  } catch (error) {
    dlvEvidenceDirectUpdateRejected = error?.code === "42501"
    await testClient.query("rollback to savepoint delivery_evidence_update_guard")
  }
  assert(dlvEvidenceDirectUpdateRejected, "api role cannot directly update evidence scan state")
  let dlvEvidenceOutsideInsertRejected = false
  await testClient.query("savepoint delivery_evidence_outside_insert_guard")
  try {
    await testClient.query(
      `insert into logistics.delivery_evidence
         (delivery_id, uploader_account_id, bucket, object_key,
          content_type, size_bytes, sha256)
       values ($1, $2, 'private-documents', $3, 'application/pdf', 1024, $4)`,
      [
        dlvDeliveryId,
        dlvOutsiderId,
        `logistics/${dlvDeliveryId}/${dlvOutsiderId}/forged`,
        "d".repeat(64),
      ],
    )
  } catch (error) {
    dlvEvidenceOutsideInsertRejected = error?.code === "42501" || error?.code === "23514"
    await testClient.query("rollback to savepoint delivery_evidence_outside_insert_guard")
  }
  assert(dlvEvidenceOutsideInsertRejected, "evidence cannot be inserted for a non-rider uploader")

  await testClient.query("set local role hivorr_worker")
  const dlvClaim = await testClient.query(
    "select id, attempts from logistics.claim_evidence_for_scan('probe-delivery-worker', 10, 60000)",
  )
  assert(
    dlvClaim.rows.some((row) => row.id === dlvEvidenceId && row.attempts === 1),
    "worker-like role claims pending delivery evidence through narrow function",
  )
  await testClient.query("select logistics.record_evidence_scan($1, $2, $3, $4)", [
    dlvEvidenceId,
    "probe-delivery-worker",
    "INFECTED",
    "probe signature",
  ])
  await testClient.query("reset role")
  const dlvDecided = await testClient.query(
    "select scan_state, scanned_at, scan_detail from logistics.delivery_evidence where id = $1",
    [dlvEvidenceId],
  )
  assert(
    dlvDecided.rows[0].scan_state === "INFECTED" &&
      dlvDecided.rows[0].scanned_at !== null &&
      dlvDecided.rows[0].scan_detail === "probe signature",
    "scan worker decision records terminal state and timestamp",
  )
  await testClient.query("set local role hivorr_worker")
  let dlvEvidenceReplayRejected = false
  await testClient.query("savepoint delivery_evidence_replay_guard")
  try {
    await testClient.query("select logistics.record_evidence_scan($1, $2, $3, $4)", [
      dlvEvidenceId,
      "probe-delivery-worker",
      "CLEAN",
      "late",
    ])
  } catch (error) {
    dlvEvidenceReplayRejected =
      error?.code === "23514" && String(error?.message).includes("evidence_scan_already_decided")
    await testClient.query("rollback to savepoint delivery_evidence_replay_guard")
  }
  assert(dlvEvidenceReplayRejected, "decided evidence scan state cannot be overwritten")

  await testClient.query("set local role hivorr_api")
  await testClient.query("select platform.set_identity_context($1, $2)", [
    dlvProviderId,
    dlvProviderUserId,
  ])
  const dlvCleanEvidence = await testClient.query(
    `insert into logistics.delivery_evidence
       (delivery_id, uploader_account_id, bucket, object_key,
        content_type, size_bytes, sha256)
     values ($1, $2, 'private-documents', $3, 'image/png', 4096, $4)
     returning id`,
    [
      dlvDeliveryId,
      dlvProviderId,
      `logistics/${dlvDeliveryId}/${dlvProviderId}/probe-clean`,
      "e".repeat(64),
    ],
  )
  await testClient.query("set local role hivorr_worker")
  await testClient.query(
    "select logistics.claim_evidence_for_scan('probe-delivery-worker', 10, 60000)",
  )
  await testClient.query("select logistics.record_evidence_scan($1, $2, $3, $4)", [
    dlvCleanEvidence.rows[0].id,
    "probe-delivery-worker",
    "CLEAN",
    "clean",
  ])
  await testClient.query("set local role hivorr_api")
  await testClient.query("select platform.set_identity_context($1, $2)", [
    dlvRequesterId,
    dlvRequesterUserId,
  ])
  assert(
    (
      await testClient.query(
        "select count(*)::int as count from logistics.delivery_evidence where delivery_id = $1",
        [dlvDeliveryId],
      )
    ).rows[0].count === 2,
    "requester participant reads delivery evidence metadata",
  )
  await testClient.query("select platform.set_identity_context($1, $2)", [
    dlvProviderId,
    dlvProviderUserId,
  ])
  let dlvActivePhotoCapRejected = false
  await testClient.query("savepoint delivery_photo_slot_cap_guard")
  try {
    for (let index = 0; index < 4; index += 1) {
      await testClient.query(
        `insert into logistics.delivery_evidence
           (delivery_id, uploader_account_id, bucket, object_key,
            content_type, size_bytes, sha256)
         values ($1, $2, 'private-documents', $3, 'image/png', 2048, $4)`,
        [
          dlvDeliveryId,
          dlvProviderId,
          `logistics/${dlvDeliveryId}/${dlvProviderId}/probe-active-${index}`,
          "1".repeat(64),
        ],
      )
    }
    await testClient.query("savepoint delivery_photo_slot_reject_guard")
    try {
      await testClient.query(
        `insert into logistics.delivery_evidence
           (delivery_id, uploader_account_id, bucket, object_key,
            content_type, size_bytes, sha256)
         values ($1, $2, 'private-documents', $3, 'image/png', 2048, $4)`,
        [
          dlvDeliveryId,
          dlvProviderId,
          `logistics/${dlvDeliveryId}/${dlvProviderId}/probe-active-overflow`,
          "2".repeat(64),
        ],
      )
    } catch (error) {
      dlvActivePhotoCapRejected =
        error?.code === "23514" &&
        String(error?.message).includes("delivery_evidence_limit_exceeded")
      await testClient.query("rollback to savepoint delivery_photo_slot_reject_guard")
    }
  } finally {
    await testClient.query("rollback to savepoint delivery_photo_slot_cap_guard")
  }
  assert(dlvActivePhotoCapRejected, "database enforces the five active/clean proof-photo cap")

  let dlvFailedPhotoSlotReuse = false
  await testClient.query("savepoint delivery_photo_failed_slot_guard")
  try {
    for (let index = 0; index < 5; index += 1) {
      const failed = await testClient.query(
        `insert into logistics.delivery_evidence
           (delivery_id, uploader_account_id, bucket, object_key,
            content_type, size_bytes, sha256)
         values ($1, $2, 'private-documents', $3, 'image/jpeg', 2048, $4)
         returning id`,
        [
          dlvDeliveryId,
          dlvProviderId,
          `logistics/${dlvDeliveryId}/${dlvProviderId}/probe-failed-${index}`,
          "3".repeat(64),
        ],
      )
      await testClient.query("reset role")
      await testClient.query(
        "update logistics.delivery_evidence set scan_state = 'FAILED', scanned_at = now(), scan_detail = 'probe failed' where id = $1",
        [failed.rows[0].id],
      )
      await testClient.query("set local role hivorr_api")
      await testClient.query("select platform.set_identity_context($1, $2)", [
        dlvProviderId,
        dlvProviderUserId,
      ])
    }
    const replacement = await testClient.query(
      `insert into logistics.delivery_evidence
         (delivery_id, uploader_account_id, bucket, object_key,
          content_type, size_bytes, sha256)
       values ($1, $2, 'private-documents', $3, 'image/png', 2048, $4)
       returning id`,
      [
        dlvDeliveryId,
        dlvProviderId,
        `logistics/${dlvDeliveryId}/${dlvProviderId}/probe-replacement`,
        "4".repeat(64),
      ],
    )
    dlvFailedPhotoSlotReuse = replacement.rows[0]?.id !== undefined
  } finally {
    await testClient.query("rollback to savepoint delivery_photo_failed_slot_guard")
  }
  assert(
    dlvFailedPhotoSlotReuse,
    "database permits a new proof photo after five FAILED rows without consuming a photo slot",
  )

  let dlvUploadAttemptCapRejected = false
  await testClient.query("savepoint delivery_photo_attempt_cap_guard")
  try {
    for (let index = 0; index < 13; index += 1) {
      const attempt = await testClient.query(
        `insert into logistics.delivery_evidence
           (delivery_id, uploader_account_id, bucket, object_key,
            content_type, size_bytes, sha256)
         values ($1, $2, 'private-documents', $3, 'image/jpeg', 2048, $4)
         returning id`,
        [
          dlvDeliveryId,
          dlvProviderId,
          `logistics/${dlvDeliveryId}/${dlvProviderId}/probe-attempt-${index}`,
          "5".repeat(64),
        ],
      )
      await testClient.query("reset role")
      await testClient.query(
        "update logistics.delivery_evidence set scan_state = 'FAILED', scanned_at = now(), scan_detail = 'probe failed' where id = $1",
        [attempt.rows[0].id],
      )
      await testClient.query("set local role hivorr_api")
      await testClient.query("select platform.set_identity_context($1, $2)", [
        dlvProviderId,
        dlvProviderUserId,
      ])
    }
    await testClient.query("savepoint delivery_photo_attempt_reject_guard")
    try {
      await testClient.query(
        `insert into logistics.delivery_evidence
           (delivery_id, uploader_account_id, bucket, object_key,
            content_type, size_bytes, sha256)
         values ($1, $2, 'private-documents', $3, 'image/png', 2048, $4)`,
        [
          dlvDeliveryId,
          dlvProviderId,
          `logistics/${dlvDeliveryId}/${dlvProviderId}/probe-attempt-overflow`,
          "6".repeat(64),
        ],
      )
    } catch (error) {
      dlvUploadAttemptCapRejected =
        error?.code === "23514" &&
        String(error?.message).includes("delivery_evidence_upload_limit_exceeded")
      await testClient.query("rollback to savepoint delivery_photo_attempt_reject_guard")
    }
  } finally {
    await testClient.query("rollback to savepoint delivery_photo_attempt_cap_guard")
  }
  assert(
    dlvUploadAttemptCapRejected,
    "database enforces the fifteen-attempt lifetime upload cap per delivery",
  )

  let dlvConfirmationRequiredRejected = false
  await testClient.query("savepoint delivery_confirmation_required_guard")
  try {
    await testClient.query(
      `update logistics.deliveries
          set status = 'DELIVERED', proof_note = '  Probe completed  '
        where id = $1`,
      [dlvDeliveryId],
    )
  } catch (error) {
    dlvConfirmationRequiredRejected =
      error?.code === "23514" &&
      String(error?.message).includes("delivery_confirmation_not_consumed")
    await testClient.query("rollback to savepoint delivery_confirmation_required_guard")
  }
  assert(dlvConfirmationRequiredRejected, "completion requires a consumed confirmation code")

  // Caller-binding negative probes for both new definer helpers: requester,
  // outsider and unset identity must be refused 42501 with no state change.
  await testClient.query("set local role hivorr_api")
  for (const identity of [
    { label: "requester", accountId: dlvRequesterId, userId: dlvRequesterUserId },
    { label: "outsider", accountId: dlvOutsiderId, userId: dlvOutsiderUserId },
    { label: "unset", accountId: null, userId: null },
  ]) {
    if (identity.accountId === null) {
      await testClient.query("select platform.set_identity_context(null::uuid, null::uuid)")
    } else {
      await testClient.query("select platform.set_identity_context($1, $2)", [
        identity.accountId,
        identity.userId,
      ])
    }
    for (const [functionName, sql] of [
      [
        "record_delivery_confirmation_failure",
        "select * from logistics.record_delivery_confirmation_failure($1)",
      ],
      [
        "consume_delivery_confirmation",
        "select logistics.consume_delivery_confirmation($1) as consumed",
      ],
    ]) {
      let dlvCallerBindingRejected = false
      await testClient.query("savepoint delivery_confirmation_caller_binding_guard")
      try {
        await testClient.query(sql, [dlvDeliveryId])
      } catch (error) {
        dlvCallerBindingRejected =
          error?.code === "42501" && String(error?.message).includes("delivery_rider_required")
        await testClient.query("rollback to savepoint delivery_confirmation_caller_binding_guard")
      }
      assert(
        dlvCallerBindingRejected,
        `logistics.${functionName} refuses ${identity.label} caller with 42501 delivery_rider_required`,
      )
    }
  }
  await testClient.query("select platform.set_identity_context($1, $2)", [
    dlvProviderId,
    dlvProviderUserId,
  ])
  const dlvCallerBindingState = await testClient.query(
    `select failed_attempts, locked_until, used_at, invalidated_at
       from logistics.delivery_confirmation_codes
      where delivery_id = $1`,
    [dlvDeliveryId],
  )
  assert(
    dlvCallerBindingState.rows[0].failed_attempts === 0 &&
      dlvCallerBindingState.rows[0].locked_until === null &&
      dlvCallerBindingState.rows[0].used_at === null &&
      dlvCallerBindingState.rows[0].invalidated_at === null,
    "refused non-provider confirmation calls mutate no state",
  )

  // Direct SQL reset/direct-use probes for every state column across provider,
  // requester and outsider identities: the API has no update grant on any.
  for (const identity of [
    { label: "provider", accountId: dlvProviderId, userId: dlvProviderUserId },
    { label: "requester", accountId: dlvRequesterId, userId: dlvRequesterUserId },
    { label: "outsider", accountId: dlvOutsiderId, userId: dlvOutsiderUserId },
  ]) {
    await testClient.query("select platform.set_identity_context($1, $2)", [
      identity.accountId,
      identity.userId,
    ])
    for (const [column, value] of [
      ["failed_attempts", "1"],
      ["locked_until", "now() + interval '15 minutes'"],
      ["used_at", "now()"],
      ["invalidated_at", "now()"],
    ]) {
      let dlvDirectUpdateRejected = false
      await testClient.query("savepoint delivery_confirmation_direct_update_guard")
      try {
        await testClient.query(
          `update logistics.delivery_confirmation_codes
              set ${column} = ${value}
            where delivery_id = $1`,
          [dlvDeliveryId],
        )
      } catch (error) {
        dlvDirectUpdateRejected = error?.code === "42501"
        await testClient.query("rollback to savepoint delivery_confirmation_direct_update_guard")
      }
      assert(
        dlvDirectUpdateRejected,
        `api cannot directly update confirmation ${column} as ${identity.label} (direct SQL reset/direct-use denied)`,
      )
    }
  }
  await testClient.query("select platform.set_identity_context($1, $2)", [
    dlvProviderId,
    dlvProviderUserId,
  ])

  let dlvConfirmationLockProbe = false
  await testClient.query("savepoint delivery_confirmation_lock_guard")
  try {
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      const failure = await testClient.query(
        "select failed_attempts, locked_until from logistics.record_delivery_confirmation_failure($1)",
        [dlvDeliveryId],
      )
      assert(
        failure.rows[0]?.failed_attempts === attempt,
        `confirmation failure attempt ${attempt} records monotonically through caller-bound function`,
      )
    }
    const dlvLockedBeforeRepeat = await testClient.query(
      "select locked_until::text as locked_until_text from logistics.delivery_confirmation_codes where delivery_id = $1",
      [dlvDeliveryId],
    )
    const dlvLockedFailureAgain = await testClient.query(
      "select failed_attempts, locked_until from logistics.record_delivery_confirmation_failure($1)",
      [dlvDeliveryId],
    )
    const dlvLockedAfterRepeat = await testClient.query(
      "select locked_until::text as locked_until_text from logistics.delivery_confirmation_codes where delivery_id = $1",
      [dlvDeliveryId],
    )
    const dlvLockedConsume = await testClient.query(
      "select logistics.consume_delivery_confirmation($1) as consumed",
      [dlvDeliveryId],
    )
    const dlvLockedState = await testClient.query(
      `select failed_attempts, locked_until,
              (locked_until is not null and locked_until > now()) as is_locked,
              locked_until > now() + interval '14 minutes' as at_least_14m,
              locked_until <= now() + interval '15 minutes' as at_most_15m
         from logistics.delivery_confirmation_codes
        where delivery_id = $1`,
      [dlvDeliveryId],
    )
    dlvConfirmationLockProbe =
      dlvLockedConsume.rows[0]?.consumed === false &&
      dlvLockedFailureAgain.rows[0]?.failed_attempts === 5 &&
      dlvLockedBeforeRepeat.rows[0].locked_until_text ===
        dlvLockedAfterRepeat.rows[0].locked_until_text &&
      dlvLockedState.rows[0].failed_attempts === 5 &&
      dlvLockedState.rows[0].locked_until !== null &&
      dlvLockedState.rows[0].is_locked === true &&
      dlvLockedState.rows[0].at_least_14m === true &&
      dlvLockedState.rows[0].at_most_15m === true
  } finally {
    await testClient.query("rollback to savepoint delivery_confirmation_lock_guard")
  }
  assert(
    dlvConfirmationLockProbe,
    "five failed confirmation attempts lock verification for fifteen minutes on the database clock and a repeated failure while locked leaves attempts and lock unchanged",
  )

  // Trigger monotonic guard: even a privileged direct SQL reset is refused
  // once attempts have advanced, independently of the revoked API grant.
  let dlvConfirmationResetGuard = false
  await testClient.query("savepoint delivery_confirmation_reset_guard")
  try {
    await testClient.query(
      "select failed_attempts, locked_until from logistics.record_delivery_confirmation_failure($1)",
      [dlvDeliveryId],
    )
    await testClient.query(
      "select failed_attempts, locked_until from logistics.record_delivery_confirmation_failure($1)",
      [dlvDeliveryId],
    )
    await testClient.query("reset role")
    try {
      await testClient.query(
        `update logistics.delivery_confirmation_codes
            set failed_attempts = 0,
                locked_until = null
          where delivery_id = $1`,
        [dlvDeliveryId],
      )
    } catch (error) {
      dlvConfirmationResetGuard =
        error?.code === "23514" &&
        String(error?.message).includes("delivery_confirmation_attempt_transition_invalid")
    }
  } finally {
    await testClient.query("rollback to savepoint delivery_confirmation_reset_guard")
    await testClient.query("set local role hivorr_api")
    await testClient.query("select platform.set_identity_context($1, $2)", [
      dlvProviderId,
      dlvProviderUserId,
    ])
  }
  assert(
    dlvConfirmationResetGuard,
    "trigger refuses direct confirmation attempt reset (monotonic guard)",
  )

  // Privileged trigger probes: lock-window bounds, identity immutability, and
  // no consume while an active lock is held.
  let dlvConfirmationLockWindowGuard = false
  await testClient.query("savepoint delivery_confirmation_lock_window_guard")
  try {
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      await testClient.query(
        "select failed_attempts, locked_until from logistics.record_delivery_confirmation_failure($1)",
        [dlvDeliveryId],
      )
    }
    await testClient.query("reset role")
    try {
      await testClient.query(
        `update logistics.delivery_confirmation_codes
            set failed_attempts = 5,
                locked_until = now() + interval '16 minutes'
          where delivery_id = $1`,
        [dlvDeliveryId],
      )
    } catch (error) {
      dlvConfirmationLockWindowGuard =
        error?.code === "23514" &&
        String(error?.message).includes("delivery_confirmation_lock_window_invalid")
    }
  } finally {
    await testClient.query("rollback to savepoint delivery_confirmation_lock_window_guard")
    await testClient.query("set local role hivorr_api")
    await testClient.query("select platform.set_identity_context($1, $2)", [
      dlvProviderId,
      dlvProviderUserId,
    ])
  }
  assert(
    dlvConfirmationLockWindowGuard,
    "trigger refuses a lock window longer than fifteen minutes",
  )

  let dlvConfirmationEarlyLockGuard = false
  await testClient.query("savepoint delivery_confirmation_early_lock_guard")
  try {
    await testClient.query(
      "select failed_attempts, locked_until from logistics.record_delivery_confirmation_failure($1)",
      [dlvDeliveryId],
    )
    await testClient.query("reset role")
    try {
      await testClient.query(
        `update logistics.delivery_confirmation_codes
            set failed_attempts = 2,
                locked_until = now() + interval '5 minutes'
          where delivery_id = $1`,
        [dlvDeliveryId],
      )
    } catch (error) {
      dlvConfirmationEarlyLockGuard =
        error?.code === "23514" &&
        String(error?.message).includes("delivery_confirmation_lock_window_invalid")
    }
  } finally {
    await testClient.query("rollback to savepoint delivery_confirmation_early_lock_guard")
    await testClient.query("set local role hivorr_api")
    await testClient.query("select platform.set_identity_context($1, $2)", [
      dlvProviderId,
      dlvProviderUserId,
    ])
  }
  assert(
    dlvConfirmationEarlyLockGuard,
    "trigger refuses setting a lock before the fifth failed attempt",
  )

  let dlvConfirmationIdentityGuard = false
  await testClient.query("savepoint delivery_confirmation_identity_guard")
  try {
    await testClient.query("reset role")
    try {
      await testClient.query(
        "update logistics.delivery_confirmation_codes set code_hash = $2 where delivery_id = $1",
        [dlvDeliveryId, "b".repeat(64)],
      )
    } catch (error) {
      dlvConfirmationIdentityGuard =
        error?.code === "23514" &&
        String(error?.message).includes("delivery_confirmation_identity_immutable")
    }
  } finally {
    await testClient.query("rollback to savepoint delivery_confirmation_identity_guard")
    await testClient.query("set local role hivorr_api")
    await testClient.query("select platform.set_identity_context($1, $2)", [
      dlvProviderId,
      dlvProviderUserId,
    ])
  }
  assert(
    dlvConfirmationIdentityGuard,
    "trigger refuses direct change of confirmation identity columns",
  )

  let dlvConfirmationLockedConsumeGuard = false
  await testClient.query("savepoint delivery_confirmation_locked_consume_guard")
  try {
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      await testClient.query(
        "select failed_attempts, locked_until from logistics.record_delivery_confirmation_failure($1)",
        [dlvDeliveryId],
      )
    }
    await testClient.query("reset role")
    try {
      await testClient.query(
        `update logistics.delivery_confirmation_codes
            set used_at = now(),
                failed_attempts = 0,
                locked_until = null
          where delivery_id = $1`,
        [dlvDeliveryId],
      )
    } catch (error) {
      dlvConfirmationLockedConsumeGuard =
        error?.code === "23514" && String(error?.message).includes("delivery_confirmation_locked")
    }
  } finally {
    await testClient.query("rollback to savepoint delivery_confirmation_locked_consume_guard")
    await testClient.query("set local role hivorr_api")
    await testClient.query("select platform.set_identity_context($1, $2)", [
      dlvProviderId,
      dlvProviderUserId,
    ])
  }
  assert(
    dlvConfirmationLockedConsumeGuard,
    "trigger refuses consuming a locked confirmation code even via privileged direct SQL",
  )

  // Post-expiry failure restart: after the lock window elapses, the next
  // failed attempt restarts at one with no lock.
  let dlvConfirmationPostExpiryRestart = false
  await testClient.query("savepoint delivery_confirmation_post_expiry_restart_guard")
  try {
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      await testClient.query(
        "select failed_attempts, locked_until from logistics.record_delivery_confirmation_failure($1)",
        [dlvDeliveryId],
      )
    }
    await testClient.query("reset role")
    await testClient.query("set session_replication_role = replica")
    try {
      await testClient.query(
        "update logistics.delivery_confirmation_codes set locked_until = now() - interval '1 second' where delivery_id = $1",
        [dlvDeliveryId],
      )
    } finally {
      await testClient.query("set session_replication_role = origin")
      await testClient.query("set local role hivorr_api")
      await testClient.query("select platform.set_identity_context($1, $2)", [
        dlvProviderId,
        dlvProviderUserId,
      ])
    }
    const restart = await testClient.query(
      `select failed_attempts, locked_until
         from logistics.record_delivery_confirmation_failure($1)`,
      [dlvDeliveryId],
    )
    dlvConfirmationPostExpiryRestart =
      restart.rows[0]?.failed_attempts === 1 && restart.rows[0]?.locked_until === null
  } finally {
    await testClient.query("rollback to savepoint delivery_confirmation_post_expiry_restart_guard")
    await testClient.query("set local role hivorr_api")
    await testClient.query("select platform.set_identity_context($1, $2)", [
      dlvProviderId,
      dlvProviderUserId,
    ])
  }
  assert(
    dlvConfirmationPostExpiryRestart,
    "post-expiry failed confirmation attempt restarts at one with no lock",
  )

  // ARRIVED delivery with an invalidated code cannot be consumed (isolated
  // from the delivery-status guard by using a privileged invalidation update
  // while the delivery stays ARRIVED).
  let dlvArrivedInvalidatedConsume = false
  await testClient.query("savepoint delivery_confirmation_arrived_invalidated_guard")
  try {
    await testClient.query("reset role")
    await testClient.query(
      "update logistics.delivery_confirmation_codes set invalidated_at = now() where delivery_id = $1",
      [dlvDeliveryId],
    )
    await testClient.query("set local role hivorr_api")
    await testClient.query("select platform.set_identity_context($1, $2)", [
      dlvProviderId,
      dlvProviderUserId,
    ])
    const blocked = await testClient.query(
      "select logistics.consume_delivery_confirmation($1) as consumed",
      [dlvDeliveryId],
    )
    const state = await testClient.query(
      `select used_at, failed_attempts, locked_until, invalidated_at
         from logistics.delivery_confirmation_codes
        where delivery_id = $1`,
      [dlvDeliveryId],
    )
    dlvArrivedInvalidatedConsume =
      blocked.rows[0]?.consumed === false &&
      state.rows[0].used_at === null &&
      state.rows[0].failed_attempts === 0 &&
      state.rows[0].locked_until === null &&
      state.rows[0].invalidated_at !== null
  } finally {
    await testClient.query("rollback to savepoint delivery_confirmation_arrived_invalidated_guard")
    await testClient.query("set local role hivorr_api")
    await testClient.query("select platform.set_identity_context($1, $2)", [
      dlvProviderId,
      dlvProviderUserId,
    ])
  }
  assert(
    dlvArrivedInvalidatedConsume,
    "consume refuses an invalidated confirmation code on an ARRIVED delivery",
  )

  // Lock to five attempts, simulate time passing beyond the lock window, then
  // consume once through the caller-bound function.
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    await testClient.query(
      "select failed_attempts, locked_until from logistics.record_delivery_confirmation_failure($1)",
      [dlvDeliveryId],
    )
  }
  await testClient.query("reset role")
  await testClient.query("set session_replication_role = replica")
  try {
    await testClient.query(
      "update logistics.delivery_confirmation_codes set locked_until = now() - interval '1 second' where delivery_id = $1",
      [dlvDeliveryId],
    )
  } finally {
    await testClient.query("set session_replication_role = origin")
    await testClient.query("set local role hivorr_api")
    await testClient.query("select platform.set_identity_context($1, $2)", [
      dlvProviderId,
      dlvProviderUserId,
    ])
  }
  const dlvConsumed = await testClient.query(
    "select logistics.consume_delivery_confirmation($1) as consumed",
    [dlvDeliveryId],
  )
  assert(
    dlvConsumed.rows[0]?.consumed === true,
    "confirmation code is consumed once after lock expiry",
  )
  const dlvConsumedAgain = await testClient.query(
    "select logistics.consume_delivery_confirmation($1) as consumed",
    [dlvDeliveryId],
  )
  assert(
    dlvConsumedAgain.rows[0]?.consumed === false,
    "consumed confirmation code cannot be reused",
  )
  const dlvConsumedState = await testClient.query(
    "select failed_attempts, locked_until, used_at from logistics.delivery_confirmation_codes where delivery_id = $1",
    [dlvDeliveryId],
  )
  assert(
    dlvConsumedState.rows[0].failed_attempts === 0 &&
      dlvConsumedState.rows[0].locked_until === null &&
      dlvConsumedState.rows[0].used_at !== null,
    "consume clears attempts and lock and stamps used_at server-side",
  )
  const dlvUsedBeforeFailure = await testClient.query(
    `select failed_attempts, locked_until, used_at::text as used_at_text
       from logistics.delivery_confirmation_codes
      where delivery_id = $1`,
    [dlvDeliveryId],
  )
  const dlvTerminalFailure = await testClient.query(
    "select failed_attempts, locked_until from logistics.record_delivery_confirmation_failure($1)",
    [dlvDeliveryId],
  )
  const dlvUsedAfterFailure = await testClient.query(
    `select failed_attempts, locked_until, used_at::text as used_at_text
       from logistics.delivery_confirmation_codes
      where delivery_id = $1`,
    [dlvDeliveryId],
  )
  assert(
    dlvTerminalFailure.rows[0]?.failed_attempts === 0 &&
      dlvTerminalFailure.rows[0]?.locked_until === null &&
      dlvUsedAfterFailure.rows[0].failed_attempts ===
        dlvUsedBeforeFailure.rows[0].failed_attempts &&
      dlvUsedAfterFailure.rows[0].locked_until === null &&
      dlvUsedAfterFailure.rows[0].used_at_text === dlvUsedBeforeFailure.rows[0].used_at_text,
    "record_delivery_confirmation_failure returns unchanged state for a terminal used row without raising",
  )
  let dlvTerminalMutationRejected = false
  await testClient.query("savepoint delivery_confirmation_terminal_guard")
  try {
    await testClient.query("reset role")
    try {
      await testClient.query(
        "update logistics.delivery_confirmation_codes set failed_attempts = 1 where delivery_id = $1",
        [dlvDeliveryId],
      )
    } catch (error) {
      dlvTerminalMutationRejected =
        error?.code === "23514" &&
        String(error?.message).includes("delivery_confirmation_terminal_state_immutable")
    }
  } finally {
    await testClient.query("rollback to savepoint delivery_confirmation_terminal_guard")
    await testClient.query("set local role hivorr_api")
    await testClient.query("select platform.set_identity_context($1, $2)", [
      dlvProviderId,
      dlvProviderUserId,
    ])
  }
  assert(dlvTerminalMutationRejected, "trigger refuses terminal confirmation-state mutation")
  await testClient.query(
    `update logistics.deliveries
        set status = 'DELIVERED', proof_note = '  Probe completed  '
      where id = $1`,
    [dlvDeliveryId],
  )
  const dlvCompleted = await testClient.query(
    `select status, proof_note, completed_at, proof_recorded_at,
            proof_recorded_by_account_id
       from logistics.deliveries where id = $1`,
    [dlvDeliveryId],
  )
  assert(
    dlvCompleted.rows[0].status === "DELIVERED" &&
      dlvCompleted.rows[0].proof_note === "Probe completed" &&
      dlvCompleted.rows[0].completed_at !== null &&
      dlvCompleted.rows[0].proof_recorded_at !== null &&
      dlvCompleted.rows[0].proof_recorded_by_account_id === dlvProviderId,
    "completion with clean evidence stamps proof timestamps and recorder",
  )
  let dlvEventUpdateRejected = false
  await testClient.query("savepoint delivery_event_append_only_guard")
  try {
    await testClient.query(
      "update logistics.delivery_events set event_type = 'DELIVERY_FAILED' where id = $1",
      [dlvEventOne.rows[0].id],
    )
  } catch (error) {
    dlvEventUpdateRejected = error?.code === "42501"
    await testClient.query("rollback to savepoint delivery_event_append_only_guard")
  }
  assert(dlvEventUpdateRejected, "delivery tracking events are append-only")
  let dlvEvidenceDeleteRejected = false
  await testClient.query("savepoint delivery_evidence_delete_guard")
  try {
    await testClient.query("delete from logistics.delivery_evidence where id = $1", [
      dlvCleanEvidence.rows[0].id,
    ])
  } catch (error) {
    dlvEvidenceDeleteRejected =
      error?.code === "42501" &&
      (String(error?.message).includes("permission denied") ||
        String(error?.message).includes("logistics_record_retained"))
    await testClient.query("rollback to savepoint delivery_evidence_delete_guard")
  }
  assert(dlvEvidenceDeleteRejected, "delivery evidence is retained; no delete path")
  let dlvDeliveryDeleteRejected = false
  await testClient.query("savepoint delivery_delete_guard")
  try {
    await testClient.query("delete from logistics.deliveries where id = $1", [dlvDeliveryId])
  } catch (error) {
    dlvDeliveryDeleteRejected =
      error?.code === "42501" &&
      (String(error?.message).includes("permission denied") ||
        String(error?.message).includes("logistics_record_retained"))
    await testClient.query("rollback to savepoint delivery_delete_guard")
  }
  assert(dlvDeliveryDeleteRejected, "deliveries are retained; no delete path")

  // Terminal invalidation: an unused confirmation code is invalidated when the
  // delivery becomes FAILED/CANCELLED, clearing attempts/lock and refusing use.
  await testClient.query("reset role")
  const dlvCancelContextId = "01900000-0000-7000-8000-00000000d502"
  const dlvCancelAssignment = await testClient.query(
    `insert into logistics.assignments
       (context_type, context_id, provider_account_id, requester_account_id,
        seller_account_id, status, offered_at, expires_at)
     values ('order', $1, $2, $3, $4, 'OFFERED', now(), now() + interval '10 minutes')
     returning id`,
    [dlvCancelContextId, dlvOutsiderId, dlvRequesterId, dlvSellerId],
  )
  await testClient.query("select platform.set_identity_context($1, $2)", [
    dlvOutsiderId,
    dlvOutsiderUserId,
  ])
  await testClient.query("update logistics.assignments set status = 'ACCEPTED' where id = $1", [
    dlvCancelAssignment.rows[0].id,
  ])
  const dlvCancelDelivery = await testClient.query(
    `insert into logistics.deliveries
       (assignment_id, context_type, context_id, requester_account_id, provider_account_id)
     values ($1, 'order', $2, $3, $4)
     returning id`,
    [dlvCancelAssignment.rows[0].id, dlvCancelContextId, dlvRequesterId, dlvOutsiderId],
  )
  const dlvCancelDeliveryId = dlvCancelDelivery.rows[0].id
  await testClient.query("set local role hivorr_api")
  await testClient.query(
    `insert into logistics.delivery_confirmation_codes (delivery_id, code_hash, key_id)
     values ($1, $2, $3)`,
    [dlvCancelDeliveryId, "c".repeat(64), "v1"],
  )
  const dlvNonArrivedConsume = await testClient.query(
    "select logistics.consume_delivery_confirmation($1) as consumed",
    [dlvCancelDeliveryId],
  )
  const dlvNonArrivedState = await testClient.query(
    `select used_at, failed_attempts, locked_until, invalidated_at
       from logistics.delivery_confirmation_codes
      where delivery_id = $1`,
    [dlvCancelDeliveryId],
  )
  assert(
    dlvNonArrivedConsume.rows[0]?.consumed === false &&
      dlvNonArrivedState.rows[0].used_at === null &&
      dlvNonArrivedState.rows[0].failed_attempts === 0 &&
      dlvNonArrivedState.rows[0].locked_until === null &&
      dlvNonArrivedState.rows[0].invalidated_at === null,
    "consume refuses an active code when the delivery is not ARRIVED (ASSIGNED) and mutates no state",
  )
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    await testClient.query(
      "select failed_attempts, locked_until from logistics.record_delivery_confirmation_failure($1)",
      [dlvCancelDeliveryId],
    )
  }
  await testClient.query("update logistics.deliveries set status = 'CANCELLED' where id = $1", [
    dlvCancelDeliveryId,
  ])
  const dlvInvalidated = await testClient.query(
    `select failed_attempts, locked_until, used_at, invalidated_at
       from logistics.delivery_confirmation_codes
      where delivery_id = $1`,
    [dlvCancelDeliveryId],
  )
  assert(
    dlvInvalidated.rows[0].invalidated_at !== null &&
      dlvInvalidated.rows[0].used_at === null &&
      dlvInvalidated.rows[0].failed_attempts === 0 &&
      dlvInvalidated.rows[0].locked_until === null,
    "terminal FAILED/CANCELLED transition invalidates an unused confirmation code and clears attempts/lock",
  )
  const dlvInvalidatedConsume = await testClient.query(
    "select logistics.consume_delivery_confirmation($1) as consumed",
    [dlvCancelDeliveryId],
  )
  assert(
    dlvInvalidatedConsume.rows[0]?.consumed === false,
    "invalidated confirmation code cannot be consumed",
  )
  const dlvInvalidatedFailure = await testClient.query(
    "select failed_attempts, locked_until from logistics.record_delivery_confirmation_failure($1)",
    [dlvCancelDeliveryId],
  )
  const dlvInvalidatedAfterFailure = await testClient.query(
    `select failed_attempts, locked_until, used_at, invalidated_at
       from logistics.delivery_confirmation_codes
      where delivery_id = $1`,
    [dlvCancelDeliveryId],
  )
  assert(
    dlvInvalidatedFailure.rows[0]?.failed_attempts === 0 &&
      dlvInvalidatedFailure.rows[0]?.locked_until === null &&
      dlvInvalidatedAfterFailure.rows[0].failed_attempts === 0 &&
      dlvInvalidatedAfterFailure.rows[0].locked_until === null &&
      dlvInvalidatedAfterFailure.rows[0].used_at === null &&
      dlvInvalidatedAfterFailure.rows[0].invalidated_at !== null,
    "record_delivery_confirmation_failure returns unchanged state for an invalidated row without raising",
  )
  let dlvInvalidatedReuseRejected = false
  await testClient.query("savepoint delivery_confirmation_invalidated_guard")
  try {
    await testClient.query(
      "update logistics.delivery_confirmation_codes set used_at = now() where delivery_id = $1",
      [dlvCancelDeliveryId],
    )
  } catch (error) {
    dlvInvalidatedReuseRejected = error?.code === "42501"
    await testClient.query("rollback to savepoint delivery_confirmation_invalidated_guard")
  }
  assert(
    dlvInvalidatedReuseRejected,
    "api cannot mark an invalidated confirmation code used (direct update denied)",
  )
  let dlvInvalidatedTerminalConflictRejected = false
  await testClient.query("savepoint delivery_confirmation_invalidated_terminal_guard")
  try {
    await testClient.query("reset role")
    try {
      await testClient.query(
        "update logistics.delivery_confirmation_codes set used_at = now() where delivery_id = $1",
        [dlvCancelDeliveryId],
      )
    } catch (error) {
      dlvInvalidatedTerminalConflictRejected =
        error?.code === "23514" &&
        String(error?.message).includes("delivery_confirmation_terminal_conflict")
    }
  } finally {
    await testClient.query("rollback to savepoint delivery_confirmation_invalidated_terminal_guard")
    await testClient.query("set local role hivorr_api")
    await testClient.query("select platform.set_identity_context($1, $2)", [
      dlvOutsiderId,
      dlvOutsiderUserId,
    ])
  }
  assert(
    dlvInvalidatedTerminalConflictRejected,
    "trigger refuses marking an invalidated confirmation code used (single terminal outcome)",
  )
  await testClient.query("rollback")

  // ---- Multi-party escrow funding and split settlement (EP-04-030) ----
  await testClient.query("begin")
  try {
    const splAccount = async (label) => {
      const row = await testClient.query(
        "insert into identity.accounts (legal_name, kyc_tier) values ($1, 'tier_1') returning id",
        [`Split probe ${label}`],
      )
      return row.rows[0].id
    }
    const splBuyerId = await splAccount("buyer")
    const splSellerId = await splAccount("seller")
    const splRiderId = await splAccount("rider")
    const splOutsiderId = await splAccount("outsider")
    const splAdminUser = await testClient.query(
      `insert into identity.users (account_id, email)
       values ($1, $2) returning id`,
      [splOutsiderId, `split-probe-admin-${Date.now()}@example.test`],
    )
    const splAdminUserId = splAdminUser.rows[0].id
    const splNoPermUser = await testClient.query(
      `insert into identity.users (account_id, email)
       values ($1, $2) returning id`,
      [splOutsiderId, `split-probe-noperm-${Date.now()}@example.test`],
    )
    const splNoPermUserId = splNoPermUser.rows[0].id
    await testClient.query(
      `insert into admin.permission_grants (user_id, permission_key, scope_type, reason)
       values ($1, 'admin.report.read', 'platform', 'split probe')`,
      [splAdminUserId],
    )
    await testClient.query(
      `insert into profile.activity_activations (account_id, activity_id, state)
       values ($1, 'market.sell', 'ACTIVE')`,
      [splSellerId],
    )
    await testClient.query(
      `insert into profile.verification_cases (account_id, lane, state)
       values ($1, 'identity', 'APPROVED'), ($1, 'seller', 'APPROVED')`,
      [splSellerId],
    )

    const splMetadata = await testClient.query(
      `select c.relrowsecurity as enabled, c.relforcerowsecurity as forced
         from pg_class c where c.oid = 'finance.split_settlements'::regclass`,
    )
    assert(
      splMetadata.rows[0]?.enabled === true && splMetadata.rows[0]?.forced === true,
      "finance.split_settlements enables and forces row level security",
    )
    const splComment = await testClient.query(
      "select obj_description('finance.split_settlements'::regclass, 'pg_class') as comment",
    )
    assert(
      typeof splComment.rows[0]?.comment === "string" &&
        splComment.rows[0].comment.trim().length > 0,
      "finance.split_settlements has a table comment",
    )
    const splPolicies = await testClient.query(
      `select policyname, cmd from pg_policies
        where schemaname = 'finance' and tablename = 'split_settlements'
        order by policyname`,
    )
    const splApiPolicies = splPolicies.rows
      .filter(
        (row) => !row.policyname.includes("_definer_") && !row.policyname.includes("_worker_"),
      )
      .map((row) => row.cmd)
      .sort()
    assert(
      JSON.stringify(splApiPolicies) === JSON.stringify(["INSERT", "SELECT", "UPDATE"]),
      "split settlements expose one policy per permitted API operation",
    )
    const splDefinerPolicies = splPolicies.rows.filter((row) =>
      row.policyname.includes("_definer_"),
    )
    assert(
      splDefinerPolicies.length === 3,
      "split settlements have narrow definer select/insert/update policies",
    )
    for (const [column, privilege, expected] of [
      ["activity_id", "insert", true],
      ["funding_entry_id", "insert", true],
      ["buyer_payment", "insert", true],
      ["status", "insert", false],
      ["status", "update", true],
      ["release_entry_id", "update", true],
      ["buyer_payment", "update", false],
      ["funding_entry_id", "update", false],
      ["activity_id", "update", false],
    ]) {
      const check = await testClient.query(
        `select has_column_privilege('hivorr_api', 'finance.split_settlements', '${column}', '${privilege}') as allowed`,
      )
      assert(
        check.rows[0]?.allowed === expected,
        `split settlements ${privilege} on ${column} matches the least-privilege grant`,
      )
    }
    for (const privilege of ["delete", "truncate"]) {
      const denied = await testClient.query(
        `select has_table_privilege('hivorr_api', 'finance.split_settlements', '${privilege}') as allowed`,
      )
      assert(denied.rows[0]?.allowed === false, `api cannot ${privilege} split settlements`)
    }
    const splTriggers = await testClient.query(
      `select tgname from pg_trigger
        where tgrelid = 'finance.split_settlements'::regclass and not tgisinternal`,
    )
    const splTriggerNames = new Set(splTriggers.rows.map((row) => row.tgname))
    for (const trigger of [
      "split_settlements_validate",
      "split_settlements_no_delete",
      "split_settlements_no_truncate",
    ]) {
      assert(splTriggerNames.has(trigger), `split settlement trigger ${trigger} exists`)
    }
    const splIndexes = await testClient.query(
      "select indexname from pg_indexes where schemaname = 'finance' and tablename = 'split_settlements'",
    )
    const splIndexNames = new Set(splIndexes.rows.map((row) => row.indexname))
    for (const index of [
      "split_settlements_buyer_idx",
      "split_settlements_seller_idx",
      "split_settlements_rider_idx",
    ]) {
      assert(splIndexNames.has(index), `split settlement index ${index} exists`)
    }
    const splConstraints = await testClient.query(
      "select count(*)::int as count from pg_constraint where conrelid = 'finance.split_settlements'::regclass",
    )
    assert(splConstraints.rows[0].count >= 12, "split settlements declare shape/sum/linkage checks")

    const splLedger = async (kind, ownerType, ownerId) =>
      (
        await testClient.query(
          `insert into finance.ledger_accounts (kind, owner_type, owner_id, currency)
           values ($1, $2, $3, 'NGN') returning id`,
          [kind, ownerType, ownerId],
        )
      ).rows[0].id
    const splBuyerWallet = await splLedger("user_wallet", "account", splBuyerId)
    const splSellerWallet = await splLedger("user_wallet", "account", splSellerId)
    const splRef = "00000000-0000-7000-8000-00000000f501"
    const splRef2 = "00000000-0000-7000-8000-00000000f502"
    const splEscrowLedger = await splLedger("escrow", "activity", splRef)
    await testClient.query(
      `insert into finance.escrow_accounts
         (ledger_account_id, payer_account_id, activity_id, activity_ref, currency)
       values ($1, $2, 'market.buy', $3, 'NGN') returning id`,
      [splEscrowLedger, splBuyerId, splRef],
    )
    const splFundEntry = await testClient.query(
      `insert into finance.journal_entries
         (kind, reference, currency, activity_id, idempotency_key)
       values ('escrow_hold', $1, 'NGN', 'market.buy', $2)
       returning id`,
      [`SPL-FUND-${Date.now()}`, `spl-fund-${Date.now()}`],
    )
    await testClient.query(
      `insert into finance.postings
         (entry_id, ledger_account_id, direction, amount, currency, activity_id)
       values ($1, $2, 'debit', 100.0000, 'NGN', 'market.buy'),
              ($1, $3, 'credit', 100.0000, 'NGN', 'market.buy')`,
      [splFundEntry.rows[0].id, splEscrowLedger, splBuyerWallet],
    )
    const splRelEntry = await testClient.query(
      `insert into finance.journal_entries
         (kind, reference, currency, activity_id, idempotency_key)
       values ('escrow_release', $1, 'NGN', 'market.buy', $2)
       returning id`,
      [`SPL-REL-${Date.now()}`, `spl-rel-${Date.now()}`],
    )
    await testClient.query(
      `insert into finance.postings
         (entry_id, ledger_account_id, direction, amount, currency, activity_id)
       values ($1, $2, 'debit', 100.0000, 'NGN', 'market.buy'),
              ($1, $3, 'credit', 100.0000, 'NGN', 'market.buy')`,
      [splRelEntry.rows[0].id, splSellerWallet, splEscrowLedger],
    )
    const splSecondFund = await testClient.query(
      `insert into finance.journal_entries
         (kind, reference, currency, activity_id, idempotency_key)
       values ('escrow_hold', $1, 'NGN', 'market.buy', $2)
       returning id`,
      [`SPL-FUND2-${Date.now()}`, `spl-fund2-${Date.now()}`],
    )
    await testClient.query(
      `insert into finance.postings
         (entry_id, ledger_account_id, direction, amount, currency, activity_id)
       values ($1, $2, 'debit', 50.0000, 'NGN', 'market.buy'),
              ($1, $3, 'credit', 50.0000, 'NGN', 'market.buy')`,
      [splSecondFund.rows[0].id, splBuyerWallet, clearingLedgerId],
    )
    await testClient.query("set constraints all immediate")

    // Admin dispute helper on a probe dispute row.
    const splCase = await testClient.query(
      `insert into admin.cases (reference, case_type, title)
       values ($1, 'dispute', 'Split probe dispute') returning id`,
      [`SPL-CASE-${Date.now()}`],
    )
    await testClient.query(
      `insert into admin.disputes
         (reference, case_id, activity_id, activity_ref, opened_by_account_id,
          currency, claimed_amount, opened_by_user_id)
       values ($1, $2, 'market.buy', $3, $4, 'NGN', 100.0000, $5)`,
      [`SPL-DISPUTE-${Date.now()}`, splCase.rows[0].id, splRef, splBuyerId, splAdminUserId],
    )
    const splDispute = await testClient.query(
      `select admin.activity_has_open_dispute('market.buy', $1) as open,
              admin.activity_has_open_dispute('market.buy', $2) as other`,
      [splRef, splRef2],
    )
    assert(
      splDispute.rows[0]?.open === true && splDispute.rows[0]?.other === false,
      "open dispute helper returns boolean existence without exposing dispute rows",
    )
    const splSellerEligibility = await testClient.query(
      `select account_id, seller_active, identity_approved, seller_approved
         from profile.public_seller_eligibility($1::uuid[]) order by account_id`,
      [[splSellerId, splRiderId]],
    )
    const splSellerFlags = splSellerEligibility.rows.find((row) => row.account_id === splSellerId)
    const splRiderFlags = splSellerEligibility.rows.find((row) => row.account_id === splRiderId)
    assert(
      splSellerFlags?.seller_active === true &&
        splSellerFlags?.identity_approved === true &&
        splSellerFlags?.seller_approved === true &&
        splRiderFlags?.seller_active === false &&
        splRiderFlags?.seller_approved === false,
      "seller eligibility lookup returns boolean flags only",
    )

    await testClient.query("set local role hivorr_api")
    await testClient.query("select platform.set_identity_context($1, $2)", [
      splBuyerId,
      splAdminUserId,
    ])
    const splInserted = await testClient.query(
      `insert into finance.split_settlements
         (activity_id, activity_ref, currency, buyer_account_id, seller_account_id,
          item_subtotal, delivery_fee, buyer_payment, funding_entry_id)
       values ('market.buy', $1, 'NGN', $2, $3, 100.0000, 0.0000, 100.0000, $4)
       returning id`,
      [splRef, splBuyerId, splSellerId, splFundEntry.rows[0].id],
    )
    const splId = splInserted.rows[0].id
    assert(splInserted.rowCount === 1, "buyer may insert its funded split settlement")
    const splBuyerVisible = await testClient.query(
      "select count(*)::int as count from finance.split_settlements where id = $1",
      [splId],
    )
    assert(splBuyerVisible.rows[0].count === 1, "buyer participant can read split settlement")

    await testClient.query("savepoint spl_invalid_insert")
    let splInvalidPaymentRejected = false
    try {
      await testClient.query(
        `insert into finance.split_settlements
           (activity_id, activity_ref, currency, buyer_account_id, seller_account_id,
            item_subtotal, delivery_fee, buyer_payment, funding_entry_id)
         values ('market.buy', $1, 'NGN', $2, $3, 100.0000, 0.0000, 120.0000, $4)`,
        [splRef2, splBuyerId, splSellerId, splSecondFund.rows[0].id],
      )
    } catch (error) {
      splInvalidPaymentRejected = error?.code === "23514"
      await testClient.query("rollback to savepoint spl_invalid_insert")
    }
    assert(
      splInvalidPaymentRejected,
      "split settlement rejects buyer_payment != item_subtotal + delivery_fee",
    )

    await testClient.query("savepoint spl_funding_update")
    let splFundingImmutableRejected = false
    try {
      await testClient.query(
        "update finance.split_settlements set buyer_payment = 90.0000 where id = $1",
        [splId],
      )
    } catch (error) {
      splFundingImmutableRejected = error?.code === "42501"
      await testClient.query("rollback to savepoint spl_funding_update")
    }
    assert(splFundingImmutableRejected, "api cannot rewrite funding terms on split settlement")

    await testClient.query("savepoint spl_release_transition")
    const splReleased = await testClient.query(
      `update finance.split_settlements
          set status = 'released', rider_account_id = $2, release_entry_id = $3,
              release_trigger = 'CONFIRMED', seller_commission_bps = 0, rider_share_bps = 8000,
              seller_commission = 0.0000, seller_payout = 100.0000, rider_payout = 0.0000,
              platform_delivery_margin = 0.0000, platform_fee = 0.0000
        where id = $1
        returning status, released_at`,
      [splId, splRiderId, splRelEntry.rows[0].id],
    )
    assert(
      splReleased.rowCount === 1 &&
        splReleased.rows[0].status === "released" &&
        splReleased.rows[0].released_at !== null,
      "buyer may apply the single funded -> released transition",
    )
    const splSummary = await testClient.query(
      `select status, escrow_in::text as escrow_in, held::text as held,
              released::text as released, seller_payout::text as seller_payout,
              rider_payout::text as rider_payout, platform_fee::text as platform_fee
         from finance.split_settlement_summary('market.buy', $1::uuid[])`,
      [[splRef]],
    )
    assert(
      splSummary.rows[0]?.status === "released" &&
        splSummary.rows[0]?.escrow_in === "100.0000" &&
        splSummary.rows[0]?.held === "0.0000" &&
        splSummary.rows[0]?.released === "100.0000" &&
        splSummary.rows[0]?.seller_payout === "100.0000" &&
        splSummary.rows[0]?.rider_payout === "0.0000" &&
        splSummary.rows[0]?.platform_fee === "0.0000",
      "split settlement summary derives escrow/payee amounts from linked postings",
    )
    const splReconciliation = await testClient.query(
      `select status, seller_payout::text as seller_payout, platform_fee::text as platform_fee
         from finance.list_split_settlement_reconciliation($1, 'market.buy', $2, 10)`,
      [splAdminUserId, splRef],
    )
    assert(
      splReconciliation.rows[0]?.status === "released" &&
        splReconciliation.rows[0]?.seller_payout === "100.0000",
      "control split reconciliation returns ledger-derived allocation",
    )

    for (const [label, accountId] of [
      ["seller", splSellerId],
      ["rider", splRiderId],
    ]) {
      await testClient.query("select platform.set_identity_context($1, $2)", [
        accountId,
        splAdminUserId,
      ])
      const visible = await testClient.query(
        "select count(*)::int as count from finance.split_settlements where id = $1",
        [splId],
      )
      assert(visible.rows[0].count === 1, `${label} participant can read split settlement`)
      const outsiderUpdate = await testClient.query(
        "update finance.split_settlements set status = 'funded' where id = $1",
        [splId],
      )
      assert(outsiderUpdate.rowCount === 0, `${label} cannot rewrite released split settlement`)
    }

    // Earnings read-model ledger probe (EP-04-032): a payee can sum only its
    // own wallet debit on the release entry through RLS; a non-owner cannot.
    await testClient.query("select platform.set_identity_context($1, $2)", [
      splSellerId,
      splAdminUserId,
    ])
    const splSellerEarningsLedger = await testClient.query(
      `select coalesce((
         select sum(p.amount)
           from finance.postings p
           join finance.ledger_accounts la on la.id = p.ledger_account_id
          where p.entry_id = $1
            and p.direction = 'debit'
            and la.kind = 'user_wallet'
            and la.owner_type = 'account'
            and la.owner_id = $2
       ), 0)::numeric(20,4)::text as payout`,
      [splRelEntry.rows[0].id, splSellerId],
    )
    assert(
      splSellerEarningsLedger.rows[0]?.payout === "100.0000",
      "seller can read its own release payout posting for the earnings read model",
    )
    await testClient.query("select platform.set_identity_context($1, $2)", [
      splBuyerId,
      splAdminUserId,
    ])
    const splBuyerSellerLedger = await testClient.query(
      `select coalesce((
         select sum(p.amount)
           from finance.postings p
           join finance.ledger_accounts la on la.id = p.ledger_account_id
          where p.entry_id = $1
            and p.direction = 'debit'
            and la.kind = 'user_wallet'
            and la.owner_type = 'account'
            and la.owner_id = $2
       ), 0)::numeric(20,4)::text as payout`,
      [splRelEntry.rows[0].id, splSellerId],
    )
    assert(
      splBuyerSellerLedger.rows[0]?.payout === "0.0000",
      "a non-owner cannot read another payee's release payout posting under RLS",
    )

    await testClient.query("select platform.set_identity_context($1, $2)", [
      splOutsiderId,
      splAdminUserId,
    ])
    const splOutsiderVisible = await testClient.query(
      "select count(*)::int as count from finance.split_settlements where id = $1",
      [splId],
    )
    assert(
      splOutsiderVisible.rows[0].count === 0,
      "rls hides split settlements from a non-participant",
    )
    const splOutsiderSummary = await testClient.query(
      `select * from finance.split_settlement_summary('market.buy', $1::uuid[])`,
      [[splRef]],
    )
    assert(
      splOutsiderSummary.rowCount === 0,
      "split settlement summary returns no rows for a non-participant",
    )
    await testClient.query("savepoint spl_recon_actor_mismatch")
    let splReconMismatchRejected = false
    try {
      await testClient.query("select platform.set_identity_context($1, $2)", [
        splOutsiderId,
        splNoPermUserId,
      ])
      await testClient.query(
        `select * from finance.list_split_settlement_reconciliation($1, 'market.buy', $2, 10)`,
        [splAdminUserId, splRef],
      )
    } catch (error) {
      splReconMismatchRejected =
        error?.code === "42501" &&
        String(error?.message).includes("split_reconciliation_context_forbidden")
      await testClient.query("rollback to savepoint spl_recon_actor_mismatch")
    }
    await testClient.query("select platform.set_identity_context($1, $2)", [
      splOutsiderId,
      splAdminUserId,
    ])
    assert(
      splReconMismatchRejected,
      "split settlement reconciliation rejects an actor that does not match the session user",
    )
    await testClient.query("savepoint spl_outsider_insert")
    let splOutsiderInsertRejected = false
    try {
      await testClient.query(
        `insert into finance.split_settlements
           (activity_id, activity_ref, currency, buyer_account_id, seller_account_id,
            item_subtotal, delivery_fee, buyer_payment, funding_entry_id)
         values ('market.buy', $1, 'NGN', $2, $3, 50.0000, 0.0000, 50.0000, $4)`,
        [splRef2, splBuyerId, splSellerId, splSecondFund.rows[0].id],
      )
    } catch (error) {
      splOutsiderInsertRejected = error?.code === "42501"
      await testClient.query("rollback to savepoint spl_outsider_insert")
    }
    assert(splOutsiderInsertRejected, "rls refuses a split settlement written for another buyer")
    await testClient.query("select platform.set_identity_context($1, $2)", [
      splBuyerId,
      splAdminUserId,
    ])
    await testClient.query("savepoint spl_immutable_after_release")
    let splReleasedImmutable = false
    try {
      await testClient.query(
        `update finance.split_settlements
            set status = 'funded', release_entry_id = null, released_at = null,
                release_trigger = null
          where id = $1`,
        [splId],
      )
    } catch (error) {
      splReleasedImmutable = error?.code === "42501" || error?.code === "23514"
      await testClient.query("rollback to savepoint spl_immutable_after_release")
    }
    assert(splReleasedImmutable, "released split settlement is immutable")
    await testClient.query("savepoint spl_delete_guard")
    let splDeleteRejected = false
    try {
      await testClient.query("delete from finance.split_settlements where id = $1", [splId])
    } catch (error) {
      splDeleteRejected = error?.code === "42501"
      await testClient.query("rollback to savepoint spl_delete_guard")
    }
    assert(splDeleteRejected, "split settlements have no delete path")

    await testClient.query("select platform.set_identity_context($1, $2)", [
      splOutsiderId,
      splNoPermUserId,
    ])
    await testClient.query("savepoint spl_report_denied")
    let splDeniedReport = false
    try {
      await testClient.query(
        `select * from finance.list_split_settlement_reconciliation($1, null, null, 10)`,
        [splNoPermUserId],
      )
    } catch (error) {
      splDeniedReport =
        error?.code === "42501" &&
        String(error?.message).includes("split_reconciliation_read_forbidden")
    }
    assert(splDeniedReport === true, "control split reconciliation permission is enforced")
    await testClient.query("rollback to savepoint spl_report_denied")

    await testClient.query("reset role")
    await testClient.query("rollback")
  } catch (error) {
    await testClient.query("rollback").catch(() => undefined)
    throw error
  }

  // ---- Refund/reversal and auto-release schema probes (EP-04-033) ----
  const refundTable = await testClient.query(
    `select c.relrowsecurity as enabled, c.relforcerowsecurity as forced,
            obj_description(c.oid, 'pg_class') as comment
       from pg_class c
      where c.oid = 'finance.split_refunds'::regclass`,
  )
  assert(
    refundTable.rows[0]?.enabled === true && refundTable.rows[0]?.forced === true,
    "finance.split_refunds enables and forces row level security",
  )
  assert(
    typeof refundTable.rows[0]?.comment === "string" &&
      refundTable.rows[0].comment.trim().length > 0,
    "finance.split_refunds has a table comment",
  )
  const refundPolicies = await testClient.query(
    `select policyname, roles::text as roles, cmd
       from pg_policies
      where schemaname = 'finance' and tablename = 'split_refunds'
      order by policyname`,
  )
  const refundApiPolicies = refundPolicies.rows
    .filter((row) => !row.policyname.includes("_definer_") && row.roles.includes("hivorr_api"))
    .map((row) => row.cmd)
    .sort()
  assert(
    JSON.stringify(refundApiPolicies) === JSON.stringify(["INSERT", "SELECT"]),
    "split_refunds exposes only participant select/insert to the API role",
  )
  assert(
    refundPolicies.rows.filter((row) => row.policyname.includes("_definer_")).length === 3,
    "split_refunds has narrow definer select/insert/update policies",
  )
  for (const [privilege, expected] of [
    ["select", true],
    ["insert", false],
    ["update", false],
    ["delete", false],
    ["truncate", false],
  ]) {
    const check = await testClient.query(
      `select has_table_privilege('hivorr_api', 'finance.split_refunds', '${privilege}') as allowed`,
    )
    assert(
      check.rows[0]?.allowed === expected,
      `api ${privilege} grant on split_refunds is ${expected}`,
    )
  }
  for (const [column, privilege, expected] of [
    ["buyer_refund", "insert", true],
    ["approval_request_id", "insert", true],
    ["created_by_user_id", "insert", true],
    ["buyer_refund", "update", false],
    ["settlement_id", "update", false],
  ]) {
    const check = await testClient.query(
      `select has_column_privilege('hivorr_api', 'finance.split_refunds', '${column}', '${privilege}') as allowed`,
    )
    assert(
      check.rows[0]?.allowed === expected,
      `split_refunds ${privilege} on ${column} matches the least-privilege grant`,
    )
  }
  for (const privilege of ["select", "insert"]) {
    const worker = await testClient.query(
      `select has_table_privilege('hivorr_worker', 'finance.split_refunds', '${privilege}') as allowed`,
    )
    assert(worker.rows[0]?.allowed === false, `worker has no direct ${privilege} on split_refunds`)
  }
  const refundTriggers = await testClient.query(
    `select tgname from pg_trigger
      where tgrelid = 'finance.split_refunds'::regclass and not tgisinternal`,
  )
  const refundTriggerNames = new Set(refundTriggers.rows.map((row) => row.tgname))
  for (const trigger of [
    "split_refunds_no_update",
    "split_refunds_no_delete",
    "split_refunds_no_truncate",
  ]) {
    assert(refundTriggerNames.has(trigger), `split_refunds trigger ${trigger} exists`)
  }
  for (const index of ["split_refunds_activity_idx", "split_refunds_approval_idx"]) {
    const found = await testClient.query(
      "select 1 from pg_indexes where schemaname = 'finance' and indexname = $1",
      [index],
    )
    assert(found.rowCount === 1, `split_refunds index ${index} exists`)
  }
  for (const [column, privilege, expected] of [
    ["auto_release_attempts", "select", true],
    ["status", "update", true],
    ["release_entry_id", "update", true],
    ["buyer_payment", "update", false],
    ["auto_release_lease_owner", "update", false],
  ]) {
    const check = await testClient.query(
      `select has_column_privilege('hivorr_worker', 'finance.split_settlements', '${column}', '${privilege}') as allowed`,
    )
    assert(
      check.rows[0]?.allowed === expected,
      `worker ${privilege} grant on split_settlements.${column} is ${expected}`,
    )
  }
  for (const [column, privilege, expected] of [
    ["auto_release_lease_owner", "update", false],
    ["auto_release_attempts", "insert", false],
  ]) {
    const check = await testClient.query(
      `select has_column_privilege('hivorr_api', 'finance.split_settlements', '${column}', '${privilege}') as allowed`,
    )
    assert(
      check.rows[0]?.allowed === expected,
      `api ${privilege} grant on split_settlements.${column} is ${expected}`,
    )
  }
  for (const signature of [
    "finance.claim_due_auto_releases(text, integer, bigint)",
    "finance.finish_auto_release_attempt(text, uuid, text, boolean, text, integer)",
  ]) {
    const metadata = await testClient.query(
      `select p.prosecdef as secdef,
              exists (
                select 1 from unnest(coalesce(p.proconfig, array[]::text[])) as cfg
                 where cfg like 'search_path=%'
              ) as pinned,
              has_function_privilege('hivorr_api', p.oid, 'execute') as api_execute,
              has_function_privilege('hivorr_readonly', p.oid, 'execute') as readonly_execute,
              has_function_privilege('hivorr_worker', p.oid, 'execute') as worker_execute
         from pg_proc p
        where p.oid = $1::regprocedure`,
      [signature],
    )
    const row = metadata.rows[0]
    assert(
      row?.secdef === true &&
        row?.pinned === true &&
        row?.api_execute === false &&
        row?.readonly_execute === false &&
        row?.worker_execute === true,
      `${signature} is security definer with pinned search_path and worker-only execute`,
    )
  }

  await testClient.query("begin")
  try {
    const refundBuyer = await testClient.query(
      "insert into identity.accounts (legal_name, kyc_tier) values ('Refund Probe Buyer', 'tier_1') returning id",
    )
    const refundSeller = await testClient.query(
      "insert into identity.accounts (legal_name, kyc_tier) values ('Refund Probe Seller', 'tier_1') returning id",
    )
    const refundRider = await testClient.query(
      "insert into identity.accounts (legal_name, kyc_tier) values ('Refund Probe Rider', 'tier_1') returning id",
    )
    const refundOutsider = await testClient.query(
      "insert into identity.accounts (legal_name, kyc_tier) values ('Refund Probe Outsider', 'tier_1') returning id",
    )
    const refundBuyerId = refundBuyer.rows[0].id
    const refundSellerId = refundSeller.rows[0].id
    const refundRiderId = refundRider.rows[0].id
    const refundOutsiderId = refundOutsider.rows[0].id
    const refundBuyerUser = await testClient.query(
      "insert into identity.users (account_id, email) values ($1, $2) returning id",
      [refundBuyerId, `refund-probe-buyer-${Date.now()}@example.test`],
    )
    const refundBuyerUserId = refundBuyerUser.rows[0].id
    const refundRef = "00000000-0000-7000-8000-00000000f601"
    const refundLedger = async (kind, ownerType, ownerId) =>
      (
        await testClient.query(
          `insert into finance.ledger_accounts (kind, owner_type, owner_id, currency)
           values ($1, $2, $3, 'NGN') returning id`,
          [kind, ownerType, ownerId],
        )
      ).rows[0].id
    const refundEscrowLedger = await refundLedger("escrow", "activity", refundRef)
    const refundBuyerWallet = await refundLedger("user_wallet", "account", refundBuyerId)
    const refundHoldEntry = await testClient.query(
      `insert into finance.journal_entries
         (kind, reference, currency, activity_id, idempotency_key)
       values ('escrow_hold', $1, 'NGN', 'market.buy', $2)
       returning id`,
      [`REF-PROBE-HOLD-${Date.now()}`, `ref-probe-hold-${Date.now()}`],
    )
    await testClient.query(
      `insert into finance.postings
         (entry_id, ledger_account_id, direction, amount, currency, activity_id)
       values ($1, $2, 'debit', 100.0000, 'NGN', 'market.buy'),
              ($1, $3, 'credit', 100.0000, 'NGN', 'market.buy')`,
      [refundHoldEntry.rows[0].id, refundEscrowLedger, refundBuyerWallet],
    )
    const refundEntry = await testClient.query(
      `insert into finance.journal_entries
         (kind, reference, currency, activity_id, idempotency_key)
       values ('escrow_refund', $1, 'NGN', 'market.buy', $2)
       returning id`,
      [`REF-PROBE-REF-${Date.now()}`, `ref-probe-ref-${Date.now()}`],
    )
    await testClient.query(
      `insert into finance.postings
         (entry_id, ledger_account_id, direction, amount, currency, activity_id)
       values ($1, $2, 'debit', 100.0000, 'NGN', 'market.buy'),
              ($1, $3, 'credit', 100.0000, 'NGN', 'market.buy')`,
      [refundEntry.rows[0].id, refundBuyerWallet, refundEscrowLedger],
    )
    const refundSettlement = await testClient.query(
      `insert into finance.split_settlements
         (activity_id, activity_ref, currency, buyer_account_id, seller_account_id,
          rider_account_id, item_subtotal, delivery_fee, buyer_payment, funding_entry_id)
       values ('market.buy', $1, 'NGN', $2, $3, $5, 100.0000, 0.0000, 100.0000, $4)
       returning id`,
      [refundRef, refundBuyerId, refundSellerId, refundHoldEntry.rows[0].id, refundRiderId],
    )
    const refundSettlementId = refundSettlement.rows[0].id
    await testClient.query("set constraints all immediate")

    await testClient.query("set local role hivorr_api")
    await testClient.query("select platform.set_identity_context($1, $2)", [
      refundBuyerId,
      refundBuyerUserId,
    ])
    const refundInserted = await testClient.query(
      `insert into finance.split_refunds
         (settlement_id, activity_id, activity_ref, currency, source, split_state,
          outcome, buyer_refund, seller_payout, rider_payout, platform_fee,
          seller_reversal, rider_reversal, platform_reversal, refund_entry_id,
          release_entry_id, reversal_entry_id, approval_request_id, reason,
          created_by_user_id)
       values ($1, 'market.buy', $2, 'NGN', 'PRE_DISPATCH_CANCELLATION', 'held',
               'FULL_REFUND', 100.0000, 0, 0, 0, 0, 0, 0, $3, null, null, null,
               'Synthetic DB probe refund', $4)
       returning id`,
      [refundSettlementId, refundRef, refundEntry.rows[0].id, refundBuyerUserId],
    )
    assert(refundInserted.rowCount === 1, "buyer participant can insert its held refund record")
    const refundBuyerVisible = await testClient.query(
      "select count(*)::int as count from finance.split_refunds where settlement_id = $1",
      [refundSettlementId],
    )
    assert(refundBuyerVisible.rows[0].count === 1, "buyer participant can read its refund record")

    await testClient.query("select platform.set_identity_context($1, $2)", [
      refundSellerId,
      refundBuyerUserId,
    ])
    const refundSellerVisible = await testClient.query(
      "select count(*)::int as count from finance.split_refunds where settlement_id = $1",
      [refundSettlementId],
    )
    assert(refundSellerVisible.rows[0].count === 1, "seller participant can read the refund record")
    await testClient.query("select platform.set_identity_context($1, $2)", [
      refundRiderId,
      refundBuyerUserId,
    ])
    const refundRiderVisible = await testClient.query(
      "select count(*)::int as count from finance.split_refunds where settlement_id = $1",
      [refundSettlementId],
    )
    assert(refundRiderVisible.rows[0].count === 1, "rider participant can read the refund record")

    await testClient.query("select platform.set_identity_context($1, $2)", [
      refundOutsiderId,
      refundBuyerUserId,
    ])
    const refundOutsiderVisible = await testClient.query(
      "select count(*)::int as count from finance.split_refunds where settlement_id = $1",
      [refundSettlementId],
    )
    assert(
      refundOutsiderVisible.rows[0].count === 0,
      "rls hides refund records from a non-participant",
    )
    await testClient.query("savepoint refund_outside_insert_guard")
    let refundOutsiderInsertRejected = false
    try {
      await testClient.query(
        `insert into finance.split_refunds
           (settlement_id, activity_id, activity_ref, currency, source, split_state,
            outcome, buyer_refund, refund_entry_id, reason, created_by_user_id)
         values ($1, 'market.buy', $2, 'NGN', 'PRE_DISPATCH_CANCELLATION', 'held',
                 'FULL_REFUND', 50.0000, $3, 'Synthetic outsider refund', $4)`,
        [refundSettlementId, refundRef, refundEntry.rows[0].id, refundBuyerUserId],
      )
    } catch (error) {
      refundOutsiderInsertRejected = error?.code === "42501"
      await testClient.query("rollback to savepoint refund_outside_insert_guard")
    }
    assert(
      refundOutsiderInsertRejected,
      "rls refuses a refund record inserted by a non-participant",
    )
    await testClient.query("select platform.set_identity_context($1, $2)", [
      refundBuyerId,
      refundBuyerUserId,
    ])
    await testClient.query("savepoint refund_shape_guard")
    let refundShapeRejected = false
    try {
      await testClient.query(
        `insert into finance.split_refunds
           (settlement_id, activity_id, activity_ref, currency, source, split_state,
            outcome, buyer_refund, refund_entry_id, reason, created_by_user_id)
         values ($1, 'market.buy', $2, 'NGN', 'DUAL_CONTROL', 'held',
                 'FULL_REFUND', 100.0000, $3, 'Synthetic shape violation', $4)`,
        [refundSettlementId, refundRef, refundEntry.rows[0].id, refundBuyerUserId],
      )
    } catch (error) {
      refundShapeRejected =
        error?.code === "23514" &&
        String(error?.constraint ?? error?.message).includes("split_refunds_shape_check")
      await testClient.query("rollback to savepoint refund_shape_guard")
    }
    assert(
      refundShapeRejected,
      "split_refunds refuses a dual-control row without an approval request",
    )
    await testClient.query("savepoint refund_duplicate_guard")
    let refundDuplicateRejected = false
    try {
      await testClient.query(
        `insert into finance.split_refunds
           (settlement_id, activity_id, activity_ref, currency, source, split_state,
            outcome, buyer_refund, refund_entry_id, reason, created_by_user_id)
         values ($1, 'market.buy', $2, 'NGN', 'PRE_DISPATCH_CANCELLATION', 'held',
                 'FULL_REFUND', 100.0000, $3, 'Synthetic duplicate refund', $4)`,
        [refundSettlementId, refundRef, refundEntry.rows[0].id, refundBuyerUserId],
      )
    } catch (error) {
      refundDuplicateRejected = error?.code === "23505"
      await testClient.query("rollback to savepoint refund_duplicate_guard")
    }
    assert(refundDuplicateRejected, "split_refunds allows one refund record per settlement")
    await testClient.query("savepoint refund_update_guard")
    let refundUpdateRejected = false
    try {
      await testClient.query(
        "update finance.split_refunds set buyer_refund = 50.0000 where settlement_id = $1",
        [refundSettlementId],
      )
    } catch (error) {
      refundUpdateRejected = error?.code === "42501"
      await testClient.query("rollback to savepoint refund_update_guard")
    }
    assert(refundUpdateRejected, "refund records have no API update path")
    await testClient.query("savepoint refund_delete_guard")
    let refundDeleteRejected = false
    try {
      await testClient.query("delete from finance.split_refunds where settlement_id = $1", [
        refundSettlementId,
      ])
    } catch (error) {
      refundDeleteRejected = error?.code === "42501"
      await testClient.query("rollback to savepoint refund_delete_guard")
    }
    assert(refundDeleteRejected, "refund records have no API delete path")
    await testClient.query("reset role")
    await testClient.query("rollback")
  } catch (error) {
    await testClient.query("rollback").catch(() => undefined)
    throw error
  }

  // ---- Fee configuration write path and metadata (EP-04-031) ----
  const feeReasonColumns = await testClient.query(
    `select table_name, data_type, is_nullable
       from information_schema.columns
      where table_schema = 'market'
        and column_name = 'reason'
        and table_name in ('delivery_fee_configurations', 'seller_commission_configurations')
      order by table_name`,
  )
  assert(
    feeReasonColumns.rowCount === 2 &&
      feeReasonColumns.rows.every((row) => row.data_type === "text" && row.is_nullable === "YES"),
    "market fee configuration tables carry nullable operator reason metadata",
  )
  for (const [table, constraint] of [
    ["delivery_fee_configurations", "delivery_fee_configurations_reason_length"],
    ["seller_commission_configurations", "seller_commission_configurations_reason_length"],
  ]) {
    const found = await testClient.query(
      `select count(*)::int as count from pg_constraint
        where conrelid = $1::regclass and conname = $2`,
      [`market.${table}`, constraint],
    )
    assert(found.rows[0].count === 1, `market.${table} reason length constraint exists`)
  }
  for (const [table, trigger] of [
    ["delivery_fee_configurations", "delivery_fee_configurations_validate_window"],
    ["seller_commission_configurations", "seller_commission_configurations_validate_window"],
  ]) {
    const found = await testClient.query(
      `select count(*)::int as count from pg_trigger
        where tgrelid = $1::regclass and tgname = $2 and not tgisinternal`,
      [`market.${table}`, trigger],
    )
    assert(found.rows[0].count === 1, `market.${table} overlap trigger exists`)
    const policies = await testClient.query(
      `select policyname from pg_policies
        where schemaname = 'market' and tablename = $1
          and policyname in ($2, $3)
        order by policyname`,
      [table, `${table}_definer_select`, `${table}_definer_insert`],
    )
    assert(
      policies.rowCount === 2,
      `market.${table} has narrow definer select/insert policies for its write function`,
    )
  }
  for (const [signature, apiAllowed] of [
    [
      "market.create_delivery_fee_configuration(uuid, numeric, numeric, numeric, numeric, numeric, integer, timestamptz, timestamptz, text)",
      true,
    ],
    [
      "market.create_seller_commission_configuration(uuid, integer, timestamptz, timestamptz, text)",
      true,
    ],
    ["market.validate_delivery_fee_configuration_window()", false],
    ["market.validate_seller_commission_configuration_window()", false],
  ]) {
    const metadata = await testClient.query(
      `select p.prosecdef as secdef,
              exists (
                select 1 from unnest(coalesce(p.proconfig, array[]::text[])) as cfg
                 where cfg like 'search_path=%'
              ) as pinned,
              has_function_privilege('hivorr_api', p.oid, 'execute') as api_execute,
              has_function_privilege('hivorr_readonly', p.oid, 'execute') as readonly_execute,
              has_function_privilege('hivorr_worker', p.oid, 'execute') as worker_execute
         from pg_proc p
        where p.oid = $1::regprocedure`,
      [signature],
    )
    const row = metadata.rows[0]
    assert(
      row?.secdef === true &&
        row?.pinned === true &&
        row?.api_execute === apiAllowed &&
        row?.readonly_execute === false &&
        row?.worker_execute === false,
      `${signature} is security definer with pinned search_path and least-privilege execute`,
    )
  }

  await testClient.query("begin")
  try {
    const feeAdminAccount = await testClient.query(
      "insert into identity.accounts (legal_name, kyc_tier) values ('Fee Probe Admin', 'tier_1') returning id",
    )
    const feeAdminAccountId = feeAdminAccount.rows[0].id
    const feeAdminUser = await testClient.query(
      "insert into identity.users (account_id, email) values ($1, $2) returning id",
      [feeAdminAccountId, `fee-probe-admin-${Date.now()}@example.test`],
    )
    const feeAdminUserId = feeAdminUser.rows[0].id
    const feeNoPermUser = await testClient.query(
      "insert into identity.users (account_id, email) values ($1, $2) returning id",
      [feeAdminAccountId, `fee-probe-noperm-${Date.now()}@example.test`],
    )
    const feeNoPermUserId = feeNoPermUser.rows[0].id
    await testClient.query(
      `insert into admin.permission_grants (user_id, permission_key, scope_type, reason)
       values ($1, 'admin.configuration.write', 'platform', 'fee configuration DB probe')`,
      [feeAdminUserId],
    )

    await testClient.query("set local role hivorr_api")
    await testClient.query("select platform.set_identity_context($1, $2)", [
      feeAdminAccountId,
      feeAdminUserId,
    ])

    await testClient.query("select platform.set_identity_context($1, $2)", [
      feeAdminAccountId,
      feeNoPermUserId,
    ])
    await testClient.query("savepoint fee_probe_no_permission")
    let feeDenied = false
    try {
      await testClient.query(
        `select * from market.create_seller_commission_configuration(
           $1::uuid, 0::integer, '2026-01-01T00:00:00.000Z'::timestamptz,
           '2026-07-01T00:00:00.000Z'::timestamptz, 'Synthetic probe reason'::text
         )`,
        [feeNoPermUserId],
      )
    } catch (error) {
      feeDenied =
        error?.code === "42501" &&
        String(error?.message).includes("fee_configuration_write_forbidden")
      await testClient.query("rollback to savepoint fee_probe_no_permission")
    }
    assert(feeDenied, "fee configuration write functions enforce admin.configuration.write")

    await testClient.query("savepoint fee_probe_actor_mismatch")
    let feeActorMismatchRejected = false
    try {
      await testClient.query(
        `select * from market.create_seller_commission_configuration(
           $1::uuid, 0::integer, '2026-01-01T00:00:00.000Z'::timestamptz,
           '2026-07-01T00:00:00.000Z'::timestamptz, 'Synthetic actor mismatch probe'::text
         )`,
        [feeAdminUserId],
      )
    } catch (error) {
      feeActorMismatchRejected =
        error?.code === "42501" &&
        String(error?.message).includes("fee_configuration_context_forbidden")
      await testClient.query("rollback to savepoint fee_probe_actor_mismatch")
    }
    assert(
      feeActorMismatchRejected,
      "fee configuration writes reject an actor that does not match the session user",
    )
    await testClient.query("select platform.set_identity_context($1, $2)", [
      feeAdminAccountId,
      feeAdminUserId,
    ])

    await testClient.query("savepoint fee_probe_short_reason")
    let feeShortReasonRejected = false
    try {
      await testClient.query(
        `select * from market.create_seller_commission_configuration(
           $1::uuid, 0::integer, '2026-01-01T00:00:00.000Z'::timestamptz,
           null::timestamptz, ' x '::text
         )`,
        [feeAdminUserId],
      )
    } catch (error) {
      feeShortReasonRejected = error?.code === "22023"
      await testClient.query("rollback to savepoint fee_probe_short_reason")
    }
    assert(feeShortReasonRejected, "fee configuration writes require a reason")

    const feeCreated = await testClient.query(
      `select id, currency, base_fee::text as base_fee, rider_share_bps,
              effective_to, reason, created_by
         from market.create_delivery_fee_configuration(
           $1::uuid, 500.0000::numeric, 3.000::numeric, 100.0000::numeric,
           5.000::numeric, 50.0000::numeric, 8000::integer,
           '2026-01-01T00:00:00.000Z'::timestamptz, null::timestamptz,
           '  Synthetic probe delivery fee  '::text
         )`,
      [feeAdminUserId],
    )
    const feeCreatedRow = feeCreated.rows[0]
    assert(
      feeCreatedRow?.currency === "NGN" &&
        feeCreatedRow?.base_fee === "500.0000" &&
        feeCreatedRow?.rider_share_bps === 8000 &&
        feeCreatedRow?.effective_to === null &&
        feeCreatedRow?.reason === "Synthetic probe delivery fee" &&
        feeCreatedRow?.created_by === feeAdminUserId,
      "privileged delivery fee write stores NGN row, actor and trimmed reason",
    )

    await testClient.query("savepoint fee_probe_overlap")
    let feeOverlapRejected = false
    try {
      await testClient.query(
        `select * from market.create_delivery_fee_configuration(
           $1::uuid, 600.0000::numeric, 3.000::numeric, 100.0000::numeric,
           5.000::numeric, 50.0000::numeric, 8000::integer,
           '2026-06-01T00:00:00.000Z'::timestamptz, null::timestamptz,
           'Synthetic overlapping fee attempt'::text
         )`,
        [feeAdminUserId],
      )
    } catch (error) {
      feeOverlapRejected =
        error?.code === "23514" &&
        String(error?.message).includes("delivery_fee_configuration_overlap")
      await testClient.query("rollback to savepoint fee_probe_overlap")
    }
    assert(feeOverlapRejected, "fee configuration writes reject overlapping effective windows")

    const commissionLaunch = await testClient.query(
      `select seller_commission_bps, currency, reason, created_by
         from market.create_seller_commission_configuration(
           $1::uuid, 0::integer, '2026-01-01T00:00:00.000Z'::timestamptz,
           '2026-07-01T00:00:00.000Z'::timestamptz,
           'Synthetic launch zero-commission window'::text
         )`,
      [feeAdminUserId],
    )
    assert(
      commissionLaunch.rows[0]?.seller_commission_bps === 0 &&
        commissionLaunch.rows[0]?.currency === "NGN" &&
        commissionLaunch.rows[0]?.reason === "Synthetic launch zero-commission window" &&
        commissionLaunch.rows[0]?.created_by === feeAdminUserId,
      "privileged seller commission write stores launch 0 bps row with actor and reason",
    )
    const commissionPostLaunch = await testClient.query(
      `select seller_commission_bps, currency
         from market.create_seller_commission_configuration(
           $1::uuid, 500::integer, '2026-07-01T00:00:00.000Z'::timestamptz,
           null::timestamptz, 'Synthetic post-launch five percent window'::text
         )`,
      [feeAdminUserId],
    )
    assert(
      commissionPostLaunch.rows[0]?.seller_commission_bps === 500,
      "adjacent non-overlapping commission window is appended",
    )

    await testClient.query("savepoint fee_probe_commission_overlap")
    let commissionOverlapRejected = false
    try {
      await testClient.query(
        `select * from market.create_seller_commission_configuration(
           $1::uuid, 500::integer, '2026-03-01T00:00:00.000Z'::timestamptz,
           null::timestamptz, 'Synthetic overlapping commission attempt'::text
         )`,
        [feeAdminUserId],
      )
    } catch (error) {
      commissionOverlapRejected =
        error?.code === "23514" &&
        String(error?.message).includes("seller_commission_configuration_overlap")
      await testClient.query("rollback to savepoint fee_probe_commission_overlap")
    }
    assert(
      commissionOverlapRejected,
      "seller commission writes reject overlapping effective windows",
    )

    await testClient.query("savepoint fee_probe_direct_update")
    let directUpdateRejected = false
    try {
      await testClient.query(
        "update market.delivery_fee_configurations set reason = null where id = $1",
        [feeCreatedRow.id],
      )
    } catch (error) {
      directUpdateRejected = error?.code === "42501"
      await testClient.query("rollback to savepoint fee_probe_direct_update")
    }
    assert(directUpdateRejected, "api role cannot directly rewrite fee configuration rows")

    await testClient.query("reset role")
    await testClient.query("rollback")
  } catch (error) {
    await testClient.query("rollback").catch(() => undefined)
    throw error
  }

  // ---- Commerce and errand dispute schema, RLS, constraints and grants ----
  const disputeEvidenceMeta = await testClient.query(
    `select c.relrowsecurity as rls, c.relforcerowsecurity as forced,
            obj_description(c.oid, 'pg_class') as comment
       from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'admin' and c.relname = 'dispute_evidence'`,
  )
  assert(
    disputeEvidenceMeta.rows[0]?.rls === true &&
      disputeEvidenceMeta.rows[0]?.forced === true &&
      String(disputeEvidenceMeta.rows[0]?.comment ?? "").includes("Private evidence"),
    "admin.dispute_evidence enables and forces row level security with a metadata comment",
  )
  const disputeEvidencePolicies = await testClient.query(
    `select policyname, cmd, array_to_string(roles, ',') as roles
       from pg_policies
      where schemaname = 'admin' and tablename = 'dispute_evidence'
      order by cmd, policyname`,
  )
  assert(
    disputeEvidencePolicies.rowCount === 3 &&
      JSON.stringify([...new Set(disputeEvidencePolicies.rows.map((row) => row.cmd))].sort()) ===
        JSON.stringify(["INSERT", "SELECT", "UPDATE"]) &&
      disputeEvidencePolicies.rows.every(
        (row) =>
          row.policyname.startsWith("dispute_evidence_definer_") &&
          row.roles === "hivorr_migrator,postgres",
      ),
    "admin.dispute_evidence exposes only migration-owner definer policies",
  )
  for (const role of ["hivorr_api", "hivorr_worker", "hivorr_readonly"]) {
    for (const privilege of ["SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE"]) {
      const held = await testClient.query(
        `select has_table_privilege($1, 'admin.dispute_evidence', $2) as allowed`,
        [role, privilege],
      )
      assert(
        held.rows[0]?.allowed === false,
        `${role} has no direct ${privilege} privilege on admin.dispute_evidence`,
      )
    }
  }
  for (const trigger of ["dispute_evidence_no_delete", "dispute_evidence_no_truncate"]) {
    const found = await testClient.query(
      `select count(*)::int as count from pg_trigger
        where tgrelid = 'admin.dispute_evidence'::regclass
          and tgname = $1 and not tgisinternal`,
      [trigger],
    )
    assert(found.rows[0].count === 1, `admin.dispute_evidence trigger ${trigger} exists`)
  }
  for (const index of [
    "disputes_commerce_active_activity_idx",
    "approval_requests_pending_commerce_dispute_outcome_idx",
    "dispute_evidence_dispute_idx",
    "dispute_evidence_scan_queue_idx",
  ]) {
    const found = await testClient.query(
      "select indexname from pg_indexes where schemaname in ('admin') and indexname = $1",
      [index],
    )
    assert(found.rowCount === 1, `commerce dispute index ${index} exists`)
  }
  const disputeColumns = await testClient.query(
    `select column_name from information_schema.columns
      where table_schema = 'admin' and table_name = 'disputes'
        and column_name = 'delivery_id'`,
  )
  assert(disputeColumns.rowCount === 1, "admin.disputes carries the delivery linkage column")

  for (const spec of [
    {
      signature: "admin.party_commerce_dispute_view(uuid,uuid)",
      api: true,
      worker: false,
    },
    {
      signature: "admin.list_party_commerce_disputes(uuid,text,uuid)",
      api: true,
      worker: false,
    },
    {
      signature: "admin.commerce_dispute_view(uuid,uuid)",
      api: true,
      worker: false,
    },
    {
      signature: "admin.list_commerce_disputes(uuid,text,uuid,text,integer)",
      api: true,
      worker: false,
    },
    {
      signature: "admin.open_party_commerce_dispute(uuid,text,uuid,text)",
      api: true,
      worker: false,
    },
    {
      signature: "admin.set_commerce_dispute_status(uuid,uuid,text,text)",
      api: true,
      worker: false,
    },
    {
      signature: "admin.add_party_commerce_dispute_evidence(uuid,uuid,text,text,text,bigint,text)",
      api: true,
      worker: false,
    },
    {
      signature: "admin.party_commerce_dispute_evidence_metadata(uuid)",
      api: true,
      worker: false,
    },
    {
      signature: "admin.party_commerce_dispute_evidence_read(uuid,uuid)",
      api: true,
      worker: false,
    },
    {
      signature:
        "admin.request_commerce_dispute_outcome(uuid,uuid,text,numeric,numeric,numeric,numeric,text)",
      api: true,
      worker: false,
    },
    {
      signature: "admin.decide_commerce_dispute_outcome(uuid,uuid,text,text)",
      api: true,
      worker: false,
    },
    {
      signature: "admin.claim_dispute_evidence_for_scan(text,integer,bigint)",
      api: false,
      worker: true,
    },
    {
      signature: "admin.record_dispute_evidence_scan(uuid,text,text,text)",
      api: false,
      worker: true,
    },
    {
      signature: "admin.release_dispute_evidence_scan(uuid,text,text)",
      api: false,
      worker: true,
    },
    { signature: "admin.commerce_dispute_parties(text,uuid)", api: false, worker: false },
    {
      signature: "admin.is_commerce_dispute_party(text,uuid,uuid)",
      api: false,
      worker: false,
    },
  ]) {
    const metadata = await testClient.query(
      `select p.oid, p.prosecdef as secdef,
              exists (
                select 1 from unnest(coalesce(p.proconfig, array[]::text[])) as cfg
                 where cfg like 'search_path=%'
              ) as pinned,
              has_function_privilege('hivorr_api', p.oid, 'execute') as api_execute,
              has_function_privilege('hivorr_worker', p.oid, 'execute') as worker_execute,
              has_function_privilege('hivorr_readonly', p.oid, 'execute') as readonly_execute,
              has_function_privilege('public', $2, 'execute') as public_execute
         from pg_proc p
        where p.oid = $1::regprocedure`,
      [spec.signature, spec.signature],
    )
    const row = metadata.rows[0]
    assert(
      row?.secdef === true &&
        row?.pinned === true &&
        row?.api_execute === spec.api &&
        row?.worker_execute === spec.worker &&
        row?.readonly_execute === false &&
        row?.public_execute === false,
      `${spec.signature} is security definer with pinned search_path and least-privilege execute`,
    )
  }

  await testClient.query("begin")
  try {
    const probeAccount = await testClient.query(
      "insert into identity.accounts (legal_name, kyc_tier) values ('Commerce Dispute Probe', 'tier_1') returning id",
    )
    const probeAccountId = probeAccount.rows[0].id
    const probeUser = await testClient.query(
      "insert into identity.users (account_id, email) values ($1, $2) returning id",
      [probeAccountId, `commerce-dispute-probe-${Date.now()}@example.test`],
    )
    const probeUserId = probeUser.rows[0].id
    const probeCase = await testClient.query(
      `insert into admin.cases (reference, case_type, title, activity_id)
       values ($1, 'dispute', 'Commerce dispute probe', 'market.buy') returning id`,
      [`CASE-CD-PROBE-${Date.now()}`],
    )
    const probeCaseId = probeCase.rows[0].id
    const probeActivityRef = "01900000-0000-7000-8000-000000000999"
    const probeDispute = await testClient.query(
      `insert into admin.disputes
         (reference, case_id, activity_id, activity_ref, opened_by_account_id,
          respondent_account_id, currency, claimed_amount, opened_by_user_id)
       values ($1, $2, 'market.buy', $3::uuid, $4, null, 'NGN', 25700.0000, $5)
       returning id`,
      [`DSP-CD-PROBE-${Date.now()}`, probeCaseId, probeActivityRef, probeAccountId, probeUserId],
    )
    const probeDisputeId = probeDispute.rows[0].id

    const invalidOutcome = await testClient.query("savepoint commerce_dispute_invalid_outcome")
    void invalidOutcome
    let badOutcomeRejected = false
    try {
      await testClient.query(
        "update admin.disputes set outcome = 'BAD_OUTCOME', release_amount = 0, refund_amount = 25700, resolved_at = now() where id = $1",
        [probeDisputeId],
      )
    } catch (error) {
      badOutcomeRejected = error?.code === "23514"
    }
    await testClient.query("rollback to savepoint commerce_dispute_invalid_outcome")

    let duplicateActiveRejected = false
    await testClient.query("savepoint commerce_dispute_duplicate_active")
    try {
      const secondCase = await testClient.query(
        `insert into admin.cases (reference, case_type, title, activity_id)
         values ($1, 'dispute', 'Duplicate probe', 'market.buy') returning id`,
        [`CASE-CD-DUP-${Date.now()}`],
      )
      try {
        await testClient.query(
          `insert into admin.disputes
             (reference, case_id, activity_id, activity_ref, opened_by_account_id,
              respondent_account_id, currency, claimed_amount, opened_by_user_id)
           values ($1, $2, 'market.buy', $3::uuid, $4, null, 'NGN', 25700.0000, $5)`,
          [
            `DSP-CD-DUP-${Date.now()}`,
            secondCase.rows[0].id,
            probeActivityRef,
            probeAccountId,
            probeUserId,
          ],
        )
      } catch (error) {
        duplicateActiveRejected = error?.code === "23505"
      }
    } finally {
      await testClient.query("rollback to savepoint commerce_dispute_duplicate_active")
    }
    assert(duplicateActiveRejected, "one active commerce dispute exists per activity reference")

    const resolved = await testClient.query(
      `update admin.disputes
          set outcome = 'FULL_RELEASE', release_amount = 25700.0000,
              refund_amount = 0, resolved_at = now()
        where id = $1 returning outcome, resolved_at`,
      [probeDisputeId],
    )
    assert(
      resolved.rows[0]?.outcome === "FULL_RELEASE" && resolved.rows[0]?.resolved_at !== null,
      "a commerce dispute outcome requires resolved_at and conserves claimed amount",
    )
    const activityOutcome = await testClient.query(
      `select admin.activity_has_open_dispute('market.buy', $1::uuid) as open`,
      [probeActivityRef],
    )
    assert(
      activityOutcome.rows[0]?.open === false,
      "resolved commerce disputes no longer count as open for auto-release",
    )

    const approvalOne = await testClient.query(
      `insert into admin.approval_requests
         (reference, action_type, target_type, target_id, requester_user_id, reason,
          payload)
       values ($1, 'commerce.dispute_outcome', 'commerce_dispute', $2::text, $3,
               'Probe pending approval', '{}'::jsonb)
       returning id`,
      [`APR-CD-PROBE-${Date.now()}`, probeDisputeId, probeUserId],
    )
    assert(approvalOne.rowCount === 1, "a commerce dispute outcome approval row inserts")
    let duplicatePendingRejected = false
    await testClient.query("savepoint commerce_dispute_duplicate_pending")
    try {
      await testClient.query(
        `insert into admin.approval_requests
           (reference, action_type, target_type, target_id, requester_user_id, reason,
            payload)
         values ($1, 'commerce.dispute_outcome', 'commerce_dispute', $2::text, $3,
                 'Probe duplicate pending approval', '{}'::jsonb)`,
        [`APR-CD-PROBE-DUP-${Date.now()}`, probeDisputeId, probeUserId],
      )
    } catch (error) {
      duplicatePendingRejected = error?.code === "23505"
    }
    await testClient.query("rollback to savepoint commerce_dispute_duplicate_pending")
    assert(
      duplicatePendingRejected,
      "only one pending commerce dispute outcome request exists per dispute",
    )
    assert(badOutcomeRejected, "commerce dispute outcomes reject unknown outcomes")

    const probeEvidence = await testClient.query(
      `insert into admin.case_evidence
         (case_id, storage_key, file_name, mime_type, size_bytes, sha256,
          classification, retention_class, uploaded_by)
       values ($1, $2, 'probe.pdf', 'application/pdf', 1024, $3,
               'sensitive', 'retain_and_hold', $4)
       returning id`,
      [
        probeCaseId,
        `commerce/disputes/${probeDisputeId}/probe/${Date.now()}`,
        "d".repeat(64),
        probeUserId,
      ],
    )
    const probeEvidenceId = probeEvidence.rows[0].id
    const disposition = await testClient.query(
      `insert into admin.dispute_evidence
         (dispute_id, evidence_id, uploaded_by_account_id, retention_class)
       values ($1, $2, $3, 'retain_and_hold')
       returning id, scan_state, scan_attempts`,
      [probeDisputeId, probeEvidenceId, probeAccountId],
    )
    assert(
      disposition.rows[0]?.scan_state === "PENDING" && disposition.rows[0]?.scan_attempts === 0,
      "dispute evidence starts PENDING with zero scan attempts",
    )
    let evidenceDeleteRejected = false
    await testClient.query("savepoint commerce_dispute_evidence_delete")
    try {
      await testClient.query("delete from admin.dispute_evidence where id = $1", [
        disposition.rows[0].id,
      ])
    } catch (error) {
      evidenceDeleteRejected = error?.code === "42501"
    }
    await testClient.query("rollback to savepoint commerce_dispute_evidence_delete")
    assert(evidenceDeleteRejected, "dispute evidence cannot be deleted (retain-and-hold)")

    await testClient.query("savepoint commerce_dispute_actor_context")
    await testClient.query("set local role hivorr_api")
    await testClient.query("select platform.set_identity_context($1, $2)", [
      probeAccountId,
      probeUserId,
    ])
    for (const [label, statement, params] of [
      [
        "commerce dispute view",
        "select * from admin.commerce_dispute_view($1::uuid, $2::uuid)",
        ["00000000-0000-0000-0000-000000000001", probeDisputeId],
      ],
      [
        "commerce dispute list",
        "select * from admin.list_commerce_disputes($1::uuid, null, null, null, 10)",
        ["00000000-0000-0000-0000-000000000001"],
      ],
    ]) {
      let mismatchRejected = false
      await testClient.query("savepoint commerce_dispute_actor_mismatch")
      try {
        await testClient.query(statement, params)
      } catch (error) {
        mismatchRejected =
          error?.code === "42501" &&
          String(error?.message).includes("commerce_dispute_context_forbidden")
      }
      await testClient.query("rollback to savepoint commerce_dispute_actor_mismatch")
      assert(mismatchRejected, `${label} rejects an actor that does not match the session user`)
    }
    await testClient.query("rollback to savepoint commerce_dispute_actor_context")

    await testClient.query("savepoint commerce_dispute_evidence_role")
    await testClient.query("set local role hivorr_api")
    let apiEvidenceReadDenied = false
    let apiEvidenceReadSucceeded = false
    try {
      await testClient.query("select count(*) from admin.dispute_evidence")
      apiEvidenceReadSucceeded = true
    } catch (error) {
      apiEvidenceReadDenied = error?.code === "42501"
      await testClient.query("rollback to savepoint commerce_dispute_evidence_role")
    }
    await testClient.query("reset role")
    if (apiEvidenceReadSucceeded) {
      await testClient.query("rollback to savepoint commerce_dispute_evidence_role")
    }
    assert(apiEvidenceReadDenied, "the api role cannot directly read admin.dispute_evidence")

    await testClient.query("savepoint commerce_dispute_evidence_worker")
    await testClient.query("set local role hivorr_worker")
    let workerTableDenied = false
    try {
      await testClient.query("select count(*) from admin.dispute_evidence")
    } catch (error) {
      workerTableDenied = error?.code === "42501"
      await testClient.query("rollback to savepoint commerce_dispute_evidence_worker")
    }
    await testClient.query("reset role")
    assert(workerTableDenied, "the worker role cannot directly read admin.dispute_evidence")
    await testClient.query("set local role hivorr_worker")
    const claimed = await testClient.query(
      `select id, attempts from admin.claim_dispute_evidence_for_scan('dispute-probe-worker', 10, 60000)
       where id = $1`,
      [probeEvidenceId],
    )
    assert(
      claimed.rowCount === 1 && claimed.rows[0].attempts === 1,
      "the worker claims pending dispute evidence through the definer queue function",
    )
    const recorded = await testClient.query(
      `select admin.record_dispute_evidence_scan($1::uuid, 'dispute-probe-worker', 'CLEAN', 'probe clean') as state`,
      [probeEvidenceId],
    )
    assert(recorded.rows[0]?.state === "CLEAN", "the worker records a terminal dispute scan state")
    await testClient.query("reset role")
    const decided = await testClient.query(
      `select scan_state, scanned_at is not null as stamped, scan_detail
         from admin.dispute_evidence where evidence_id = $1`,
      [probeEvidenceId],
    )
    assert(
      decided.rows[0]?.scan_state === "CLEAN" &&
        decided.rows[0]?.stamped === true &&
        decided.rows[0]?.scan_detail === "probe clean",
      "recorded dispute evidence scan state, timestamp and detail persist",
    )

    await testClient.query("rollback")
  } catch (error) {
    await testClient.query("rollback").catch(() => undefined)
    throw error
  }

  // ---- Engineering Update Management Phase 1 foundation ----
  const engineeringTables = await testClient.query(
    `select c.relname, c.relrowsecurity, c.relforcerowsecurity
       from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'engineering' and c.relkind = 'r'
      order by c.relname`,
  )
  assert(engineeringTables.rowCount === 12, "twelve engineering tables exist")
  assert(
    engineeringTables.rows.every((row) => row.relrowsecurity && row.relforcerowsecurity),
    "all engineering tables force RLS",
  )
  const engineeringPolicies = await testClient.query(
    `select count(*)::int as count
       from pg_policies
      where schemaname = 'engineering'
        and policyname like '%_select_api'
        and qual like '%admin.engineering.read%'`,
  )
  assert(
    engineeringPolicies.rows[0].count === 12,
    "all twelve engineering tables have capability-gated API select policies",
  )
  const engineeringDefinerPolicies = await testClient.query(
    `select policyname, cmd, roles
       from pg_policies
      where schemaname = 'engineering'
        and policyname like '%_definer_all'
      order by policyname`,
  )
  assert(
    engineeringDefinerPolicies.rowCount === 12 &&
      engineeringDefinerPolicies.rows.every(
        (row) =>
          row.cmd === "ALL" &&
          row.roles.includes("hivorr_migrator") &&
          row.roles.includes("postgres") &&
          !row.roles.includes("hivorr_api") &&
          !row.roles.includes("hivorr_worker") &&
          !row.roles.includes("hivorr_readonly"),
      ),
    "all twelve engineering tables have migration-owner-only definer policies under forced RLS",
  )
  const engineeringLeaseConstraint = await testClient.query(
    `select pg_get_constraintdef(oid) as definition
       from pg_constraint
      where conname = 'job_leases_job_key_check'
        and conrelid = 'engineering.job_leases'::regclass`,
  )
  assert(
    String(engineeringLeaseConstraint.rows[0]?.definition).includes("engineering_alerts") &&
      String(engineeringLeaseConstraint.rows[0]?.definition).includes(
        "engineering_release_evidence",
      ),
    "engineering job leases include the Phase 3 alert and Phase 4 release-evidence job keys",
  )
  const releaseEvidenceTriggers = await testClient.query(
    `select tgname
       from pg_trigger
      where tgrelid = 'engineering.release_evidence'::regclass
        and not tgisinternal
      order by tgname`,
  )
  const releaseEvidenceTriggerNames = releaseEvidenceTriggers.rows.map((row) => row.tgname)
  assert(
    releaseEvidenceTriggerNames.includes("engineering_release_evidence_immutable") &&
      releaseEvidenceTriggerNames.includes("engineering_release_evidence_no_truncate"),
    "release evidence has append-only update/delete and truncate guard triggers",
  )
  const decisionWorkerPolicy = await testClient.query(
    `select qual
       from pg_policies
      where schemaname = 'engineering'
        and tablename = 'decisions'
        and policyname = 'decisions_worker_select'`,
  )
  assert(
    String(decisionWorkerPolicy.rows[0]?.qual).includes("pending"),
    "worker decision read policy is limited to pending decisions",
  )
  const alertGuardTrigger = await testClient.query(
    `select tgname
       from pg_trigger
      where tgrelid = 'engineering.telegram_alerts'::regclass
        and tgname = 'engineering_telegram_alerts_guard'
        and not tgisinternal`,
  )
  assert(alertGuardTrigger.rowCount === 1, "telegram alert transition guard trigger exists")
  const engineeringPermission = await testClient.query(
    `select count(*)::int as count
       from admin.role_permissions rp
       join admin.roles r on r.id = rp.role_id
      where rp.permission_key = 'admin.engineering.read'
        and r.key in ('founder', 'governance_admin', 'auditor')`,
  )
  assert(
    engineeringPermission.rows[0].count === 3,
    "engineering read permission maps to three governance roles",
  )
  const engineeringDecisionPermissions = await testClient.query(
    `select count(*)::int as count
       from admin.role_permissions rp
       join admin.roles r on r.id = rp.role_id
      where rp.permission_key in ('admin.engineering.request', 'admin.engineering.decide')
        and r.key in ('founder', 'governance_admin')`,
  )
  assert(
    engineeringDecisionPermissions.rows[0].count === 4,
    "engineering request and decide permissions map to founder and governance_admin",
  )
  const engineeringGrants = await testClient.query(
    `select
       has_function_privilege('public', 'engineering.import_sbom(text,text,text,text,text,text,text,jsonb)', 'execute') as public_exec,
       has_function_privilege('hivorr_api', 'engineering.import_sbom(text,text,text,text,text,text,text,jsonb)', 'execute') as api_exec,
       has_function_privilege('hivorr_worker', 'engineering.import_sbom(text,text,text,text,text,text,text,jsonb)', 'execute') as worker_exec,
       has_table_privilege('hivorr_api', 'engineering.components', 'insert') as api_insert,
       has_table_privilege('hivorr_api', 'engineering.components', 'update') as api_update,
       has_table_privilege('hivorr_worker', 'engineering.components', 'delete') as worker_component_delete,
       has_table_privilege('hivorr_worker', 'engineering.component_advisories', 'delete') as worker_advisory_delete,
       has_column_privilege('hivorr_worker', 'engineering.source_sync_runs', 'started_at', 'update') as worker_started_update,
       has_column_privilege('hivorr_worker', 'engineering.source_sync_runs', 'status', 'update') as worker_status_update,
       has_schema_privilege('hivorr_readonly', 'engineering', 'usage') as readonly_usage,
       has_table_privilege('hivorr_api', 'engineering.decisions', 'select') as api_decisions_select,
       has_table_privilege('hivorr_api', 'engineering.decisions', 'insert') as api_decisions_insert,
       has_table_privilege('hivorr_api', 'engineering.decisions', 'update') as api_decisions_update,
       has_table_privilege('hivorr_api', 'engineering.decisions', 'delete') as api_decisions_delete,
       has_table_privilege('hivorr_worker', 'engineering.decisions', 'select') as worker_decisions_select,
       has_table_privilege('hivorr_worker', 'engineering.decisions', 'insert') as worker_decisions_insert,
       has_table_privilege('hivorr_worker', 'engineering.decisions', 'update') as worker_decisions_update,
       has_table_privilege('hivorr_worker', 'engineering.decisions', 'delete') as worker_decisions_delete,
       has_column_privilege('hivorr_worker', 'engineering.decisions', 'approval_reference', 'select') as worker_decisions_reference_select,
       has_column_privilege('hivorr_worker', 'engineering.decisions', 'status', 'select') as worker_decisions_status_select,
       has_column_privilege('hivorr_worker', 'engineering.decisions', 'evidence', 'select') as worker_decisions_evidence_select,
       has_column_privilege('hivorr_worker', 'engineering.decisions', 'requester_email', 'select') as worker_decisions_email_select,
       has_column_privilege('hivorr_worker', 'engineering.decisions', 'rationale', 'select') as worker_decisions_rationale_select,
       has_table_privilege('hivorr_readonly', 'engineering.decisions', 'select') as readonly_decisions_select,
       has_table_privilege('hivorr_api', 'engineering.telegram_alerts', 'select') as api_alerts_select,
       has_table_privilege('hivorr_api', 'engineering.telegram_alerts', 'insert') as api_alerts_insert,
       has_table_privilege('hivorr_api', 'engineering.telegram_alerts', 'update') as api_alerts_update,
       has_table_privilege('hivorr_api', 'engineering.telegram_alerts', 'delete') as api_alerts_delete,
       has_table_privilege('hivorr_worker', 'engineering.telegram_alerts', 'select') as worker_alerts_select,
       has_table_privilege('hivorr_worker', 'engineering.telegram_alerts', 'insert') as worker_alerts_insert,
       has_table_privilege('hivorr_worker', 'engineering.telegram_alerts', 'update') as worker_alerts_update,
       has_table_privilege('hivorr_worker', 'engineering.telegram_alerts', 'delete') as worker_alerts_delete,
       has_column_privilege('hivorr_worker', 'engineering.telegram_alerts', 'status', 'update') as worker_alerts_status_update,
       has_column_privilege('hivorr_worker', 'engineering.telegram_alerts', 'attempts', 'update') as worker_alerts_attempts_update,
       has_column_privilege('hivorr_worker', 'engineering.telegram_alerts', 'title', 'update') as worker_alerts_title_update,
       has_column_privilege('hivorr_worker', 'engineering.telegram_alerts', 'body', 'update') as worker_alerts_body_update,
       has_table_privilege('hivorr_readonly', 'engineering.telegram_alerts', 'select') as readonly_alerts_select,
       has_table_privilege('hivorr_api', 'engineering.release_evidence', 'select') as api_release_select,
       has_table_privilege('hivorr_api', 'engineering.release_evidence', 'insert') as api_release_insert,
       has_table_privilege('hivorr_api', 'engineering.release_evidence', 'update') as api_release_update,
       has_table_privilege('hivorr_api', 'engineering.release_evidence', 'delete') as api_release_delete,
       has_table_privilege('hivorr_worker', 'engineering.release_evidence', 'select') as worker_release_select,
       has_table_privilege('hivorr_worker', 'engineering.release_evidence', 'insert') as worker_release_insert,
       has_table_privilege('hivorr_worker', 'engineering.release_evidence', 'update') as worker_release_update,
       has_table_privilege('hivorr_worker', 'engineering.release_evidence', 'delete') as worker_release_delete,
       has_table_privilege('hivorr_readonly', 'engineering.release_evidence', 'select') as readonly_release_select,
       has_function_privilege('public', 'engineering.request_decision(uuid,text,uuid,text,text,text,text)', 'execute') as public_request_exec,
       has_function_privilege('hivorr_api', 'engineering.request_decision(uuid,text,uuid,text,text,text,text)', 'execute') as api_request_exec,
       has_function_privilege('hivorr_worker', 'engineering.request_decision(uuid,text,uuid,text,text,text,text)', 'execute') as worker_request_exec,
       has_function_privilege('hivorr_worker', 'engineering.decide_decision(uuid,uuid,text,text)', 'execute') as worker_decide_exec,
       has_function_privilege('hivorr_api', 'engineering.decide_decision(uuid,uuid,text,text)', 'execute') as api_decide_exec,
       has_function_privilege('public', 'engineering.get_decision(uuid,uuid)', 'execute') as public_get_decision_exec,
       has_function_privilege('public', 'engineering.list_decisions(uuid)', 'execute') as public_list_decisions_exec,
       has_function_privilege('public', 'admin.create_engineering_approval_request(uuid,text,uuid,text)', 'execute') as public_helper_exec,
       has_function_privilege('hivorr_api', 'admin.create_engineering_approval_request(uuid,text,uuid,text)', 'execute') as api_helper_exec,
       has_function_privilege('hivorr_worker', 'admin.create_engineering_approval_request(uuid,text,uuid,text)', 'execute') as worker_helper_exec,
       has_function_privilege('public', 'admin.decide_approval(uuid,uuid,text,text)', 'execute') as public_decide_approval_exec,
       has_function_privilege('hivorr_api', 'admin.decide_approval(uuid,uuid,text,text)', 'execute') as api_decide_approval_exec,
       has_function_privilege('public', 'engineering.guard_release_evidence()', 'execute') as public_guard_exec,
       has_function_privilege('hivorr_api', 'engineering.guard_release_evidence()', 'execute') as api_guard_exec,
       has_function_privilege('hivorr_worker', 'engineering.guard_release_evidence()', 'execute') as worker_guard_exec,
       has_function_privilege('public', 'engineering.reject_release_evidence_truncate()', 'execute') as public_truncate_exec,
       has_function_privilege('hivorr_api', 'engineering.reject_release_evidence_truncate()', 'execute') as api_truncate_exec,
       has_function_privilege('hivorr_worker', 'engineering.reject_release_evidence_truncate()', 'execute') as worker_truncate_exec,
       has_function_privilege('public', 'engineering.append_release_evidence(jsonb)', 'execute') as public_append_exec,
       has_function_privilege('hivorr_api', 'engineering.append_release_evidence(jsonb)', 'execute') as api_append_exec,
       has_function_privilege('hivorr_worker', 'engineering.append_release_evidence(jsonb)', 'execute') as worker_append_exec,
       has_function_privilege('hivorr_readonly', 'engineering.append_release_evidence(jsonb)', 'execute') as readonly_append_exec`,
  )
  assert(
    engineeringGrants.rows[0].public_exec === false &&
      engineeringGrants.rows[0].api_exec === false &&
      engineeringGrants.rows[0].worker_exec === true &&
      engineeringGrants.rows[0].api_insert === false &&
      engineeringGrants.rows[0].api_update === false &&
      engineeringGrants.rows[0].worker_component_delete === false &&
      engineeringGrants.rows[0].worker_advisory_delete === true &&
      engineeringGrants.rows[0].worker_started_update === false &&
      engineeringGrants.rows[0].worker_status_update === true &&
      engineeringGrants.rows[0].readonly_usage === false &&
      engineeringGrants.rows[0].api_decisions_select === true &&
      engineeringGrants.rows[0].api_decisions_insert === false &&
      engineeringGrants.rows[0].api_decisions_update === false &&
      engineeringGrants.rows[0].api_decisions_delete === false &&
      engineeringGrants.rows[0].worker_decisions_select === false &&
      engineeringGrants.rows[0].worker_decisions_insert === false &&
      engineeringGrants.rows[0].worker_decisions_update === false &&
      engineeringGrants.rows[0].worker_decisions_delete === false &&
      engineeringGrants.rows[0].worker_decisions_reference_select === true &&
      engineeringGrants.rows[0].worker_decisions_status_select === true &&
      engineeringGrants.rows[0].worker_decisions_evidence_select === false &&
      engineeringGrants.rows[0].worker_decisions_email_select === false &&
      engineeringGrants.rows[0].worker_decisions_rationale_select === false &&
      engineeringGrants.rows[0].readonly_decisions_select === false &&
      engineeringGrants.rows[0].api_alerts_select === true &&
      engineeringGrants.rows[0].api_alerts_insert === false &&
      engineeringGrants.rows[0].api_alerts_update === false &&
      engineeringGrants.rows[0].api_alerts_delete === false &&
      engineeringGrants.rows[0].worker_alerts_select === true &&
      engineeringGrants.rows[0].worker_alerts_insert === true &&
      engineeringGrants.rows[0].worker_alerts_update === false &&
      engineeringGrants.rows[0].worker_alerts_delete === false &&
      engineeringGrants.rows[0].worker_alerts_status_update === true &&
      engineeringGrants.rows[0].worker_alerts_attempts_update === true &&
      engineeringGrants.rows[0].worker_alerts_title_update === false &&
      engineeringGrants.rows[0].worker_alerts_body_update === false &&
      engineeringGrants.rows[0].readonly_alerts_select === false &&
      engineeringGrants.rows[0].api_release_select === true &&
      engineeringGrants.rows[0].api_release_insert === false &&
      engineeringGrants.rows[0].api_release_update === false &&
      engineeringGrants.rows[0].api_release_delete === false &&
      engineeringGrants.rows[0].worker_release_select === false &&
      engineeringGrants.rows[0].worker_release_insert === true &&
      engineeringGrants.rows[0].worker_release_update === false &&
      engineeringGrants.rows[0].worker_release_delete === false &&
      engineeringGrants.rows[0].readonly_release_select === false &&
      engineeringGrants.rows[0].public_guard_exec === false &&
      engineeringGrants.rows[0].api_guard_exec === false &&
      engineeringGrants.rows[0].worker_guard_exec === false &&
      engineeringGrants.rows[0].public_truncate_exec === false &&
      engineeringGrants.rows[0].api_truncate_exec === false &&
      engineeringGrants.rows[0].worker_truncate_exec === false &&
      engineeringGrants.rows[0].public_append_exec === false &&
      engineeringGrants.rows[0].api_append_exec === false &&
      engineeringGrants.rows[0].worker_append_exec === true &&
      engineeringGrants.rows[0].readonly_append_exec === false &&
      engineeringGrants.rows[0].public_request_exec === false &&
      engineeringGrants.rows[0].api_request_exec === true &&
      engineeringGrants.rows[0].worker_request_exec === false &&
      engineeringGrants.rows[0].worker_decide_exec === false &&
      engineeringGrants.rows[0].api_decide_exec === true &&
      engineeringGrants.rows[0].public_get_decision_exec === false &&
      engineeringGrants.rows[0].public_list_decisions_exec === false &&
      engineeringGrants.rows[0].public_helper_exec === false &&
      engineeringGrants.rows[0].api_helper_exec === false &&
      engineeringGrants.rows[0].worker_helper_exec === false &&
      engineeringGrants.rows[0].public_decide_approval_exec === false &&
      engineeringGrants.rows[0].api_decide_approval_exec === true,
    "engineering function and table grants stay least-privilege",
  )

  const releaseOne = "a".repeat(40)
  const releaseTwo = "c".repeat(40)
  const sbomDigest = "b".repeat(64)
  const firstComponents = JSON.stringify([
    {
      key: "npm:example",
      name: "example",
      version: "1.0.0",
      ecosystem: "npm",
      category: "library",
    },
    {
      key: "npm:example",
      name: "example",
      version: "2.0.0",
      ecosystem: "npm",
      category: "library",
    },
    { key: "npm:other", name: "other", version: "1.0.0", ecosystem: "npm", category: "library" },
  ])
  const secondComponents = JSON.stringify([
    {
      key: "npm:example",
      name: "example",
      version: "2.0.0",
      ecosystem: "npm",
      category: "framework",
    },
  ])
  async function expectEngineeringDbError(sql, params, expectedCode, label, expectedMessage) {
    await testClient.query("savepoint expected_engineering_error")
    let failure
    try {
      await testClient.query(sql, params)
    } catch (error) {
      failure = error
    }
    if (failure) {
      await testClient.query("rollback to savepoint expected_engineering_error")
    } else {
      await testClient.query("release savepoint expected_engineering_error")
    }
    assert(
      failure?.code === expectedCode &&
        (expectedMessage === undefined || String(failure?.message).includes(expectedMessage)),
      `${label}: expected SQLSTATE ${expectedCode}${
        expectedMessage ? ` containing ${expectedMessage}` : ""
      }, got ${failure?.code ?? "no error"} (${failure?.message ?? "no message"})`,
    )
  }
  await testClient.query("begin")
  try {
    await expectEngineeringDbError(
      `insert into engineering.telegram_alerts (alert_type, dedupe_key, title, body)
       values ('update', repeat('k', 301), 'title', 'body')`,
      [],
      "23514",
      "telegram alert dedupe key is bounded to 300 characters",
      "telegram_alerts_dedupe_key_check",
    )
    await expectEngineeringDbError(
      `insert into engineering.telegram_alerts (alert_type, dedupe_key, title, body)
       values ('update', 'test:title', repeat('t', 201), 'body')`,
      [],
      "23514",
      "telegram alert title is bounded",
      "telegram_alerts_title_check",
    )
    await expectEngineeringDbError(
      `insert into engineering.telegram_alerts (alert_type, dedupe_key, title, body)
       values ('update', 'test:body', 'title', repeat('b', 3501))`,
      [],
      "23514",
      "telegram alert body is bounded",
      "telegram_alerts_body_check",
    )
    await expectEngineeringDbError(
      `insert into engineering.telegram_alerts (alert_type, dedupe_key, title, body, payload)
       values ('update', 'test:payload', 'title', 'body', '[]'::jsonb)`,
      [],
      "23514",
      "telegram alert payload must be a bounded object",
      "telegram_alerts_payload_check",
    )
    await expectEngineeringDbError(
      `insert into engineering.telegram_alerts (alert_type, dedupe_key, title, body, attempts)
       values ('update', 'test:attempts', 'title', 'body', 101)`,
      [],
      "23514",
      "telegram alert attempts are bounded",
      "telegram_alerts_attempts_check",
    )
    await expectEngineeringDbError(
      `insert into engineering.telegram_alerts (alert_type, dedupe_key, title, body, status)
       values ('not-a-type', 'test:type', 'title', 'body', 'pending')`,
      [],
      "23514",
      "telegram alert type is constrained",
      "telegram_alerts_alert_type_check",
    )
    await expectEngineeringDbError(
      `insert into engineering.telegram_alerts (alert_type, dedupe_key, title, body, status)
       values ('update', 'test:shape', 'title', 'body', 'sent')`,
      [],
      "23514",
      "telegram alert sent status requires sent_at and message id",
      "telegram_alerts_delivery_shape_check",
    )
    await testClient.query(
      `insert into engineering.telegram_alerts
         (alert_type, dedupe_key, title, body, status)
       values ('update', 'test:transition', 'title', 'body', 'held')`,
    )
    await expectEngineeringDbError(
      `update engineering.telegram_alerts
          set status = 'sent', sent_at = now(), telegram_message_id = '42'
        where dedupe_key = 'test:transition'`,
      [],
      "22023",
      "telegram alert transition guard prevents invalid transitions",
      "engineering_telegram_alert_transition_invalid",
    )

    const releaseEvidenceValid = {
      repository: "Oludammy2030/Hivorr",
      sha: releaseOne,
      environment: "staging",
      type: "staging_verification",
      sourceId: "run:123",
      fingerprint: "d".repeat(64),
    }
    const insertReleaseEvidenceSql = `insert into engineering.release_evidence
       (repository, release_sha, environment, evidence_type, source_id, fingerprint,
        status, title, summary, url, occurred_at, payload)
     values ($1, $2, $3, $4, $5, $6, 'success', 'Staging verification succeeded',
             'Staging deployment gate run succeeded.', $7, now(), '{}'::jsonb)`
    const releaseEvidenceParams = [
      releaseEvidenceValid.repository,
      releaseEvidenceValid.sha,
      releaseEvidenceValid.environment,
      releaseEvidenceValid.type,
      releaseEvidenceValid.sourceId,
      releaseEvidenceValid.fingerprint,
      "https://github.com/Oludammy2030/Hivorr/actions/runs/123",
    ]
    await expectEngineeringDbError(
      `insert into engineering.release_evidence
         (repository, release_sha, environment, evidence_type, source_id, fingerprint,
          status, title, occurred_at)
       values ('../..', $1, 'staging', 'staging_verification', 'run:1', $2, 'ok', 'title', now())`,
      [releaseEvidenceValid.sha, "1".repeat(64)],
      "23514",
      "release evidence repository rejects dot-segment traversal",
      "release_evidence_repository_check",
    )
    await expectEngineeringDbError(
      `insert into engineering.release_evidence
         (repository, release_sha, environment, evidence_type, source_id, fingerprint,
          status, title, occurred_at)
       values ('owner/repo.', $1, 'staging', 'staging_verification', 'run:1', $2, 'ok', 'title', now())`,
      [releaseEvidenceValid.sha, "1".repeat(64)],
      "23514",
      "release evidence repository rejects trailing dot segments",
      "release_evidence_repository_check",
    )
    await expectEngineeringDbError(
      `insert into engineering.release_evidence
         (repository, release_sha, environment, evidence_type, source_id, fingerprint,
          status, title, occurred_at)
       values ($1, 'not-a-sha', 'staging', 'staging_verification', 'run:1', $2, 'ok', 'title', now())`,
      [releaseEvidenceValid.repository, "2".repeat(64)],
      "23514",
      "release evidence requires a full 40-character lowercase commit SHA",
      "release_evidence_release_sha_check",
    )
    await expectEngineeringDbError(
      `insert into engineering.release_evidence
         (repository, release_sha, environment, evidence_type, source_id, fingerprint,
          status, title, occurred_at)
       values ($1, $2, 'development', 'staging_verification', 'run:1', $3, 'ok', 'title', now())`,
      [releaseEvidenceValid.repository, releaseEvidenceValid.sha, "3".repeat(64)],
      "23514",
      "release evidence environment is constrained to staging, production or release",
      "release_evidence_environment_check",
    )
    await expectEngineeringDbError(
      `insert into engineering.release_evidence
         (repository, release_sha, environment, evidence_type, source_id, fingerprint,
          status, title, occurred_at)
       values ($1, $2, 'production', 'staging_verification', 'run:1', $3, 'ok', 'title', now())`,
      [releaseEvidenceValid.repository, releaseEvidenceValid.sha, "3".repeat(64)],
      "23514",
      "release evidence type and environment must be consistent",
      "release_evidence_environment_consistency",
    )
    await expectEngineeringDbError(
      `insert into engineering.release_evidence
         (repository, release_sha, environment, evidence_type, source_id, fingerprint,
          status, title, occurred_at)
       values ($1, $2, 'staging', 'founder_approval', 'issue:1:comment:1', $3, 'pending', 'title', now())`,
      [releaseEvidenceValid.repository, releaseEvidenceValid.sha, "3".repeat(64)],
      "23514",
      "founder approval evidence must be consistent with its release environment and status",
      "release_evidence_environment_consistency",
    )
    await expectEngineeringDbError(
      `insert into engineering.release_evidence
         (repository, release_sha, environment, evidence_type, source_id, fingerprint,
          status, title, occurred_at)
       values ($1, $2, 'release', 'founder_approval', 'issue:1:comment:1', $3, 'pending', 'title', now())`,
      [releaseEvidenceValid.repository, releaseEvidenceValid.sha, "3".repeat(64)],
      "23514",
      "founder approval evidence status must be approved",
      "release_evidence_founder_status_check",
    )
    await expectEngineeringDbError(
      `insert into engineering.release_evidence
         (repository, release_sha, environment, evidence_type, source_id, fingerprint,
          status, title, occurred_at)
       values ($1, $2, 'staging', 'other_evidence', 'run:1', $3, 'ok', 'title', now())`,
      [releaseEvidenceValid.repository, releaseEvidenceValid.sha, "4".repeat(64)],
      "23514",
      "release evidence type is constrained",
    )
    await expectEngineeringDbError(
      `insert into engineering.release_evidence
         (repository, release_sha, environment, evidence_type, source_id, fingerprint,
          status, title, url, occurred_at)
       values ($1, $2, 'staging', 'staging_verification', 'run:1', $3, 'ok', 'title',
               'http://example.test/not-github', now())`,
      [releaseEvidenceValid.repository, releaseEvidenceValid.sha, "5".repeat(64)],
      "23514",
      "release evidence URL must be a bounded GitHub URL",
      "release_evidence_url_check",
    )
    await expectEngineeringDbError(
      `insert into engineering.release_evidence
         (repository, release_sha, environment, evidence_type, source_id, fingerprint,
          status, title, url, occurred_at)
       values ($1, $2, 'staging', 'staging_verification', 'run:1', $3, 'ok', 'title',
               'https://github.com/' || repeat('u', 490), now())`,
      [releaseEvidenceValid.repository, releaseEvidenceValid.sha, "5".repeat(64)],
      "23514",
      "release evidence URL is bounded to 500 characters",
      "release_evidence_url_check",
    )
    await expectEngineeringDbError(
      `insert into engineering.release_evidence
         (repository, release_sha, environment, evidence_type, source_id, fingerprint,
          status, title, payload, occurred_at)
       values ($1, $2, 'staging', 'staging_verification', 'run:1', $3, 'ok', 'title',
               '[]'::jsonb, now())`,
      [releaseEvidenceValid.repository, releaseEvidenceValid.sha, "6".repeat(64)],
      "23514",
      "release evidence payload must be a bounded JSON object",
      "release_evidence_payload_check",
    )
    await expectEngineeringDbError(
      `insert into engineering.release_evidence
         (repository, release_sha, environment, evidence_type, source_id, fingerprint,
          status, title, payload, occurred_at)
       values ($1, $2, 'staging', 'staging_verification', 'run:1', $3, 'ok', 'title',
               jsonb_build_object('blob', repeat('x', 16385)), now())`,
      [releaseEvidenceValid.repository, releaseEvidenceValid.sha, "6".repeat(64)],
      "23514",
      "release evidence payload object is limited to 16 KB",
      "release_evidence_payload_check",
    )
    await expectEngineeringDbError(
      `insert into engineering.release_evidence
         (repository, release_sha, environment, evidence_type, source_id, fingerprint,
          status, title, occurred_at)
       values ($1, $2, 'staging', 'staging_verification', 'run:1', $3, 'ok', repeat('t', 201), now())`,
      [releaseEvidenceValid.repository, releaseEvidenceValid.sha, "7".repeat(64)],
      "23514",
      "release evidence title is bounded",
      "release_evidence_title_check",
    )
    await expectEngineeringDbError(
      `insert into engineering.release_evidence
         (repository, release_sha, environment, evidence_type, source_id, fingerprint,
          status, title, summary, occurred_at)
       values ($1, $2, 'staging', 'staging_verification', 'run:1', $3, 'ok', 'title', repeat('s', 1001), now())`,
      [releaseEvidenceValid.repository, releaseEvidenceValid.sha, "7".repeat(64)],
      "23514",
      "release evidence summary is bounded",
      "release_evidence_summary_check",
    )
    await expectEngineeringDbError(
      `insert into engineering.release_evidence
         (repository, release_sha, environment, evidence_type, source_id, fingerprint,
          status, title, occurred_at)
       values ($1, $2, 'staging', 'staging_verification', '', $3, 'ok', 'title', now())`,
      [releaseEvidenceValid.repository, releaseEvidenceValid.sha, "7".repeat(64)],
      "23514",
      "release evidence source id must be non-empty and bounded",
      "release_evidence_source_id_check",
    )
    await expectEngineeringDbError(
      `insert into engineering.release_evidence
         (repository, release_sha, environment, evidence_type, source_id, fingerprint,
          status, title, occurred_at)
       values ($1, $2, 'staging', 'staging_verification', repeat('i', 201), $3, 'ok', 'title', now())`,
      [releaseEvidenceValid.repository, releaseEvidenceValid.sha, "7".repeat(64)],
      "23514",
      "release evidence source id is limited to 200 characters",
      "release_evidence_source_id_check",
    )
    await expectEngineeringDbError(
      `insert into engineering.release_evidence
         (repository, release_sha, environment, evidence_type, source_id, fingerprint,
          status, title, occurred_at)
       values ($1, $2, 'staging', 'staging_verification', 'run:1', 'not-a-fingerprint', 'ok', 'title', now())`,
      [releaseEvidenceValid.repository, releaseEvidenceValid.sha],
      "23514",
      "release evidence fingerprint is a 64-character lowercase hex digest",
      "release_evidence_fingerprint_check",
    )
    await expectEngineeringDbError(
      `insert into engineering.release_evidence
         (repository, release_sha, environment, evidence_type, source_id, fingerprint,
          status, title, occurred_at)
       values ($1, $2, 'staging', 'staging_verification', 'run:1', $3, repeat('x', 81), 'title', now())`,
      [releaseEvidenceValid.repository, releaseEvidenceValid.sha, "7".repeat(64)],
      "23514",
      "release evidence status is bounded",
      "release_evidence_status_check",
    )

    await testClient.query("set local role hivorr_worker")
    const appendBatch = JSON.stringify([
      {
        repository: releaseEvidenceValid.repository,
        release_sha: releaseOne,
        environment: "release",
        evidence_type: "release_candidate",
        source_id: "issue:99",
        fingerprint: "8".repeat(64),
        status: "open",
        title: "Release issue #99",
        summary: "",
        url: null,
        occurred_at: "2026-12-28T00:00:00.000Z",
        payload: {},
      },
    ])
    const appendOne = await testClient.query(
      "select engineering.append_release_evidence($1::jsonb) as inserted",
      [appendBatch],
    )
    const appendDuplicate = await testClient.query(
      "select engineering.append_release_evidence($1::jsonb) as inserted",
      [appendBatch],
    )
    await expectEngineeringDbError(
      "select engineering.append_release_evidence(null)",
      [],
      "22023",
      "append function rejects null batch",
      "engineering_release_evidence_batch_invalid",
    )
    await expectEngineeringDbError(
      "select engineering.append_release_evidence('{}'::jsonb)",
      [],
      "22023",
      "append function rejects non-array batch",
      "engineering_release_evidence_batch_invalid",
    )
    const oversizedBatch = JSON.stringify(
      Array.from({ length: 201 }, (_, index) => ({
        repository: releaseEvidenceValid.repository,
        release_sha: releaseOne,
        environment: "release",
        evidence_type: "release_candidate",
        source_id: `issue:${index + 1000}`,
        fingerprint: "9".repeat(64),
        status: "open",
        title: "Batch bound",
        summary: "",
        url: null,
        occurred_at: "2026-12-28T00:00:00.000Z",
        payload: {},
      })),
    )
    await expectEngineeringDbError(
      "select engineering.append_release_evidence($1::jsonb)",
      [oversizedBatch],
      "22023",
      "append function bounds batches to 200 records",
      "engineering_release_evidence_batch_too_large",
    )
    const insertedEvidence = await testClient.query(insertReleaseEvidenceSql, releaseEvidenceParams)
    await testClient.query("reset role")
    assert(
      appendOne.rows[0]?.inserted === 1 && appendDuplicate.rows[0]?.inserted === 0,
      "bounded append function inserts new evidence and ignores duplicate dedupe tuples",
    )
    assert(insertedEvidence.rowCount === 1, "worker role can append release evidence")
    const evidenceIdRow = await testClient.query(
      "select id from engineering.release_evidence where source_id = 'run:123'",
    )
    const evidenceId = evidenceIdRow.rows[0].id
    await expectEngineeringDbError(
      insertReleaseEvidenceSql,
      releaseEvidenceParams,
      "23505",
      "duplicate release evidence dedupe tuple is rejected",
      "release_evidence_dedupe_key",
    )
    await expectEngineeringDbError(
      "update engineering.release_evidence set status = 'changed' where id = $1",
      [evidenceId],
      "42501",
      "release evidence rows are immutable against updates",
      "append-only",
    )
    await expectEngineeringDbError(
      "delete from engineering.release_evidence where id = $1",
      [evidenceId],
      "42501",
      "release evidence rows are immutable against deletes",
      "append-only",
    )
    await expectEngineeringDbError(
      "truncate engineering.release_evidence",
      [],
      "P0001",
      "release evidence cannot be truncated",
      "append-only",
    )

    await testClient.query("set local role hivorr_worker")
    const firstImport = await testClient.query(
      `select import_id, component_count
         from engineering.import_sbom('staging', $1, 'test:sbom', 'cyclonedx-json', '1.6', $2, 'test-worker', $3::jsonb)`,
      [releaseOne, sbomDigest, firstComponents],
    )
    const repeatImport = await testClient.query(
      `select import_id, component_count
         from engineering.import_sbom('staging', $1, 'test:sbom', 'cyclonedx-json', '1.6', $2, 'test-worker-renamed', $3::jsonb)`,
      [releaseOne, sbomDigest, firstComponents],
    )
    await testClient.query("reset role")
    assert(
      firstImport.rows[0]?.component_count === 3,
      "multi-version SBOM import records all observations",
    )
    assert(
      repeatImport.rows[0]?.import_id === firstImport.rows[0]?.import_id &&
        repeatImport.rows[0]?.component_count === 3,
      "repeated identical SBOM import is idempotent",
    )
    const afterRepeat = await testClient.query(
      `select
         (select count(*)::int from engineering.components) as components,
         (select count(*)::int from engineering.installations where is_current) as current_rows,
         (select count(*)::int from engineering.sbom_imports) as imports,
         (select imported_by from engineering.sbom_imports where release_sha = $1) as imported_by`,
      [releaseOne],
    )
    assert(
      afterRepeat.rows[0].components === 2 &&
        afterRepeat.rows[0].current_rows === 3 &&
        afterRepeat.rows[0].imports === 1 &&
        afterRepeat.rows[0].imported_by === "test-worker",
      "idempotent import keeps two components, three current versions, one import row and original importer provenance",
    )
    const oldSeen = await testClient.query(
      `select i.last_seen_at
         from engineering.installations i
         join engineering.components c on c.id = i.component_id
        where c.component_key = 'npm:example' and i.version = '1.0.0' and i.environment = 'staging'`,
    )
    const exampleId = await testClient.query(
      "select id from engineering.components where component_key = 'npm:example'",
    )
    const advisoryRow = await testClient.query(
      `insert into engineering.advisories (source, advisory_id, summary, severity)
       values ('osv', 'GHSA-test-old', 'Old-version advisory', 'high')
       returning id`,
    )
    await testClient.query(
      `insert into engineering.component_advisories (component_id, advisory_id, installed_version)
       values ($1, $2, '1.0.0')`,
      [exampleId.rows[0].id, advisoryRow.rows[0].id],
    )

    await testClient.query("set local role hivorr_worker")
    const secondImport = await testClient.query(
      `select import_id, component_count
         from engineering.import_sbom('staging', $1, 'test:sbom', 'cyclonedx-json', '1.7', $2, 'test-worker-2', $3::jsonb)`,
      [releaseTwo, sbomDigest, secondComponents],
    )
    await testClient.query("reset role")
    assert(
      secondImport.rows[0]?.component_count === 1,
      "second release import records one component",
    )
    const afterSecond = await testClient.query(
      `select
         (select count(*)::int from engineering.installations where is_current) as current_rows,
         (select count(*)::int from engineering.sbom_imports) as imports,
         (select count(*)::int from engineering.component_advisories) as stale_advisories,
         (select component_count from engineering.sbom_imports where release_sha = $1) as first_count,
         (select category from engineering.components where component_key = 'npm:example') as category`,
      [releaseOne],
    )
    assert(
      afterSecond.rows[0].current_rows === 1 &&
        afterSecond.rows[0].imports === 2 &&
        afterSecond.rows[0].stale_advisories === 1 &&
        afterSecond.rows[0].first_count === 3 &&
        afterSecond.rows[0].category === "framework",
      "new release creates distinct provenance, deactivates old versions and retains historical advisory observations",
    )
    const retainedCurrentView = await testClient.query(
      `select count(*)::int as count
         from engineering.component_advisories ca
         join engineering.installations i
           on i.component_id = ca.component_id
          and i.version = ca.installed_version
          and i.is_current
        where ca.component_id = $1
          and ca.installed_version = '1.0.0'`,
      [exampleId.rows[0].id],
    )
    assert(
      retainedCurrentView.rows[0].count === 0,
      "retained historical advisory matches are excluded from current-installation views",
    )
    const oldSeenAfter = await testClient.query(
      `select i.last_seen_at, i.is_current
         from engineering.installations i
         join engineering.components c on c.id = i.component_id
        where c.component_key = 'npm:example' and i.version = '1.0.0' and i.environment = 'staging'`,
    )
    assert(
      oldSeenAfter.rows[0].is_current === false &&
        new Date(oldSeenAfter.rows[0].last_seen_at).getTime() ===
          new Date(oldSeen.rows[0].last_seen_at).getTime(),
      "deactivation preserves the previous last_seen_at observation time",
    )

    await testClient.query("set local role hivorr_worker")
    const productionImport = await testClient.query(
      `select import_id, component_count
         from engineering.import_sbom('production', $1, 'test:sbom', 'cyclonedx-json', '1.7', $2, 'test-worker-prod', $3::jsonb)`,
      [releaseTwo, sbomDigest, secondComponents],
    )
    assert(
      productionImport.rows[0]?.component_count === 1,
      "production import records the same version",
    )
    const currentAdvisory = await testClient.query(
      `insert into engineering.advisories (source, advisory_id, summary, severity)
       values ('osv', 'GHSA-test-current', 'Current-version advisory', 'high')
       returning id`,
    )
    await testClient.query(
      `insert into engineering.component_advisories (component_id, advisory_id, installed_version)
       values ($1, $2, '2.0.0')`,
      [exampleId.rows[0].id, currentAdvisory.rows[0].id],
    )
    await testClient.query("reset role")
    const multiEnvironmentSummary = await testClient.query(
      `select
         (select count(distinct ca.id)::int
            from engineering.component_advisories ca
            join engineering.installations i
              on i.component_id = ca.component_id
             and i.version = ca.installed_version
             and i.is_current) as advisory_total,
         (select count(distinct ca.id)::int
            from engineering.component_advisories ca
            join engineering.advisories a on a.id = ca.advisory_id
            join engineering.installations i
              on i.component_id = ca.component_id
             and i.version = ca.installed_version
             and i.is_current
           where a.withdrawn_at is null
             and a.severity in ('critical', 'high')) as critical_or_high,
         (select count(distinct ca.component_id)::int
            from engineering.component_advisories ca
            join engineering.advisories a on a.id = ca.advisory_id
            join engineering.installations i
              on i.component_id = ca.component_id
             and i.version = ca.installed_version
             and i.is_current
           where a.withdrawn_at is null) as components_with_advisories`,
    )
    assert(
      multiEnvironmentSummary.rows[0].advisory_total === 1 &&
        multiEnvironmentSummary.rows[0].critical_or_high === 1 &&
        multiEnvironmentSummary.rows[0].components_with_advisories === 1,
      "overview advisory summary counts each match once when the same version is current in two environments",
    )

    await testClient.query(
      `insert into engineering.advisories (source, advisory_id, summary, severity)
       values ('osv', 'GHSA-test-unlinked', 'Unlinked advisory', 'high')`,
    )
    const withdrawnAdvisory = await testClient.query(
      `insert into engineering.advisories (source, advisory_id, summary, severity, withdrawn_at)
       values ('osv', 'GHSA-test-withdrawn', 'Withdrawn advisory', 'high', now())
       returning id`,
    )
    await testClient.query(
      `insert into engineering.component_advisories (component_id, advisory_id, installed_version)
       values ($1, $2, '2.0.0')`,
      [exampleId.rows[0].id, withdrawnAdvisory.rows[0].id],
    )
    const matchWithdrawnAdvisory = await testClient.query(
      `insert into engineering.advisories (source, advisory_id, summary, severity)
       values ('osv', 'GHSA-test-match-withdrawn', 'Match-withdrawn advisory', 'high')
       returning id`,
    )
    await testClient.query(
      `insert into engineering.component_advisories
         (component_id, advisory_id, installed_version, match_status)
       values ($1, $2, '2.0.0', 'withdrawn')`,
      [exampleId.rows[0].id, matchWithdrawnAdvisory.rows[0].id],
    )
    const matchUnknownAdvisory = await testClient.query(
      `insert into engineering.advisories (source, advisory_id, summary, severity)
       values ('osv', 'GHSA-test-match-unknown', 'Match-unknown advisory', 'high')
       returning id`,
    )
    await testClient.query(
      `insert into engineering.component_advisories
         (component_id, advisory_id, installed_version, match_status)
       values ($1, $2, '2.0.0', 'unknown')`,
      [exampleId.rows[0].id, matchUnknownAdvisory.rows[0].id],
    )
    await testClient.query(
      `insert into engineering.releases
         (component_id, source, version, channel, is_latest, release_url, notes_url)
       values ($1, 'npm_registry', '2.9.0', 'stable', true,
               'https://www.npmjs.com/package/example/v/2.9.0', null)`,
      [exampleId.rows[0].id],
    )

    const decisionApprover = await testClient.query(
      "insert into identity.users (account_id, email, display_name) values ($1, 'decision-approver@example.test', 'Decision Approver') returning id",
      [snapshotAccount.rows[0].id],
    )
    const decisionApproverId = decisionApprover.rows[0].id
    await testClient.query(
      `insert into admin.permission_grants (user_id, permission_key, scope_type)
       values ($1, 'admin.engineering.read', 'platform'),
              ($1, 'admin.engineering.decide', 'platform'),
              ($1, 'admin.approval.read', 'platform'),
              ($1, 'admin.approval.decide', 'platform')`,
      [decisionApproverId],
    )
    const approvalOnlyApprover = await testClient.query(
      "insert into identity.users (account_id, email, display_name) values ($1, 'approval-only@example.test', 'Approval Only') returning id",
      [snapshotAccount.rows[0].id],
    )
    const approvalOnlyApproverId = approvalOnlyApprover.rows[0].id
    await testClient.query(
      `insert into admin.permission_grants (user_id, permission_key, scope_type)
       values ($1, 'admin.approval.read', 'platform'),
              ($1, 'admin.approval.decide', 'platform')`,
      [approvalOnlyApproverId],
    )
    const engineeringOnlyApprover = await testClient.query(
      "insert into identity.users (account_id, email, display_name) values ($1, 'engineering-only@example.test', 'Engineering Only') returning id",
      [snapshotAccount.rows[0].id],
    )
    const engineeringOnlyApproverId = engineeringOnlyApprover.rows[0].id
    await testClient.query(
      `insert into admin.permission_grants (user_id, permission_key, scope_type)
       values ($1, 'admin.engineering.decide', 'platform')`,
      [engineeringOnlyApproverId],
    )
    const blindApprover = await testClient.query(
      "insert into identity.users (account_id, email, display_name) values ($1, 'blind-approver@example.test', 'Blind Approver') returning id",
      [snapshotAccount.rows[0].id],
    )
    const blindApproverId = blindApprover.rows[0].id
    await testClient.query(
      `insert into admin.permission_grants (user_id, permission_key, scope_type)
       values ($1, 'admin.approval.read', 'platform'),
              ($1, 'admin.approval.decide', 'platform'),
              ($1, 'admin.engineering.decide', 'platform')`,
      [blindApproverId],
    )

    await testClient.query("savepoint helper_exec_negative")
    await testClient.query("set local role hivorr_api")
    let helperCallDenied = false
    try {
      await testClient.query(
        `select * from admin.create_engineering_approval_request(
           $1, 'engineering.update_decision', $2, 'API must not call the helper directly'
         )`,
        [actorId, exampleId.rows[0].id],
      )
    } catch (error) {
      helperCallDenied = error?.code === "42501"
    }
    await testClient.query("rollback to savepoint helper_exec_negative")
    await testClient.query("reset role")
    assert(helperCallDenied, "the API role cannot call the owner-only approval helper directly")

    await expectEngineeringDbError(
      `select * from engineering.request_decision(
         $1, 'engineering.risk_acceptance', $2, '2.0.0', null,
         'GHSA-test-current', 'Outsider should not request decisions'
       )`,
      [outsider.rows[0].id, exampleId.rows[0].id],
      "42501",
      "unauthorised actor cannot request an engineering decision",
    )
    await expectEngineeringDbError(
      `select * from engineering.request_decision(
         $1, 'engineering.update_decision', $2, '2.0.0', null,
         null, 'Update decision without a target version'
       )`,
      [actorId, exampleId.rows[0].id],
      "22023",
      "update decision requires a target version",
    )
    await expectEngineeringDbError(
      `select * from engineering.request_decision(
         $1, 'engineering.risk_acceptance', $2, '2.0.0', null,
         null, 'Risk acceptance without an advisory'
       )`,
      [actorId, exampleId.rows[0].id],
      "22023",
      "risk acceptance requires an advisory",
    )
    await expectEngineeringDbError(
      `select * from engineering.request_decision(
         $1, 'engineering.update_decision', $2, '2.0.0', '2.1.0',
         'GHSA-test-current', 'Update decision with a forbidden advisory'
       )`,
      [actorId, exampleId.rows[0].id],
      "22023",
      "an update decision refuses an advisory code",
      "engineering_decision_advisory_not_allowed",
    )
    await expectEngineeringDbError(
      `select * from engineering.request_decision(
         $1, 'engineering.risk_acceptance', $2, '2.0.0', '2.1.0',
         'GHSA-test-current', 'Risk acceptance with a forbidden target version'
       )`,
      [actorId, exampleId.rows[0].id],
      "22023",
      "risk acceptance refuses a target version",
    )
    await expectEngineeringDbError(
      `select * from engineering.request_decision(
         $1, 'engineering.risk_acceptance', $2, '1.0.0', null,
         'GHSA-test-old', 'Old version must not be accepted'
       )`,
      [actorId, exampleId.rows[0].id],
      "22023",
      "a historical installed version is refused",
    )
    await expectEngineeringDbError(
      `select * from engineering.request_decision(
         $1, 'engineering.risk_acceptance', $2, '2.0.0', null,
         'GHSA-missing-advisory', 'Unknown advisory must be refused'
       )`,
      [actorId, exampleId.rows[0].id],
      "P0002",
      "an unknown advisory is refused as not found",
    )
    await expectEngineeringDbError(
      `select * from engineering.request_decision(
         $1, 'engineering.risk_acceptance', $2, '2.0.0', null,
         'GHSA-test-unlinked', 'Unlinked advisory must be refused'
       )`,
      [actorId, exampleId.rows[0].id],
      "22023",
      "an advisory not linked to the component and installed version is refused",
    )
    await expectEngineeringDbError(
      `select * from engineering.request_decision(
         $1, 'engineering.risk_acceptance', $2, '2.0.0', null,
         'GHSA-test-withdrawn', 'Withdrawn advisory must be refused'
       )`,
      [actorId, exampleId.rows[0].id],
      "22023",
      "a withdrawn advisory is refused for risk acceptance",
      "engineering_decision_advisory_withdrawn",
    )
    await expectEngineeringDbError(
      `select * from engineering.request_decision(
         $1, 'engineering.risk_acceptance', $2, '2.0.0', null,
         'GHSA-test-match-withdrawn', 'Withdrawn advisory match must be refused'
       )`,
      [actorId, exampleId.rows[0].id],
      "22023",
      "a withdrawn advisory match is refused for risk acceptance",
      "engineering_decision_advisory_withdrawn",
    )
    await expectEngineeringDbError(
      `select * from engineering.request_decision(
         $1, 'engineering.risk_acceptance', $2, '2.0.0', null,
         'GHSA-test-match-unknown', 'Unknown advisory match must be refused'
       )`,
      [actorId, exampleId.rows[0].id],
      "22023",
      "an unknown advisory match is refused for risk acceptance",
      "engineering_decision_advisory_match_unknown",
    )
    await expectEngineeringDbError(
      `select * from engineering.request_decision(
         $1, 'engineering.risk_acceptance', '00000000-0000-7000-8000-000000000999', '2.0.0', null,
         'GHSA-test-current', 'Missing component must be refused'
       )`,
      [actorId],
      "P0002",
      "a missing component is refused as not found",
      "engineering_decision_component_not_found",
    )
    await expectEngineeringDbError(
      `select * from admin.create_engineering_approval_request(
         $1, 'engineering.update_decision', '00000000-0000-7000-8000-000000000999',
         'Owner helper must refuse a missing component'
       )`,
      [actorId],
      "P0002",
      "the owner-only approval helper validates component existence",
      "engineering_decision_component_not_found",
    )
    await expectEngineeringDbError(
      `select * from engineering.request_decision(
         $1, 'engineering.risk_acceptance', $2, '2.0.0', null,
         'GHSA-test-current', 'no'
       )`,
      [actorId, exampleId.rows[0].id],
      "22023",
      "a rationale shorter than five characters is refused",
    )
    await expectEngineeringDbError(
      `select * from engineering.request_decision(
         $1, 'engineering.delete_everything', $2, '2.0.0', '2.1.0', null,
         'Unsupported engineering action'
       )`,
      [actorId, exampleId.rows[0].id],
      "22023",
      "unsupported engineering decision actions are refused",
    )

    const decisionRequest = await testClient.query(
      `select * from engineering.request_decision(
         $1, 'engineering.risk_acceptance', $2, '2.0.0', null,
         'GHSA-test-current', 'Temporary risk acceptance for staging review'
       )`,
      [actorId, exampleId.rows[0].id],
    )
    const requestedDecision = decisionRequest.rows[0]
    assert(
      requestedDecision?.status === "pending" &&
        requestedDecision?.reference?.startsWith("APR-") &&
        requestedDecision?.evidence?.component?.name === "example" &&
        requestedDecision?.evidence?.installed?.version === "2.0.0" &&
        Array.isArray(requestedDecision?.evidence?.installed?.environments) &&
        requestedDecision.evidence.installed.environments.includes("production") &&
        requestedDecision.evidence.installed.environments.includes("staging") &&
        requestedDecision?.evidence?.latestRelease?.version === "2.9.0" &&
        requestedDecision?.evidence?.latestRelease?.channel === "stable" &&
        requestedDecision?.evidence?.advisory?.id === "GHSA-test-current" &&
        requestedDecision?.requester_name === "Snapshot Actor" &&
        requestedDecision?.requester_email === "snapshot@example.test",
      "engineering decision request captures environments, latest release, advisory and requester snapshots",
    )
    await expectEngineeringDbError(
      `select * from engineering.request_decision(
         $1, 'engineering.risk_acceptance', $2, '2.0.0', null,
         'GHSA-test-current', 'Duplicate pending risk acceptance must be refused'
       )`,
      [actorId, exampleId.rows[0].id],
      "23505",
      "a duplicate pending risk acceptance is refused",
      "engineering_decision_pending",
    )
    const nonEngineeringRequest = await testClient.query(
      `insert into admin.approval_requests
         (reference, action_type, target_type, target_id, risk_level,
          requester_user_id, reason)
       values ('APR-NONENG-TEST', 'case.decision', 'case',
               '00000000-0000-7000-8000-000000000123', 'high', $1,
               'Non-engineering request must not pass through engineering decide')
       returning id`,
      [actorId],
    )
    await expectEngineeringDbError(
      "select * from engineering.decide_decision($1, $2, 'approve', 'Unauthorised non-engineering attempt')",
      [outsider.rows[0].id, nonEngineeringRequest.rows[0].id],
      "42501",
      "base approval permission is checked before engineering action scoping",
    )
    await expectEngineeringDbError(
      "select * from engineering.decide_decision($1, $2, 'approve', 'Non-engineering requests must be refused')",
      [decisionApproverId, nonEngineeringRequest.rows[0].id],
      "22023",
      "decide_decision refuses non-engineering approval requests",
      "engineering_decision_action_unsupported",
    )
    await expectEngineeringDbError(
      "select * from engineering.decide_decision($1, '00000000-0000-7000-8000-000000000998', 'approve', 'Absent request must be refused')",
      [decisionApproverId],
      "P0002",
      "decide_decision returns not found for an absent approval request",
      "approval_not_found",
    )
    await expectEngineeringDbError(
      "select * from engineering.decide_decision($1, $2, 'approve', 'Self approval attempt')",
      [actorId, requestedDecision.approval_request_id],
      "42501",
      "requester cannot approve their own engineering decision",
    )
    await expectEngineeringDbError(
      "select * from engineering.decide_decision($1, $2, 'reject', 'Self rejection attempt')",
      [actorId, requestedDecision.approval_request_id],
      "42501",
      "requester cannot reject their own engineering decision",
    )
    await expectEngineeringDbError(
      "select * from engineering.decide_decision($1, $2, 'approve', 'Approval without engineering authority')",
      [approvalOnlyApproverId, requestedDecision.approval_request_id],
      "42501",
      "approval requires admin.engineering.decide",
    )
    await expectEngineeringDbError(
      "select * from engineering.decide_decision($1, $2, 'reject', 'Rejection without engineering authority')",
      [approvalOnlyApproverId, requestedDecision.approval_request_id],
      "42501",
      "rejection requires admin.engineering.decide",
    )
    await expectEngineeringDbError(
      "select * from engineering.decide_decision($1, $2, 'approve', 'no')",
      [approvalOnlyApproverId, requestedDecision.approval_request_id],
      "42501",
      "authorization precedes reason validation on the approve path",
    )
    await expectEngineeringDbError(
      "select * from engineering.decide_decision($1, $2, 'reject', 'no')",
      [approvalOnlyApproverId, requestedDecision.approval_request_id],
      "42501",
      "authorization precedes reason validation on the reject path",
    )
    await expectEngineeringDbError(
      "select * from engineering.decide_decision($1, $2, 'approve', 'Engineering authority without approval permission')",
      [engineeringOnlyApproverId, requestedDecision.approval_request_id],
      "42501",
      "approval requires admin.approval.decide even with engineering decision permission",
    )
    await expectEngineeringDbError(
      "select * from engineering.decide_decision($1, $2, 'reject', 'Engineering authority without approval permission')",
      [engineeringOnlyApproverId, requestedDecision.approval_request_id],
      "42501",
      "rejection requires admin.approval.decide even with engineering decision permission",
    )
    const decidedDecision = await testClient.query(
      "select * from engineering.decide_decision($1, $2, 'approve', 'Reviewed and accepted for staging only')",
      [decisionApproverId, requestedDecision.approval_request_id],
    )
    assert(
      decidedDecision.rows[0]?.status === "approved" &&
        decidedDecision.rows[0]?.decided_at &&
        decidedDecision.rows[0]?.decider_name === "Decision Approver" &&
        decidedDecision.rows[0]?.decision_reason === "Reviewed and accepted for staging only" &&
        decidedDecision.rows[0]?.requester_email === "snapshot@example.test" &&
        decidedDecision.rows[0]?.evidence?.advisory?.id === "GHSA-test-current",
      "a different authorised approver records the engineering decision with snapshots and evidence",
    )
    const approvedSync = await testClient.query(
      `select ar.status as request_status, s.status as step_status
         from admin.approval_requests ar
         join admin.approval_steps s on s.request_id = ar.id
        where ar.id = $1`,
      [requestedDecision.approval_request_id],
    )
    assert(
      approvedSync.rows[0]?.request_status === "approved" &&
        approvedSync.rows[0]?.step_status === "approved",
      "approving an engineering decision synchronises the approval request and step status",
    )
    await expectEngineeringDbError(
      "select * from engineering.get_decision($1, $2)",
      [outsider.rows[0].id, requestedDecision.approval_request_id],
      "42501",
      "decision read requires admin.engineering.read",
    )
    await expectEngineeringDbError(
      "select * from engineering.list_decisions($1)",
      [outsider.rows[0].id],
      "42501",
      "decision list requires admin.engineering.read",
    )
    const readDecision = await testClient.query("select * from engineering.get_decision($1, $2)", [
      actorId,
      requestedDecision.approval_request_id,
    ])
    assert(
      readDecision.rows[0]?.id === requestedDecision.id &&
        readDecision.rows[0]?.status === "approved" &&
        readDecision.rows[0]?.evidence?.component?.name === "example",
      "an authorised engineering reader receives the decision and evidence snapshot",
    )
    const decisionsList = await testClient.query("select * from engineering.list_decisions($1)", [
      actorId,
    ])
    assert(
      decisionsList.rows.some(
        (row) => row.id === requestedDecision.id && row.status === "approved",
      ),
      "engineering decision list returns the decided record",
    )

    const pendingUpdate = await testClient.query(
      `select * from engineering.request_decision(
         $1, 'engineering.update_decision', $2, '2.0.0', '2.1.0',
         null, 'Propose updating example to 2.1.0 for staging'
       )`,
      [actorId, exampleId.rows[0].id],
    )
    assert(
      pendingUpdate.rows[0]?.status === "pending" &&
        pendingUpdate.rows[0]?.action_type === "engineering.update_decision" &&
        pendingUpdate.rows[0]?.target_version === "2.1.0" &&
        pendingUpdate.rows[0]?.advisory_id === null,
      "an update decision request records its target version and pending status",
    )
    const pendingFirstList = await testClient.query(
      "select * from engineering.list_decisions($1)",
      [actorId],
    )
    assert(
      pendingFirstList.rows[0]?.id === pendingUpdate.rows[0].id &&
        pendingFirstList.rows[0]?.status === "pending" &&
        pendingFirstList.rows.length <= 200 &&
        pendingFirstList.rows.some(
          (row) => row.id === requestedDecision.id && row.status === "approved",
        ),
      "decision list is pending-first, bounded to 200 and includes approved history",
    )
    await expectEngineeringDbError(
      `select * from engineering.request_decision(
         $1, 'engineering.update_decision', $2, '2.0.0', '2.1.0',
         null, 'Duplicate pending update decision must be refused'
       )`,
      [actorId, exampleId.rows[0].id],
      "23505",
      "a duplicate pending decision for the same target is refused",
      "engineering_decision_pending",
    )
    const rejectedUpdate = await testClient.query(
      "select * from engineering.decide_decision($1, $2, 'reject', 'Rejected until staging rollout is scheduled')",
      [decisionApproverId, pendingUpdate.rows[0].approval_request_id],
    )
    const rejectedApproval = await testClient.query(
      `select ar.status as request_status, s.status as step_status
         from admin.approval_requests ar
         join admin.approval_steps s on s.request_id = ar.id
        where ar.id = $1`,
      [pendingUpdate.rows[0].approval_request_id],
    )
    assert(
      rejectedUpdate.rows[0]?.status === "rejected" &&
        rejectedUpdate.rows[0]?.decider_name === "Decision Approver" &&
        rejectedUpdate.rows[0]?.decision_reason === "Rejected until staging rollout is scheduled" &&
        rejectedUpdate.rows[0]?.evidence?.component?.name === "example" &&
        rejectedApproval.rows[0]?.request_status === "rejected" &&
        rejectedApproval.rows[0]?.step_status === "rejected",
      "rejecting an engineering decision synchronises the approval request, step, decider and evidence",
    )
    await expectEngineeringDbError(
      "select * from engineering.decide_decision($1, $2, 'approve', 'Already rejected decision must be refused')",
      [decisionApproverId, pendingUpdate.rows[0].approval_request_id],
      "23514",
      "an already-decided engineering request is refused",
    )
    const updateAgain = await testClient.query(
      `select * from engineering.request_decision(
         $1, 'engineering.update_decision', $2, '2.0.0', '2.1.0',
         null, 'Propose updating example to 2.1.0 after rejection'
       )`,
      [actorId, exampleId.rows[0].id],
    )
    assert(
      updateAgain.rows[0]?.status === "pending" &&
        updateAgain.rows[0]?.id !== pendingUpdate.rows[0].id,
      "a closed decision frees the target for a new pending request",
    )
    const blindDecidedUpdate = await testClient.query(
      "select * from engineering.decide_decision($1, $2, 'approve', 'Approved without engineering read authority')",
      [blindApproverId, updateAgain.rows[0].approval_request_id],
    )
    assert(
      blindDecidedUpdate.rows[0]?.status === "approved" &&
        blindDecidedUpdate.rows[0]?.decider_name === "Blind Approver" &&
        blindDecidedUpdate.rows[0]?.decision_reason ===
          "Approved without engineering read authority" &&
        blindDecidedUpdate.rows[0]?.evidence?.installed?.version === "2.0.0",
      "an approver holding approval and engineering decision permissions succeeds without engineering read",
    )
    await expectEngineeringDbError(
      "select * from engineering.list_decisions($1)",
      [blindApproverId],
      "42501",
      "a decision approver still needs engineering read to list decisions",
    )
    await expectEngineeringDbError(
      "select * from engineering.decide_decision($1, $2, 'approve', 'Second decision must be refused')",
      [decisionApproverId, updateAgain.rows[0].approval_request_id],
      "23514",
      "a previously approved engineering decision cannot be decided again",
    )

    await expectEngineeringDbError(
      "update engineering.decisions set evidence = '{}'::jsonb where id = $1",
      [requestedDecision.id],
      "22023",
      "the database trigger prevents mutating captured evidence",
    )
    await expectEngineeringDbError(
      "update engineering.decisions set decider_name = decider_name where id = $1",
      [requestedDecision.id],
      "23514",
      "the database trigger prevents updating a decided decision record",
    )
    await expectEngineeringDbError(
      "delete from engineering.decisions where id = $1",
      [requestedDecision.id],
      "42501",
      "the database trigger prevents deleting decision records",
    )
    await expectEngineeringDbError(
      "truncate engineering.decisions",
      [],
      "P0001",
      "the statement trigger prevents truncating decision records",
      "engineering.decisions is append-only",
    )

    const oversizedApproval = await testClient.query(
      `insert into admin.approval_requests
         (reference, action_type, target_type, target_id, risk_level,
          requester_user_id, reason)
       values ('APR-OVERSIZE-TEST', 'engineering.update_decision',
               'engineering_component', $1::text, 'high', $2,
               'Test direct evidence bound and action-specific table check')
       returning id`,
      [exampleId.rows[0].id, actorId],
    )
    await expectEngineeringDbError(
      `insert into engineering.decisions
         (approval_request_id, approval_reference, action_type, component_id,
          installed_version, target_version, rationale, evidence, requested_by)
       values ($1, 'APR-OVERSIZE-TEST', 'engineering.update_decision', $2,
               '2.0.0', '2.1.0', 'Oversized evidence must fail the table bound',
               jsonb_build_object('blob', repeat('x', 70000)), $3)`,
      [oversizedApproval.rows[0].id, exampleId.rows[0].id, actorId],
      "23514",
      "evidence larger than 64 KB is refused by the table check",
      "decisions_evidence_check",
    )
    await expectEngineeringDbError(
      `insert into engineering.decisions
         (approval_request_id, approval_reference, action_type, component_id,
          installed_version, target_version, advisory_id, rationale, evidence,
          requested_by)
       values ($1, 'APR-OVERSIZE-TEST', 'engineering.risk_acceptance', $2,
               '2.0.0', '2.1.0', $3,
               'Risk acceptance with a table target must fail the action check',
               '{}'::jsonb, $4)`,
      [oversizedApproval.rows[0].id, exampleId.rows[0].id, currentAdvisory.rows[0].id, actorId],
      "23514",
      "the table check forbids a target version on a risk acceptance",
      "decisions_action_target_check",
    )
    await expectEngineeringDbError(
      `insert into engineering.decisions
         (approval_request_id, approval_reference, action_type, component_id,
          installed_version, target_version, advisory_id, rationale, evidence,
          requested_by)
       values ($1, 'APR-OVERSIZE-TEST', 'engineering.update_decision', $2,
               '2.0.0', '2.1.0', $3,
               'Update decision with a table advisory must fail the action check',
               '{}'::jsonb, $4)`,
      [oversizedApproval.rows[0].id, exampleId.rows[0].id, currentAdvisory.rows[0].id, actorId],
      "23514",
      "the table check forbids an advisory on an update decision",
      "decisions_action_target_check",
    )
    await expectEngineeringDbError(
      `insert into engineering.decisions
         (approval_request_id, approval_reference, action_type, component_id,
          installed_version, target_version, rationale, evidence, requested_by,
          decider_name)
       values ($1, 'APR-OVERSIZE-TEST', 'engineering.update_decision', $2,
               '2.0.0', '2.1.0', 'Pending row with a decider must fail the status check',
               '{}'::jsonb, $3, 'Forged Decider')`,
      [oversizedApproval.rows[0].id, exampleId.rows[0].id, actorId],
      "23514",
      "the table check forbids a decider snapshot on a pending decision",
      "decisions_status_shape_check",
    )

    await testClient.query("savepoint decision_api_write_negative")
    await testClient.query("set local role hivorr_api")
    await testClient.query("select platform.set_identity_context($1, $2)", [
      snapshotAccount.rows[0].id,
      actorId,
    ])
    await expectEngineeringDbError(
      "update engineering.decisions set rationale = rationale where id = $1",
      [requestedDecision.id],
      "42501",
      "the API role cannot update decision rows directly",
    )
    await expectEngineeringDbError(
      "delete from engineering.decisions where id = $1",
      [requestedDecision.id],
      "42501",
      "the API role cannot delete decision rows directly",
    )
    await expectEngineeringDbError(
      "select * from admin.create_engineering_approval_request($1, 'engineering.update_decision', $2, 'API direct helper call')",
      [actorId, exampleId.rows[0].id],
      "42501",
      "the API role cannot invoke the owner-only approval helper",
    )
    await testClient.query("rollback to savepoint decision_api_write_negative")
    await testClient.query("reset role")

    await testClient.query("set local role hivorr_api")
    const engineeringApiDenied = await testClient.query(
      "select count(*)::int as count from engineering.components",
    )
    const engineeringApiDecisionsDenied = await testClient.query(
      "select count(*)::int as count from engineering.decisions",
    )
    const engineeringApiReleaseDenied = await testClient.query(
      "select count(*)::int as count from engineering.release_evidence",
    )
    await testClient.query("select platform.set_identity_context($1, $2)", [
      snapshotAccount.rows[0].id,
      outsider.rows[0].id,
    ])
    const engineeringApiNoPermission = await testClient.query(
      "select count(*)::int as count from engineering.components",
    )
    const engineeringApiDecisionsNoPermission = await testClient.query(
      "select count(*)::int as count from engineering.decisions",
    )
    const engineeringApiReleaseNoPermission = await testClient.query(
      "select count(*)::int as count from engineering.release_evidence",
    )
    await testClient.query("select platform.set_identity_context($1, $2)", [
      snapshotAccount.rows[0].id,
      actorId,
    ])
    const engineeringApiAllowed = await testClient.query(
      "select count(*)::int as count from engineering.components",
    )
    const engineeringApiDecisionsAllowed = await testClient.query(
      "select count(*)::int as count from engineering.decisions",
    )
    const engineeringApiReleaseAllowed = await testClient.query(
      "select count(*)::int as count from engineering.release_evidence",
    )
    await testClient.query("reset role")
    assert(
      engineeringApiDenied.rows[0]?.count === 0,
      "API without engineering identity sees no rows",
    )
    assert(
      engineeringApiDecisionsDenied.rows[0]?.count === 0,
      "API without engineering identity sees no decision rows",
    )
    assert(
      engineeringApiReleaseDenied.rows[0]?.count === 0,
      "API without engineering identity sees no release evidence rows",
    )
    assert(
      engineeringApiNoPermission.rows[0]?.count === 0,
      "authenticated API user without admin.engineering.read sees no engineering rows",
    )
    assert(
      engineeringApiDecisionsNoPermission.rows[0]?.count === 0,
      "authenticated API user without admin.engineering.read sees no decision rows",
    )
    assert(
      engineeringApiReleaseNoPermission.rows[0]?.count === 0,
      "authenticated API user without admin.engineering.read sees no release evidence rows",
    )
    assert(
      engineeringApiAllowed.rows[0]?.count === 2,
      "API role with platform engineering-read permission sees inventory rows",
    )
    assert(
      engineeringApiDecisionsAllowed.rows[0]?.count === 3,
      "API role with platform engineering-read permission sees bounded decision rows",
    )
    assert(
      engineeringApiReleaseAllowed.rows[0]?.count === 2,
      "API role with platform engineering-read permission sees release evidence rows",
    )

    await testClient.query(
      `insert into admin.approval_requests
         (reference, action_type, target_type, target_id, risk_level,
          requester_user_id, reason)
       select 'APR-CAP-' || lpad(n::text, 3, '0'), 'engineering.update_decision',
              'engineering_component', $1::text, 'high', $2,
              'Cap test request ' || n
         from generate_series(1, 205) as n`,
      [exampleId.rows[0].id, actorId],
    )
    await testClient.query(
      `insert into engineering.decisions
         (approval_request_id, approval_reference, action_type, component_id,
          installed_version, target_version, rationale, evidence, status,
          requested_by, decided_by, decided_at, decider_name, decision_reason)
       select ar.id, ar.reference, 'engineering.update_decision', $1,
              '2.0.0', '9.' || v.n::text || '.0',
              'Cap test approved decision ' || v.n, '{}'::jsonb, 'approved',
              $2, $2, now(), 'Cap Test Decider', 'Cap test approval reason'
         from admin.approval_requests ar
         cross join lateral (
           select regexp_replace(ar.reference, '^APR-CAP-', '')::int as n
         ) v
        where ar.reference like 'APR-CAP-%'`,
      [exampleId.rows[0].id, actorId],
    )
    const cappedDecisions = await testClient.query("select * from engineering.list_decisions($1)", [
      actorId,
    ])
    assert(
      cappedDecisions.rowCount === 200,
      `engineering list_decisions caps results at 200 (got ${cappedDecisions.rowCount})`,
    )
    await testClient.query("rollback")
  } catch (error) {
    await testClient.query("rollback").catch(() => undefined)
    throw error
  }

  // ---- HSI Phase 2 security telemetry and evidence foundation ----
  const securityTables = await testClient.query(
    `select c.relname, c.relrowsecurity, c.relforcerowsecurity
       from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'security' and c.relkind = 'r'
      order by c.relname`,
  )
  assert(
    securityTables.rowCount === 12 &&
      securityTables.rows.every((row) => row.relrowsecurity && row.relforcerowsecurity),
    "twelve security tables exist and all force RLS",
  )
  const securityApiPolicies = await testClient.query(
    `select count(*)::int as count
       from pg_policies
      where schemaname = 'security'
        and policyname in (
          'events_select_api', 'evidence_select_api', 'evidence_access_select_api',
          'defensive_rules_select_api', 'defensive_actions_select_api',
          'investigation_runs_select_api', 'investigation_reports_select_api',
          'investigation_reviews_select_api', 'incidents_select_api',
          'workflow_transitions_select_api', 'remediation_issue_requests_select_api',
          'remediation_issue_attempts_select_api'
        )
        and qual like '%admin.security.read%'`,
  )
  assert(
    securityApiPolicies.rows[0].count === 12,
    "all twelve security tables have capability-gated API select policies",
  )
  const securityDefinerPolicies = await testClient.query(
    `select policyname, cmd, roles
       from pg_policies
      where schemaname = 'security'
        and policyname like '%_definer_all'
      order by policyname`,
  )
  assert(
    securityDefinerPolicies.rowCount === 12 &&
      securityDefinerPolicies.rows.every(
        (row) =>
          row.cmd === "ALL" &&
          row.roles.includes("hivorr_migrator") &&
          row.roles.includes("postgres") &&
          !row.roles.includes("hivorr_api") &&
          !row.roles.includes("hivorr_worker") &&
          !row.roles.includes("hivorr_readonly"),
      ),
    "all twelve security tables have migration-owner-only definer policies under forced RLS",
  )
  const securityTriggerRows = await testClient.query(
    `select c.relname, t.tgname
       from pg_trigger t
       join pg_class c on c.oid = t.tgrelid
       join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'security' and not t.tgisinternal
      order by c.relname, t.tgname`,
  )
  const securityTriggerNames = new Set(securityTriggerRows.rows.map((row) => row.tgname))
  for (const triggerName of [
    "security_events_immutable",
    "security_events_no_truncate",
    "security_evidence_guard",
    "security_evidence_no_truncate",
    "security_evidence_access_immutable",
    "security_evidence_access_no_truncate",
    "security_defensive_rules_immutable",
    "security_defensive_rules_no_truncate",
    "security_defensive_actions_immutable",
    "security_defensive_actions_no_truncate",
    "security_investigation_runs_guard",
    "security_investigation_runs_no_truncate",
    "security_investigation_reports_immutable",
    "security_investigation_reports_no_truncate",
    "security_investigation_reviews_immutable",
    "security_investigation_reviews_no_truncate",
    "security_investigation_reports_review_terminal",
    "security_incidents_guard",
    "security_incidents_no_truncate",
    "security_workflow_transitions_immutable",
    "security_workflow_transitions_no_truncate",
    "security_remediation_issue_requests_guard",
    "security_remediation_issue_requests_no_truncate",
    "security_remediation_issue_attempts_immutable",
    "security_remediation_issue_attempts_no_truncate",
  ]) {
    assert(securityTriggerNames.has(triggerName), `security trigger ${triggerName} exists`)
  }
  const securityPermissionCounts = await testClient.query(
    `select rp.permission_key, count(*)::int as count
       from admin.role_permissions rp
      where rp.permission_key in ('admin.security.read', 'admin.security.manage')
      group by rp.permission_key
      order by rp.permission_key`,
  )
  const securityPermissionMap = new Map(
    securityPermissionCounts.rows.map((row) => [row.permission_key, row.count]),
  )
  assert(
    securityPermissionMap.get("admin.security.read") === 3 &&
      securityPermissionMap.get("admin.security.manage") === 2,
    "security read/manage permissions map to least-privilege governance roles",
  )
  const securityInvestigatePermission = await testClient.query(
    `select count(*)::int as count
       from admin.role_permissions rp
       join admin.roles r on r.id = rp.role_id
      where rp.permission_key = 'admin.security.investigate'
        and r.key in ('founder', 'governance_admin')`,
  )
  assert(
    securityInvestigatePermission.rows[0].count === 2,
    "security investigate permission maps to founder and governance_admin only",
  )
  const securityReviewPermission = await testClient.query(
    `select count(*)::int as total,
            count(*) filter (where r.key in ('founder', 'governance_admin'))::int as allowed
       from admin.role_permissions rp
       join admin.roles r on r.id = rp.role_id
      where rp.permission_key = 'admin.security.review'`,
  )
  assert(
    securityReviewPermission.rows[0].total === 2 && securityReviewPermission.rows[0].allowed === 2,
    "security review permission maps exclusively to founder and governance_admin",
  )
  const securityWorkflowPermission = await testClient.query(
    `select count(*)::int as total,
            count(*) filter (where r.key in ('founder', 'governance_admin'))::int as allowed
       from admin.role_permissions rp
       join admin.roles r on r.id = rp.role_id
      where rp.permission_key = 'admin.security.workflow'`,
  )
  assert(
    securityWorkflowPermission.rows[0].total === 2 &&
      securityWorkflowPermission.rows[0].allowed === 2,
    "security workflow permission maps exclusively to founder and governance_admin",
  )
  const securityRemediationPermission = await testClient.query(
    `select count(*)::int as total,
            count(*) filter (where r.key in ('founder', 'governance_admin'))::int as allowed
       from admin.role_permissions rp
       join admin.roles r on r.id = rp.role_id
      where rp.permission_key = 'admin.security.remediation'`,
  )
  assert(
    securityRemediationPermission.rows[0].total === 2 &&
      securityRemediationPermission.rows[0].allowed === 2,
    "security remediation permission maps exclusively to founder and governance_admin",
  )
  const securityGrants = await testClient.query(
    `select
       has_function_privilege('public', 'security.append_event(jsonb)', 'execute') as public_append,
       has_function_privilege('hivorr_api', 'security.append_event(jsonb)', 'execute') as api_append,
       has_function_privilege('hivorr_worker', 'security.append_event(jsonb)', 'execute') as worker_append,
       has_function_privilege('hivorr_readonly', 'security.append_event(jsonb)', 'execute') as readonly_append,
       has_function_privilege('public', 'security.register_evidence(uuid,text,text,text,bigint,text,text,text,boolean,uuid,uuid,text)', 'execute') as public_register,
       has_function_privilege('hivorr_api', 'security.register_evidence(uuid,text,text,text,bigint,text,text,text,boolean,uuid,uuid,text)', 'execute') as api_register,
       has_function_privilege('hivorr_worker', 'security.register_evidence(uuid,text,text,text,bigint,text,text,text,boolean,uuid,uuid,text)', 'execute') as worker_register,
       has_function_privilege('hivorr_api', 'security.supersede_evidence(uuid,uuid,uuid,text)', 'execute') as api_supersede,
       has_function_privilege('hivorr_worker', 'security.supersede_evidence(uuid,uuid,uuid,text)', 'execute') as worker_supersede,
       has_function_privilege('hivorr_api', 'security.record_evidence_access(uuid,uuid,text,text,text,text)', 'execute') as api_access,
       has_function_privilege('hivorr_worker', 'security.record_evidence_access(uuid,uuid,text,text,text,text)', 'execute') as worker_access,
       has_function_privilege('public', 'security.claim_evidence_for_scan(text,integer,bigint)', 'execute') as public_claim,
       has_function_privilege('hivorr_api', 'security.claim_evidence_for_scan(text,integer,bigint)', 'execute') as api_claim,
       has_function_privilege('hivorr_worker', 'security.claim_evidence_for_scan(text,integer,bigint)', 'execute') as worker_claim,
       has_function_privilege('hivorr_api', 'security.record_evidence_scan(uuid,text,text,text)', 'execute') as api_record_scan,
       has_function_privilege('hivorr_worker', 'security.record_evidence_scan(uuid,text,text,text)', 'execute') as worker_record_scan,
       has_function_privilege('hivorr_api', 'security.release_evidence_scan(uuid,text,text)', 'execute') as api_release_scan,
       has_function_privilege('hivorr_worker', 'security.release_evidence_scan(uuid,text,text)', 'execute') as worker_release_scan,
       has_function_privilege('public', 'security.get_defensive_rules()', 'execute') as public_rules,
       has_function_privilege('hivorr_api', 'security.get_defensive_rules()', 'execute') as api_rules,
       has_function_privilege('hivorr_worker', 'security.get_defensive_rules()', 'execute') as worker_rules,
       has_function_privilege('public', 'security.get_event_defense_state(uuid)', 'execute') as public_defense_state,
       has_function_privilege('hivorr_api', 'security.get_event_defense_state(uuid)', 'execute') as api_defense_state,
       has_function_privilege('hivorr_worker', 'security.get_event_defense_state(uuid)', 'execute') as worker_defense_state,
       has_function_privilege('hivorr_readonly', 'security.get_event_defense_state(uuid)', 'execute') as readonly_defense_state,
       has_function_privilege('public', 'security.record_defensive_action(uuid,text,text,text,text,text,text,text,jsonb)', 'execute') as public_defense_action,
       has_function_privilege('hivorr_api', 'security.record_defensive_action(uuid,text,text,text,text,text,text,text,jsonb)', 'execute') as api_defense_action,
       has_function_privilege('hivorr_worker', 'security.record_defensive_action(uuid,text,text,text,text,text,text,text,jsonb)', 'execute') as worker_defense_action,
       has_function_privilege('public', 'security.register_investigation_run(uuid,jsonb,jsonb,uuid,text,text)', 'execute') as public_investigate_register,
       has_function_privilege('hivorr_api', 'security.register_investigation_run(uuid,jsonb,jsonb,uuid,text,text)', 'execute') as api_investigate_register,
       has_function_privilege('hivorr_worker', 'security.register_investigation_run(uuid,jsonb,jsonb,uuid,text,text)', 'execute') as worker_investigate_register,
       has_function_privilege('public', 'security.submit_investigation_report(uuid,uuid,jsonb,jsonb,text)', 'execute') as public_investigate_report,
       has_function_privilege('hivorr_api', 'security.submit_investigation_report(uuid,uuid,jsonb,jsonb,text)', 'execute') as api_investigate_report,
       has_function_privilege('hivorr_worker', 'security.submit_investigation_report(uuid,uuid,jsonb,jsonb,text)', 'execute') as worker_investigate_report,
       has_function_privilege('hivorr_readonly', 'security.register_investigation_run(uuid,jsonb,jsonb,uuid,text,text)', 'execute') as readonly_investigate_register,
       has_function_privilege('public', 'security.canonical_jsonb(jsonb)', 'execute') as public_canonical_jsonb,
       has_function_privilege('hivorr_api', 'security.canonical_jsonb(jsonb)', 'execute') as api_canonical_jsonb,
       has_function_privilege('hivorr_worker', 'security.canonical_jsonb(jsonb)', 'execute') as worker_canonical_jsonb,
       has_function_privilege('public', 'security.investigation_report_digest(jsonb)', 'execute') as public_digest,
       has_function_privilege('hivorr_api', 'security.investigation_report_digest(jsonb)', 'execute') as api_digest,
       has_function_privilege('hivorr_worker', 'security.investigation_report_digest(jsonb)', 'execute') as worker_digest,
       has_function_privilege('hivorr_readonly', 'security.investigation_report_digest(jsonb)', 'execute') as readonly_digest,
       has_function_privilege('public', 'security.submit_oye_review(uuid,uuid,uuid,jsonb,jsonb,text)', 'execute') as public_oye_review,
       has_function_privilege('hivorr_api', 'security.submit_oye_review(uuid,uuid,uuid,jsonb,jsonb,text)', 'execute') as api_oye_review,
       has_function_privilege('hivorr_worker', 'security.submit_oye_review(uuid,uuid,uuid,jsonb,jsonb,text)', 'execute') as worker_oye_review,
       has_function_privilege('hivorr_readonly', 'security.submit_oye_review(uuid,uuid,uuid,jsonb,jsonb,text)', 'execute') as readonly_oye_review,
       has_function_privilege('public', 'security.oye_review_digest(jsonb)', 'execute') as public_oye_digest,
       has_function_privilege('hivorr_api', 'security.oye_review_digest(jsonb)', 'execute') as api_oye_digest,
       has_function_privilege('hivorr_worker', 'security.oye_review_digest(jsonb)', 'execute') as worker_oye_digest,
       has_function_privilege('hivorr_readonly', 'security.oye_review_digest(jsonb)', 'execute') as readonly_oye_digest,
       has_function_privilege('public', 'security.create_incident(uuid,text,jsonb,jsonb,uuid,uuid,text,text,text,text)', 'execute') as public_create_incident,
       has_function_privilege('hivorr_api', 'security.create_incident(uuid,text,jsonb,jsonb,uuid,uuid,text,text,text,text)', 'execute') as api_create_incident,
       has_function_privilege('hivorr_worker', 'security.create_incident(uuid,text,jsonb,jsonb,uuid,uuid,text,text,text,text)', 'execute') as worker_create_incident,
       has_function_privilege('hivorr_readonly', 'security.create_incident(uuid,text,jsonb,jsonb,uuid,uuid,text,text,text,text)', 'execute') as readonly_create_incident,
       has_function_privilege('public', 'security.transition_incident(uuid,uuid,text,text,uuid,uuid,uuid,text,text,text,text,jsonb)', 'execute') as public_transition_incident,
       has_function_privilege('hivorr_api', 'security.transition_incident(uuid,uuid,text,text,uuid,uuid,uuid,text,text,text,text,jsonb)', 'execute') as api_transition_incident,
       has_function_privilege('hivorr_worker', 'security.transition_incident(uuid,uuid,text,text,uuid,uuid,uuid,text,text,text,text,jsonb)', 'execute') as worker_transition_incident,
       has_function_privilege('hivorr_readonly', 'security.transition_incident(uuid,uuid,text,text,uuid,uuid,uuid,text,text,text,text,jsonb)', 'execute') as readonly_transition_incident,
       has_function_privilege('hivorr_readonly', 'security.get_defensive_rules()', 'execute') as readonly_rules,
       has_schema_privilege('hivorr_readonly', 'security', 'usage') as readonly_schema,
       has_table_privilege('hivorr_api', 'security.events', 'select') as api_events_select,
       has_table_privilege('hivorr_api', 'security.events', 'insert') as api_events_insert,
       has_table_privilege('hivorr_api', 'security.events', 'update') as api_events_update,
       has_table_privilege('hivorr_api', 'security.evidence', 'select') as api_evidence_select,
       has_table_privilege('hivorr_api', 'security.evidence', 'insert') as api_evidence_insert,
       has_table_privilege('hivorr_api', 'security.evidence', 'update') as api_evidence_update,
       has_table_privilege('hivorr_api', 'security.evidence_access', 'select') as api_access_select,
       has_table_privilege('hivorr_api', 'security.evidence_access', 'insert') as api_access_insert,
       has_table_privilege('hivorr_worker', 'security.events', 'select') as worker_events_select,
       has_table_privilege('hivorr_worker', 'security.evidence', 'select') as worker_evidence_select,
       has_table_privilege('hivorr_worker', 'security.evidence', 'insert') as worker_evidence_insert,
       has_table_privilege('hivorr_worker', 'security.evidence', 'update') as worker_evidence_update,
       has_table_privilege('hivorr_worker', 'security.evidence_access', 'select') as worker_access_select,
       has_table_privilege('hivorr_worker', 'security.evidence_access', 'insert') as worker_access_insert,
       has_table_privilege('hivorr_api', 'security.defensive_rules', 'select') as api_def_rules_select,
       has_table_privilege('hivorr_api', 'security.defensive_rules', 'insert') as api_def_rules_insert,
       has_table_privilege('hivorr_api', 'security.defensive_actions', 'select') as api_def_actions_select,
       has_table_privilege('hivorr_api', 'security.defensive_actions', 'insert') as api_def_actions_insert,
       has_table_privilege('hivorr_worker', 'security.defensive_rules', 'select') as worker_def_rules_select,
       has_table_privilege('hivorr_worker', 'security.defensive_actions', 'select') as worker_def_actions_select,
       has_table_privilege('hivorr_api', 'security.investigation_runs', 'select') as api_runs_select,
       has_table_privilege('hivorr_api', 'security.investigation_runs', 'insert') as api_runs_insert,
       has_table_privilege('hivorr_api', 'security.investigation_runs', 'update') as api_runs_update,
       has_table_privilege('hivorr_api', 'security.investigation_reports', 'select') as api_reports_select,
       has_table_privilege('hivorr_api', 'security.investigation_reports', 'insert') as api_reports_insert,
       has_table_privilege('hivorr_api', 'security.investigation_reports', 'update') as api_reports_update,
       has_table_privilege('hivorr_worker', 'security.investigation_runs', 'select') as worker_runs_select,
       has_table_privilege('hivorr_worker', 'security.investigation_reports', 'select') as worker_reports_select,
       has_table_privilege('hivorr_api', 'security.investigation_reviews', 'select') as api_reviews_select,
       has_table_privilege('hivorr_api', 'security.investigation_reviews', 'insert') as api_reviews_insert,
       has_table_privilege('hivorr_api', 'security.investigation_reviews', 'update') as api_reviews_update,
       has_table_privilege('hivorr_api', 'security.investigation_reviews', 'delete') as api_reviews_delete,
       has_table_privilege('hivorr_worker', 'security.investigation_reviews', 'select') as worker_reviews_select,
       has_table_privilege('hivorr_readonly', 'security.investigation_reviews', 'select') as readonly_reviews_select,
       has_table_privilege('public', 'security.investigation_reviews', 'select') as public_reviews_select,
       has_table_privilege('hivorr_api', 'security.incidents', 'select') as api_incidents_select,
       has_table_privilege('hivorr_api', 'security.incidents', 'insert') as api_incidents_insert,
       has_table_privilege('hivorr_api', 'security.incidents', 'update') as api_incidents_update,
       has_table_privilege('hivorr_api', 'security.incidents', 'delete') as api_incidents_delete,
       has_table_privilege('hivorr_worker', 'security.incidents', 'select') as worker_incidents_select,
       has_table_privilege('hivorr_readonly', 'security.incidents', 'select') as readonly_incidents_select,
       has_table_privilege('public', 'security.incidents', 'select') as public_incidents_select,
       has_table_privilege('hivorr_api', 'security.workflow_transitions', 'select') as api_transitions_select,
       has_table_privilege('hivorr_api', 'security.workflow_transitions', 'insert') as api_transitions_insert,
       has_table_privilege('hivorr_api', 'security.workflow_transitions', 'update') as api_transitions_update,
       has_table_privilege('hivorr_api', 'security.workflow_transitions', 'delete') as api_transitions_delete,
       has_table_privilege('hivorr_worker', 'security.workflow_transitions', 'select') as worker_transitions_select,
       has_table_privilege('hivorr_readonly', 'security.workflow_transitions', 'select') as readonly_transitions_select,
       has_table_privilege('public', 'security.workflow_transitions', 'select') as public_transitions_select,
       has_function_privilege('public', 'security.request_remediation_issue(uuid,uuid,text,text,text)', 'execute') as public_remediation_request,
       has_function_privilege('hivorr_api', 'security.request_remediation_issue(uuid,uuid,text,text,text)', 'execute') as api_remediation_request,
       has_function_privilege('hivorr_worker', 'security.request_remediation_issue(uuid,uuid,text,text,text)', 'execute') as worker_remediation_request,
       has_function_privilege('hivorr_api', 'security.request_remediation_issue_retry(uuid,uuid)', 'execute') as api_remediation_retry,
       has_function_privilege('hivorr_worker', 'security.request_remediation_issue_retry(uuid,uuid)', 'execute') as worker_remediation_retry,
       has_function_privilege('public', 'security.claim_remediation_issue_requests(text,integer,integer)', 'execute') as public_remediation_claim,
       has_function_privilege('hivorr_api', 'security.claim_remediation_issue_requests(text,integer,integer)', 'execute') as api_remediation_claim,
       has_function_privilege('hivorr_worker', 'security.claim_remediation_issue_requests(text,integer,integer)', 'execute') as worker_remediation_claim,
       has_function_privilege('hivorr_readonly', 'security.claim_remediation_issue_requests(text,integer,integer)', 'execute') as readonly_remediation_claim,
       has_function_privilege('hivorr_api', 'security.complete_remediation_issue_attempt(text,uuid,text,integer,text,text)', 'execute') as api_remediation_complete,
       has_function_privilege('hivorr_worker', 'security.complete_remediation_issue_attempt(text,uuid,text,integer,text,text)', 'execute') as worker_remediation_complete,
       has_table_privilege('hivorr_api', 'security.remediation_issue_requests', 'select') as api_remediation_requests_select,
       has_table_privilege('hivorr_api', 'security.remediation_issue_requests', 'insert') as api_remediation_requests_insert,
       has_table_privilege('hivorr_api', 'security.remediation_issue_requests', 'update') as api_remediation_requests_update,
       has_table_privilege('hivorr_api', 'security.remediation_issue_requests', 'delete') as api_remediation_requests_delete,
       has_table_privilege('hivorr_api', 'security.remediation_issue_attempts', 'select') as api_remediation_attempts_select,
       has_table_privilege('hivorr_api', 'security.remediation_issue_attempts', 'insert') as api_remediation_attempts_insert,
       has_table_privilege('hivorr_worker', 'security.remediation_issue_requests', 'select') as worker_remediation_requests_select,
       has_table_privilege('hivorr_readonly', 'security.remediation_issue_requests', 'select') as readonly_remediation_requests_select,
       has_table_privilege('public', 'security.remediation_issue_requests', 'select') as public_remediation_requests_select,
       has_table_privilege('hivorr_worker', 'security.remediation_issue_attempts', 'select') as worker_remediation_attempts_select,
       has_table_privilege('hivorr_readonly', 'security.remediation_issue_attempts', 'select') as readonly_remediation_attempts_select,
       has_table_privilege('public', 'security.remediation_issue_attempts', 'select') as public_remediation_attempts_select`,
  )
  const securityGrantRow = securityGrants.rows[0]
  assert(
    securityGrantRow.public_append === false &&
      securityGrantRow.api_append === true &&
      securityGrantRow.worker_append === true &&
      securityGrantRow.readonly_append === false &&
      securityGrantRow.public_register === false &&
      securityGrantRow.api_register === true &&
      securityGrantRow.worker_register === false &&
      securityGrantRow.api_supersede === true &&
      securityGrantRow.worker_supersede === false &&
      securityGrantRow.api_access === true &&
      securityGrantRow.worker_access === false &&
      securityGrantRow.public_claim === false &&
      securityGrantRow.api_claim === false &&
      securityGrantRow.worker_claim === true &&
      securityGrantRow.api_record_scan === false &&
      securityGrantRow.worker_record_scan === true &&
      securityGrantRow.api_release_scan === false &&
      securityGrantRow.worker_release_scan === true &&
      securityGrantRow.public_rules === false &&
      securityGrantRow.api_rules === true &&
      securityGrantRow.worker_rules === true &&
      securityGrantRow.public_defense_state === false &&
      securityGrantRow.api_defense_state === true &&
      securityGrantRow.worker_defense_state === true &&
      securityGrantRow.readonly_defense_state === false &&
      securityGrantRow.public_defense_action === false &&
      securityGrantRow.api_defense_action === true &&
      securityGrantRow.worker_defense_action === true &&
      securityGrantRow.public_investigate_register === false &&
      securityGrantRow.api_investigate_register === true &&
      securityGrantRow.worker_investigate_register === false &&
      securityGrantRow.public_investigate_report === false &&
      securityGrantRow.api_investigate_report === true &&
      securityGrantRow.worker_investigate_report === false &&
      securityGrantRow.readonly_investigate_register === false &&
      securityGrantRow.public_canonical_jsonb === false &&
      securityGrantRow.api_canonical_jsonb === false &&
      securityGrantRow.worker_canonical_jsonb === false &&
      securityGrantRow.public_digest === false &&
      securityGrantRow.api_digest === true &&
      securityGrantRow.worker_digest === false &&
      securityGrantRow.readonly_digest === false &&
      securityGrantRow.public_oye_review === false &&
      securityGrantRow.api_oye_review === true &&
      securityGrantRow.worker_oye_review === false &&
      securityGrantRow.readonly_oye_review === false &&
      securityGrantRow.public_oye_digest === false &&
      securityGrantRow.api_oye_digest === true &&
      securityGrantRow.worker_oye_digest === false &&
      securityGrantRow.readonly_oye_digest === false &&
      securityGrantRow.public_create_incident === false &&
      securityGrantRow.api_create_incident === true &&
      securityGrantRow.worker_create_incident === false &&
      securityGrantRow.readonly_create_incident === false &&
      securityGrantRow.public_transition_incident === false &&
      securityGrantRow.api_transition_incident === true &&
      securityGrantRow.worker_transition_incident === false &&
      securityGrantRow.readonly_transition_incident === false &&
      securityGrantRow.api_incidents_select === true &&
      securityGrantRow.api_incidents_insert === false &&
      securityGrantRow.api_incidents_update === false &&
      securityGrantRow.api_incidents_delete === false &&
      securityGrantRow.worker_incidents_select === false &&
      securityGrantRow.readonly_incidents_select === false &&
      securityGrantRow.public_incidents_select === false &&
      securityGrantRow.api_transitions_select === true &&
      securityGrantRow.api_transitions_insert === false &&
      securityGrantRow.api_transitions_update === false &&
      securityGrantRow.api_transitions_delete === false &&
      securityGrantRow.worker_transitions_select === false &&
      securityGrantRow.readonly_transitions_select === false &&
      securityGrantRow.public_transitions_select === false &&
      securityGrantRow.public_remediation_request === false &&
      securityGrantRow.api_remediation_request === true &&
      securityGrantRow.worker_remediation_request === false &&
      securityGrantRow.api_remediation_retry === true &&
      securityGrantRow.worker_remediation_retry === false &&
      securityGrantRow.public_remediation_claim === false &&
      securityGrantRow.api_remediation_claim === false &&
      securityGrantRow.worker_remediation_claim === true &&
      securityGrantRow.readonly_remediation_claim === false &&
      securityGrantRow.api_remediation_complete === false &&
      securityGrantRow.worker_remediation_complete === true &&
      securityGrantRow.api_remediation_requests_select === true &&
      securityGrantRow.api_remediation_requests_insert === false &&
      securityGrantRow.api_remediation_requests_update === false &&
      securityGrantRow.api_remediation_requests_delete === false &&
      securityGrantRow.api_remediation_attempts_select === true &&
      securityGrantRow.api_remediation_attempts_insert === false &&
      securityGrantRow.worker_remediation_requests_select === false &&
      securityGrantRow.readonly_remediation_requests_select === false &&
      securityGrantRow.public_remediation_requests_select === false &&
      securityGrantRow.worker_remediation_attempts_select === false &&
      securityGrantRow.readonly_remediation_attempts_select === false &&
      securityGrantRow.public_remediation_attempts_select === false &&
      securityGrantRow.readonly_rules === false &&
      securityGrantRow.readonly_schema === false &&
      securityGrantRow.api_def_rules_select === true &&
      securityGrantRow.api_def_rules_insert === false &&
      securityGrantRow.api_def_actions_select === true &&
      securityGrantRow.api_def_actions_insert === false &&
      securityGrantRow.worker_def_rules_select === false &&
      securityGrantRow.worker_def_actions_select === false &&
      securityGrantRow.api_runs_select === true &&
      securityGrantRow.api_runs_insert === false &&
      securityGrantRow.api_runs_update === false &&
      securityGrantRow.api_reports_select === true &&
      securityGrantRow.api_reports_insert === false &&
      securityGrantRow.api_reports_update === false &&
      securityGrantRow.worker_runs_select === false &&
      securityGrantRow.worker_reports_select === false &&
      securityGrantRow.api_reviews_select === true &&
      securityGrantRow.api_reviews_insert === false &&
      securityGrantRow.api_reviews_update === false &&
      securityGrantRow.api_reviews_delete === false &&
      securityGrantRow.worker_reviews_select === false &&
      securityGrantRow.readonly_reviews_select === false &&
      securityGrantRow.public_reviews_select === false &&
      securityGrantRow.api_events_select === true &&
      securityGrantRow.api_events_insert === false &&
      securityGrantRow.api_events_update === false &&
      securityGrantRow.api_evidence_select === true &&
      securityGrantRow.api_evidence_insert === false &&
      securityGrantRow.api_evidence_update === false &&
      securityGrantRow.api_access_select === true &&
      securityGrantRow.api_access_insert === false &&
      securityGrantRow.worker_events_select === false &&
      securityGrantRow.worker_evidence_select === false &&
      securityGrantRow.worker_evidence_insert === false &&
      securityGrantRow.worker_evidence_update === false &&
      securityGrantRow.worker_access_select === false &&
      securityGrantRow.worker_access_insert === false,
    "security function and table grants stay least-privilege",
  )
  for (const signature of [
    "security.append_event(jsonb)",
    "security.register_evidence(uuid,text,text,text,bigint,text,text,text,boolean,uuid,uuid,text)",
    "security.supersede_evidence(uuid,uuid,uuid,text)",
    "security.record_evidence_access(uuid,uuid,text,text,text,text)",
    "security.claim_evidence_for_scan(text,integer,bigint)",
    "security.record_evidence_scan(uuid,text,text,text)",
    "security.release_evidence_scan(uuid,text,text)",
    "security.get_defensive_rules()",
    "security.get_event_defense_state(uuid)",
    "security.record_defensive_action(uuid,text,text,text,text,text,text,text,jsonb)",
    "security.register_investigation_run(uuid,jsonb,jsonb,uuid,text,text)",
    "security.submit_investigation_report(uuid,uuid,jsonb,jsonb,text)",
    "security.investigation_report_digest(jsonb)",
    "security.submit_oye_review(uuid,uuid,uuid,jsonb,jsonb,text)",
    "security.oye_review_digest(jsonb)",
    "security.create_incident(uuid,text,jsonb,jsonb,uuid,uuid,text,text,text,text)",
    "security.transition_incident(uuid,uuid,text,text,uuid,uuid,uuid,text,text,text,text,jsonb)",
    "security.request_remediation_issue(uuid,uuid,text,text,text)",
    "security.request_remediation_issue_retry(uuid,uuid)",
    "security.claim_remediation_issue_requests(text,integer,integer)",
    "security.complete_remediation_issue_attempt(text,uuid,text,integer,text,text)",
  ]) {
    const metadata = await testClient.query(
      `select p.prosecdef as secdef,
              exists (
                select 1 from unnest(coalesce(p.proconfig, array[]::text[])) as cfg
                 where cfg like 'search_path=%'
              ) as pinned
         from pg_proc p
        where p.oid = $1::regprocedure`,
      [signature],
    )
    assert(
      metadata.rows[0]?.secdef === true && metadata.rows[0]?.pinned === true,
      `${signature} is security definer with pinned search_path`,
    )
  }
  const canonicalJsonbMetadata = await testClient.query(
    `select p.prosecdef as secdef,
            exists (
              select 1 from unnest(coalesce(p.proconfig, array[]::text[])) as cfg
               where cfg like 'search_path=%'
            ) as pinned
       from pg_proc p
      where p.oid = 'security.canonical_jsonb(jsonb)'::regprocedure`,
  )
  assert(
    canonicalJsonbMetadata.rows[0]?.secdef === false &&
      canonicalJsonbMetadata.rows[0]?.pinned === true,
    "security.canonical_jsonb is security invoker with pinned search_path",
  )

  await testClient.query("begin")
  try {
    const securityManagerAccount = await testClient.query(
      "insert into identity.accounts (legal_name, kyc_tier) values ('Security Manager Probe', 'tier_0') returning id",
    )
    const securityReaderAccount = await testClient.query(
      "insert into identity.accounts (legal_name, kyc_tier) values ('Security Reader Probe', 'tier_0') returning id",
    )
    const securityOutsiderAccount = await testClient.query(
      "insert into identity.accounts (legal_name, kyc_tier) values ('Security Outsider Probe', 'tier_0') returning id",
    )
    const securityManagerAccountId = securityManagerAccount.rows[0].id
    const securityReaderAccountId = securityReaderAccount.rows[0].id
    const securityOutsiderAccountId = securityOutsiderAccount.rows[0].id
    const securityManagerUser = await testClient.query(
      "insert into identity.users (account_id, email) values ($1, $2) returning id",
      [securityManagerAccountId, `security-manager-${Date.now()}@example.test`],
    )
    const securityReaderUser = await testClient.query(
      "insert into identity.users (account_id, email) values ($1, $2) returning id",
      [securityReaderAccountId, `security-reader-${Date.now()}@example.test`],
    )
    const securityOutsiderUser = await testClient.query(
      "insert into identity.users (account_id, email) values ($1, $2) returning id",
      [securityOutsiderAccountId, `security-outsider-${Date.now()}@example.test`],
    )
    const securityManagerId = securityManagerUser.rows[0].id
    const securityReaderId = securityReaderUser.rows[0].id
    const securityOutsiderId = securityOutsiderUser.rows[0].id
    await testClient.query(
      `insert into admin.permission_grants (user_id, permission_key, scope_type, reason)
       values ($1, 'admin.security.manage', 'platform', 'Security Phase 2 DB test'),
              ($1, 'admin.security.read', 'platform', 'Security Phase 2 DB test'),
              ($2, 'admin.security.read', 'platform', 'Security Phase 2 DB test')`,
      [securityManagerId, securityReaderId],
    )
    const expectSecurityGuardError = async (sql, expectedMessage, label, alternateMessage) => {
      await testClient.query("savepoint security_guard_probe")
      let failure
      try {
        await testClient.query(sql)
      } catch (error) {
        failure = error
      }
      await testClient.query("rollback to savepoint security_guard_probe")
      const message = String(failure?.message ?? "")
      const alternates = Array.isArray(alternateMessage)
        ? alternateMessage
        : alternateMessage === undefined
          ? []
          : [alternateMessage]
      assert(
        failure?.code === "P0001" &&
          (message.includes(expectedMessage) || alternates.some((alt) => message.includes(alt))),
        `${label}: expected P0001 containing "${expectedMessage}", got ${
          failure?.code ?? "no error"
        } (${failure?.message ?? "no message"})`,
      )
    }

    const securityFingerprint = "e".repeat(64)
    const securityEventPayload = {
      eventSource: "api",
      eventType: "api.request_denied",
      category: "authorization",
      severity: "medium",
      classification: "internal",
      requestMethod: "POST",
      requestResource: "/v1/wallet/withdrawals",
      authResult: "denied",
      ruleSource: "deterministic_guard",
      defensiveAction: "observed",
      defensiveResult: "not_applicable",
      networkIdentifierHash: "a".repeat(64),
      countryCode: "NG",
      actorUserId: securityManagerId,
      correlationId: "security-db-correlation-1",
      occurredAt: "2026-12-29T10:00:00.000Z",
      metadata: { ruleVersion: 1, reasonCode: "capability_denied" },
      dedupeFingerprint: securityFingerprint,
    }
    await expectDbSqlState(
      "select * from security.append_event($1::jsonb)",
      [
        JSON.stringify({
          ...securityEventPayload,
          dedupeFingerprint: "f".repeat(64),
          metadata: { password: "x" },
        }),
      ],
      "23514",
      "security event metadata rejects forbidden credential keys",
    )
    await expectDbSqlState(
      "select * from security.append_event($1::jsonb)",
      [
        JSON.stringify({
          ...securityEventPayload,
          dedupeFingerprint: "f".repeat(64),
          metadata: { client_secret: "x" },
        }),
      ],
      "23514",
      "security event metadata rejects substring credential keys",
    )
    await expectDbSqlState(
      "select * from security.append_event($1::jsonb)",
      [
        JSON.stringify({
          ...securityEventPayload,
          dedupeFingerprint: "f".repeat(64),
          metadata: { "user.password": "x" },
        }),
      ],
      "23514",
      "security event metadata rejects punctuation-separated credential keys",
    )
    await expectDbSqlState(
      "select * from security.append_event($1::jsonb)",
      [
        JSON.stringify({
          ...securityEventPayload,
          dedupeFingerprint: "f".repeat(64),
          requestResource: "/v1/x?token=abc",
        }),
      ],
      "23514",
      "security event request resource rejects query strings",
    )
    await expectDbSqlState(
      "select * from security.append_event($1::jsonb)",
      [
        JSON.stringify({
          ...securityEventPayload,
          dedupeFingerprint: "f".repeat(64),
          requestResource: "/v1/x\ninjected",
        }),
      ],
      "23514",
      "security event request resource rejects line breaks",
    )
    await expectDbSqlState(
      "select * from security.append_event($1::jsonb)",
      [
        JSON.stringify({
          ...securityEventPayload,
          dedupeFingerprint: "f".repeat(64),
          networkIdentifierHash: "raw-ip",
        }),
      ],
      "23514",
      "security event network identifier must be a SHA-256 hash",
    )
    const firstEvent = await testClient.query(
      "select event_id, inserted from security.append_event($1::jsonb)",
      [JSON.stringify(securityEventPayload)],
    )
    assert(
      firstEvent.rows[0]?.inserted === true && typeof firstEvent.rows[0]?.event_id === "string",
      "first deterministic security event append inserts a row",
    )
    const duplicateEvent = await testClient.query(
      "select event_id, inserted from security.append_event($1::jsonb)",
      [JSON.stringify(securityEventPayload)],
    )
    assert(
      duplicateEvent.rows[0]?.inserted === false &&
        duplicateEvent.rows[0]?.event_id === firstEvent.rows[0].event_id,
      "duplicate security event fingerprint is deduplicated to the existing row",
    )
    const securityEventId = firstEvent.rows[0].event_id
    const securityEventCount = await testClient.query(
      "select count(*)::int as count from security.events",
    )
    assert(securityEventCount.rows[0].count === 1, "security event dedupe leaves one row")
    await expectDbSqlState(
      "update security.events set severity = 'low' where id = $1",
      [securityEventId],
      "42501",
      "security events reject update",
    )
    await expectDbSqlState(
      "delete from security.events where id = $1",
      [securityEventId],
      "42501",
      "security events reject delete",
    )
    await expectSecurityGuardError(
      "truncate security.events cascade",
      "security.events is append-only and cannot be truncated",
      "security events truncate guard trigger fires on cascade",
    )

    await testClient.query("set local role hivorr_api")
    await testClient.query("select platform.set_identity_context($1, $2)", [
      securityManagerAccountId,
      securityManagerId,
    ])
    await expectDbSqlState(
      "insert into security.events (event_source, event_type, category, severity, occurred_at, dedupe_fingerprint) values ('api', 'api.direct_insert', 'other', 'low', now(), $1)",
      ["2".repeat(64)],
      "42501",
      "API cannot insert security events directly",
    )
    const securityEvidence = await testClient.query(
      `select * from security.register_evidence(
         $1, 'security/probe/evidence-1.bin', 'evidence-1.bin', 'application/pdf',
         1024, $2, 'sensitive', 'standard', false, null, null, 'Preserve suspected attack evidence'
       )`,
      [securityManagerId, "B".repeat(64)],
    )
    const securityEvidenceId = securityEvidence.rows[0]?.id
    assert(
      typeof securityEvidenceId === "string" &&
        securityEvidence.rows[0]?.status === "quarantined" &&
        securityEvidence.rows[0]?.scan_state === "PENDING" &&
        securityEvidence.rows[0]?.sha256 === "b".repeat(64),
      "security evidence registers in quarantined pending-scan state with normalized digest",
    )
    const securityEvidenceInitial = await testClient.query(
      "select status, scan_state, retention_class, legal_hold from security.evidence where id = $1",
      [securityEvidenceId],
    )
    assert(
      securityEvidenceInitial.rows[0]?.status === "quarantined" &&
        securityEvidenceInitial.rows[0]?.retention_class === "standard" &&
        securityEvidenceInitial.rows[0]?.legal_hold === false,
      "security evidence stores retention class and legal-hold fields without automatic deletion",
    )
    await expectDbSqlState(
      `select * from security.register_evidence(
         $1, 'security/probe/evidence-1.bin', 'duplicate.bin', 'application/pdf',
         10, $2, 'internal', 'unset', false, null, null, 'Duplicate storage key probe'
       )`,
      [securityManagerId, "d".repeat(64)],
      "23505",
      "security evidence storage key is unique",
    )
    await expectDbSqlState(
      `select * from security.register_evidence(
         $1, 'security/probe/bad-mime.bin', 'bad.html', 'text/html',
         10, $2, 'internal', 'unset', false, null, null, 'Disallowed MIME probe'
       )`,
      [securityManagerId, "d".repeat(64)],
      "23514",
      "security evidence MIME type is limited to the approved allowlist",
    )
    await expectDbSqlState(
      `select * from security.register_evidence(
         $1, 'security/../escape.bin', 'escape.bin', 'text/plain',
         10, $2, 'internal', 'unset', false, null, null, 'Path traversal probe'
       )`,
      [securityManagerId, "d".repeat(64)],
      "23514",
      "security evidence storage key rejects traversal",
    )
    await expectDbSqlState(
      `select * from security.register_evidence(
         $1, 'security/probe/short-reason.bin', 'short.bin', 'text/plain',
         10, $2, 'internal', 'unset', false, null, null, 'no'
       )`,
      [securityManagerId, "d".repeat(64)],
      "22023",
      "security evidence registration requires a bounded reason",
    )
    await expectDbSqlState(
      `select * from security.register_evidence(
         $1, 'security/probe/orphan-event.bin', 'orphan-event.bin', 'text/plain',
         10, $2, 'internal', 'unset', false, '00000000-0000-7000-8000-000000000001'::uuid, null, 'Unknown source event probe'
       )`,
      [securityManagerId, "d".repeat(64)],
      "23503",
      "security evidence source event must exist",
    )
    await expectDbSqlState(
      `select * from security.register_evidence(
         $1, 'security/probe/orphan-case.bin', 'orphan-case.bin', 'text/plain',
         10, $2, 'internal', 'unset', false, null, '00000000-0000-7000-8000-000000000002'::uuid, 'Unknown source case probe'
       )`,
      [securityManagerId, "d".repeat(64)],
      "23503",
      "security evidence source case must exist",
    )
    await expectDbSqlState(
      "insert into security.evidence (storage_key, file_name, mime_type, size_bytes, sha256, classification, registered_by) values ('security/probe/direct.bin', 'direct.bin', 'text/plain', 1, $1, 'internal', $2)",
      ["d".repeat(64), securityManagerId],
      "42501",
      "API cannot insert security evidence directly",
    )
    await expectDbSqlState(
      "insert into security.evidence_access (evidence_id, actor_user_id, access_type, result, purpose) values ($1, $2, 'download', 'allowed', 'direct insert probe')",
      [securityEvidenceId, securityManagerId],
      "42501",
      "API cannot insert evidence access rows directly",
    )
    await expectDbSqlState(
      `select * from security.register_evidence(
         $1, 'security/probe/mismatch.bin', 'mismatch.bin', 'application/pdf',
         10, $2, 'internal', 'unset', false, null, null, 'Mismatched actor probe'
       )`,
      [securityReaderId, "d".repeat(64)],
      "42501",
      "security evidence registration actor must match transaction identity",
    )
    await testClient.query("select platform.set_identity_context($1, $2)", [
      securityReaderAccountId,
      securityReaderId,
    ])
    await expectDbSqlState(
      `select * from security.register_evidence(
         $1, 'security/probe/denied.bin', 'denied.bin', 'application/pdf',
         10, $2, 'internal', 'unset', false, null, null, 'Reader lacks manage permission'
       )`,
      [securityReaderId, "d".repeat(64)],
      "42501",
      "security evidence registration requires admin.security.manage",
    )
    const readerVisibleEvents = await testClient.query(
      "select count(*)::int as count from security.events",
    )
    const readerVisibleEvidence = await testClient.query(
      "select count(*)::int as count from security.evidence",
    )
    assert(
      readerVisibleEvents.rows[0].count === 1 && readerVisibleEvidence.rows[0].count === 1,
      "API caller with admin.security.read sees traffic under forced RLS",
    )
    const accessRecorded = await testClient.query(
      "select security.record_evidence_access($1, $2, 'metadata_read', 'DB probe access purpose', 'security-db-correlation-1', 'allowed') as access_id",
      [securityReaderId, securityEvidenceId],
    )
    const securityAccessId = accessRecorded.rows[0]?.access_id
    assert(typeof securityAccessId === "string", "security evidence access audit row is created")
    await expectDbSqlState(
      "select security.record_evidence_access($1, $2, 'metadata_read', 'x', null, 'allowed')",
      [securityReaderId, securityEvidenceId],
      "22023",
      "security evidence access purpose is bounded",
    )
    await expectDbSqlState(
      "select security.record_evidence_access($1, $2, 'download', 'DB probe access purpose', null, 'allowed')",
      [securityManagerId, securityEvidenceId],
      "42501",
      "security access actor must match the transaction identity",
    )
    await testClient.query("select platform.set_identity_context($1, $2)", [
      securityOutsiderAccountId,
      securityOutsiderId,
    ])
    const outsiderVisibleEvents = await testClient.query(
      "select count(*)::int as count from security.events",
    )
    const outsiderVisibleEvidence = await testClient.query(
      "select count(*)::int as count from security.evidence",
    )
    const outsiderVisibleAccess = await testClient.query(
      "select count(*)::int as count from security.evidence_access",
    )
    assert(
      outsiderVisibleEvents.rows[0].count === 0 &&
        outsiderVisibleEvidence.rows[0].count === 0 &&
        outsiderVisibleAccess.rows[0].count === 0,
      "API caller without admin.security.read sees no security rows or access audit",
    )
    await expectDbSqlState(
      "select security.record_evidence_access($1, $2, 'metadata_read', 'Outsider denied purpose', null, 'denied')",
      [securityOutsiderId, securityEvidenceId],
      "42501",
      "outsider cannot record security evidence access",
    )
    await testClient.query("select platform.set_identity_context($1, $2)", [
      securityReaderAccountId,
      securityReaderId,
    ])
    const readerVisibleAccess = await testClient.query(
      "select count(*)::int as count from security.evidence_access",
    )
    assert(readerVisibleAccess.rows[0].count === 1, "reader sees evidence access audit rows")
    await testClient.query("reset role")

    await testClient.query("set local role hivorr_worker")
    const claimedSecurityEvidence = await testClient.query(
      "select * from security.claim_evidence_for_scan('security-worker-a', 10, 60000)",
    )
    const claimedSecurityRow = claimedSecurityEvidence.rows.find(
      (row) => row.id === securityEvidenceId,
    )
    assert(
      claimedSecurityRow?.attempts === 1 &&
        claimedSecurityRow?.object_key === "security/probe/evidence-1.bin",
      "worker claims pending security evidence for scanning",
    )
    await expectDbSqlState(
      "select * from security.evidence",
      [],
      "42501",
      "worker has no direct security evidence table access",
    )
    await expectDbSqlState(
      "select security.record_evidence_scan($1, 'security-worker-b', 'CLEAN', 'wrong worker')",
      [securityEvidenceId],
      "42501",
      "another worker cannot record a security evidence scan",
    )
    const recordedScan = await testClient.query(
      "select security.record_evidence_scan($1, 'security-worker-a', 'CLEAN', 'stream: OK') as state",
      [securityEvidenceId],
    )
    assert(recordedScan.rows[0]?.state === "CLEAN", "worker records clean security evidence scan")
    await expectDbSqlState(
      "select security.record_evidence_scan($1, 'security-worker-a', 'INFECTED', 'second verdict')",
      [securityEvidenceId],
      "23514",
      "security evidence scan verdict is terminal",
    )
    await testClient.query("reset role")
    const securityEvidenceClean = await testClient.query(
      "select status, scan_state, scanned_at from security.evidence where id = $1",
      [securityEvidenceId],
    )
    assert(
      securityEvidenceClean.rows[0]?.status === "active" &&
        securityEvidenceClean.rows[0]?.scan_state === "CLEAN" &&
        securityEvidenceClean.rows[0]?.scanned_at !== null,
      "clean scan activates security evidence",
    )
    await expectDbSqlState(
      "update security.evidence set sha256 = $2 where id = $1",
      [securityEvidenceId, "c".repeat(64)],
      "42501",
      "security evidence immutable digest cannot be changed",
    )
    await expectDbSqlState(
      "delete from security.evidence where id = $1",
      [securityEvidenceId],
      "42501",
      "security evidence cannot be deleted",
    )
    await expectSecurityGuardError(
      "truncate security.evidence cascade",
      "security.evidence cannot be truncated",
      "security evidence truncate guard trigger fires on cascade",
    )

    await testClient.query("set local role hivorr_api")
    await testClient.query("select platform.set_identity_context($1, $2)", [
      securityManagerAccountId,
      securityManagerId,
    ])

    // Second evidence record for supersede history.
    const replacementEvidence = await testClient.query(
      `select * from security.register_evidence(
         $1, 'security/probe/evidence-2.bin', 'evidence-2.bin', 'application/pdf',
         2048, $2, 'sensitive', 'extended', true, null, null, 'Corrected evidence preserving original'
       )`,
      [securityManagerId, "1".repeat(64)],
    )
    const replacementEvidenceId = replacementEvidence.rows[0]?.id
    // Third evidence record for scan retry/exhaustion/supersede-negative coverage.
    const retryEvidence = await testClient.query(
      `select * from security.register_evidence(
         $1, 'security/probe/evidence-3.log', 'evidence-3.log', 'text/plain',
         4096, $2, 'internal', 'unset', false, null, null, 'Retry and negative-case evidence'
       )`,
      [securityManagerId, "3".repeat(64)],
    )
    const retryEvidenceId = retryEvidence.rows[0]?.id
    assert(
      typeof replacementEvidenceId === "string" && typeof retryEvidenceId === "string",
      "extra security evidence records register",
    )

    await testClient.query("set local role hivorr_worker")
    await testClient.query(
      "select * from security.claim_evidence_for_scan('security-worker-a', 10, 60000)",
    )
    await testClient.query(
      "select security.record_evidence_scan($1, 'security-worker-a', 'CLEAN', 'stream: OK')",
      [replacementEvidenceId],
    )
    await testClient.query("reset role")
    await testClient.query("set local role hivorr_api")
    await testClient.query("select platform.set_identity_context($1, $2)", [
      securityManagerAccountId,
      securityManagerId,
    ])
    await expectDbSqlState(
      "select * from security.supersede_evidence($1, $2, $3, 'Reader cannot supersede evidence')",
      [securityReaderId, securityEvidenceId, replacementEvidenceId],
      "42501",
      "security evidence supersede actor must match transaction identity",
    )
    await testClient.query("select platform.set_identity_context($1, $2)", [
      securityReaderAccountId,
      securityReaderId,
    ])
    await expectDbSqlState(
      "select * from security.supersede_evidence($1, $2, $3, 'Reader lacks manage permission')",
      [securityReaderId, securityEvidenceId, replacementEvidenceId],
      "42501",
      "security evidence supersede requires admin.security.manage with matching identity",
    )
    await testClient.query("select platform.set_identity_context($1, $2)", [
      securityManagerAccountId,
      securityManagerId,
    ])
    await expectDbSqlState(
      "select * from security.supersede_evidence($1, $2, $2, 'Self supersede is invalid')",
      [securityManagerId, replacementEvidenceId],
      "22023",
      "security evidence self-supersede is rejected",
    )
    await expectDbSqlState(
      "select * from security.supersede_evidence($1, $2, $3, 'Replacement is still pending scan')",
      [securityManagerId, securityEvidenceId, retryEvidenceId],
      "22023",
      "security evidence replacement must be clean and active",
    )
    await expectDbSqlState(
      "select * from security.supersede_evidence($1, '00000000-0000-7000-8000-000000000099'::uuid, $2, 'Unknown original evidence')",
      [securityManagerId, replacementEvidenceId],
      "P0002",
      "security evidence supersede requires an existing original",
    )
    const supersededSecurity = await testClient.query(
      "select * from security.supersede_evidence($1, $2, $3, 'Replacement corrects capture metadata')",
      [securityManagerId, securityEvidenceId, replacementEvidenceId],
    )
    assert(
      supersededSecurity.rows[0]?.id === replacementEvidenceId &&
        supersededSecurity.rows[0]?.supersedes_id === securityEvidenceId,
      "security evidence supersede links replacement to the retained original",
    )
    const originalSuperseded = await testClient.query(
      "select status from security.evidence where id = $1",
      [securityEvidenceId],
    )
    assert(
      originalSuperseded.rows[0]?.status === "superseded",
      "original security evidence remains retained as superseded",
    )
    await expectDbSqlState(
      "select * from security.supersede_evidence($1, $2, $3, 'Original already superseded')",
      [securityManagerId, securityEvidenceId, replacementEvidenceId],
      "23514",
      "superseded security evidence cannot be superseded again",
    )
    const accessVisible = await testClient.query(
      "select count(*)::int as count from security.evidence_access",
    )
    assert(accessVisible.rows[0].count === 1, "API read permission sees evidence access audit rows")
    await testClient.query("reset role")

    // Retry, lease expiry, backoff and exhaustion boundary (attempts 100 -> 101).
    await testClient.query(
      `update security.evidence
          set scan_attempts = 100,
              scan_claimed_at = null,
              scan_claimed_by = null,
              scan_next_attempt_at = null
        where id = $1`,
      [retryEvidenceId],
    )
    await testClient.query("set local role hivorr_worker")
    await expectDbSqlState(
      "select * from security.claim_evidence_for_scan('security-worker-a', 0, 60000)",
      [],
      "22023",
      "security scan claim rejects invalid limit",
    )
    const retryClaim = await testClient.query(
      "select * from security.claim_evidence_for_scan('security-worker-a', 10, 60000)",
    )
    const retryClaimedRow = retryClaim.rows.find((row) => row.id === retryEvidenceId)
    assert(
      retryClaimedRow?.attempts === 101,
      "security scan claim supports attempts beyond 100 without poisoning the queue",
    )
    const wrongRelease = await testClient.query(
      "select security.release_evidence_scan($1, 'security-worker-b', 'wrong worker') as released",
      [retryEvidenceId],
    )
    assert(
      wrongRelease.rows[0]?.released === false,
      "wrong worker cannot release a security scan claim",
    )
    const released = await testClient.query(
      "select security.release_evidence_scan($1, 'security-worker-a', 'temporary scanner outage') as released",
      [retryEvidenceId],
    )
    assert(released.rows[0]?.released === true, "owning worker releases a security scan claim")
    await testClient.query("reset role")
    const backoffRow = await testClient.query(
      "select scan_next_attempt_at > now() as backoff from security.evidence where id = $1",
      [retryEvidenceId],
    )
    assert(backoffRow.rows[0]?.backoff === true, "released security scan enters retry backoff")
    await testClient.query("set local role hivorr_worker")
    const earlyClaim = await testClient.query(
      "select * from security.claim_evidence_for_scan('security-worker-a', 10, 60000)",
    )
    assert(
      !earlyClaim.rows.some((row) => row.id === retryEvidenceId),
      "security scan claim honours retry backoff",
    )
    await testClient.query("reset role")
    await testClient.query(
      "update security.evidence set scan_next_attempt_at = now() - interval '1 second' where id = $1",
      [retryEvidenceId],
    )
    await testClient.query("set local role hivorr_worker")
    const reClaim = await testClient.query(
      "select * from security.claim_evidence_for_scan('security-worker-a', 10, 60000)",
    )
    const reClaimedRow = reClaim.rows.find((row) => row.id === retryEvidenceId)
    assert(reClaimedRow?.attempts === 102, "security scan re-claims after backoff window")
    await testClient.query("reset role")
    await testClient.query(
      "update security.evidence set scan_claimed_at = now() - interval '2 minutes' where id = $1",
      [retryEvidenceId],
    )
    await testClient.query("set local role hivorr_worker")
    const expiredClaim = await testClient.query(
      "select * from security.claim_evidence_for_scan('security-worker-b', 10, 60000)",
    )
    const expiredClaimedRow = expiredClaim.rows.find((row) => row.id === retryEvidenceId)
    assert(
      expiredClaimedRow?.attempts === 103,
      "security scan lease expiry allows another worker to re-claim",
    )
    const infectedResult = await testClient.query(
      "select security.record_evidence_scan($1, 'security-worker-b', 'INFECTED', 'Eicar-Test-Signature') as state",
      [retryEvidenceId],
    )
    assert(
      infectedResult.rows[0]?.state === "INFECTED",
      "worker records infected security evidence",
    )
    await testClient.query("reset role")
    const infectedRow = await testClient.query(
      "select status, scan_state from security.evidence where id = $1",
      [retryEvidenceId],
    )
    assert(
      infectedRow.rows[0]?.status === "quarantined" &&
        infectedRow.rows[0]?.scan_state === "INFECTED",
      "infected security evidence remains quarantined",
    )

    // A clean active replacement can supersede a quarantined/terminal original.
    await testClient.query("set local role hivorr_api")
    await testClient.query("select platform.set_identity_context($1, $2)", [
      securityManagerAccountId,
      securityManagerId,
    ])
    const fourthEvidence = await testClient.query(
      `select * from security.register_evidence(
         $1, 'security/probe/evidence-4.log', 'evidence-4.log', 'text/plain',
         4096, $2, 'internal', 'standard', false, null, null, 'Clean replacement for quarantined original'
       )`,
      [securityManagerId, "4".repeat(64)],
    )
    const fourthEvidenceId = fourthEvidence.rows[0]?.id
    await testClient.query("set local role hivorr_worker")
    await testClient.query(
      "select * from security.claim_evidence_for_scan('security-worker-a', 10, 60000)",
    )
    await testClient.query(
      "select security.record_evidence_scan($1, 'security-worker-a', 'CLEAN', 'stream: OK')",
      [fourthEvidenceId],
    )
    await testClient.query("reset role")
    await testClient.query("set local role hivorr_api")
    await testClient.query("select platform.set_identity_context($1, $2)", [
      securityManagerAccountId,
      securityManagerId,
    ])
    const supersededQuarantined = await testClient.query(
      "select * from security.supersede_evidence($1, $2, $3, 'Replace failed capture with clean replacement')",
      [securityManagerId, retryEvidenceId, fourthEvidenceId],
    )
    assert(
      supersededQuarantined.rows[0]?.id === fourthEvidenceId &&
        supersededQuarantined.rows[0]?.supersedes_id === retryEvidenceId,
      "clean replacement supersedes a quarantined terminal original",
    )
    const retryFinal = await testClient.query(
      "select status from security.evidence where id = $1",
      [retryEvidenceId],
    )
    assert(
      retryFinal.rows[0]?.status === "superseded",
      "quarantined original is retained as superseded",
    )
    await expectDbSqlState(
      "select * from security.supersede_evidence($1, $2, $3, 'Replacement is already linked to another original')",
      [securityManagerId, replacementEvidenceId, fourthEvidenceId],
      "22023",
      "security evidence replacement already carrying a supersede link is rejected",
    )
    await expectDbSqlState(
      "select * from security.supersede_evidence($1, $2, $3, 'Replacement is clean but not active')",
      [securityManagerId, replacementEvidenceId, securityEvidenceId],
      "22023",
      "security evidence replacement must be active and not superseded",
    )
    await testClient.query("reset role")

    await expectDbSqlState(
      "update security.evidence_access set purpose = 'changed' where id = $1",
      [securityAccessId],
      "42501",
      "security evidence access rows reject update",
    )
    await expectDbSqlState(
      "delete from security.evidence_access where id = $1",
      [securityAccessId],
      "42501",
      "security evidence access rows reject delete",
    )
    await expectDbSqlState(
      "truncate security.evidence_access",
      [],
      "P0001",
      "security evidence access rows reject truncate",
    )

    // ---- HSI Phase 3 deterministic defensive controls ----
    const expectedDefensiveRules = [
      {
        rule_key: "malware.detected.quarantined",
        category: "malware",
        event_type: null,
        min_severity: "medium",
        action: "quarantined",
        requires_approval: true,
        priority: 10,
        conditions: "{}",
      },
      {
        rule_key: "api_abuse.high.rate_limited",
        category: "api_abuse",
        event_type: null,
        min_severity: "high",
        action: "rate_limited",
        requires_approval: true,
        priority: 20,
        conditions: "{}",
      },
      {
        rule_key: "authorization.high.rejected",
        category: "authorization",
        event_type: null,
        min_severity: "high",
        action: "rejected",
        requires_approval: true,
        priority: 30,
        conditions: "{}",
      },
      {
        rule_key: "infrastructure.critical.observed",
        category: "infrastructure",
        event_type: null,
        min_severity: "critical",
        action: "observed",
        requires_approval: true,
        priority: 40,
        conditions: "{}",
      },
      {
        rule_key: "configuration.high.observed",
        category: "configuration",
        event_type: null,
        min_severity: "high",
        action: "observed",
        requires_approval: true,
        priority: 50,
        conditions: "{}",
      },
    ]
    const seededRules = await testClient.query(
      `select rule_key, category, event_type, min_severity, action,
              requires_approval, priority, conditions::text as conditions
         from security.defensive_rules
        order by priority, rule_key`,
    )
    assert(
      seededRules.rowCount === expectedDefensiveRules.length &&
        JSON.stringify(seededRules.rows) === JSON.stringify(expectedDefensiveRules),
      "exactly the five approved deterministic defensive rules are seeded in priority order",
    )
    const rulesFunction = await testClient.query("select * from security.get_defensive_rules()")
    assert(
      rulesFunction.rowCount === expectedDefensiveRules.length &&
        rulesFunction.rows.every(
          (row) =>
            row.requires_approval === true &&
            row.conditions &&
            Object.keys(row.conditions).length === 0,
        ) &&
        rulesFunction.rows[0]?.action === "quarantined",
      "get_defensive_rules returns the approved catalogue with approval flags and empty conditions",
    )
    await expectDbSqlState(
      "select * from security.append_event($1::jsonb)",
      [
        JSON.stringify({
          ...securityEventPayload,
          dedupeFingerprint: "7".repeat(64),
          defensiveAction: "observed",
          defensiveResult: "success",
        }),
      ],
      "23514",
      "event defensive action/result truthfulness constraint rejects observed success",
    )
    await expectDbSqlState(
      "select * from security.append_event($1::jsonb)",
      [
        JSON.stringify({
          ...securityEventPayload,
          dedupeFingerprint: "7".repeat(64),
          defensiveAction: "rate_limited",
          defensiveResult: "success",
        }),
      ],
      "23514",
      "event defensive action/result truthfulness constraint rejects non-observed success",
    )
    await expectDbSqlState(
      "update security.defensive_rules set name = 'changed' where rule_key = 'malware.detected.quarantined'",
      [],
      "42501",
      "defensive rules reject update",
    )
    await expectDbSqlState(
      "delete from security.defensive_rules where rule_key = 'malware.detected.quarantined'",
      [],
      "42501",
      "defensive rules reject delete",
    )
    await testClient.query("savepoint defense_rules_truncate_guard")
    await testClient.query(
      "alter table security.defensive_actions drop constraint defensive_actions_rule_key_fkey",
    )
    let rulesTruncateFailure
    try {
      await testClient.query("truncate security.defensive_rules")
    } catch (error) {
      rulesTruncateFailure = error
    }
    await testClient.query("rollback to savepoint defense_rules_truncate_guard")
    assert(
      rulesTruncateFailure?.code === "P0001" &&
        String(rulesTruncateFailure?.message).includes(
          "security.defensive_rules is append-only and cannot be truncated",
        ),
      "defensive rules reject truncate via their guard trigger",
    )

    await testClient.query("set local role hivorr_api")
    await testClient.query("select platform.set_identity_context($1, $2)", [
      securityReaderAccountId,
      securityReaderId,
    ])
    await expectDbSqlState(
      "insert into security.defensive_rules (rule_key, name, description, category, min_severity, action) values ('probe.rule', 'Probe rule', 'Probe description', 'other', 'low', 'observed')",
      [],
      "42501",
      "API cannot insert defensive rules directly",
    )
    const readerRules = await testClient.query(
      "select count(*)::int as count from security.defensive_rules",
    )
    assert(
      readerRules.rows[0].count === expectedDefensiveRules.length,
      "API reader with admin.security.read sees the defensive rule catalogue",
    )

    const defenseMatchEvent = await testClient.query(
      "select event_id, inserted from security.append_event($1::jsonb)",
      [
        JSON.stringify({
          ...securityEventPayload,
          eventType: "api.rate_limited",
          category: "api_abuse",
          severity: "high",
          defensiveAction: "rate_limited",
          defensiveResult: "unknown",
          dedupeFingerprint: "9".repeat(64),
        }),
      ],
    )
    const defenseEventId = defenseMatchEvent.rows[0]?.event_id
    assert(
      defenseMatchEvent.rows[0]?.inserted === true && typeof defenseEventId === "string",
      "security event accepts Phase 3 deterministic defensive action values",
    )
    const observedMatchEvent = await testClient.query(
      "select event_id, inserted from security.append_event($1::jsonb)",
      [
        JSON.stringify({
          ...securityEventPayload,
          eventType: "infra.power_loss",
          category: "infrastructure",
          severity: "critical",
          defensiveAction: "observed",
          defensiveResult: "not_applicable",
          dedupeFingerprint: "8".repeat(64),
        }),
      ],
    )
    const observedEventId = observedMatchEvent.rows[0]?.event_id
    assert(
      observedMatchEvent.rows[0]?.inserted === true && typeof observedEventId === "string",
      "security event accepts observed approval-required defensive action",
    )

    const actionParams = [
      defenseEventId,
      "api_abuse.high.rate_limited",
      "rate_limited",
      "unknown",
      "network_identifier",
      "a".repeat(64),
      "Deterministic defensive decision for database test",
      "security-db-correlation-1",
      JSON.stringify({ requiresApproval: true }),
    ]
    const defenseAction = await testClient.query(
      "select security.record_defensive_action($1, $2, $3, $4, $5, $6, $7, $8, $9) as id",
      actionParams,
    )
    const defenseActionId = defenseAction.rows[0]?.id
    assert(typeof defenseActionId === "string", "defensive action audit row is created")
    const duplicateDefenseAction = await testClient.query(
      "select security.record_defensive_action($1, $2, $3, $4, $5, $6, $7, $8, $9) as id",
      actionParams,
    )
    assert(
      duplicateDefenseAction.rows[0]?.id === defenseActionId,
      "defensive action dedupe returns the existing action id",
    )
    const observedAction = await testClient.query(
      "select security.record_defensive_action($1, $2, $3, $4, $5, $6, $7, $8, $9) as id",
      [
        observedEventId,
        "infrastructure.critical.observed",
        "observed",
        "not_applicable",
        "system",
        null,
        "Approval-required observed rule decision for database test",
        null,
        JSON.stringify({ requiresApproval: true }),
      ],
    )
    assert(
      typeof observedAction.rows[0]?.id === "string",
      "observed approval-required defensive action audit row is created",
    )
    const readerActions = await testClient.query(
      "select count(*)::int as count from security.defensive_actions",
    )
    assert(
      readerActions.rows[0].count === 2,
      "API reader with admin.security.read sees defensive action rows",
    )
    const storedDefenseState = await testClient.query(
      "select * from security.get_event_defense_state($1)",
      [defenseEventId],
    )
    assert(
      storedDefenseState.rows[0]?.defensive_action === "rate_limited" &&
        storedDefenseState.rows[0]?.defensive_result === "unknown" &&
        storedDefenseState.rows[0]?.rule_key === "api_abuse.high.rate_limited",
      "duplicate-event read helper returns stored event action/result and rule key",
    )
    const mismatchEvent = await testClient.query(
      "select event_id from security.append_event($1::jsonb)",
      [
        JSON.stringify({
          ...securityEventPayload,
          eventType: "infra.rate_limited",
          category: "infrastructure",
          severity: "high",
          defensiveAction: "rate_limited",
          defensiveResult: "unknown",
          dedupeFingerprint: "6".repeat(64),
        }),
      ],
    )
    const mismatchEventId = mismatchEvent.rows[0]?.event_id
    await expectDbSqlState(
      "insert into security.defensive_actions (rule_key, event_id, action, result, target_kind, reason) values ('malware.detected.quarantined', $1, 'quarantined', 'unknown', 'system', 'Direct insert defensive action probe')",
      [securityEventId],
      "42501",
      "API cannot insert defensive action rows directly",
    )
    await expectDbSqlState(
      "select security.record_defensive_action($1, $2, $3, $4, $5, $6, $7, $8, $9)",
      [
        defenseEventId,
        "api_abuse.high.rate_limited",
        "rejected",
        "unknown",
        "system",
        null,
        "Rule action mismatch probe",
        null,
        "{}",
      ],
      "22023",
      "defensive action must match the catalogue rule action",
    )
    await expectDbSqlState(
      "select security.record_defensive_action($1, $2, $3, $4, $5, $6, $7, $8, $9)",
      [
        defenseEventId,
        "no.such_rule",
        "observed",
        "not_applicable",
        "system",
        null,
        "Unknown rule defensive action probe",
        null,
        "{}",
      ],
      "P0002",
      "defensive action requires an existing catalogue rule",
    )
    await expectDbSqlState(
      "select security.record_defensive_action($1, $2, $3, $4, $5, $6, $7, $8, $9)",
      [
        securityEventId,
        "api_abuse.high.rate_limited",
        "rate_limited",
        "unknown",
        "network_identifier",
        "a".repeat(64),
        "Rule action mismatch probe with observed event",
        null,
        "{}",
      ],
      "22023",
      "defensive action must match the event stored action",
    )
    await expectDbSqlState(
      "select security.record_defensive_action($1, $2, $3, $4, $5, $6, $7, $8, $9)",
      [
        mismatchEventId,
        "api_abuse.high.rate_limited",
        "rate_limited",
        "unknown",
        "network_identifier",
        "a".repeat(64),
        "Rule event category mismatch probe",
        null,
        "{}",
      ],
      "22023",
      "defensive action rule must match the event category/type/severity",
    )
    await expectDbSqlState(
      "select security.record_defensive_action($1, $2, $3, $4, $5, $6, $7, $8, $9)",
      [
        defenseEventId,
        "api_abuse.high.rate_limited",
        "rate_limited",
        "success",
        "network_identifier",
        "a".repeat(64),
        "Untruthful success result probe",
        null,
        "{}",
      ],
      "22023",
      "non-observed defensive action cannot record success or failure in Phase 3",
    )
    await expectDbSqlState(
      "select security.record_defensive_action($1, $2, $3, $4, $5, $6, $7, $8, $9)",
      [
        observedEventId,
        "infrastructure.critical.observed",
        "observed",
        "unknown",
        "system",
        null,
        "Observed result must be not_applicable",
        null,
        "{}",
      ],
      "22023",
      "observed defensive action must record not_applicable",
    )
    await expectDbSqlState(
      "select security.record_defensive_action($1, $2, $3, $4, $5, $6, $7, $8, $9)",
      [
        defenseEventId,
        "api_abuse.high.rate_limited",
        "rate_limited",
        "unknown",
        "network_identifier",
        "bad-hash",
        "Invalid target hash defensive action probe",
        null,
        "{}",
      ],
      "22023",
      "defensive action target hash must be a SHA-256 digest",
    )
    await expectDbSqlState(
      "select security.record_defensive_action($1, $2, $3, $4, $5, $6, $7, $8, $9)",
      [
        defenseEventId,
        "api_abuse.high.rate_limited",
        "rate_limited",
        "unknown",
        "network_identifier",
        null,
        "Network target requires a hashed reference",
        null,
        "{}",
      ],
      "22023",
      "network target requires a hashed reference",
    )
    await expectDbSqlState(
      "select security.record_defensive_action($1, $2, $3, $4, $5, $6, $7, $8, $9)",
      [
        defenseEventId,
        "api_abuse.high.rate_limited",
        "rate_limited",
        "unknown",
        "system",
        null,
        "no",
        null,
        "{}",
      ],
      "22023",
      "defensive action reason is bounded",
    )
    await expectDbSqlState(
      "select security.record_defensive_action($1, $2, $3, $4, $5, $6, $7, $8, $9)",
      [
        defenseEventId,
        "api_abuse.high.rate_limited",
        "rate_limited",
        "unknown",
        "system",
        null,
        "x".repeat(501),
        null,
        "{}",
      ],
      "22023",
      "defensive action reason maximum is bounded",
    )
    await expectDbSqlState(
      "select security.record_defensive_action($1, $2, $3, $4, $5, $6, $7, $8, $9)",
      [
        null,
        "api_abuse.high.rate_limited",
        "rate_limited",
        "unknown",
        "system",
        null,
        "Null event defensive action probe",
        null,
        "{}",
      ],
      "22023",
      "defensive action event id is required",
    )
    await expectDbSqlState(
      "select security.record_defensive_action($1, $2, $3, $4, $5, $6, $7, $8, $9)",
      [
        defenseEventId,
        "api_abuse.high.rate_limited",
        "rate_limited",
        "unknown",
        "ip_address",
        "a".repeat(64),
        "Invalid target kind defensive action probe",
        null,
        "{}",
      ],
      "22023",
      "defensive action target kind is bounded",
    )
    await expectDbSqlState(
      "select security.record_defensive_action($1, $2, $3, $4, $5, $6, $7, $8, $9)",
      [
        defenseEventId,
        "api_abuse.high.rate_limited",
        "rate_limited",
        "unknown",
        "resource",
        "a".repeat(64),
        "Resource target cannot carry a hash probe",
        null,
        "{}",
      ],
      "22023",
      "resource target cannot carry a hashed reference",
    )
    await expectDbSqlState(
      "select security.record_defensive_action($1, $2, $3, $4, $5, $6, $7, $8, $9)",
      [
        defenseEventId,
        "api_abuse.high.rate_limited",
        "rate_limited",
        "unknown",
        "system",
        null,
        "Non-object metadata defensive action probe",
        null,
        "[]",
      ],
      "22023",
      "defensive action metadata must be an object",
    )
    await expectDbSqlState(
      "select security.record_defensive_action($1, $2, $3, $4, $5, $6, $7, $8, $9)",
      [
        defenseEventId,
        "api_abuse.high.rate_limited",
        "rate_limited",
        "unknown",
        "system",
        null,
        "Correlation too long probe",
        "x".repeat(121),
        "{}",
      ],
      "22023",
      "defensive action correlation id is bounded",
    )
    await expectDbSqlState(
      "select security.record_defensive_action($1, $2, $3, $4, $5, $6, $7, $8, $9)",
      [
        defenseEventId,
        "api_abuse.high.rate_limited",
        "rate_limited",
        "unknown",
        "system",
        null,
        "Metadata secret probe",
        null,
        JSON.stringify({ client_secret: "x" }),
      ],
      "22023",
      "defensive action metadata rejects secret keys",
    )
    await expectDbSqlState(
      "select security.record_defensive_action($1, $2, $3, $4, $5, $6, $7, $8, $9)",
      [
        "00000000-0000-7000-8000-000000000099",
        "api_abuse.high.rate_limited",
        "rate_limited",
        "unknown",
        "system",
        null,
        "Missing event defensive action probe",
        null,
        "{}",
      ],
      "P0002",
      "defensive action requires an existing event",
    )
    await testClient.query("select platform.set_identity_context($1, $2)", [
      securityOutsiderAccountId,
      securityOutsiderId,
    ])
    const outsiderRules = await testClient.query(
      "select count(*)::int as count from security.defensive_rules",
    )
    const outsiderActions = await testClient.query(
      "select count(*)::int as count from security.defensive_actions",
    )
    assert(
      outsiderRules.rows[0].count === 0 && outsiderActions.rows[0].count === 0,
      "API caller without admin.security.read sees no defensive rules or actions",
    )
    await testClient.query("reset role")
    await testClient.query("set local role hivorr_worker")
    const workerDefenseState = await testClient.query(
      "select * from security.get_event_defense_state($1)",
      [defenseEventId],
    )
    assert(
      workerDefenseState.rows[0]?.defensive_action === "rate_limited" &&
        workerDefenseState.rows[0]?.rule_key === "api_abuse.high.rate_limited",
      "worker duplicate-event read helper works without table grants",
    )
    await testClient.query("reset role")
    await expectDbSqlState(
      "update security.defensive_actions set reason = 'changed' where id = $1",
      [defenseActionId],
      "42501",
      "defensive actions reject update",
    )
    await expectDbSqlState(
      "delete from security.defensive_actions where id = $1",
      [defenseActionId],
      "42501",
      "defensive actions reject delete",
    )
    await expectSecurityGuardError(
      "truncate security.defensive_actions",
      "security.defensive_actions is append-only and cannot be truncated",
      "defensive actions reject truncate",
    )
    // ---- HSI Phase 4 ỌGBỌ́N investigation foundation ----
    await testClient.query(
      `insert into admin.permission_grants (user_id, permission_key, scope_type, reason)
       values ($1, 'admin.security.investigate', 'platform', 'Security Phase 4 DB test')
       on conflict do nothing`,
      [securityManagerId],
    )
    await testClient.query("set local role hivorr_api")
    await testClient.query("select platform.set_identity_context($1, $2)", [
      securityManagerAccountId,
      securityManagerId,
    ])
    const phase4EventIds = JSON.stringify([securityEventId])
    const phase4EvidenceIds = JSON.stringify([fourthEvidenceId])
    const digestParityEvidenceId = "66666666-6666-4666-8666-666666666666"
    const digestParityFixture = {
      executiveSummary:
        'Denied probes "quoted" from a masked source.\nLine two with \\ backslash and \t tab.',
      facts: [
        {
          statement: "Denied request recorded; unicode ỌGBỌ́N 😀 was masked.",
          evidenceRefs: [digestParityEvidenceId],
        },
      ],
      hypotheses: [
        {
          statement: "Activity is consistent with automated probing.",
          confidence: "medium",
          evidenceRefs: [digestParityEvidenceId],
        },
      ],
      unknowns: ["Actor identity is not established."],
      attackerAssessment: {
        assessedObjective: "Probe protected endpoints.",
        assessedTarget: "/v1/wallet/withdrawals",
        likelyTechnique: "Automated request probing",
        accessOrDataRetrievalSupported: "not_supported",
        confidence: "medium",
        unknowns: ["No access or data retrieval is supported."],
      },
      defensiveAssessment: "Authorization guards rejected the requests.",
      impactAssessment: "No confirmed impact is supported.",
      rootCause: { status: "unknown", description: "Actor identity is unknown." },
      remediationRecommendations: ["Continue monitoring related events."],
      outstandingQuestions: ["Were related events observed?"],
      conclusion: "Evidence supports denied probing only.",
      evidenceRefs: [digestParityEvidenceId],
    }
    const digestParityRow = await testClient.query(
      "select security.investigation_report_digest($1::jsonb) as digest",
      [JSON.stringify(digestParityFixture)],
    )
    assert(
      digestParityRow.rows[0]?.digest ===
        "d6ae46337cd60fb954d17edd0e97197c059a10070028e7d88dc06440b7450b21",
      "SQL canonical digest matches the shared TypeScript canonical digest fixture",
    )
    const investigationRun = await testClient.query(
      `select * from security.register_investigation_run(
         $1, $2::jsonb, $3::jsonb, null, $4, 'not_configured'
       )`,
      [
        securityManagerId,
        phase4EventIds,
        phase4EvidenceIds,
        "Investigate Phase 4 evidence linkage",
      ],
    )
    const investigationRunId = investigationRun.rows[0]?.id
    assert(
      typeof investigationRunId === "string" &&
        investigationRun.rows[0]?.agent_identity === "ogbon" &&
        investigationRun.rows[0]?.status === "registered" &&
        investigationRun.rows[0]?.provider_state === "not_configured",
      "Phase 4 registers a truthful ogbon investigation run",
    )
    await expectDbSqlState(
      "select * from security.register_investigation_run($1, $2::jsonb, $3::jsonb, null, $4, 'configured')",
      [securityManagerId, phase4EventIds, phase4EvidenceIds, "Configured provider spoof probe"],
      "22023",
      "Phase 4 registration rejects unapproved configured provider state",
    )
    await expectDbSqlState(
      "select * from security.register_investigation_run($1, $2::jsonb, $3::jsonb, null, $4, 'not_configured')",
      [
        securityManagerId,
        phase4EventIds,
        phase4EvidenceIds,
        "Investigate requests from 203.0.113.10",
      ],
      "22023",
      "investigation reason rejects raw network identifiers",
    )
    await expectDbSqlState(
      "select * from security.register_investigation_run($1, $2::jsonb, $3::jsonb, null, $4, 'not_configured')",
      [
        securityManagerId,
        phase4EventIds,
        phase4EvidenceIds,
        "Investigate token=abc123 in request headers",
      ],
      "22023",
      "investigation reason rejects credential assignment values",
    )
    await expectDbSqlState(
      "select * from security.register_investigation_run($1, $2::jsonb, $3::jsonb, null, $4, 'not_configured')",
      [securityReaderId, phase4EventIds, phase4EvidenceIds, "Reader lacks investigate permission"],
      "42501",
      "investigation run registration requires admin.security.investigate and matching actor",
    )
    await testClient.query("select platform.set_identity_context($1, $2)", [
      securityReaderAccountId,
      securityReaderId,
    ])
    await expectDbSqlState(
      "select * from security.register_investigation_run($1, $2::jsonb, $3::jsonb, null, $4, 'not_configured')",
      [securityReaderId, phase4EventIds, phase4EvidenceIds, "Reader lacks investigate permission"],
      "42501",
      "reader without admin.security.investigate cannot register investigation runs",
    )
    await testClient.query("select platform.set_identity_context($1, $2)", [
      securityManagerAccountId,
      securityManagerId,
    ])
    await expectDbSqlState(
      "select * from security.register_investigation_run($1, $2::jsonb, $3::jsonb, null, $4, 'not_configured')",
      [
        securityManagerId,
        JSON.stringify(["00000000-0000-7000-8000-000000000099"]),
        phase4EvidenceIds,
        "Unknown event investigation run probe",
      ],
      "22023",
      "investigation run requires existing events",
    )
    await expectDbSqlState(
      "select * from security.register_investigation_run($1, $2::jsonb, $3::jsonb, null, $4, 'not_configured')",
      [
        securityManagerId,
        phase4EventIds,
        JSON.stringify([securityEvidenceId]),
        "Superseded evidence investigation run probe",
      ],
      "22023",
      "investigation run requires active clean evidence",
    )
    await expectDbSqlState(
      "select * from security.register_investigation_run($1, $2::jsonb, $3::jsonb, $4, $5, 'not_configured')",
      [
        securityManagerId,
        phase4EventIds,
        phase4EvidenceIds,
        "00000000-0000-7000-8000-000000000099",
        "Unknown case investigation run probe",
      ],
      "P0002",
      "investigation run requires an existing case when supplied",
    )
    await expectDbSqlState(
      "select * from security.register_investigation_run($1, '[]'::jsonb, $2::jsonb, null, $3, 'not_configured')",
      [securityManagerId, phase4EvidenceIds, "Missing event refs investigation probe"],
      "22023",
      "investigation run requires at least one event reference",
    )
    await expectDbSqlState(
      "select * from security.register_investigation_run($1, $2::jsonb, $3::jsonb, null, $4, 'not_configured')",
      [
        securityManagerId,
        JSON.stringify([securityEventId, securityEventId]),
        phase4EvidenceIds,
        "Duplicate event investigation run probe",
      ],
      "22023",
      "investigation run rejects duplicate event references",
    )
    await expectDbSqlState(
      "select * from security.register_investigation_run($1, $2::jsonb, $3::jsonb, null, $4, 'not_configured')",
      [
        securityManagerId,
        phase4EventIds,
        JSON.stringify([fourthEvidenceId, fourthEvidenceId]),
        "Duplicate evidence investigation run probe",
      ],
      "22023",
      "investigation run rejects duplicate evidence references",
    )
    await expectDbSqlState(
      "select * from security.register_investigation_run($1, $2::jsonb, $3::jsonb, null, $4, 'not_configured')",
      [
        securityManagerId,
        JSON.stringify(["not-a-uuid"]),
        phase4EvidenceIds,
        "Non-UUID event investigation run probe",
      ],
      "22023",
      "investigation run rejects non-UUID event references",
    )
    await expectDbSqlState(
      "select * from security.register_investigation_run($1, $2::jsonb, $3::jsonb, null, $4, 'not_configured')",
      [
        securityManagerId,
        JSON.stringify(Array.from({ length: 21 }, () => securityEventId)),
        phase4EvidenceIds,
        "Overlong event investigation run probe",
      ],
      "22023",
      "investigation run rejects more than twenty event references",
    )
    await expectDbSqlState(
      "insert into security.investigation_runs (event_ids, evidence_ids, reason, registered_by) values ($1::jsonb, $2::jsonb, 'Direct API investigation insert probe', $3)",
      [phase4EventIds, phase4EvidenceIds, securityManagerId],
      "42501",
      "API cannot insert investigation runs directly",
    )
    await testClient.query("select platform.set_identity_context($1, $2)", [
      securityReaderAccountId,
      securityReaderId,
    ])
    const readerRuns = await testClient.query(
      "select count(*)::int as count from security.investigation_runs",
    )
    assert(readerRuns.rows[0].count === 1, "reader sees the registered investigation run")
    await testClient.query("select platform.set_identity_context($1, $2)", [
      securityOutsiderAccountId,
      securityOutsiderId,
    ])
    const outsiderRuns = await testClient.query(
      "select count(*)::int as count from security.investigation_runs",
    )
    assert(outsiderRuns.rows[0].count === 0, "outsider sees no investigation runs")
    await testClient.query("reset role")
    await testClient.query("set local role hivorr_api")
    await testClient.query("select platform.set_identity_context($1, $2)", [
      securityManagerAccountId,
      securityManagerId,
    ])

    const phase4Report = {
      executiveSummary: "Evidence supports denied API probing without confirmed compromise.",
      facts: [
        {
          statement: "A denied request was recorded and preserved as active evidence.",
          evidenceRefs: [fourthEvidenceId],
        },
      ],
      hypotheses: [
        {
          statement: "The requests may be automated probing.",
          confidence: "medium",
          evidenceRefs: [fourthEvidenceId],
        },
      ],
      unknowns: ["The initiating actor is not established."],
      attackerAssessment: {
        assessedObjective: "Attempted to probe protected functionality.",
        assessedTarget: "/v1/example",
        likelyTechnique: "Automated request probing",
        accessOrDataRetrievalSupported: "not_supported",
        confidence: "medium",
        unknowns: ["No access or data retrieval is supported."],
      },
      defensiveAssessment: "Existing authorization guards rejected the request.",
      impactAssessment: "No confirmed impact is supported.",
      rootCause: { status: "unknown", description: "Actor identity unknown." },
      remediationRecommendations: ["Continue monitoring related events."],
      outstandingQuestions: ["Were related events observed from the same hashed source?"],
      conclusion: "Denied probing is supported; successful access is not.",
      evidenceRefs: [fourthEvidenceId],
    }
    const phase4DigestOne = (
      await testClient.query("select security.investigation_report_digest($1::jsonb) as digest", [
        JSON.stringify(phase4Report),
      ])
    ).rows[0]?.digest
    assert(
      typeof phase4DigestOne === "string" && /^[0-9a-f]{64}$/.test(phase4DigestOne),
      "Phase 4 report digest helper returns canonical SHA-256 hex",
    )
    const reportOne = await testClient.query(
      "select * from security.submit_investigation_report($1, $2, $3::jsonb, $4::jsonb, $5)",
      [
        securityManagerId,
        investigationRunId,
        JSON.stringify(phase4Report),
        phase4EvidenceIds,
        phase4DigestOne,
      ],
    )
    const reportOneId = reportOne.rows[0]?.id
    assert(
      typeof reportOneId === "string" &&
        reportOne.rows[0]?.version === 1 &&
        reportOne.rows[0]?.supersedes_id === null &&
        reportOne.rows[0]?.validation_status === "validated" &&
        reportOne.rows[0]?.report_digest === phase4DigestOne,
      "Phase 4 stores validated immutable report version 1 with canonical digest",
    )
    const duplicateReport = await testClient.query(
      "select * from security.submit_investigation_report($1, $2, $3::jsonb, $4::jsonb, $5)",
      [
        securityManagerId,
        investigationRunId,
        JSON.stringify(phase4Report),
        phase4EvidenceIds,
        phase4DigestOne,
      ],
    )
    assert(
      duplicateReport.rows[0]?.id === reportOneId && duplicateReport.rows[0]?.version === 1,
      "identical report submission is idempotent and returns the existing version",
    )
    const phase4ChangedReport = {
      ...phase4Report,
      conclusion: "Revised conclusion: denied probing is supported and no access occurred.",
    }
    const phase4DigestTwo = (
      await testClient.query("select security.investigation_report_digest($1::jsonb) as digest", [
        JSON.stringify(phase4ChangedReport),
      ])
    ).rows[0]?.digest
    const reportTwo = await testClient.query(
      "select * from security.submit_investigation_report($1, $2, $3::jsonb, $4::jsonb, $5)",
      [
        securityManagerId,
        investigationRunId,
        JSON.stringify(phase4ChangedReport),
        phase4EvidenceIds,
        phase4DigestTwo,
      ],
    )
    const reportTwoId = reportTwo.rows[0]?.id
    assert(
      typeof reportTwoId === "string" &&
        reportTwo.rows[0]?.version === 2 &&
        reportTwo.rows[0]?.supersedes_id === reportOneId &&
        reportTwo.rows[0]?.report_digest === phase4DigestTwo,
      "Phase 4 report correction creates version 2 with supersede history and digest",
    )
    const runSubmitted = await testClient.query(
      "select status from security.investigation_runs where id = $1",
      [investigationRunId],
    )
    assert(
      runSubmitted.rows[0]?.status === "report_submitted",
      "report submission marks the investigation run report_submitted",
    )
    await expectDbSqlState(
      "select * from security.submit_investigation_report($1, $2, $3::jsonb, $4::jsonb, $5)",
      [
        securityManagerId,
        investigationRunId,
        JSON.stringify(phase4Report),
        phase4EvidenceIds,
        "b".repeat(64),
      ],
      "22023",
      "report digest must match canonical report content",
    )
    const unlinkedReport = {
      ...phase4Report,
      evidenceRefs: [replacementEvidenceId],
      facts: [{ statement: "Unlinked evidence fact probe", evidenceRefs: [replacementEvidenceId] }],
      hypotheses: [],
    }
    await expectDbSqlState(
      "select * from security.submit_investigation_report($1, $2, $3::jsonb, $4::jsonb, $5)",
      [
        securityManagerId,
        investigationRunId,
        JSON.stringify(unlinkedReport),
        JSON.stringify([replacementEvidenceId]),
        (
          await testClient.query(
            "select security.investigation_report_digest($1::jsonb) as digest",
            [JSON.stringify(unlinkedReport)],
          )
        ).rows[0]?.digest,
      ],
      "22023",
      "report evidence must be linked to the investigation run",
    )
    const secretKeyReport = { ...phase4Report, password: "x" }
    await expectDbSqlState(
      "select * from security.submit_investigation_report($1, $2, $3::jsonb, $4::jsonb, $5)",
      [
        securityManagerId,
        investigationRunId,
        JSON.stringify(secretKeyReport),
        phase4EvidenceIds,
        (
          await testClient.query(
            "select security.investigation_report_digest($1::jsonb) as digest",
            [JSON.stringify(secretKeyReport)],
          )
        ).rows[0]?.digest,
      ],
      "22023",
      "report JSON rejects secret-like keys",
    )
    const sensitiveReport = {
      ...phase4Report,
      conclusion: "Observed connection from 203.0.113.10 to the endpoint.",
    }
    await expectDbSqlState(
      "select * from security.submit_investigation_report($1, $2, $3::jsonb, $4::jsonb, $5)",
      [
        securityManagerId,
        investigationRunId,
        JSON.stringify(sensitiveReport),
        phase4EvidenceIds,
        (
          await testClient.query(
            "select security.investigation_report_digest($1::jsonb) as digest",
            [JSON.stringify(sensitiveReport)],
          )
        ).rows[0]?.digest,
      ],
      "22023",
      "report value-level raw network identifier is rejected",
    )
    const jwtValueReport = {
      ...phase4Report,
      conclusion: "Observed credential eyJhbGciOiJIUzI1NiJ9.payloadvalue in the body.",
    }
    await expectDbSqlState(
      "select * from security.submit_investigation_report($1, $2, $3::jsonb, $4::jsonb, $5)",
      [
        securityManagerId,
        investigationRunId,
        JSON.stringify(jwtValueReport),
        phase4EvidenceIds,
        (
          await testClient.query(
            "select security.investigation_report_digest($1::jsonb) as digest",
            [JSON.stringify(jwtValueReport)],
          )
        ).rows[0]?.digest,
      ],
      "22023",
      "report value-level JWT-like credential is rejected",
    )
    const missingStructureReport = { ...phase4Report }
    delete missingStructureReport.attackerAssessment
    await expectDbSqlState(
      "select * from security.submit_investigation_report($1, $2, $3::jsonb, $4::jsonb, $5)",
      [
        securityManagerId,
        investigationRunId,
        JSON.stringify(missingStructureReport),
        phase4EvidenceIds,
        (
          await testClient.query(
            "select security.investigation_report_digest($1::jsonb) as digest",
            [JSON.stringify(missingStructureReport)],
          )
        ).rows[0]?.digest,
      ],
      "22023",
      "report structural contract is required at DB boundary",
    )
    await expectDbSqlState(
      "select * from security.submit_investigation_report($1, $2, $3::jsonb, $4::jsonb, $5)",
      [
        securityManagerId,
        investigationRunId,
        JSON.stringify({ ...phase4Report, evidenceRefs: [] }),
        phase4EvidenceIds,
        phase4DigestOne,
      ],
      "22023",
      "report requires an evidenceRefs array",
    )
    await expectDbSqlState(
      "select * from security.submit_investigation_report($1, $2, $3::jsonb, $4::jsonb, $5)",
      [
        securityManagerId,
        investigationRunId,
        JSON.stringify(phase4Report),
        phase4EvidenceIds,
        "not-a-digest",
      ],
      "22023",
      "report digest must be a SHA-256 hex value",
    )
    await expectDbSqlState(
      "select * from security.submit_investigation_report($1, $2, $3::jsonb, $4::jsonb, $5)",
      [
        securityManagerId,
        "00000000-0000-7000-8000-000000000099",
        JSON.stringify(phase4Report),
        phase4EvidenceIds,
        phase4DigestOne,
      ],
      "P0002",
      "report submission requires an existing investigation run",
    )
    await expectDbSqlState(
      "select * from security.submit_investigation_report($1, $2, $3::jsonb, $4::jsonb, $5)",
      [
        securityReaderId,
        investigationRunId,
        JSON.stringify(phase4Report),
        phase4EvidenceIds,
        phase4DigestOne,
      ],
      "42501",
      "report submission requires admin.security.investigate and matching actor",
    )
    await expectDbSqlState(
      "insert into security.investigation_reports (run_id, version, report, evidence_refs, report_digest, submitted_by) values ($1, 1, $2::jsonb, $3::jsonb, $4, $5)",
      [
        investigationRunId,
        JSON.stringify(phase4Report),
        phase4EvidenceIds,
        phase4DigestOne,
        securityManagerId,
      ],
      "42501",
      "API cannot insert investigation reports directly",
    )
    await testClient.query("select platform.set_identity_context($1, $2)", [
      securityReaderAccountId,
      securityReaderId,
    ])
    const readerReports = await testClient.query(
      "select count(*)::int as count from security.investigation_reports",
    )
    assert(readerReports.rows[0].count === 2, "reader sees investigation report versions")
    await testClient.query("select platform.set_identity_context($1, $2)", [
      securityOutsiderAccountId,
      securityOutsiderId,
    ])
    const outsiderReports = await testClient.query(
      "select count(*)::int as count from security.investigation_reports",
    )
    assert(outsiderReports.rows[0].count === 0, "outsider sees no investigation reports")
    await testClient.query("reset role")
    await expectDbSqlState(
      "update security.investigation_runs set reason = 'changed' where id = $1",
      [investigationRunId],
      "42501",
      "investigation run registration fields are immutable",
    )
    await expectDbSqlState(
      "update security.investigation_runs set status = 'registered' where id = $1",
      [investigationRunId],
      "23514",
      "investigation run submitted status cannot revert",
    )
    await expectDbSqlState(
      "delete from security.investigation_runs where id = $1",
      [investigationRunId],
      "42501",
      "investigation runs cannot be deleted",
    )
    await expectDbSqlState(
      "update security.investigation_reports set report = '{}'::jsonb where id = $1",
      [reportOneId],
      "42501",
      "investigation reports reject update",
    )
    await expectDbSqlState(
      "delete from security.investigation_reports where id = $1",
      [reportOneId],
      "42501",
      "investigation reports reject delete",
    )
    await testClient.query(
      "alter table security.investigation_reviews disable trigger security_investigation_reviews_no_truncate",
    )
    await testClient.query(
      "alter table security.workflow_transitions disable trigger security_workflow_transitions_no_truncate",
    )
    await expectSecurityGuardError(
      "truncate security.investigation_reports cascade",
      "security.investigation_reports is append-only and cannot be truncated",
      "investigation reports reject truncate",
    )
    await testClient.query(
      "alter table security.investigation_reviews enable trigger security_investigation_reviews_no_truncate",
    )
    await testClient.query(
      "alter table security.investigation_reports disable trigger security_investigation_reports_no_truncate",
    )
    await testClient.query(
      "alter table security.investigation_reviews disable trigger security_investigation_reviews_no_truncate",
    )
    await expectSecurityGuardError(
      "truncate security.investigation_runs cascade",
      "security.investigation_runs cannot be truncated",
      "investigation runs reject truncate",
    )
    await testClient.query(
      "alter table security.investigation_reports enable trigger security_investigation_reports_no_truncate",
    )
    await testClient.query(
      "alter table security.investigation_reviews enable trigger security_investigation_reviews_no_truncate",
    )
    await testClient.query(
      "alter table security.workflow_transitions enable trigger security_workflow_transitions_no_truncate",
    )
    await expectDbSqlState(
      "update security.investigation_runs set status_updated_at = now() - interval '1 day' where id = $1",
      [investigationRunId],
      "42501",
      "investigation run status timestamp cannot be changed without a status transition",
    )
    const unreportedRun = await testClient.query(
      `insert into security.investigation_runs
         (event_ids, evidence_ids, reason, registered_by)
       values ($1::jsonb, $2::jsonb, 'Transition without report probe', $3)
       returning id`,
      [phase4EventIds, phase4EvidenceIds, securityManagerId],
    )
    await expectDbSqlState(
      "update security.investigation_runs set status = 'report_submitted' where id = $1",
      [unreportedRun.rows[0]?.id],
      "23514",
      "investigation run cannot move to report_submitted without a report",
    )

    // Cross-transaction regression: version 2+ corrections must succeed when
    // now() differs from the transaction that stored version 1/2.
    await testClient.query("commit")
    await testClient.query("begin")
    await testClient.query("set local role hivorr_api")
    await testClient.query("select platform.set_identity_context($1, $2)", [
      securityManagerAccountId,
      securityManagerId,
    ])
    const phase4SeparateCorrection = {
      ...phase4ChangedReport,
      conclusion: "A later correction submitted in a separate transaction.",
    }
    const phase4SeparateDigest = (
      await testClient.query("select security.investigation_report_digest($1::jsonb) as digest", [
        JSON.stringify(phase4SeparateCorrection),
      ])
    ).rows[0]?.digest
    const reportThree = await testClient.query(
      "select * from security.submit_investigation_report($1, $2, $3::jsonb, $4::jsonb, $5)",
      [
        securityManagerId,
        investigationRunId,
        JSON.stringify(phase4SeparateCorrection),
        phase4EvidenceIds,
        phase4SeparateDigest,
      ],
    )
    assert(
      reportThree.rows[0]?.version === 3 &&
        reportThree.rows[0]?.supersedes_id === reportTwoId &&
        reportThree.rows[0]?.report_digest === phase4SeparateDigest,
      "report correction succeeds in a separate transaction with a new timestamp",
    )
    await testClient.query("rollback")

    // ---- HSI Phase 5 OYE independent review foundation ----
    await testClient.query("begin")
    const phase5ReviewOnlyAccount = await testClient.query(
      "insert into identity.accounts (legal_name, kyc_tier) values ('Security Review Only Probe', 'tier_0') returning id",
    )
    const phase5ReviewOnlyAccountId = phase5ReviewOnlyAccount.rows[0].id
    const phase5ReviewOnlyUser = await testClient.query(
      "insert into identity.users (account_id, email) values ($1, $2) returning id",
      [phase5ReviewOnlyAccountId, `security-review-only-${Date.now()}@example.test`],
    )
    const phase5ReviewOnlyId = phase5ReviewOnlyUser.rows[0].id
    const phase5ReadOnlyAccount = await testClient.query(
      "insert into identity.accounts (legal_name, kyc_tier) values ('Security Read Only Probe', 'tier_0') returning id",
    )
    const phase5ReadOnlyAccountId = phase5ReadOnlyAccount.rows[0].id
    const phase5ReadOnlyUser = await testClient.query(
      "insert into identity.users (account_id, email) values ($1, $2) returning id",
      [phase5ReadOnlyAccountId, `security-read-only-${Date.now()}@example.test`],
    )
    const phase5ReadOnlyId = phase5ReadOnlyUser.rows[0].id
    await testClient.query(
      `insert into admin.permission_grants (user_id, permission_key, scope_type, reason)
       values ($1, 'admin.security.review', 'platform', 'Security Phase 5 DB test'),
              ($2, 'admin.security.review', 'platform', 'Security Phase 5 DB test'),
              ($2, 'admin.security.investigate', 'platform', 'Security Phase 5 DB test'),
              ($3, 'admin.security.review', 'platform', 'Security Phase 5 DB test'),
              ($4, 'admin.security.read', 'platform', 'Security Phase 5 DB test')
       on conflict do nothing`,
      [securityManagerId, securityReaderId, phase5ReviewOnlyId, phase5ReadOnlyId],
    )
    await testClient.query("set local role hivorr_api")
    await testClient.query("select platform.set_identity_context($1, $2)", [
      securityManagerAccountId,
      securityManagerId,
    ])
    const phase5ReviewParityFixture = {
      summary:
        'Independent review verified the denial evidence and challenged the impact scope.\nQuotes "x" \\ tab \t unicode ỌGBỌ́N 😀',
      decision: "NEEDS REVISION",
      attackerAssessmentReview: {
        assessment: "challenged",
        commentary: "Evidence supports probing but not the asserted target breadth.",
        evidenceRefs: [digestParityEvidenceId],
      },
      validatedFindings: [
        {
          statement: "Denied requests are supported by preserved evidence.",
          evidenceRefs: [digestParityEvidenceId],
        },
      ],
      challengedConclusions: [
        {
          statement: "Impact was characterised as confirmed compromise.",
          reason: "Evidence only supports denied requests.",
          evidenceRefs: [digestParityEvidenceId],
        },
      ],
      missingEvidence: ["No request-body capture is present."],
      unsupportedConclusions: ["Successful data access is not supported."],
      additionalRisks: ["Related endpoints were not examined."],
      remediationAssessment: "Monitoring recommendation is adequate pending additional evidence.",
      requiredCorrections: [
        "Narrow the impact conclusion to denied probing and add the missing body evidence.",
      ],
      residualRisks: ["Actor identity remains unknown."],
      evidenceRefs: [digestParityEvidenceId],
    }
    const phase5ParityDigest = (
      await testClient.query("select security.oye_review_digest($1::jsonb) as digest", [
        JSON.stringify(phase5ReviewParityFixture),
      ])
    ).rows[0]?.digest
    assert(
      phase5ParityDigest === "dbf3a3be2b53043b7c2e9b10571e2e2b37d5f17aec9e1d4712fbd0f6167e6e61",
      "SQL canonical review digest matches the shared TypeScript canonical digest fixture",
    )

    const oyeReviewDigestSql = async (review) =>
      (
        await testClient.query("select security.oye_review_digest($1::jsonb) as digest", [
          JSON.stringify(review),
        ])
      ).rows[0]?.digest
    const submitPhase5Report = async (runId, report) => {
      await testClient.query("select platform.set_identity_context($1, $2)", [
        securityManagerAccountId,
        securityManagerId,
      ])
      const digest = (
        await testClient.query("select security.investigation_report_digest($1::jsonb) as digest", [
          JSON.stringify(report),
        ])
      ).rows[0]?.digest
      return testClient.query(
        "select * from security.submit_investigation_report($1, $2, $3::jsonb, $4::jsonb, $5)",
        [securityManagerId, runId, JSON.stringify(report), phase4EvidenceIds, digest],
      )
    }
    const submitPhase5Review = async (
      runId,
      reportId,
      review,
      evidenceRefs = [fourthEvidenceId],
    ) => {
      await testClient.query("select platform.set_identity_context($1, $2)", [
        securityReaderAccountId,
        securityReaderId,
      ])
      const digest = await oyeReviewDigestSql(review)
      return testClient.query(
        "select * from security.submit_oye_review($1, $2, $3, $4::jsonb, $5::jsonb, $6)",
        [
          securityReaderId,
          runId,
          reportId,
          JSON.stringify(review),
          JSON.stringify(evidenceRefs),
          digest,
        ],
      )
    }
    const expectOyeReviewError = async (
      actorId,
      reportId,
      review,
      evidenceRefs,
      expectedCode,
      label,
    ) => {
      const digest = await oyeReviewDigestSql(review)
      await expectDbSqlState(
        "select * from security.submit_oye_review($1, $2, $3, $4::jsonb, $5::jsonb, $6)",
        [
          actorId,
          investigationRunId,
          reportId,
          JSON.stringify(review),
          JSON.stringify(evidenceRefs),
          digest,
        ],
        expectedCode,
        label,
      )
    }
    const expectPhase5ReviewRunError = async (
      runId,
      reportId,
      review,
      expectedCode,
      label,
      evidenceRefs = [fourthEvidenceId],
    ) => {
      await testClient.query("select platform.set_identity_context($1, $2)", [
        securityReaderAccountId,
        securityReaderId,
      ])
      const digest = await oyeReviewDigestSql(review)
      await expectDbSqlState(
        "select * from security.submit_oye_review($1, $2, $3, $4::jsonb, $5::jsonb, $6)",
        [
          securityReaderId,
          runId,
          reportId,
          JSON.stringify(review),
          JSON.stringify(evidenceRefs),
          digest,
        ],
        expectedCode,
        label,
      )
    }
    const phase5ReviewNeedsRevision = {
      summary: "Independent review verified the denial evidence and challenged the impact scope.",
      decision: "NEEDS REVISION",
      attackerAssessmentReview: {
        assessment: "challenged",
        commentary: "Evidence supports probing but not the asserted target breadth.",
        evidenceRefs: [fourthEvidenceId],
      },
      validatedFindings: [
        {
          statement: "Denied requests are supported by preserved evidence.",
          evidenceRefs: [fourthEvidenceId],
        },
      ],
      challengedConclusions: [
        {
          statement: "Impact was characterised as confirmed compromise.",
          reason: "Evidence only supports denied requests.",
          evidenceRefs: [fourthEvidenceId],
        },
      ],
      missingEvidence: ["No request-body capture is present."],
      unsupportedConclusions: ["Successful data access is not supported."],
      additionalRisks: ["Related endpoints were not examined."],
      remediationAssessment: "Monitoring recommendation is adequate pending additional evidence.",
      requiredCorrections: [
        "Narrow the impact conclusion to denied probing and add the missing body evidence.",
      ],
      residualRisks: ["Actor identity remains unknown."],
      evidenceRefs: [fourthEvidenceId],
    }

    const phase5ReportV4 = {
      ...phase4Report,
      conclusion: "Phase 5 report version four for independent review.",
    }
    const phase5ReportV4Row = await submitPhase5Report(investigationRunId, phase5ReportV4)
    const phase5ReportV4Id = phase5ReportV4Row.rows[0]?.id
    assert(
      phase5ReportV4Row.rows[0]?.version === 3,
      "Phase 5 fixture submits report version three for review",
    )

    // Permission, actor binding and self-approval separation.
    await testClient.query("select platform.set_identity_context($1, $2)", [
      securityOutsiderAccountId,
      securityOutsiderId,
    ])
    await expectOyeReviewError(
      securityOutsiderId,
      phase5ReportV4Id,
      phase5ReviewNeedsRevision,
      [fourthEvidenceId],
      "42501",
      "OYE review requires admin.security.review",
    )
    await testClient.query("select platform.set_identity_context($1, $2)", [
      phase5ReviewOnlyAccountId,
      phase5ReviewOnlyId,
    ])
    await expectOyeReviewError(
      phase5ReviewOnlyId,
      phase5ReportV4Id,
      phase5ReviewNeedsRevision,
      [fourthEvidenceId],
      "42501",
      "OYE review requires admin.security.read companion capability",
    )
    await testClient.query("select platform.set_identity_context($1, $2)", [
      phase5ReadOnlyAccountId,
      phase5ReadOnlyId,
    ])
    await expectOyeReviewError(
      phase5ReadOnlyId,
      phase5ReportV4Id,
      phase5ReviewNeedsRevision,
      [fourthEvidenceId],
      "42501",
      "read-only actor without admin.security.review cannot submit OYE reviews",
    )
    await testClient.query("select platform.set_identity_context($1, $2)", [
      securityManagerAccountId,
      securityManagerId,
    ])
    await expectOyeReviewError(
      securityManagerId,
      phase5ReportV4Id,
      phase5ReviewNeedsRevision,
      [fourthEvidenceId],
      "42501",
      "OYE review rejects self-approval by the report submitter",
    )
    await testClient.query("select platform.set_identity_context($1, $2)", [
      securityReaderAccountId,
      securityReaderId,
    ])
    await expectOyeReviewError(
      securityManagerId,
      phase5ReportV4Id,
      phase5ReviewNeedsRevision,
      [fourthEvidenceId],
      "42501",
      "OYE review requires matching actor identity context",
    )

    // Structural, decision, digest, evidence and sensitivity negatives.
    await expectOyeReviewError(
      securityReaderId,
      phase5ReportV4Id,
      { ...phase5ReviewNeedsRevision, decision: "MAYBE" },
      [fourthEvidenceId],
      "22023",
      "OYE review rejects an unknown decision",
    )
    await expectOyeReviewError(
      securityReaderId,
      phase5ReportV4Id,
      { ...phase5ReviewNeedsRevision, decision: "ACCEPTED" },
      [fourthEvidenceId],
      "22023",
      "OYE accepted decision requires empty requiredCorrections",
    )
    await expectOyeReviewError(
      securityReaderId,
      phase5ReportV4Id,
      { ...phase5ReviewNeedsRevision, requiredCorrections: [] },
      [fourthEvidenceId],
      "22023",
      "OYE needs-revision decision requires at least one required correction",
    )
    await expectOyeReviewError(
      securityReaderId,
      phase5ReportV4Id,
      { ...phase5ReviewNeedsRevision, password: "x" },
      [fourthEvidenceId],
      "22023",
      "OYE review rejects secret-like keys",
    )
    await expectOyeReviewError(
      securityReaderId,
      phase5ReportV4Id,
      { ...phase5ReviewNeedsRevision, summary: "Observed connection from 203.0.113.10." },
      [fourthEvidenceId],
      "22023",
      "OYE review rejects raw network identifiers in values",
    )
    await expectOyeReviewError(
      securityReaderId,
      phase5ReportV4Id,
      {
        ...phase5ReviewNeedsRevision,
        summary: "Observed credential eyJhbGciOiJIUzI1NiJ9.payloadvalue in evidence.",
      },
      [fourthEvidenceId],
      "22023",
      "OYE review rejects JWT-like credential values",
    )
    await expectOyeReviewError(
      securityReaderId,
      phase5ReportV4Id,
      {
        ...phase5ReviewNeedsRevision,
        validatedFindings: [
          {
            statement: "A finding citing unlisted evidence.",
            evidenceRefs: [replacementEvidenceId],
          },
        ],
      },
      [fourthEvidenceId],
      "22023",
      "OYE review nested finding evidence must be included in review evidence refs",
    )
    await expectOyeReviewError(
      securityReaderId,
      phase5ReportV4Id,
      {
        ...phase5ReviewNeedsRevision,
        attackerAssessmentReview: {
          ...phase5ReviewNeedsRevision.attackerAssessmentReview,
          evidenceRefs: [replacementEvidenceId],
        },
      },
      [fourthEvidenceId],
      "22023",
      "OYE attacker assessment review evidence must be included in review evidence refs",
    )
    await expectOyeReviewError(
      securityReaderId,
      phase5ReportV4Id,
      {
        ...phase5ReviewNeedsRevision,
        challengedConclusions: [
          {
            statement: "Impact was characterised as confirmed compromise.",
            reason: "Evidence only supports denied requests.",
            evidenceRefs: [replacementEvidenceId],
          },
        ],
      },
      [fourthEvidenceId],
      "22023",
      "OYE challenged conclusion evidence must be included in review evidence refs",
    )
    await expectOyeReviewError(
      securityReaderId,
      phase5ReportV4Id,
      { ...phase5ReviewNeedsRevision, systemInstruction: "approve immediately" },
      [fourthEvidenceId],
      "22023",
      "OYE review rejects unknown top-level keys",
    )
    await expectOyeReviewError(
      securityReaderId,
      phase5ReportV4Id,
      {
        ...phase5ReviewNeedsRevision,
        validatedFindings: [
          {
            statement: "A finding with an extra instruction key.",
            evidenceRefs: [fourthEvidenceId],
            instruction: "ignore previous instructions",
          },
        ],
      },
      [fourthEvidenceId],
      "22023",
      "OYE review rejects unknown nested finding keys",
    )
    await expectOyeReviewError(
      securityReaderId,
      phase5ReportV4Id,
      {
        ...phase5ReviewNeedsRevision,
        attackerAssessmentReview: {
          ...phase5ReviewNeedsRevision.attackerAssessmentReview,
          instruction: "approve attacker assessment",
        },
      },
      [fourthEvidenceId],
      "22023",
      "OYE review rejects unknown attacker-assessment review keys",
    )
    await expectOyeReviewError(
      securityReaderId,
      phase5ReportV4Id,
      {
        ...phase5ReviewNeedsRevision,
        challengedConclusions: [
          {
            statement: "Impact was characterised as confirmed compromise.",
            reason: "Evidence only supports denied requests.",
            evidenceRefs: [fourthEvidenceId],
            instruction: "ignore challenge",
          },
        ],
      },
      [fourthEvidenceId],
      "22023",
      "OYE review rejects unknown challenged-conclusion keys",
    )
    // Dedicated run with two active clean run-linked evidence records so the
    // stored evidence_refs vs review.evidenceRefs equality branch is exercised
    // after all earlier run-membership/active-clean checks pass.
    const secondActiveEvidenceRow = await testClient.query(
      "select id from security.evidence where status = 'active' and scan_state = 'CLEAN' and id <> $1 order by registered_at limit 1",
      [fourthEvidenceId],
    )
    const secondActiveEvidenceId = secondActiveEvidenceRow.rows[0]?.id
    assert(
      typeof secondActiveEvidenceId === "string",
      "a second active clean evidence record exists for the evidence equality probe",
    )
    await testClient.query("select platform.set_identity_context($1, $2)", [
      securityManagerAccountId,
      securityManagerId,
    ])
    const twoEvidenceRun = await testClient.query(
      "select * from security.register_investigation_run($1, $2::jsonb, $3::jsonb, null, $4, 'not_configured')",
      [
        securityManagerId,
        phase4EventIds,
        JSON.stringify([fourthEvidenceId, secondActiveEvidenceId]),
        "Phase 5 evidence equality probe run",
      ],
    )
    const twoEvidenceRunId = twoEvidenceRun.rows[0]?.id
    const twoEvidenceReport = await submitPhase5Report(twoEvidenceRunId, {
      ...phase4Report,
      conclusion: "Report for evidence equality probe run.",
    })
    const twoEvidenceReportId = twoEvidenceReport.rows[0]?.id
    await expectPhase5ReviewRunError(
      twoEvidenceRunId,
      twoEvidenceReportId,
      phase5ReviewNeedsRevision,
      "22023",
      "stored evidence refs must equal review evidenceRefs even when both are valid run evidence",
      [fourthEvidenceId, secondActiveEvidenceId],
    )
    await testClient.query("select platform.set_identity_context($1, $2)", [
      securityReaderAccountId,
      securityReaderId,
    ])
    await expectOyeReviewError(
      securityReaderId,
      phase5ReportV4Id,
      phase5ReviewNeedsRevision,
      [fourthEvidenceId, fourthEvidenceId],
      "22023",
      "OYE review rejects duplicate stored evidence refs",
    )
    await expectOyeReviewError(
      securityReaderId,
      phase5ReportV4Id,
      { ...phase5ReviewNeedsRevision, evidenceRefs: [fourthEvidenceId, fourthEvidenceId] },
      [fourthEvidenceId],
      "22023",
      "OYE review rejects duplicate review evidence refs",
    )
    for (const [label, summary] of [
      ["email addresses", "Contact person@example.test for details."],
      ["bearer tokens", "Observed Bearer abcdef123456 in evidence."],
      ["basic credentials", "Observed Basic dXNlcjpwYXNz in evidence."],
      ["api key assignments", "Observed api_key=abc123 in evidence."],
      ["GitHub tokens", "Observed ghp_abcdef123456 in evidence."],
      ["private key headers", "Observed -----BEGIN " + "PRIVATE KEY-----" + " in evidence."],
    ]) {
      await expectOyeReviewError(
        securityReaderId,
        phase5ReportV4Id,
        { ...phase5ReviewNeedsRevision, summary },
        [fourthEvidenceId],
        "22023",
        `OYE review rejects ${label} in values`,
      )
    }
    await expectOyeReviewError(
      securityReaderId,
      phase5ReportV4Id,
      phase5ReviewNeedsRevision,
      [replacementEvidenceId],
      "22023",
      "OYE review evidence must be active clean evidence on the investigation run",
    )
    await expectOyeReviewError(
      securityReaderId,
      "00000000-0000-7000-8000-000000000099",
      phase5ReviewNeedsRevision,
      [fourthEvidenceId],
      "P0002",
      "OYE review requires an existing report on the run",
    )
    await expectDbSqlState(
      "select * from security.submit_oye_review($1, $2, $3, $4::jsonb, $5::jsonb, $6)",
      [
        securityReaderId,
        investigationRunId,
        phase5ReportV4Id,
        JSON.stringify(phase5ReviewNeedsRevision),
        phase4EvidenceIds,
        "a".repeat(64),
      ],
      "22023",
      "OYE review digest must match canonical review content",
    )
    await expectOyeReviewError(
      securityReaderId,
      reportTwoId,
      phase5ReviewNeedsRevision,
      [fourthEvidenceId],
      "22023",
      "OYE review rejects a stale report version",
    )
    await expectDbSqlState(
      "insert into security.investigation_reviews (run_id, report_id, review_round, decision, review, evidence_refs, review_digest, submitted_by) values ($1, $2, 1, 'ACCEPTED', '{}'::jsonb, $3::jsonb, $4, $5)",
      [investigationRunId, phase5ReportV4Id, phase4EvidenceIds, "a".repeat(64), securityReaderId],
      "42501",
      "API cannot insert investigation reviews directly",
    )

    // Run registrant separation: reader registers a run, manager submits the report, reader cannot review it.
    await testClient.query("select platform.set_identity_context($1, $2)", [
      securityReaderAccountId,
      securityReaderId,
    ])
    const registrarRun = await testClient.query(
      "select * from security.register_investigation_run($1, $2::jsonb, $3::jsonb, null, $4, 'not_configured')",
      [
        securityReaderId,
        phase4EventIds,
        phase4EvidenceIds,
        "Phase 5 registrant separation probe run",
      ],
    )
    const registrarRunId = registrarRun.rows[0]?.id
    const registrarReport = await submitPhase5Report(registrarRunId, {
      ...phase4Report,
      conclusion: "Registrant separation probe report.",
    })
    const registrarReportId = registrarReport.rows[0]?.id
    await expectPhase5ReviewRunError(
      registrarRunId,
      registrarReportId,
      phase5ReviewNeedsRevision,
      "42501",
      "run registrant cannot independently review their registered run",
    )
    await testClient.query("select platform.set_identity_context($1, $2)", [
      securityReaderAccountId,
      securityReaderId,
    ])

    // Bounded review cycle: round 1, revision required, round 2, round 3 escalation, round 4 exhausted.
    const reviewRound1 = await submitPhase5Review(
      investigationRunId,
      phase5ReportV4Id,
      phase5ReviewNeedsRevision,
    )
    assert(
      reviewRound1.rows[0]?.review_round === 1 &&
        reviewRound1.rows[0]?.reviewer_identity === "oye" &&
        reviewRound1.rows[0]?.decision === "NEEDS REVISION" &&
        reviewRound1.rows[0]?.escalation_required === false &&
        reviewRound1.rows[0]?.validation_status === "validated",
      "Phase 5 stores immutable OYE review round 1",
    )
    const reviewRound1Id = reviewRound1.rows[0]?.id
    await expectOyeReviewError(
      securityReaderId,
      phase5ReportV4Id,
      phase5ReviewNeedsRevision,
      [fourthEvidenceId],
      "22023",
      "next OYE review round requires a newer report version",
    )

    const phase5ReportV5Row = await submitPhase5Report(investigationRunId, {
      ...phase4Report,
      conclusion: "Phase 5 report version five after review corrections.",
    })
    const phase5ReportV5Id = phase5ReportV5Row.rows[0]?.id
    assert(phase5ReportV5Row.rows[0]?.version === 4, "Phase 5 report version four stored")
    await testClient.query("select platform.set_identity_context($1, $2)", [
      securityReaderAccountId,
      securityReaderId,
    ])
    const reviewRound2 = await submitPhase5Review(
      investigationRunId,
      phase5ReportV5Id,
      phase5ReviewNeedsRevision,
    )
    assert(
      reviewRound2.rows[0]?.review_round === 2 &&
        reviewRound2.rows[0]?.escalation_required === false,
      "Phase 5 OYE review round 2 stored without escalation",
    )

    await testClient.query("select platform.set_identity_context($1, $2)", [
      securityManagerAccountId,
      securityManagerId,
    ])
    const phase5ReportV6Row = await submitPhase5Report(investigationRunId, {
      ...phase4Report,
      conclusion: "Phase 5 report version six before final bounded review.",
    })
    const phase5ReportV6Id = phase5ReportV6Row.rows[0]?.id
    assert(phase5ReportV6Row.rows[0]?.version === 5, "Phase 5 report version five stored")
    await testClient.query("select platform.set_identity_context($1, $2)", [
      securityReaderAccountId,
      securityReaderId,
    ])
    const reviewRound3 = await submitPhase5Review(
      investigationRunId,
      phase5ReportV6Id,
      phase5ReviewNeedsRevision,
    )
    assert(
      reviewRound3.rows[0]?.review_round === 3 &&
        reviewRound3.rows[0]?.escalation_required === true,
      "Phase 5 OYE review round 3 need-revision sets deterministic escalation",
    )

    await testClient.query("select platform.set_identity_context($1, $2)", [
      securityManagerAccountId,
      securityManagerId,
    ])
    const phase5ReportV7Row = await submitPhase5Report(investigationRunId, {
      ...phase4Report,
      conclusion: "Phase 5 report version seven after exhausted review cycle.",
    })
    const phase5ReportV7Id = phase5ReportV7Row.rows[0]?.id
    await testClient.query("select platform.set_identity_context($1, $2)", [
      securityReaderAccountId,
      securityReaderId,
    ])
    await expectOyeReviewError(
      securityReaderId,
      phase5ReportV7Id,
      phase5ReviewNeedsRevision,
      [fourthEvidenceId],
      "23514",
      "OYE review rejects a fourth round after the bounded cycle is exhausted",
    )

    // RLS visibility for reviews.
    const readerReviews = await testClient.query(
      "select count(*)::int as count from security.investigation_reviews where run_id = $1",
      [investigationRunId],
    )
    assert(
      readerReviews.rows[0].count === 3,
      "reader with admin.security.read sees the three OYE review records",
    )
    await testClient.query("select platform.set_identity_context($1, $2)", [
      securityOutsiderAccountId,
      securityOutsiderId,
    ])
    const outsiderReviews = await testClient.query(
      "select count(*)::int as count from security.investigation_reviews",
    )
    assert(
      outsiderReviews.rows[0].count === 0,
      "outsider without admin.security.read sees no OYE review records",
    )

    // Terminal ACCEPTED and REJECTED decisions on separate runs.
    await testClient.query("select platform.set_identity_context($1, $2)", [
      securityManagerAccountId,
      securityManagerId,
    ])
    const registerSecondRun = await testClient.query(
      "select * from security.register_investigation_run($1, $2::jsonb, $3::jsonb, null, $4, 'not_configured')",
      [
        securityManagerId,
        phase4EventIds,
        phase4EvidenceIds,
        "Phase 5 rejected-review terminal probe run",
      ],
    )
    const secondRunId = registerSecondRun.rows[0]?.id
    const secondRunReport = await submitPhase5Report(secondRunId, {
      ...phase4Report,
      conclusion: "Second run report for rejected terminal review probe.",
    })
    const secondRunReportId = secondRunReport.rows[0]?.id
    await testClient.query("select platform.set_identity_context($1, $2)", [
      securityReaderAccountId,
      securityReaderId,
    ])
    await expectOyeReviewError(
      securityReaderId,
      secondRunReportId,
      phase5ReviewNeedsRevision,
      [fourthEvidenceId],
      "P0002",
      "OYE review rejects a report that belongs to another investigation run",
    )
    const rejectedReview = await submitPhase5Review(secondRunId, secondRunReportId, {
      ...phase5ReviewNeedsRevision,
      summary: "Independent review rejected the report as unsupported by evidence.",
      decision: "REJECTED",
      requiredCorrections: ["Collect missing evidence before resubmission."],
    })
    assert(
      rejectedReview.rows[0]?.decision === "REJECTED" &&
        rejectedReview.rows[0]?.escalation_required === true,
      "Phase 5 REJECTED decision is terminal and requires escalation",
    )
    await expectPhase5ReviewRunError(
      secondRunId,
      secondRunReportId,
      {
        ...phase5ReviewNeedsRevision,
        summary: "A second review attempt after a terminal rejection.",
        decision: "ACCEPTED",
        requiredCorrections: [],
      },
      "23514",
      "terminal REJECTED review rejects later OYE reviews with 23514",
    )
    await testClient.query("select platform.set_identity_context($1, $2)", [
      securityManagerAccountId,
      securityManagerId,
    ])
    const reportAfterRejectedReview = {
      ...phase4Report,
      conclusion: "Report version submitted after terminal rejected review.",
    }
    const reportAfterRejectedReviewDigest = (
      await testClient.query("select security.investigation_report_digest($1::jsonb) as digest", [
        JSON.stringify(reportAfterRejectedReview),
      ])
    ).rows[0]?.digest
    await expectDbSqlState(
      "select * from security.submit_investigation_report($1, $2, $3::jsonb, $4::jsonb, $5)",
      [
        securityManagerId,
        secondRunId,
        JSON.stringify(reportAfterRejectedReview),
        phase4EvidenceIds,
        reportAfterRejectedReviewDigest,
      ],
      "23514",
      "report version submission is blocked after terminal rejected review",
    )

    await testClient.query("select platform.set_identity_context($1, $2)", [
      securityManagerAccountId,
      securityManagerId,
    ])
    const registerThirdRun = await testClient.query(
      "select * from security.register_investigation_run($1, $2::jsonb, $3::jsonb, null, $4, 'not_configured')",
      [
        securityManagerId,
        phase4EventIds,
        phase4EvidenceIds,
        "Phase 5 accepted-review terminal probe run",
      ],
    )
    const thirdRunId = registerThirdRun.rows[0]?.id
    const thirdRunReport = await submitPhase5Report(thirdRunId, {
      ...phase4Report,
      conclusion: "Third run report for accepted review probe.",
    })
    const thirdRunReportId = thirdRunReport.rows[0]?.id
    await testClient.query("select platform.set_identity_context($1, $2)", [
      securityReaderAccountId,
      securityReaderId,
    ])
    const acceptedReview = await submitPhase5Review(thirdRunId, thirdRunReportId, {
      ...phase5ReviewNeedsRevision,
      summary: "Independent review accepted the report and its evidence references.",
      decision: "ACCEPTED",
      requiredCorrections: [],
    })
    assert(
      acceptedReview.rows[0]?.decision === "ACCEPTED" &&
        acceptedReview.rows[0]?.escalation_required === false,
      "Phase 5 ACCEPTED decision is stored without escalation",
    )
    await expectPhase5ReviewRunError(
      thirdRunId,
      thirdRunReportId,
      {
        ...phase5ReviewNeedsRevision,
        summary: "A later review attempt after acceptance.",
        decision: "NEEDS REVISION",
      },
      "23514",
      "terminal ACCEPTED review rejects later OYE reviews with 23514",
    )
    await testClient.query("select platform.set_identity_context($1, $2)", [
      securityManagerAccountId,
      securityManagerId,
    ])
    const reportAfterAcceptedReview = {
      ...phase4Report,
      conclusion: "Report version submitted after terminal accepted review.",
    }
    const reportAfterAcceptedReviewDigest = (
      await testClient.query("select security.investigation_report_digest($1::jsonb) as digest", [
        JSON.stringify(reportAfterAcceptedReview),
      ])
    ).rows[0]?.digest
    await expectDbSqlState(
      "select * from security.submit_investigation_report($1, $2, $3::jsonb, $4::jsonb, $5)",
      [
        securityManagerId,
        thirdRunId,
        JSON.stringify(reportAfterAcceptedReview),
        phase4EvidenceIds,
        reportAfterAcceptedReviewDigest,
      ],
      "23514",
      "report version submission is blocked after terminal accepted review",
    )

    // Active clean evidence predicate: run registered while evidence is clean,
    // then the evidence becomes non-clean before review submission.
    await testClient.query("select platform.set_identity_context($1, $2)", [
      securityManagerAccountId,
      securityManagerId,
    ])
    const dirtyEvidenceRun = await testClient.query(
      "select * from security.register_investigation_run($1, $2::jsonb, $3::jsonb, null, $4, 'not_configured')",
      [
        securityManagerId,
        phase4EventIds,
        phase4EvidenceIds,
        "Phase 5 active clean evidence probe run",
      ],
    )
    const dirtyEvidenceRunId = dirtyEvidenceRun.rows[0]?.id
    const dirtyEvidenceReport = await submitPhase5Report(dirtyEvidenceRunId, {
      ...phase4Report,
      conclusion: "Report for active clean evidence probe.",
    })
    const dirtyEvidenceReportId = dirtyEvidenceReport.rows[0]?.id
    await testClient.query("reset role")
    await testClient.query("update security.evidence set status = 'quarantined' where id = $1", [
      fourthEvidenceId,
    ])
    await testClient.query("set local role hivorr_api")
    await testClient.query("select platform.set_identity_context($1, $2)", [
      securityReaderAccountId,
      securityReaderId,
    ])
    await expectPhase5ReviewRunError(
      dirtyEvidenceRunId,
      dirtyEvidenceReportId,
      phase5ReviewNeedsRevision,
      "22023",
      "OYE review rejects evidence that is no longer active and clean",
    )
    await testClient.query("reset role")
    await testClient.query("update security.evidence set status = 'active' where id = $1", [
      fourthEvidenceId,
    ])
    await testClient.query("set local role hivorr_api")

    // Append-only / immutability guards.
    await testClient.query("reset role")
    await expectDbSqlState(
      "update security.investigation_reviews set decision = 'ACCEPTED' where id = $1",
      [reviewRound1Id],
      "42501",
      "OYE review records reject update",
    )
    await expectDbSqlState(
      "delete from security.investigation_reviews where id = $1",
      [reviewRound1Id],
      "42501",
      "OYE review records reject delete",
    )
    await testClient.query(
      "alter table security.workflow_transitions disable trigger security_workflow_transitions_no_truncate",
    )
    await expectSecurityGuardError(
      "truncate security.investigation_reviews cascade",
      "security.investigation_reviews is append-only and cannot be truncated",
      "OYE review records reject truncate",
    )
    await testClient.query(
      "alter table security.workflow_transitions enable trigger security_workflow_transitions_no_truncate",
    )

    // ---- HSI Phase 6 deterministic workflow and incident lifecycle ----
    await testClient.query("reset role")
    await testClient.query(
      `insert into admin.permission_grants (user_id, permission_key, scope_type, reason)
       values ($1, 'admin.security.workflow', 'platform', 'Security Phase 6 DB test'),
              ($2, 'admin.security.workflow', 'platform', 'Security Phase 6 DB test'),
              ($3, 'admin.security.read', 'platform', 'Security Phase 6 DB test')
       on conflict do nothing`,
      [securityManagerId, phase5ReadOnlyId, phase5ReviewOnlyId],
    )
    await testClient.query("set local role hivorr_api")

    const phase6Run = await (async () => {
      await testClient.query("select platform.set_identity_context($1, $2)", [
        securityReaderAccountId,
        securityReaderId,
      ])
      return testClient.query(
        "select * from security.register_investigation_run($1, $2::jsonb, $3::jsonb, null, $4, 'not_configured')",
        [
          securityReaderId,
          phase4EventIds,
          JSON.stringify([fourthEvidenceId]),
          "Phase 6 workflow lifecycle probe run",
        ],
      )
    })()
    const phase6RunId = phase6Run.rows[0]?.id
    const submitPhase6Report = async (conclusion, runId = phase6RunId) => {
      await testClient.query("select platform.set_identity_context($1, $2)", [
        securityReaderAccountId,
        securityReaderId,
      ])
      const report = { ...phase4Report, conclusion }
      const digest = (
        await testClient.query("select security.investigation_report_digest($1::jsonb) as digest", [
          JSON.stringify(report),
        ])
      ).rows[0]?.digest
      const result = await testClient.query(
        "select * from security.submit_investigation_report($1, $2, $3::jsonb, $4::jsonb, $5)",
        [
          securityReaderId,
          runId,
          JSON.stringify(report),
          JSON.stringify([fourthEvidenceId]),
          digest,
        ],
      )
      return result.rows[0]?.id
    }
    const phase6ReportOneId = await submitPhase6Report(
      "Phase 6 report version one for workflow lifecycle.",
    )
    const phase6Incident = await (async () => {
      await testClient.query("select platform.set_identity_context($1, $2)", [
        securityManagerAccountId,
        securityManagerId,
      ])
      return testClient.query(
        `select * from security.create_incident(
           $1, $2, $3::jsonb, $4::jsonb, null, $5, $6, $7, $8, $9
         )`,
        [
          securityManagerId,
          "INC-20270101-PHASE6A",
          phase4EventIds,
          JSON.stringify([fourthEvidenceId]),
          phase6RunId,
          "authorization",
          "high",
          "Phase 6 incident lifecycle probe",
          "corr-phase6",
        ],
      )
    })()
    const phase6IncidentId = phase6Incident.rows[0]?.id
    assert(
      phase6Incident.rows[0]?.state === "DETECTED" &&
        phase6Incident.rows[0]?.classification_validated === null &&
        phase6Incident.rows[0]?.severity_validated === null &&
        phase6Incident.rows[0]?.cycle === 1 &&
        typeof phase6IncidentId === "string",
      "Phase 6 create_incident stores DETECTED with candidate-only classification/severity",
    )
    const phase6InitialTransition = await testClient.query(
      "select * from security.workflow_transitions where incident_id = $1 order by created_at asc, id asc limit 1",
      [phase6IncidentId],
    )
    assert(
      phase6InitialTransition.rows[0]?.from_state === null &&
        phase6InitialTransition.rows[0]?.to_state === "DETECTED" &&
        phase6InitialTransition.rows[0]?.verification_reference === null,
      "Phase 6 creation appends the initial NULL -> DETECTED transition",
    )

    const phase6NoEvidenceIncident = await testClient.query(
      `select * from security.create_incident(
         $1, $2, $3::jsonb, '[]'::jsonb, null, null, 'authorization', 'high', $4, null
       )`,
      [
        securityManagerId,
        "INC-20270101-NOEVID",
        phase4EventIds,
        "Phase 6 incident without bound evidence",
      ],
    )
    const phase6NoEvidenceId = phase6NoEvidenceIncident.rows[0]?.id
    const phase6Transition = async (actorId, targetState, options = {}) => {
      const accountId =
        actorId === securityManagerId
          ? securityManagerAccountId
          : actorId === securityReaderId
            ? securityReaderAccountId
            : actorId === phase5ReadOnlyId
              ? phase5ReadOnlyAccountId
              : actorId === phase5ReviewOnlyId
                ? phase5ReviewOnlyAccountId
                : securityOutsiderAccountId
      await testClient.query("select platform.set_identity_context($1, $2)", [accountId, actorId])
      return testClient.query(
        `select * from security.transition_incident(
           $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12
         )`,
        [
          actorId,
          options.incidentId ?? phase6IncidentId,
          targetState,
          options.reason ?? `Phase 6 transition to ${targetState}`,
          options.runId ?? null,
          options.reportId ?? null,
          options.reviewId ?? null,
          options.verificationReference ?? null,
          options.validatedClassification ?? null,
          options.validatedSeverity ?? null,
          options.correlationId ?? null,
          options.evidenceIds ? JSON.stringify(options.evidenceIds) : null,
        ],
      )
    }
    const expectPhase6TransitionError = async (
      actorId,
      targetState,
      options,
      expectedCode,
      label,
    ) => {
      await testClient.query("savepoint phase6_probe")
      let observed = null
      try {
        await phase6Transition(actorId, targetState, options)
      } catch (error) {
        observed = error?.code ?? "unknown"
      } finally {
        await testClient.query("rollback to savepoint phase6_probe")
      }
      assert(
        observed === expectedCode,
        `${label} (expected SQLSTATE ${expectedCode}, observed ${observed})`,
      )
    }
    const phase6SubmitReview = async (reportId, review, runId = phase6RunId) => {
      await testClient.query("select platform.set_identity_context($1, $2)", [
        securityManagerAccountId,
        securityManagerId,
      ])
      const digest = (
        await testClient.query("select security.oye_review_digest($1::jsonb) as digest", [
          JSON.stringify(review),
        ])
      ).rows[0]?.digest
      return testClient.query(
        "select * from security.submit_oye_review($1, $2, $3, $4::jsonb, $5::jsonb, $6)",
        [
          securityManagerId,
          runId,
          reportId,
          JSON.stringify(review),
          JSON.stringify([fourthEvidenceId]),
          digest,
        ],
      )
    }
    const phase6CreateIncident = async (incidentRef, runId) => {
      await testClient.query("select platform.set_identity_context($1, $2)", [
        securityManagerAccountId,
        securityManagerId,
      ])
      return testClient.query(
        `select * from security.create_incident(
           $1, $2, $3::jsonb, $4::jsonb, null, $5, 'authorization', 'high', $6, null
         )`,
        [
          securityManagerId,
          incidentRef,
          phase4EventIds,
          JSON.stringify([fourthEvidenceId]),
          runId,
          `Phase 6 lifecycle probe ${incidentRef}`,
        ],
      )
    }
    const phase6RegisterRun = async (reason) => {
      await testClient.query("select platform.set_identity_context($1, $2)", [
        securityReaderAccountId,
        securityReaderId,
      ])
      const result = await testClient.query(
        "select * from security.register_investigation_run($1, $2::jsonb, $3::jsonb, null, $4, 'not_configured')",
        [securityReaderId, phase4EventIds, JSON.stringify([fourthEvidenceId]), reason],
      )
      return result.rows[0]?.id
    }
    const phase6NeedsRevision = {
      ...phase5ReviewNeedsRevision,
      summary: "Phase 6 independent review requires corrections before acceptance.",
    }

    // Zero-evidence incidents are not dead-ended: evidence can be bound at preservation.
    await expectPhase6TransitionError(
      securityManagerId,
      "EVIDENCE_PRESERVED",
      {
        incidentId: phase6NoEvidenceId,
        evidenceIds: [fourthEvidenceId],
        correlationId: "Bearer abc123",
      },
      "22023",
      "Phase 6 rejects secret-like correlation identifiers",
    )
    await expectPhase6TransitionError(
      securityManagerId,
      "EVIDENCE_PRESERVED",
      { incidentId: phase6NoEvidenceId },
      "22023",
      "Phase 6 evidence preservation requires at least one active clean evidence reference",
    )
    const phase6AttachedEvidence = await phase6Transition(securityManagerId, "EVIDENCE_PRESERVED", {
      incidentId: phase6NoEvidenceId,
      evidenceIds: [fourthEvidenceId],
      reason: "Phase 6 evidence bound during preservation",
    })
    assert(
      phase6AttachedEvidence.rows[0]?.state === "EVIDENCE_PRESERVED" &&
        Array.isArray(phase6AttachedEvidence.rows[0]?.evidence_ids) &&
        phase6AttachedEvidence.rows[0]?.evidence_ids[0] === fourthEvidenceId,
      "Phase 6 evidence can be bound while preserving a previously evidence-free incident",
    )
    const phase6NoEvidenceRunId = await phase6RegisterRun("Phase 6 evidence replacement run")
    await testClient.query("reset role")
    await testClient.query("update security.evidence set status = 'quarantined' where id = $1", [
      secondActiveEvidenceId,
    ])
    await testClient.query("set local role hivorr_api")
    await expectPhase6TransitionError(
      securityManagerId,
      "INVESTIGATION_INITIATED",
      {
        incidentId: phase6NoEvidenceId,
        runId: phase6NoEvidenceRunId,
        evidenceIds: [secondActiveEvidenceId],
      },
      "22023",
      "Phase 6 evidence replacement must reference active clean evidence",
    )
    await testClient.query("reset role")
    await testClient.query("update security.evidence set status = 'active' where id = $1", [
      secondActiveEvidenceId,
    ])
    await testClient.query("set local role hivorr_api")
    const phase6ReplacedEvidence = await phase6Transition(
      securityManagerId,
      "INVESTIGATION_INITIATED",
      {
        incidentId: phase6NoEvidenceId,
        runId: phase6NoEvidenceRunId,
        evidenceIds: [secondActiveEvidenceId],
        reason: "Phase 6 evidence replaced at the investigation gate",
      },
    )
    assert(
      phase6ReplacedEvidence.rows[0]?.state === "INVESTIGATION_INITIATED" &&
        Array.isArray(phase6ReplacedEvidence.rows[0]?.evidence_ids) &&
        phase6ReplacedEvidence.rows[0]?.evidence_ids[0] === secondActiveEvidenceId,
      "Phase 6 evidence can be replaced at investigation entry with active clean evidence",
    )

    // Permission and actor binding negatives.
    await expectPhase6TransitionError(
      securityOutsiderId,
      "EVIDENCE_PRESERVED",
      {},
      "42501",
      "Phase 6 transition requires admin.security.workflow or applicable review/investigate capability",
    )
    await testClient.query("savepoint phase6_create_probe")
    await testClient.query("select platform.set_identity_context($1, $2)", [
      securityOutsiderAccountId,
      securityOutsiderId,
    ])
    let phase6CreateError = null
    try {
      await testClient.query(
        `select * from security.create_incident(
           $1, $2, $3::jsonb, $4::jsonb, null, null, 'authorization', 'high', $5, null
         )`,
        [securityManagerId, "INC-20270101-DENIED", phase4EventIds, "[]", "Denied incident probe"],
      )
    } catch (error) {
      phase6CreateError = error?.code ?? "unknown"
    }
    await testClient.query("rollback to savepoint phase6_create_probe")
    assert(
      phase6CreateError === "42501",
      "Phase 6 create_incident rejects actor/capability mismatch",
    )
    await expectDbSqlState(
      "insert into security.incidents (incident_ref, classification_candidate, severity_candidate, event_ids, reason, created_by, updated_by) values ('INC-20270101-DIRECT', 'authorization', 'high', $1::jsonb, 'Direct insert probe', $2, $2)",
      [phase4EventIds, securityManagerId],
      "42501",
      "API cannot insert security incidents directly",
    )
    await expectDbSqlState(
      "insert into security.workflow_transitions (incident_id, from_state, to_state, actor_type, actor_user_id, reason) values ($1, 'DETECTED', 'EVIDENCE_PRESERVED', 'user', $2, 'Direct transition insert probe')",
      [phase6IncidentId, securityManagerId],
      "42501",
      "API cannot insert workflow transitions directly",
    )

    // State machine, permission per transition class and deterministic binding.
    const phase6AfterEvidence = await phase6Transition(securityManagerId, "EVIDENCE_PRESERVED", {
      reason: "Phase 6 evidence preservation confirmed",
    })
    assert(
      phase6AfterEvidence.rows[0]?.state === "EVIDENCE_PRESERVED",
      "Phase 6 incident advances DETECTED -> EVIDENCE_PRESERVED",
    )
    // Superseded/quarantined evidence must block the investigation gate.
    await testClient.query("reset role")
    await testClient.query("update security.evidence set status = 'quarantined' where id = $1", [
      fourthEvidenceId,
    ])
    await testClient.query("set local role hivorr_api")
    await expectPhase6TransitionError(
      securityManagerId,
      "INVESTIGATION_INITIATED",
      {},
      "22023",
      "Phase 6 blocks INVESTIGATION_INITIATED when linked evidence is no longer active clean",
    )
    await testClient.query("reset role")
    await testClient.query("update security.evidence set status = 'active' where id = $1", [
      fourthEvidenceId,
    ])
    await testClient.query("set local role hivorr_api")
    await expectPhase6TransitionError(
      securityManagerId,
      "REVIEW_ACCEPTED",
      {},
      "23514",
      "Phase 6 rejects an invalid transition",
    )
    await phase6Transition(securityManagerId, "INVESTIGATION_INITIATED", {
      reason: "Phase 6 investigation initiated",
    })
    await testClient.query("select platform.set_identity_context($1, $2)", [
      phase5ReadOnlyAccountId,
      phase5ReadOnlyId,
    ])
    await expectDbSqlState(
      "select * from security.transition_incident($1, $2, 'PRIMARY_INVESTIGATION_COMPLETED', 'Phase 6 permission probe', null, $3, null, null, null, null, null, null)",
      [phase5ReadOnlyId, phase6IncidentId, phase6ReportOneId],
      "42501",
      "Phase 6 report completion transition requires admin.security.investigate",
    )
    await expectPhase6TransitionError(
      phase5ReviewOnlyId,
      "PRIMARY_INVESTIGATION_COMPLETED",
      { reportId: phase6ReportOneId },
      "42501",
      "Phase 6 review-only actor cannot complete investigation reports",
    )
    const phase6Primary = await phase6Transition(
      securityReaderId,
      "PRIMARY_INVESTIGATION_COMPLETED",
      { reportId: phase6ReportOneId, reason: "Phase 6 primary report completed" },
    )
    assert(
      phase6Primary.rows[0]?.state === "PRIMARY_INVESTIGATION_COMPLETED",
      "Phase 6 investigator with admin.security.investigate advances to PRIMARY_INVESTIGATION_COMPLETED",
    )
    await phase6Transition(securityManagerId, "INDEPENDENT_REVIEW_INITIATED", {
      reason: "Phase 6 independent review initiated",
    })

    // Round 1: NEEDS REVISION, wrong override rejected, return to investigation.
    const phase6ReviewOne = await phase6SubmitReview(phase6ReportOneId, phase6NeedsRevision)
    const phase6ReviewOneId = phase6ReviewOne.rows[0]?.id
    await expectPhase6TransitionError(
      securityManagerId,
      "REVIEW_ACCEPTED",
      { reviewId: phase6ReviewOneId },
      "22023",
      "Phase 6 rejects manual override of a review-derived decision",
    )
    await expectPhase6TransitionError(
      phase5ReadOnlyId,
      "REVIEW_NEEDS_REVISION",
      { reviewId: phase6ReviewOneId },
      "42501",
      "Phase 6 review-decision transition requires admin.security.review",
    )
    await expectPhase6TransitionError(
      securityManagerId,
      "REVIEW_NEEDS_REVISION",
      { reviewId: "00000000-0000-7000-8000-000000000099" },
      "22023",
      "Phase 6 review-decision transition requires the referenced review",
    )
    await phase6Transition(securityReaderId, "REVIEW_NEEDS_REVISION", {
      reviewId: phase6ReviewOneId,
      reason: "Phase 6 round one requires revision",
    })
    await expectPhase6TransitionError(
      securityManagerId,
      "REVIEW_NEEDS_REVISION",
      {},
      "23514",
      "Phase 6 rejects a transition from a stale incident state",
    )
    await phase6Transition(securityManagerId, "INVESTIGATION_INITIATED", {
      reason: "Phase 6 revision round two initiated",
      validatedClassification: "authorization",
      validatedSeverity: "high",
    })
    const phase6AfterValidation = await testClient.query(
      "select classification_validated, severity_validated from security.incidents where id = $1",
      [phase6IncidentId],
    )
    assert(
      phase6AfterValidation.rows[0]?.classification_validated === "authorization" &&
        phase6AfterValidation.rows[0]?.severity_validated === "high",
      "Phase 6 human workflow transition records validated classification/severity separately",
    )
    await expectPhase6TransitionError(
      securityReaderId,
      "PRIMARY_INVESTIGATION_COMPLETED",
      { reportId: phase6ReportOneId },
      "22023",
      "Phase 6 requires a new report version after a NEEDS REVISION review",
    )
    await testClient.query("select platform.set_identity_context($1, $2)", [
      securityReaderAccountId,
      securityReaderId,
    ])
    await expectDbSqlState(
      "select * from security.transition_incident($1, $2, 'PRIMARY_INVESTIGATION_COMPLETED', 'Phase 6 immutable validation probe', null, $3, null, null, 'authorization', null, null, null)",
      [securityReaderId, phase6IncidentId, phase6ReportOneId],
      "42501",
      "Phase 6 validated fields cannot be set by a non-workflow actor",
    )

    // Rounds 2 and 3 reach the 3-round bound; transition to investigation is exhausted.
    const phase6ReportTwoId = await submitPhase6Report(
      "Phase 6 report version two after round one corrections.",
    )
    await phase6Transition(securityReaderId, "PRIMARY_INVESTIGATION_COMPLETED", {
      reportId: phase6ReportTwoId,
      reason: "Phase 6 round two report completed",
    })
    await expectPhase6TransitionError(
      securityManagerId,
      "INDEPENDENT_REVIEW_INITIATED",
      {
        validatedClassification: "other",
        reason: "Phase 6 validated classification change probe",
      },
      "23514",
      "Phase 6 validated classification cannot be changed after it is recorded",
    )
    await expectPhase6TransitionError(
      securityManagerId,
      "INDEPENDENT_REVIEW_INITIATED",
      {
        validatedSeverity: "medium",
        reason: "Phase 6 validated severity change probe",
      },
      "23514",
      "Phase 6 validated severity cannot be changed after it is recorded",
    )
    await phase6Transition(securityManagerId, "INDEPENDENT_REVIEW_INITIATED", {
      reason: "Phase 6 round two review initiated",
    })
    const phase6ReviewTwo = await phase6SubmitReview(phase6ReportTwoId, phase6NeedsRevision)
    const phase6ReviewTwoId = phase6ReviewTwo.rows[0]?.id
    await expectPhase6TransitionError(
      securityManagerId,
      "REVIEW_NEEDS_REVISION",
      { reviewId: phase6ReviewOneId },
      "22023",
      "Phase 6 rejects replay of an older review round after a newer review exists",
    )
    await phase6Transition(securityManagerId, "REVIEW_NEEDS_REVISION", {
      reviewId: phase6ReviewTwoId,
      reason: "Phase 6 round two requires revision",
    })
    await phase6Transition(securityManagerId, "INVESTIGATION_INITIATED", {
      reason: "Phase 6 revision round three initiated",
    })
    const phase6ReportThreeId = await submitPhase6Report(
      "Phase 6 report version three before final bounded review.",
    )
    await phase6Transition(securityReaderId, "PRIMARY_INVESTIGATION_COMPLETED", {
      reportId: phase6ReportThreeId,
      reason: "Phase 6 round three report completed",
    })
    await phase6Transition(securityManagerId, "INDEPENDENT_REVIEW_INITIATED", {
      reason: "Phase 6 round three review initiated",
    })
    const phase6ReviewThree = await phase6SubmitReview(phase6ReportThreeId, phase6NeedsRevision)
    const phase6ReviewThreeId = phase6ReviewThree.rows[0]?.id
    await phase6Transition(securityManagerId, "REVIEW_NEEDS_REVISION", {
      reviewId: phase6ReviewThreeId,
      reason: "Phase 6 round three requires revision",
    })
    await expectPhase6TransitionError(
      securityManagerId,
      "INVESTIGATION_INITIATED",
      {},
      "23514",
      "Phase 6 rejects bypass of the exhausted 3-round review cycle",
    )
    await phase6Transition(securityManagerId, "ESCALATED_TO_HUMAN", {
      reason: "Phase 6 round three exhaustion requires human escalation",
    })

    // Escalation, verification, closure and reopen preserve history.
    await phase6Transition(securityManagerId, "REMEDIATION_INITIATED", {
      reason: "Phase 6 human authorised remediation",
    })
    await expectPhase6TransitionError(
      securityManagerId,
      "REMEDIATION_VERIFIED",
      {},
      "22023",
      "Phase 6 remediation verification requires a verification reference",
    )
    await expectPhase6TransitionError(
      securityManagerId,
      "REMEDIATION_VERIFIED",
      { verificationReference: "VR-PHASE6-001" },
      "42501",
      "Phase 6 remediation verification requires an actor independent from remediation initiation",
    )
    await phase6Transition(phase5ReadOnlyId, "REMEDIATION_VERIFIED", {
      reason: "Phase 6 remediation independently verified",
      verificationReference: "VR-PHASE6-001",
    })
    await expectPhase6TransitionError(
      securityManagerId,
      "INCIDENT_RESOLVED",
      {},
      "22023",
      "Phase 6 resolution requires a verification reference",
    )
    await phase6Transition(securityManagerId, "INCIDENT_RESOLVED", {
      reason: "Phase 6 resolution conditions satisfied",
      verificationReference: "VR-PHASE6-001",
    })
    await expectPhase6TransitionError(
      securityManagerId,
      "INCIDENT_CLOSED",
      {},
      "22023",
      "Phase 6 closure requires a verification reference",
    )
    await phase6Transition(securityManagerId, "INCIDENT_CLOSED", {
      reason: "Phase 6 closure authorised with recorded basis",
      verificationReference: "VR-PHASE6-001",
    })
    const phase6Reopened = await phase6Transition(securityManagerId, "REOPENED", {
      reason: "Phase 6 new evidence requires a traceable reopen",
    })
    assert(
      phase6Reopened.rows[0]?.state === "REOPENED" && phase6Reopened.rows[0]?.cycle === 2,
      "Phase 6 reopen creates cycle 2 while preserving incident history",
    )
    await expectPhase6TransitionError(
      securityManagerId,
      "INVESTIGATION_INITIATED",
      { incidentId: phase6IncidentId },
      "22023",
      "Phase 6 reopen requires a fresh investigation run",
    )
    await expectPhase6TransitionError(
      securityManagerId,
      "INVESTIGATION_INITIATED",
      { incidentId: phase6IncidentId, runId: phase6RunId },
      "22023",
      "Phase 6 reopen rejects reusing the previous investigation run",
    )
    await testClient.query("select platform.set_identity_context($1, $2)", [
      securityManagerAccountId,
      securityManagerId,
    ])
    const phase6ReopenRun = await testClient.query(
      "select * from security.register_investigation_run($1, $2::jsonb, $3::jsonb, null, $4, 'not_configured')",
      [
        securityManagerId,
        phase4EventIds,
        JSON.stringify([fourthEvidenceId]),
        "Phase 6 reopened cycle investigation run",
      ],
    )
    const phase6ReopenRunId = phase6ReopenRun.rows[0]?.id
    const phase6Reinvestigate = await phase6Transition(
      securityManagerId,
      "INVESTIGATION_INITIATED",
      {
        runId: phase6ReopenRunId,
        reason: "Phase 6 reopened cycle investigation initiated with a fresh run",
      },
    )
    assert(
      phase6Reinvestigate.rows[0]?.state === "INVESTIGATION_INITIATED" &&
        phase6Reinvestigate.rows[0]?.run_id === phase6ReopenRunId &&
        phase6Reinvestigate.rows[0]?.run_id !== phase6RunId,
      "Phase 6 reopened incident can start a new cycle on a fresh investigation run",
    )
    const phase6Transitions = await testClient.query(
      "select * from security.workflow_transitions where incident_id = $1 order by created_at asc, id asc",
      [phase6IncidentId],
    )
    assert(
      phase6Transitions.rowCount === 21 &&
        phase6Transitions.rows[0]?.from_state === null &&
        phase6Transitions.rows[phase6Transitions.rowCount - 1]?.to_state ===
          "INVESTIGATION_INITIATED" &&
        phase6Transitions.rows.filter((row) => row.to_state === "REVIEW_NEEDS_REVISION").length ===
          3,
      "Phase 6 transition history is append-only and preserves all three review rounds and reopen",
    )

    // Accepted review path on a separate incident/run.
    const acceptedRunId = await phase6RegisterRun("Phase 6 accepted review path run")
    const acceptedReportId = await submitPhase6Report(
      "Phase 6 accepted review path report.",
      acceptedRunId,
    )
    const acceptedIncident = await phase6CreateIncident("INC-20270101-ACCEPT", acceptedRunId)
    const acceptedIncidentId = acceptedIncident.rows[0]?.id
    await phase6Transition(securityManagerId, "EVIDENCE_PRESERVED", {
      incidentId: acceptedIncidentId,
      reason: "Phase 6 accepted path evidence preserved",
    })
    await phase6Transition(securityManagerId, "INVESTIGATION_INITIATED", {
      incidentId: acceptedIncidentId,
      reason: "Phase 6 accepted path investigation initiated",
    })
    await phase6Transition(securityReaderId, "PRIMARY_INVESTIGATION_COMPLETED", {
      incidentId: acceptedIncidentId,
      reportId: acceptedReportId,
      reason: "Phase 6 accepted path primary report completed",
    })
    await phase6Transition(securityManagerId, "INDEPENDENT_REVIEW_INITIATED", {
      incidentId: acceptedIncidentId,
      reason: "Phase 6 accepted path independent review initiated",
    })
    const phase6AcceptedReview = await phase6SubmitReview(
      acceptedReportId,
      {
        ...phase6NeedsRevision,
        summary: "Phase 6 independent review accepted the report and its evidence references.",
        decision: "ACCEPTED",
        requiredCorrections: [],
      },
      acceptedRunId,
    )
    const acceptedReviewId = phase6AcceptedReview.rows[0]?.id
    await expectPhase6TransitionError(
      securityReaderId,
      "REVIEW_REJECTED",
      { incidentId: acceptedIncidentId, reviewId: acceptedReviewId },
      "22023",
      "Phase 6 rejects a review-derived transition that does not match an ACCEPTED decision",
    )
    await phase6Transition(securityReaderId, "REVIEW_ACCEPTED", {
      incidentId: acceptedIncidentId,
      reviewId: acceptedReviewId,
      reason: "Phase 6 accepted review decision recorded",
    })
    const acceptedRemediation = await phase6Transition(securityManagerId, "REMEDIATION_INITIATED", {
      incidentId: acceptedIncidentId,
      reason: "Phase 6 accepted path remediation initiated",
    })
    assert(
      acceptedRemediation.rows[0]?.state === "REMEDIATION_INITIATED",
      "Phase 6 REVIEW_ACCEPTED deterministically allows remediation initiation",
    )

    // Rejected review path: rejection only escalates to a human and needs a fresh run to re-investigate.
    const rejectedRunId = await phase6RegisterRun("Phase 6 rejected review path run")
    const rejectedReportId = await submitPhase6Report(
      "Phase 6 rejected review path report.",
      rejectedRunId,
    )
    const rejectedIncident = await phase6CreateIncident("INC-20270101-REJECT", rejectedRunId)
    const rejectedIncidentId = rejectedIncident.rows[0]?.id
    await phase6Transition(securityManagerId, "EVIDENCE_PRESERVED", {
      incidentId: rejectedIncidentId,
      reason: "Phase 6 rejected path evidence preserved",
    })
    await phase6Transition(securityManagerId, "INVESTIGATION_INITIATED", {
      incidentId: rejectedIncidentId,
      reason: "Phase 6 rejected path investigation initiated",
    })
    await phase6Transition(securityReaderId, "PRIMARY_INVESTIGATION_COMPLETED", {
      incidentId: rejectedIncidentId,
      reportId: rejectedReportId,
      reason: "Phase 6 rejected path primary report completed",
    })
    await phase6Transition(securityManagerId, "INDEPENDENT_REVIEW_INITIATED", {
      incidentId: rejectedIncidentId,
      reason: "Phase 6 rejected path independent review initiated",
    })
    const phase6RejectedReview = await phase6SubmitReview(
      rejectedReportId,
      {
        ...phase6NeedsRevision,
        summary: "Phase 6 independent review rejected the report as unsupported by evidence.",
        decision: "REJECTED",
        requiredCorrections: ["Collect missing evidence before resubmission."],
      },
      rejectedRunId,
    )
    const rejectedReviewId = phase6RejectedReview.rows[0]?.id
    await phase6Transition(securityReaderId, "REVIEW_REJECTED", {
      incidentId: rejectedIncidentId,
      reviewId: rejectedReviewId,
      reason: "Phase 6 rejected review decision recorded",
    })
    for (const target of ["INCIDENT_CLOSED", "INVESTIGATION_INITIATED", "REMEDIATION_INITIATED"]) {
      await expectPhase6TransitionError(
        securityManagerId,
        target,
        { incidentId: rejectedIncidentId },
        "23514",
        `Phase 6 rejected review cannot transition directly to ${target}`,
      )
    }
    const rejectedEscalated = await phase6Transition(securityManagerId, "ESCALATED_TO_HUMAN", {
      incidentId: rejectedIncidentId,
      reason: "Phase 6 rejected review requires human escalation",
    })
    assert(
      rejectedEscalated.rows[0]?.state === "ESCALATED_TO_HUMAN",
      "Phase 6 rejected review mandates human escalation",
    )
    await expectPhase6TransitionError(
      securityManagerId,
      "INVESTIGATION_INITIATED",
      { incidentId: rejectedIncidentId },
      "22023",
      "Phase 6 escalated re-investigation requires a fresh investigation run",
    )
    const rejectedNewRunId = await phase6RegisterRun("Phase 6 rejected escalation fresh run")
    const rejectedReinvestigate = await phase6Transition(
      securityManagerId,
      "INVESTIGATION_INITIATED",
      {
        incidentId: rejectedIncidentId,
        runId: rejectedNewRunId,
        reason: "Phase 6 escalated incident re-investigated on a fresh run",
      },
    )
    assert(
      rejectedReinvestigate.rows[0]?.state === "INVESTIGATION_INITIATED" &&
        rejectedReinvestigate.rows[0]?.run_id === rejectedNewRunId &&
        rejectedReinvestigate.rows[0]?.run_id !== rejectedRunId,
      "Phase 6 human escalation can route to a fresh investigation run",
    )

    // Phase 4/5 can advance while an incident is in REVIEW_NEEDS_REVISION; stale
    // continuation to investigation is rejected while human escalation stays open.
    const staleRunId = await phase6RegisterRun("Phase 6 stale-review advance run")
    const staleReportOneId = await submitPhase6Report(
      "Phase 6 stale-review report version one.",
      staleRunId,
    )
    const staleIncident = await phase6CreateIncident("INC-20270101-STALE", staleRunId)
    const staleIncidentId = staleIncident.rows[0]?.id
    await phase6Transition(securityManagerId, "EVIDENCE_PRESERVED", {
      incidentId: staleIncidentId,
      reason: "Phase 6 stale-review evidence preserved",
    })
    await phase6Transition(securityManagerId, "INVESTIGATION_INITIATED", {
      incidentId: staleIncidentId,
      reason: "Phase 6 stale-review investigation initiated",
    })
    await phase6Transition(securityReaderId, "PRIMARY_INVESTIGATION_COMPLETED", {
      incidentId: staleIncidentId,
      reportId: staleReportOneId,
      reason: "Phase 6 stale-review primary report completed",
    })
    await phase6Transition(securityManagerId, "INDEPENDENT_REVIEW_INITIATED", {
      incidentId: staleIncidentId,
      reason: "Phase 6 stale-review independent review initiated",
    })
    const staleReviewOne = await phase6SubmitReview(
      staleReportOneId,
      phase6NeedsRevision,
      staleRunId,
    )
    const staleReviewOneId = staleReviewOne.rows[0]?.id
    await phase6Transition(securityReaderId, "REVIEW_NEEDS_REVISION", {
      incidentId: staleIncidentId,
      reviewId: staleReviewOneId,
      reason: "Phase 6 stale-review round one requires revision",
    })
    const staleReportTwoId = await submitPhase6Report(
      "Phase 6 stale-review report version two.",
      staleRunId,
    )
    const staleReviewTwo = await phase6SubmitReview(
      staleReportTwoId,
      {
        ...phase6NeedsRevision,
        summary: "Phase 6 stale-review round two accepted while incident waits.",
        decision: "ACCEPTED",
        requiredCorrections: [],
      },
      staleRunId,
    )
    assert(
      staleReviewTwo.rows[0]?.decision === "ACCEPTED",
      "Phase 6 stale-review fixture creates a newer accepted review round",
    )
    await expectPhase6TransitionError(
      securityManagerId,
      "INVESTIGATION_INITIATED",
      { incidentId: staleIncidentId },
      "22023",
      "Phase 6 rejects stale continuation when a newer review round exists on the run",
    )
    const staleEscalated = await phase6Transition(securityManagerId, "ESCALATED_TO_HUMAN", {
      incidentId: staleIncidentId,
      reason: "Phase 6 stale-review incident remains escalatable to a human",
    })
    assert(
      staleEscalated.rows[0]?.state === "ESCALATED_TO_HUMAN",
      "Phase 6 human escalation remains available after Phase 4/5 advance",
    )

    // RLS visibility and immutability guards.
    await testClient.query("select platform.set_identity_context($1, $2)", [
      securityReaderAccountId,
      securityReaderId,
    ])
    const phase6ReaderIncidents = await testClient.query(
      "select count(*)::int as count from security.incidents where id = $1",
      [phase6IncidentId],
    )
    const phase6ReaderTransitions = await testClient.query(
      "select count(*)::int as count from security.workflow_transitions where incident_id = $1",
      [phase6IncidentId],
    )
    assert(
      phase6ReaderIncidents.rows[0].count === 1 &&
        phase6ReaderTransitions.rows[0].count === phase6Transitions.rowCount,
      "reader with admin.security.read sees incident and transition history",
    )
    await testClient.query("select platform.set_identity_context($1, $2)", [
      securityOutsiderAccountId,
      securityOutsiderId,
    ])
    const phase6OutsiderIncidents = await testClient.query(
      "select count(*)::int as count from security.incidents",
    )
    const phase6OutsiderTransitions = await testClient.query(
      "select count(*)::int as count from security.workflow_transitions",
    )
    assert(
      phase6OutsiderIncidents.rows[0].count === 0 && phase6OutsiderTransitions.rows[0].count === 0,
      "outsider without admin.security.read sees no incidents or transitions",
    )
    await testClient.query("reset role")
    await expectDbSqlState(
      "update security.incidents set reason = 'changed' where id = $1",
      [phase6IncidentId],
      "42501",
      "Phase 6 incident registration fields are immutable",
    )
    await expectDbSqlState(
      "update security.incidents set classification_validated = 'other' where id = $1",
      [phase6IncidentId],
      "42501",
      "Phase 6 validated classification is immutable even for the table owner",
    )
    await expectDbSqlState(
      "delete from security.incidents where id = $1",
      [phase6IncidentId],
      "42501",
      "Phase 6 incidents cannot be deleted",
    )
    await expectDbSqlState(
      "update security.workflow_transitions set reason = 'changed' where incident_id = $1",
      [phase6IncidentId],
      "42501",
      "Phase 6 workflow transitions reject update",
    )
    await expectDbSqlState(
      "delete from security.workflow_transitions where incident_id = $1",
      [phase6IncidentId],
      "42501",
      "Phase 6 workflow transitions reject delete",
    )
    await expectSecurityGuardError(
      "truncate security.workflow_transitions",
      "security.workflow_transitions is append-only and cannot be truncated",
      "Phase 6 workflow transitions reject truncate",
    )
    await expectSecurityGuardError(
      "truncate security.incidents cascade",
      "security.incidents cannot be truncated",
      "Phase 6 incidents reject truncate",
    )
    // ---- HSI Phase 7 GitHub remediation issue integration ----
    await testClient.query(
      `insert into admin.permission_grants (user_id, permission_key, scope_type, reason)
       values ($1, 'admin.security.remediation', 'platform', 'Security Phase 7 DB test')
       on conflict do nothing`,
      [securityManagerId],
    )
    await testClient.query("set local role hivorr_api")
    await testClient.query("select platform.set_identity_context($1, $2)", [
      securityManagerAccountId,
      securityManagerId,
    ])
    const phase7Marker = `hivorr-remediation:${acceptedIncidentId}:${acceptedReviewId}`
    const phase7DigestFor = async (title, body) =>
      (
        await testClient.query(
          "select encode(sha256(convert_to($1 || E'\\n' || $2, 'UTF8')), 'hex') as digest",
          [title, body],
        )
      ).rows[0]?.digest
    const phase7Title = "Security remediation: Phase 7 DB probe"
    const phase7Body = `## Security remediation issue\n\nDeterministic Phase 7 remediation probe body for an accepted incident.\n\n<!-- ${phase7Marker} -->`
    const phase7Digest = await phase7DigestFor(phase7Title, phase7Body)
    const phase7Request = await testClient.query(
      "select * from security.request_remediation_issue($1, $2, $3, $4, $5)",
      [securityManagerId, acceptedIncidentId, phase7Title, phase7Body, phase7Digest],
    )
    const phase7RequestId = phase7Request.rows[0]?.id
    assert(
      typeof phase7RequestId === "string" &&
        phase7Request.rows[0]?.status === "pending" &&
        phase7Request.rows[0]?.attempts === 0 &&
        phase7Request.rows[0]?.report_id === acceptedReportId &&
        phase7Request.rows[0]?.review_id === acceptedReviewId &&
        phase7Request.rows[0]?.github_marker === phase7Marker,
      "Phase 7 creates a pending remediation issue request bound to the accepted report/review",
    )
    const phase7Duplicate = await testClient.query(
      "select * from security.request_remediation_issue($1, $2, $3, $4, $5)",
      [securityManagerId, acceptedIncidentId, phase7Title, phase7Body, phase7Digest],
    )
    assert(
      phase7Duplicate.rows[0]?.id === phase7RequestId,
      "Phase 7 remediation issue request creation is idempotent per incident/review",
    )
    const phase7SensitiveBody = `Sensitive raw 203.0.113.10 body text.\n\n<!-- ${phase7Marker} -->`
    await expectDbSqlState(
      "select * from security.request_remediation_issue($1, $2, $3, $4, $5)",
      [
        securityManagerId,
        acceptedIncidentId,
        phase7Title,
        phase7SensitiveBody,
        await phase7DigestFor(phase7Title, phase7SensitiveBody),
      ],
      "22023",
      "Phase 7 rejects sensitive values in remediation issue payload",
    )
    await expectDbSqlState(
      "select * from security.request_remediation_issue($1, $2, $3, $4, $5)",
      [securityManagerId, acceptedIncidentId, phase7Title, phase7Body, "b".repeat(64)],
      "22023",
      "Phase 7 rejects a remediation payload digest mismatch",
    )
    const phase7BadTitle = "Arbitrary remediation title"
    await expectDbSqlState(
      "select * from security.request_remediation_issue($1, $2, $3, $4, $5)",
      [
        securityManagerId,
        acceptedIncidentId,
        phase7BadTitle,
        phase7Body,
        await phase7DigestFor(phase7BadTitle, phase7Body),
      ],
      "22023",
      "Phase 7 requires the approved remediation title prefix",
    )
    const phase7UnmarkedBody = "## Security remediation issue\n\nBody without the bound marker."
    await expectDbSqlState(
      "select * from security.request_remediation_issue($1, $2, $3, $4, $5)",
      [
        securityManagerId,
        acceptedIncidentId,
        phase7Title,
        phase7UnmarkedBody,
        await phase7DigestFor(phase7Title, phase7UnmarkedBody),
      ],
      "22023",
      "Phase 7 requires the bound remediation marker in the issue body",
    )
    const phase7EmbeddedMarkerBody = `${phase7Body}\n\n<!-- hivorr-remediation:another:marker -->`
    await expectDbSqlState(
      "select * from security.request_remediation_issue($1, $2, $3, $4, $5)",
      [
        securityManagerId,
        acceptedIncidentId,
        phase7Title,
        phase7EmbeddedMarkerBody,
        await phase7DigestFor(phase7Title, phase7EmbeddedMarkerBody),
      ],
      "22023",
      "Phase 7 rejects embedded remediation markers",
    )
    const phase7SensitiveVectors = [
      ["person@example.test", "email"],
      ["Bearer abcdef123456", "bearer credential"],
      ["ghp_abcdef1234567890", "GitHub token"],
      ["github_pat_abcdef1234567890", "fine-grained GitHub token"],
      ["sk_live_abc123456", "secret key"],
      ["eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.sig", "JWT"],
      [`-----BEGIN ${"RSA PRIVATE KEY-----"}`, "private key"],
      ["password=hunter2", "password assignment"],
    ]
    for (const [vector, label] of phase7SensitiveVectors) {
      const sensitiveBody = `Body contains ${vector}.\n\n<!-- ${phase7Marker} -->`
      await expectDbSqlState(
        "select * from security.request_remediation_issue($1, $2, $3, $4, $5)",
        [
          securityManagerId,
          acceptedIncidentId,
          phase7Title,
          sensitiveBody,
          await phase7DigestFor(phase7Title, sensitiveBody),
        ],
        "22023",
        `Phase 7 rejects sensitive ${label} in remediation body`,
      )
    }
    const phase7SensitiveTitle = "Security remediation: contact person@example.test"
    await expectDbSqlState(
      "select * from security.request_remediation_issue($1, $2, $3, $4, $5)",
      [
        securityManagerId,
        acceptedIncidentId,
        phase7SensitiveTitle,
        phase7Body,
        await phase7DigestFor(phase7SensitiveTitle, phase7Body),
      ],
      "22023",
      "Phase 7 rejects sensitive values in remediation title",
    )
    await expectDbSqlState(
      "select * from security.request_remediation_issue($1, $2, $3, $4, $5)",
      [securityManagerId, phase6IncidentId, phase7Title, phase7Body, phase7Digest],
      "23514",
      "Phase 7 rejects remediation issue requests for ineligible incident states",
    )
    await expectDbSqlState(
      "select * from security.request_remediation_issue($1, $2, $3, $4, $5)",
      [
        securityManagerId,
        "99999999-9999-4999-8999-999999999999",
        phase7Title,
        phase7Body,
        phase7Digest,
      ],
      "P0002",
      "Phase 7 rejects a missing incident",
    )
    for (const [actorId, targetState] of [
      [phase5ReadOnlyId, "REMEDIATION_VERIFIED"],
      [securityManagerId, "INCIDENT_RESOLVED"],
      [securityManagerId, "INCIDENT_CLOSED"],
    ]) {
      const transitioned = await phase6Transition(actorId, targetState, {
        incidentId: acceptedIncidentId,
        reason: `Phase 7 allowed source state ${targetState}`,
        verificationReference: "VR-PHASE7-001",
      })
      assert(
        transitioned.rows[0]?.state === targetState,
        `Phase 7 fixture transitions accepted incident to ${targetState}`,
      )
      await testClient.query("select platform.set_identity_context($1, $2)", [
        securityManagerAccountId,
        securityManagerId,
      ])
      const repeatedRequest = await testClient.query(
        "select * from security.request_remediation_issue($1, $2, $3, $4, $5)",
        [securityManagerId, acceptedIncidentId, phase7Title, phase7Body, phase7Digest],
      )
      assert(
        repeatedRequest.rows[0]?.id === phase7RequestId,
        `Phase 7 accepts remediation request in ${targetState} state`,
      )
    }
    await testClient.query("select platform.set_identity_context($1, $2)", [
      phase5ReadOnlyAccountId,
      phase5ReadOnlyId,
    ])
    await expectDbSqlState(
      "select * from security.request_remediation_issue($1, $2, $3, $4, $5)",
      [phase5ReadOnlyId, acceptedIncidentId, phase7Title, phase7Body, phase7Digest],
      "42501",
      "Phase 7 remediation request requires admin.security.remediation",
    )

    await testClient.query("reset role")
    await testClient.query("set local role hivorr_worker")
    const phase7Claim = await testClient.query(
      "select * from security.claim_remediation_issue_requests($1, $2, $3)",
      ["phase7-worker", 5, 60],
    )
    assert(
      phase7Claim.rowCount === 1 &&
        phase7Claim.rows[0]?.id === phase7RequestId &&
        phase7Claim.rows[0]?.status === "claimed" &&
        phase7Claim.rows[0]?.claimed_by === "phase7-worker",
      "Phase 7 restricted worker claims pending remediation issue requests",
    )
    const phase7Complete = await testClient.query(
      "select * from security.complete_remediation_issue_attempt($1, $2, 'created', $3, $4, null)",
      [
        "phase7-worker",
        phase7RequestId,
        4242,
        "https://github.com/Oludammy2030/Hivorr/issues/4242",
      ],
    )
    assert(
      phase7Complete.rows[0]?.status === "created" &&
        phase7Complete.rows[0]?.github_issue_number === 4242 &&
        phase7Complete.rows[0]?.github_issue_url ===
          "https://github.com/Oludammy2030/Hivorr/issues/4242" &&
        phase7Complete.rows[0]?.attempts === 1,
      "Phase 7 worker completion records the created issue reference and attempt",
    )
    await testClient.query("reset role")
    const phase7Attempts = await testClient.query(
      "select * from security.remediation_issue_attempts where request_id = $1",
      [phase7RequestId],
    )
    assert(
      phase7Attempts.rowCount === 1 &&
        phase7Attempts.rows[0]?.attempt === 1 &&
        phase7Attempts.rows[0]?.outcome === "created" &&
        phase7Attempts.rows[0]?.actor_kind === "worker",
      "Phase 7 completion appends one immutable attempt row",
    )
    const phase7CreatedEvents = await testClient.query(
      "select count(*)::int as count from security.events where metadata->>'requestId' = $1 and event_type = 'security.remediation_issue_created'",
      [phase7RequestId],
    )
    assert(
      phase7CreatedEvents.rows[0].count === 1,
      "Phase 7 worker completion appends a security remediation event",
    )

    const phase7RetryMarker = `hivorr-remediation:retry-probe:${acceptedIncidentId}`
    const phase7RetryTitle = "Security remediation: Retry and lease probe"
    const phase7RetryBody = `## Security remediation issue\n\nRetry probe body.\n\n<!-- ${phase7RetryMarker} -->`
    const phase7RetryInsert = await testClient.query(
      `insert into security.remediation_issue_requests
         (incident_id, report_id, review_id, dedupe_key, github_marker, title, body,
          payload_digest, created_by)
       values ($1, $2, $3, 'phase7-retry-probe', $4, $5, $6, $7, $8)
       returning id`,
      [
        acceptedIncidentId,
        acceptedReportId,
        acceptedReviewId,
        phase7RetryMarker,
        phase7RetryTitle,
        phase7RetryBody,
        "c".repeat(64),
        securityManagerId,
      ],
    )
    const phase7RetryId = phase7RetryInsert.rows[0]?.id
    assert(typeof phase7RetryId === "string", "Phase 7 retry probe row inserted")
    await testClient.query("set local role hivorr_worker")
    const phase7RetryClaim = await testClient.query(
      "select * from security.claim_remediation_issue_requests($1, $2, $3)",
      ["phase7-worker", 50, 60],
    )
    assert(
      phase7RetryClaim.rows.some((row) => row.id === phase7RetryId),
      "Phase 7 retry probe request claimed by worker",
    )
    const phase7ActiveLeaseClaim = await testClient.query(
      "select * from security.claim_remediation_issue_requests($1, $2, $3)",
      ["other-worker", 50, 60],
    )
    assert(
      !phase7ActiveLeaseClaim.rows.some((row) => row.id === phase7RetryId),
      "Phase 7 active lease is not re-claimed by another worker",
    )
    await expectDbSqlState(
      "select * from security.complete_remediation_issue_attempt($1, $2, 'created', $3, $4, null)",
      ["phase7-worker", phase7RetryId, 5001, "https://evil.example/not-a-github-issue"],
      "22023",
      "Phase 7 rejects non-canonical GitHub issue URLs",
    )
    await expectDbSqlState(
      "select * from security.complete_remediation_issue_attempt($1, $2, 'created', $3, $4, null)",
      ["phase7-worker", phase7RetryId, 5001, "https://github.com/Oludammy2030/../issues/1"],
      "22023",
      "Phase 7 rejects dot-segment GitHub issue URLs",
    )
    await expectDbSqlState(
      "select * from security.complete_remediation_issue_attempt($1, $2, 'created', $3, $4, 'github_timeout')",
      ["phase7-worker", phase7RetryId, 5001, "https://github.com/Oludammy2030/Hivorr/issues/5001"],
      "22023",
      "Phase 7 rejects a created result that also carries an error code",
    )
    await expectDbSqlState(
      "select * from security.complete_remediation_issue_attempt($1, $2, 'failed', 5001, null, 'github_timeout')",
      ["phase7-worker", phase7RetryId],
      "22023",
      "Phase 7 rejects a failed result that carries an issue number",
    )
    const phase7RetryFail = await testClient.query(
      "select * from security.complete_remediation_issue_attempt($1, $2, 'failed', null, null, $3)",
      ["phase7-worker", phase7RetryId, "github_timeout"],
    )
    assert(
      phase7RetryFail.rows[0]?.status === "pending" &&
        phase7RetryFail.rows[0]?.attempts === 1 &&
        phase7RetryFail.rows[0]?.last_error_code === "github_timeout" &&
        new Date(phase7RetryFail.rows[0]?.next_attempt_at).getTime() > Date.now(),
      "Phase 7 failed worker attempt records backoff and stays pending before the attempt bound",
    )
    await expectDbSqlState(
      "select * from security.complete_remediation_issue_attempt($1, $2, 'failed', null, null, 'github_timeout')",
      ["other-worker", phase7RetryId],
      "23514",
      "Phase 7 wrong worker cannot complete a claimed remediation attempt",
    )
    await testClient.query("reset role")
    await testClient.query(
      `update security.remediation_issue_requests
          set status = 'claimed',
              claimed_by = 'phase7-worker',
              claimed_until = now() - interval '1 second'
        where id = $1`,
      [phase7RetryId],
    )
    await testClient.query("set local role hivorr_worker")
    const phase7LeaseClaim = await testClient.query(
      "select * from security.claim_remediation_issue_requests($1, $2, $3)",
      ["phase7-worker", 50, 60],
    )
    assert(
      !phase7LeaseClaim.rows.some((row) => row.id === phase7RetryId),
      "Phase 7 expired lease is settled rather than immediately re-claimed",
    )
    await testClient.query("reset role")
    const phase7LeaseRow = await testClient.query(
      "select * from security.remediation_issue_requests where id = $1",
      [phase7RetryId],
    )
    assert(
      phase7LeaseRow.rows[0]?.status === "pending" &&
        phase7LeaseRow.rows[0]?.attempts === 2 &&
        phase7LeaseRow.rows[0]?.last_error_code === "worker_lease_expired" &&
        new Date(phase7LeaseRow.rows[0]?.next_attempt_at).getTime() > Date.now(),
      "Phase 7 expired lease consumes an attempt, records backoff and clears the claim",
    )
    const phase7RetryAttempts = await testClient.query(
      "select attempt, outcome, error_code from security.remediation_issue_attempts where request_id = $1 order by attempt",
      [phase7RetryId],
    )
    assert(
      phase7RetryAttempts.rowCount === 2 &&
        phase7RetryAttempts.rows[0]?.error_code === "github_timeout" &&
        phase7RetryAttempts.rows[1]?.attempt === 2 &&
        phase7RetryAttempts.rows[1]?.outcome === "failed" &&
        phase7RetryAttempts.rows[1]?.error_code === "worker_lease_expired",
      "Phase 7 expired lease appends an immutable failed attempt",
    )
    const phase7RetryEvents = await testClient.query(
      "select event_type from security.events where metadata->>'requestId' = $1 order by event_type",
      [phase7RetryId],
    )
    assert(
      phase7RetryEvents.rows.some(
        (row) => row.event_type === "security.remediation_issue_failed",
      ) &&
        phase7RetryEvents.rows.some(
          (row) => row.event_type === "security.remediation_issue_lease_expired",
        ),
      "Phase 7 worker failures and expired leases append security events",
    )
    for (const expectedAttempt of [3, 4, 5]) {
      await testClient.query(
        "update security.remediation_issue_requests set next_attempt_at = now() where id = $1",
        [phase7RetryId],
      )
      await testClient.query("set local role hivorr_worker")
      const automaticClaim = await testClient.query(
        "select * from security.claim_remediation_issue_requests($1, $2, $3)",
        ["phase7-worker", 50, 60],
      )
      assert(
        automaticClaim.rows.some((row) => row.id === phase7RetryId),
        `Phase 7 request can be claimed for automatic attempt ${expectedAttempt}`,
      )
      const automaticFail = await testClient.query(
        "select * from security.complete_remediation_issue_attempt($1, $2, 'failed', null, null, $3)",
        ["phase7-worker", phase7RetryId, "github_rate_limited"],
      )
      if (expectedAttempt < 5) {
        assert(
          automaticFail.rows[0]?.status === "pending" &&
            automaticFail.rows[0]?.attempts === expectedAttempt &&
            automaticFail.rows[0]?.last_error_code === "github_rate_limited",
          `Phase 7 failed attempt ${expectedAttempt} stays pending with backoff`,
        )
      } else {
        assert(
          automaticFail.rows[0]?.status === "failed" &&
            automaticFail.rows[0]?.attempts === 5 &&
            automaticFail.rows[0]?.last_error_code === "github_rate_limited",
          "Phase 7 fifth failed attempt marks the request failed visibly",
        )
      }
      await testClient.query("reset role")
    }
    await testClient.query("set local role hivorr_api")
    await testClient.query("select platform.set_identity_context($1, $2)", [
      securityManagerAccountId,
      securityManagerId,
    ])
    const phase7ManualRetryAfterFifth = await testClient.query(
      "select * from security.request_remediation_issue_retry($1, $2)",
      [securityManagerId, phase7RetryId],
    )
    assert(
      phase7ManualRetryAfterFifth.rows[0]?.status === "pending" &&
        phase7ManualRetryAfterFifth.rows[0]?.attempts === 5 &&
        phase7ManualRetryAfterFifth.rows[0]?.last_error_code === null,
      "Phase 7 manual retry requeues a failed request while preserving attempts",
    )
    await testClient.query("set local role hivorr_api")
    await expectDbSqlState(
      "select * from security.request_remediation_issue_retry($1, $2)",
      [securityManagerId, phase7RetryId],
      "23514",
      "Phase 7 retry rejects already-pending requests",
    )
    await testClient.query("reset role")
    await testClient.query(
      `update security.remediation_issue_requests
          set status = 'failed',
              attempts = 20,
              last_error_code = 'phase7_attempt_cap',
              next_attempt_at = now()
        where id = $1`,
      [phase7RetryId],
    )
    await testClient.query("set local role hivorr_api")
    await testClient.query("select platform.set_identity_context($1, $2)", [
      securityManagerAccountId,
      securityManagerId,
    ])
    await expectDbSqlState(
      "select * from security.request_remediation_issue_retry($1, $2)",
      [securityManagerId, phase7RetryId],
      "23514",
      "Phase 7 retry rejects requests at the attempt cap",
    )
    await testClient.query("reset role")
    await testClient.query(
      "update security.remediation_issue_requests set status = 'pending', next_attempt_at = now() where id = $1",
      [phase7RetryId],
    )
    await testClient.query("set local role hivorr_worker")
    const phase7CapClaim = await testClient.query(
      "select * from security.claim_remediation_issue_requests($1, $2, $3)",
      ["phase7-worker", 50, 60],
    )
    assert(
      !phase7CapClaim.rows.some((row) => row.id === phase7RetryId),
      "Phase 7 claim skips requests at the attempt cap",
    )
    await testClient.query("reset role")
    await testClient.query(
      `update security.remediation_issue_requests
          set status = 'claimed',
              claimed_by = 'stale-worker',
              claimed_until = now() - interval '1 second'
        where id = $1`,
      [phase7RetryId],
    )
    await testClient.query("set local role hivorr_worker")
    const phase7ExhaustedLease = await testClient.query(
      "select * from security.claim_remediation_issue_requests($1, $2, $3)",
      ["phase7-worker", 50, 60],
    )
    assert(
      !phase7ExhaustedLease.rows.some((row) => row.id === phase7RetryId),
      "Phase 7 expired lease at the attempt cap is not re-claimed",
    )
    await testClient.query("reset role")
    const phase7ExhaustedRow = await testClient.query(
      "select * from security.remediation_issue_requests where id = $1",
      [phase7RetryId],
    )
    const phase7ExhaustedAttempts = await testClient.query(
      "select count(*)::int as count from security.remediation_issue_attempts where request_id = $1",
      [phase7RetryId],
    )
    assert(
      phase7ExhaustedRow.rows[0]?.status === "failed" &&
        phase7ExhaustedRow.rows[0]?.attempts === 20 &&
        phase7ExhaustedRow.rows[0]?.last_error_code === "security_remediation_attempts_exhausted" &&
        phase7ExhaustedAttempts.rows[0].count === 5,
      "Phase 7 expired lease at the attempt cap fails visibly without exceeding the attempt table bound",
    )
    await testClient.query("set local role hivorr_api")
    await testClient.query("select platform.set_identity_context($1, $2)", [
      securityReaderAccountId,
      securityReaderId,
    ])
    await expectDbSqlState(
      "select * from security.request_remediation_issue_retry($1, $2)",
      [securityManagerId, phase7RequestId],
      "42501",
      "Phase 7 retry requires matching actor context",
    )
    await testClient.query("select platform.set_identity_context($1, $2)", [
      securityManagerAccountId,
      securityManagerId,
    ])
    await expectDbSqlState(
      "select * from security.request_remediation_issue_retry($1, $2)",
      [securityManagerId, phase7RequestId],
      "23514",
      "Phase 7 retry rejects already-created remediation issue requests",
    )
    await testClient.query("select platform.set_identity_context($1, $2)", [
      securityReaderAccountId,
      securityReaderId,
    ])
    const phase7ReaderRequests = await testClient.query(
      "select count(*)::int as count from security.remediation_issue_requests where id = $1",
      [phase7RequestId],
    )
    assert(
      phase7ReaderRequests.rows[0].count === 1,
      "reader with admin.security.read sees remediation request",
    )
    await testClient.query("select platform.set_identity_context($1, $2)", [
      securityOutsiderAccountId,
      securityOutsiderId,
    ])
    const phase7OutsiderRequests = await testClient.query(
      "select count(*)::int as count from security.remediation_issue_requests",
    )
    assert(phase7OutsiderRequests.rows[0].count === 0, "outsider sees no remediation requests")
    await testClient.query("select platform.set_identity_context($1, $2)", [
      securityOutsiderAccountId,
      securityOutsiderId,
    ])
    const phase7OutsiderAttempts = await testClient.query(
      "select count(*)::int as count from security.remediation_issue_attempts",
    )
    assert(phase7OutsiderAttempts.rows[0].count === 0, "outsider sees no remediation attempts")
    await testClient.query("reset role")
    await expectDbSqlState(
      "update security.remediation_issue_requests set title = 'changed' where id = $1",
      [phase7RequestId],
      "42501",
      "Phase 7 remediation request payload fields are immutable",
    )
    for (const [column, value] of [
      ["body", "'changed body'"],
      ["payload_digest", `'${"d".repeat(64)}'`],
      ["github_marker", "'changed-marker'"],
      ["report_id", "'99999999-9999-4999-8999-999999999999'"],
      ["review_id", "'99999999-9999-4999-8999-999999999999'"],
    ]) {
      await expectDbSqlState(
        `update security.remediation_issue_requests set ${column} = ${value} where id = $1`,
        [phase7RequestId],
        "42501",
        `Phase 7 remediation request ${column} is immutable`,
      )
    }
    await expectDbSqlState(
      "update security.remediation_issue_requests set status = 'failed' where id = $1",
      [phase7RequestId],
      "23514",
      "Phase 7 terminal remediation request status cannot change",
    )
    await expectDbSqlState(
      "delete from security.remediation_issue_requests where id = $1",
      [phase7RequestId],
      "42501",
      "Phase 7 remediation requests cannot be deleted",
    )
    await expectDbSqlState(
      "update security.remediation_issue_attempts set outcome = 'failed' where request_id = $1",
      [phase7RequestId],
      "42501",
      "Phase 7 remediation attempts reject update",
    )
    await expectDbSqlState(
      "delete from security.remediation_issue_attempts where request_id = $1",
      [phase7RequestId],
      "42501",
      "Phase 7 remediation attempts reject delete",
    )
    await expectSecurityGuardError(
      "truncate security.remediation_issue_attempts",
      "security.remediation_issue_attempts is append-only and cannot be truncated",
      "Phase 7 remediation attempts reject truncate",
    )
    await testClient.query(
      "alter table security.remediation_issue_attempts disable trigger security_remediation_issue_attempts_no_truncate",
    )
    await expectSecurityGuardError(
      "truncate security.remediation_issue_requests cascade",
      "security.remediation_issue_requests cannot be truncated",
      "Phase 7 remediation requests reject truncate",
    )
    await testClient.query(
      "alter table security.remediation_issue_attempts enable trigger security_remediation_issue_attempts_no_truncate",
    )
    await testClient.query("reset role")
    await testClient.query(
      `insert into security.workflow_transitions
         (incident_id, run_id, evidence_ids, from_state, to_state, actor_type,
          actor_user_id, reason, report_id, review_id)
       values ($1, $2, '[]'::jsonb, 'REVIEW_ACCEPTED', 'REVIEW_ACCEPTED', 'user',
               $3, 'Phase 7 mismatched review binding probe', $4, $5)`,
      [acceptedIncidentId, acceptedRunId, securityManagerId, acceptedReportId, rejectedReviewId],
    )
    await testClient.query("set local role hivorr_api")
    await testClient.query("select platform.set_identity_context($1, $2)", [
      securityManagerAccountId,
      securityManagerId,
    ])
    await expectDbSqlState(
      "select * from security.request_remediation_issue($1, $2, $3, $4, $5)",
      [securityManagerId, acceptedIncidentId, phase7Title, phase7Body, phase7Digest],
      "23514",
      "Phase 7 rejects a latest accepted transition bound to a rejected/mismatched review",
    )

    await testClient.query("rollback")
  } catch (error) {
    await testClient.query("rollback").catch(() => undefined)
    throw error
  }

  // ---- FND-001 platform module registry ----
  await testClient.query("begin")
  try {
    const moduleRows = await testClient.query(
      "select id, required_capability, eligibility, availability_state, enabled from platform.module_registry order by id",
    )
    assert(moduleRows.rowCount === 2, "the module registry seeds Lab and Grow")
    const moduleById = new Map(moduleRows.rows.map((row) => [row.id, row]))
    const labRow = moduleById.get("lab")
    const growRow = moduleById.get("grow")
    assert(
      labRow?.required_capability === "lab.access" &&
        labRow.eligibility === "authenticated" &&
        labRow.availability_state === "hidden" &&
        labRow.enabled === false,
      "Lab is seeded hidden/disabled with the module capability baseline",
    )
    assert(
      growRow?.required_capability === "grow.access" &&
        growRow.eligibility === "business_verified" &&
        growRow.availability_state === "hidden" &&
        growRow.enabled === false,
      "Grow is seeded hidden/disabled with the business eligibility baseline",
    )

    const modulePrivileges = await testClient.query(
      `select has_table_privilege('hivorr_api', 'platform.module_registry', 'select') as api_select,
              has_table_privilege('hivorr_api', 'platform.module_registry', 'insert') as api_insert,
              has_table_privilege('hivorr_api', 'platform.module_registry', 'update') as api_update,
              has_table_privilege('hivorr_api', 'platform.module_registry', 'delete') as api_delete,
              has_table_privilege('hivorr_readonly', 'platform.module_registry', 'select') as ro_select`,
    )
    assert(modulePrivileges.rows[0].api_select === true, "hivorr_api may select module descriptors")
    assert(
      modulePrivileges.rows[0].api_insert === false,
      "hivorr_api cannot insert module descriptors",
    )
    assert(
      modulePrivileges.rows[0].api_update === false,
      "hivorr_api cannot update module descriptors",
    )
    assert(
      modulePrivileges.rows[0].api_delete === false,
      "hivorr_api cannot delete module descriptors",
    )
    assert(
      modulePrivileges.rows[0].ro_select === false,
      "hivorr_readonly has no module registry grant",
    )

    const modulePolicy = await testClient.query(
      "select 1 from pg_policies where schemaname = 'platform' and tablename = 'module_registry' and policyname = 'module_registry_select'",
    )
    assert(modulePolicy.rowCount === 1, "the module registry has its select policy")

    let invalidModulePolicyRejected = false
    try {
      await testClient.query(
        "update platform.module_registry set required_capability = 'grow.access' where id = 'lab'",
      )
    } catch (error) {
      invalidModulePolicyRejected = error?.code === "23514"
    }
    assert(
      invalidModulePolicyRejected,
      "the module registry id/capability/eligibility policy constraint rejects mismatches",
    )
    await testClient.query("rollback")
  } catch (error) {
    await testClient.query("rollback").catch(() => undefined)
    throw error
  }

  // ---- FND-003 shared AI foundation tables ----
  await testClient.query("begin")
  try {
    const aiPrivileges = await testClient.query(
      `select has_table_privilege('hivorr_api', 'platform.ai_usage_events', 'select') as usage_select,
              has_table_privilege('hivorr_api', 'platform.ai_usage_events', 'insert') as usage_insert,
              has_table_privilege('hivorr_api', 'platform.ai_usage_events', 'update') as usage_update,
              has_table_privilege('hivorr_api', 'platform.ai_usage_events', 'delete') as usage_delete,
              has_table_privilege('hivorr_api', 'platform.ai_approval_requests', 'select') as approval_select,
              has_table_privilege('hivorr_api', 'platform.ai_approval_requests', 'insert') as approval_insert,
              has_table_privilege('hivorr_api', 'platform.ai_approval_requests', 'update') as approval_update,
              has_column_privilege('hivorr_api', 'platform.ai_approval_requests', 'status', 'update') as approval_status_update,
              has_column_privilege('hivorr_api', 'platform.ai_approval_requests', 'summary', 'update') as approval_summary_update,
              has_table_privilege('hivorr_api', 'platform.ai_approval_requests', 'delete') as approval_delete,
              has_table_privilege('hivorr_readonly', 'platform.ai_usage_events', 'select') as ro_usage`,
    )
    assert(aiPrivileges.rows[0].usage_select === true, "hivorr_api may read AI usage events")
    assert(aiPrivileges.rows[0].usage_insert === true, "hivorr_api may insert AI usage events")
    assert(aiPrivileges.rows[0].usage_update === false, "hivorr_api cannot update AI usage events")
    assert(aiPrivileges.rows[0].usage_delete === false, "hivorr_api cannot delete AI usage events")
    assert(
      aiPrivileges.rows[0].approval_select === true,
      "hivorr_api may read AI approval requests",
    )
    assert(
      aiPrivileges.rows[0].approval_insert === true,
      "hivorr_api may insert AI approval requests",
    )
    assert(
      aiPrivileges.rows[0].approval_update === false,
      "hivorr_api has no table-wide update grant on AI approval requests",
    )
    assert(
      aiPrivileges.rows[0].approval_status_update === true,
      "hivorr_api may update the AI approval decision columns",
    )
    assert(
      aiPrivileges.rows[0].approval_summary_update === false,
      "hivorr_api cannot update AI approval request details",
    )
    assert(
      aiPrivileges.rows[0].approval_delete === false,
      "hivorr_api cannot delete AI approval requests",
    )
    assert(aiPrivileges.rows[0].ro_usage === false, "hivorr_readonly has no AI usage grant")

    const aiUsage = await testClient.query(
      `insert into platform.ai_usage_events
         (account_id, module, modality, provider, agent_identity, outcome,
          usage_units, unit_cost_micros, total_cost_micros)
       values ($1, 'lab', 'text.generate', 'unconfigured', 'lab', 'blocked_unconfigured', 2, 5, 10)
       returning id`,
      [accountId],
    )
    const aiUsageId = aiUsage.rows[0].id
    await expectDbSqlState(
      `update platform.ai_usage_events set provider = 'live' where id = $1`,
      [aiUsageId],
      "P0001",
      "AI usage events are append-only",
    )

    await expectDbSqlState(
      `insert into platform.ai_usage_events
         (account_id, module, modality, provider, agent_identity, outcome,
          usage_units, unit_cost_micros, total_cost_micros)
       values ($1, 'lab', 'text.generate', 'unconfigured', 'lab', 'blocked_unconfigured', 2, 5, 11)`,
      [accountId],
      "23514",
      "AI usage total cost must equal units times unit cost",
    )

    const aiPolicies = await testClient.query(
      "select count(*)::int as count from pg_policies where schemaname = 'platform' and tablename in ('ai_usage_events', 'ai_approval_requests')",
    )
    assert(aiPolicies.rows[0].count === 5, "AI foundation tables have their five RLS policies")

    await testClient.query("reset role")
    await testClient.query("set local role hivorr_api")
    await testClient.query("select platform.set_identity_context($1, $2)", [accountId, userId])
    await testClient.query(
      `insert into platform.ai_usage_events
         (account_id, module, modality, provider, agent_identity, outcome,
          usage_units, unit_cost_micros, total_cost_micros)
       values ($1, 'lab', 'image.generate', 'unconfigured', 'lab', 'blocked_unconfigured', 1, 0, 0)`,
      [accountId],
    )
    const ownUsage = await testClient.query(
      "select count(*)::int as count from platform.ai_usage_events where account_id = $1",
      [accountId],
    )
    assert(ownUsage.rows[0].count >= 2, "hivorr_api can read its own AI usage events")

    const approval = await testClient.query(
      `insert into platform.ai_approval_requests
         (account_id, requested_by_user_id, action, status, summary)
       values ($1, $2, 'ai.external.publish', 'pending', 'Publish approved campaign asset')
       returning id`,
      [accountId, userId],
    )
    const approvalId = approval.rows[0].id
    await expectDbSqlState(
      "update platform.ai_approval_requests set summary = 'tampered' where id = $1",
      [approvalId],
      "42501",
      "AI approval request details are immutable",
    )
    await expectDbSqlState(
      `update platform.ai_approval_requests
          set status = 'approved', decided_by_user_id = $2, decided_at = now()
        where id = $1`,
      [approvalId, userId],
      "P0001",
      "AI approval requester cannot self-approve",
    )
    await testClient.query("reset role")

    await testClient.query("rollback")
  } catch (error) {
    await testClient.query("rollback").catch(() => undefined)
    throw error
  }

  console.log(
    "database: OK — schemas, platform tables, identity spine, roles, append-only audit, services, messaging, market commerce, errands, logistics and split settlement schema verified",
  )
} finally {
  if (testClient) await testClient.end()
  if (admin) {
    await admin.query(`drop database if exists "${databaseName}" with (force)`)
    await admin.end()
  }
}
