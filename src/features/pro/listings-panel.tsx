import { Briefcase, Plus } from "lucide-react"

import { Pill, TextField, colorTokens, fontTokens } from "@hivorr/design"
import type { ServiceListing } from "@hivorr/shared"

import { FinancialActionDialog } from "../finance/action-dialog"
import type { DenialCopy } from "../finance/denials"
import {
  Card,
  DenialNotice,
  EmptyState,
  InfoNote,
  SectionHeader,
  SelectField,
  StatusFor,
  TextAreaField,
  formatDate,
  moneyLabel,
  useBreakpoint,
} from "../hire/ui"
import { ProButton, ProFieldNote } from "./ui"

export type ListingAction = "publish" | "pause" | "archive"

export interface PendingListingAction {
  readonly listing: ServiceListing
  readonly action: ListingAction
}

const ACTION_COPY: Readonly<
  Record<
    ListingAction,
    { readonly title: string; readonly summary: string; readonly confirmLabel: string }
  >
> = {
  publish: {
    title: "Publish this service listing?",
    summary:
      "Publishing makes this service visible to clients. The server checks Offer activity and approved identity and trade verification before changing its status.",
    confirmLabel: "Publish listing",
  },
  pause: {
    title: "Pause this service listing?",
    summary:
      "Pausing hides the listing from discovery until you publish it again. Existing records stay intact.",
    confirmLabel: "Pause listing",
  },
  archive: {
    title: "Archive this service listing?",
    summary: "Archiving retires the listing. An archived listing cannot be edited or republished.",
    confirmLabel: "Archive listing",
  },
}

export interface ProListingsPanelProps {
  readonly listings: readonly ServiceListing[]
  readonly professionOptions: readonly { readonly value: string; readonly label: string }[]
  readonly loading?: boolean
  readonly formOpen: boolean
  readonly editingId?: string
  readonly title: string
  readonly onTitleChange: (value: string) => void
  readonly description: string
  readonly onDescriptionChange: (value: string) => void
  readonly professionId: string
  readonly onProfessionChange: (value: string) => void
  readonly skills: string
  readonly onSkillsChange: (value: string) => void
  readonly rateAmount: string
  readonly onRateAmountChange: (value: string) => void
  readonly formBusy?: boolean
  readonly formDenial?: DenialCopy
  readonly notice?: string
  readonly onNewListing: () => void
  readonly onEditListing: (listing: ServiceListing) => void
  readonly onCancelForm: () => void
  readonly onSaveListing: () => void
  readonly onActionRequest: (listing: ServiceListing, action: ListingAction) => void
  readonly pendingAction?: PendingListingAction
  readonly actionDenial?: DenialCopy
  readonly actionBusy?: boolean
  readonly onConfirmAction: () => void
  readonly onCloseAction: () => void
}

