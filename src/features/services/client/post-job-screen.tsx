import { useState } from "react"

import { Check, Shield, Zap } from "lucide-react"
import { useQuery, useQueryClient } from "@tanstack/react-query"

import { Button, TextField, colorTokens, fontTokens } from "@hivorr/design"
import type { Job } from "@hivorr/shared"

import { FinancialActionDialog } from "@hivorr/design"
import { denialFrom } from "@hivorr/app-shell"
import type { DenialCopy } from "@hivorr/shared"
import { apiClient } from "@hivorr/app-shell"
import { expectResult } from "@hivorr/app-shell"
import { ClientScreen } from "../../../app/shells/client-shell"
import {
  Card,
  DenialNotice,
  InfoNote,
  LinkButton,
  PageHeader,
  SelectField,
  TextAreaField,
  moneyLabel,
  useBreakpoint,
} from "@hivorr/design"

interface TaxonomyNode {
  readonly id: string
  readonly taxonomy: string
  readonly level: string
  readonly name: string
  readonly isActive: boolean
}

export interface ClientPostJobViewProps {
  readonly title: string
  readonly onTitleChange: (value: string) => void
  readonly description: string
  readonly onDescriptionChange: (value: string) => void
  readonly budgetAmount: string
  readonly onBudgetAmountChange: (value: string) => void
  readonly locationText: string
  readonly onLocationTextChange: (value: string) => void
  readonly professionId: string
  readonly professionOptions: readonly { readonly value: string; readonly label: string }[]
  readonly onProfessionChange: (value: string) => void
  readonly onSubmit: () => void
  readonly busy?: boolean
  readonly createDenial?: DenialCopy
  readonly draftJob?: Job
  readonly onReset: () => void
  readonly confirmPublish: boolean
  readonly onPublishRequest: () => void
  readonly onConfirmPublish: () => void
  readonly onClosePublish: () => void
  readonly publishBusy?: boolean
  readonly publishDenial?: DenialCopy
}

