import type { DatabaseService } from "../../server/src/db/database.service"
import type { ObjectStorage } from "../../server/src/integrations/storage"
import {
  MarketCatalogueService,
  MarketMediaService,
  MarketProductsService,
  MarketStoresService,
} from "../../server/src/modules/market"

export const ACCOUNT_ID = "11111111-1111-4111-8111-111111111111"
export const USER_ID = "22222222-2222-4222-8222-222222222222"
export const OTHER_ACCOUNT_ID = "33333333-3333-4333-8333-333333333333"
export const OTHER_USER_ID = "44444444-4444-4444-8444-444444444444"
export const STORE_ID = "01900000-0000-7000-8000-000000000101"
export const OTHER_STORE_ID = "01900000-0000-7000-8000-000000000102"
export const PRODUCT_ID = "01900000-0000-7000-8000-000000000201"
export const PRODUCT_ID_2 = "01900000-0000-7000-8000-000000000202"
export const MEDIA_ID = "01900000-0000-7000-8000-000000000301"
export const MEDIA_UPLOAD_ID = "01900000-0000-7000-8000-000000000401"
export const BUSINESS_ID = "01900000-0000-7000-8000-000000000501"
export const VERTICAL_ID = "01900000-0000-7000-8000-00000000b001"
export const CATEGORY_ID = "01900000-0000-7000-8000-00000000b002"
export const CATEGORY_ID_2 = "01900000-0000-7000-8000-00000000b003"
export const SUBCATEGORY_ID = "01900000-0000-7000-8000-00000000b004"
export const PRODUCT_TYPE_ID = "01900000-0000-7000-8000-00000000b005"
export const MEDIA_KEY = `public-media/products/${MEDIA_UPLOAD_ID}.jpg`
export const NOW = "2026-12-21T00:00:00.000Z"
export const LATER = "2026-12-21T01:00:00.000Z"

export const context = {
  audience: "app" as const,
  environment: "staging" as const,
  ip: "127.0.0.1",
  userAgent: "vitest",
  correlationId: "corr-market",
}

export const actor = { accountId: ACCOUNT_ID, userId: USER_ID, context }
export const otherActor = { accountId: OTHER_ACCOUNT_ID, userId: OTHER_USER_ID, context }

export interface StoreRow {
  id: string
  owner_account_id: string
  business_id: string | null
  name: string
  description: string | null
  category_id: string | null
  status: "ACTIVE" | "SUSPENDED" | "CLOSED"
  created_at: Date | string
  updated_at: Date | string
}

export interface ProductRow {
  id: string
  store_id: string
  seller_account_id: string
  title: string
  description: string
  category_id: string
  subcategory_id: string | null
  product_type_id: string | null
  attributes: Record<string, unknown>
  price_amount: string
  currency: string
  weight_kg: string
  sku: string | null
  status: "DRAFT" | "PUBLISHED" | "PAUSED" | "ARCHIVED"
  published_at: Date | string | null
  created_at: Date | string
  updated_at: Date | string
}

export interface MediaRow {
  id: string
  product_id: string
  media_key: string
  content_type: string
  size_bytes: string | number
  position: number
  created_at: Date | string
}

export interface InventoryRow {
  product_id: string
  store_id: string
  available_quantity: number
  reserved_quantity: number
  updated_at: Date | string
}

export function storeRow(overrides: Partial<StoreRow> = {}): StoreRow {
  return {
    id: STORE_ID,
    owner_account_id: ACCOUNT_ID,
    business_id: null,
    name: "Zuri Craft House",
    description: "Homeware from Lagos",
    category_id: CATEGORY_ID,
    status: "ACTIVE",
    created_at: new Date(NOW),
    updated_at: new Date(NOW),
    ...overrides,
  }
}

