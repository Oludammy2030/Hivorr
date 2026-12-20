import { useId } from "react"

import { Image, Plus } from "lucide-react"

import { TextField, colorTokens, fontTokens } from "@hivorr/design"
import { PORTFOLIO_MEDIA_CONTENT_TYPES, type PortfolioItem } from "@hivorr/shared"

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
  useBreakpoint,
} from "../hire/ui"
import { ProButton, ProFieldNote } from "./ui"

export type PortfolioAction = "publish" | "unpublish" | "archive"

export interface PendingPortfolioAction {
  readonly item: PortfolioItem
  readonly action: PortfolioAction
}

const ACTION_COPY: Readonly<
  Record<
    PortfolioAction,
    { readonly title: string; readonly summary: string; readonly confirmLabel: string }
  >
> = {
  publish: {
    title: "Publish this portfolio item?",
    summary:
      "Publishing shows this item on your public professional profile. The server checks Offer activity and approved identity and trade verification before changing its status.",
    confirmLabel: "Publish item",
  },
  unpublish: {
    title: "Unpublish this portfolio item?",
    summary:
      "Unpublishing returns this item to draft and removes it from public view. You can publish it again later.",
    confirmLabel: "Unpublish item",
  },
  archive: {
    title: "Archive this portfolio item?",
    summary:
      "Archiving retires this portfolio item. An archived item cannot be edited or republished.",
    confirmLabel: "Archive item",
  },
}

export interface ProPortfolioPanelProps {
  readonly portfolio: readonly PortfolioItem[]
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
  readonly mediaAttached: boolean
  readonly selectedFileName?: string
  readonly onFileSelect: (file: File | null) => void
  readonly onRemoveMedia: () => void
  readonly formBusy?: boolean
  readonly formDenial?: DenialCopy
  readonly notice?: string
  readonly onNewItem: () => void
  readonly onEditItem: (item: PortfolioItem) => void
  readonly onCancelForm: () => void
  readonly onSaveItem: () => void
  readonly onActionRequest: (item: PortfolioItem, action: PortfolioAction) => void
  readonly pendingAction?: PendingPortfolioAction
  readonly actionDenial?: DenialCopy
  readonly actionBusy?: boolean
  readonly onConfirmAction: () => void
  readonly onCloseAction: () => void
}