export function ClientPostJobView({
  title,
  onTitleChange,
  description,
  onDescriptionChange,
  budgetAmount,
  onBudgetAmountChange,
  locationText,
  onLocationTextChange,
  professionId,
  professionOptions,
  onProfessionChange,
  onSubmit,
  busy = false,
  createDenial,
  draftJob,
  onReset,
  confirmPublish,
  onPublishRequest,
  onConfirmPublish,
  onClosePublish,
  publishBusy = false,
  publishDenial,
}: ClientPostJobViewProps) {
  const { isDesktop } = useBreakpoint()

  if (draftJob) {
    const published = draftJob.status === "OPEN"
    return (
      <div style={{ maxWidth: 920, margin: "0 auto" }}>
        <Card padding={32} style={{ textAlign: "center" }}>
          <div
            style={{
              width: 88,
              height: 88,
              background: colorTokens.successTint,
              borderRadius: 28,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              margin: "0 auto 20px",
            }}
          >
            <Check size={44} color={colorTokens.success} strokeWidth={2.5} />
          </div>
          <h1
            style={{
              fontFamily: fontTokens.display,
              fontWeight: 800,
              fontSize: 26,
              color: colorTokens.ink,
              letterSpacing: -0.5,
              marginBottom: 10,
            }}
          >
            {published ? "Job posted!" : "Draft saved"}
          </h1>
          <p
            style={{
              color: colorTokens.gray,
              fontSize: 15,
              lineHeight: 1.6,
              marginBottom: 12,
              maxWidth: 480,
              marginInline: "auto",
            }}
          >
            {published
              ? "Your job is live. Professionals can now discover and apply to it."
              : "Your job is saved as a draft. Publish it when you are ready for professionals to see it."}
          </p>
          <p
            style={{
              fontFamily: fontTokens.display,
              fontWeight: 700,
              fontSize: 15,
              color: colorTokens.ink,
              marginBottom: 20,
            }}
          >
            {draftJob.title} · {moneyLabel(draftJob.budgetAmount, draftJob.currency)}
          </p>
          <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
            {!published ? (
              <Button onClick={onPublishRequest} disabled={publishBusy} icon={<Zap size={16} />}>
                Publish job
              </Button>
            ) : null}
            <Button variant="secondary" onClick={onReset}>
              {published ? "Post Another" : "Start another draft"}
            </Button>
            <LinkButton to="/explore/hire/jobs" variant="secondary">
              View My Jobs
            </LinkButton>
          </div>
        </Card>
        {confirmPublish ? (
          <FinancialActionDialog
            eyebrow="Post a job"
            title={`Publish "${draftJob.title}"?`}
            summary={
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <p style={{ fontSize: 13, color: colorTokens.bodySoft, lineHeight: 1.6 }}>
                  Publishing makes this job visible to professionals. The server checks your Hire
                  capability before changing its status.
                </p>
                <p style={{ fontSize: 13, fontWeight: 700, color: colorTokens.ink }}>
                  {moneyLabel(draftJob.budgetAmount, draftJob.currency)}
                  {draftJob.locationText ? ` · ${draftJob.locationText}` : ""}
                </p>
              </div>
            }
            confirmLabel="Publish job"
            busyLabel="Publishing…"
            busy={publishBusy}
            denial={publishDenial}
            onConfirm={onConfirmPublish}
            onClose={onClosePublish}
          />
        ) : null}
      </div>
    )
  }

  return (
    <div style={{ maxWidth: 920, margin: "0 auto" }}>
      <PageHeader
        eyebrow="Post a job"
        title="Post a New Job"
        description="Find the right professional for your project. Saving creates a draft; publishing is checked by the server."
        action={
          <LinkButton to="/explore/hire/jobs" variant="secondary">
            My Jobs
          </LinkButton>
        }
      />
      {createDenial ? <DenialNotice denial={createDenial} /> : null}

      <form
        onSubmit={(event) => {
          event.preventDefault()
          onSubmit()
        }}
      >
        <div
          style={{
            display: "grid",
            gridTemplateColumns: isDesktop ? "minmax(0, 1fr) 340px" : "1fr",
            gap: 22,
            alignItems: "start",
          }}
        >
          <Card>
            <h2
              style={{
                fontFamily: fontTokens.display,
                fontWeight: 700,
                fontSize: 15,
                color: colorTokens.ink,
                marginBottom: 16,
              }}
            >
              Job Details
            </h2>
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <TextField
                label="Job Title *"
                value={title}
                onChange={(event) => onTitleChange(event.target.value)}
                placeholder="e.g. Senior React Developer Needed"
                required
                disabled={busy}
              />
              <TextAreaField
                label="Description *"
                value={description}
                onChange={onDescriptionChange}
                placeholder="Describe requirements, deliverables, and expectations..."
                rows={5}
                required
                disabled={busy}
              />
              {professionOptions.length > 0 ? (
                <SelectField
                  label="Profession (optional)"
                  value={professionId}
                  onChange={onProfessionChange}
                  options={professionOptions}
                  emptyLabel="No specific profession"
                  disabled={busy}
                />
              ) : null}
            </div>
          </Card>

          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <Card>
              <h2
                style={{
                  fontFamily: fontTokens.display,
                  fontWeight: 700,
                  fontSize: 15,
                  color: colorTokens.ink,
                  marginBottom: 16,
                }}
              >
                Budget & Location
              </h2>
              <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                <TextField
                  label="Budget (NGN) *"
                  value={budgetAmount}
                  onChange={(event) => onBudgetAmountChange(event.target.value)}
                  placeholder="3500"
                  inputMode="decimal"
                  required
                  disabled={busy}
                />
                <TextField
                  label="Location"
                  value={locationText}
                  onChange={(event) => onLocationTextChange(event.target.value)}
                  placeholder="Remote or Lagos"
                  disabled={busy}
                />
                <p style={{ fontSize: 11, color: colorTokens.mutedText, lineHeight: 1.5 }}>
                  Hire jobs use Nigerian naira (NGN). The server validates the amount and keeps the
                  recorded value.
                </p>
              </div>
            </Card>

            <InfoNote icon={<Shield size={18} />} title="Escrow Protection">
              Payment is held in escrow until you approve the completed work. Escrow and fee rules
              are applied by the server.
            </InfoNote>

            <Button type="submit" size="lg" disabled={busy} icon={<Zap size={17} />}>
              {busy ? "Saving draft…" : "Save job draft"}
            </Button>
            <p style={{ fontSize: 11, color: colorTokens.mutedText, lineHeight: 1.5 }}>
              Drafts are private to your account. Publishing is a separate step and may be refused
              by the server with a reason.
            </p>
          </div>
        </div>
      </form>
    </div>
  )
}

