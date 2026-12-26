import { useState } from "react"

import {
  Award,
  Briefcase,
  ClipboardList,
  LogOut,
  ShieldCheck,
  ShoppingCart,
  Store as StoreIcon,
  Truck,
} from "lucide-react"
import type { LucideIcon } from "lucide-react"
import { Link, useNavigate } from "react-router"
import { useQuery, useQueryClient } from "@tanstack/react-query"

import type { SessionResponse } from "@hivorr/api-client"
import {
  Button,
  Card,
  DenialNotice,
  EmptyState,
  InfoNote,
  Pill,
  SectionHeader,
  SelectField,
  StatusFor,
  TextAreaField,
  TextField,
  colorTokens,
  fontTokens,
  formatDate,
  initialsOf,
  statusLabel,
  useBreakpoint,
} from "@hivorr/design"
import {
  ACTIVITIES,
  denialFor,
  type ActivityId,
  type DenialCopy,
  type LaneStatus,
  type Store as StoreModel,
  type StorePickupAddress,
  type TaxonomyRegistry,
} from "@hivorr/shared"

import { apiClient, denialFrom, expectResult } from "@/app/client"
import { useSession } from "@/app/session-context"
import { SellerScreen } from "@/app/shells/seller-shell"

import {
  payoutAccountLabel,
  sellerAccessFrom,
  taxonomyNodeName,
  taxonomyNodesForLevel,
  type SellerActivityEntry,
  type SellerPayoutAccount,
} from "./shared"
import {
  SellerButton,
  SellerDialog,
  SellerFieldNote,
  SellerLinkButton,
  SellerPageHeader,
} from "./ui"

const LANE_LABELS: Readonly<Record<string, string>> = {
  identity: "Identity",
  kyc: "KYC tier",
  business: "Business",
  seller: "Seller lane",
  trade: "Trade lane",
  logistics: "Logistics lane",
}

const ACTIVITY_ICONS: Readonly<Record<ActivityId, LucideIcon>> = {
  "market.buy": ShoppingCart,
  "services.hire": Briefcase,
  "errands.request": ClipboardList,
  "market.sell": StoreIcon,
  "services.offer": Award,
  "logistics.provide": Truck,
}

const ACTIVITY_TONES: Readonly<Record<ActivityId, { color: string; background: string }>> = {
  "market.buy": { color: colorTokens.brand, background: colorTokens.brandTint },
  "services.hire": { color: colorTokens.brand, background: colorTokens.brandTint },
  "errands.request": { color: colorTokens.attention, background: colorTokens.attentionTint },
  "market.sell": { color: colorTokens.seller, background: colorTokens.sellerTint },
  "services.offer": { color: colorTokens.success, background: colorTokens.successTint },
  "logistics.provide": { color: colorTokens.success, background: colorTokens.successTint },
}

export function buildStorePickupAddress(input: {
  readonly addressLine1: string
  readonly addressLine2: string
  readonly city: string
  readonly state: string
  readonly country: string
  readonly postalCode: string
}): { readonly pickupAddress?: StorePickupAddress; readonly error?: string } {
  const addressLine1 = input.addressLine1.trim()
  const addressLine2 = input.addressLine2.trim()
  const city = input.city.trim()
  const state = input.state.trim()
  const country = input.country.trim().toUpperCase()
  const postalCode = input.postalCode.trim()
  if (
    addressLine1.length < 3 ||
    city.length < 1 ||
    state.length < 1 ||
    !/^[A-Z]{2}$/.test(country)
  ) {
    return {
      error: "Enter the store pickup address, city, state and two-letter country code.",
    }
  }
  return {
    pickupAddress: {
      addressLine1,
      ...(addressLine2 ? { addressLine2 } : {}),
      city,
      state,
      country,
      ...(postalCode ? { postalCode } : {}),
    },
  }
}

