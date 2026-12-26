import { useRef, useState } from "react"

import { Lock, ShoppingCart, Truck, Wallet } from "lucide-react"
import { useNavigate } from "react-router"
import { useQuery, useQueryClient } from "@tanstack/react-query"

import {
  Button,
  Card,
  DenialNotice,
  EmptyState,
  FinancialActionDialog,
  InfoNote,
  LinkButton,
  Pill,
  TextField,
  colorTokens,
  fontTokens,
  moneyLabel,
  useBreakpoint,
} from "@hivorr/design"
import type {
  Cart,
  CheckoutSummary,
  DenialCopy,
  OrderDetail,
  PostalAddress,
  PublicStore,
} from "@hivorr/shared"

import { apiClient, denialFrom, expectResult } from "@/app/client"
import { MarketScreen } from "@/app/shells/market-shell"

import { MarketBackLink, MarketMediaSurface } from "./ui"

export interface MarketAddressFormState {
  readonly recipientName: string
  readonly phone: string
  readonly addressLine1: string
  readonly addressLine2: string
  readonly city: string
  readonly state: string
  readonly country: string
  readonly postalCode: string
}

export const EMPTY_MARKET_ADDRESS: MarketAddressFormState = {
  recipientName: "",
  phone: "",
  addressLine1: "",
  addressLine2: "",
  city: "",
  state: "",
  country: "",
  postalCode: "",
}

const ADDRESS_DENIAL: DenialCopy = {
  title: "Delivery details need attention",
  explanation:
    "Enter the recipient's full name, phone number, delivery address, city, state and a two-letter country code such as NG.",
}

function buildDeliveryAddress(form: MarketAddressFormState): PostalAddress | undefined {
  const recipientName = form.recipientName.trim()
  const phone = form.phone.trim()
  const addressLine1 = form.addressLine1.trim()
  const city = form.city.trim()
  const state = form.state.trim()
  const country = form.country.trim().toUpperCase()
  if (
    recipientName.length === 0 ||
    phone.length === 0 ||
    addressLine1.length === 0 ||
    city.length === 0 ||
    state.length === 0 ||
    !/^[A-Z]{2}$/.test(country)
  ) {
    return undefined
  }
  const addressLine2 = form.addressLine2.trim()
  const postalCode = form.postalCode.trim()
  return {
    recipientName,
    phone,
    addressLine1,
    ...(addressLine2 ? { addressLine2 } : {}),
    city,
    state,
    country,
    ...(postalCode ? { postalCode } : {}),
  }
}

export interface MarketCheckoutViewProps {
  readonly cart: Cart | null
  readonly storeName?: string
  readonly loading?: boolean
  readonly denial?: DenialCopy
  readonly address: MarketAddressFormState
  readonly onAddressChange: (field: keyof MarketAddressFormState, value: string) => void
  readonly summary: CheckoutSummary | null
  readonly summaryLoading?: boolean
  readonly summaryDenial?: DenialCopy
  readonly onRequestSummary: () => void
  readonly placing?: boolean
  readonly placeDenial?: DenialCopy
  readonly confirmOpen?: boolean
  readonly onOpenConfirm?: () => void
  readonly onCloseConfirm?: () => void
  readonly onConfirmPlace?: () => void
}

function StepNumber({ value }: { readonly value: string }) {
  return (
    <span
      style={{
        width: 30,
        height: 30,
        borderRadius: 9,
        background: colorTokens.brandTint,
        color: colorTokens.brand,
        fontSize: 12,
        fontWeight: 800,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
      }}
    >
      {value}
    </span>
  )
}

