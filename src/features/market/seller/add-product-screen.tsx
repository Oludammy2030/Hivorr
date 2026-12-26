import { useRef, useState } from "react"

import { Check, ClipboardList, Clock, Eye, Image, Shield, Upload, X } from "lucide-react"
import { useQuery, useQueryClient } from "@tanstack/react-query"

import type { SessionResponse } from "@hivorr/api-client"
import {
  Card,
  DenialNotice,
  InfoNote,
  Pill,
  StatusFor,
  TextAreaField,
  TextField,
  colorTokens,
  fontTokens,
  moneyLabel,
  useBreakpoint,
} from "@hivorr/design"
import {
  denialFor,
  type CreateProductRequest,
  type DenialCopy,
  type LaneStatus,
  type Product,
  type Store,
  type TaxonomyRegistry,
} from "@hivorr/shared"

import { apiClient, denialFrom, expectResult } from "@/app/client"
import { SellerScreen } from "@/app/shells/seller-shell"

import { SellerTaxonomyFields } from "./forms"
import {
  attachProductMediaFiles,
  buildProductAttributes,
  sellerAccessFrom,
  taxonomyAttributes,
  taxonomyNodeName,
  validateProductMediaFiles,
} from "./shared"
import {
  SellerAccessNotice,
  SellerBackLink,
  SellerButton,
  SellerFieldNote,
  SellerLinkButton,
} from "./ui"

const STEPS = [
  { label: "Basics", title: "Product basics", icon: Image },
  { label: "Pricing", title: "Pricing & weight", icon: ClipboardList },
  { label: "Media", title: "Product images", icon: Upload },
  { label: "Review", title: "Review listing", icon: Eye },
] as const

export interface SellerAddProductSaveInput {
  readonly request: CreateProductRequest
  readonly files: readonly File[]
}

export interface SellerAddProductSaveResult {
  readonly product?: Product
  readonly denial?: DenialCopy
  readonly notice?: string
}

export interface SellerAddProductViewProps {
  readonly session: SessionResponse
  readonly sellerLane?: LaneStatus
  readonly store: Store | null
  readonly storeLoading?: boolean
  readonly storeDenial?: DenialCopy
  readonly taxonomy: TaxonomyRegistry
  readonly taxonomyLoading?: boolean
  readonly taxonomyDenial?: DenialCopy
  readonly denial?: DenialCopy
  readonly onSave: (input: SellerAddProductSaveInput) => Promise<SellerAddProductSaveResult>
}

