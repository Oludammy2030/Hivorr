import { useState } from "react"

import { Archive, Boxes, Clock, Store } from "lucide-react"
import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query"

import type { SessionResponse } from "@hivorr/api-client"
import {
  Card,
  DenialNotice,
  EmptyState,
  Pill,
  SectionHeader,
  SelectField,
  StatusFor,
  TextField,
  colorTokens,
  formatDateTime,
  statusLabel,
  useBreakpoint,
} from "@hivorr/design"
import {
  INVENTORY_ADJUSTMENT_REASONS,
  denialFor,
  type AdjustInventoryRequest,
  type DenialCopy,
  type Inventory,
  type LaneStatus,
  type Product,
} from "@hivorr/shared"

import { apiClient, denialFrom, expectResult } from "@/app/client"
import { SellerScreen } from "@/app/shells/seller-shell"

import { sellerAccessFrom } from "./shared"
import {
  SellerAccessNotice,
  SellerButton,
  SellerDialog,
  SellerFieldNote,
  SellerLinkButton,
  SellerMediaSurface,
  SellerPageHeader,
  SellerStatTile,
} from "./ui"

const INTEGER_PATTERN = /^[+-]?\d+$/

export function SellerInventoryAdjustDialog({
  product,
  inventory,
  onClose,
  onAdjusted,
}: {
  readonly product: Product
  readonly inventory: Inventory
  readonly onClose: () => void
  readonly onAdjusted: (inventory: Inventory) => void
}) {
  const queryClient = useQueryClient()
  const [delta, setDelta] = useState("")
  const [reason, setReason] = useState("")
  const [busy, setBusy] = useState(false)
  const [denial, setDenial] = useState<DenialCopy | undefined>()

  async function save() {
    setDenial(undefined)
    const trimmed = delta.trim()
    if (!INTEGER_PATTERN.test(trimmed)) {
      setDenial(
        denialFor(
          "VALIDATION_FAILED",
          "Enter a whole-number quantity change, for example 10 or -2.",
        ),
      )
      return
    }
    const quantityDelta = +trimmed
    if (quantityDelta === 0) {
      setDenial(denialFor("VALIDATION_FAILED", "Enter a non-zero quantity change."))
      return
    }
    if (!reason) {
      setDenial(denialFor("VALIDATION_FAILED", "Select an adjustment reason."))
      return
    }
    setBusy(true)
    try {
      const input: AdjustInventoryRequest = {
        quantityDelta,
        reason: reason as AdjustInventoryRequest["reason"],
      }
      const updated = expectResult(
        await apiClient.adjustProductInventory({ id: product.id }, input),
      ) as unknown as Inventory
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["seller", "inventory", product.id] }),
        queryClient.invalidateQueries({ queryKey: ["seller", "inventory"] }),
        queryClient.invalidateQueries({ queryKey: ["seller", "products"] }),
        queryClient.invalidateQueries({ queryKey: ["seller", "analytics"] }),
      ])
      onAdjusted(updated)
      onClose()
    } catch (error) {
      setDenial(denialFrom(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <SellerDialog
      eyebrow={product.sku ? `Inventory · ${product.sku}` : "Inventory adjustment"}
      title="Adjust inventory"
      onClose={onClose}
      busy={busy}
      maxWidth={520}
      footer={
        <>
          <SellerButton variant="ghost" size="sm" onClick={onClose} disabled={busy}>
            Cancel
          </SellerButton>
          <SellerButton size="sm" onClick={() => void save()} disabled={busy}>
            {busy ? "Saving adjustment…" : "Save adjustment"}
          </SellerButton>
        </>
      }
    >
      {denial ? <DenialNotice denial={denial} /> : null}
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 12,
            background: colorTokens.surfaceMuted,
            padding: 12,
            borderRadius: 13,
          }}
        >
          <Boxes size={20} color={colorTokens.seller} />
          <div style={{ minWidth: 0 }}>
            <p style={{ fontSize: 13, fontWeight: 800, color: colorTokens.ink }}>{product.title}</p>
            <p style={{ fontSize: 10, color: colorTokens.mutedText, marginTop: 2 }}>
              Server stock: {inventory.availableQuantity} available · {inventory.reservedQuantity}{" "}
              reserved
            </p>
          </div>
        </div>
        <TextField
          label="Quantity change *"
          placeholder="e.g. 10 or -2"
          value={delta}
          onChange={(event) => setDelta(event.target.value)}
          inputMode="numeric"
          disabled={busy}
          required
        />
        <SelectField
          label="Reason *"
          value={reason}
          onChange={setReason}
          options={INVENTORY_ADJUSTMENT_REASONS.map((entry) => ({
            value: entry,
            label: statusLabel(entry),
          }))}
          emptyLabel="Select a reason"
          disabled={busy}
        />
        <SellerFieldNote>
          Enter a positive number to add stock or a negative number to remove stock. The server
          applies the adjustment atomically, rejects negative available stock and returns the new
          quantities. Inventory changes require active Sell activity and approved seller
          verification.
        </SellerFieldNote>
      </div>
    </SellerDialog>
  )
}

