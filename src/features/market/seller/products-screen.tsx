import { useRef, useState } from "react"

import { Edit3, Image, Plus, Search, Store, X } from "lucide-react"
import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query"

import type { SessionResponse } from "@hivorr/api-client"
import {
  Card,
  DenialNotice,
  EmptyState,
  FinancialActionDialog,
  Pill,
  SelectField,
  StatusFor,
  TextAreaField,
  TextField,
  colorTokens,
  moneyLabel,
  statusLabel,
  useBreakpoint,
} from "@hivorr/design"
import {
  PRODUCT_STATUSES,
  denialFor,
  type DenialCopy,
  type Inventory,
  type LaneStatus,
  type Product,
  type TaxonomyRegistry,
  type UpdateProductRequest,
} from "@hivorr/shared"

import { apiClient, denialFrom, expectResult } from "@/app/client"
import { SellerScreen } from "@/app/shells/seller-shell"

import { SellerTaxonomyFields } from "./forms"
import {
  PRODUCT_MEDIA_MAX_COUNT,
  attachProductMediaFiles,
  attributeFormFromProduct,
  productUpdateAttributes,
  sellerAccessFrom,
  taxonomyAttributes,
  validateProductMediaFiles,
} from "./shared"
import {
  SellerAccessNotice,
  SellerButton,
  SellerDialog,
  SellerFieldNote,
  SellerLinkButton,
  SellerMediaSurface,
  SellerPageHeader,
} from "./ui"

export type SellerProductAction = "publish" | "pause" | "unpublish" | "archive"

export interface PendingSellerProductAction {
  readonly product: Product
  readonly action: SellerProductAction
}

const PRODUCT_ACTION_COPY: Readonly<
  Record<
    SellerProductAction,
    { readonly title: string; readonly summary: string; readonly confirmLabel: string }
  >
> = {
  publish: {
    title: "Publish this product?",
    summary:
      "Publishing makes the product visible in Local Market. The server checks active Sell activity and approved seller verification before changing its status.",
    confirmLabel: "Publish product",
  },
  pause: {
    title: "Pause this product?",
    summary:
      "Pausing hides the published product from discovery until it is published again. Existing order records stay intact.",
    confirmLabel: "Pause product",
  },
  unpublish: {
    title: "Unpublish this product?",
    summary:
      "Unpublishing returns the product to draft and removes it from public discovery. It can be edited and published again later.",
    confirmLabel: "Unpublish product",
  },
  archive: {
    title: "Archive this product?",
    summary:
      "Archiving retires the product. An archived product cannot be edited, republished or have its stock adjusted.",
    confirmLabel: "Archive product",
  },
}

export interface SellerProductsViewProps {
  readonly session: SessionResponse
  readonly sellerLane?: LaneStatus
  readonly products: readonly Product[]
  readonly inventories?: Readonly<Record<string, Inventory | undefined>>
  readonly loading?: boolean
  readonly inventoryLoading?: boolean
  readonly denial?: DenialCopy
  readonly notice?: string
  readonly onEdit: (product: Product) => void
  readonly onActionRequest: (product: Product, action: SellerProductAction) => void
}

