import { useEffect, useState } from "react"

import { FileText, Users } from "lucide-react"
import { useSearchParams } from "react-router"
import { useQuery, useQueryClient } from "@tanstack/react-query"

import { Button, colorTokens, fontTokens, radiusTokens } from "@hivorr/design"
import type { Application, ApplicationReviewDecision, Job } from "@hivorr/shared"

import { FinancialActionDialog } from "@hivorr/design"
import { denialFrom } from "@hivorr/app-shell"
import type { DenialCopy } from "@hivorr/shared"
import { apiClient } from "@hivorr/app-shell"
import { expectResult } from "@hivorr/app-shell"
import { ClientScreen } from "../../../app/shells/client-shell"
import {
  Card,
  DenialNotice,
  EmptyState,
  LinkButton,
  PageHeader,
  SelectField,
  StatusFor,
  formatDate,
  moneyLabel,
  statusLabel,
  useBreakpoint,
} from "@hivorr/design"

export interface PendingApplicationDecision {
  readonly job: Job
  readonly application: Application
  readonly decision: ApplicationReviewDecision
}

const DECISION_LABELS: Readonly<Record<ApplicationReviewDecision, string>> = {
  SHORTLIST: "Shortlist",
  REJECT: "Reject",
  ACCEPT: "Accept",
}

function decisionsFor(status: Application["status"]): readonly ApplicationReviewDecision[] {
  if (status === "SUBMITTED") return ["SHORTLIST", "ACCEPT", "REJECT"]
  if (status === "SHORTLISTED") return ["ACCEPT", "REJECT"]
  return []
}

function targetStatus(decision: ApplicationReviewDecision): string {
  if (decision === "SHORTLIST") return "SHORTLISTED"
  if (decision === "ACCEPT") return "ACCEPTED"
  return "REJECTED"
}

export interface ClientApplicationsViewProps {
  readonly jobs: readonly Job[]
  readonly selectedJobId: string
  readonly onSelectJob: (jobId: string) => void
  readonly applications: readonly Application[]
  readonly loadingJobs?: boolean
  readonly loadingApplications?: boolean
  readonly denial?: DenialCopy
  readonly onDecisionRequest: (
    job: Job,
    application: Application,
    decision: ApplicationReviewDecision,
  ) => void
  readonly pendingDecision?: PendingApplicationDecision
  readonly actionDenial?: DenialCopy
  readonly actionBusy?: boolean
  readonly onConfirmDecision: () => void
  readonly onCloseDecision: () => void
}

