/**
 * The platform audit catalogue (EP-02-056; extended for EP-04 `market.*`,
 * `errands.*` and `logistics.*` namespaces by G4-002).
 *
 * One declared entry per verification, financial or EP-04 commerce action. The
 * list is the contract that `tests/audit-coverage.test.ts` enforces in both
 * directions: a declared-namespace action emitted without a declaration fails
 * the test, and a declaration with no emit site fails it too. A new financial,
 * verification or EP-04 commerce mutation therefore cannot reach `main`
 * without an audit record and a declared owner.
 *
 * `authority` records what allowed the action:
 *
 * - `capability` — a platform permission. `appendAudit` refuses the row unless
 *   `capability` is exactly the declared key, so a record cannot claim authority
 *   it did not use, and cannot quietly omit the authority it did use.
 * - `self_service` — the account owner acting on their own record. No permission
 *   is granted for this, so `capability` is deliberately null; the note is the
 *   explanation a reviewer needs.
 * - `system` — a scheduled or provider-driven action. The note says which.
 *
 * `reason` and `beforeSummary` are `required` only where the action carries a
 * human decision or changes a state already held in the same transaction. A
 * creation, a denial or a read has no prior state; it says so here rather than
 * leaving the field silently absent.
 *
 * `afterSummary` is always required: an audit row that does not say what it
 * changed is not evidence.
 */
export type AuditAuthority =
  | {
      readonly kind: "capability"
      readonly capability: string
      /**
       * Other platform capabilities that may legitimately authorise the same
       * event (for example a buyer and a seller both cancelling an order).
       * The recorded capability must still be one of the declared set.
       */
      readonly alternatives?: readonly string[]
      /**
       * Why this action may be recorded with no capability at all. Used only
       * for governed obligation continuations and system/approval-driven
       * denials where no platform permission was exercised; every other
       * capability action must carry a declared capability.
       */
      readonly continuation?: string
    }
  | { readonly kind: "self_service"; readonly note: string }
  | { readonly kind: "system"; readonly note: string }

export interface Ep02AuditAction {
  readonly action: string
  readonly targetType: string
  readonly authority: AuditAuthority
  readonly reason: "required" | "not_applicable"
  readonly beforeSummary: "required" | "not_applicable"
}

const SELF_SERVICE_OWNER =
  "the account owner acting on their own record; no platform permission is granted for this, so capability is null by design"