export function SellerAddProductView({
  session,
  sellerLane,
  store,
  storeLoading = false,
  storeDenial,
  taxonomy,
  taxonomyLoading = false,
  taxonomyDenial,
  denial,
  onSave,
}: SellerAddProductViewProps) {
  const { isMobile } = useBreakpoint()
  const fileInput = useRef<HTMLInputElement | null>(null)
  const access = sellerAccessFrom(session, sellerLane)
  const [step, setStep] = useState(0)
  const [maxStep, setMaxStep] = useState(0)
  const [title, setTitle] = useState("")
  const [description, setDescription] = useState("")
  const [categoryId, setCategoryId] = useState("")
  const [subcategoryId, setSubcategoryId] = useState("")
  const [productTypeId, setProductTypeId] = useState("")
  const [attributes, setAttributes] = useState<Record<string, string>>({})
  const [priceAmount, setPriceAmount] = useState("")
  const [weightKg, setWeightKg] = useState("")
  const [sku, setSku] = useState("")
  const [files, setFiles] = useState<readonly File[]>([])
  const [saving, setSaving] = useState(false)
  const [formDenial, setFormDenial] = useState<DenialCopy | undefined>()
  const [savedProduct, setSavedProduct] = useState<Product | null>(null)
  const [savedNotice, setSavedNotice] = useState<string | undefined>()

  const definitions = productTypeId ? taxonomyAttributes(taxonomy, productTypeId) : []
  const stepMeta = STEPS[step] ?? STEPS[0]
  const StepIcon = stepMeta.icon

  function basicsValid(): boolean {
    return title.trim().length >= 3 && description.trim().length >= 1 && categoryId.length > 0
  }

  function pricingValid(): boolean {
    return priceAmount.trim().length > 0 && weightKg.trim().length > 0
  }

  function continueStep() {
    setFormDenial(undefined)
    if (step === 0 && !basicsValid()) {
      setFormDenial(
        denialFor(
          "VALIDATION_FAILED",
          "Enter a product title, description and active category before continuing.",
        ),
      )
      return
    }
    if (step === 1 && !pricingValid()) {
      setFormDenial(
        denialFor("VALIDATION_FAILED", "Enter a selling price and weight before continuing."),
      )
      return
    }
    if (step === 2) {
      const fileError = validateProductMediaFiles(files)
      if (fileError) {
        setFormDenial(denialFor("VALIDATION_FAILED", fileError))
        return
      }
    }
    const nextStep = Math.min(STEPS.length - 1, step + 1)
    setMaxStep((current) => Math.max(current, nextStep))
    setStep(nextStep)
  }

  function addFiles(selected: readonly File[]) {
    setFormDenial(undefined)
    const next = [...files, ...selected]
    const error = validateProductMediaFiles(next)
    if (error) {
      setFormDenial(denialFor("VALIDATION_FAILED", error))
      return
    }
    setFiles(next)
    if (fileInput.current) fileInput.current.value = ""
  }

  async function saveDraft() {
    setFormDenial(undefined)
    if (!basicsValid() || !pricingValid()) {
      setFormDenial(
        denialFor(
          "VALIDATION_FAILED",
          "Complete the product basics, selling price and weight before saving the draft.",
        ),
      )
      return
    }
    const fileError = validateProductMediaFiles(files)
    if (fileError) {
      setFormDenial(denialFor("VALIDATION_FAILED", fileError))
      return
    }
    const built = buildProductAttributes(definitions, attributes)
    if (built.error || !built.attributes) {
      setFormDenial(denialFor("VALIDATION_FAILED", built.error ?? "Check the product attributes."))
      return
    }
    const request: CreateProductRequest = {
      title: title.trim(),
      description: description.trim(),
      categoryId,
      priceAmount: priceAmount.trim(),
      currency: "NGN",
      weightKg: weightKg.trim(),
      ...(subcategoryId ? { subcategoryId } : {}),
      ...(productTypeId ? { productTypeId, attributes: built.attributes } : {}),
      ...(sku.trim() ? { sku: sku.trim() } : {}),
    }
    setSaving(true)
    try {
      const result = await onSave({ request, files })
      if (result.denial) setFormDenial(result.denial)
      if (result.notice) setSavedNotice(result.notice)
      if (result.product) setSavedProduct(result.product)
    } catch (error) {
      setFormDenial(denialFrom(error))
    } finally {
      setSaving(false)
    }
  }

  if (savedProduct) {
    return (
      <main style={{ maxWidth: 880, margin: "0 auto" }}>
        <SellerBackLink to="/earn/sell/products">Seller products</SellerBackLink>
        <Card padding={isMobile ? 18 : 26}>
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            <span
              style={{
                width: 44,
                height: 44,
                borderRadius: 14,
                background: colorTokens.successTint,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <Check size={22} color={colorTokens.success} />
            </span>
            <div style={{ minWidth: 0 }}>
              <Pill tone="success">DRAFT SAVED</Pill>
              <h1
                style={{
                  fontFamily: fontTokens.display,
                  fontSize: isMobile ? 21 : 25,
                  fontWeight: 800,
                  color: colorTokens.ink,
                  marginTop: 8,
                }}
              >
                {savedProduct.title}
              </h1>
            </div>
          </div>
          {formDenial ? (
            <div style={{ marginTop: 16 }}>
              <DenialNotice denial={formDenial} />
            </div>
          ) : null}
          <p style={{ fontSize: 13, color: colorTokens.gray, lineHeight: 1.6, marginTop: 12 }}>
            {savedNotice ??
              "The server saved this product as a private draft. Publishing and stock changes are separate gated actions."}
          </p>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: isMobile ? "1fr" : "repeat(3, minmax(0, 1fr))",
              gap: 10,
              marginTop: 16,
            }}
          >
            <div
              style={{
                background: colorTokens.surfaceMuted,
                borderRadius: 12,
                padding: 12,
              }}
            >
              <p style={{ fontSize: 10, color: colorTokens.mutedText }}>Status</p>
              <div style={{ marginTop: 5 }}>
                <StatusFor value={savedProduct.status} />
              </div>
            </div>
            <div
              style={{
                background: colorTokens.surfaceMuted,
                borderRadius: 12,
                padding: 12,
              }}
            >
              <p style={{ fontSize: 10, color: colorTokens.mutedText }}>Selling price</p>
              <p style={{ fontSize: 13, fontWeight: 700, color: colorTokens.ink, marginTop: 5 }}>
                {moneyLabel(savedProduct.priceAmount, savedProduct.currency)}
              </p>
            </div>
            <div
              style={{
                background: colorTokens.surfaceMuted,
                borderRadius: 12,
                padding: 12,
              }}
            >
              <p style={{ fontSize: 10, color: colorTokens.mutedText }}>Media attached</p>
              <p style={{ fontSize: 13, fontWeight: 700, color: colorTokens.ink, marginTop: 5 }}>
                {savedProduct.media.length} image{savedProduct.media.length === 1 ? "" : "s"}
              </p>
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 18 }}>
            <SellerLinkButton to="/earn/sell/products">Open Products</SellerLinkButton>
            <SellerLinkButton to="/earn/sell/inventory" variant="secondary">
              Inventory
            </SellerLinkButton>
            <SellerButton
              variant="ghost"
              onClick={() => {
                setSavedProduct(null)
                setSavedNotice(undefined)
                setFormDenial(undefined)
                setStep(0)
                setMaxStep(0)
                setTitle("")
                setDescription("")
                setCategoryId("")
                setSubcategoryId("")
                setProductTypeId("")
                setAttributes({})
                setPriceAmount("")
                setWeightKg("")
                setSku("")
                setFiles([])
              }}
            >
              Add another
            </SellerButton>
          </div>
        </Card>
      </main>
    )
  }

  return (
    <main style={{ maxWidth: 880, margin: "0 auto" }}>
      <SellerBackLink to="/earn/sell">Seller workspace</SellerBackLink>
      <div>
        <Pill tone="seller">DRAFT LISTING</Pill>
        <h1
          style={{
            fontFamily: fontTokens.display,
            fontSize: isMobile ? 24 : 27,
            fontWeight: 800,
            color: colorTokens.ink,
            marginTop: 10,
          }}
        >
          Create a product listing
        </h1>
        <p style={{ fontSize: 13, color: colorTokens.gray, lineHeight: 1.6, marginTop: 4 }}>
          Drafts are available before seller approval. Publishing, stock adjustments, fulfilment and
          invoicing open after the server confirms the seller-lane capability.
        </p>
      </div>

      <div style={{ marginTop: 16 }}>
        <SellerAccessNotice
          access={access}
          purpose="products"
          laneLoading={sellerLane === undefined}
        />
      </div>

      {denial ? <DenialNotice denial={denial} /> : null}
      {storeDenial ? <DenialNotice denial={storeDenial} /> : null}
      {taxonomyDenial ? <DenialNotice denial={taxonomyDenial} /> : null}

      {!storeLoading && !store && !storeDenial ? (
        <div style={{ marginBottom: 16 }}>
          <InfoNote
            tone="attention"
            title="Create your seller store first"
            icon={<Shield size={17} />}
          >
            Products belong to your seller store. Open{" "}
            <SellerLinkButton to="/earn/sell/profile" size="sm" variant="secondary">
              Seller profile
            </SellerLinkButton>{" "}
            to create your store before saving a draft.
          </InfoNote>
        </div>
      ) : null}

      <div style={{ display: "flex", gap: 6, marginTop: 20 }}>
        {STEPS.map((item, index) => {
          const active = index === step
          const complete = index < step
          const reachable = index <= maxStep
          return (
            <button
              key={item.label}
              type="button"
              aria-label={`Step ${index + 1}: ${item.label}`}
              aria-current={active ? "step" : undefined}
              disabled={!reachable || saving}
              onClick={() => {
                if (reachable) setStep(index)
              }}
              style={{
                flex: 1,
                textAlign: "left",
                background: "transparent",
                border: 0,
                padding: 0,
                cursor: reachable && !saving ? "pointer" : "default",
                opacity: reachable ? 1 : 0.55,
              }}
            >
              <div
                style={{
                  height: 5,
                  background: active || complete ? colorTokens.seller : colorTokens.border,
                  borderRadius: 5,
                }}
              />
              <span
                style={{
                  display: isMobile ? "none" : "block",
                  fontSize: 10,
                  color: active ? colorTokens.seller : colorTokens.mutedText,
                  fontWeight: 700,
                  marginTop: 6,
                }}
              >
                {index + 1}. {item.label}
              </span>
            </button>
          )
        })}
      </div>

      <Card padding={isMobile ? 18 : 26} style={{ marginTop: 16 }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
            marginBottom: 20,
          }}
        >
          <div>
            <p style={{ fontSize: 11, fontWeight: 800, color: colorTokens.seller }}>
              STEP {step + 1} OF {STEPS.length}
            </p>
            <h2
              style={{
                fontFamily: fontTokens.display,
                fontSize: 18,
                fontWeight: 800,
                color: colorTokens.ink,
                marginTop: 4,
              }}
            >
              {stepMeta.title}
            </h2>
          </div>
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 14,
              background: colorTokens.sellerTint,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <StepIcon size={20} color={colorTokens.seller} />
          </div>
        </div>

        {step === 0 ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <TextField
              label="Product title *"
              placeholder="e.g. Handwoven Market Tote"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              disabled={saving}
              required
            />
            <TextAreaField
              label="Description *"
              placeholder="Describe materials, size, care and what makes the product special."
              value={description}
              onChange={setDescription}
              rows={5}
              disabled={saving}
              required
            />
            {taxonomyLoading ? (
              <p role="status" style={{ fontSize: 12, color: colorTokens.gray }}>
                Loading active product taxonomy…
              </p>
            ) : (
              <SellerTaxonomyFields
                registry={taxonomy}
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
                disabled={saving}
              />
            )}
          </div>
        ) : null}

        {step === 1 ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr",
                gap: 12,
              }}
            >
              <TextField
                label="Selling price (NGN) *"
                placeholder="e.g. 18500"
                value={priceAmount}
                onChange={(event) => setPriceAmount(event.target.value)}
                inputMode="decimal"
                disabled={saving}
                required
              />
              <TextField
                label="Weight (kg) *"
                placeholder="e.g. 0.5"
                value={weightKg}
                onChange={(event) => setWeightKg(event.target.value)}
                inputMode="decimal"
                disabled={saving}
                required
              />
            </div>
            <TextField
              label="SKU"
              placeholder="e.g. ZC-TOTE-01"
              value={sku}
              onChange={(event) => setSku(event.target.value)}
              disabled={saving}
            />
            <InfoNote tone="brand" title="Server-validated pricing and stock">
              Local Market uses Nigerian naira (NGN) only. The server validates the price and weight
              and keeps the recorded values. New products start with 0 available stock; stock
              adjustments happen in Inventory and require approved seller verification. Delivery
              methods and acquisition cost are not part of the product contract and are not
              collected here.
            </InfoNote>
          </div>
        ) : null}

        {step === 2 ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div
              style={{
                border: `1.5px dashed ${colorTokens.border}`,
                borderRadius: 16,
                padding: isMobile ? 18 : 26,
                textAlign: "center",
                background: colorTokens.surfaceSubtle,
              }}
            >
              <Upload size={25} color={colorTokens.seller} />
              <p style={{ fontSize: 13, fontWeight: 700, color: colorTokens.ink, marginTop: 8 }}>
                Add up to 10 product images
              </p>
              <p style={{ fontSize: 11, color: colorTokens.mutedText, marginTop: 4 }}>
                JPEG, PNG or WebP · up to 10 MiB each · uploaded only through the server-issued
                signed public-media flow
              </p>
              <div style={{ marginTop: 12 }}>
                <button
                  type="button"
                  onClick={() => fileInput.current?.click()}
                  disabled={saving}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    padding: "9px 14px",
                    borderRadius: 12,
                    border: 0,
                    background: colorTokens.seller,
                    color: colorTokens.surface,
                    fontSize: 12,
                    fontWeight: 700,
                    fontFamily: fontTokens.display,
                    cursor: saving ? "default" : "pointer",
                  }}
                >
                  <Image size={14} color={colorTokens.surface} />
                  Choose images
                </button>
                <input
                  ref={fileInput}
                  id="seller-product-media"
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/webp"
                  disabled={saving}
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
            {files.length === 0 ? (
              <SellerFieldNote>
                No images selected. Images are optional for a draft; the first attached image uses
                cover position.
              </SellerFieldNote>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {files.map((file, index) => (
                  <div
                    key={`${file.name}-${index}`}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 10,
                      padding: "10px 12px",
                      borderRadius: 12,
                      background: colorTokens.surfaceMuted,
                    }}
                  >
                    <Image size={16} color={colorTokens.seller} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p
                        style={{
                          fontSize: 12,
                          fontWeight: 700,
                          color: colorTokens.ink,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {file.name}
                      </p>
                      <p style={{ fontSize: 10, color: colorTokens.mutedText }}>{file.type}</p>
                    </div>
                    <button
                      type="button"
                      aria-label={`Remove ${file.name}`}
                      disabled={saving}
                      onClick={() =>
                        setFiles((current) => current.filter((_, itemIndex) => itemIndex !== index))
                      }
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: 8,
                        border: 0,
                        background: colorTokens.surface,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        cursor: saving ? "default" : "pointer",
                      }}
                    >
                      <X size={14} color={colorTokens.gray} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : null}

        {step === 3 ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div
              style={{
                display: "flex",
                gap: 12,
                flexWrap: "wrap",
                alignItems: "flex-start",
              }}
            >
              <div style={{ minWidth: 0, flex: 1 }}>
                <Pill tone="seller">READY TO SAVE AS DRAFT</Pill>
                <h3
                  style={{
                    fontFamily: fontTokens.display,
                    fontSize: 18,
                    fontWeight: 800,
                    color: colorTokens.ink,
                    marginTop: 9,
                    overflowWrap: "anywhere",
                  }}
                >
                  {title.trim() || "Untitled product"}
                </h3>
                <p
                  style={{ fontSize: 15, color: colorTokens.seller, fontWeight: 800, marginTop: 5 }}
                >
                  {priceAmount.trim() ? moneyLabel(priceAmount.trim(), "NGN") : "Price not entered"}
                </p>
                <p style={{ fontSize: 11, color: colorTokens.mutedText, marginTop: 5 }}>
                  {taxonomyNodeName(taxonomy, categoryId)} ·{" "}
                  {taxonomyNodeName(taxonomy, subcategoryId)} ·{" "}
                  {taxonomyNodeName(taxonomy, productTypeId)}
                </p>
              </div>
            </div>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr",
                gap: 10,
              }}
            >
              <div
                style={{
                  background: colorTokens.surfaceMuted,
                  borderRadius: 12,
                  padding: 12,
                }}
              >
                <p style={{ fontSize: 10, color: colorTokens.mutedText }}>Description</p>
                <p style={{ fontSize: 12, color: colorTokens.ink, marginTop: 4, lineHeight: 1.5 }}>
                  {description.trim() || "Not entered"}
                </p>
              </div>
              <div
                style={{
                  background: colorTokens.surfaceMuted,
                  borderRadius: 12,
                  padding: 12,
                }}
              >
                <p style={{ fontSize: 10, color: colorTokens.mutedText }}>Weight / SKU</p>
                <p style={{ fontSize: 12, color: colorTokens.ink, marginTop: 4 }}>
                  {weightKg.trim() || "—"} kg · {sku.trim() || "No SKU"}
                </p>
                <p style={{ fontSize: 10, color: colorTokens.mutedText, marginTop: 6 }}>
                  {files.length} image{files.length === 1 ? "" : "s"} selected
                </p>
              </div>
            </div>
            {definitions.length > 0 ? (
              <div
                style={{
                  background: colorTokens.surfaceMuted,
                  borderRadius: 12,
                  padding: 12,
                }}
              >
                <p style={{ fontSize: 10, color: colorTokens.mutedText }}>Product attributes</p>
                <div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 5 }}>
                  {definitions.map((definition) => (
                    <p key={definition.key} style={{ fontSize: 12, color: colorTokens.ink }}>
                      {definition.label}: {attributes[definition.key]?.trim() || "Not set"}
                    </p>
                  ))}
                </div>
              </div>
            ) : null}
            <InfoNote tone="attention" icon={<Clock size={17} />} title="Draft now, publish later">
              Saving creates a private draft owned by your store. Publishing is a separate action on
              Products and requires active Sell activity plus approved seller verification. Stock
              starts at 0 available and is adjusted in Inventory after approval.
            </InfoNote>
          </div>
        ) : null}

        {formDenial ? (
          <div style={{ marginTop: 16 }}>
            <DenialNotice denial={formDenial} />
          </div>
        ) : null}
        {savedNotice && !savedProduct ? (
          <p role="status" style={{ fontSize: 12, color: colorTokens.success, marginTop: 12 }}>
            {savedNotice}
          </p>
        ) : null}

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            gap: 10,
            flexWrap: "wrap",
            marginTop: 24,
            paddingTop: 18,
            borderTop: `1px solid ${colorTokens.border}`,
          }}
        >
          <SellerButton
            variant="ghost"
            onClick={() => {
              setFormDenial(undefined)
              setStep((current) => Math.max(0, current - 1))
            }}
            disabled={step === 0 || saving}
          >
            Back
          </SellerButton>
          {step < STEPS.length - 1 ? (
            <SellerButton onClick={continueStep} disabled={saving}>
              Continue
            </SellerButton>
          ) : (
            <SellerButton
              onClick={() => void saveDraft()}
              disabled={saving || storeLoading || !store || !access.canDraft}
              title={access.canDraft ? undefined : "Activate Sell before creating product drafts."}
              icon={<Check size={14} color={colorTokens.surface} />}
            >
              {saving ? "Saving draft…" : "Save draft"}
            </SellerButton>
          )}
        </div>
        {step === STEPS.length - 1 && !store && !storeLoading ? (
          <SellerFieldNote style={{ marginTop: 8 }}>
            Create your seller store in Profile before saving this draft.
          </SellerFieldNote>
        ) : null}
      </Card>
    </main>
  )
}