export function productRow(overrides: Partial<ProductRow> = {}): ProductRow {
  return {
    id: PRODUCT_ID,
    store_id: STORE_ID,
    seller_account_id: ACCOUNT_ID,
    title: "Indigo Basket",
    description: "Handwoven storage basket",
    category_id: CATEGORY_ID,
    subcategory_id: SUBCATEGORY_ID,
    product_type_id: PRODUCT_TYPE_ID,
    attributes: { material: "cotton" },
    price_amount: "25000.0000",
    currency: "NGN",
    weight_kg: "1.500",
    sku: "ZURI-001",
    status: "DRAFT",
    published_at: null,
    created_at: new Date(NOW),
    updated_at: new Date(NOW),
    ...overrides,
  }
}

export function mediaRow(overrides: Partial<MediaRow> = {}): MediaRow {
  return {
    id: MEDIA_ID,
    product_id: PRODUCT_ID,
    media_key: MEDIA_KEY,
    content_type: "image/jpeg",
    size_bytes: "2048",
    position: 0,
    created_at: new Date(NOW),
    ...overrides,
  }
}

export function inventoryRow(overrides: Partial<InventoryRow> = {}): InventoryRow {
  return {
    product_id: PRODUCT_ID,
    store_id: STORE_ID,
    available_quantity: 10,
    reserved_quantity: 0,
    updated_at: new Date(NOW),
    ...overrides,
  }
}

export interface TaxonomyFixture {
  readonly nodes: readonly {
    readonly id: string
    readonly taxonomy: string
    readonly level: string
    readonly parentId: string | null
    readonly slug: string
    readonly name: string
    readonly isActive?: boolean
  }[]
  readonly attributes: readonly {
    readonly nodeId: string
    readonly key: string
    readonly dataType: string
    readonly isRequired: boolean
    readonly enumValues: readonly string[] | null
  }[]
}

export const defaultTaxonomy: TaxonomyFixture = {
  nodes: [
    {
      id: VERTICAL_ID,
      taxonomy: "product",
      level: "vertical",
      parentId: null,
      slug: "fashion",
      name: "Fashion",
    },
    {
      id: CATEGORY_ID,
      taxonomy: "product",
      level: "category",
      parentId: VERTICAL_ID,
      slug: "fashion-beauty",
      name: "Fashion & Beauty",
    },
    {
      id: CATEGORY_ID_2,
      taxonomy: "product",
      level: "category",
      parentId: VERTICAL_ID,
      slug: "home",
      name: "Home",
    },
    {
      id: SUBCATEGORY_ID,
      taxonomy: "product",
      level: "subcategory",
      parentId: CATEGORY_ID,
      slug: "bags",
      name: "Bags",
    },
    {
      id: PRODUCT_TYPE_ID,
      taxonomy: "product",
      level: "product_type",
      parentId: SUBCATEGORY_ID,
      slug: "tote-bags",
      name: "Tote bags",
    },
  ],
  attributes: [
    {
      nodeId: PRODUCT_TYPE_ID,
      key: "material",
      dataType: "enum",
      isRequired: true,
      enumValues: ["cotton", "leather"],
    },
    {
      nodeId: PRODUCT_TYPE_ID,
      key: "care",
      dataType: "text",
      isRequired: false,
      enumValues: null,
    },
  ],
}

export interface CatalogueProductRow {
  id: string
  store_id: string
  title: string
  description: string
  category_id: string
  subcategory_id: string | null
  product_type_id: string | null
  attributes: Record<string, unknown>
  price_amount: string
  currency: string
  status: "PUBLISHED"
  published_at: Date | string
  published_at_key: string
  available_quantity: number | null
}

export interface CatalogueStoreRow {
  id: string
  name: string
  description: string | null
  category_id: string | null
}

export function catalogueProductRow(
  overrides: Partial<CatalogueProductRow> = {},
): CatalogueProductRow {
  return {
    id: PRODUCT_ID,
    store_id: STORE_ID,
    title: "Indigo Basket",
    description: "Handwoven storage basket",
    category_id: CATEGORY_ID,
    subcategory_id: SUBCATEGORY_ID,
    product_type_id: PRODUCT_TYPE_ID,
    attributes: { material: "cotton" },
    price_amount: "25000.0000",
    currency: "NGN",
    status: "PUBLISHED",
    published_at: new Date(NOW),
    published_at_key: "2026-12-21T00:00:00.000000Z",
    available_quantity: 10,
    ...overrides,
  }
}

