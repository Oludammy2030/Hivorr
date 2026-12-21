import { useState } from "react"

import { FileText, MapPin, Search, ShieldCheck } from "lucide-react"
import { Link } from "react-router"
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query"

import type { SessionResponse } from "@hivorr/api-client"
import { TextField, colorTokens, fontTokens } from "@hivorr/design"
import type { Application, PublicJob } from "@hivorr/shared"

import { denialFrom } from "@hivorr/app-shell"
import { denialFor, type DenialCopy } from "@hivorr/shared"
import { apiClient } from "@hivorr/app-shell"
import { expectResult } from "@hivorr/app-shell"
import { ProfessionalScreen } from "../../../app/shells/professional-shell"
import {
  Card,
  DenialNotice,
  EmptyState,
  InfoNote,
  LinkButton,
  PageHeader,
  SearchField,
  SelectField,
  StatusFor,
  TextAreaField,
  formatDate,
  moneyLabel,
  useBreakpoint,
} from "@hivorr/design"
import { ProButton, ProFieldNote } from "./ui"

interface DiscoverPage {
  readonly data: readonly PublicJob[]
  readonly page: { readonly hasMore: boolean; readonly nextCursor: string | null }
}

interface TaxonomyNode {
  readonly id: string
  readonly taxonomy: string
  readonly level: string
  readonly name: string
  readonly isActive: boolean
}

export interface ProDiscoverViewProps {
  readonly session: SessionResponse
  readonly jobs: readonly PublicJob[]
  readonly applications: readonly Application[]
  readonly hasMore: boolean
  readonly loading?: boolean
  readonly loadingMore?: boolean
  readonly onLoadMore?: () => void
  readonly searchInput: string
  readonly onSearchInputChange: (value: string) => void
  readonly onSearchSubmit: () => void
  readonly professionId: string
  readonly professionOptions: readonly { readonly value: string; readonly label: string }[]
  readonly onProfessionChange: (value: string) => void
  readonly locationInput: string
  readonly onLocationInputChange: (value: string) => void
  readonly onApplyLocation: () => void
  readonly onClearFilters: () => void
  readonly applyingJob?: PublicJob
  readonly onStartApply: (job: PublicJob) => void
  readonly onCancelApply: () => void
  readonly coverNote: string
  readonly onCoverNoteChange: (value: string) => void
  readonly proposedAmount: string
  readonly onProposedAmountChange: (value: string) => void
  readonly formBusy?: boolean
  readonly formDenial?: DenialCopy
  readonly notice?: string
  readonly onSaveDraft: () => void
  readonly onSubmitApplication: () => void
  readonly denial?: DenialCopy
}

function applicationFor(
  jobId: string,
  applications: readonly Application[],
): Application | undefined {
  return applications.find((application) => application.jobId === jobId)
}

