import { useState } from "react"

import { ShoppingCart } from "lucide-react"
import { Link } from "react-router"
import { useQuery, useQueryClient } from "@tanstack/react-query"

import {
  Card,
  DenialNotice,
  EmptyState,
  FinancialActionDialog,
  InfoNote,
  LinkButton,
  Pill,
  colorTokens,
  fontTokens,
  moneyLabel,
  statusLabel,
  useBreakpoint,
} from "@hivorr/design"
import type { Cart, CartItem, DenialCopy, PublicStore } from "@hivorr/shared"

import { apiClient, denialFrom, expectResult } from "@/app/client"
import { MarketScreen } from "@/app/shells/market-shell"

import { MarketMediaSurface, MarketQuantityControl } from "./ui"

export interface MarketCartViewProps {
  readonly cart: Cart | null
  readonly storeName?: string
  readonly loading?: boolean
  readonly denial?: DenialCopy
  readonly actionDenial?: DenialCopy
  readonly onDismissActionDenial?: () => void
  readonly busyItemId?: string
  readonly onUpdateQuantity: (item: CartItem, quantity: number) => void
  readonly onRemove: (item: CartItem) => void
}

export function MarketCartView({
  cart,
  storeName,
  loading = false,
  denial,
  actionDenial,
  onDismissActionDenial,
  busyItemId,
  onUpdateQuantity,
  onRemove,
}: MarketCartViewProps) {
  const { isDesktop, isMobile } = useBreakpoint()
  const items = cart?.items ?? []
  const itemLabel = items.length === 1 ? "1 item" : `${items.length} items`

  return (
    <main
      style={{
        maxWidth: 1040,
        margin: "0 auto",
        padding: isMobile ? "22px 16px 90px" : "34px 32px",
      }}
    >
      <div>
        <Pill tone="brand">LOCAL MARKET CART</Pill>
        <h1
          style={{
            fontFamily: fontTokens.display,
            fontWeight: 800,
            fontSize: 26,
            color: colorTokens.ink,
            marginTop: 10,
          }}
        >
          Your cart
        </h1>
        <p style={{ fontSize: 13, color: colorTokens.gray, marginTop: 4 }}>
          {cart && items.length > 0
            ? `${itemLabel} from ${storeName ?? "one local seller"} · ${statusLabel(cart.status)} cart`
            : "Your Local Market cart"}
        </p>
      </div>

      {denial ? (
        <div style={{ marginTop: 16 }}>
          <DenialNotice denial={denial} />
        </div>
      ) : null}
      {actionDenial ? (
        <div style={{ marginTop: 16 }}>
          <DenialNotice denial={actionDenial} onDismiss={onDismissActionDenial} />
        </div>
      ) : null}

      {loading && !cart ? (
        <Card style={{ marginTop: 22 }}>
          <p role="status" style={{ fontSize: 13, color: colorTokens.gray }}>
            Loading your cart…
          </p>
        </Card>
      ) : !cart || items.length === 0 ? (
        <Card style={{ marginTop: 22 }}>
          <EmptyState
            icon={<ShoppingCart size={22} color={colorTokens.brand} />}
            title="Your cart is empty"
            description="Browse Local Market products and add something you need. Cart items and prices are stored by the server."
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
            gridTemplateColumns: isDesktop ? "1.5fr 0.7fr" : "1fr",
            gap: 20,
            marginTop: 22,
            alignItems: "start",
          }}
        >
          <Card>
            <div style={{ display: "flex", flexDirection: "column" }}>
              {items.map((item, index) => {
                const busy = busyItemId === item.id
                return (
                  <div
                    key={item.id}
                    style={{
                      display: "flex",
                      gap: 15,
                      alignItems: "center",
                      paddingTop: index === 0 ? 0 : 16,
                      marginTop: index === 0 ? 0 : 16,
                      borderTop: index === 0 ? "none" : `1px solid ${colorTokens.border}`,
                      flexWrap: isMobile ? "wrap" : "nowrap",
                    }}
                  >
                    <MarketMediaSurface
                      title={item.productTitle}
                      hasMedia={Boolean(item.mediaKey)}
                      height={92}
                      compact
                      radius={14}
                      style={{ width: 92, flexShrink: 0 }}
                    />
                    <div style={{ flex: 1, minWidth: isMobile ? 180 : 0 }}>
                      <p style={{ fontSize: 11, color: colorTokens.mutedText }}>
                        {storeName ?? "Local Market store"}
                      </p>
                      <Link
                        to={`/explore/market/products/${item.productId}`}
                        style={{
                          display: "block",
                          fontSize: 15,
                          fontWeight: 800,
                          color: colorTokens.ink,
                          marginTop: 4,
                          textDecoration: "none",
                        }}
                      >
                        {item.productTitle}
                      </Link>
                      <p style={{ fontSize: 11, color: colorTokens.gray, marginTop: 3 }}>
                        {moneyLabel(item.unitPriceAmount, item.currency)} each
                      </p>
                      <div style={{ marginTop: 11 }}>
                        <MarketQuantityControl
                          quantity={item.quantity}
                          label={item.productTitle}
                          disabled={busy}
                          onChange={(quantity) => onUpdateQuantity(item, quantity)}
                        />
                      </div>
                    </div>
                    <div style={{ textAlign: "right", flexShrink: 0 }}>
                      <p
                        style={{
                          fontFamily: fontTokens.display,
                          fontWeight: 800,
                          color: colorTokens.ink,
                          fontSize: 14,
                        }}
                      >
                        {moneyLabel(item.lineSubtotalAmount, item.currency)}
                      </p>
                      <button
                        type="button"
                        aria-label={`Remove ${item.productTitle} from cart`}
                        disabled={busy}
                        onClick={() => onRemove(item)}
                        style={{
                          color: colorTokens.danger,
                          fontSize: 11,
                          fontWeight: 700,
                          marginTop: 12,
                          background: "transparent",
                          border: 0,
                          cursor: busy ? "not-allowed" : "pointer",
                          opacity: busy ? 0.6 : 1,
                        }}
                      >
                        {busy ? "Updating…" : "Remove"}
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          </Card>

          <Card>
            <h2
              style={{
                fontFamily: fontTokens.display,
                fontSize: 16,
                fontWeight: 800,
                color: colorTokens.ink,
              }}
            >
              Order summary
            </h2>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: 12,
                marginTop: 14,
                fontSize: 12,
                color: colorTokens.gray,
              }}
            >
              <span>Subtotal</span>
              <strong style={{ color: colorTokens.ink }}>
                {moneyLabel(cart.itemSubtotal, cart.currency)}
              </strong>
            </div>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: 12,
                marginTop: 12,
                fontSize: 12,
                color: colorTokens.gray,
              }}
            >
              <span>Delivery estimate</span>
              <strong style={{ color: colorTokens.ink, textAlign: "right" }}>
                Calculated at checkout
              </strong>
            </div>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: 12,
                marginTop: 12,
                fontSize: 12,
                color: colorTokens.gray,
              }}
            >
              <span>Buyer payment</span>
              <strong style={{ color: colorTokens.ink, textAlign: "right" }}>
                Confirmed by server
              </strong>
            </div>
            <div
              style={{
                borderTop: `1px solid ${colorTokens.border}`,
                marginTop: 16,
                paddingTop: 16,
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 12,
              }}
            >
              <span style={{ fontWeight: 800, color: colorTokens.ink }}>Items total</span>
              <span style={{ fontSize: 18, fontWeight: 800, color: colorTokens.brand }}>
                {moneyLabel(cart.itemSubtotal, cart.currency)}
              </span>
            </div>
            <div style={{ marginTop: 18 }}>
              <LinkButton to="/explore/market/checkout" size="lg">
                Continue to checkout
              </LinkButton>
            </div>
            <Link
              to="/explore/market"
              style={{
                display: "block",
                textAlign: "center",
                marginTop: 12,
                color: colorTokens.brand,
                fontSize: 12,
                fontWeight: 700,
                textDecoration: "none",
              }}
            >
              Keep shopping
            </Link>
            <div style={{ marginTop: 14 }}>
              <InfoNote tone="brand" title="Server-priced cart">
                Prices, line subtotals and the item subtotal are returned by the server. The
                delivery fee and final buyer payment are calculated by Hivorr at checkout.
              </InfoNote>
            </div>
          </Card>
        </div>
      )}
    </main>
  )
}

