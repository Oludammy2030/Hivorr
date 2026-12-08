-- Financial trace read model (EP-02-056).
--
-- Traceability means one identifier takes a reviewer from the action to its
-- effect. The ledger already stamps `correlation_id` on every journal entry, and
-- the audit trail keeps the same value on every event written in that
-- transaction, so the chain is:
--
--   audit event -> journal entry -> posting -> provider reference
--               -> reconciliation difference
--
-- This function returns that chain in one call. It is security definer because
-- neither application role holds a table grant on the finance or audit tables,
-- and it requires `admin.report.read`, enforced here as well as at the
-- controller edge.
--
-- Sections are returned whole: five rows, one per link, each a JSON array in
-- chronological order. An empty array is a real answer — a correlation id that
-- touched no ledger entry has audit events and nothing else.
--
-- A reconciliation difference with no journal entry cannot be reached from a
-- correlation id, because nothing links it. Those are the missing-in-ledger
-- differences, and they are read from the run report instead.

create function finance.trace_correlation(
  p_actor_user_id uuid,
  p_correlation_id text
)
returns table (
  section text,
  payload jsonb
)
language plpgsql
security definer
stable
set search_path = ''
as $$
declare
  v_correlation text := btrim(coalesce(p_correlation_id, ''));
begin
  if not admin.actor_holds_platform_permission(p_actor_user_id, 'admin.report.read') then
    raise exception 'finance_trace_forbidden' using errcode = '42501';
  end if;

  if length(v_correlation) < 8 or length(v_correlation) > 200 then
    raise exception 'finance_trace_correlation_invalid' using errcode = '22023';
  end if;

  return query
  select 'audit'::text,
         coalesce(
           (
             select jsonb_agg(to_jsonb(a) order by a.occurred_at, a.id)
               from (
                 select l.id,
                        l.occurred_at,
                        l.actor_type,
                        l.actor_id,
                        l.action,
                        l.target_type,
                        l.target_id,
                        l.before_summary,
                        l.after_summary,
                        l.reason,
                        l.capability
                   from platform.audit_log l
                  where l.correlation_id = v_correlation
               ) a
           ),
           '[]'::jsonb
         )
  union all
  select 'entry'::text,
         coalesce(
           (
             select jsonb_agg(to_jsonb(j) order by j.created_at, j.id)
               from (
                 select e.id,
                        e.kind,
                        e.reference,
                        e.currency,
                        e.activity_id,
                        e.created_by,
                        e.reverses_entry_id,
                        e.created_at
                   from finance.journal_entries e
                  where e.correlation_id = v_correlation
               ) j
           ),
           '[]'::jsonb
         )
  union all
  select 'posting'::text,
         coalesce(
           (
             select jsonb_agg(to_jsonb(p) order by p.created_at, p.id)
               from (
                 select po.id,
                        po.entry_id,
                        po.ledger_account_id,
                        po.direction,
                        po.amount::text as amount,
                        po.currency,
                        po.created_at
                   from finance.postings po
                   join finance.journal_entries e on e.id = po.entry_id
                  where e.correlation_id = v_correlation
               ) p
           ),
           '[]'::jsonb
         )
  union all
  select 'provider_reference'::text,
         coalesce(
           (
             select jsonb_agg(to_jsonb(r) order by r.created_at, r.id)
               from (
                 select pr.id,
                        pr.provider,
                        pr.provider_reference,
                        pr.direction,
                        pr.status,
                        pr.amount::text as amount,
                        pr.currency,
                        pr.journal_entry_id,
                        pr.created_at
                   from finance.provider_references pr
                   join finance.journal_entries e on e.id = pr.journal_entry_id
                  where e.correlation_id = v_correlation
               ) r
           ),
           '[]'::jsonb
         )
  union all
  select 'reconciliation_item'::text,
         coalesce(
           (
             select jsonb_agg(to_jsonb(i) order by i.created_at, i.id)
               from (
                 select ri.id,
                        ri.run_id,
                        ri.provider_reference,
                        ri.journal_entry_id,
                        ri.item_type,
                        ri.provider_amount::text as provider_amount,
                        ri.ledger_amount::text as ledger_amount,
                        ri.difference::text as difference,
                        ri.resolution,
                        ri.resolved_at,
                        ri.created_at
                   from finance.reconciliation_items ri
                   join finance.journal_entries e on e.id = ri.journal_entry_id
                  where e.correlation_id = v_correlation
               ) i
           ),
           '[]'::jsonb
         );
end;
$$;

comment on function finance.trace_correlation(uuid, text) is
  'One correlation id across audit events, journal entries, postings, provider references and reconciliation differences. Requires admin.report.read.';

revoke all on function finance.trace_correlation(uuid, text) from public;
grant execute on function finance.trace_correlation(uuid, text) to hivorr_api;