function ProductActionButtons({
  product,
  canDraft,
  canPublish,
  onEdit,
  onActionRequest,
}: {
  readonly product: Product
  readonly canDraft: boolean
  readonly canPublish: boolean
  readonly onEdit: (product: Product) => void
  readonly onActionRequest: (product: Product, action: SellerProductAction) => void
}) {
  if (product.status === "ARCHIVED") {
    return (
      <span style={{ fontSize: 11, color: colorTokens.mutedText }}>
        Archived products cannot be edited or republished.
      </span>
    )
  }
  const editDisabled = product.status === "DRAFT" ? !canDraft : !canPublish
  const publishDisabled = !canPublish
  const archiveDisabled = !canDraft
  return (
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
      <SellerButton
        size="sm"
        variant="ghost"
        onClick={() => onEdit(product)}
        disabled={editDisabled}
        title={
          editDisabled
            ? "Activate Sell and approve seller verification before editing this product."
            : undefined
        }
        icon={<Edit3 size={13} />}
      >
        Edit
      </SellerButton>
      {product.status === "DRAFT" ? (
        <SellerButton
          size="sm"
          onClick={() => onActionRequest(product, "publish")}
          disabled={publishDisabled}
          title={
            publishDisabled
              ? "Activate Sell and approve seller verification before publishing."
              : undefined
          }
        >
          Publish
        </SellerButton>
      ) : null}
      {product.status === "PUBLISHED" ? (
        <SellerButton
          size="sm"
          variant="secondary"
          onClick={() => onActionRequest(product, "pause")}
          disabled={publishDisabled}
          title={
            publishDisabled
              ? "Activate Sell and approve seller verification before pausing."
              : undefined
          }
        >
          Pause
        </SellerButton>
      ) : null}
      {product.status === "PUBLISHED" || product.status === "PAUSED" ? (
        <SellerButton
          size="sm"
          variant="secondary"
          onClick={() => onActionRequest(product, "unpublish")}
          disabled={publishDisabled}
          title={
            publishDisabled
              ? "Activate Sell and approve seller verification before unpublishing."
              : undefined
          }
        >
          Unpublish
        </SellerButton>
      ) : null}
      {product.status === "PAUSED" ? (
        <SellerButton
          size="sm"
          onClick={() => onActionRequest(product, "publish")}
          disabled={publishDisabled}
          title={
            publishDisabled
              ? "Activate Sell and approve seller verification before publishing."
              : undefined
          }
        >
          Publish
        </SellerButton>
      ) : null}
      <SellerButton
        size="sm"
        variant="danger"
        onClick={() => onActionRequest(product, "archive")}
        disabled={archiveDisabled}
        title={archiveDisabled ? "Activate Sell before archiving products." : undefined}
      >
        Archive
      </SellerButton>
    </div>
  )
}