function PostJobContainer() {
  const queryClient = useQueryClient()
  const [title, setTitle] = useState("")
  const [description, setDescription] = useState("")
  const [budgetAmount, setBudgetAmount] = useState("")
  const [locationText, setLocationText] = useState("")
  const [professionId, setProfessionId] = useState("")
  const [draftJob, setDraftJob] = useState<Job | undefined>()
  const [busy, setBusy] = useState(false)
  const [createDenial, setCreateDenial] = useState<DenialCopy | undefined>()
  const [confirmPublish, setConfirmPublish] = useState(false)
  const [publishBusy, setPublishBusy] = useState(false)
  const [publishDenial, setPublishDenial] = useState<DenialCopy | undefined>()

  const taxonomyQuery = useQuery({
    queryKey: ["client", "taxonomy", "profession"],
    queryFn: async () =>
      expectResult(await apiClient.listActiveTaxonomy({ taxonomy: "profession" })) as unknown as {
        readonly nodes: readonly TaxonomyNode[]
      },
  })
  const professionOptions = (taxonomyQuery.data?.nodes ?? [])
    .filter(
      (node) => node.taxonomy === "profession" && node.level === "profession" && node.isActive,
    )
    .map((node) => ({ value: node.id, label: node.name }))

  async function saveDraft() {
    setBusy(true)
    setCreateDenial(undefined)
    try {
      const created = expectResult(
        await apiClient.createJob({
          title: title.trim(),
          description: description.trim(),
          budgetAmount: budgetAmount.trim(),
          currency: "NGN",
          ...(locationText.trim() ? { locationText: locationText.trim() } : {}),
          ...(professionId ? { professionId } : {}),
        }),
      ) as unknown as Job
      setDraftJob(created)
      await queryClient.invalidateQueries({ queryKey: ["client", "jobs"] })
    } catch (error) {
      setCreateDenial(denialFrom(error))
    } finally {
      setBusy(false)
    }
  }

  async function publishDraft() {
    if (!draftJob) return
    setPublishBusy(true)
    setPublishDenial(undefined)
    try {
      const updated = expectResult(
        await apiClient.publishJob({ id: draftJob.id }),
      ) as unknown as Job
      setDraftJob(updated)
      setConfirmPublish(false)
      await queryClient.invalidateQueries({ queryKey: ["client", "jobs"] })
    } catch (error) {
      setPublishDenial(denialFrom(error))
    } finally {
      setPublishBusy(false)
    }
  }

  function reset() {
    setDraftJob(undefined)
    setTitle("")
    setDescription("")
    setBudgetAmount("")
    setLocationText("")
    setProfessionId("")
    setCreateDenial(undefined)
    setConfirmPublish(false)
    setPublishDenial(undefined)
  }

  return (
    <ClientPostJobView
      title={title}
      onTitleChange={setTitle}
      description={description}
      onDescriptionChange={setDescription}
      budgetAmount={budgetAmount}
      onBudgetAmountChange={setBudgetAmount}
      locationText={locationText}
      onLocationTextChange={setLocationText}
      professionId={professionId}
      professionOptions={professionOptions}
      onProfessionChange={setProfessionId}
      onSubmit={() => void saveDraft()}
      busy={busy}
      createDenial={createDenial}
      draftJob={draftJob}
      onReset={reset}
      confirmPublish={confirmPublish}
      onPublishRequest={() => {
        setPublishDenial(undefined)
        setConfirmPublish(true)
      }}
      onConfirmPublish={() => void publishDraft()}
      onClosePublish={() => {
        if (publishBusy) return
        setConfirmPublish(false)
        setPublishDenial(undefined)
      }}
      publishBusy={publishBusy}
      publishDenial={publishDenial}
    />
  )
}

export function ClientPostJobScreen() {
  return <ClientScreen active="client-post-job">{() => <PostJobContainer />}</ClientScreen>
}