export function MarketCheckoutView({
  cart,
  storeName,
  loading = false,
  denial,
  address,
  onAddressChange,
  summary,
  summaryLoading = false,
  summaryDenial,
  onRequestSummary,
  placing = false,
  placeDenial,
  confirmOpen = false,
  onOpenConfirm,
  onCloseConfirm,
  onConfirmPlace,
}: MarketCheckoutViewProps) {
  const { isDesktop, isMobile } = useBreakpoint()
  const items = summary?.items ?? cart?.items ?? []

  return (
    <main
      style={{
        maxWidth: 1040,
        margin: "0 auto",
        padding: isMobile ? "20px 16px 90px" : "32px",
      }}
    >
      <MarketBackLink to="/explore/market/cart">Back to cart</MarketBackLink>
      <div>
        <Pill tone="brand">LOCAL MARKET CHECKOUT</Pill>
        <h1
          style={{
            fontFamily: fontTokens.display,
            fontSize: 26,
            fontWeight: 800,
            color: colorTokens.ink,
            marginTop: 10,
          }}
        >
          Checkout
        </h1>
        <p style={{ fontSize: 13, color: colorTokens.gray, marginTop: 4 }}>
          Enter your delivery address, review the server-calculated totals, then place your order.
        </p>
      </div>

      {denial ? (
        <div style={{ marginTop: 16 }}>
          <DenialNotice denial={denial} />
        </div>
      ) : null}

      {loading && !cart ? (
        <Card style={{ marginTop: 20 }}>
          <p role="status" style={{ fontSize: 13, color: colorTokens.gray }}>
            Loading your cart for checkout…
          </p>
        </Card>
      ) : !cart || cart.items.length === 0 ? (
        <Card style={{ marginTop: 20 }}>
          <EmptyState
            icon={<ShoppingCart size={22} color={colorTokens.brand} />}
            title="Your cart is empty"
            description="Add products to your cart before checking out. The server keeps your cart and prices."
            action={
              <LinkButton to="/explore/market/browse" size="sm">
                Browse products
              </LinkButton>
            }
          />
        </Card>
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: isDesktop ? "1.35fr 0.65fr" : "1fr",
            gap: 20,
            marginTop: 20,
            alignItems: "start",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <Card>
              <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 17 }}>
                <StepNumber value="1" />
                <h2
                  style={{
                    fontFamily: fontTokens.display,
                    fontSize: 15,
                    fontWeight: 800,
                    color: colorTokens.ink,
                  }}
                >
                  Delivery details
                </h2>
              </div>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr",
                  gap: 12,
                }}
              >
                <TextField
                  label="Full name *"
                  name="recipientName"
                  autoComplete="name"
                  placeholder="Who should receive the order?"
                  value={address.recipientName}
                  onChange={(event) => onAddressChange("recipientName", event.target.value)}
                />
                <TextField
                  label="Phone number *"
                  name="phone"
                  type="tel"
                  autoComplete="tel"
                  placeholder="Contact number for delivery"
                  value={address.phone}
                  onChange={(event) => onAddressChange("phone", event.target.value)}
                />
                <div style={{ gridColumn: isMobile ? "auto" : "1 / -1" }}>
                  <TextField
                    label="Delivery address *"
                    name="addressLine1"
                    autoComplete="address-line1"
                    placeholder="Street address"
                    value={address.addressLine1}
                    onChange={(event) => onAddressChange("addressLine1", event.target.value)}
                  />
                </div>
                <div style={{ gridColumn: isMobile ? "auto" : "1 / -1" }}>
                  <TextField
                    label="Address line 2"
                    name="addressLine2"
                    autoComplete="address-line2"
                    placeholder="Apartment, landmark or delivery note (optional)"
                    value={address.addressLine2}
                    onChange={(event) => onAddressChange("addressLine2", event.target.value)}
                  />
                </div>
                <TextField
                  label="City *"
                  name="city"
                  autoComplete="address-level2"
                  placeholder="City"
                  value={address.city}
                  onChange={(event) => onAddressChange("city", event.target.value)}
                />
                <TextField
                  label="State *"
                  name="state"
                  autoComplete="address-level1"
                  placeholder="State or region"
                  value={address.state}
                  onChange={(event) => onAddressChange("state", event.target.value)}
                />
                <TextField
                  label="Country (2-letter code) *"
                  name="country"
                  autoComplete="country"
                  placeholder="NG"
                  value={address.country}
                  onChange={(event) => onAddressChange("country", event.target.value)}
                />
                <TextField
                  label="Postal code"
                  name="postalCode"
                  autoComplete="postal-code"
                  placeholder="Optional"
                  value={address.postalCode}
                  onChange={(event) => onAddressChange("postalCode", event.target.value)}
                />
              </div>
              <div style={{ marginTop: 16, display: "flex", gap: 10, flexWrap: "wrap" }}>
                <Button
                  type="button"
                  onClick={onRequestSummary}
                  disabled={summaryLoading || placing}
                  icon={<Truck size={15} color={colorTokens.surface} />}
                >
                  {summaryLoading ? "Calculating delivery…" : "Calculate delivery and review order"}
                </Button>
              </div>
              {summaryDenial ? (
                <div style={{ marginTop: 14 }}>
                  <DenialNotice denial={summaryDenial} />
                </div>
              ) : null}
              <p
                style={{
                  fontSize: 11,
                  color: colorTokens.mutedText,
                  lineHeight: 1.55,
                  marginTop: 12,
                }}
              >
                The delivery address is used only for this order and is returned only to order
                participants. Avoid adding sensitive notes to address fields.
              </p>
            </Card>

            <Card>
              <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 13 }}>
                <StepNumber value="2" />
                <h2
                  style={{
                    fontFamily: fontTokens.display,
                    fontSize: 15,
                    fontWeight: 800,
                    color: colorTokens.ink,
                  }}
                >
                  Delivery fee
                </h2>
              </div>
              {summary ? (
                <div>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      gap: 12,
                      fontSize: 12,
                      color: colorTokens.gray,
                    }}
                  >
                    <span>Item subtotal</span>
                    <strong style={{ color: colorTokens.ink }}>
                      {moneyLabel(summary.itemSubtotal, summary.currency)}
                    </strong>
                  </div>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      gap: 12,
                      fontSize: 12,
                      color: colorTokens.gray,
                      marginTop: 10,
                    }}
                  >
                    <span>Delivery fee</span>
                    <strong style={{ color: colorTokens.ink }}>
                      {moneyLabel(summary.deliveryFee, summary.currency)}
                    </strong>
                  </div>
                  <p
                    style={{
                      fontSize: 11,
                      color: colorTokens.mutedText,
                      lineHeight: 1.55,
                      marginTop: 10,
                    }}
                  >
                    Calculated by the server from your delivery address, the store location and the
                    effective-dated delivery fee configuration.
                  </p>
                </div>
              ) : (
                <InfoNote tone="brand" icon={<Truck size={16} />}>
                  Enter your delivery address and calculate delivery to see the server-quoted item
                  subtotal, delivery fee and buyer payment.
                </InfoNote>
              )}
            </Card>

            <Card>
              <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 13 }}>
                <StepNumber value="3" />
                <h2
                  style={{
                    fontFamily: fontTokens.display,
                    fontSize: 15,
                    fontWeight: 800,
                    color: colorTokens.ink,
                  }}
                >
                  Payment
                </h2>
              </div>
              <div
                style={{
                  padding: 14,
                  borderRadius: 13,
                  border: `1.5px solid ${colorTokens.brand}`,
                  background: colorTokens.brandTint,
                  display: "flex",
                  alignItems: "center",
                  gap: 11,
                }}
              >
                <Wallet size={18} color={colorTokens.brand} />
                <div>
                  <p style={{ fontSize: 13, fontWeight: 700, color: colorTokens.ink }}>
                    Hivorr Wallet
                  </p>
                  <p style={{ fontSize: 11, color: colorTokens.gray, marginTop: 2 }}>
                    No card details are collected. Buyer payment is funded from your shared Hivorr
                    wallet after the order is placed.
                  </p>
                </div>
              </div>
              {summary ? (
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    gap: 12,
                    fontSize: 12,
                    color: colorTokens.gray,
                    marginTop: 14,
                  }}
                >
                  <span>Buyer payment</span>
                  <strong style={{ color: colorTokens.brand, fontSize: 15 }}>
                    {moneyLabel(summary.buyerPayment, summary.currency)}
                  </strong>
                </div>
              ) : null}
            </Card>
          </div>

          <Card>
            <h2
              style={{
                fontFamily: fontTokens.display,
                fontSize: 15,
                fontWeight: 800,
                color: colorTokens.ink,
              }}
            >
              Review order
            </h2>
            <p style={{ fontSize: 11, color: colorTokens.mutedText, marginTop: 3 }}>
              {storeName ?? "Local Market store"} · values from the server
            </p>
            <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 14 }}>
              {items.map((item) => (
                <div key={item.id} style={{ display: "flex", gap: 10, alignItems: "center" }}>
                  <MarketMediaSurface
                    title={item.productTitle}
                    hasMedia={Boolean(item.mediaKey)}
                    height={54}
                    compact
                    radius={10}
                    style={{ width: 54, flexShrink: 0 }}
                  />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ fontSize: 12, fontWeight: 700, color: colorTokens.ink }}>
                      {item.productTitle}
                    </p>
                    <p style={{ fontSize: 11, color: colorTokens.mutedText, marginTop: 3 }}>
                      Qty {item.quantity} · {moneyLabel(item.lineSubtotalAmount, item.currency)}
                    </p>
                  </div>
                </div>
              ))}
            </div>

            {summary ? (
              <div
                style={{
                  borderTop: `1px solid ${colorTokens.border}`,
                  marginTop: 16,
                  paddingTop: 14,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: 12,
                    color: colorTokens.gray,
                  }}
                >
                  <span>Item subtotal</span>
                  <strong style={{ color: colorTokens.ink }}>
                    {moneyLabel(summary.itemSubtotal, summary.currency)}
                  </strong>
                </div>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: 12,
                    color: colorTokens.gray,
                    marginTop: 8,
                  }}
                >
                  <span>Delivery fee</span>
                  <strong style={{ color: colorTokens.ink }}>
                    {moneyLabel(summary.deliveryFee, summary.currency)}
                  </strong>
                </div>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 12,
                    borderTop: `1px solid ${colorTokens.border}`,
                    marginTop: 12,
                    paddingTop: 12,
                  }}
                >
                  <strong style={{ color: colorTokens.ink }}>Total</strong>
                  <strong style={{ color: colorTokens.brand, fontSize: 18 }}>
                    {moneyLabel(summary.buyerPayment, summary.currency)}
                  </strong>
                </div>
                <div style={{ marginTop: 18 }}>
                  <Button
                    type="button"
                    size="lg"
                    onClick={onOpenConfirm}
                    disabled={placing}
                    icon={<Lock size={14} color={colorTokens.surface} />}
                  >
                    {placing ? "Placing order…" : "Place order"}
                  </Button>
                </div>
                <p
                  style={{
                    fontSize: 10,
                    color: colorTokens.mutedText,
                    lineHeight: 1.5,
                    textAlign: "center",
                    marginTop: 10,
                  }}
                >
                  Placing an order sends an idempotent request. Order totals and stock are validated
                  by the server again before the order is created.
                </p>
              </div>
            ) : (
              <div style={{ marginTop: 16 }}>
                <InfoNote tone="attention" title="Calculate delivery first">
                  Enter your delivery address and select “Calculate delivery and review order” to
                  receive the server-quoted totals before placing the order.
                </InfoNote>
              </div>
            )}
          </Card>
        </div>
      )}

      {confirmOpen && summary ? (
        <FinancialActionDialog
          eyebrow="Place Local Market order"
          title="Place this order?"
          summary={
            <div>
              <p style={{ fontSize: 13, color: colorTokens.gray, lineHeight: 1.6 }}>
                The server will validate stock and create your order for{" "}
                {storeName ?? "this Local Market store"}.
              </p>
              <div
                style={{
                  background: colorTokens.surfaceMuted,
                  borderRadius: 12,
                  padding: 13,
                  marginTop: 12,
                }}
              >
                <p style={{ fontSize: 11, color: colorTokens.mutedText }}>Item subtotal</p>
                <p style={{ fontSize: 13, fontWeight: 700, color: colorTokens.ink, marginTop: 2 }}>
                  {moneyLabel(summary.itemSubtotal, summary.currency)}
                </p>
                <p style={{ fontSize: 11, color: colorTokens.mutedText, marginTop: 8 }}>
                  Delivery fee
                </p>
                <p style={{ fontSize: 13, fontWeight: 700, color: colorTokens.ink, marginTop: 2 }}>
                  {moneyLabel(summary.deliveryFee, summary.currency)}
                </p>
                <p style={{ fontSize: 11, color: colorTokens.mutedText, marginTop: 8 }}>
                  Buyer payment
                </p>
                <p
                  style={{ fontSize: 17, fontWeight: 800, color: colorTokens.brand, marginTop: 2 }}
                >
                  {moneyLabel(summary.buyerPayment, summary.currency)}
                </p>
              </div>
              <p
                style={{
                  fontSize: 11,
                  color: colorTokens.mutedText,
                  marginTop: 10,
                  lineHeight: 1.5,
                }}
              >
                Placing the order sends an idempotent request to the server. The order will be
                created awaiting payment, and you can fund it with your shared Hivorr wallet from
                the order screen.
              </p>
            </div>
          }
          confirmLabel="Place order"
          busyLabel="Placing order…"
          busy={placing}
          denial={placeDenial}
          onConfirm={() => onConfirmPlace?.()}
          onClose={() => onCloseConfirm?.()}
        />
      ) : null}
    </main>
  )
}

