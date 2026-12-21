import { useState } from "react"

import { Plus, Search, Users } from "lucide-react"
import { useInfiniteQuery, useQuery } from "@tanstack/react-query"

import { Button, Pill, colorTokens, fontTokens, radiusTokens } from "@hivorr/design"
import type { PublicServiceListing, PublicServiceListingDetail } from "@hivorr/shared"

import { denialFrom } from "@hivorr/app-shell"
import type { DenialCopy } from "@hivorr/shared"
import { apiClient } from "@hivorr/app-shell"
import { expectResult } from "@hivorr/app-shell"
import { ClientScreen } from "../../../app/shells/client-shell"
import {
  Card,
  DenialNotice,
  EmptyState,
  LinkButton,
  PageHeader,
  SearchField,
  SelectField,
  formatDate,
  moneyLabel,
  useBreakpoint,
} from "@hivorr/design"

interface DiscoverPage {
  readonly data: readonly PublicServiceListing[]
  readonly page: { readonly hasMore: boolean; readonly nextCursor: string | null }
}

interface TaxonomyNode {
  readonly id: string
  readonly taxonomy: string
  readonly level: string
  readonly name: string
  readonly isActive: boolean
}

export interface ProfessionOption {
  readonly value: string
  readonly label: string
}

export interface ClientDiscoverViewProps {
  readonly listings: readonly PublicServiceListing[]
  readonly hasMore: boolean
  readonly loading?: boolean
  readonly loadingMore?: boolean
  readonly onLoadMore?: () => void
  readonly searchInput: string
  readonly onSearchInputChange: (value: string) => void
  readonly onSearchSubmit: () => void
  readonly professionId: string
  readonly professionOptions: readonly ProfessionOption[]
  readonly onProfessionChange: (value: string) => void
  readonly onClearFilters: () => void
  readonly denial?: DenialCopy
  readonly selectedListingId?: string
  readonly detail?: PublicServiceListingDetail
  readonly detailLoading?: boolean
  readonly onSelectListing: (id: string) => void
  readonly onCloseDetail: () => void
}