function MarketCartContainer() {
  const queryClient = useQueryClient()
  const [actionDenial, setActionDenial] = useState<DenialCopy | undefined>()
  const [busyItemId, setBusyItemId] = useState<string | undefined>()
  const [itemToRemove, setItemToRemove] = useState<CartItem | undefined>()
  const [removeDenial, setRemoveDenial] = useState<DenialCopy | undefined>()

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

  async function updateQuantity(item: CartItem, quantity: number) {
    setBusyItemId(item.id)
    setActionDenial(undefined)
    try {
      const next = expectResult(await apiClient.updateCartItem({ itemId: item.id }, { quantity }))
      queryClient.setQueryData(["market", "cart"], next)
      void queryClient.invalidateQueries({ queryKey: ["market", "cart"] })
    } catch (error) {
      setActionDenial(denialFrom(error))
    } finally {
      setBusyItemId(undefined)
    }
  }

  async function confirmRemove() {
    if (!itemToRemove) return
    setBusyItemId(itemToRemove.id)
    setRemoveDenial(undefined)
    try {
      const next = expectResult(await apiClient.removeCartItem({ itemId: itemToRemove.id }))
      queryClient.setQueryData(["market", "cart"], next)
      void queryClient.invalidateQueries({ queryKey: ["market", "cart"] })
      setItemToRemove(undefined)
    } catch (error) {
      setRemoveDenial(denialFrom(error))
    } finally {
      setBusyItemId(undefined)
    }
  }

  return (
    <>
      <MarketCartView
        cart={cart}
        storeName={storeQuery.data?.name}
        loading={cartQuery.isPending}
        denial={cartQuery.error ? denialFrom(cartQuery.error) : undefined}
        actionDenial={actionDenial}
        onDismissActionDenial={() => setActionDenial(undefined)}
        busyItemId={busyItemId}
        onUpdateQuantity={(item, quantity) => void updateQuantity(item, quantity)}
        onRemove={(item) => {
          setRemoveDenial(undefined)
          setItemToRemove(item)
        }}
      />
      {itemToRemove ? (
        <FinancialActionDialog
          eyebrow="Cart item"
          title={`Remove ${itemToRemove.productTitle}?`}
          summary={
            <p style={{ fontSize: 13, color: colorTokens.gray, lineHeight: 1.6 }}>
              The server will remove this line from your active cart and recalculate the cart
              subtotal.
            </p>
          }
          confirmLabel="Remove item"
          busyLabel="Removing…"
          busy={busyItemId === itemToRemove.id}
          denial={removeDenial}
          onConfirm={() => void confirmRemove()}
          onClose={() => {
            if (busyItemId === itemToRemove.id) return
            setItemToRemove(undefined)
            setRemoveDenial(undefined)
          }}
        />
      ) : null}
    </>
  )
}

export function MarketCartScreen() {
  return <MarketScreen active="market-cart">{() => <MarketCartContainer />}</MarketScreen>
}
