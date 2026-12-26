/**
 * The EP-02 audit list (EP-02-056).
 *
 * One declared entry per verification or financial action. The list is the
 * contract that `tests/audit-coverage.test.ts` enforces in both directions: an
 * EP-02 action emitted without a declaration fails the test, and a declaration
 * with no emit site fails it too. A new financial or verification mutation
 * therefore cannot reach `main` without an audit record and a declared owner.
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
  | { readonly kind: "capability"; readonly capability: string }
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
]

const BY_ACTION = new Map(EP02_AUDIT_ACTIONS.map((entry) => [entry.action, entry]))

/** Every declared EP-02 audit action, in declaration order. */
export const EP02_AUDIT_ACTION_LIST = EP02_AUDIT_ACTIONS

/** The declared action names, for the coverage test and for documentation. */
export const EP02_AUDIT_ACTION_NAMES: readonly string[] = EP02_AUDIT_ACTIONS.map(
  (entry) => entry.action,
)

/** The declaration for an action, or undefined when it is not an EP-02 action. */
export function findEp02AuditAction(action: string): Ep02AuditAction | undefined {
  return BY_ACTION.get(action)
}