function MarketCheckoutContainer() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [address, setAddress] = useState<MarketAddressFormState>(EMPTY_MARKET_ADDRESS)
  const [summary, setSummary] = useState<CheckoutSummary | null>(null)
  const [summaryLoading, setSummaryLoading] = useState(false)
  const [summaryDenial, setSummaryDenial] = useState<DenialCopy | undefined>()
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [placing, setPlacing] = useState(false)
  const [placeDenial, setPlaceDenial] = useState<DenialCopy | undefined>()
  const idempotencyKey = useRef<string | null>(null)

  const cartQuery = useQuery({
    queryKey: ["market", "cart"],
    queryFn: async () => expectResult(await apiClient.getMyCart()) as unknown as Cart | null,
  })
  const cart = cartQuery.data ?? null
  const storeQuery = useQuery({
    queryKey: ["market", "store", cart?.storeId ?? ""],
    enabled: Boolean(cart?.storeId),
    queryFn: async () =>
      expectResult(
        await apiClient.getPublicStore({ id: cart?.storeId ?? "" }),
      ) as unknown as PublicStore,
  })

  function changeAddress(field: keyof MarketAddressFormState, value: string) {
    setAddress((current) => ({ ...current, [field]: value }))
    setSummary(null)
    setSummaryDenial(undefined)
    setPlaceDenial(undefined)
    idempotencyKey.current = null
  }

  async function requestSummary() {
    const deliveryAddress = buildDeliveryAddress(address)
    if (!deliveryAddress) {
      setSummary(null)
      setSummaryDenial(ADDRESS_DENIAL)
      return
    }
    setSummaryLoading(true)
    setSummaryDenial(undefined)
    setPlaceDenial(undefined)
    try {
      const result = expectResult(
        await apiClient.checkoutSummary({ deliveryAddress }),
      ) as unknown as CheckoutSummary
      setSummary(result)
      idempotencyKey.current = null
    } catch (error) {
      setSummary(null)
      setSummaryDenial(denialFrom(error))
    } finally {
      setSummaryLoading(false)
    }
  }

  async function placeOrder() {
    const deliveryAddress = buildDeliveryAddress(address)
    if (!deliveryAddress || !summary) {
      setConfirmOpen(false)
      setSummaryDenial(ADDRESS_DENIAL)
      return
    }
    setPlacing(true)
    setPlaceDenial(undefined)
    try {
      const key = idempotencyKey.current ?? crypto.randomUUID()
      idempotencyKey.current = key
      const order = expectResult(
        await apiClient.placeOrder({ deliveryAddress }, { "Idempotency-Key": key }),
      ) as unknown as OrderDetail
      idempotencyKey.current = null
      setConfirmOpen(false)
      void queryClient.invalidateQueries({ queryKey: ["market", "cart"] })
      void queryClient.invalidateQueries({ queryKey: ["market", "orders"] })
      navigate(`/explore/market/orders/${order.id}/confirmation`, { replace: true })
    } catch (error) {
      setPlaceDenial(denialFrom(error))
    } finally {
      setPlacing(false)
    }
  }

  return (
    <MarketCheckoutView
      cart={cart}
      storeName={storeQuery.data?.name}
      loading={cartQuery.isPending}
      denial={cartQuery.error ? denialFrom(cartQuery.error) : undefined}
      address={address}
      onAddressChange={changeAddress}
      summary={summary}
      summaryLoading={summaryLoading}
      summaryDenial={summaryDenial}
      onRequestSummary={() => void requestSummary()}
      placing={placing}
      placeDenial={placeDenial}
      confirmOpen={confirmOpen}
      onOpenConfirm={() => {
        if (!summary) return
        setPlaceDenial(undefined)
        setConfirmOpen(true)
      }}
      onCloseConfirm={() => {
        if (placing) return
        setConfirmOpen(false)
        setPlaceDenial(undefined)
      }}
      onConfirmPlace={() => void placeOrder()}
    />
  )
}

export function MarketCheckoutScreen() {
  return <MarketScreen active="market-checkout">{() => <MarketCheckoutContainer />}</MarketScreen>
}
