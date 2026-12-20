import type {
  VerificationDecision,
  VerificationEvidenceItem,
  VerificationReviewDetail,
} from "./api"
import { formatBytes, formatTime } from "./format"

export interface VerificationEvidencePreview {
  readonly evidenceId: string
  readonly url: string
  readonly expiresAt: string
  readonly contentType: string
}

export interface VerificationDetailPanelProps {
  readonly detail: VerificationReviewDetail
  readonly preview: VerificationEvidencePreview | null
  readonly previewLoadingId: string | null
  readonly busy: boolean
  readonly onClose: () => void
  readonly onDecision: (decision: VerificationDecision) => void
  readonly onViewEvidence: (evidence: VerificationEvidenceItem) => void
}

const DOC_KIND_LABELS: Readonly<Record<string, string>> = {
  id_document: "Identity document",
  address_proof: "Proof of address",
  selfie: "Selfie",
  supporting: "Supporting document",
}

const SCAN_STATE_LABELS: Readonly<Record<string, string>> = {
  PENDING: "Scan pending",
  INFECTED: "Infected - quarantined",
  FAILED: "Scan failed",
  CLEAN: "Clean",
}

function reviewStatusChipClass(status: string): string {
  if (status === "approved") return "chip chip-ok"
  if (status === "rejected") return "chip chip-danger"
  return "chip"
}

function scanStateLabel(state: string | null): string {
  if (state === null) return "Case record"
  return SCAN_STATE_LABELS[state] ?? "Scan state unknown"
}

function scanStateChipClass(state: string | null): string {
  if (state === "CLEAN") return "chip chip-ok"
  if (state === "INFECTED" || state === "FAILED") return "chip chip-danger"
  return "chip"
}

function documentLabel(item: VerificationEvidenceItem): string {
  if (item.source === "case") return item.fileName ?? "Case evidence"
  if (item.docKind !== null && DOC_KIND_LABELS[item.docKind]) {
    return DOC_KIND_LABELS[item.docKind]
  }
  return "Evidence document"
}

function readHint(item: VerificationEvidenceItem): string {
  if (item.source !== "submission") return "Case record only"
  switch (item.scanState) {
    case "PENDING":
      return "Awaiting scan - not openable"
    case "INFECTED":
      return "Quarantined - not openable"
    case "FAILED":
      return "Scan failed - not openable"
    default:
      return "Not openable"
  }
}

function profileLine(locale: string | null, timezone: string | null): string {
  const parts = [locale, timezone].filter((value): value is string => Boolean(value))
  return parts.length > 0 ? parts.join(" · ") : "Not set"
}

function isViewableEvidence(item: VerificationEvidenceItem): boolean {
  return item.source === "submission" && item.scanState === "CLEAN"
}

function PreviewBody({
  preview,
  selected,
}: {
  readonly preview: VerificationEvidencePreview
  readonly selected: VerificationEvidenceItem | null
}) {
  const label = selected ? documentLabel(selected) : "Submitted document"
  const contentType = preview.contentType.toLowerCase()

  if (contentType === "application/pdf") {
    return (
      <iframe
        className="document-frame"
        src={preview.url}
        title={`${label} preview`}
        sandbox="allow-scripts"
        referrerPolicy="no-referrer"
      />
    )
  }
  if (contentType === "image/jpeg" || contentType === "image/png") {
    return (
      <img
        className="document-image"
        src={preview.url}
        alt={`${label} preview`}
        referrerPolicy="no-referrer"
      />
    )
  }
  return <div className="document-placeholder">This evidence type cannot be previewed inline.</div>
}