export function SellerStoreDialog({
  store,
  registry,
  onClose,
  onSaved,
}: {
  readonly store: StoreModel | null
  readonly registry: TaxonomyRegistry
  readonly onClose: () => void
  readonly onSaved: (store: StoreModel) => void
}) {
  const queryClient = useQueryClient()
  const [name, setName] = useState(store?.name ?? "")
  const [description, setDescription] = useState(store?.description ?? "")
  const [categoryId, setCategoryId] = useState(store?.categoryId ?? "")
  const [pickupAddressLine1, setPickupAddressLine1] = useState(
    store?.pickupAddress?.addressLine1 ?? "",
  )
  const [pickupAddressLine2, setPickupAddressLine2] = useState(
    store?.pickupAddress?.addressLine2 ?? "",
  )
  const [pickupCity, setPickupCity] = useState(store?.pickupAddress?.city ?? "")
  const [pickupState, setPickupState] = useState(store?.pickupAddress?.state ?? "")
  const [pickupCountry, setPickupCountry] = useState(store?.pickupAddress?.country ?? "NG")
  const [pickupPostalCode, setPickupPostalCode] = useState(store?.pickupAddress?.postalCode ?? "")
  const [busy, setBusy] = useState(false)
  const [denial, setDenial] = useState<DenialCopy | undefined>()
  const categories = taxonomyNodesForLevel(registry, "category")

  async function save() {
    setDenial(undefined)
    if (name.trim().length < 3) {
      setDenial(denialFor("VALIDATION_FAILED", "Enter a store name of at least 3 characters."))
      return
    }
    const pickup = buildStorePickupAddress({
      addressLine1: pickupAddressLine1,
      addressLine2: pickupAddressLine2,
      city: pickupCity,
      state: pickupState,
      country: pickupCountry,
      postalCode: pickupPostalCode,
    })
    if (!pickup.pickupAddress) {
      setDenial(denialFor("VALIDATION_FAILED", pickup.error ?? "Enter a valid pickup address."))
      return
    }
    const pickupAddress = pickup.pickupAddress
    setBusy(true)
    try {
      let saved: StoreModel
      if (store) {
        saved = expectResult(
          await apiClient.updateStore(
            { id: store.id },
            {
              name: name.trim(),
              description: description.trim() || null,
              categoryId: categoryId || null,
              pickupAddress,
            },
          ),
        ) as unknown as StoreModel
      } else {
        saved = expectResult(
          await apiClient.createStore({
            name: name.trim(),
            ...(description.trim() ? { description: description.trim() } : {}),
            ...(categoryId ? { categoryId } : {}),
            pickupAddress,
          }),
        ) as unknown as StoreModel
      }
      await queryClient.invalidateQueries({ queryKey: ["seller", "store"] })
      onSaved(saved)
      onClose()
    } catch (error) {
      setDenial(denialFrom(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <SellerDialog
      eyebrow={store ? "Seller store" : "New seller store"}
      title={store ? "Edit store profile" : "Create your seller store"}
      onClose={onClose}
      busy={busy}
      maxWidth={560}
      footer={
        <>
          <SellerButton variant="ghost" size="sm" onClick={onClose} disabled={busy}>
            Cancel
          </SellerButton>
          <SellerButton size="sm" onClick={() => void save()} disabled={busy}>
            {busy ? "Saving store…" : store ? "Save store" : "Create store"}
          </SellerButton>
        </>
      }
    >
      {denial ? <DenialNotice denial={denial} /> : null}
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {store?.businessId ? (
          <div
            style={{
              display: "flex",
              gap: 8,
              alignItems: "center",
              flexWrap: "wrap",
              background: colorTokens.sellerTint,
              borderRadius: 12,
              padding: 12,
            }}
          >
            <Pill tone="seller">Business-backed store</Pill>
            <span style={{ fontSize: 11, color: colorTokens.gray, lineHeight: 1.5 }}>
              Linked to your verified business profile. Public storefront views show your store name
              and description only; business registration details stay private.
            </span>
          </div>
        ) : null}
        <TextField
          label="Store name *"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="e.g. Zuri Craft House"
          disabled={busy}
          required
        />
        <TextAreaField
          label="Store description"
          value={description}
          onChange={setDescription}
          rows={4}
          placeholder="Describe what your store sells and how buyers can reach you."
          disabled={busy}
        />
        <SelectField
          label="Store category"
          value={categoryId}
          onChange={setCategoryId}
          options={categories.map((node) => ({ value: node.id, label: node.name }))}
          emptyLabel={categories.length === 0 ? "No active categories configured" : "No category"}
          disabled={busy}
        />
        <TextField
          label="Pickup address *"
          value={pickupAddressLine1}
          onChange={(event) => setPickupAddressLine1(event.target.value)}
          placeholder="e.g. 18 Admiralty Way"
          disabled={busy}
          required
        />
        <TextField
          label="Pickup address line 2"
          value={pickupAddressLine2}
          onChange={(event) => setPickupAddressLine2(event.target.value)}
          placeholder="Suite, landmark or directions (optional)"
          disabled={busy}
        />
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)",
            gap: 12,
          }}
        >
          <TextField
            label="Pickup city *"
            value={pickupCity}
            onChange={(event) => setPickupCity(event.target.value)}
            placeholder="e.g. Lagos"
            disabled={busy}
            required
          />
          <TextField
            label="Pickup state *"
            value={pickupState}
            onChange={(event) => setPickupState(event.target.value)}
            placeholder="e.g. Lagos"
            disabled={busy}
            required
          />
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)",
            gap: 12,
          }}
        >
          <TextField
            label="Pickup country *"
            value={pickupCountry}
            onChange={(event) => setPickupCountry(event.target.value.toUpperCase())}
            placeholder="NG"
            maxLength={2}
            disabled={busy}
            required
          />
          <TextField
            label="Pickup postal code"
            value={pickupPostalCode}
            onChange={(event) => setPickupPostalCode(event.target.value)}
            placeholder="Optional"
            disabled={busy}
          />
        </div>
        <SellerFieldNote>
          Your pickup address is used only to calculate delivery fees. It is never shown on public
          storefront views, receipts or request pools.
        </SellerFieldNote>
        <SellerFieldNote>
          Store profile management requires active Sell activity; the server checks the capability
          on every write. Categories are controlled by Hivorr administrators. Business-backed stores
          require approved business verification and an authorised representative, and legal
          registration details are never shown on public storefront views.
        </SellerFieldNote>
      </div>
    </SellerDialog>
  )
}

