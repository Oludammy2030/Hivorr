#!/usr/bin/env node
// Read-only HSI Phase 6 (HSI-006) post-deploy ownership/privilege/trigger probe.
//
// Run with DATABASE_URL pointing at a migrated target database using the
// migration/owner role (staging workflow uses MIGRATOR_DATABASE_URL). It performs
// no writes and prints only object names, owners and boolean privilege states.

import { Client } from "pg"

const url = process.env.DATABASE_URL
if (!url) {
  console.error("probe:security-workflow: DATABASE_URL is not set")
  process.exit(2)
}

const allowedOwners = new Set(["postgres", "hivorr_migrator"])
const failures = []

function check(condition, label, detail = "") {
  if (condition) {
    console.log(`PASS  ${label}${detail ? ` - ${detail}` : ""}`)
  } else {
    console.error(`FAIL  ${label}${detail ? ` - ${detail}` : ""}`)
    failures.push(label)
  }
}

const client = new Client({ connectionString: url })
try {
  await client.connect()
  await client.query("begin read only")

  const definers = await client.query(
    `select p.proname,
            p.prosecdef,
            pg_get_userbyid(p.proowner) as owner,
            exists (
              select 1 from unnest(coalesce(p.proconfig, array[]::text[])) as cfg
               where cfg like 'search_path=%'
            ) as pinned
       from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'security'
        and p.proname in ('create_incident', 'transition_incident')
      order by p.proname`,
  )
  check(
    definers.rowCount === 2,
    "Phase 6 definer functions exist (create_incident, transition_incident)",
  )
  for (const row of definers.rows) {
    check(
      row.prosecdef === true && allowedOwners.has(row.owner) && row.pinned === true,
      `definer ${row.proname} is security definer with pinned search_path and allowed owner`,
      `owner=${row.owner} prosecdef=${row.prosecdef} pinned=${row.pinned}`,
    )
  }

  const owners = await client.query(
    `select 'table' as kind, c.relname as name, pg_get_userbyid(c.relowner) as owner
       from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'security'
        and c.relname in ('incidents', 'workflow_transitions')
     union all
     select 'function', p.proname, pg_get_userbyid(p.proowner)
       from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'security'
        and p.proname in ('guard_incident_update', 'reject_incidents_truncate',
                          'guard_workflow_transitions_immutable',
                          'reject_workflow_transitions_truncate')
     order by 1, 2`,
  )
  check(
    owners.rowCount === 6,
    "Phase 6 tables and guard/reject functions exist",
    `count=${owners.rowCount}`,
  )
  for (const row of owners.rows) {
    check(
      allowedOwners.has(row.owner),
      `owner of ${row.kind} security.${row.name} is postgres or hivorr_migrator`,
      `owner=${row.owner}`,
    )
  }

  const triggers = await client.query(
    `select t.tgname, t.tgenabled, c.relname
       from pg_trigger t
       join pg_class c on c.oid = t.tgrelid
       join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'security'
        and t.tgname in ('security_incidents_guard', 'security_incidents_no_truncate',
                         'security_workflow_transitions_immutable',
                         'security_workflow_transitions_no_truncate')
      order by t.tgname`,
  )
  check(
    triggers.rowCount === 4,
    "Phase 6 guard/truncate triggers exist",
    `count=${triggers.rowCount}`,
  )
  for (const row of triggers.rows) {
    check(
      row.tgenabled !== "D",
      `trigger ${row.tgname} on ${row.relname} is enabled`,
      `state=${row.tgenabled}`,
    )
  }

  const rls = await client.query(
    `select c.relname, c.relrowsecurity, c.relforcerowsecurity
       from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'security'
        and c.relname in ('incidents', 'workflow_transitions')
      order by c.relname`,
  )
  check(rls.rowCount === 2, "Phase 6 tables exist for RLS check")
  for (const row of rls.rows) {
    check(
      row.relrowsecurity === true && row.relforcerowsecurity === true,
      `security.${row.relname} enables and forces RLS`,
    )
  }

  const policies = await client.query(
    `select policyname
       from pg_policies
      where schemaname = 'security'
        and policyname in ('incidents_select_api', 'workflow_transitions_select_api')
        and qual like '%admin.security.read%'
      order by policyname`,
  )
  check(policies.rowCount === 2, "Phase 6 API select policies are gated by admin.security.read")

  const capability = await client.query(
    `select r.key as role
       from admin.role_permissions rp
       join admin.roles r on r.id = rp.role_id
      where rp.permission_key = 'admin.security.workflow'
      order by r.key`,
  )
  const capabilityRoles = capability.rows.map((row) => row.role)
  check(
    capabilityRoles.length === 2 &&
      capabilityRoles.includes("founder") &&
      capabilityRoles.includes("governance_admin"),
    "admin.security.workflow is seeded only to founder and governance_admin",
    `roles=${capabilityRoles.join(",")}`,
  )

  const grants = await client.query(
    `select
       has_function_privilege('hivorr_api', 'security.create_incident(uuid,text,jsonb,jsonb,uuid,uuid,text,text,text,text)', 'execute') as api_create,
       has_function_privilege('hivorr_worker', 'security.create_incident(uuid,text,jsonb,jsonb,uuid,uuid,text,text,text,text)', 'execute') as worker_create,
       has_function_privilege('hivorr_readonly', 'security.create_incident(uuid,text,jsonb,jsonb,uuid,uuid,text,text,text,text)', 'execute') as readonly_create,
       has_function_privilege('public', 'security.transition_incident(uuid,uuid,text,text,uuid,uuid,uuid,text,text,text,text,jsonb)', 'execute') as public_transition,
       has_function_privilege('hivorr_api', 'security.transition_incident(uuid,uuid,text,text,uuid,uuid,uuid,text,text,text,text,jsonb)', 'execute') as api_transition,
       has_function_privilege('hivorr_worker', 'security.transition_incident(uuid,uuid,text,text,uuid,uuid,uuid,text,text,text,text,jsonb)', 'execute') as worker_transition,
       has_function_privilege('hivorr_readonly', 'security.transition_incident(uuid,uuid,text,text,uuid,uuid,uuid,text,text,text,text,jsonb)', 'execute') as readonly_transition,
       has_table_privilege('hivorr_api', 'security.incidents', 'select') as api_incidents_select,
       has_table_privilege('hivorr_api', 'security.incidents', 'insert') as api_incidents_insert,
       has_table_privilege('hivorr_api', 'security.incidents', 'update') as api_incidents_update,
       has_table_privilege('hivorr_api', 'security.incidents', 'delete') as api_incidents_delete,
       has_table_privilege('hivorr_api', 'security.workflow_transitions', 'select') as api_transitions_select,
       has_table_privilege('hivorr_api', 'security.workflow_transitions', 'insert') as api_transitions_insert,
       has_table_privilege('hivorr_api', 'security.workflow_transitions', 'update') as api_transitions_update,
       has_table_privilege('hivorr_api', 'security.workflow_transitions', 'delete') as api_transitions_delete,
       has_table_privilege('hivorr_worker', 'security.incidents', 'select') as worker_incidents_select,
       has_table_privilege('hivorr_readonly', 'security.incidents', 'select') as readonly_incidents_select,
       has_table_privilege('public', 'security.incidents', 'select') as public_incidents_select,
       has_table_privilege('hivorr_worker', 'security.workflow_transitions', 'select') as worker_transitions_select,
       has_table_privilege('hivorr_readonly', 'security.workflow_transitions', 'select') as readonly_transitions_select,
       has_table_privilege('public', 'security.workflow_transitions', 'select') as public_transitions_select`,
  )
  const grant = grants.rows[0] ?? {}
  check(
    grant.api_create === true &&
      grant.api_transition === true &&
      grant.worker_create === false &&
      grant.readonly_create === false &&
      grant.public_transition === false &&
      grant.worker_transition === false &&
      grant.readonly_transition === false,
    "Phase 6 definer functions are execute-granted to hivorr_api only",
  )
  check(
    grant.api_incidents_select === true &&
      grant.api_incidents_insert === false &&
      grant.api_incidents_update === false &&
      grant.api_incidents_delete === false &&
      grant.api_transitions_select === true &&
      grant.api_transitions_insert === false &&
      grant.api_transitions_update === false &&
      grant.api_transitions_delete === false,
    "hivorr_api has select-only access to Phase 6 tables",
  )
  check(
    grant.worker_incidents_select === false &&
      grant.readonly_incidents_select === false &&
      grant.public_incidents_select === false &&
      grant.worker_transitions_select === false &&
      grant.readonly_transitions_select === false &&
      grant.public_transitions_select === false,
    "worker/readonly/public have no Phase 6 table access",
  )

  await client.query("rollback")
} catch (error) {
  await client.query("rollback").catch(() => undefined)
  console.error(
    `probe:security-workflow: FAILED - ${error instanceof Error ? error.message : String(error)}`,
  )
  process.exitCode = 2
} finally {
  await client.end().catch(() => undefined)
}

if (failures.length > 0) {
  console.error(`probe:security-workflow: FAILED (${failures.length} check(s))`)
  process.exit(1)
}
if (process.exitCode === undefined) {
  console.log("probe:security-workflow: OK — all checks passed")
}