export function VerificationDetailPanel({
  detail,
  preview,
  previewLoadingId,
  busy,
  onClose,
  onDecision,
  onViewEvidence,
}: VerificationDetailPanelProps) {
  const applicant = detail.applicant
  const submission = detail.submission
  const pending = detail.reviewStatus === "pending"
  const selectedPreviewEvidence =
    preview === null
      ? null
      : (detail.evidence.find((item) => item.id === preview.evidenceId) ?? null)
  const hasCleanSubmissionEvidence = detail.evidence.some(isViewableEvidence)

  return (
    <section className="panel" aria-label={`Verification detail for ${detail.reference}`}>
      <div className="panel-head">
        <div>
          <h2>
            {detail.reference} · {detail.title}
          </h2>
          <p className="muted">
            {detail.lane} lane ·{" "}
            <span className={reviewStatusChipClass(detail.reviewStatus)}>
              {detail.reviewStatus.replace(/_/g, " ")}
            </span>
          </p>
        </div>
        <button type="button" className="button button-quiet button-small" onClick={onClose}>
          Close
        </button>
      </div>

      <dl className="details">
        <div>
          <dt>Case status</dt>
          <dd>{detail.caseStatus}</dd>
        </div>
        <div>
          <dt>Priority</dt>
          <dd>
            {detail.priority} · {detail.severity}
          </dd>
        </div>
        <div>
          <dt>Assignee</dt>
          <dd>{detail.assigneeName ?? detail.assigneeEmail ?? "Unassigned"}</dd>
        </div>
        <div>
          <dt>Opened</dt>
          <dd>{formatTime(detail.createdAt)}</dd>
        </div>
        {detail.decidedAt && (
          <div>
            <dt>Decision recorded</dt>
            <dd>
              {formatTime(detail.decidedAt)}
              {detail.decidedByName || detail.decidedByEmail
                ? ` · ${detail.decidedByName ?? detail.decidedByEmail}`
                : ""}
            </dd>
          </div>
        )}
        {detail.decisionReason && (
          <div>
            <dt>Decision reason</dt>
            <dd>{detail.decisionReason}</dd>
          </div>
        )}
        {detail.closureReason && detail.closureReason !== detail.decisionReason && (
          <div>
            <dt>Closure reason</dt>
            <dd>{detail.closureReason}</dd>
          </div>
        )}
      </dl>
      {detail.description && <p className="muted">{detail.description}</p>}

      <div className="grid-two">
        <div>
          <h3 className="section-title">Applicant details</h3>
          <p className="muted">Registration and profile information supplied by the applicant.</p>
          {applicant ? (
            <>
              <dl className="details">
                <div>
                  <dt>Display name</dt>
                  <dd>{applicant.displayName ?? "Not set"}</dd>
                </div>
                <div>
                  <dt>User name</dt>
                  <dd>{applicant.userDisplayName ?? "Not set"}</dd>
                </div>
                <div>
                  <dt>Legal name</dt>
                  <dd>{applicant.legalName ?? "Not set"}</dd>
                </div>
                <div>
                  <dt>Email</dt>
                  <dd>
                    {applicant.email ?? "Not set"}
                    {applicant.email
                      ? applicant.emailVerifiedAt
                        ? " · verified"
                        : " · not verified"
                      : ""}
                  </dd>
                </div>
                <div>
                  <dt>Phone</dt>
                  <dd>
                    {applicant.phone ?? "Not set"}
                    {applicant.phone
                      ? applicant.phoneVerifiedAt
                        ? " · verified"
                        : " · not verified"
                      : ""}
                  </dd>
                </div>
                <div>
                  <dt>Account</dt>
                  <dd>{applicant.accountStatus}</dd>
                </div>
                <div>
                  <dt>Current KYC tier</dt>
                  <dd>{applicant.currentKycTier.replace(/_/g, " ")}</dd>
                </div>
                <div>
                  <dt>Profile</dt>
                  <dd>{profileLine(applicant.locale, applicant.timezone)}</dd>
                </div>
                <div>
                  <dt>Account id</dt>
                  <dd className="mono">{applicant.accountId}</dd>
                </div>
              </dl>
              {applicant.business && (
                <>
                  <h3 className="section-title">Business</h3>
                  <dl className="details">
                    <div>
                      <dt>Trading name</dt>
                      <dd>{applicant.business.tradingName}</dd>
                    </div>
                    <div>
                      <dt>Legal name</dt>
                      <dd>{applicant.business.legalName}</dd>
                    </div>
                    <div>
                      <dt>Registration</dt>
                      <dd>{applicant.business.registrationNumber}</dd>
                    </div>
                    <div>
                      <dt>Jurisdiction</dt>
                      <dd>{applicant.business.jurisdiction ?? "Not set"}</dd>
                    </div>
                  </dl>
                </>
              )}
            </>
          ) : (
            <p className="muted">No applicant account is linked to this case.</p>
          )}

          <h3 className="section-title">Submission</h3>
          {submission ? (
            <dl className="details">
              <div>
                <dt>Attempt state</dt>
                <dd>{submission.state}</dd>
              </div>
              <div>
                <dt>Requested KYC tier</dt>
                <dd>
                  {submission.requestedKycTier
                    ? submission.requestedKycTier.replace(/_/g, " ")
                    : "Not requested"}
                </dd>
              </div>
              <div>
                <dt>Submitted</dt>
                <dd>
                  {submission.submittedAt ? formatTime(submission.submittedAt) : "Not submitted"}
                </dd>
              </div>
              <div>
                <dt>Frozen</dt>
                <dd>{submission.frozenAt ? formatTime(submission.frozenAt) : "Not frozen"}</dd>
              </div>
              <div>
                <dt>Decided</dt>
                <dd>{submission.decidedAt ? formatTime(submission.decidedAt) : "Not decided"}</dd>
              </div>
              <div>
                <dt>Reason code</dt>
                <dd>{submission.reasonCode ?? "None"}</dd>
              </div>
              <div>
                <dt>Submission id</dt>
                <dd className="mono">{submission.id}</dd>
              </div>
            </dl>
          ) : (
            <p className="muted">This case has no submitted lane evidence.</p>
          )}
        </div>

        <div>
          <h3 className="section-title">Document preview</h3>
          <p className="muted">
            Compare a clean submitted document with the applicant details beside it.
          </p>
          <div className="document-preview">
            {previewLoadingId !== null && (
              <div className="document-placeholder">Loading document preview...</div>
            )}
            {previewLoadingId === null && preview !== null && (
              <>
                <PreviewBody preview={preview} selected={selectedPreviewEvidence} />
                {selectedPreviewEvidence && (
                  <p className="muted">
                    {documentLabel(selectedPreviewEvidence)} ·{" "}
                    {formatBytes(selectedPreviewEvidence.sizeBytes)} ·{" "}
                    {formatTime(selectedPreviewEvidence.uploadedAt)} · link expires{" "}
                    {formatTime(preview.expiresAt)}
                  </p>
                )}
              </>
            )}
            {previewLoadingId === null && preview === null && (
              <div className="document-placeholder">
                {hasCleanSubmissionEvidence
                  ? "Choose a clean submitted document below to view it here."
                  : "No clean submitted document is available to view."}
              </div>
            )}
          </div>
        </div>
      </div>

      <h3 className="section-title">Submitted evidence</h3>
      <p className="muted">
        Documents are private. Viewing a clean document loads it through a short-lived link and
        writes an audit record. Non-clean files cannot be opened.
      </p>
      {detail.evidence.length === 0 && <p className="muted">No evidence recorded on this case.</p>}
      {detail.evidence.length > 0 && (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Document</th>
                <th>Content type</th>
                <th>Scan state</th>
                <th>Size</th>
                <th>Uploaded</th>
                <th>SHA-256</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {detail.evidence.map((item) => (
                <tr
                  key={`${item.source}-${item.id}`}
                  className={preview?.evidenceId === item.id ? "selected" : ""}
                >
                  <td>
                    <div>{documentLabel(item)}</div>
                    <div className="muted mono">{item.id.slice(0, 8)}</div>
                  </td>
                  <td>{item.contentType ?? "-"}</td>
                  <td>
                    <span className={scanStateChipClass(item.scanState)}>
                      {scanStateLabel(item.scanState)}
                    </span>
                    {item.source === "case" && item.evidenceStatus ? (
                      <div className="muted">{item.evidenceStatus}</div>
                    ) : null}
                  </td>
                  <td>{formatBytes(item.sizeBytes)}</td>
                  <td>{formatTime(item.uploadedAt)}</td>
                  <td className="mono" title={item.sha256 ?? undefined}>
                    {item.sha256 ? item.sha256.slice(0, 16) : "-"}
                  </td>
                  <td>
                    {isViewableEvidence(item) ? (
                      <button
                        type="button"
                        className="button button-quiet button-small"
                        onClick={() => onViewEvidence(item)}
                        disabled={busy || previewLoadingId !== null}
                      >
                        View document
                      </button>
                    ) : (
                      <span className="muted">{readHint(item)}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h3 className="section-title">Decision</h3>
      {pending ? (
        <>
          <p className="muted">
            Record the outcome after reviewing the submission and its evidence. Every decision is
            recorded on the case timeline and audited.
          </p>
          <div className="account-actions">
            <button
              type="button"
              className="button button-small"
              onClick={() => onDecision("approve")}
              disabled={busy}
            >
              Approve
            </button>
            <button
              type="button"
              className="button button-quiet button-small"
              onClick={() => onDecision("request_information")}
              disabled={busy}
            >
              Request info
            </button>
            <button
              type="button"
              className="button button-danger button-small"
              onClick={() => onDecision("reject")}
              disabled={busy}
            >
              Reject
            </button>
          </div>
        </>
      ) : (
        <p className="muted">
          This review is {detail.reviewStatus.replace(/_/g, " ")}. Corrections use the dual-control
          override path.
        </p>
      )}
    </section>
  )
}