export interface SellerProfileViewProps {
  readonly session: SessionResponse
  readonly store: StoreModel | null
  readonly taxonomy: TaxonomyRegistry
  readonly activities: readonly SellerActivityEntry[]
  readonly lanes: readonly LaneStatus[]
  readonly payoutAccounts: readonly SellerPayoutAccount[]
  readonly loading?: boolean
  readonly denial?: DenialCopy
  readonly signingOut?: boolean
  readonly signOutDenial?: DenialCopy
  readonly onDismissSignOutDenial?: () => void
  readonly onSignOut: () => void
}

export function SellerProfileView({
  session,
  store,
  taxonomy,
  activities,
  lanes,
  payoutAccounts,
  loading = false,
  denial,
  signingOut = false,
  signOutDenial,
  onDismissSignOutDenial,
  onSignOut,
}: SellerProfileViewProps) {
  const { isDesktop, isMobile } = useBreakpoint()
  const [storeDialogOpen, setStoreDialogOpen] = useState(false)
  const [storeNotice, setStoreNotice] = useState<string | undefined>()
  const displayName = session.account.displayName?.trim() || session.account.email
  const initials = initialsOf(session.account.displayName, session.account.email)
  const identityLane = lanes.find((lane) => lane.lane === "identity")
  const sellerLane = lanes.find((lane) => lane.lane === "seller")
  const businessLane = lanes.find((lane) => lane.lane === "business")
  const access = sellerAccessFrom(session, sellerLane)
  const hasVerifiedPayout = payoutAccounts.some((account) => account.state === "verified")

  return (
    <main style={{ maxWidth: 1000, margin: "0 auto" }}>
      <SellerPageHeader
        eyebrow="Seller profile"
        title="Profile & account"
        description="Your personal identity stays shared across every Hivorr activity. Store and verification details stay in their approved flows."
        action={
          <SellerLinkButton to="/activities" variant="secondary">
            Switch activities
          </SellerLinkButton>
        }
      />

      {denial ? <DenialNotice denial={denial} /> : null}
      {signOutDenial && onDismissSignOutDenial ? (
        <DenialNotice denial={signOutDenial} onDismiss={onDismissSignOutDenial} />
      ) : null}
      {storeNotice ? (
        <p role="status" style={{ fontSize: 12, color: colorTokens.success, marginBottom: 12 }}>
          {storeNotice}
        </p>
      ) : null}

      <div
        style={{
          display: "grid",
          gridTemplateColumns: isDesktop ? "0.7fr 1.3fr" : "1fr",
          gap: 18,
          alignItems: "start",
        }}
      >
        <Card>
          <div style={{ textAlign: "center" }}>
            <span
              style={{
                width: 72,
                height: 72,
                borderRadius: "50%",
                background: colorTokens.sellerTint,
                color: colorTokens.seller,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                fontFamily: fontTokens.display,
                fontWeight: 800,
                fontSize: 24,
              }}
            >
              {initials}
            </span>
            <h2
              style={{
                fontFamily: fontTokens.display,
                fontSize: 17,
                fontWeight: 800,
                color: colorTokens.ink,
                marginTop: 10,
                overflowWrap: "anywhere",
              }}
            >
              {displayName}
            </h2>
            <p style={{ fontSize: 12, color: colorTokens.gray, marginTop: 3 }}>
              {session.account.email}
            </p>
            <div
              style={{
                marginTop: 10,
                display: "flex",
                justifyContent: "center",
                gap: 6,
                flexWrap: "wrap",
              }}
            >
              <Pill tone="seller">Seller</Pill>
              <Pill tone={identityLane?.state === "APPROVED" ? "success" : "attention"}>
                {identityLane
                  ? `IDENTITY ${statusLabel(identityLane.state).toUpperCase()}`
                  : "IDENTITY STATUS NOT LOADED"}
              </Pill>
              <Pill tone={session.kycTier === "tier_0" ? "attention" : "success"}>
                {statusLabel(session.kycTier).toUpperCase()}
              </Pill>
            </div>
          </div>
        </Card>

        <Card>
          <SectionHeader
            title="Seller store"
            description="Public storefront profile linked to this account"
            action={
              <SellerButton
                size="sm"
                variant="secondary"
                onClick={() => {
                  setStoreNotice(undefined)
                  setStoreDialogOpen(true)
                }}
                disabled={!access.activityActive}
                title={
                  access.activityActive
                    ? undefined
                    : "Activate Sell before creating or managing a store."
                }
              >
                {store ? "Edit store" : "Create store"}
              </SellerButton>
            }
          />
          {!access.activityActive ? (
            <div style={{ marginBottom: 12 }}>
              <SellerFieldNote>
                Store changes are disabled because Sell activity is{" "}
                {access.activityState === "INACTIVE"
                  ? "not active"
                  : access.activityState.toLowerCase()}
                . Activate or review Sell in Activities before creating or editing your store.
              </SellerFieldNote>
            </div>
          ) : null}
          {loading && !store ? (
            <p role="status" style={{ fontSize: 12, color: colorTokens.gray }}>
              Loading seller store…
            </p>
          ) : store ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <h3
                  style={{
                    fontFamily: fontTokens.display,
                    fontSize: 17,
                    fontWeight: 800,
                    color: colorTokens.ink,
                    overflowWrap: "anywhere",
                  }}
                >
                  {store.name}
                </h3>
                <StatusFor value={store.status} />
                {store.businessId ? (
                  <Pill tone="seller">Business-backed</Pill>
                ) : (
                  <Pill tone="neutral">Personal store</Pill>
                )}
              </div>
              <p style={{ fontSize: 12, color: colorTokens.gray, lineHeight: 1.6 }}>
                {store.description?.trim() || "No store description has been added yet."}
              </p>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: isMobile ? "1fr" : "repeat(2, minmax(0, 1fr))",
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
                  <p style={{ fontSize: 10, color: colorTokens.mutedText }}>Store category</p>
                  <p
                    style={{ fontSize: 12, fontWeight: 600, color: colorTokens.ink, marginTop: 4 }}
                  >
                    {taxonomyNodeName(taxonomy, store.categoryId)}
                  </p>
                </div>
                <div
                  style={{
                    background: colorTokens.surfaceMuted,
                    borderRadius: 12,
                    padding: 12,
                  }}
                >
                  <p style={{ fontSize: 10, color: colorTokens.mutedText }}>Business profile</p>
                  {store.businessId ? (
                    <div style={{ marginTop: 4 }}>
                      {businessLane ? (
                        <StatusFor value={businessLane.state} />
                      ) : (
                        <Pill tone="neutral">Verification not loaded</Pill>
                      )}
                    </div>
                  ) : (
                    <p
                      style={{
                        fontSize: 12,
                        fontWeight: 600,
                        color: colorTokens.ink,
                        marginTop: 4,
                      }}
                    >
                      Not business-backed
                    </p>
                  )}
                </div>
              </div>
              <SellerFieldNote>
                Public storefront views show your store name and description only. Business
                registration details stay private and are never exposed here or on public store
                views.
              </SellerFieldNote>
            </div>
          ) : (
            <EmptyState
              icon={<StoreIcon size={22} color={colorTokens.seller} />}
              title="No seller store yet"
              description="Create your store to start drafting products. Store creation requires active Sell activity and remains editable before and after seller approval."
            />
          )}
          <p
            style={{
              fontSize: 11,
              color: colorTokens.mutedText,
              lineHeight: 1.5,
              marginTop: 12,
            }}
          >
            Personal information editing is not available in this release. Account and identity
            changes are handled through the approved identity and verification flows.
          </p>
        </Card>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: isDesktop ? "1fr 1fr" : "1fr",
          gap: 18,
          marginTop: 18,
          alignItems: "start",
        }}
      >
        <Card>
          <SectionHeader title="Store readiness" description="Server-returned states only" />
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
              <span style={{ fontSize: 12, color: colorTokens.gray }}>Sell activity</span>
              <StatusFor value={access.activityState} />
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
              <span style={{ fontSize: 12, color: colorTokens.gray }}>Seller verification</span>
              {sellerLane ? (
                <StatusFor value={sellerLane.state} />
              ) : (
                <Pill tone="neutral">Not loaded</Pill>
              )}
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
              <span style={{ fontSize: 12, color: colorTokens.gray }}>Store profile</span>
              {store ? (
                <StatusFor value={store.status} />
              ) : (
                <Pill tone="attention">Not created</Pill>
              )}
            </div>
            {store?.businessId ? (
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                <span style={{ fontSize: 12, color: colorTokens.gray }}>Business verification</span>
                {businessLane ? (
                  <StatusFor value={businessLane.state} />
                ) : (
                  <Pill tone="neutral">Not loaded</Pill>
                )}
              </div>
            ) : null}
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
              <span style={{ fontSize: 12, color: colorTokens.gray }}>Payout destination</span>
              <Pill tone={hasVerifiedPayout ? "success" : "attention"}>
                {hasVerifiedPayout ? "Verified account present" : "Not verified"}
              </Pill>
            </div>
          </div>
          <div style={{ marginTop: 12 }}>
            <SellerLinkButton to="/verification" size="sm" variant="secondary">
              Open verification
            </SellerLinkButton>
          </div>
        </Card>

        <Card>
          <SectionHeader
            title="Verification lanes"
            action={
              <Link
                to="/verification"
                style={{
                  color: colorTokens.seller,
                  fontSize: 12,
                  fontWeight: 700,
                  textDecoration: "none",
                }}
              >
                Verification centre
              </Link>
            }
          />
          {loading && lanes.length === 0 ? (
            <p role="status" style={{ fontSize: 12, color: colorTokens.gray }}>
              Loading verification status…
            </p>
          ) : lanes.length === 0 ? (
            <p style={{ fontSize: 12, color: colorTokens.gray }}>
              Verification status is not available right now.
            </p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {lanes.map((lane) => (
                <div
                  key={lane.lane}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 10,
                    paddingBottom: 10,
                    borderBottom: `1px solid ${colorTokens.border}`,
                  }}
                >
                  <div>
                    <p style={{ fontSize: 13, fontWeight: 700, color: colorTokens.ink }}>
                      {LANE_LABELS[lane.lane] ?? statusLabel(lane.lane)}
                    </p>
                    <p style={{ fontSize: 11, color: colorTokens.mutedText, marginTop: 2 }}>
                      Updated {formatDate(lane.updatedAt)}
                    </p>
                  </div>
                  <StatusFor value={lane.state} />
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <Card style={{ marginTop: 18 }}>
        <SectionHeader title="Activity identities" />
        {loading && activities.length === 0 ? (
          <p role="status" style={{ fontSize: 12, color: colorTokens.gray }}>
            Loading activities…
          </p>
        ) : activities.length === 0 ? (
          <p style={{ fontSize: 12, color: colorTokens.gray }}>No activity activations loaded.</p>
        ) : (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: isDesktop ? "repeat(3, minmax(0, 1fr))" : "1fr",
              gap: 10,
            }}
          >
            {activities.map((activity) => {
              const definition = ACTIVITIES[activity.id]
              const Icon = ACTIVITY_ICONS[activity.id]
              const tone = ACTIVITY_TONES[activity.id]
              return (
                <div
                  key={activity.id}
                  style={{
                    padding: 13,
                    borderRadius: 13,
                    background: colorTokens.surfaceMuted,
                    display: "flex",
                    gap: 9,
                    alignItems: "center",
                    minWidth: 0,
                  }}
                >
                  <span
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: 10,
                      background: tone.background,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                    }}
                  >
                    <Icon size={16} color={tone.color} />
                  </span>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <p style={{ fontSize: 11, fontWeight: 700, color: colorTokens.ink }}>
                      {definition.label}
                    </p>
                    <p style={{ fontSize: 10, color: colorTokens.mutedText, marginTop: 2 }}>
                      {definition.dashboard}
                    </p>
                  </div>
                  <StatusFor value={activity.state} />
                </div>
              )
            })}
          </div>
        )}
      </Card>

      <Card style={{ marginTop: 18 }}>
        <SectionHeader
          title="Payout accounts"
          action={
            <Link
              to="/wallet"
              style={{
                color: colorTokens.seller,
                fontSize: 12,
                fontWeight: 700,
                textDecoration: "none",
              }}
            >
              Manage wallet
            </Link>
          }
        />
        {payoutAccounts.length === 0 ? (
          <EmptyState
            icon={<StoreIcon size={22} color={colorTokens.seller} />}
            title="No payout account yet"
            description="Add a verified payout account in the shared wallet before withdrawing seller earnings."
            action={
              <SellerLinkButton to="/wallet" size="sm" variant="secondary">
                Open wallet
              </SellerLinkButton>
            }
          />
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {payoutAccounts.map((account) => (
              <div
                key={account.id}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  gap: 10,
                  alignItems: "center",
                  paddingBottom: 10,
                  borderBottom: `1px solid ${colorTokens.border}`,
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <p style={{ fontSize: 13, fontWeight: 700, color: colorTokens.ink }}>
                    {payoutAccountLabel(account)}
                  </p>
                  <p style={{ fontSize: 11, color: colorTokens.mutedText, marginTop: 2 }}>
                    {account.accountName}
                  </p>
                </div>
                <StatusFor value={account.state} />
              </div>
            ))}
          </div>
        )}
      </Card>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: isDesktop ? "1.2fr 0.8fr" : "1fr",
          gap: 18,
          marginTop: 18,
          alignItems: "start",
        }}
      >
        <InfoNote tone="attention" icon={<ShieldCheck size={17} />}>
          Profile and store edits do not bypass seller, identity, business or payout verification
          requirements. Identity, lane and payout changes stay in Verification and the shared
          Wallet.
        </InfoNote>

        <Card>
          <div style={{ display: "flex", gap: 8, alignItems: "flex-start", marginBottom: 12 }}>
            <ShieldCheck size={17} color={colorTokens.seller} />
            <p style={{ fontSize: 11, color: colorTokens.gray, lineHeight: 1.5 }}>
              Signing out ends this browser session. Your account, store and activity records stay
              intact.
            </p>
          </div>
          <Button
            type="button"
            variant="danger"
            onClick={onSignOut}
            disabled={signingOut}
            icon={<LogOut size={15} color={colorTokens.danger} />}
            style={{ width: "100%" }}
          >
            {signingOut ? "Signing out…" : "Sign out"}
          </Button>
        </Card>
      </div>

      {storeDialogOpen ? (
        <SellerStoreDialog
          store={store}
          registry={taxonomy}
          onClose={() => setStoreDialogOpen(false)}
          onSaved={() => setStoreNotice("Store profile saved.")}
        />
      ) : null}
    </main>
  )
}