export interface HarnessOptions {
  readonly activities?: readonly { activity_id: string; state: string }[]
  readonly verification?: Readonly<Record<string, string>>
  readonly member?: boolean
  readonly business?: { id: string; account_id: string } | null
  readonly taxonomy?: TaxonomyFixture
  readonly storeRow?: StoreRow | null
  readonly storeInsertRow?: StoreRow
  readonly storeUpdatedRow?: StoreRow
  readonly pickupAddress?: {
    readonly addressLine1: string
    readonly addressLine2?: string
    readonly city: string
    readonly state: string
    readonly country: string
    readonly postalCode?: string
  } | null
  readonly storeLookupId?: string | null
  readonly productCurrentRow?: ProductRow | null
  readonly productInsertRow?: ProductRow
  readonly productUpdatedRow?: ProductRow
  readonly productListRows?: readonly ProductRow[]
  readonly productStoreStatus?: string
  readonly mediaRows?: readonly MediaRow[]
  readonly mediaInsertRow?: MediaRow
  readonly uploads?: ReadonlyMap<
    string,
    {
      readonly owner_account_id: string
      readonly content_type: string
      readonly size_bytes: number
    }
  >
  readonly inventory?: InventoryRow | null
  readonly catalogueProducts?: readonly CatalogueProductRow[]
  readonly catalogueProductDetail?: CatalogueProductRow | null
  readonly catalogueMedia?: readonly { product_id: string; media_key: string }[]
  readonly catalogueStores?: readonly CatalogueStoreRow[]
  readonly catalogueStoreDetail?: CatalogueStoreRow | null
  readonly storageConfigured?: boolean
  readonly publicMediaConfigured?: boolean
  readonly presignError?: boolean
}