function SellerAddProductContainer({ session }: { readonly session: SessionResponse }) {
  const queryClient = useQueryClient()
  const sellerLaneQuery = useQuery({
    queryKey: ["seller", "lane", "seller"],
    queryFn: async () =>
      expectResult(
        await apiClient.getVerificationLane({ lane: "seller" }),
      ) as unknown as LaneStatus,
  })
  const storeQuery = useQuery({
    queryKey: ["seller", "store"],
    queryFn: async () => expectResult(await apiClient.getMyStore()) as unknown as Store | null,
  })
  const taxonomyQuery = useQuery({
    queryKey: ["seller", "taxonomy", "product"],
    queryFn: async () =>
      expectResult(
        await apiClient.listActiveTaxonomy({ taxonomy: "product" }),
      ) as unknown as TaxonomyRegistry,
  })

  async function save(input: SellerAddProductSaveInput): Promise<SellerAddProductSaveResult> {
    const fileError = validateProductMediaFiles(input.files)
    if (fileError) {
      return { denial: denialFor("VALIDATION_FAILED", fileError) }
    }
    try {
      const product = expectResult(
        await apiClient.createProduct(input.request),
      ) as unknown as Product
      await queryClient.invalidateQueries({ queryKey: ["seller", "products"] })
      const attachment = await attachProductMediaFiles(product.id, input.files)
      const savedProduct: Product = {
        ...product,
        media: [...product.media, ...attachment.attached],
      }
      await queryClient.invalidateQueries({ queryKey: ["seller", "products"] })
      if (attachment.denial) {
        return {
          product: savedProduct,
          denial: attachment.denial,
          notice:
            attachment.attached.length > 0
              ? "The draft was saved with some images attached, but the remaining images did not complete. You can retry by editing the draft and adding images."
              : "The draft was saved, but the product image upload did not complete. You can retry by editing the draft and adding images.",
        }
      }
      return {
        product: savedProduct,
        notice:
          input.files.length > 0
            ? "The server saved this product as a private draft with public-media images attached."
            : "The server saved this product as a private draft.",
      }
    } catch (error) {
      return { denial: denialFrom(error) }
    }
  }

  const mainError = sellerLaneQuery.error ?? taxonomyQuery.error
  return (
    <SellerAddProductView
      session={session}
      sellerLane={sellerLaneQuery.data}
      store={storeQuery.data ?? null}
      storeLoading={storeQuery.isPending}
      storeDenial={storeQuery.error ? denialFrom(storeQuery.error) : undefined}
      taxonomy={taxonomyQuery.data ?? { nodes: [], attributes: [] }}
      taxonomyLoading={taxonomyQuery.isPending}
      taxonomyDenial={taxonomyQuery.error ? denialFrom(taxonomyQuery.error) : undefined}
      denial={mainError ? denialFrom(mainError) : undefined}
      onSave={save}
    />
  )
}

export function SellerAddProductScreen() {
  return (
    <SellerScreen active="seller-listing">
      {(session) => <SellerAddProductContainer session={session} />}
    </SellerScreen>
  )
}