export interface SellerInventoryViewProps {
  readonly session: SessionResponse
  readonly sellerLane?: LaneStatus
  readonly products: readonly Product[]
  readonly inventories?: Readonly<Record<string, Inventory | undefined>>
  readonly loading?: boolean
  readonly inventoryLoading?: boolean
  readonly denial?: DenialCopy
}

export function SellerInventoryView({
  session,
  sellerLane,
  products,
  inventories = {},
  loading = false,
  inventoryLoading = false,
  denial,
}: SellerInventoryViewProps) {
  const { isMobile } = useBreakpoint()
  const access = sellerAccessFrom(session, sellerLane)
  const [adjustingProduct, setAdjustingProduct] = useState<Product | null>(null)
  const [notice, setNotice] = useState<string | undefined>()
  const publishedCount = products.filter((product) => product.status === "PUBLISHED").length
  const draftOrPausedCount = products.filter(
    (product) => product.status === "DRAFT" || product.status === "PAUSED",
  ).length
  const archivedCount = products.filter((product) => product.status === "ARCHIVED").length
  const adjustingInventory = adjustingProduct ? inventories[adjustingProduct.id] : undefined

  return (
    <main style={{ maxWidth: 1080, margin: "0 auto" }}>
      <SellerPageHeader
        eyebrow="Seller inventory"
        title="Inventory"
        description="Review server-returned stock levels and submit quantity adjustments. Stock totals and stock value are not calculated in the browser."
        action={
          <SellerLinkButton to="/earn/sell/products" variant="secondary">
            Products
          </SellerLinkButton>
        }
      />

      <SellerAccessNotice
        access={access}
        purpose="inventory"
        laneLoading={sellerLane === undefined}
      />

      {denial ? <DenialNotice denial={denial} /> : null}
      {notice ? (
        <p role="status" style={{ fontSize: 12, color: colorTokens.success, marginBottom: 12 }}>
          {notice}
        </p>
      ) : null}

      <div
        style={{
          display: "grid",
          gridTemplateColumns: isMobile ? "repeat(2, minmax(0, 1fr))" : "repeat(4, minmax(0, 1fr))",
          gap: 12,
        }}
      >
        <SellerStatTile
          label="Products"
          value={String(products.length)}
          sub="Server-loaded records"
          icon={<Boxes size={18} />}
          tone="seller"
        />
        <SellerStatTile
          label="Published"
          value={String(publishedCount)}
          sub="Product status count"
          icon={<Store size={18} />}
          tone="success"
        />
        <SellerStatTile
          label="Draft or paused"
          value={String(draftOrPausedCount)}
          sub="Product status count"
          icon={<Clock size={18} />}
          tone="attention"
        />
        <SellerStatTile
          label="Archived"
          value={String(archivedCount)}
          sub="Stock locked"
          icon={<Archive size={18} />}
          tone="brand"
        />
      </div>

      <Card style={{ marginTop: 18 }}>
        <SectionHeader
          title="Stock control"
          description="Available and reserved quantities are rendered verbatim from each product's server inventory record"
        />
        {loading && products.length === 0 ? (
          <p role="status" style={{ fontSize: 13, color: colorTokens.gray }}>
            Loading inventory…
          </p>
        ) : products.length === 0 ? (
          <EmptyState
            icon={<Boxes size={22} color={colorTokens.seller} />}
            title="No products to manage yet"
            description="Create a product draft first. Its server inventory record starts at 0 available and can be adjusted once seller verification is approved."
            action={
              <SellerLinkButton to="/earn/sell/products/new" size="sm">
                New listing
              </SellerLinkButton>
            }
          />
        ) : (
          <div style={{ display: "flex", flexDirection: "column" }}>
            {products.map((product, index) => {
              const inventory = inventories[product.id]
              const archived = product.status === "ARCHIVED"
              return (
                <div
                  key={product.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                    padding: "13px 0",
                    borderTop: index === 0 ? "none" : `1px solid ${colorTokens.border}`,
                    flexWrap: isMobile ? "wrap" : "nowrap",
                  }}
                >
                  <SellerMediaSurface
                    title={product.title}
                    hasMedia={product.media.length > 0}
                    height={44}
                    radius={9}
                  />
                  <div style={{ flex: 1, minWidth: isMobile ? 160 : 0 }}>
                    <div
                      style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}
                    >
                      <p style={{ fontSize: 12, fontWeight: 700, color: colorTokens.ink }}>
                        {product.title}
                      </p>
                      <StatusFor value={product.status} />
                    </div>
                    <p style={{ fontSize: 10, color: colorTokens.mutedText, marginTop: 3 }}>
                      {product.sku ? `SKU ${product.sku}` : "No SKU"}
                      {inventory ? ` · Updated ${formatDateTime(inventory.updatedAt)}` : ""}
                    </p>
                  </div>
                  {inventory ? (
                    <>
                      <div style={{ textAlign: "right", minWidth: 108 }}>
                        <p style={{ fontSize: 11, color: colorTokens.gray }}>
                          Available{" "}
                          <strong style={{ color: colorTokens.ink }}>
                            {inventory.availableQuantity}
                          </strong>
                        </p>
                        <p style={{ fontSize: 11, color: colorTokens.gray, marginTop: 2 }}>
                          Reserved{" "}
                          <strong style={{ color: colorTokens.ink }}>
                            {inventory.reservedQuantity}
                          </strong>
                        </p>
                      </div>
                      {inventory.availableQuantity === 0 ? (
                        <Pill tone="danger">Out of stock</Pill>
                      ) : (
                        <Pill tone="success">In stock</Pill>
                      )}
                    </>
                  ) : (
                    <span style={{ fontSize: 11, color: colorTokens.mutedText }}>
                      {inventoryLoading ? "Loading stock…" : "Stock record not loaded"}
                    </span>
                  )}
                  {archived ? (
                    <span style={{ fontSize: 11, color: colorTokens.mutedText }}>
                      Archived stock cannot be changed.
                    </span>
                  ) : inventory ? (
                    <SellerButton
                      size="sm"
                      variant="secondary"
                      onClick={() => setAdjustingProduct(product)}
                      disabled={!access.canInventory}
                      title={
                        access.canInventory
                          ? undefined
                          : "Activate Sell and approve seller verification before adjusting stock."
                      }
                    >
                      Adjust
                    </SellerButton>
                  ) : (
                    <SellerButton size="sm" variant="secondary" disabled>
                      Adjust
                    </SellerButton>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </Card>

      <div style={{ marginTop: 10 }}>
        <SellerFieldNote>
          The server owns stock reservations, commitments and adjustments. This screen does not sum
          units, estimate low-stock thresholds or calculate stock value; each row displays the
          server-returned available and reserved quantities.
        </SellerFieldNote>
      </div>

      {adjustingProduct && adjustingInventory ? (
        <SellerInventoryAdjustDialog
          product={adjustingProduct}
          inventory={adjustingInventory}
          onClose={() => setAdjustingProduct(null)}
          onAdjusted={(updated) => {
            setNotice(
              `Inventory updated for ${adjustingProduct.title}: ${updated.availableQuantity} available, ${updated.reservedQuantity} reserved.`,
            )
          }}
        />
      ) : null}
    </main>
  )
}

function SellerInventoryContainer({ session }: { readonly session: SessionResponse }) {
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
  const mainError = productsQuery.error ?? sellerLaneQuery.error

  return (
    <SellerInventoryView
      session={session}
      sellerLane={sellerLaneQuery.data}
      products={products}
      inventories={inventories}
      loading={productsQuery.isPending}
      inventoryLoading={inventoryLoading}
      denial={mainError ? denialFrom(mainError) : undefined}
    />
  )
}

export function SellerInventoryScreen() {
  return (
    <SellerScreen active="seller-inventory">
      {(session) => <SellerInventoryContainer session={session} />}
    </SellerScreen>
  )
}
