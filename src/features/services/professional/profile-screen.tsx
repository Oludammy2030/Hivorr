import { useState } from "react"

import { useNavigate } from "react-router"
import { useQuery, useQueryClient } from "@tanstack/react-query"

import type { SessionResponse } from "@hivorr/api-client"
import { useSession } from "@hivorr/app-shell"
import { Pill, colorTokens, fontTokens, gradientTokens, shadowTokens } from "@hivorr/design"
import {
  PORTFOLIO_MEDIA_CONTENT_TYPES,
  PORTFOLIO_MEDIA_MAX_BYTES,
  type LaneStatus,
  type PortfolioItem,
  type PortfolioMediaContentType,
  type ServiceListing,
} from "@hivorr/shared"

import { denialFrom } from "@hivorr/app-shell"
import { denialFor, type DenialCopy } from "@hivorr/shared"
import { apiClient } from "@hivorr/app-shell"
import { expectResult } from "@hivorr/app-shell"
import {
  DenialNotice,
  LinkButton,
  PageHeader,
  StatusFor,
  initialsOf,
  statusLabel,
  useBreakpoint,
} from "@hivorr/design"
import { ProListingsPanel, type ListingAction, type PendingListingAction } from "./listings-panel"
import {
  ProPortfolioPanel,
  type PendingPortfolioAction,
  type PortfolioAction,
} from "./portfolio-panel"
import {
  ProProfileOverview,
  type ProActivityEntry,
  type ProPayoutAccount,
} from "./profile-overview"
import { ProfessionalScreen } from "../../../app/shells/professional-shell"
import { ProTabs } from "./ui"

type ProfileTab = "profile" | "listings" | "portfolio"

const TABS: readonly { readonly value: ProfileTab; readonly label: string }[] = [
  { value: "profile", label: "Profile" },
  { value: "listings", label: "Service listings" },
  { value: "portfolio", label: "Portfolio" },
]

interface TaxonomyNode {
  readonly id: string
  readonly taxonomy: string
  readonly level: string
  readonly name: string
  readonly isActive: boolean
}