export function ClientDiscoverView({
  listings,
  hasMore,
  loading = false,
  loadingMore = false,
  onLoadMore,
  searchInput,
  onSearchInputChange,
  onSearchSubmit,
  professionId,
  professionOptions,
  onProfessionChange,
  onClearFilters,
  denial,
  selectedListingId,
  detail,
  detailLoading = false,
  onSelectListing,
  onCloseDetail,
}: ClientDiscoverViewProps) {
  const { isDesktop, isTablet } = useBreakpoint()
  const hasFilters = searchInput.trim().length > 0 || professionId.length > 0

  return (
    <div style={{ maxWidth: 1120, margin: "0 auto" }}>
      <PageHeader
        eyebrow="Find services"
        title="Find a Professional"
        description="Discover verified people for digital and physical services. Results appear in the order the server's approved ranking returns them."
        action={
          <LinkButton to="/explore/hire/post-job" icon={<Plus size={15} />}>
            Post a Job
          </LinkButton>
        }
      />

      {denial ? <DenialNotice denial={denial} /> : null}

      <Card style={{ marginBottom: 16 }}>
        <SearchField
          label="Search services"
          value={searchInput}
          onChange={onSearchInputChange}
          placeholder="Search skills, services or professionals"
          onSubmit={onSearchSubmit}
          busy={loading}
        />
        {professionOptions.length > 0 ? (
          <div style={{ marginTop: 12, maxWidth: 340 }}>
            <SelectField
              label="Profession"
              value={professionId}
              onChange={onProfessionChange}
              options={professionOptions}
              emptyLabel="All professions"
            />
          </div>
        ) : null}
      </Card>

      {loading ? (
        <p role="status" style={{ color: colorTokens.gray, fontSize: 13 }}>
          Loading services…
        </p>
      ) : listings.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Search size={22} color={colorTokens.brand} />}
            title="No professionals found"
            description={
              hasFilters
                ? "No published service matches these filters. Clear the filters or try a broader search."
                : "No published services are available yet. Check back when professionals publish their listings."
            }
            action={
              hasFilters ? (
                <Button variant="secondary" size="sm" onClick={onClearFilters}>
                  Clear filters
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: isDesktop
                ? "repeat(3, minmax(0, 1fr))"
                : isTablet
                  ? "repeat(2, minmax(0, 1fr))"
                  : "1fr",
              gap: 14,
            }}
          >
            {listings.map((listing) => (
              <Card key={listing.id} padding={18}>
                <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                  <span
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 13,
                      background: colorTokens.brandTint,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                    }}
                  >
                    <Users size={20} color={colorTokens.brand} />
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <h2
                      style={{
                        fontFamily: fontTokens.display,
                        fontWeight: 800,
                        fontSize: 15,
                        color: colorTokens.ink,
                        lineHeight: 1.3,
                      }}
                    >
                      {listing.title}
                    </h2>
                    <p style={{ fontSize: 11, color: colorTokens.mutedText, marginTop: 3 }}>
                      Published {formatDate(listing.publishedAt)}
                    </p>
                  </div>
                </div>
                <p
                  style={{
                    fontSize: 12,
                    color: colorTokens.gray,
                    lineHeight: 1.55,
                    marginTop: 12,
                    maxHeight: 76,
                    overflow: "hidden",
                  }}
                >
                  {listing.description}
                </p>
                {listing.skills.length > 0 ? (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginTop: 10 }}>
                    {listing.skills.slice(0, 6).map((skill) => (
                      <Pill key={skill} tone="brand">
                        {skill}
                      </Pill>
                    ))}
                  </div>
                ) : null}
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 10,
                    marginTop: 14,
                    paddingTop: 12,
                    borderTop: `1px solid ${colorTokens.border}`,
                    flexWrap: "wrap",
                  }}
                >
                  <p
                    style={{
                      fontFamily: fontTokens.display,
                      fontWeight: 800,
                      fontSize: 14,
                      color: colorTokens.ink,
                    }}
                  >
                    {moneyLabel(listing.rateAmount, listing.currency)}
                  </p>
                  <div style={{ display: "flex", gap: 6 }}>
                    <Button size="sm" variant="ghost" onClick={() => onSelectListing(listing.id)}>
                      View details
                    </Button>
                    <LinkButton to="/explore/hire/post-job" size="sm">
                      Hire
                    </LinkButton>
                  </div>
                </div>
              </Card>
            ))}
          </div>

          {hasMore && onLoadMore ? (
            <div style={{ marginTop: 16, display: "flex", justifyContent: "center" }}>
              <Button variant="secondary" onClick={onLoadMore} disabled={loadingMore}>
                {loadingMore ? "Loading more…" : "Load more"}
              </Button>
            </div>
          ) : null}
        </>
      )}

      {selectedListingId ? (
        <Card style={{ marginTop: 18 }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-start",
              gap: 12,
            }}
          >
            <div>
              <p style={{ fontSize: 11, color: colorTokens.mutedText, letterSpacing: 0.8 }}>
                SERVICE DETAILS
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
                {detail?.title ?? "Loading service…"}
              </h2>
            </div>
            <Button size="sm" variant="ghost" onClick={onCloseDetail}>
              Close
            </Button>
          </div>
          {detailLoading ? (
            <p role="status" style={{ color: colorTokens.gray, fontSize: 12, marginTop: 10 }}>
              Loading service details…
            </p>
          ) : detail ? (
            <div style={{ marginTop: 10 }}>
              <p style={{ fontSize: 13, color: colorTokens.bodySoft, lineHeight: 1.6 }}>
                {detail.description}
              </p>
              <p
                style={{
                  fontFamily: fontTokens.display,
                  fontWeight: 800,
                  fontSize: 15,
                  color: colorTokens.ink,
                  marginTop: 10,
                }}
              >
                {moneyLabel(detail.rateAmount, detail.currency)}
              </p>
              {detail.skills.length > 0 ? (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginTop: 10 }}>
                  {detail.skills.map((skill) => (
                    <Pill key={skill} tone="brand">
                      {skill}
                    </Pill>
                  ))}
                </div>
              ) : null}
              <h3
                style={{
                  fontFamily: fontTokens.display,
                  fontWeight: 700,
                  fontSize: 14,
                  color: colorTokens.ink,
                  marginTop: 16,
                }}
              >
                Published portfolio
              </h3>
              {detail.portfolio.length === 0 ? (
                <p style={{ fontSize: 12, color: colorTokens.gray, marginTop: 6 }}>
                  No published portfolio items for this professional.
                </p>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 8 }}>
                  {detail.portfolio.map((item) => (
                    <div
                      key={item.id}
                      style={{
                        background: colorTokens.surfaceSubtle,
                        borderRadius: radiusTokens.control,
                        padding: 12,
                      }}
                    >
                      <p style={{ fontSize: 13, fontWeight: 700, color: colorTokens.ink }}>
                        {item.title}
                      </p>
                      {item.description ? (
                        <p
                          style={{
                            fontSize: 12,
                            color: colorTokens.gray,
                            lineHeight: 1.5,
                            marginTop: 4,
                          }}
                        >
                          {item.description}
                        </p>
                      ) : null}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : null}
        </Card>
      ) : null}
    </div>
  )
}