export function ProListingsPanel({
  listings,
  professionOptions,
  loading = false,
  formOpen,
  editingId,
  title,
  onTitleChange,
  description,
  onDescriptionChange,
  professionId,
  onProfessionChange,
  skills,
  onSkillsChange,
  rateAmount,
  onRateAmountChange,
  formBusy = false,
  formDenial,
  notice,
  onNewListing,
  onEditListing,
  onCancelForm,
  onSaveListing,
  onActionRequest,
  pendingAction,
  actionDenial,
  actionBusy = false,
  onConfirmAction,
  onCloseAction,
}: ProListingsPanelProps) {
  const { isDesktop } = useBreakpoint()

  return (
    <div>
      <SectionHeader
        title="Service listings"
        description="Draft a service now; publishing is checked by the server against Offer activity and approved verification."
        action={
          formOpen ? null : (
            <ProButton size="sm" onClick={onNewListing} icon={<Plus size={14} />}>
              New listing
            </ProButton>
          )
        }
      />

      {notice && !formOpen ? (
        <p role="status" style={{ fontSize: 12, color: colorTokens.success, marginBottom: 12 }}>
          {notice}
        </p>
      ) : null}

      {formOpen ? (
        <Card style={{ marginBottom: 16 }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-start",
              gap: 12,
              marginBottom: 14,
              flexWrap: "wrap",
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
                {editingId ? "Edit listing" : "New listing"}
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
                {editingId ? "Update service listing" : "Create a service listing"}
              </h2>
            </div>
            <ProButton size="sm" variant="ghost" onClick={onCancelForm} disabled={formBusy}>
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
            <TextField
              label="Service title *"
              value={title}
              onChange={(event) => onTitleChange(event.target.value)}
              placeholder="e.g. Full-stack web application build"
              required
              disabled={formBusy}
            />
            <TextAreaField
              label="Description *"
              value={description}
              onChange={onDescriptionChange}
              placeholder="Describe what you deliver, your process and what clients can expect."
              rows={4}
              required
              disabled={formBusy}
            />
            {professionOptions.length > 0 ? (
              <SelectField
                label="Profession (optional)"
                value={professionId}
                onChange={onProfessionChange}
                options={professionOptions}
                emptyLabel="No specific profession"
                disabled={formBusy}
              />
            ) : null}
            <TextField
              label="Skills (comma separated)"
              value={skills}
              onChange={(event) => onSkillsChange(event.target.value)}
              placeholder="React, TypeScript, PostgreSQL"
              disabled={formBusy}
            />
            <TextField
              label="Rate (NGN) *"
              value={rateAmount}
              onChange={(event) => onRateAmountChange(event.target.value)}
              placeholder="25000"
              inputMode="decimal"
              required
              disabled={formBusy}
            />
            <ProFieldNote>
              Services use Nigerian naira (NGN). The server validates the amount and keeps the
              recorded value. Drafts are private to your account.
            </ProFieldNote>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <ProButton onClick={onSaveListing} disabled={formBusy}>
                {formBusy ? "Saving…" : editingId ? "Save changes" : "Save draft"}
              </ProButton>
              <ProButton variant="ghost" onClick={onCancelForm} disabled={formBusy}>
                Cancel
              </ProButton>
            </div>
          </div>
        </Card>
      ) : null}

      {loading ? (
        <p role="status" style={{ color: colorTokens.gray, fontSize: 12 }}>
          Loading service listings…
        </p>
      ) : listings.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Briefcase size={22} color={colorTokens.success} />}
            title="No service listings yet"
            description="Create a draft service listing. Publishing requires active Offer services and approved identity and trade verification."
            action={
              <ProButton size="sm" onClick={onNewListing} icon={<Plus size={14} />}>
                New listing
              </ProButton>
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
          {listings.map((listing) => {
            const archived = listing.status === "ARCHIVED"
            return (
              <Card key={listing.id} padding={18}>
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
                      <StatusFor value={listing.status} />
                      <span style={{ fontSize: 11, color: colorTokens.mutedText }}>
                        Updated {formatDate(listing.updatedAt)}
                      </span>
                    </div>
                    <h3
                      style={{
                        fontFamily: fontTokens.display,
                        fontWeight: 700,
                        fontSize: 15,
                        color: colorTokens.ink,
                        lineHeight: 1.3,
                      }}
                    >
                      {listing.title}
                    </h3>
                  </div>
                  <p
                    style={{
                      fontFamily: fontTokens.display,
                      fontWeight: 800,
                      fontSize: 14,
                      color: colorTokens.success,
                      flexShrink: 0,
                    }}
                  >
                    {moneyLabel(listing.rateAmount, listing.currency)}
                  </p>
                </div>
                <p
                  style={{
                    fontSize: 12,
                    color: colorTokens.gray,
                    lineHeight: 1.55,
                    marginTop: 10,
                    maxHeight: 72,
                    overflow: "hidden",
                  }}
                >
                  {listing.description}
                </p>
                {listing.skills.length > 0 ? (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginTop: 10 }}>
                    {listing.skills.slice(0, 8).map((skill) => (
                      <Pill key={skill} tone="success">
                        {skill}
                      </Pill>
                    ))}
                  </div>
                ) : null}
                {listing.publishedAt ? (
                  <p style={{ fontSize: 11, color: colorTokens.mutedText, marginTop: 8 }}>
                    Published {formatDate(listing.publishedAt)}
                  </p>
                ) : null}
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
                  {listing.status === "DRAFT" || listing.status === "PAUSED" ? (
                    <ProButton
                      size="sm"
                      onClick={() => onActionRequest(listing, "publish")}
                      icon={<Briefcase size={12} />}
                    >
                      Publish listing
                    </ProButton>
                  ) : null}
                  {listing.status === "PUBLISHED" ? (
                    <ProButton
                      size="sm"
                      variant="secondary"
                      onClick={() => onActionRequest(listing, "pause")}
                    >
                      Pause listing
                    </ProButton>
                  ) : null}
                  {!archived ? (
                    <>
                      <ProButton size="sm" variant="ghost" onClick={() => onEditListing(listing)}>
                        Edit
                      </ProButton>
                      <ProButton
                        size="sm"
                        variant="danger"
                        onClick={() => onActionRequest(listing, "archive")}
                      >
                        Archive
                      </ProButton>
                    </>
                  ) : (
                    <span
                      style={{ fontSize: 11, color: colorTokens.mutedText, alignSelf: "center" }}
                    >
                      Archived listings cannot be edited or republished.
                    </span>
                  )}
                </div>
              </Card>
            )
          })}
        </div>
      )}

      {!formOpen && listings.length > 0 ? (
        <div style={{ marginTop: 16 }}>
          <InfoNote tone="success" icon={<Briefcase size={16} />} title="Publishing is gated">
            A draft can exist before approval. Publishing a listing requires active Offer services
            and approved identity and trade verification; the server returns the reason if it
            refuses.
          </InfoNote>
        </div>
      ) : null}

      {pendingAction ? (
        <FinancialActionDialog
          eyebrow="Service listings"
          title={`${ACTION_COPY[pendingAction.action].title} "${pendingAction.listing.title}"?`}
          summary={
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <p style={{ fontSize: 13, color: colorTokens.bodySoft, lineHeight: 1.6 }}>
                {ACTION_COPY[pendingAction.action].summary}
              </p>
              <p style={{ fontSize: 12, color: colorTokens.mutedText }}>
                Current status: {pendingAction.listing.status} ·{" "}
                {moneyLabel(pendingAction.listing.rateAmount, pendingAction.listing.currency)}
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