export function createMarketHarness(options: HarnessOptions = {}) {
  const audits: unknown[][] = []
  const queries: { text: string; values?: readonly unknown[] }[] = []
  const clientQueries: { text: string; values?: readonly unknown[] }[] = []
  const inserts: { text: string; values?: readonly unknown[] }[] = []
  const updates: { text: string; values?: readonly unknown[] }[] = []
  const presignCalls: Record<string, unknown>[] = []
  let storeCurrent = options.storeRow === undefined ? storeRow() : options.storeRow
  let pickupCurrent = options.pickupAddress ?? null
  let productCurrent =
    options.productCurrentRow === undefined ? productRow() : options.productCurrentRow
  let inventory = options.inventory === undefined ? inventoryRow() : options.inventory
  const mediaRows = [...(options.mediaRows ?? [])]
  const uploads = new Map(
    options.uploads ?? [
      [MEDIA_KEY, { owner_account_id: ACCOUNT_ID, content_type: "image/jpeg", size_bytes: 2048 }],
    ],
  )

  const taxonomy = options.taxonomy ?? defaultTaxonomy

  const client = {
    async query(text: string, values: readonly unknown[] = []) {
      clientQueries.push({ text, values })
      if (text.includes("insert into platform.audit_log")) {
        audits.push([...values])
        return { rows: [], rowCount: 1 }
      }
      if (text.includes("from identity.grants")) return { rows: [], rowCount: 0 }
      if (text.includes("from profile.activity_activations")) {
        return {
          rows: options.activities ?? [{ activity_id: "market.sell", state: "ACTIVE" }],
          rowCount: 1,
        }
      }
      if (text.includes("from profile.verification_cases")) {
        const verification = options.verification ?? {}
        return {
          rows: Object.entries(verification).map(([lane, state]) => ({ lane, state })),
          rowCount: Object.keys(verification).length,
        }
      }
      if (text.includes("from identity.memberships")) {
        return { rows: [{ present: options.member ?? true }], rowCount: 1 }
      }
      if (text.includes("from identity.accounts")) {
        return { rows: [{ kyc_tier: "tier_1" }], rowCount: 1 }
      }
      if (text.includes("from profile.businesses")) {
        const business = options.business
        return {
          rows: business
            ? [
                {
                  id: business.id,
                  account_id: business.account_id,
                  trading_name: "Zuri Craft House",
                  legal_name: "Zuri Craft House Ltd",
                  registration_number: "RC-001",
                  jurisdiction: "NG",
                },
              ]
            : [],
          rowCount: business ? 1 : 0,
        }
      }
      if (text.includes("from platform.taxonomy_nodes")) {
        return {
          rows: taxonomy.nodes.map((node) => ({
            id: node.id,
            taxonomy: node.taxonomy,
            level: node.level,
            parent_id: node.parentId,
            slug: node.slug,
            name: node.name,
            description: null,
            version: 1,
            effective_from: new Date(NOW),
            effective_to: null,
            is_active: node.isActive ?? true,
          })),
        }
      }
      if (text.includes("from platform.taxonomy_attributes")) {
        return {
          rows: taxonomy.attributes.map((attribute, index) => ({
            id: `01900000-0000-7000-8000-${String(900 + index).padStart(12, "0")}`,
            node_id: attribute.nodeId,
            key: attribute.key,
            label: attribute.key,
            data_type: attribute.dataType,
            is_required: attribute.isRequired,
            enum_values: attribute.enumValues ? [...attribute.enumValues] : null,
            unit: null,
            sort_order: index,
          })),
        }
      }
      return { rows: [], rowCount: 0 }
    },
  }

  const transaction = {
    client,
    async query(text: string, values: readonly unknown[] = []) {
      queries.push({ text, values })
      const normalized = text.replace(/\s+/g, " ").trim()

      const storeWithPickup = (row: StoreRow) => ({
        ...row,
        pickup_address_line1: pickupCurrent?.addressLine1 ?? null,
        pickup_address_line2: pickupCurrent?.addressLine2 ?? null,
        pickup_city: pickupCurrent?.city ?? null,
        pickup_state: pickupCurrent?.state ?? null,
        pickup_country: pickupCurrent?.country ?? null,
        pickup_postal_code: pickupCurrent?.postalCode ?? null,
      })
      if (normalized.startsWith("insert into market.store_pickup_locations")) {
        inserts.push({ text, values })
        pickupCurrent = {
          addressLine1: String(values[1]),
          ...(values[2] ? { addressLine2: String(values[2]) } : {}),
          city: String(values[3]),
          state: String(values[4]),
          country: String(values[5]),
          ...(values[6] ? { postalCode: String(values[6]) } : {}),
        }
        return { rows: [], rowCount: 1 }
      }
      if (normalized.startsWith("insert into market.stores")) {
        inserts.push({ text, values })
        const row =
          options.storeInsertRow ??
          storeRow({
            owner_account_id: String(values[0]),
            business_id: (values[1] as string | null) ?? null,
            name: String(values[2]),
            description: (values[3] as string | null) ?? null,
            category_id: (values[4] as string | null) ?? null,
          })
        storeCurrent = row
        return { rows: [{ ...row }], rowCount: 1 }
      }
      if (normalized.startsWith("update market.stores")) {
        updates.push({ text, values })
        const row = options.storeUpdatedRow ?? { ...storeRow(), updated_at: new Date(LATER) }
        storeCurrent = row
        return { rows: [{ ...row }], rowCount: 1 }
      }
      if (
        normalized.includes("from market.stores s") &&
        normalized.includes("left join market.store_pickup_locations l") &&
        normalized.includes("where s.id = $1 and s.owner_account_id = $2")
      ) {
        const row =
          storeCurrent &&
          storeCurrent.id === values[0] &&
          storeCurrent.owner_account_id === values[1]
            ? storeCurrent
            : null
        return { rows: row ? [storeWithPickup(row)] : [], rowCount: row ? 1 : 0 }
      }
      if (
        normalized.includes("from market.stores s") &&
        normalized.includes("left join market.store_pickup_locations l") &&
        normalized.includes("where s.owner_account_id = $1")
      ) {
        const row =
          storeCurrent && storeCurrent.owner_account_id === values[0] ? storeCurrent : null
        return { rows: row ? [storeWithPickup(row)] : [], rowCount: row ? 1 : 0 }
      }
      if (
        normalized.includes("from market.stores") &&
        normalized.includes("where id = $1 and owner_account_id = $2") &&
        normalized.includes("for update")
      ) {
        const row =
          storeCurrent &&
          storeCurrent.id === values[0] &&
          storeCurrent.owner_account_id === values[1]
            ? storeCurrent
            : null
        return { rows: row ? [{ ...row }] : [], rowCount: row ? 1 : 0 }
      }
      if (
        normalized.includes("from market.stores") &&
        normalized.includes("where id = $1 and owner_account_id = $2")
      ) {
        const row =
          storeCurrent &&
          storeCurrent.id === values[0] &&
          storeCurrent.owner_account_id === values[1]
            ? storeCurrent
            : null
        return { rows: row ? [{ ...row }] : [], rowCount: row ? 1 : 0 }
      }
      if (
        normalized.includes("from market.stores") &&
        !normalized.startsWith("select id from market.stores") &&
        normalized.includes("where owner_account_id = $1")
      ) {
        const row =
          storeCurrent && storeCurrent.owner_account_id === values[0] ? storeCurrent : null
        return { rows: row ? [{ ...row }] : [], rowCount: row ? 1 : 0 }
      }
      if (normalized.startsWith("select id from market.stores where owner_account_id = $1")) {
        const id =
          options.storeLookupId === undefined ? (storeCurrent?.id ?? null) : options.storeLookupId
        return { rows: id ? [{ id }] : [], rowCount: id ? 1 : 0 }
      }

      if (normalized.startsWith("insert into market.products")) {
        inserts.push({ text, values })
        const row = options.productInsertRow ?? productRow()
        productCurrent = row
        return { rows: [{ ...row }], rowCount: 1 }
      }
      if (normalized.startsWith("insert into market.inventory")) {
        inserts.push({ text, values })
        const row =
          options.inventory && options.inventory.product_id === values[0]
            ? options.inventory
            : inventoryRow({
                product_id: String(values[0]),
                available_quantity: Number(values[1] ?? 0),
              })
        inventory = row
        return { rows: [{ ...row }], rowCount: 1 }
      }
      if (normalized.startsWith("update market.inventory")) {
        updates.push({ text, values })
        const current = inventory && inventory.product_id === values[0] ? inventory : inventoryRow()
        const next = {
          ...current,
          available_quantity: Number(values[1]),
          updated_at: new Date(LATER),
        }
        inventory = next
        return { rows: [{ ...next }], rowCount: 1 }
      }
      if (
        normalized.includes("from market.inventory") &&
        normalized.includes("where product_id = $1")
      ) {
        return {
          rows: inventory && inventory.product_id === values[0] ? [{ ...inventory }] : [],
          rowCount: inventory && inventory.product_id === values[0] ? 1 : 0,
        }
      }
      if (
        normalized.includes("from market.inventory i") &&
        normalized.includes("for update of i")
      ) {
        return {
          rows: inventory && inventory.product_id === values[0] ? [{ ...inventory }] : [],
          rowCount: inventory && inventory.product_id === values[0] ? 1 : 0,
        }
      }

      if (
        normalized.includes("from market.products p") &&
        normalized.includes("where p.id = $1 and s.owner_account_id = $2")
      ) {
        if (normalized.includes("select p.id, p.store_id, p.status")) {
          const row =
            productCurrent &&
            productCurrent.id === values[0] &&
            productCurrent.seller_account_id === values[1]
              ? {
                  id: productCurrent.id,
                  store_id: productCurrent.store_id,
                  status: productCurrent.status,
                }
              : null
          return { rows: row ? [row] : [], rowCount: row ? 1 : 0 }
        }
        if (normalized.includes("select p.id, p.status")) {
          const row =
            productCurrent &&
            productCurrent.id === values[0] &&
            productCurrent.seller_account_id === values[1]
              ? { id: productCurrent.id, status: productCurrent.status }
              : null
          return { rows: row ? [row] : [], rowCount: row ? 1 : 0 }
        }
        const row =
          productCurrent &&
          productCurrent.id === values[0] &&
          productCurrent.seller_account_id === values[1]
            ? productCurrent
            : null
        if (!row) return { rows: [], rowCount: 0 }
        if (normalized.includes("s.status as store_status")) {
          return {
            rows: [
              {
                ...row,
                store_status: options.productStoreStatus ?? "ACTIVE",
              },
            ],
            rowCount: 1,
          }
        }
        return { rows: [{ ...row }], rowCount: 1 }
      }
      if (normalized.includes("from market.products") && normalized.includes("for update of p")) {
        const row =
          productCurrent &&
          productCurrent.id === values[0] &&
          productCurrent.seller_account_id === values[1]
            ? productCurrent
            : null
        return { rows: row ? [{ ...row }] : [], rowCount: row ? 1 : 0 }
      }
      if (normalized.startsWith("update market.products")) {
        updates.push({ text, values })
        if (normalized.includes("set title = title")) {
          return { rows: [{ updated_at: new Date(LATER) }], rowCount: 1 }
        }
        if (normalized.includes("set status = 'PUBLISHED'")) {
          const row = {
            ...(productCurrent ?? productRow()),
            status: "PUBLISHED" as const,
            published_at: productCurrent?.published_at ?? new Date(LATER),
            updated_at: new Date(LATER),
          }
          productCurrent = row
          return { rows: [{ ...row }], rowCount: 1 }
        }
        if (normalized.includes("set status = $3")) {
          const row = {
            ...(productCurrent ?? productRow()),
            status: values[2] as ProductRow["status"],
            updated_at: new Date(LATER),
          }
          productCurrent = row
          return { rows: [{ ...row }], rowCount: 1 }
        }
        const row = options.productUpdatedRow ?? {
          ...(productCurrent ?? productRow()),
          updated_at: new Date(LATER),
        }
        productCurrent = row
        return { rows: [{ ...row }], rowCount: 1 }
      }
      if (
        normalized.includes("from market.products") &&
        normalized.includes("where id = $1 and seller_account_id = $2")
      ) {
        const row =
          productCurrent &&
          productCurrent.id === values[0] &&
          productCurrent.seller_account_id === values[1]
            ? productCurrent
            : null
        return { rows: row ? [{ ...row }] : [], rowCount: row ? 1 : 0 }
      }
      if (
        normalized.includes("from market.products") &&
        normalized.includes("where seller_account_id = $1")
      ) {
        const rows = (options.productListRows ?? []).filter(
          (row) => row.seller_account_id === values[0],
        )
        return { rows: rows.map((row) => ({ ...row })), rowCount: rows.length }
      }

      if (normalized.startsWith("insert into market.product_media_uploads")) {
        inserts.push({ text, values })
        return { rows: [], rowCount: 1 }
      }
      if (normalized.includes("from market.product_media_uploads")) {
        const upload = uploads.get(String(values[0]))
        const row = upload && upload.owner_account_id === values[1] ? upload : undefined
        return {
          rows: row ? [{ content_type: row.content_type, size_bytes: row.size_bytes }] : [],
          rowCount: row ? 1 : 0,
        }
      }
      if (normalized.startsWith("insert into market.product_media")) {
        inserts.push({ text, values })
        const row =
          options.mediaInsertRow ??
          mediaRow({
            product_id: String(values[0]),
            media_key: String(values[1]),
            content_type: String(values[2]),
            size_bytes: String(values[3]),
            position: Number(values[4]),
          })
        mediaRows.push(row)
        return { rows: [{ ...row }], rowCount: 1 }
      }
      if (
        normalized.includes("select count(*)::int as count") &&
        normalized.includes("from market.product_media")
      ) {
        const productId = String(values[0])
        const productMedia = mediaRows.filter((row) => row.product_id === productId)
        const max = productMedia.reduce((value, row) => Math.max(value, row.position), -1)
        return { rows: [{ count: productMedia.length, max_position: max }], rowCount: 1 }
      }
      if (
        normalized.startsWith(
          "select 1 from market.product_media where product_id = $1 and media_key = $2",
        )
      ) {
        const found = mediaRows.some(
          (row) => row.product_id === values[0] && row.media_key === values[1],
        )
        return { rows: found ? [{ "?column?": 1 }] : [], rowCount: found ? 1 : 0 }
      }
      if (
        normalized.startsWith(
          "select 1 from market.product_media where product_id = $1 and position = $2",
        )
      ) {
        const found = mediaRows.some(
          (row) => row.product_id === values[0] && row.position === values[1],
        )
        return { rows: found ? [{ "?column?": 1 }] : [], rowCount: found ? 1 : 0 }
      }
      if (
        normalized.includes("select product_id, media_key") &&
        normalized.includes("from market.product_media")
      ) {
        const ids = (values[0] as readonly string[] | undefined) ?? []
        const rows = (options.catalogueMedia ?? []).filter((row) => ids.includes(row.product_id))
        return { rows: rows.map((row) => ({ ...row })), rowCount: rows.length }
      }
      if (
        normalized.includes("from market.product_media") &&
        normalized.includes("where product_id = $1")
      ) {
        const rows = mediaRows
          .filter((row) => row.product_id === values[0])
          .sort((a, b) => a.position - b.position)
        return { rows: rows.map((row) => ({ ...row })), rowCount: rows.length }
      }
      if (
        normalized.includes("from market.product_media") &&
        normalized.includes("where product_id = any($1::uuid[])")
      ) {
        const ids = (values[0] as readonly string[] | undefined) ?? []
        const rows = mediaRows.filter((row) => ids.includes(row.product_id))
        return { rows: rows.map((row) => ({ ...row })), rowCount: rows.length }
      }

      if (
        normalized.includes("from market.products p") &&
        normalized.includes("join market.stores s on s.id = p.store_id and s.status = 'ACTIVE'") &&
        normalized.includes("where p.id = $1 and p.status = 'PUBLISHED'")
      ) {
        const row = options.catalogueProductDetail
        return { rows: row ? [{ ...row }] : [], rowCount: row ? 1 : 0 }
      }
      if (
        normalized.includes("from market.products p") &&
        normalized.includes("join market.stores s on s.id = p.store_id and s.status = 'ACTIVE'") &&
        normalized.includes("where p.status = 'PUBLISHED'")
      ) {
        const rows = options.catalogueProducts ?? []
        return { rows: rows.map((row) => ({ ...row })), rowCount: rows.length }
      }
      if (
        normalized.includes("from market.stores s") &&
        normalized.includes("where s.status = 'ACTIVE'")
      ) {
        const rows = options.catalogueStores ?? []
        return { rows: rows.map((row) => ({ ...row })), rowCount: rows.length }
      }
      if (
        normalized.includes("from market.stores") &&
        normalized.includes("where id = $1 and status = 'ACTIVE'")
      ) {
        const row =
          options.catalogueStoreDetail && options.catalogueStoreDetail.id === values[0]
            ? options.catalogueStoreDetail
            : null
        return { rows: row ? [{ ...row }] : [], rowCount: row ? 1 : 0 }
      }
      return { rows: [], rowCount: 0 }
    },
  }

  const database = {
    withTransaction: async <T>(
      _options: unknown,
      work: (value: typeof transaction) => Promise<T>,
    ): Promise<T> => work(transaction),
  } as unknown as DatabaseService

  const storage = {
    provider: "fake",
    configured: options.storageConfigured ?? true,
    publicMediaConfigured: options.publicMediaConfigured ?? true,
    presignUpload(input: Record<string, unknown>) {
      presignCalls.push(input)
      if (options.presignError) throw new Error("storage failed")
      return {
        url: "https://storage.test/public-upload",
        expiresAt: "2026-12-21T00:10:00.000Z",
        headers: { "content-type": String(input.contentType) },
        publicUrl: "https://media.hivorr.test/products/1.jpg",
      }
    },
  } as unknown as ObjectStorage

  return {
    stores: new MarketStoresService(database),
    products: new MarketProductsService(database),
    media: new MarketMediaService(database, storage),
    catalogue: new MarketCatalogueService(database),
    audits,
    queries,
    clientQueries,
    inserts,
    updates,
    presignCalls,
  }
}
