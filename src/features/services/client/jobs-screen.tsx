import { useState } from "react"

import { Briefcase, MessageCircle, Plus, Users } from "lucide-react"
import { useQuery, useQueryClient } from "@tanstack/react-query"

import { Button, colorTokens, fontTokens } from "@hivorr/design"
import type { Job, JobStatus } from "@hivorr/shared"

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
  StatusFor,
  formatDate,
  moneyLabel,
  statusLabel,
  useBreakpoint,
} from "@hivorr/design"

type JobAction = "publish" | "pause" | "resume" | "close" | "cancel"
type JobFilter = "ALL" | JobStatus

const JOB_ACTIONS: Readonly<Record<JobStatus, readonly JobAction[]>> = {
  DRAFT: ["publish", "cancel"],
  OPEN: ["pause", "close", "cancel"],
  PAUSED: ["resume", "close", "cancel"],
  CLOSED: [],
  CANCELLED: [],
}

const ACTION_COPY: Readonly<
  Record<
    JobAction,
    { readonly label: string; readonly confirmLabel: string; readonly description: string }
  >
> = {
  publish: {
    label: "Publish job",
    confirmLabel: "Publish job",
    description:
      "Publishing makes this job visible to professionals. The server checks your Hire capability first.",
  },
  pause: {
    label: "Pause job",
    confirmLabel: "Pause job",
    description:
      "Pausing hides this job from discovery until you resume it. Existing records stay intact.",
  },
  resume: {
    label: "Resume job",
    confirmLabel: "Resume job",
    description:
      "Resuming returns this job to discovery. The server checks your Hire capability first.",
  },
  close: {
    label: "Close job",
    confirmLabel: "Close job",
    description: "Closing marks the job as closed. It can no longer be reopened.",
  },
  cancel: {
    label: "Cancel job",
    confirmLabel: "Cancel job",
    description: "Cancelling marks the job as cancelled. It can no longer be reopened.",
  },
}

const FILTERS: readonly { readonly value: JobFilter; readonly label: string }[] = [
  { value: "ALL", label: "All Jobs" },
  { value: "DRAFT", label: "Draft" },
  { value: "OPEN", label: "Open" },
  { value: "PAUSED", label: "Paused" },
  { value: "CLOSED", label: "Closed" },
  { value: "CANCELLED", label: "Cancelled" },
]

export interface PendingJobAction {
  readonly job: Job
  readonly action: JobAction
}

export interface ClientJobsViewProps {
  readonly jobs: readonly Job[]
  readonly filter: JobFilter
  readonly onFilterChange: (filter: JobFilter) => void
  readonly loading?: boolean
  readonly denial?: DenialCopy
  readonly onActionRequest: (job: Job, action: JobAction) => void
  readonly pendingAction?: PendingJobAction
  readonly actionDenial?: DenialCopy
  readonly actionBusy?: boolean
  readonly onConfirmAction: () => void
  readonly onCloseAction: () => void
}