function DiscoverContainer() {
  const [searchInput, setSearchInput] = useState("")
  const [search, setSearch] = useState("")
  const [professionId, setProfessionId] = useState("")
  const [selectedListingId, setSelectedListingId] = useState<string | undefined>()

  const taxonomyQuery = useQuery({
    queryKey: ["client", "taxonomy", "profession"],
    queryFn: async () =>
      expectResult(await apiClient.listActiveTaxonomy({ taxonomy: "profession" })) as unknown as {
        readonly nodes: readonly TaxonomyNode[]
      },
  })

  const listingsQuery = useInfiniteQuery({
    queryKey: ["client", "discover", search, professionId],
    queryFn: async ({ pageParam }) =>
      expectResult(
        await apiClient.searchServiceListings({
          ...(search ? { q: search } : {}),
          ...(professionId ? { professionId } : {}),
          ...(pageParam ? { cursor: pageParam } : {}),
          limit: "12",
        }),
      ) as unknown as DiscoverPage,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) =>
      lastPage.page.hasMore ? (lastPage.page.nextCursor ?? undefined) : undefined,
  })

  const detailQuery = useQuery({
    queryKey: ["client", "listing", selectedListingId],
    queryFn: async () =>
      expectResult(
        await apiClient.getPublicServiceListing({
          id: selectedListingId ?? "",
        }),
      ) as unknown as PublicServiceListingDetail,
    enabled: selectedListingId !== undefined,
  })

  const listings = (listingsQuery.data?.pages ?? []).flatMap((page) => page.data)
  const professionOptions = (taxonomyQuery.data?.nodes ?? [])
    .filter(
      (node) => node.taxonomy === "profession" && node.level === "profession" && node.isActive,
    )
    .map((node) => ({ value: node.id, label: node.name }))

  const error = listingsQuery.error ?? detailQuery.error ?? taxonomyQuery.error

  function clearFilters() {
    setSearchInput("")
    setSearch("")
    setProfessionId("")
  }

  return (
    <ClientDiscoverView
      listings={listings}
      hasMore={listingsQuery.hasNextPage}
      loading={listingsQuery.isPending}
      loadingMore={listingsQuery.isFetchingNextPage}
      onLoadMore={() => void listingsQuery.fetchNextPage()}
      searchInput={searchInput}
      onSearchInputChange={setSearchInput}
      onSearchSubmit={() => setSearch(searchInput.trim())}
      professionId={professionId}
      professionOptions={professionOptions}
      onProfessionChange={setProfessionId}
      onClearFilters={clearFilters}
      denial={error ? denialFrom(error) : undefined}
      selectedListingId={selectedListingId}
      detail={detailQuery.data}
      detailLoading={detailQuery.isPending && selectedListingId !== undefined}
      onSelectListing={setSelectedListingId}
      onCloseDetail={() => setSelectedListingId(undefined)}
    />
  )
}

export function ClientDiscoverScreen() {
  return <ClientScreen active="client-discover">{() => <DiscoverContainer />}</ClientScreen>
}