export function ProDiscoverView({
  session,
  jobs,
  applications,
  hasMore,
  loading = false,
  loadingMore = false,
  onLoadMore,
  searchInput,
  onSearchInputChange,
  onSearchSubmit,
  professionId,
  professionOptions,
  onProfessionChange,
  locationInput,
  onLocationInputChange,
  onApplyLocation,
  onClearFilters,
  applyingJob,
  onStartApply,
  onCancelApply,
  coverNote,
  onCoverNoteChange,
  proposedAmount,
  onProposedAmountChange,
  formBusy = false,
  formDenial,
  notice,
  onSaveDraft,
  onSubmitApplication,
  denial,
}: ProDiscoverViewProps) {
  const { isDesktop, isMobile } = useBreakpoint()
  const offerState = session.activities.find((activity) => activity.id === "services.offer")?.state
  const canApply = session.capabilities.includes("services.job.apply")
  const hasFilters =
    searchInput.trim().length > 0 || professionId.length > 0 || locationInput.trim().length > 0
  const applyingApplication = applyingJob ? applicationFor(applyingJob.id, applications) : undefined
  const editingDraft = applyingApplication?.status === "DRAFT"

  return (
    <div style={{ maxWidth: 1120, margin: "0 auto" }}>
      <PageHeader
        eyebrow="Find work"
        title="Find Work"
        description="Browse open jobs in the server's approved ranking order. Draft an application now; submitting requires approved identity and trade verification."
        tone="success"
      />

      {denial ? <DenialNotice denial={denial} /> : null}

      {offerState !== "ACTIVE" ? (
        <div style={{ marginBottom: 16 }}>
          <InfoNote
            tone="attention"
            title="Offer services is not active"
            icon={<ShieldCheck size={17} />}
          >
            Activate Offer services in{" "}
            <Link to="/activities" style={{ color: colorTokens.brand, fontWeight: 700 }}>
              Activities
            </Link>{" "}
            before saving an application draft.
          </InfoNote>
        </div>
      ) : !canApply ? (
        <div style={{ marginBottom: 16 }}>
          <InfoNote
            tone="attention"
            title="Verification needed before submitting"
            icon={<ShieldCheck size={17} />}
          >
            You can save application drafts now. Submitting an application requires approved
            identity and trade lanes.{" "}
            <Link to="/verification" style={{ color: colorTokens.brand, fontWeight: 700 }}>
              Open verification
            </Link>
          </InfoNote>
        </div>
      ) : null}

      <Card style={{ marginBottom: 16 }}>
        <SearchField
          label="Search jobs"
          value={searchInput}
          onChange={onSearchInputChange}
          placeholder="Search jobs by title, description or skill"
          onSubmit={onSearchSubmit}
          busy={loading}
        />
        <div
          style={{
            display: "grid",
            gridTemplateColumns: isMobile ? "1fr" : "minmax(0, 1fr) minmax(0, 1fr) auto",
            gap: 12,
            marginTop: 12,
            alignItems: "end",
          }}
        >
          {professionOptions.length > 0 ? (
            <SelectField
              label="Profession"
              value={professionId}
              onChange={onProfessionChange}
              options={professionOptions}
              emptyLabel="All professions"
            />
          ) : (
            <div />
          )}
          <TextField
            label="Location"
            value={locationInput}
            onChange={(event) => onLocationInputChange(event.target.value)}
            placeholder="Remote or Lagos"
          />
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <ProButton variant="secondary" onClick={onApplyLocation}>
              Apply filters
            </ProButton>
            {hasFilters ? (
              <ProButton variant="ghost" onClick={onClearFilters}>
                Clear
              </ProButton>
            ) : null}
          </div>
        </div>
      </Card>

      {applyingJob ? (
        <Card style={{ marginBottom: 16 }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-start",
              gap: 12,
              flexWrap: "wrap",
              marginBottom: 14,
            }}
          >
            <div>
              <p
                style={{
                  fontSize: 11,
                  fontWeight: 800,
                  letterSpacing: 1,
                  color: colorTokens.success,
                  textTransform: "uppercase",
                }}
              >
                {editingDraft ? "Edit application draft" : "New application"}
              </p>
              <h2
                style={{
                  fontFamily: fontTokens.display,
                  fontWeight: 800,
                  fontSize: 17,
                  color: colorTokens.ink,
                  marginTop: 5,
                }}
              >
                Apply for {applyingJob.title}
              </h2>
              <p style={{ fontSize: 12, color: colorTokens.mutedText, marginTop: 3 }}>
                {moneyLabel(applyingJob.budgetAmount, applyingJob.currency)}
                {applyingJob.locationText ? ` · ${applyingJob.locationText}` : ""}
              </p>
            </div>
            <ProButton size="sm" variant="ghost" onClick={onCancelApply} disabled={formBusy}>
              Cancel
            </ProButton>
          </div>
          {formDenial ? <DenialNotice denial={formDenial} /> : null}
          {notice ? (
            <p role="status" style={{ fontSize: 12, color: colorTokens.success, marginBottom: 10 }}>
              {notice}
            </p>
          ) : null}
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <TextAreaField
              label="Cover note *"
              value={coverNote}
              onChange={onCoverNoteChange}
              placeholder="Explain why you are a strong fit for this job."
              rows={4}
              required
              disabled={formBusy}
            />
            <TextField
              label="Proposed amount (NGN, optional)"
              value={proposedAmount}
              onChange={(event) => onProposedAmountChange(event.target.value)}
              placeholder="Leave blank to apply without a proposed amount"
              inputMode="decimal"
              disabled={formBusy}
            />
            <ProFieldNote>
              Saving creates or updates a private draft. Submitting is a separate server-gated step:
              the server checks Offer activity, approved identity and trade verification. If it
              refuses, the draft stays saved and the reason is shown here.
            </ProFieldNote>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <ProButton variant="secondary" onClick={onSaveDraft} disabled={formBusy}>
                {formBusy ? "Saving…" : "Save draft"}
              </ProButton>
              <ProButton
                onClick={onSubmitApplication}
                disabled={formBusy}
                icon={<FileText size={15} />}
              >
                {formBusy ? "Working…" : "Submit application"}
              </ProButton>
            </div>
          </div>
        </Card>
      ) : null}

      {loading ? (
        <p role="status" style={{ color: colorTokens.gray, fontSize: 13 }}>
          Loading open jobs…
        </p>
      ) : jobs.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Search size={22} color={colorTokens.success} />}
            title="No open jobs found"
            description={
              hasFilters
                ? "No open job matches these filters. Clear the filters or try a broader search."
                : "No open jobs are available right now. Check back when clients publish new work."
            }
            action={
              hasFilters ? (
                <ProButton variant="secondary" size="sm" onClick={onClearFilters}>
                  Clear filters
                </ProButton>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: isDesktop ? "repeat(2, minmax(0, 1fr))" : "1fr",
              gap: 14,
            }}
          >
            {jobs.map((job) => {
              const existing = applicationFor(job.id, applications)
              const existingDraft = existing?.status === "DRAFT"
              return (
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
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 7 }}>
                        <StatusFor value={job.status} />
                        {job.locationText ? (
                          <span
                            style={{
                              fontSize: 11,
                              color: colorTokens.mutedText,
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 3,
                            }}
                          >
                            <MapPin size={11} />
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
                      <p style={{ fontSize: 11, color: colorTokens.mutedText, marginTop: 4 }}>
                        Published {formatDate(job.publishedAt)}
                      </p>
                    </div>
                    <p
                      style={{
                        fontFamily: fontTokens.display,
                        fontWeight: 800,
                        fontSize: 16,
                        color: colorTokens.success,
                        flexShrink: 0,
                      }}
                    >
                      {moneyLabel(job.budgetAmount, job.currency)}
                    </p>
                  </div>
                  <p
                    style={{
                      fontSize: 13,
                      color: colorTokens.gray,
                      lineHeight: 1.6,
                      marginTop: 10,
                      maxHeight: 86,
                      overflow: "hidden",
                    }}
                  >
                    {job.description}
                  </p>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
                    {existing && !existingDraft ? (
                      <>
                        <StatusFor value={existing.status} />
                        <LinkButton
                          to="/earn/services/jobs"
                          size="sm"
                          variant="ghost"
                          tone="success"
                        >
                          My Jobs
                        </LinkButton>
                      </>
                    ) : (
                      <ProButton
                        size="sm"
                        onClick={() => onStartApply(job)}
                        icon={<FileText size={13} />}
                      >
                        {existingDraft ? "Continue draft" : "Apply"}
                      </ProButton>
                    )}
                  </div>
                </Card>
              )
            })}
          </div>

          {hasMore && onLoadMore ? (
            <div style={{ marginTop: 16, display: "flex", justifyContent: "center" }}>
              <ProButton variant="secondary" onClick={onLoadMore} disabled={loadingMore}>
                {loadingMore ? "Loading more…" : "Load more"}
              </ProButton>
            </div>
          ) : null}
        </>
      )}
    </div>
  )
}