export function SellerProductsView({
  session,
  sellerLane,
  products,
  inventories = {},
  loading = false,
  inventoryLoading = false,
  denial,
  notice,
  onEdit,
  onActionRequest,
}: SellerProductsViewProps) {
  const { isMobile } = useBreakpoint()
  const [search, setSearch] = useState("")
  const [statusFilter, setStatusFilter] = useState("")
  const access = sellerAccessFrom(session, sellerLane)
  const query = search.trim().toLowerCase()
  const visibleProducts = products.filter((product) => {
    const matchesSearch =
      query.length === 0 ||
      product.title.toLowerCase().includes(query) ||
      (product.sku ?? "").toLowerCase().includes(query)
    const matchesStatus = statusFilter.length === 0 || product.status === statusFilter
    return matchesSearch && matchesStatus
  })

  return (
    <main style={{ maxWidth: 1160, margin: "0 auto" }}>
      <SellerPageHeader
        eyebrow="Seller catalogue"
        title="Products"
        description="Manage pricing, publication and stock states. Cost and unit gross profit are not part of the server contract and are never estimated."
        action={
          <SellerLinkButton
            to="/earn/sell/products/new"
            icon={<Plus size={14} color={colorTokens.surface} />}
          >
            Add Product
          </SellerLinkButton>
        }
      />

      <SellerAccessNotice
        access={access}
        purpose="products"
        laneLoading={sellerLane === undefined}
      />

      {denial ? <DenialNotice denial={denial} /> : null}
      {notice ? (
        <p role="status" style={{ fontSize: 12, color: colorTokens.success, marginBottom: 12 }}>
          {notice}
        </p>
      ) : null}

      <Card padding={0} style={{ overflow: "hidden" }}>
        <div
          style={{
            padding: 16,
            display: "flex",
            gap: 10,
            flexWrap: "wrap",
            alignItems: "flex-end",
            borderBottom: `1px solid ${colorTokens.border}`,
          }}
        >
          <div style={{ flex: "1 1 220px", minWidth: 0 }}>
            <TextField
              label="Search products"
              value={search}
              placeholder="Search products or SKU"
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          <div style={{ flex: "0 1 200px", minWidth: 160 }}>
            <SelectField
              label="Publication status"
              value={statusFilter}
              onChange={setStatusFilter}
              options={PRODUCT_STATUSES.map((status) => ({
                value: status,
                label: statusLabel(status),
              }))}
              emptyLabel="All statuses"
            />
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6, paddingBottom: 12 }}>
            <Search size={14} color={colorTokens.mutedText} />
            <span style={{ fontSize: 11, color: colorTokens.mutedText }}>
              {visibleProducts.length} of {products.length} loaded
            </span>
          </div>
        </div>

        {loading && products.length === 0 ? (
          <div style={{ padding: 20 }}>
            <p role="status" style={{ fontSize: 13, color: colorTokens.gray }}>
              Loading your products…
            </p>
          </div>
        ) : products.length === 0 ? (
          <EmptyState
            icon={<Store size={22} color={colorTokens.seller} />}
            title="No product listings yet"
            description="Create a draft product listing. Drafts are private to your store and can be published after seller verification is approved."
            action={
              <SellerLinkButton
                to="/earn/sell/products/new"
                size="sm"
                icon={<Plus size={14} color={colorTokens.surface} />}
              >
                New listing
              </SellerLinkButton>
            }
          />
        ) : visibleProducts.length === 0 ? (
          <EmptyState
            icon={<Search size={22} color={colorTokens.seller} />}
            title="No products match these filters"
            description="Clear the search or status filter to review all loaded products."
            action={
              <SellerButton
                size="sm"
                variant="secondary"
                onClick={() => {
                  setSearch("")
                  setStatusFilter("")
                }}
              >
                Clear filters
              </SellerButton>
            }
          />
        ) : isMobile ? (
          <div style={{ display: "flex", flexDirection: "column" }}>
            {visibleProducts.map((product, index) => {
              const inventory = inventories[product.id]
              return (
                <div
                  key={product.id}
                  style={{
                    padding: 14,
                    borderTop: index === 0 ? "none" : `1px solid ${colorTokens.border}`,
                    display: "flex",
                    flexDirection: "column",
                    gap: 10,
                  }}
                >
                  <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                    <SellerMediaSurface
                      title={product.title}
                      hasMedia={product.media.length > 0}
                      height={44}
                      radius={9}
                    />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <p style={{ fontSize: 13, fontWeight: 700, color: colorTokens.ink }}>
                        {product.title}
                      </p>
                      <p style={{ fontSize: 11, color: colorTokens.mutedText, marginTop: 2 }}>
                        {product.sku ? `SKU ${product.sku}` : "No SKU"}
                      </p>
                    </div>
                    <StatusFor value={product.status} />
                  </div>
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                      gap: 8,
                    }}
                  >
                    <div>
                      <p style={{ fontSize: 10, color: colorTokens.mutedText }}>Selling price</p>
                      <p style={{ fontSize: 12, fontWeight: 700, color: colorTokens.ink }}>
                        {moneyLabel(product.priceAmount, product.currency)}
                      </p>
                    </div>
                    <div>
                      <p style={{ fontSize: 10, color: colorTokens.mutedText }}>Stock</p>
                      <p style={{ fontSize: 12, color: colorTokens.ink }}>
                        {inventory
                          ? `${inventory.availableQuantity} available · ${inventory.reservedQuantity} reserved`
                          : inventoryLoading
                            ? "Loading…"
                            : "Not loaded"}
                      </p>
                    </div>
                  </div>
                  <ProductActionButtons
                    product={product}
                    canDraft={access.canDraft}
                    canPublish={access.canPublish}
                    onEdit={onEdit}
                    onActionRequest={onActionRequest}
                  />
                </div>
              )
            })}
          </div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 820 }}>
              <thead>
                <tr style={{ background: colorTokens.surfaceSubtle }}>
                  {["Product", "SKU", "Selling price", "Stock", "Status", "Actions"].map(
                    (heading) => (
                      <th
                        key={heading}
                        style={{
                          textAlign: "left",
                          padding: "11px 14px",
                          color: colorTokens.mutedText,
                          fontSize: 11,
                          fontWeight: 600,
                        }}
                      >
                        {heading}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {visibleProducts.map((product) => {
                  const inventory = inventories[product.id]
                  return (
                    <tr key={product.id} style={{ borderTop: `1px solid ${colorTokens.border}` }}>
                      <td style={{ padding: 14 }}>
                        <div style={{ display: "flex", gap: 9, alignItems: "center" }}>
                          <SellerMediaSurface
                            title={product.title}
                            hasMedia={product.media.length > 0}
                            height={42}
                            radius={9}
                          />
                          <span style={{ fontSize: 12, fontWeight: 700, color: colorTokens.ink }}>
                            {product.title}
                          </span>
                        </div>
                      </td>
                      <td style={{ padding: 14, fontSize: 11, color: colorTokens.mutedText }}>
                        {product.sku ?? "—"}
                      </td>
                      <td
                        style={{
                          padding: 14,
                          fontSize: 12,
                          fontWeight: 700,
                          color: colorTokens.ink,
                        }}
                      >
                        {moneyLabel(product.priceAmount, product.currency)}
                      </td>
                      <td style={{ padding: 14, fontSize: 11, color: colorTokens.ink }}>
                        {inventory
                          ? `${inventory.availableQuantity} available · ${inventory.reservedQuantity} reserved`
                          : inventoryLoading
                            ? "Loading…"
                            : "Not loaded"}
                      </td>
                      <td style={{ padding: 14 }}>
                        <StatusFor value={product.status} />
                      </td>
                      <td style={{ padding: 14 }}>
                        <ProductActionButtons
                          product={product}
                          canDraft={access.canDraft}
                          canPublish={access.canPublish}
                          onEdit={onEdit}
                          onActionRequest={onActionRequest}
                        />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div style={{ marginTop: 10 }}>
        <SellerFieldNote>
          Acquisition cost, unit gross profit and estimated margin are not exposed by the seller
          product contract, so they are not shown or calculated here. Every selling price and stock
          quantity is rendered from the server response; inventory adjustments require approved
          seller verification.
        </SellerFieldNote>
      </div>
    </main>
  )
}

export function SellerProductEditDialog({
  product,
  registry,
  taxonomyLoading = false,
  taxonomyDenial,
  onRetryTaxonomy,
  onClose,
  onSaved,
}: {
  readonly product: Product
  readonly registry: TaxonomyRegistry
  readonly taxonomyLoading?: boolean
  readonly taxonomyDenial?: DenialCopy
  readonly onRetryTaxonomy?: () => void
  readonly onClose: () => void
  readonly onSaved: () => void
}) {
  const queryClient = useQueryClient()
  const fileInput = useRef<HTMLInputElement | null>(null)
  const [title, setTitle] = useState(product.title)
  const [description, setDescription] = useState(product.description)
  const [priceAmount, setPriceAmount] = useState(product.priceAmount)
  const [weightKg, setWeightKg] = useState(product.weightKg)
  const [sku, setSku] = useState(product.sku ?? "")
  const [categoryId, setCategoryId] = useState(product.categoryId)
  const [subcategoryId, setSubcategoryId] = useState(product.subcategoryId ?? "")
  const [productTypeId, setProductTypeId] = useState(product.productTypeId ?? "")
  const [attributes, setAttributes] = useState<Record<string, string>>(() =>
    attributeFormFromProduct(product),
  )
  const [newFiles, setNewFiles] = useState<readonly File[]>([])
  const [mediaCount, setMediaCount] = useState(product.media.length)
  const [busy, setBusy] = useState(false)
  const [denial, setDenial] = useState<DenialCopy | undefined>()
  const originalProductTypeId = product.productTypeId ?? ""
  const taxonomyBlocked = taxonomyLoading || Boolean(taxonomyDenial)
  const saveDisabled = busy || taxonomyBlocked
  const remainingMediaSlots = PRODUCT_MEDIA_MAX_COUNT - mediaCount

  async function invalidateProduct() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["seller", "products"] }),
      queryClient.invalidateQueries({ queryKey: ["seller", "inventory", product.id] }),
      queryClient.invalidateQueries({ queryKey: ["seller", "analytics"] }),
    ])
  }

  function addFiles(selected: readonly File[]) {
    setDenial(undefined)
    if (newFiles.length + selected.length > remainingMediaSlots) {
      setDenial(
        denialFor(
          "VALIDATION_FAILED",
          `You can add up to ${remainingMediaSlots} more product images.`,
        ),
      )
      return
    }
    const next = [...newFiles, ...selected]
    const error = validateProductMediaFiles(next)
    if (error) {
      setDenial(denialFor("VALIDATION_FAILED", error))
      return
    }
    setNewFiles(next)
    if (fileInput.current) fileInput.current.value = ""
  }

  async function save() {
    setDenial(undefined)
    if (taxonomyBlocked) {
      setDenial(
        taxonomyDenial ??
          denialFor(
            "SERVICE_UNAVAILABLE",
            "Wait for active product taxonomy to load before saving.",
          ),
      )
      return
    }
    if (
      title.trim().length < 3 ||
      description.trim().length < 1 ||
      categoryId.length === 0 ||
      priceAmount.trim().length === 0 ||
      weightKg.trim().length === 0
    ) {
      setDenial(
        denialFor(
          "VALIDATION_FAILED",
          "Enter a title, description, category, selling price and weight before saving.",
        ),
      )
      return
    }
    const definitions = productTypeId ? taxonomyAttributes(registry, productTypeId) : []
    const built = productUpdateAttributes({
      productTypeId,
      originalProductTypeId,
      definitions,
      values: attributes,
      existingAttributes: product.attributes,
    })
    if (built.error) {
      setDenial(denialFor("VALIDATION_FAILED", built.error))
      return
    }
    if (newFiles.length > remainingMediaSlots) {
      setDenial(
        denialFor(
          "VALIDATION_FAILED",
          `You can add up to ${remainingMediaSlots} more product images.`,
        ),
      )
      return
    }
    const fileError = validateProductMediaFiles(newFiles)
    if (fileError) {
      setDenial(denialFor("VALIDATION_FAILED", fileError))
      return
    }
    const input: UpdateProductRequest = {
      title: title.trim(),
      description: description.trim(),
      categoryId,
      subcategoryId: subcategoryId || null,
      productTypeId: productTypeId || null,
      ...(built.attributes === undefined ? {} : { attributes: built.attributes }),
      priceAmount: priceAmount.trim(),
      weightKg: weightKg.trim(),
      sku: sku.trim() || null,
    }
    setBusy(true)
    try {
      expectResult(await apiClient.updateProduct({ id: product.id }, input))
      await invalidateProduct()
      const attachment = await attachProductMediaFiles(product.id, newFiles)
      const updatedMediaCount = mediaCount + attachment.attached.length
      setMediaCount(updatedMediaCount)
      setNewFiles(attachment.remainingFiles)
      if (attachment.denial) {
        await invalidateProduct()
        onSaved()
        setDenial(attachment.denial)
        return
      }
      if (attachment.attached.length > 0) await invalidateProduct()
      onSaved()
      onClose()
    } catch (error) {
      setDenial(denialFrom(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <SellerDialog
      eyebrow={product.sku ? `Seller product · ${product.sku}` : "Seller product"}
      title={`Edit ${product.title}`}
      onClose={onClose}
      busy={busy}
      maxWidth={640}
      footer={
        <>
          <SellerButton variant="ghost" size="sm" onClick={onClose} disabled={busy}>
            Cancel
          </SellerButton>
          <SellerButton size="sm" onClick={() => void save()} disabled={saveDisabled}>
            {busy ? "Saving…" : "Save changes"}
          </SellerButton>
        </>
      }
    >
      {taxonomyLoading ? (
        <p role="status" style={{ fontSize: 12, color: colorTokens.gray, marginBottom: 12 }}>
          Loading active product taxonomy before edits can be saved…
        </p>
      ) : null}
      {taxonomyDenial ? (
        <div style={{ marginBottom: 12 }}>
          <DenialNotice denial={taxonomyDenial} />
          {onRetryTaxonomy ? (
            <SellerButton size="sm" variant="secondary" onClick={onRetryTaxonomy}>
              Retry taxonomy
            </SellerButton>
          ) : null}
        </div>
      ) : null}
      {denial ? <DenialNotice denial={denial} /> : null}
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <TextField
          label="Product title *"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          disabled={busy}
          required
        />
        <TextAreaField
          label="Description *"
          value={description}
          onChange={setDescription}
          rows={4}
          disabled={busy}
          required
        />
        <SellerTaxonomyFields
          registry={registry}
          categoryId={categoryId}
          subcategoryId={subcategoryId}
          productTypeId={productTypeId}
          attributes={attributes}
          onCategoryChange={(value) => {
            setCategoryId(value)
            setSubcategoryId("")
            setProductTypeId("")
            setAttributes({})
          }}
          onSubcategoryChange={(value) => {
            setSubcategoryId(value)
            setProductTypeId("")
            setAttributes({})
          }}
          onProductTypeChange={(value) => {
            setProductTypeId(value)
            setAttributes({})
          }}
          onAttributeChange={(key, value) =>
            setAttributes((current) => ({ ...current, [key]: value }))
          }
          disabled={busy || taxonomyBlocked}
        />
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
            gap: 12,
          }}
        >
          <TextField
            label="Selling price (NGN) *"
            value={priceAmount}
            onChange={(event) => setPriceAmount(event.target.value)}
            inputMode="decimal"
            disabled={busy}
            required
          />
          <TextField
            label="Weight (kg) *"
            value={weightKg}
            onChange={(event) => setWeightKg(event.target.value)}
            inputMode="decimal"
            disabled={busy}
            required
          />
          <TextField
            label="SKU"
            value={sku}
            onChange={(event) => setSku(event.target.value)}
            disabled={busy}
          />
        </div>
        <div
          style={{
            border: `1px solid ${colorTokens.border}`,
            borderRadius: 14,
            padding: 14,
            background: colorTokens.surfaceMuted,
          }}
        >
          <p style={{ fontSize: 12, fontWeight: 700, color: colorTokens.ink }}>Product images</p>
          <p style={{ fontSize: 11, color: colorTokens.mutedText, marginTop: 3 }}>
            {mediaCount} attached · up to {PRODUCT_MEDIA_MAX_COUNT} images total · new images upload
            only through signed public-media after the product update.
          </p>
          {newFiles.length > 0 ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 10 }}>
              {newFiles.map((file, index) => (
                <div
                  key={`${file.name}-${index}`}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    padding: "8px 10px",
                    borderRadius: 10,
                    background: colorTokens.surface,
                  }}
                >
                  <Image size={14} color={colorTokens.seller} />
                  <span
                    style={{
                      flex: 1,
                      minWidth: 0,
                      fontSize: 11,
                      fontWeight: 700,
                      color: colorTokens.ink,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {file.name}
                  </span>
                  <button
                    type="button"
                    aria-label={`Remove ${file.name}`}
                    disabled={busy}
                    onClick={() =>
                      setNewFiles((current) =>
                        current.filter((_, itemIndex) => itemIndex !== index),
                      )
                    }
                    style={{
                      width: 26,
                      height: 26,
                      borderRadius: 8,
                      border: 0,
                      background: colorTokens.surfaceMuted,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      cursor: busy ? "default" : "pointer",
                    }}
                  >
                    <X size={13} color={colorTokens.gray} />
                  </button>
                </div>
              ))}
            </div>
          ) : null}
          <div style={{ marginTop: 10 }}>
            <button
              type="button"
              onClick={() => fileInput.current?.click()}
              disabled={busy || remainingMediaSlots <= 0 || newFiles.length >= remainingMediaSlots}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "8px 12px",
                borderRadius: 10,
                border: 0,
                background: colorTokens.sellerTint,
                color: colorTokens.seller,
                fontSize: 11,
                fontWeight: 700,
                cursor: busy ? "default" : "pointer",
              }}
            >
              <Image size={13} color={colorTokens.seller} />
              Add images
            </button>
            <input
              ref={fileInput}
              id="seller-edit-product-media"
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp"
              disabled={busy}
              tabIndex={-1}
              aria-hidden="true"
              onChange={(event) => addFiles(Array.from(event.target.files ?? []))}
              style={{
                position: "absolute",
                width: 1,
                height: 1,
                overflow: "hidden",
                clip: "rect(0 0 0 0)",
                whiteSpace: "nowrap",
                border: 0,
                padding: 0,
                margin: -1,
              }}
            />
          </div>
        </div>
        <SellerFieldNote>
          Saving an edit to a published product requires active Sell activity and approved seller
          verification; the server checks the capability and returns a clear refusal if it is not
          allowed. Taxonomy must be loaded before saving so existing product attributes are
          preserved accurately. Stock is adjusted separately in Inventory.
        </SellerFieldNote>
      </div>
    </SellerDialog>
  )
}