export function ProPortfolioPanel({
  portfolio,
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
  mediaAttached,
  selectedFileName,
  onFileSelect,
  onRemoveMedia,
  formBusy = false,
  formDenial,
  notice,
  onNewItem,
  onEditItem,
  onCancelForm,
  onSaveItem,
  onActionRequest,
  pendingAction,
  actionDenial,
  actionBusy = false,
  onConfirmAction,
  onCloseAction,
}: ProPortfolioPanelProps) {
  const { isDesktop } = useBreakpoint()
  const fileId = useId()

  return (
    <div>
      <SectionHeader
        title="Portfolio"
        description="Public proof-of-work with approved metadata and public-media images only."
        action={
          formOpen ? null : (
            <ProButton size="sm" onClick={onNewItem} icon={<Plus size={14} />}>
              Add project
            </ProButton>
          )
        }
      />

      {notice && !formOpen ? (
        <p role="status" style={{ fontSize: 12, color: colorTokens.success, marginBottom: 12 }}>
          {notice}
        </p>
      ) : null}

      <div style={{ marginBottom: 14 }}>
        <InfoNote tone="success" icon={<Image size={16} />} title="Public media only">
          Portfolio images upload to the public-media bucket through a short-lived signed upload
          URL. Private verification evidence, contract terms and messages are never projected here.
        </InfoNote>
      </div>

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
                {editingId ? "Edit portfolio item" : "New portfolio item"}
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
                {editingId ? "Update portfolio item" : "Add a portfolio project"}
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
              label="Project title *"
              value={title}
              onChange={(event) => onTitleChange(event.target.value)}
              placeholder="e.g. Fintech analytics dashboard"
              required
              disabled={formBusy}
            />
            <TextAreaField
              label="Description"
              value={description}
              onChange={onDescriptionChange}
              placeholder="Describe the problem, your contribution and the outcome."
              rows={3}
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
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <label
                htmlFor={fileId}
                style={{ fontSize: 13, fontWeight: 600, color: colorTokens.body }}
              >
                Public media image (optional)
              </label>
              <input
                id={fileId}
                type="file"
                accept={PORTFOLIO_MEDIA_CONTENT_TYPES.join(",")}
                disabled={formBusy}
                onChange={(event) => onFileSelect(event.target.files?.[0] ?? null)}
                style={{
                  fontSize: 12,
                  color: colorTokens.body,
                  background: colorTokens.surfaceSubtle,
                  borderRadius: 12,
                  padding: "10px 12px",
                  border: "1.5px solid transparent",
                  width: "100%",
                  boxSizing: "border-box",
                }}
              />
              <ProFieldNote>
                JPEG, PNG or WebP, up to 10 MiB. The API issues a signed upload URL for the
                public-media bucket; the browser uploads the bytes directly.
              </ProFieldNote>
            </div>
            {selectedFileName ? (
              <p style={{ fontSize: 12, color: colorTokens.ink }}>
                Selected file: <strong>{selectedFileName}</strong>. It uploads to public media when
                you save.
              </p>
            ) : null}
            {mediaAttached ? (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  flexWrap: "wrap",
                  background: colorTokens.successTint,
                  borderRadius: 12,
                  padding: "10px 12px",
                }}
              >
                <Image size={15} color={colorTokens.success} />
                <span style={{ fontSize: 12, color: colorTokens.ink, fontWeight: 600 }}>
                  Public media attached
                </span>
                <ProButton size="sm" variant="ghost" onClick={onRemoveMedia} disabled={formBusy}>
                  Remove media
                </ProButton>
              </div>
            ) : (
              <p style={{ fontSize: 12, color: colorTokens.mutedText }}>
                No public media attached.
              </p>
            )}
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <ProButton onClick={onSaveItem} disabled={formBusy}>
                {formBusy ? "Saving…" : editingId ? "Save changes" : "Save portfolio item"}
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
          Loading portfolio…
        </p>
      ) : portfolio.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Image size={22} color={colorTokens.success} />}
            title="No portfolio items yet"
            description="Add a project with approved metadata and optional public-media image. Publishing requires approved identity and trade verification."
            action={
              <ProButton size="sm" onClick={onNewItem} icon={<Plus size={14} />}>
                Add project
              </ProButton>
            }
          />
        </Card>
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: isDesktop
              ? "repeat(3, minmax(0, 1fr))"
              : "repeat(2, minmax(0, 1fr))",
            gap: 14,
          }}
        >
          {portfolio.map((item) => {
            const archived = item.status === "ARCHIVED"
            return (
              <Card key={item.id} padding={0} style={{ overflow: "hidden" }}>
                <div
                  style={{
                    height: 100,
                    background: colorTokens.successTint,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Image size={34} color={colorTokens.success} />
                </div>
                <div style={{ padding: 14 }}>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 7 }}>
                    <StatusFor value={item.status} />
                  </div>
                  <h3
                    style={{
                      fontFamily: fontTokens.display,
                      fontWeight: 700,
                      fontSize: 13,
                      color: colorTokens.ink,
                      lineHeight: 1.35,
                    }}
                  >
                    {item.title}
                  </h3>
                  {item.description ? (
                    <p
                      style={{
                        fontSize: 11,
                        color: colorTokens.gray,
                        lineHeight: 1.5,
                        marginTop: 5,
                        maxHeight: 50,
                        overflow: "hidden",
                      }}
                    >
                      {item.description}
                    </p>
                  ) : null}
                  <p style={{ fontSize: 10, color: colorTokens.mutedText, marginTop: 7 }}>
                    {item.mediaKey ? "Public media attached" : "No media"} · Updated{" "}
                    {formatDate(item.updatedAt)}
                  </p>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 10 }}>
                    {item.status === "DRAFT" ? (
                      <ProButton size="sm" onClick={() => onActionRequest(item, "publish")}>
                        Publish item
                      </ProButton>
                    ) : null}
                    {item.status === "PUBLISHED" ? (
                      <ProButton
                        size="sm"
                        variant="secondary"
                        onClick={() => onActionRequest(item, "unpublish")}
                      >
                        Unpublish
                      </ProButton>
                    ) : null}
                    {!archived ? (
                      <>
                        <ProButton size="sm" variant="ghost" onClick={() => onEditItem(item)}>
                          Edit
                        </ProButton>
                        <ProButton
                          size="sm"
                          variant="danger"
                          onClick={() => onActionRequest(item, "archive")}
                        >
                          Archive
                        </ProButton>
                      </>
                    ) : null}
                  </div>
                  {archived ? (
                    <p style={{ fontSize: 10, color: colorTokens.mutedText, marginTop: 8 }}>
                      Archived items cannot be edited or republished.
                    </p>
                  ) : null}
                </div>
              </Card>
            )
          })}
        </div>
      )}

      {pendingAction ? (
        <FinancialActionDialog
          eyebrow="Portfolio"
          title={`${ACTION_COPY[pendingAction.action].title} "${pendingAction.item.title}"?`}
          summary={
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <p style={{ fontSize: 13, color: colorTokens.bodySoft, lineHeight: 1.6 }}>
                {ACTION_COPY[pendingAction.action].summary}
              </p>
              <p style={{ fontSize: 12, color: colorTokens.mutedText }}>
                Current status: {pendingAction.item.status}
                {pendingAction.item.mediaKey ? " · Public media attached" : " · No media"}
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