export function ClientApplicationsView({
  jobs,
  selectedJobId,
  onSelectJob,
  applications,
  loadingJobs = false,
  loadingApplications = false,
  denial,
  onDecisionRequest,
  pendingDecision,
  actionDenial,
  actionBusy = false,
  onConfirmDecision,
  onCloseDecision,
}: ClientApplicationsViewProps) {
  const { isDesktop } = useBreakpoint()
  const selectedJob = jobs.find((job) => job.id === selectedJobId)

  return (
    <div style={{ maxWidth: 1100, margin: "0 auto" }}>
      <PageHeader
        eyebrow="Applications"
        title="Applications"
        description="Review and manage applicants for your jobs. Status changes are made by the server."
      />

      {denial ? <DenialNotice denial={denial} /> : null}

      {loadingJobs ? (
        <p role="status" style={{ color: colorTokens.gray, fontSize: 13 }}>
          Loading your jobs…
        </p>
      ) : jobs.length === 0 ? (
        <Card>
          <EmptyState
            icon={<FileText size={22} color={colorTokens.brand} />}
            title="Post a job to receive applications"
            description="Applications appear here once you publish a job and professionals apply to it."
            action={<LinkButton to="/explore/hire/post-job">Post a Job</LinkButton>}
          />
        </Card>
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: isDesktop ? "260px minmax(0, 1fr)" : "1fr",
            gap: 20,
            alignItems: "start",
          }}
        >
          {isDesktop ? (
            <Card>
              <p
                style={{
                  fontFamily: fontTokens.display,
                  fontWeight: 700,
                  fontSize: 12,
                  color: colorTokens.mutedText,
                  marginBottom: 12,
                  textTransform: "uppercase",
                  letterSpacing: 0.5,
                }}
              >
                Your Jobs
              </p>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {jobs.map((job) => {
                  const active = job.id === selectedJobId
                  return (
                    <button
                      key={job.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onSelectJob(job.id)}
                      style={{
                        width: "100%",
                        padding: "10px 12px",
                        borderRadius: 11,
                        background: active ? colorTokens.brandTint : "transparent",
                        textAlign: "left",
                        border: `1.5px solid ${active ? colorTokens.brand : "transparent"}`,
                        cursor: "pointer",
                      }}
                    >
                      <span
                        style={{
                          display: "block",
                          fontSize: 13,
                          fontWeight: 700,
                          color: active ? colorTokens.brand : colorTokens.ink,
                          marginBottom: 5,
                        }}
                      >
                        {job.title}
                      </span>
                      <StatusFor value={job.status} />
                    </button>
                  )
                })}
              </div>
            </Card>
          ) : (
            <Card padding={14}>
              <SelectField
                label="Select Job"
                value={selectedJobId}
                onChange={onSelectJob}
                options={jobs.map((job) => ({ value: job.id, label: job.title }))}
                emptyLabel="Select a job"
              />
            </Card>
          )}

          <div style={{ minWidth: 0 }}>
            <Card>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  marginBottom: 16,
                  paddingBottom: 14,
                  borderBottom: `1px solid ${colorTokens.border}`,
                  flexWrap: "wrap",
                }}
              >
                <div style={{ flex: 1, minWidth: 180 }}>
                  <h2
                    style={{
                      fontFamily: fontTokens.display,
                      fontWeight: 700,
                      fontSize: 16,
                      color: colorTokens.ink,
                    }}
                  >
                    {selectedJob?.title ?? "Select a job"}
                  </h2>
                  {selectedJob ? (
                    <p style={{ fontSize: 13, color: colorTokens.gray, marginTop: 3 }}>
                      {applications.length} application
                      {applications.length === 1 ? "" : "s"} ·{" "}
                      {moneyLabel(selectedJob.budgetAmount, selectedJob.currency)} budget
                    </p>
                  ) : null}
                </div>
                {selectedJob ? <StatusFor value={selectedJob.status} /> : null}
              </div>

              {loadingApplications ? (
                <p role="status" style={{ color: colorTokens.gray, fontSize: 13 }}>
                  Loading applications…
                </p>
              ) : applications.length === 0 ? (
                <EmptyState
                  icon={<Users size={22} color={colorTokens.brand} />}
                  title="No applications yet for this job"
                  description="When a professional applies, their cover note and proposed amount appear here for review."
                />
              ) : (
                <div style={{ display: "flex", flexDirection: "column" }}>
                  {applications.map((application, index) => (
                    <div
                      key={application.id}
                      style={{
                        padding: "16px 0",
                        borderTop: index === 0 ? "none" : `1px solid ${colorTokens.border}`,
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "flex-start",
                          justifyContent: "space-between",
                          gap: 10,
                          flexWrap: "wrap",
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <p style={{ fontSize: 13, fontWeight: 700, color: colorTokens.ink }}>
                            Professional applicant
                          </p>
                          <p
                            style={{
                              fontSize: 11,
                              color: colorTokens.mutedText,
                              marginTop: 3,
                              wordBreak: "break-all",
                            }}
                          >
                            {application.professionalAccountId}
                          </p>
                          <p style={{ fontSize: 11, color: colorTokens.mutedText, marginTop: 3 }}>
                            Applied {formatDate(application.submittedAt ?? application.createdAt)}
                          </p>
                        </div>
                        <div
                          style={{
                            display: "flex",
                            flexDirection: "column",
                            gap: 6,
                            alignItems: "flex-end",
                          }}
                        >
                          <StatusFor value={application.status} />
                          {application.proposedAmount && application.currency ? (
                            <span style={{ fontSize: 12, fontWeight: 700, color: colorTokens.ink }}>
                              {moneyLabel(application.proposedAmount, application.currency)}
                            </span>
                          ) : (
                            <span style={{ fontSize: 11, color: colorTokens.mutedText }}>
                              No proposed amount
                            </span>
                          )}
                        </div>
                      </div>

                      <div
                        style={{
                          background: colorTokens.surfaceMuted,
                          borderRadius: radiusTokens.control,
                          padding: "10px 12px",
                          marginTop: 10,
                        }}
                      >
                        <p style={{ fontSize: 13, color: colorTokens.bodySoft, lineHeight: 1.6 }}>
                          {application.coverNote}
                        </p>
                      </div>

                      {selectedJob && decisionsFor(application.status).length > 0 ? (
                        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
                          {decisionsFor(application.status).map((decision) => (
                            <Button
                              key={decision}
                              size="sm"
                              variant={
                                decision === "REJECT"
                                  ? "danger"
                                  : decision === "SHORTLIST"
                                    ? "secondary"
                                    : "primary"
                              }
                              onClick={() => onDecisionRequest(selectedJob, application, decision)}
                            >
                              {DECISION_LABELS[decision]}
                            </Button>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </div>
      )}

      {pendingDecision ? (
        <FinancialActionDialog
          eyebrow="Applications"
          title={`${DECISION_LABELS[pendingDecision.decision]} this application?`}
          summary={
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <p style={{ fontSize: 13, color: colorTokens.bodySoft, lineHeight: 1.6 }}>
                The server will move this application to{" "}
                <strong style={{ color: colorTokens.ink }}>
                  {statusLabel(targetStatus(pendingDecision.decision))}
                </strong>
                . Accepting marks the application as accepted; creating the engagement is a separate
                contract step.
              </p>
              <p style={{ fontSize: 12, color: colorTokens.mutedText }}>
                {pendingDecision.job.title} · applicant{" "}
                <span style={{ wordBreak: "break-all" }}>
                  {pendingDecision.application.professionalAccountId}
                </span>
              </p>
            </div>
          }
          confirmLabel={DECISION_LABELS[pendingDecision.decision]}
          busyLabel="Working…"
          busy={actionBusy}
          denial={actionDenial}
          onConfirm={onConfirmDecision}
          onClose={onCloseDecision}
        />
      ) : null}
    </div>
  )
}

function ApplicationsContainer() {
  const queryClient = useQueryClient()
  const [searchParams] = useSearchParams()
  const [selectedJobId, setSelectedJobId] = useState(() => searchParams.get("jobId") ?? "")
  const [pendingDecision, setPendingDecision] = useState<PendingApplicationDecision | undefined>()
  const [actionDenial, setActionDenial] = useState<DenialCopy | undefined>()
  const [actionBusy, setActionBusy] = useState(false)

  const jobsQuery = useQuery({
    queryKey: ["client", "jobs"],
    queryFn: async () => expectResult(await apiClient.listMyJobs()) as unknown as readonly Job[],
  })
  const jobs = jobsQuery.data ?? []

  useEffect(() => {
    const requested = searchParams.get("jobId")
    if (requested && jobs.some((job) => job.id === requested) && requested !== selectedJobId) {
      setSelectedJobId(requested)
      return
    }
    if (jobs.length > 0 && !jobs.some((job) => job.id === selectedJobId)) {
      setSelectedJobId(jobs[0]?.id ?? "")
    }
  }, [jobs, searchParams, selectedJobId])

  const applicationsQuery = useQuery({
    queryKey: ["client", "applications", selectedJobId],
    queryFn: async () =>
      expectResult(
        await apiClient.listJobApplications({
          id: selectedJobId,
        }),
      ) as unknown as readonly Application[],
    enabled: selectedJobId.length > 0,
  })

  async function confirmDecision() {
    if (!pendingDecision) return
    setActionBusy(true)
    setActionDenial(undefined)
    try {
      await expectResult(
        await apiClient.decideJobApplication(
          { id: pendingDecision.job.id, applicationId: pendingDecision.application.id },
          { decision: pendingDecision.decision },
        ),
      )
      setPendingDecision(undefined)
      await queryClient.invalidateQueries({
        queryKey: ["client", "applications", pendingDecision.job.id],
      })
    } catch (error) {
      setActionDenial(denialFrom(error))
    } finally {
      setActionBusy(false)
    }
  }

  const error = jobsQuery.error ?? applicationsQuery.error

  return (
    <ClientApplicationsView
      jobs={jobs}
      selectedJobId={selectedJobId}
      onSelectJob={setSelectedJobId}
      applications={applicationsQuery.data ?? []}
      loadingJobs={jobsQuery.isPending}
      loadingApplications={applicationsQuery.isPending && selectedJobId.length > 0}
      denial={error ? denialFrom(error) : undefined}
      onDecisionRequest={(job, application, decision) => {
        setActionDenial(undefined)
        setPendingDecision({ job, application, decision })
      }}
      pendingDecision={pendingDecision}
      actionDenial={actionDenial}
      actionBusy={actionBusy}
      onConfirmDecision={() => void confirmDecision()}
      onCloseDecision={() => {
        if (actionBusy) return
        setPendingDecision(undefined)
        setActionDenial(undefined)
      }}
    />
  )
}

export function ClientApplicationsScreen() {
  return <ClientScreen active="client-applications">{() => <ApplicationsContainer />}</ClientScreen>
}