export function ClientJobsView({
  jobs,
  filter,
  onFilterChange,
  loading = false,
  denial,
  onActionRequest,
  pendingAction,
  actionDenial,
  actionBusy = false,
  onConfirmAction,
  onCloseAction,
}: ClientJobsViewProps) {
  const { isDesktop } = useBreakpoint()
  const visible = filter === "ALL" ? jobs : jobs.filter((job) => job.status === filter)

  return (
    <div style={{ maxWidth: 1100, margin: "0 auto" }}>
      <PageHeader
        eyebrow="My jobs"
        title="My Posted Jobs"
        description="Jobs posted from this account. Status values and permitted actions come from the server."
        action={
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <LinkButton to="/explore/hire/contracts" variant="secondary">
              Contracts
            </LinkButton>
            <LinkButton to="/explore/hire/post-job" icon={<Plus size={16} />}>
              Post New Job
            </LinkButton>
          </div>
        }
      />

      {denial ? <DenialNotice denial={denial} /> : null}

      <div style={{ display: "flex", gap: 8, marginBottom: 18, flexWrap: "wrap" }}>
        {FILTERS.map((item) => {
          const active = filter === item.value
          return (
            <button
              key={item.value}
              type="button"
              aria-pressed={active}
              onClick={() => onFilterChange(item.value)}
              style={{
                padding: "7px 16px",
                borderRadius: 20,
                fontSize: 12,
                fontWeight: 700,
                background: active ? colorTokens.brand : colorTokens.surface,
                color: active ? colorTokens.surface : colorTokens.gray,
                border: `1px solid ${active ? colorTokens.brand : colorTokens.border}`,
                cursor: "pointer",
              }}
            >
              {item.label}
            </button>
          )
        })}
      </div>

      {loading ? (
        <p role="status" style={{ color: colorTokens.gray, fontSize: 13 }}>
          Loading jobs…
        </p>
      ) : jobs.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Briefcase size={22} color={colorTokens.brand} />}
            title="No jobs yet"
            description="Post your first job to start receiving applications from professionals."
            action={<LinkButton to="/explore/hire/post-job">Post a Job</LinkButton>}
          />
        </Card>
      ) : visible.length === 0 ? (
        <Card>
          <EmptyState
            title="No jobs match this filter"
            description={`There are no jobs in ${statusLabel(filter)} state on this account.`}
            action={
              <Button variant="secondary" size="sm" onClick={() => onFilterChange("ALL")}>
                Show all jobs
              </Button>
            }
          />
        </Card>
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: isDesktop ? "repeat(2, minmax(0, 1fr))" : "1fr",
            gap: 14,
          }}
        >
          {visible.map((job) => (
            <Card key={job.id} padding={18}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  gap: 10,
                  alignItems: "flex-start",
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 6 }}>
                    <StatusFor value={job.status} />
                    {job.locationText ? (
                      <span style={{ fontSize: 11, color: colorTokens.mutedText }}>
                        {job.locationText}
                      </span>
                    ) : null}
                  </div>
                  <h2
                    style={{
                      fontFamily: fontTokens.display,
                      fontWeight: 700,
                      fontSize: 15,
                      color: colorTokens.ink,
                      lineHeight: 1.3,
                    }}
                  >
                    {job.title}
                  </h2>
                </div>
                <p
                  style={{
                    fontFamily: fontTokens.display,
                    fontWeight: 800,
                    fontSize: 15,
                    color: colorTokens.success,
                    flexShrink: 0,
                  }}
                >
                  {moneyLabel(job.budgetAmount, job.currency)}
                </p>
              </div>
              <p
                style={{
                  fontSize: 12,
                  color: colorTokens.gray,
                  lineHeight: 1.55,
                  marginTop: 10,
                  maxHeight: 56,
                  overflow: "hidden",
                }}
              >
                {job.description}
              </p>
              <p style={{ fontSize: 11, color: colorTokens.mutedText, marginTop: 8 }}>
                Created {formatDate(job.createdAt)}
                {job.publishedAt ? ` · Published ${formatDate(job.publishedAt)}` : ""}
              </p>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
                <LinkButton
                  to={`/explore/hire/applications?jobId=${job.id}`}
                  size="sm"
                  icon={<Users size={12} />}
                >
                  Applications
                </LinkButton>
                <LinkButton
                  to={`/messages?contextType=job&contextId=${job.id}`}
                  size="sm"
                  variant="ghost"
                  icon={<MessageCircle size={12} />}
                >
                  Messages
                </LinkButton>
                {JOB_ACTIONS[job.status].map((action) => (
                  <Button
                    key={action}
                    size="sm"
                    variant={
                      action === "cancel"
                        ? "danger"
                        : action === "close" || action === "pause"
                          ? "secondary"
                          : "primary"
                    }
                    onClick={() => onActionRequest(job, action)}
                  >
                    {ACTION_COPY[action].label}
                  </Button>
                ))}
              </div>
            </Card>
          ))}
        </div>
      )}

      {pendingAction ? (
        <FinancialActionDialog
          eyebrow="My jobs"
          title={`${ACTION_COPY[pendingAction.action].confirmLabel} "${pendingAction.job.title}"?`}
          summary={
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <p style={{ fontSize: 13, color: colorTokens.bodySoft, lineHeight: 1.6 }}>
                {ACTION_COPY[pendingAction.action].description}
              </p>
              <p style={{ fontSize: 12, color: colorTokens.mutedText }}>
                Current status: {statusLabel(pendingAction.job.status)} ·{" "}
                {moneyLabel(pendingAction.job.budgetAmount, pendingAction.job.currency)}
              </p>
            </div>
          }
          confirmLabel={ACTION_COPY[pendingAction.action].confirmLabel}
          busyLabel="Working…"
          busy={actionBusy}
          denial={actionDenial}
          onConfirm={onConfirmAction}
          onClose={onCloseAction}
        />
      ) : null}
    </div>
  )
}

function JobsContainer() {
  const queryClient = useQueryClient()
  const [filter, setFilter] = useState<JobFilter>("ALL")
  const [pendingAction, setPendingAction] = useState<PendingJobAction | undefined>()
  const [actionDenial, setActionDenial] = useState<DenialCopy | undefined>()
  const [actionBusy, setActionBusy] = useState(false)

  const jobsQuery = useQuery({
    queryKey: ["client", "jobs"],
    queryFn: async () => expectResult(await apiClient.listMyJobs()) as unknown as readonly Job[],
  })

  async function confirmAction() {
    if (!pendingAction) return
    const { job, action } = pendingAction
    setActionBusy(true)
    setActionDenial(undefined)
    try {
      if (action === "publish") await expectResult(await apiClient.publishJob({ id: job.id }))
      if (action === "pause") await expectResult(await apiClient.pauseJob({ id: job.id }))
      if (action === "resume") await expectResult(await apiClient.resumeJob({ id: job.id }))
      if (action === "close") await expectResult(await apiClient.closeJob({ id: job.id }))
      if (action === "cancel") await expectResult(await apiClient.cancelJob({ id: job.id }))
      setPendingAction(undefined)
      await queryClient.invalidateQueries({ queryKey: ["client", "jobs"] })
    } catch (error) {
      setActionDenial(denialFrom(error))
    } finally {
      setActionBusy(false)
    }
  }

  return (
    <ClientJobsView
      jobs={jobsQuery.data ?? []}
      filter={filter}
      onFilterChange={setFilter}
      loading={jobsQuery.isPending}
      denial={jobsQuery.error ? denialFrom(jobsQuery.error) : undefined}
      onActionRequest={(job, action) => {
        setActionDenial(undefined)
        setPendingAction({ job, action })
      }}
      pendingAction={pendingAction}
      actionDenial={actionDenial}
      actionBusy={actionBusy}
      onConfirmAction={() => void confirmAction()}
      onCloseAction={() => {
        if (actionBusy) return
        setPendingAction(undefined)
        setActionDenial(undefined)
      }}
    />
  )
}

export function ClientJobsScreen() {
  return <ClientScreen active="client-jobs">{() => <JobsContainer />}</ClientScreen>
}