function SellerProductsContainer({ session }: { readonly session: SessionResponse }) {
  const queryClient = useQueryClient()
  const [editingProduct, setEditingProduct] = useState<Product | null>(null)
  const [pendingAction, setPendingAction] = useState<PendingSellerProductAction | undefined>()
  const [actionBusy, setActionBusy] = useState(false)
  const [actionDenial, setActionDenial] = useState<DenialCopy | undefined>()
  const [notice, setNotice] = useState<string | undefined>()

  const sellerLaneQuery = useQuery({
    queryKey: ["seller", "lane", "seller"],
    queryFn: async () =>
      expectResult(
        await apiClient.getVerificationLane({ lane: "seller" }),
      ) as unknown as LaneStatus,
  })
  const productsQuery = useQuery({
    queryKey: ["seller", "products"],
    queryFn: async () =>
      expectResult(await apiClient.listMyProducts()) as unknown as readonly Product[],
  })
  const taxonomyQuery = useQuery({
    queryKey: ["seller", "taxonomy", "product"],
    queryFn: async () =>
      expectResult(
        await apiClient.listActiveTaxonomy({ taxonomy: "product" }),
      ) as unknown as TaxonomyRegistry,
  })

  const products = productsQuery.data ?? []
  const inventoryResults = useQueries({
    queries: products.map((product) => ({
      queryKey: ["seller", "inventory", product.id],
      queryFn: async () =>
        expectResult(
          await apiClient.getProductInventory({ id: product.id }),
        ) as unknown as Inventory,
    })),
  })
  const inventories: Record<string, Inventory | undefined> = {}
  inventoryResults.forEach((result, index) => {
    const product = products[index]
    if (product) inventories[product.id] = result.data
  })
  const inventoryLoading = inventoryResults.some((result) => result.isPending)

  async function confirmAction() {
    if (!pendingAction) return
    setActionBusy(true)
    setActionDenial(undefined)
    try {
      const { product, action } = pendingAction
      if (action === "publish") {
        expectResult(await apiClient.publishProduct({ id: product.id }))
      } else if (action === "pause") {
        expectResult(await apiClient.pauseProduct({ id: product.id }))
      } else if (action === "unpublish") {
        expectResult(await apiClient.unpublishProduct({ id: product.id }))
      } else {
        expectResult(await apiClient.archiveProduct({ id: product.id }))
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["seller", "products"] }),
        queryClient.invalidateQueries({ queryKey: ["seller", "inventory", product.id] }),
        queryClient.invalidateQueries({ queryKey: ["seller", "analytics"] }),
      ])
      setNotice(
        `Product ${action === "publish" ? "published" : action === "pause" ? "paused" : action === "unpublish" ? "unpublished" : "archived"}.`,
      )
      setPendingAction(undefined)
    } catch (error) {
      setActionDenial(denialFrom(error))
    } finally {
      setActionBusy(false)
    }
  }

  const mainError = productsQuery.error ?? sellerLaneQuery.error

  return (
    <>
      <SellerProductsView
        session={session}
        sellerLane={sellerLaneQuery.data}
        products={products}
        inventories={inventories}
        loading={productsQuery.isPending}
        inventoryLoading={inventoryLoading}
        denial={mainError ? denialFrom(mainError) : undefined}
        notice={notice}
        onEdit={(product) => {
          setNotice(undefined)
          setEditingProduct(product)
        }}
        onActionRequest={(product, action) => {
          setNotice(undefined)
          setActionDenial(undefined)
          setPendingAction({ product, action })
        }}
      />

      {editingProduct ? (
        <SellerProductEditDialog
          product={editingProduct}
          registry={taxonomyQuery.data ?? { nodes: [], attributes: [] }}
          taxonomyLoading={taxonomyQuery.isPending}
          taxonomyDenial={taxonomyQuery.error ? denialFrom(taxonomyQuery.error) : undefined}
          onRetryTaxonomy={() => void taxonomyQuery.refetch()}
          onClose={() => setEditingProduct(null)}
          onSaved={() => setNotice("Product saved.")}
        />
      ) : null}

      {pendingAction ? (
        <FinancialActionDialog
          eyebrow="Seller product"
          title={PRODUCT_ACTION_COPY[pendingAction.action].title}
          summary={
            <div>
              <Pill tone="seller">{pendingAction.product.title}</Pill>
              <p style={{ fontSize: 13, color: colorTokens.gray, lineHeight: 1.6, marginTop: 10 }}>
                {PRODUCT_ACTION_COPY[pendingAction.action].summary}
              </p>
              <p
                style={{
                  fontSize: 11,
                  color: colorTokens.mutedText,
                  lineHeight: 1.5,
                  marginTop: 8,
                }}
              >
                Current status: {statusLabel(pendingAction.product.status)}. The server remains the
                authority and returns the exact capability or state refusal.
              </p>
            </div>
          }
          confirmLabel={PRODUCT_ACTION_COPY[pendingAction.action].confirmLabel}
          busyLabel="Updating product…"
          busy={actionBusy}
          denial={actionDenial}
          onConfirm={() => void confirmAction()}
          onClose={() => {
            if (actionBusy) return
            setPendingAction(undefined)
            setActionDenial(undefined)
          }}
        />
      ) : null}
    </>
  )
}

export function SellerProductsScreen() {
  return (
    <SellerScreen active="seller-products">
      {(session) => <SellerProductsContainer session={session} />}
    </SellerScreen>
  )
}