function ProProfileContainer({ session }: { readonly session: SessionResponse }) {
  const navigate = useNavigate()
  const sessionState = useSession()
  const queryClient = useQueryClient()
  const { isMobile } = useBreakpoint()
  const [tab, setTab] = useState<ProfileTab>("profile")
  const [signingOut, setSigningOut] = useState(false)
  const [signOutDenial, setSignOutDenial] = useState<DenialCopy | undefined>()

  const activitiesQuery = useQuery({
    queryKey: ["pro", "activities"],
    queryFn: async () =>
      expectResult(await apiClient.listActivities()) as unknown as readonly ProActivityEntry[],
  })
  const lanesQuery = useQuery({
    queryKey: ["pro", "lanes"],
    queryFn: async () => {
      const results = await Promise.all([
        expectResult(await apiClient.getVerificationLane({ lane: "identity" })),
        expectResult(await apiClient.getVerificationLane({ lane: "trade" })),
        expectResult(await apiClient.getVerificationLane({ lane: "kyc" })),
      ])
      return results as unknown as readonly LaneStatus[]
    },
  })
  const accountsQuery = useQuery({
    queryKey: ["pro", "payout-accounts"],
    queryFn: async () =>
      expectResult(await apiClient.listPayoutAccounts()) as unknown as readonly ProPayoutAccount[],
  })
  const listingsQuery = useQuery({
    queryKey: ["pro", "listings"],
    queryFn: async () =>
      expectResult(await apiClient.listMyServiceListings()) as unknown as readonly ServiceListing[],
  })
  const portfolioQuery = useQuery({
    queryKey: ["pro", "portfolio"],
    queryFn: async () =>
      expectResult(await apiClient.listMyPortfolioItems()) as unknown as readonly PortfolioItem[],
  })
  const taxonomyQuery = useQuery({
    queryKey: ["pro", "taxonomy", "profession"],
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

  const [listingFormOpen, setListingFormOpen] = useState(false)
  const [listingEditingId, setListingEditingId] = useState<string | undefined>()
  const [listingTitle, setListingTitle] = useState("")
  const [listingDescription, setListingDescription] = useState("")
  const [listingProfessionId, setListingProfessionId] = useState("")
  const [listingSkills, setListingSkills] = useState("")
  const [listingRateAmount, setListingRateAmount] = useState("")
  const [listingBusy, setListingBusy] = useState(false)
  const [listingFormDenial, setListingFormDenial] = useState<DenialCopy | undefined>()
  const [listingNotice, setListingNotice] = useState<string | undefined>()
  const [pendingListingAction, setPendingListingAction] = useState<
    PendingListingAction | undefined
  >()
  const [listingActionDenial, setListingActionDenial] = useState<DenialCopy | undefined>()
  const [listingActionBusy, setListingActionBusy] = useState(false)

  const [portfolioFormOpen, setPortfolioFormOpen] = useState(false)
  const [portfolioEditingId, setPortfolioEditingId] = useState<string | undefined>()
  const [portfolioTitle, setPortfolioTitle] = useState("")
  const [portfolioDescription, setPortfolioDescription] = useState("")
  const [portfolioProfessionId, setPortfolioProfessionId] = useState("")
  const [portfolioMediaKey, setPortfolioMediaKey] = useState<string | null>(null)
  const [portfolioFile, setPortfolioFile] = useState<File | null>(null)
  const [portfolioBusy, setPortfolioBusy] = useState(false)
  const [portfolioFormDenial, setPortfolioFormDenial] = useState<DenialCopy | undefined>()
  const [portfolioNotice, setPortfolioNotice] = useState<string | undefined>()
  const [pendingPortfolioAction, setPendingPortfolioAction] = useState<
    PendingPortfolioAction | undefined
  >()
  const [portfolioActionDenial, setPortfolioActionDenial] = useState<DenialCopy | undefined>()
  const [portfolioActionBusy, setPortfolioActionBusy] = useState(false)

  function resetListingForm() {
    setListingFormOpen(false)
    setListingEditingId(undefined)
    setListingTitle("")
    setListingDescription("")
    setListingProfessionId("")
    setListingSkills("")
    setListingRateAmount("")
    setListingFormDenial(undefined)
  }

  function openNewListing() {
    resetListingForm()
    setListingNotice(undefined)
    setListingFormOpen(true)
  }

  function openEditListing(listing: ServiceListing) {
    setListingEditingId(listing.id)
    setListingTitle(listing.title)
    setListingDescription(listing.description)
    setListingProfessionId(listing.professionId ?? "")
    setListingSkills(listing.skills.join(", "))
    setListingRateAmount(listing.rateAmount)
    setListingFormDenial(undefined)
    setListingNotice(undefined)
    setListingFormOpen(true)
  }

  async function saveListing() {
    setListingBusy(true)
    setListingFormDenial(undefined)
    setListingNotice(undefined)
    try {
      const skills = listingSkills
        .split(",")
        .map((skill) => skill.trim())
        .filter((skill) => skill.length > 0)
      const input = {
        title: listingTitle.trim(),
        description: listingDescription.trim(),
        professionId: listingProfessionId || null,
        skills,
        rateAmount: listingRateAmount.trim(),
        currency: "NGN" as const,
      }
      if (listingEditingId) {
        expectResult(await apiClient.updateServiceListing({ id: listingEditingId }, input))
      } else {
        expectResult(await apiClient.createServiceListing(input))
      }
      await queryClient.invalidateQueries({ queryKey: ["pro", "listings"] })
      resetListingForm()
      setListingNotice("Service listing saved.")
    } catch (error) {
      setListingFormDenial(denialFrom(error))
    } finally {
      setListingBusy(false)
    }
  }

  async function confirmListingAction() {
    if (!pendingListingAction) return
    setListingActionBusy(true)
    setListingActionDenial(undefined)
    try {
      const { listing, action } = pendingListingAction
      if (action === "publish") {
        expectResult(await apiClient.publishServiceListing({ id: listing.id }))
      } else if (action === "pause") {
        expectResult(await apiClient.pauseServiceListing({ id: listing.id }))
      } else {
        expectResult(await apiClient.archiveServiceListing({ id: listing.id }))
      }
      setPendingListingAction(undefined)
      await queryClient.invalidateQueries({ queryKey: ["pro", "listings"] })
    } catch (error) {
      setListingActionDenial(denialFrom(error))
    } finally {
      setListingActionBusy(false)
    }
  }

  function resetPortfolioForm() {
    setPortfolioFormOpen(false)
    setPortfolioEditingId(undefined)
    setPortfolioTitle("")
    setPortfolioDescription("")
    setPortfolioProfessionId("")
    setPortfolioMediaKey(null)
    setPortfolioFile(null)
    setPortfolioFormDenial(undefined)
  }

  function openNewPortfolio() {
    resetPortfolioForm()
    setPortfolioNotice(undefined)
    setPortfolioFormOpen(true)
  }

  function openEditPortfolio(item: PortfolioItem) {
    setPortfolioEditingId(item.id)
    setPortfolioTitle(item.title)
    setPortfolioDescription(item.description ?? "")
    setPortfolioProfessionId(item.professionId ?? "")
    setPortfolioMediaKey(item.mediaKey)
    setPortfolioFile(null)
    setPortfolioFormDenial(undefined)
    setPortfolioNotice(undefined)
    setPortfolioFormOpen(true)
  }

  async function uploadPortfolioMedia(file: File): Promise<string | undefined> {
    if (!(PORTFOLIO_MEDIA_CONTENT_TYPES as readonly string[]).includes(file.type)) {
      setPortfolioFormDenial(denialFor("VALIDATION_FAILED", "Choose a JPEG, PNG or WebP image."))
      return undefined
    }
    if (file.size > PORTFOLIO_MEDIA_MAX_BYTES) {
      setPortfolioFormDenial(
        denialFor("VALIDATION_FAILED", "Choose an image no larger than 10 MiB."),
      )
      return undefined
    }
    try {
      const declared = expectResult(
        await apiClient.beginPortfolioMediaUpload({
          contentType: file.type as PortfolioMediaContentType,
          sizeBytes: file.size,
        }),
      ) as unknown as {
        readonly mediaKey: string
        readonly uploadUrl: string
        readonly headers: Record<string, string>
      }
      const response = await fetch(declared.uploadUrl, {
        method: "PUT",
        headers: declared.headers,
        body: file,
      })
      if (!response.ok) {
        setPortfolioFormDenial(
          denialFor(
            "VALIDATION_FAILED",
            `Public media storage refused the upload (${response.status}).`,
          ),
        )
        return undefined
      }
      return declared.mediaKey
    } catch (error) {
      setPortfolioFormDenial(denialFrom(error))
      return undefined
    }
  }

  async function savePortfolio() {
    setPortfolioBusy(true)
    setPortfolioFormDenial(undefined)
    setPortfolioNotice(undefined)
    try {
      let mediaKey = portfolioMediaKey
      if (portfolioFile) {
        const uploaded = await uploadPortfolioMedia(portfolioFile)
        if (!uploaded) return
        mediaKey = uploaded
      }
      const input = {
        title: portfolioTitle.trim(),
        description: portfolioDescription.trim() || null,
        mediaKey,
        professionId: portfolioProfessionId || null,
      }
      if (portfolioEditingId) {
        expectResult(await apiClient.updatePortfolioItem({ id: portfolioEditingId }, input))
      } else {
        expectResult(await apiClient.createPortfolioItem(input))
      }
      await queryClient.invalidateQueries({ queryKey: ["pro", "portfolio"] })
      resetPortfolioForm()
      setPortfolioNotice("Portfolio item saved.")
    } catch (error) {
      setPortfolioFormDenial(denialFrom(error))
    } finally {
      setPortfolioBusy(false)
    }
  }

  async function confirmPortfolioAction() {
    if (!pendingPortfolioAction) return
    setPortfolioActionBusy(true)
    setPortfolioActionDenial(undefined)
    try {
      const { item, action } = pendingPortfolioAction
      if (action === "publish") {
        expectResult(await apiClient.publishPortfolioItem({ id: item.id }))
      } else if (action === "unpublish") {
        expectResult(await apiClient.unpublishPortfolioItem({ id: item.id }))
      } else {
        expectResult(await apiClient.archivePortfolioItem({ id: item.id }))
      }
      setPendingPortfolioAction(undefined)
      await queryClient.invalidateQueries({ queryKey: ["pro", "portfolio"] })
    } catch (error) {
      setPortfolioActionDenial(denialFrom(error))
    } finally {
      setPortfolioActionBusy(false)
    }
  }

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

  const mainError =
    activitiesQuery.error ??
    lanesQuery.error ??
    accountsQuery.error ??
    listingsQuery.error ??
    portfolioQuery.error ??
    taxonomyQuery.error
  const displayName = session.account.displayName?.trim() || session.account.email
  const initials = initialsOf(session.account.displayName, session.account.email)

  return (
    <div style={{ maxWidth: 1000, margin: "0 auto" }}>
      <PageHeader
        eyebrow="Offer services"
        title="Profile & Settings"
        description="Your professional identity, service listings and public portfolio. Verification and payout settings stay in their approved flows."
        tone="success"
        action={
          <LinkButton to="/activities" tone="success" variant="secondary">
            Switch activities
          </LinkButton>
        }
      />

      <section
        style={{
          background: colorTokens.surface,
          borderRadius: 22,
          overflow: "hidden",
          border: `1px solid ${colorTokens.border}`,
          boxShadow: shadowTokens.rest,
          marginBottom: 20,
        }}
      >
        <div style={{ background: gradientTokens.offer, height: isMobile ? 84 : 110 }} />
        <div style={{ padding: "0 22px 22px" }}>
          <div
            style={{
              display: "flex",
              alignItems: "flex-end",
              justifyContent: "space-between",
              gap: 12,
              flexWrap: "wrap",
            }}
          >
            <span
              style={{
                width: 76,
                height: 76,
                borderRadius: 22,
                background: colorTokens.successTint,
                color: colorTokens.success,
                border: `3px solid ${colorTokens.surface}`,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontFamily: fontTokens.display,
                fontWeight: 800,
                fontSize: 24,
                marginTop: -38,
                flexShrink: 0,
              }}
            >
              {initials}
            </span>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 10 }}>
              <Pill tone="success">Professional</Pill>
              <StatusFor value={session.account.status} />
              <Pill tone={session.kycTier === "tier_0" ? "attention" : "success"}>
                {statusLabel(session.kycTier)}
              </Pill>
            </div>
          </div>
          <h1
            style={{
              fontFamily: fontTokens.display,
              fontWeight: 800,
              fontSize: 22,
              color: colorTokens.ink,
              marginTop: 10,
              overflowWrap: "anywhere",
            }}
          >
            {displayName}
          </h1>
          <p
            style={{
              fontSize: 13,
              color: colorTokens.gray,
              marginTop: 3,
              overflowWrap: "anywhere",
            }}
          >
            {session.account.email}
          </p>
        </div>
      </section>

      <ProTabs tabs={TABS} value={tab} onChange={setTab} label="Profile sections" />

      {mainError ? <DenialNotice denial={denialFrom(mainError)} /> : null}

      {tab === "profile" ? (
        <ProProfileOverview
          session={session}
          activities={activitiesQuery.data ?? []}
          lanes={lanesQuery.data ?? []}
          payoutAccounts={accountsQuery.data ?? []}
          loading={activitiesQuery.isPending || lanesQuery.isPending || accountsQuery.isPending}
          signingOut={signingOut}
          signOutDenial={signOutDenial}
          onDismissSignOutDenial={() => setSignOutDenial(undefined)}
          onSignOut={() => void signOut()}
        />
      ) : null}

      {tab === "listings" ? (
        <ProListingsPanel
          listings={listingsQuery.data ?? []}
          professionOptions={professionOptions}
          loading={listingsQuery.isPending}
          formOpen={listingFormOpen}
          editingId={listingEditingId}
          title={listingTitle}
          onTitleChange={setListingTitle}
          description={listingDescription}
          onDescriptionChange={setListingDescription}
          professionId={listingProfessionId}
          onProfessionChange={setListingProfessionId}
          skills={listingSkills}
          onSkillsChange={setListingSkills}
          rateAmount={listingRateAmount}
          onRateAmountChange={setListingRateAmount}
          formBusy={listingBusy}
          formDenial={listingFormDenial}
          notice={listingNotice}
          onNewListing={openNewListing}
          onEditListing={openEditListing}
          onCancelForm={resetListingForm}
          onSaveListing={() => void saveListing()}
          onActionRequest={(listing, action: ListingAction) => {
            setListingActionDenial(undefined)
            setPendingListingAction({ listing, action })
          }}
          pendingAction={pendingListingAction}
          actionDenial={listingActionDenial}
          actionBusy={listingActionBusy}
          onConfirmAction={() => void confirmListingAction()}
          onCloseAction={() => {
            if (listingActionBusy) return
            setPendingListingAction(undefined)
            setListingActionDenial(undefined)
          }}
        />
      ) : null}

      {tab === "portfolio" ? (
        <ProPortfolioPanel
          portfolio={portfolioQuery.data ?? []}
          professionOptions={professionOptions}
          loading={portfolioQuery.isPending}
          formOpen={portfolioFormOpen}
          editingId={portfolioEditingId}
          title={portfolioTitle}
          onTitleChange={setPortfolioTitle}
          description={portfolioDescription}
          onDescriptionChange={setPortfolioDescription}
          professionId={portfolioProfessionId}
          onProfessionChange={setPortfolioProfessionId}
          mediaAttached={Boolean(portfolioMediaKey)}
          selectedFileName={portfolioFile?.name}
          onFileSelect={(file) => {
            setPortfolioFile(file)
            setPortfolioFormDenial(undefined)
          }}
          onRemoveMedia={() => {
            setPortfolioMediaKey(null)
            setPortfolioFile(null)
          }}
          formBusy={portfolioBusy}
          formDenial={portfolioFormDenial}
          notice={portfolioNotice}
          onNewItem={openNewPortfolio}
          onEditItem={openEditPortfolio}
          onCancelForm={resetPortfolioForm}
          onSaveItem={() => void savePortfolio()}
          onActionRequest={(item, action: PortfolioAction) => {
            setPortfolioActionDenial(undefined)
            setPendingPortfolioAction({ item, action })
          }}
          pendingAction={pendingPortfolioAction}
          actionDenial={portfolioActionDenial}
          actionBusy={portfolioActionBusy}
          onConfirmAction={() => void confirmPortfolioAction()}
          onCloseAction={() => {
            if (portfolioActionBusy) return
            setPendingPortfolioAction(undefined)
            setPortfolioActionDenial(undefined)
          }}
        />
      ) : null}
    </div>
  )
}

export function ProProfileScreen() {
  return (
    <ProfessionalScreen active="pro-profile">
      {(session) => <ProProfileContainer session={session} />}
    </ProfessionalScreen>
  )
}