const EP02_AUDIT_ACTIONS: readonly Ep02AuditAction[] = [
  // --- Verification lanes and evidence (self-service) -----------------------
  {
    action: "profile.verification_started",
    targetType: "verification_lane",
    authority: { kind: "self_service", note: SELF_SERVICE_OWNER },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "profile.verification_submitted",
    targetType: "verification_lane",
    authority: { kind: "self_service", note: SELF_SERVICE_OWNER },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "profile.verification_withdrawn",
    targetType: "verification_lane",
    authority: { kind: "self_service", note: SELF_SERVICE_OWNER },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "verification.evidence_upload_granted",
    targetType: "verification_evidence",
    authority: { kind: "self_service", note: SELF_SERVICE_OWNER },
    reason: "not_applicable",
    beforeSummary: "not_applicable",
  },
  {
    action: "verification.evidence_read_granted",
    targetType: "verification_evidence",
    authority: { kind: "self_service", note: SELF_SERVICE_OWNER },
    reason: "not_applicable",
    beforeSummary: "not_applicable",
  },

  // --- Verification review detail (control portal) --------------------------
  {
    action: "verification.review_evidence_read_granted",
    targetType: "verification_evidence",
    authority: { kind: "capability", capability: "admin.verification.review" },
    reason: "not_applicable",
    beforeSummary: "not_applicable",
  },

  // --- Verification decisions (control portal) ------------------------------
  {
    action: "verification.approved",
    targetType: "case",
    authority: { kind: "capability", capability: "admin.verification.review" },
    reason: "required",
    beforeSummary: "required",
  },
  {
    action: "verification.rejected",
    targetType: "case",
    authority: { kind: "capability", capability: "admin.verification.review" },
    reason: "required",
    beforeSummary: "required",
  },
  {
    action: "verification.information_requested",
    targetType: "case",
    authority: { kind: "capability", capability: "admin.verification.review" },
    reason: "required",
    beforeSummary: "required",
  },
  {
    action: "verification.override_requested",
    targetType: "case",
    authority: { kind: "capability", capability: "admin.verification.review" },
    reason: "required",
    beforeSummary: "required",
  },
  {
    action: "identity.kyc_tier_changed",
    targetType: "account",
    authority: { kind: "capability", capability: "admin.verification.review" },
    reason: "required",
    beforeSummary: "required",
  },

  // --- Finance --------------------------------------------------------------
  {
    action: "finance.collection_account_created",
    targetType: "collection_account",
    authority: { kind: "self_service", note: SELF_SERVICE_OWNER },
    reason: "not_applicable",
    beforeSummary: "not_applicable",
  },
  {
    action: "finance.deposit_blocked_kyc_upgrade",
    targetType: "account",
    authority: { kind: "self_service", note: SELF_SERVICE_OWNER },
    reason: "not_applicable",
    // A denied attempt writes no ledger row; the hold it applies is idempotent
    // and its resulting state is in afterSummary.
    beforeSummary: "not_applicable",
  },
  {
    action: "finance.deposit_payer_name_matched",
    targetType: "provider_reference",
    authority: {
      kind: "system",
      note: "the verified provider event's payer name matches the account's verified legal name before posting",
    },
    reason: "required",
    beforeSummary: "required",
  },
  {
    action: "finance.deposit_payer_name_rejected",
    targetType: "provider_reference",
    authority: {
      kind: "system",
      note: "the provider event's payer name cannot be matched exactly, so the deposit is not credited and is queued for review",
    },
    reason: "required",
    beforeSummary: "required",
  },
  {
    action: "finance.deposit_posted",
    targetType: "journal_entry",
    authority: {
      kind: "system",
      note: "posted from a signature-verified provider webhook; the actor is the account the provider reference resolves to",
    },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "finance.entry_posted",
    targetType: "journal_entry",
    authority: {
      kind: "system",
      note: "the ledger records the entry it has just validated; authorisation belongs to the action that asked for it",
    },
    reason: "not_applicable",
    // The entry is created by this action.
    beforeSummary: "not_applicable",
  },
  {
    action: "finance.escrow_opened",
    targetType: "escrow_account",
    authority: { kind: "self_service", note: SELF_SERVICE_OWNER },
    reason: "not_applicable",
    beforeSummary: "not_applicable",
  },
  {
    action: "finance.escrow_state_changed",
    targetType: "escrow_account",
    authority: {
      kind: "system",
      note: "the escrow lifecycle transition is applied by the authorised funding/release service or a later dispute outcome",
    },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "finance.split_refund_requested",
    targetType: "split_settlement",
    authority: { kind: "capability", capability: "admin.dispute.resolve" },
    reason: "required",
    beforeSummary: "required",
  },
  {
    action: "finance.split_refund_rejected",
    targetType: "split_settlement",
    authority: { kind: "capability", capability: "admin.case.approve" },
    reason: "required",
    beforeSummary: "required",
  },
  {
    action: "finance.split_refunded",
    targetType: "split_settlement",
    authority: { kind: "capability", capability: "admin.case.approve" },
    reason: "required",
    beforeSummary: "required",
  },
  {
    action: "finance.limit_created",
    targetType: "finance_limit",
    authority: { kind: "capability", capability: "admin.configuration.write" },
    reason: "required",
    beforeSummary: "not_applicable",
  },
  {
    action: "finance.delivery_fee_configuration_created",
    targetType: "delivery_fee_configuration",
    authority: { kind: "capability", capability: "admin.configuration.write" },
    reason: "required",
    beforeSummary: "not_applicable",
  },
  {
    action: "finance.seller_commission_configuration_created",
    targetType: "seller_commission_configuration",
    authority: { kind: "capability", capability: "admin.configuration.write" },
    reason: "required",
    beforeSummary: "not_applicable",
  },
  {
    action: "finance.payout_account_bound",
    targetType: "payout_account",
    authority: { kind: "self_service", note: SELF_SERVICE_OWNER },
    reason: "not_applicable",
    beforeSummary: "not_applicable",
  },
  {
    action: "finance.payout_account_disabled",
    targetType: "payout_account",
    authority: { kind: "self_service", note: SELF_SERVICE_OWNER },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "finance.payout_requested",
    targetType: "payout_request",
    authority: { kind: "self_service", note: SELF_SERVICE_OWNER },
    reason: "not_applicable",
    beforeSummary: "not_applicable",
  },
  {
    action: "finance.payout_cancelled",
    targetType: "payout_request",
    authority: { kind: "self_service", note: SELF_SERVICE_OWNER },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "finance.payout_reserved",
    targetType: "payout_request",
    authority: {
      kind: "system",
      note: "the payout executor reserves the funds; the request itself was made by the owner",
    },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "finance.payout_execution_started",
    targetType: "payout_request",
    authority: { kind: "system", note: "the payout executor has begun the provider call" },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "finance.payout_processing",
    targetType: "payout_request",
    authority: { kind: "system", note: "the provider holds the transfer without a final result" },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "finance.payout_paid",
    targetType: "payout_request",
    authority: { kind: "system", note: "the provider confirmed the transfer" },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "finance.payout_failed",
    targetType: "payout_request",
    authority: {
      kind: "system",
      note: "the provider refused the transfer or could not be reached",
    },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "finance.payout_expired",
    targetType: "payout_request",
    authority: {
      kind: "system",
      note: "the scheduled payout expiry worker terminalises a REQUESTED payout past its expires_at deadline",
    },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "finance.provider_reference_recorded",
    targetType: "provider_reference",
    authority: {
      kind: "system",
      note: "an unposted deposit reference is recorded before posting so a replay can find it",
    },
    reason: "not_applicable",
    beforeSummary: "not_applicable",
  },
  {
    action: "finance.provider_reference_linked",
    targetType: "provider_reference",
    authority: {
      kind: "system",
      note: "the verified provider reference is linked to the journal entry it produced",
    },
    reason: "not_applicable",
    beforeSummary: "required",
  },

  // --- Reconciliation -------------------------------------------------------
  {
    action: "finance.reconciliation_completed",
    targetType: "reconciliation_run",
    authority: { kind: "system", note: "the scheduled reconciliation worker" },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "finance.reconciliation_mismatch",
    targetType: "reconciliation_run",
    authority: { kind: "system", note: "the scheduled reconciliation worker" },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "finance.reconciliation_report_read",
    targetType: "reconciliation_run",
    authority: { kind: "capability", capability: "admin.report.read" },
    reason: "not_applicable",
    beforeSummary: "not_applicable",
  },
  {
    action: "finance.trace_read",
    targetType: "correlation",
    authority: { kind: "capability", capability: "admin.report.read" },
    reason: "not_applicable",
    beforeSummary: "not_applicable",
  },

  // --- Professional services listings (EP-03-011) ---------------------------
  {
    action: "services.listing_created",
    targetType: "service_listing",
    authority: { kind: "self_service", note: SELF_SERVICE_OWNER },
    reason: "not_applicable",
    beforeSummary: "not_applicable",
  },
  {
    action: "services.listing_updated",
    targetType: "service_listing",
    authority: { kind: "self_service", note: SELF_SERVICE_OWNER },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "services.listing_published",
    targetType: "service_listing",
    authority: { kind: "capability", capability: "services.service.publish" },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "services.listing_paused",
    targetType: "service_listing",
    authority: { kind: "self_service", note: SELF_SERVICE_OWNER },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "services.listing_archived",
    targetType: "service_listing",
    authority: { kind: "self_service", note: SELF_SERVICE_OWNER },
    reason: "not_applicable",
    beforeSummary: "required",
  },

  // --- Professional services jobs and applications (EP-03-012) --------------
  {
    action: "services.job_created",
    targetType: "service_job",
    authority: { kind: "self_service", note: SELF_SERVICE_OWNER },
    reason: "not_applicable",
    beforeSummary: "not_applicable",
  },
  {
    action: "services.job_updated",
    targetType: "service_job",
    authority: { kind: "self_service", note: SELF_SERVICE_OWNER },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "services.job_published",
    targetType: "service_job",
    authority: { kind: "self_service", note: SELF_SERVICE_OWNER },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "services.job_paused",
    targetType: "service_job",
    authority: { kind: "self_service", note: SELF_SERVICE_OWNER },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "services.job_resumed",
    targetType: "service_job",
    authority: { kind: "self_service", note: SELF_SERVICE_OWNER },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "services.job_closed",
    targetType: "service_job",
    authority: { kind: "self_service", note: SELF_SERVICE_OWNER },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "services.job_cancelled",
    targetType: "service_job",
    authority: { kind: "self_service", note: SELF_SERVICE_OWNER },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "services.application_created",
    targetType: "service_application",
    authority: { kind: "self_service", note: SELF_SERVICE_OWNER },
    reason: "not_applicable",
    beforeSummary: "not_applicable",
  },
  {
    action: "services.application_updated",
    targetType: "service_application",
    authority: { kind: "self_service", note: SELF_SERVICE_OWNER },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "services.application_submitted",
    targetType: "service_application",
    authority: { kind: "capability", capability: "services.job.apply" },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "services.application_withdrawn",
    targetType: "service_application",
    authority: { kind: "self_service", note: SELF_SERVICE_OWNER },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "services.application_reviewed",
    targetType: "service_application",
    authority: { kind: "capability", capability: "services.application.review" },
    reason: "not_applicable",
    beforeSummary: "required",
  },

  // --- Professional services engagements (EP-03-020) ------------------------
  {
    action: "services.engagement_created",
    targetType: "service_engagement",
    authority: { kind: "self_service", note: SELF_SERVICE_OWNER },
    reason: "not_applicable",
    beforeSummary: "not_applicable",
  },
  {
    action: "services.engagement_status_changed",
    targetType: "service_engagement",
    authority: { kind: "self_service", note: SELF_SERVICE_OWNER },
    reason: "not_applicable",
    beforeSummary: "required",
  },

  // --- Professional services milestones, deliverables and evidence (EP-03-021)
  {
    action: "services.deliverable_submitted",
    targetType: "service_deliverable",
    authority: { kind: "capability", capability: "services.engagement.deliver" },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "services.deliverable_reviewed",
    targetType: "service_deliverable",
    authority: { kind: "self_service", note: SELF_SERVICE_OWNER },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "services.milestone_status_changed",
    targetType: "service_milestone",
    authority: { kind: "self_service", note: SELF_SERVICE_OWNER },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "services.evidence_upload_granted",
    targetType: "service_evidence",
    authority: { kind: "self_service", note: SELF_SERVICE_OWNER },
    reason: "not_applicable",
    beforeSummary: "not_applicable",
  },
  {
    action: "services.evidence_read_granted",
    targetType: "service_evidence",
    authority: { kind: "self_service", note: SELF_SERVICE_OWNER },
    reason: "not_applicable",
    beforeSummary: "not_applicable",
  },

  // --- Professional services reviews and ratings (EP-03-022)
  {
    action: "services.review_submitted",
    targetType: "service_review",
    authority: { kind: "self_service", note: SELF_SERVICE_OWNER },
    reason: "not_applicable",
    beforeSummary: "not_applicable",
  },
  {
    action: "services.review_revealed",
    targetType: "service_review",
    authority: {
      kind: "system",
      note: "automatic double-blind reveal when both parties submit or the 14-day review window closes",
    },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "services.review_response_posted",
    targetType: "service_review_response",
    authority: { kind: "self_service", note: SELF_SERVICE_OWNER },
    reason: "not_applicable",
    beforeSummary: "not_applicable",
  },
  {
    action: "services.review_moderated",
    targetType: "service_review",
    authority: { kind: "capability", capability: "admin.dispute.resolve" },
    reason: "required",
    beforeSummary: "required",
  },

  // --- Professional services escrow funding and release (EP-03-030)
  {
    action: "services.milestone_funded",
    targetType: "service_milestone",
    authority: { kind: "capability", capability: "services.engagement.fund" },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "services.milestone_released",
    targetType: "service_milestone",
    authority: { kind: "self_service", note: SELF_SERVICE_OWNER },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "services.milestone_auto_released",
    targetType: "service_milestone",
    authority: {
      kind: "system",
      note: "the scheduled release worker applies the BD-D03 7-day auto-release window or a recorded client acceptance",
    },
    reason: "not_applicable",
    beforeSummary: "required",
  },

  // --- Professional services fees and earnings (EP-03-031)
  {
    action: "services.earnings_recorded",
    targetType: "service_earnings_entry",
    authority: {
      kind: "system",
      note: "the release path records the append-only earnings projection once per release ledger entry using the effective-dated fee configuration",
    },
    reason: "not_applicable",
    beforeSummary: "not_applicable",
  },

  // --- Professional services disputes (EP-03-032)
  {
    action: "services.dispute_opened",
    targetType: "service_dispute",
    authority: { kind: "self_service", note: SELF_SERVICE_OWNER },
    reason: "required",
    beforeSummary: "not_applicable",
  },
  {
    action: "services.dispute_status_changed",
    targetType: "service_dispute",
    authority: { kind: "capability", capability: "admin.dispute.resolve" },
    reason: "required",
    beforeSummary: "required",
  },
  {
    action: "services.dispute_outcome_requested",
    targetType: "service_dispute",
    authority: { kind: "capability", capability: "admin.dispute.resolve" },
    reason: "required",
    beforeSummary: "required",
  },
  {
    action: "services.dispute_resolved",
    targetType: "service_dispute",
    authority: { kind: "capability", capability: "admin.case.approve" },
    reason: "required",
    beforeSummary: "required",
  },
  {
    action: "services.dispute_outcome_rejected",
    targetType: "service_dispute",
    authority: { kind: "capability", capability: "admin.case.approve" },
    reason: "required",
    beforeSummary: "required",
  },
  {
    action: "services.dispute_evidence_upload_granted",
    targetType: "service_dispute_evidence",
    authority: { kind: "self_service", note: SELF_SERVICE_OWNER },
    reason: "not_applicable",
    beforeSummary: "not_applicable",
  },
  {
    action: "services.dispute_evidence_read_granted",
    targetType: "service_dispute_evidence",
    authority: { kind: "self_service", note: SELF_SERVICE_OWNER },
    reason: "not_applicable",
    beforeSummary: "not_applicable",
  },

  // --- Professional services scheduling and appointments (EP-03-023)
  {
    action: "services.appointment_created",
    targetType: "service_appointment",
    authority: { kind: "self_service", note: SELF_SERVICE_OWNER },
    reason: "not_applicable",
    beforeSummary: "not_applicable",
  },
  {
    action: "services.appointment_rescheduled",
    targetType: "service_appointment",
    authority: { kind: "self_service", note: SELF_SERVICE_OWNER },
    reason: "required",
    beforeSummary: "required",
  },
  {
    action: "services.appointment_cancelled",
    targetType: "service_appointment",
    authority: { kind: "self_service", note: SELF_SERVICE_OWNER },
    reason: "required",
    beforeSummary: "required",
  },
  {
    action: "services.availability_created",
    targetType: "service_availability_window",
    authority: { kind: "self_service", note: SELF_SERVICE_OWNER },
    reason: "not_applicable",
    beforeSummary: "not_applicable",
  },
  {
    action: "services.availability_updated",
    targetType: "service_availability_window",
    authority: { kind: "self_service", note: SELF_SERVICE_OWNER },
    reason: "not_applicable",
    beforeSummary: "required",
  },

  // --- Professional services portfolio and public media (EP-03-024)
  {
    action: "services.portfolio_created",
    targetType: "service_portfolio_item",
    authority: { kind: "self_service", note: SELF_SERVICE_OWNER },
    reason: "not_applicable",
    beforeSummary: "not_applicable",
  },
  {
    action: "services.portfolio_updated",
    targetType: "service_portfolio_item",
    authority: { kind: "self_service", note: SELF_SERVICE_OWNER },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "services.portfolio_published",
    targetType: "service_portfolio_item",
    authority: { kind: "capability", capability: "services.service.publish" },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "services.portfolio_unpublished",
    targetType: "service_portfolio_item",
    authority: { kind: "self_service", note: SELF_SERVICE_OWNER },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "services.portfolio_archived",
    targetType: "service_portfolio_item",
    authority: { kind: "self_service", note: SELF_SERVICE_OWNER },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "services.portfolio_media_upload_granted",
    targetType: "service_portfolio_media",
    authority: { kind: "self_service", note: SELF_SERVICE_OWNER },
    reason: "not_applicable",
    beforeSummary: "not_applicable",
  },

  // --- Messaging (EP-03-040) ------------------------------------------------
  {
    action: "messaging.thread_created",
    targetType: "message_thread",
    authority: {
      kind: "self_service",
      note: "a thread participant opening their own context thread; access is bounded by context participation, so capability is null by design",
    },
    reason: "not_applicable",
    beforeSummary: "not_applicable",
  },
  {
    action: "messaging.thread_participants_synced",
    targetType: "message_thread",
    authority: {
      kind: "self_service",
      note: "a current context participant refreshing a commerce thread's participant list from authoritative order, errand or delivery records; access is bounded by context participation, so capability is null by design",
    },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "messaging.message_sent",
    targetType: "message",
    authority: {
      kind: "self_service",
      note: "a thread participant sending a message in their own thread; access is bounded by context participation, so capability is null by design",
    },
    reason: "not_applicable",
    beforeSummary: "not_applicable",
  },
  {
    action: "messaging.thread_read_marked",
    targetType: "message_thread",
    authority: {
      kind: "self_service",
      note: "a thread participant updating their own read marker; access is bounded by context participation, so capability is null by design",
    },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "messaging.attachment_upload_granted",
    targetType: "message_attachment",
    authority: {
      kind: "self_service",
      note: "the message sender recording a private attachment and issuing a signed upload; ownership is bounded by thread participation",
    },
    reason: "not_applicable",
    beforeSummary: "not_applicable",
  },
  {
    action: "messaging.attachment_read_granted",
    targetType: "message_attachment",
    authority: {
      kind: "self_service",
      note: "a thread participant reading a clean private attachment through a signed URL; access is bounded by thread participation",
    },
    reason: "not_applicable",
    beforeSummary: "not_applicable",
  },

  // --- Notifications (EP-03-041) --------------------------------------------
  {
    action: "notification.read_marked",
    targetType: "notification",
    authority: {
      kind: "self_service",
      note: "a recipient marking their own notification read; ownership is bounded by the notification recipient account",
    },
    reason: "not_applicable",
    beforeSummary: "required",
  },

  // --- Commerce and errand disputes (EP-04-034) -----------------------------
  {
    action: "commerce.dispute_opened",
    targetType: "commerce_dispute",
    authority: { kind: "self_service", note: SELF_SERVICE_OWNER },
    reason: "required",
    beforeSummary: "not_applicable",
  },
  {
    action: "commerce.dispute_status_changed",
    targetType: "commerce_dispute",
    authority: { kind: "capability", capability: "admin.dispute.resolve" },
    reason: "required",
    beforeSummary: "required",
  },
  {
    action: "commerce.dispute_evidence_upload_granted",
    targetType: "commerce_dispute_evidence",
    authority: { kind: "self_service", note: SELF_SERVICE_OWNER },
    reason: "not_applicable",
    beforeSummary: "not_applicable",
  },
  {
    action: "commerce.dispute_evidence_read_granted",
    targetType: "commerce_dispute_evidence",
    authority: { kind: "self_service", note: SELF_SERVICE_OWNER },
    reason: "not_applicable",
    beforeSummary: "not_applicable",
  },
  {
    action: "commerce.dispute_outcome_requested",
    targetType: "commerce_dispute",
    authority: { kind: "capability", capability: "admin.dispute.resolve" },
    reason: "required",
    beforeSummary: "required",
  },
  {
    action: "commerce.dispute_outcome_rejected",
    targetType: "commerce_dispute",
    authority: { kind: "capability", capability: "admin.case.approve" },
    reason: "required",
    beforeSummary: "required",
  },
  {
    action: "commerce.dispute_resolved",
    targetType: "commerce_dispute",
    authority: { kind: "capability", capability: "admin.case.approve" },
    reason: "required",
    beforeSummary: "required",
  },

  // --- Commerce and errand ratings (EP-04-040, D-04-09) --------------------
  {
    action: "commerce.rating_submitted",
    targetType: "commerce_rating",
    authority: { kind: "self_service", note: SELF_SERVICE_OWNER },
    reason: "not_applicable",
    beforeSummary: "not_applicable",
  },
  {
    action: "commerce.rating_revealed",
    targetType: "commerce_rating",
    authority: {
      kind: "system",
      note: "automatic pair-specific double-blind reveal when both counterparties submit or the 14-day window closes",
    },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "commerce.rating_response_posted",
    targetType: "commerce_rating_response",
    authority: { kind: "self_service", note: SELF_SERVICE_OWNER },
    reason: "not_applicable",
    beforeSummary: "not_applicable",
  },
  {
    action: "commerce.rating_moderated",
    targetType: "commerce_rating",
    authority: { kind: "capability", capability: "admin.dispute.resolve" },
    reason: "required",
    beforeSummary: "required",
  },

  // --- Local Market (EP-04) -------------------------------------------------
  {
    action: "market.cart_created",
    targetType: "market_cart",
    authority: { kind: "capability", capability: "market.cart.manage" },
    reason: "not_applicable",
    beforeSummary: "not_applicable",
  },
  {
    // Upsert-style event: creating an item has no prior state, while merging an
    // existing item also records the prior quantity in beforeSummary.
    action: "market.cart_item_added",
    targetType: "market_cart_item",
    authority: { kind: "capability", capability: "market.cart.manage" },
    reason: "not_applicable",
    beforeSummary: "not_applicable",
  },
  {
    action: "market.cart_item_updated",
    targetType: "market_cart_item",
    authority: { kind: "capability", capability: "market.cart.manage" },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "market.cart_item_removed",
    targetType: "market_cart_item",
    authority: { kind: "capability", capability: "market.cart.manage" },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "market.invoice_issued",
    targetType: "market_invoice",
    authority: {
      kind: "capability",
      capability: "market.invoice.issue",
      continuation:
        "existing-order invoice continuation when the Sell activity is inactive; ownership and seller lane are still checked",
    },
    reason: "not_applicable",
    beforeSummary: "not_applicable",
  },
  {
    action: "market.product_media_upload_granted",
    targetType: "market_product_media",
    authority: { kind: "capability", capability: "market.product.draft" },
    reason: "not_applicable",
    beforeSummary: "not_applicable",
  },
  {
    action: "market.product_media_added",
    targetType: "market_product_media",
    authority: {
      kind: "capability",
      capability: "market.product.draft",
      alternatives: ["market.product.publish"],
    },
    reason: "not_applicable",
    beforeSummary: "not_applicable",
  },
  {
    action: "market.order_placed",
    targetType: "market_order",
    authority: { kind: "capability", capability: "market.order.place" },
    reason: "not_applicable",
    beforeSummary: "not_applicable",
  },
  {
    action: "market.order_funded",
    targetType: "market_order",
    authority: { kind: "capability", capability: "market.order.place" },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "market.order_completed",
    targetType: "market_order",
    authority: { kind: "capability", capability: "market.order.place" },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "market.order_auto_released",
    targetType: "market_order",
    authority: {
      kind: "system",
      note: "worker/system 48-hour auto-release after delivery when no dispute is open",
    },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "market.order_cancelled",
    targetType: "market_order",
    authority: {
      kind: "capability",
      capability: "market.order.cancel",
      alternatives: ["market.order.fulfil"],
      continuation:
        "seller cancellation of an existing pre-dispatch order after Sell activity deactivation carries no acting capability; buyer cancellation always carries market.order.cancel",
    },
    reason: "required",
    beforeSummary: "required",
  },
  {
    action: "market.order_accepted",
    targetType: "market_order",
    authority: {
      kind: "capability",
      capability: "market.order.fulfil",
      continuation:
        "seller fulfilment continuation of an existing paid order after Sell activity deactivation",
    },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "market.order_ready_for_dispatch",
    targetType: "market_order",
    authority: {
      kind: "capability",
      capability: "market.order.fulfil",
      continuation:
        "seller fulfilment continuation of an existing accepted order after Sell activity deactivation",
    },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "market.order_dispatched",
    targetType: "market_order",
    authority: { kind: "capability", capability: "logistics.assignment.accept" },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "market.order_delivered",
    targetType: "market_order",
    authority: {
      kind: "capability",
      capability: "logistics.delivery.complete",
      continuation:
        "assigned rider delivery-completion continuation after logistics activity deactivation",
    },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "market.product_created",
    targetType: "market_product",
    authority: { kind: "capability", capability: "market.product.draft" },
    reason: "not_applicable",
    beforeSummary: "not_applicable",
  },
  {
    action: "market.product_updated",
    targetType: "market_product",
    authority: {
      kind: "capability",
      capability: "market.product.draft",
      alternatives: ["market.product.publish"],
    },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "market.product_published",
    targetType: "market_product",
    authority: { kind: "capability", capability: "market.product.publish" },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "market.product_paused",
    targetType: "market_product",
    authority: { kind: "capability", capability: "market.product.publish" },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "market.product_unpublished",
    targetType: "market_product",
    authority: { kind: "capability", capability: "market.product.publish" },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "market.product_archived",
    targetType: "market_product",
    authority: { kind: "capability", capability: "market.product.draft" },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "market.inventory_adjusted",
    targetType: "market_inventory",
    authority: { kind: "capability", capability: "market.inventory.manage" },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "market.store_created",
    targetType: "market_store",
    authority: { kind: "capability", capability: "market.product.draft" },
    reason: "not_applicable",
    beforeSummary: "not_applicable",
  },
  {
    action: "market.store_updated",
    targetType: "market_store",
    authority: { kind: "capability", capability: "market.product.draft" },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "market.order_funding_denied",
    targetType: "market_order",
    authority: { kind: "capability", capability: "market.order.place" },
    reason: "not_applicable",
    beforeSummary: "not_applicable",
  },
  {
    action: "market.order_release_denied",
    targetType: "market_order",
    authority: {
      kind: "capability",
      capability: "market.order.place",
      alternatives: ["market.order.cancel", "market.order.fulfil"],
      continuation:
        "release denials recorded from system auto-release or approval-driven dispute outcomes carry no acting capability",
    },
    reason: "not_applicable",
    beforeSummary: "not_applicable",
  },

  // --- Errands (EP-04) ------------------------------------------------------
  {
    action: "errands.request_created",
    targetType: "errand_request",
    authority: { kind: "capability", capability: "errands.request.create" },
    reason: "not_applicable",
    beforeSummary: "not_applicable",
  },
  {
    action: "errands.request_updated",
    targetType: "errand_request",
    authority: { kind: "capability", capability: "errands.request.create" },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "errands.request_submitted",
    targetType: "errand_request",
    authority: { kind: "capability", capability: "errands.request.create" },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "errands.request_cancelled",
    targetType: "errand_request",
    authority: {
      kind: "capability",
      capability: "errands.request.cancel",
      continuation:
        "requester cancellation continuation of an existing submitted errand after Errand activity deactivation",
    },
    reason: "required",
    beforeSummary: "required",
  },
  {
    action: "errands.request_funded",
    targetType: "errand_request",
    authority: {
      kind: "capability",
      capability: "errands.request.track",
      continuation:
        "requester funding continuation of an existing errand after Errand activity deactivation",
    },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "errands.request_completed",
    targetType: "errand_request",
    authority: {
      kind: "capability",
      capability: "errands.request.track",
      continuation:
        "requester completion-confirmation continuation of an existing errand after Errand activity deactivation",
    },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "errands.request_auto_released",
    targetType: "errand_request",
    authority: {
      kind: "system",
      note: "worker/system 48-hour errand auto-release after delivery when no dispute is open",
    },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "errands.request_assigned",
    targetType: "errand_request",
    authority: { kind: "capability", capability: "logistics.assignment.accept" },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "errands.request_progressed",
    targetType: "errand_request",
    authority: {
      kind: "capability",
      capability: "logistics.delivery.progress",
      continuation:
        "assigned rider delivery-progress continuation after logistics activity deactivation",
    },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "errands.request_delivered",
    targetType: "errand_request",
    authority: {
      kind: "capability",
      capability: "logistics.delivery.complete",
      continuation:
        "assigned rider delivery-completion continuation after logistics activity deactivation",
    },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "errands.request_funding_denied",
    targetType: "errand_request",
    authority: {
      kind: "capability",
      capability: "errands.request.track",
      continuation:
        "denied errand funding recorded from an obligation continuation carries no acting capability",
    },
    reason: "not_applicable",
    beforeSummary: "not_applicable",
  },
  {
    action: "errands.request_release_denied",
    targetType: "errand_request",
    authority: {
      kind: "capability",
      capability: "errands.request.track",
      alternatives: ["errands.request.cancel"],
      continuation:
        "release denials recorded from system auto-release, cancellation continuation or approval-driven dispute outcomes carry no acting capability",
    },
    reason: "not_applicable",
    beforeSummary: "not_applicable",
  },

  // --- Logistics (EP-04) ----------------------------------------------------
  {
    action: "logistics.assignment_accepted",
    targetType: "logistics_assignment",
    authority: { kind: "capability", capability: "logistics.assignment.accept" },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "logistics.assignment_cancelled",
    targetType: "logistics_assignment",
    authority: { kind: "capability", capability: "logistics.assignment.accept" },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "logistics.assignment_expired",
    targetType: "logistics_assignment",
    authority: {
      kind: "system",
      note: "worker/system expiry when a dispatch offer passes its server-owned expiry",
    },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "logistics.dispatch_reassignment_hint",
    targetType: "dispatch",
    authority: {
      kind: "system",
      note: "worker/system reassignment hint emitted by offer expiry when no active assignment remains",
    },
    reason: "not_applicable",
    beforeSummary: "not_applicable",
  },
  {
    action: "logistics.dispatch_offered",
    targetType: "dispatch",
    authority: {
      kind: "self_service",
      note: "request owner broadcasting dispatch for their own dispatch-ready order or errand; ownership and eligibility are checked by the dispatch service",
    },
    reason: "not_applicable",
    beforeSummary: "not_applicable",
  },
  {
    action: "logistics.assignment_started",
    targetType: "logistics_assignment",
    authority: {
      kind: "capability",
      capability: "logistics.delivery.progress",
      continuation:
        "assigned rider delivery-progress continuation after logistics activity deactivation",
    },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "logistics.assignment_completed",
    targetType: "logistics_assignment",
    authority: {
      kind: "capability",
      capability: "logistics.delivery.complete",
      continuation:
        "assigned rider delivery-completion continuation after logistics activity deactivation",
    },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "logistics.delivery_progressed",
    targetType: "logistics_delivery",
    authority: {
      kind: "capability",
      capability: "logistics.delivery.progress",
      continuation:
        "assigned rider delivery-progress continuation after logistics activity deactivation",
    },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "logistics.delivery_stop_completed",
    targetType: "logistics_delivery",
    authority: {
      kind: "capability",
      capability: "logistics.delivery.progress",
      continuation:
        "assigned rider delivery-progress continuation after logistics activity deactivation",
    },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "logistics.delivery_completed",
    targetType: "logistics_delivery",
    authority: {
      kind: "capability",
      capability: "logistics.delivery.complete",
      continuation:
        "assigned rider delivery-completion continuation after logistics activity deactivation",
    },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "logistics.delivery_confirmation_code_viewed",
    targetType: "logistics_delivery",
    authority: {
      kind: "self_service",
      note: "delivery requester/recipient viewing the recipient confirmation code for their own delivery; the assigned rider and non-recipients receive not-found",
    },
    reason: "not_applicable",
    beforeSummary: "not_applicable",
  },
  {
    action: "logistics.provider_profile_created",
    targetType: "provider_profile",
    authority: { kind: "capability", capability: "logistics.pool.browse" },
    reason: "not_applicable",
    beforeSummary: "not_applicable",
  },
  {
    action: "logistics.provider_profile_updated",
    targetType: "provider_profile",
    authority: { kind: "capability", capability: "logistics.pool.browse" },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "logistics.provider_availability_updated",
    targetType: "provider_profile",
    authority: { kind: "capability", capability: "logistics.pool.browse" },
    reason: "not_applicable",
    beforeSummary: "required",
  },
  {
    action: "logistics.tracking_stream_opened",
    targetType: "logistics_tracking_context",
    authority: {
      kind: "self_service",
      note: "order/errand/delivery participant opening a tracking stream for their own context; participation and cursor are validated in scope",
    },
    reason: "not_applicable",
    beforeSummary: "not_applicable",
  },
  {
    action: "logistics.proof_of_delivery_upload_granted",
    targetType: "delivery_evidence",
    authority: {
      kind: "capability",
      capability: "logistics.delivery.complete",
      continuation:
        "assigned rider proof-of-delivery upload continuation after logistics activity deactivation",
    },
    reason: "not_applicable",
    beforeSummary: "not_applicable",
  },
  {
    action: "logistics.proof_of_delivery_read_granted",
    targetType: "delivery_evidence",
    authority: {
      kind: "self_service",
      note: "delivery participant reading CLEAN proof-of-delivery evidence for their own delivery; participation is bounded by delivery scope",
    },
    reason: "not_applicable",
    beforeSummary: "not_applicable",
  },
]

const BY_ACTION = new Map(EP02_AUDIT_ACTIONS.map((entry) => [entry.action, entry]))

/** Every declared platform audit action, in declaration order (name retained for compatibility). */
export const EP02_AUDIT_ACTION_LIST = EP02_AUDIT_ACTIONS

/** The declared action names, for the coverage test and for documentation. */
export const EP02_AUDIT_ACTION_NAMES: readonly string[] = EP02_AUDIT_ACTIONS.map(
  (entry) => entry.action,
)

/** The declaration for an action, or undefined when it is not declared. */
export function findEp02AuditAction(action: string): Ep02AuditAction | undefined {
  return BY_ACTION.get(action)
}