function ProDiscoverContainer({ session }: { readonly session: SessionResponse }) {
  const queryClient = useQueryClient()
  const [searchInput, setSearchInput] = useState("")
  const [query, setQuery] = useState("")
  const [professionId, setProfessionId] = useState("")
  const [locationInput, setLocationInput] = useState("")
  const [locationText, setLocationText] = useState("")
  const [applyingJob, setApplyingJob] = useState<PublicJob | undefined>()
  const [coverNote, setCoverNote] = useState("")
  const [proposedAmount, setProposedAmount] = useState("")
  const [formBusy, setFormBusy] = useState(false)
  const [formDenial, setFormDenial] = useState<DenialCopy | undefined>()
  const [notice, setNotice] = useState<string | undefined>()

  const taxonomyQuery = useQuery({
    queryKey: ["pro", "taxonomy", "profession"],
    queryFn: async () =>
      expectResult(await apiClient.listActiveTaxonomy({ taxonomy: "profession" })) as unknown as {
        readonly nodes: readonly TaxonomyNode[]
      },
  })

  const jobsQuery = useInfiniteQuery({
    queryKey: ["pro", "discover", query, professionId, locationText],
    queryFn: async ({ pageParam }) =>
      expectResult(
        await apiClient.searchJobs({
          ...(query ? { q: query } : {}),
          ...(professionId ? { professionId } : {}),
          ...(locationText ? { locationText } : {}),
          ...(pageParam ? { cursor: pageParam } : {}),
          limit: "12",
        }),
      ) as unknown as DiscoverPage,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) =>
      lastPage.page.hasMore ? (lastPage.page.nextCursor ?? undefined) : undefined,
  })

  const applicationsQuery = useQuery({
    queryKey: ["pro", "applications"],
    queryFn: async () =>
      expectResult(await apiClient.listMyApplications()) as unknown as readonly Application[],
  })

  const jobs = (jobsQuery.data?.pages ?? []).flatMap((page) => page.data)
  const applications = applicationsQuery.data ?? []
  const professionOptions = (taxonomyQuery.data?.nodes ?? [])
    .filter(
      (node) => node.taxonomy === "profession" && node.level === "profession" && node.isActive,
    )
    .map((node) => ({ value: node.id, label: node.name }))

  function startApply(job: PublicJob) {
    const existing = applicationFor(job.id, applications)
    setApplyingJob(job)
    setCoverNote(existing?.status === "DRAFT" ? existing.coverNote : "")
    setProposedAmount(
      existing?.status === "DRAFT" && existing.proposedAmount ? existing.proposedAmount : "",
    )
    setFormDenial(undefined)
    setNotice(undefined)
  }

  function clearFilters() {
    setSearchInput("")
    setQuery("")
    setProfessionId("")
    setLocationInput("")
    setLocationText("")
  }

  async function persistDraft(job: PublicJob): Promise<Application | undefined> {
    const cover = coverNote.trim()
    if (!cover) {
      setFormDenial(
        denialFor("VALIDATION_FAILED", "Add a cover note before saving the application."),
      )
      return undefined
    }
    const amount = proposedAmount.trim()
    const existing = applicationFor(job.id, applications)
    try {
      const saved =
        existing?.status === "DRAFT"
          ? (expectResult(
              await apiClient.updateApplication(
                { id: existing.id },
                {
                  coverNote: cover,
                  proposedAmount: amount ? amount : null,
                  currency: amount ? "NGN" : null,
                },
              ),
            ) as unknown as Application)
          : (expectResult(
              await apiClient.createApplication(
                { id: job.id },
                {
                  coverNote: cover,
                  ...(amount ? { proposedAmount: amount, currency: "NGN" } : {}),
                },
              ),
            ) as unknown as Application)
      await queryClient.invalidateQueries({ queryKey: ["pro", "applications"] })
      return saved
    } catch (error) {
      setFormDenial(denialFrom(error))
      return undefined
    }
  }

  async function saveDraft() {
    if (!applyingJob) return
    setFormBusy(true)
    setFormDenial(undefined)
    setNotice(undefined)
    const saved = await persistDraft(applyingJob)
    if (saved) {
      setNotice("Draft saved. Submit it when you are ready; the server checks verification first.")
    }
    setFormBusy(false)
  }

  async function submitApplication() {
    if (!applyingJob) return
    setFormBusy(true)
    setFormDenial(undefined)
    setNotice(undefined)
    const saved = await persistDraft(applyingJob)
    if (saved) {
      try {
        expectResult(await apiClient.submitApplication({ id: saved.id }))
        await queryClient.invalidateQueries({ queryKey: ["pro", "applications"] })
        setApplyingJob(undefined)
        setCoverNote("")
        setProposedAmount("")
        setNotice("Application submitted.")
      } catch (error) {
        setFormDenial(denialFrom(error))
      }
    }
    setFormBusy(false)
  }

  const error = jobsQuery.error ?? applicationsQuery.error ?? taxonomyQuery.error

  return (
    <ProDiscoverView
      session={session}
      jobs={jobs}
      applications={applications}
      hasMore={jobsQuery.hasNextPage}
      loading={jobsQuery.isPending}
      loadingMore={jobsQuery.isFetchingNextPage}
      onLoadMore={() => void jobsQuery.fetchNextPage()}
      searchInput={searchInput}
      onSearchInputChange={setSearchInput}
      onSearchSubmit={() => setQuery(searchInput.trim())}
      professionId={professionId}
      professionOptions={professionOptions}
      onProfessionChange={setProfessionId}
      locationInput={locationInput}
      onLocationInputChange={setLocationInput}
      onApplyLocation={() => setLocationText(locationInput.trim())}
      onClearFilters={clearFilters}
      applyingJob={applyingJob}
      onStartApply={startApply}
      onCancelApply={() => {
        if (formBusy) return
        setApplyingJob(undefined)
        setFormDenial(undefined)
        setNotice(undefined)
      }}
      coverNote={coverNote}
      onCoverNoteChange={setCoverNote}
      proposedAmount={proposedAmount}
      onProposedAmountChange={setProposedAmount}
      formBusy={formBusy}
      formDenial={formDenial}
      notice={notice}
      onSaveDraft={() => void saveDraft()}
      onSubmitApplication={() => void submitApplication()}
      denial={error ? denialFrom(error) : undefined}
    />
  )
}

export function ProDiscoverScreen() {
  return (
    <ProfessionalScreen active="pro-discover">
      {(session) => <ProDiscoverContainer session={session} />}
    </ProfessionalScreen>
  )
}
