/**
 * Public interface of the finance module.
 *
 * Owns the `finance` schema: ledger accounts, journal entries, escrow,
 * payouts, limits, reconciliation and commission. Other modules import from
 * this file only. `EP-02-031` adds the posting domain and write path;
 * `EP-02-032` adds the derived wallet and statement reads.
 */
export {
  LedgerValidationError,
  MAXIMUM_IDEMPOTENCY_KEY_LENGTH,
  MAXIMUM_POSTINGS,
  MAXIMUM_REFERENCE_LENGTH,
  MINIMUM_IDEMPOTENCY_KEY_LENGTH,
  MINIMUM_POSTINGS,
  MINIMUM_REFERENCE_LENGTH,
  deriveAccountEffects,
  validateJournalEntry,
} from "./ledger"
export type {
  LedgerAccountEffect,
  LedgerEntryInput,
  LedgerEntryValidationOptions,
  LedgerPostingInput,
  LedgerReversalTarget,
  LedgerValidationCode,
  ValidatedEntry,
  ValidatedPosting,
} from "./ledger"
export { LedgerService } from "./ledger.service"
export type { LedgerPostingContext, PostedJournalEntry } from "./ledger.service"
export { DEFAULT_STATEMENT_LIMIT, MAXIMUM_STATEMENT_LIMIT, WalletService } from "./wallet.service"
export type { WalletReadContext, WalletStatementQuery } from "./wallet.service"
export { ESCROW_ACTIVITIES, EscrowService } from "./escrow.service"
export type {
  EscrowActivitySummary,
  EscrowTransitionInput,
  EscrowView,
  EscrowWriteContext,
  OpenEscrowInput,
} from "./escrow.service"
export { LEDGER_IDEMPOTENCY_SCOPE, hashLedgerEntry, ledgerIdempotencyKey } from "./idempotency"
export { ProviderReferenceService } from "./provider-reference.service"
export type {
  LinkProviderReferenceInput,
  ProviderReferenceContext,
  ProviderReferenceView,
  RecordProviderReferenceInput,
  RecordProviderReferenceResult,
} from "./provider-reference.service"
export {
  FINANCE_LIMIT_PERIODS,
  FINANCE_LIMIT_TYPES,
  FINANCIALLY_ELIGIBLE_TIERS,
  evaluateFinanceLimit,
  financeLimitPeriodStart,
  selectFinanceLimit,
} from "./limits"
export type {
  FinanceLimitDecision,
  FinanceLimitDenialReason,
  FinanceLimitEvaluation,
  FinanceLimitPeriod,
  FinanceLimitRule,
  FinanceLimitSelection,
  FinanceLimitType,
} from "./limits"
export { FinanceLimitService } from "./limit.service"
export type {
  FinanceLimitCheckInput,
  FinanceLimitView,
  SetFinanceLimitInput,
} from "./limit.service"
export { DepositEligibilityService } from "./deposit-eligibility.service"
export type {
  DepositBlockReason,
  DepositCheckInput,
  DepositDecision,
} from "./deposit-eligibility.service"
export { CollectionAccountService } from "./collection-account.service"
export type {
  CollectionAccountView,
  CreateCollectionAccountInput,
} from "./collection-account.service"
export { DepositPostingService } from "./deposit-posting.service"
export type { DepositPostingView, PostDepositInput } from "./deposit-posting.service"
export { canonicalPayerName, matchPayerName } from "./payer-name-match"
export type {
  PayerNameMatchReason,
  PayerNameMatchResult,
  PayerNameRejectReason,
} from "./payer-name-match"
export {
  PAYOUT_ACCOUNT_NAME_RESOLVER,
  PayoutAccountService,
  hasVerifiedPayoutDestinationInTransaction,
} from "./payout-account.service"
export { PayoutRequestService } from "./payout-request.service"
export {
  MAXIMUM_TRACE_CORRELATION_LENGTH,
  MINIMUM_TRACE_CORRELATION_LENGTH,
  buildFinancialTrace,
  readFinancialTrace,
} from "./trace"
export type {
  FinancialTraceAuditView,
  FinancialTraceEntryView,
  FinancialTracePostingView,
  FinancialTraceProviderReferenceView,
  FinancialTraceReconciliationItemView,
  FinancialTraceView,
} from "./trace"
export type {
  PayoutRequestRow,
  PayoutRequestView,
  RequestPayoutInput,
} from "./payout-request.service"
export { payoutRequestToView } from "./payout-request.service"
export { PAYOUT_PROVIDER, PayoutExecutionService } from "./payout-execution.service"
export type { ExecutePayoutInput, PayoutProviderPort } from "./payout-execution.service"
export type {
  BindPayoutAccountInput,
  DisablePayoutAccountInput,
  PayoutAccountNameResolver,
  PayoutAccountView,
} from "./payout-account.service"
export {
  PAYOUT_ACCOUNT_NUMBER_PATTERN,
  PAYOUT_BANK_CODE_PATTERN,
  PayoutAccountCipher,
  accountNamesMatch,
  normalizeAccountName,
  normalizeAccountNumber,
} from "./payout-account-crypto"
export type { EncryptedPayoutAccount, PayoutAccountKeys } from "./payout-account-crypto"
export {
  RECONCILIATION_ITEM_TYPES,
  RECONCILIATION_RUN_STATUSES,
  compareReconciliation,
} from "./reconciliation"
export type {
  LedgerSettlementRecord,
  LedgerSettlementStatus,
  ProviderSettlementRecord,
  ReconciliationComparison,
  ReconciliationComparisonInput,
  ReconciliationDirection,
  ReconciliationItem,
  ReconciliationItemType,
  ReconciliationRunStatus,
  SettlementStatus,
} from "./reconciliation"
export { ReconciliationService, SYSTEM_ACTOR_ID } from "./reconciliation.service"
export type {
  CompleteReconciliationRunInput,
  OpenReconciliationRunInput,
  ReadReconciliationLedgerInput,
  ReconciliationDatabase,
  ReconciliationLedgerRow,
  ReconciliationLogger,
  ReconciliationReport,
  ReconciliationRunRow,
  ReconciliationStore,
  RecordReconciliationItemInput,
  RunReconciliationInput,
} from "./reconciliation.service"
export {
  RECONCILIATION_ITEM_PAGE_SIZE,
  RECONCILIATION_RUN_PAGE_SIZE,
  listReconciliationItems,
  listReconciliationRuns,
} from "./reconciliation-report"
export type {
  ReconciliationItemPage,
  ReconciliationItemView,
  ReconciliationRunPage,
  ReconciliationRunQuery,
  ReconciliationRunView,
} from "./reconciliation-report"