function SellerProfileContainer({ session }: { readonly session: SessionResponse }) {
  const navigate = useNavigate()
  const sessionState = useSession()
  const [signingOut, setSigningOut] = useState(false)
  const [signOutDenial, setSignOutDenial] = useState<DenialCopy | undefined>()

  const storeQuery = useQuery({
    queryKey: ["seller", "store"],
    queryFn: async () => expectResult(await apiClient.getMyStore()) as unknown as StoreModel | null,
  })
  const taxonomyQuery = useQuery({
    queryKey: ["seller", "taxonomy", "product"],
    queryFn: async () =>
      expectResult(
        await apiClient.listActiveTaxonomy({ taxonomy: "product" }),
      ) as unknown as TaxonomyRegistry,
  })
  const activitiesQuery = useQuery({
    queryKey: ["seller", "activities"],
    queryFn: async () =>
      expectResult(await apiClient.listActivities()) as unknown as readonly SellerActivityEntry[],
  })
  const lanesQuery = useQuery({
    queryKey: ["seller", "lanes"],
    queryFn: async () => {
      const results = await Promise.all([
        expectResult(await apiClient.getVerificationLane({ lane: "identity" })),
        expectResult(await apiClient.getVerificationLane({ lane: "seller" })),
        expectResult(await apiClient.getVerificationLane({ lane: "kyc" })),
        expectResult(await apiClient.getVerificationLane({ lane: "business" })),
      ])
      return results as unknown as readonly LaneStatus[]
    },
  })
  const accountsQuery = useQuery({
    queryKey: ["seller", "payout-accounts"],
    queryFn: async () =>
      expectResult(
        await apiClient.listPayoutAccounts(),
      ) as unknown as readonly SellerPayoutAccount[],
  })

  async function signOut() {
    setSigningOut(true)
    setSignOutDenial(undefined)
    try {
      await expectResult(await apiClient.signOut())
      sessionState.refresh()
      navigate("/login", { replace: true })
    } catch (error) {
      setSignOutDenial(denialFrom(error))
    } finally {
      setSigningOut(false)
    }
  }

  const error =
    storeQuery.error ??
    taxonomyQuery.error ??
    activitiesQuery.error ??
    lanesQuery.error ??
    accountsQuery.error

  return (
    <SellerProfileView
      session={session}
      store={storeQuery.data ?? null}
      taxonomy={taxonomyQuery.data ?? { nodes: [], attributes: [] }}
      activities={activitiesQuery.data ?? []}
      lanes={lanesQuery.data ?? []}
      payoutAccounts={accountsQuery.data ?? []}
      loading={
        storeQuery.isPending ||
        taxonomyQuery.isPending ||
        activitiesQuery.isPending ||
        lanesQuery.isPending ||
        accountsQuery.isPending
      }
      denial={error ? denialFrom(error) : undefined}
      signingOut={signingOut}
      signOutDenial={signOutDenial}
      onDismissSignOutDenial={() => setSignOutDenial(undefined)}
      onSignOut={() => void signOut()}
    />
  )
}

export function SellerProfileScreen() {
  return (
    <SellerScreen active="seller-profile">
      {(session) => <SellerProfileContainer session={session} />}
    </SellerScreen>
  )
}
