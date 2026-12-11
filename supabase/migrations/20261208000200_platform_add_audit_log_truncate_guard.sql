-- Audit log truncate guard (EP-02-056).
--
-- destructive-approved: this migration does not truncate anything; it creates
-- a trigger that makes TRUNCATE on the append-only audit log fail, closing the
-- last statement-level path that could erase the trail.
--
-- `platform.audit_log` already rejects UPDATE and DELETE row by row
-- (`audit_log_no_update`). TRUNCATE was the remaining hole: it is a statement,
-- not a row operation, so the row trigger never sees it, and an owner-level
-- session could erase the trail the whole platform depends on.
--
-- The ledger tables gained the same guard when they were created. This brings
-- the audit trail to parity before the coverage tests assert that no path can
-- remove a record.

create trigger audit_log_no_truncate
before truncate on platform.audit_log
for each statement execute function platform.reject_append_only_mutation();
