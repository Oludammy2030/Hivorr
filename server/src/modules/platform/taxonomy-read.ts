import type { PoolClient } from "pg"

/**
 * Transaction-scoped read of active taxonomy reference data (EP-04-011).
 *
 * Feature modules validate catalogue bindings through this interface inside
 * their own transaction; they never read `platform.taxonomy_*` tables
 * directly. Only active nodes within their effective window are returned.
 */
export interface TaxonomyReadNode {
  readonly id: string
  readonly taxonomy: string
  readonly level: string
  readonly parentId: string | null
  readonly slug: string
  readonly name: string
  readonly description: string | null
  readonly version: number
  readonly effectiveFrom: string
  readonly effectiveTo: string | null
  readonly isActive: boolean
}

export interface TaxonomyReadAttribute {
  readonly id: string
  readonly nodeId: string
  readonly key: string
  readonly label: string
  readonly dataType: string
  readonly isRequired: boolean
  readonly enumValues: readonly string[] | null
  readonly unit: string | null
  readonly sortOrder: number
}

export interface TaxonomyReadRegistry {
  readonly nodes: readonly TaxonomyReadNode[]
  readonly attributes: readonly TaxonomyReadAttribute[]
}

interface NodeRow {
  id: string
  taxonomy: string
  level: string
  parent_id: string | null
  slug: string
  name: string
  description: string | null
  version: number
  effective_from: string | Date
  effective_to: string | Date | null
  is_active: boolean
}

interface AttributeRow {
  id: string
  node_id: string
  key: string
  label: string
  data_type: string
  is_required: boolean
  enum_values: string[] | null
  unit: string | null
  sort_order: number
}

function toIso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : value
}

export async function loadActiveTaxonomy(
  client: PoolClient,
  input: { readonly taxonomy?: string | undefined } = {},
): Promise<TaxonomyReadRegistry> {
  const nodes = await client.query<NodeRow>(
    `select id, taxonomy, level, parent_id, slug, name, description,
            version, effective_from, effective_to, is_active
       from platform.taxonomy_nodes
      where is_active
        and effective_from <= now()
        and (effective_to is null or effective_to > now())
        and ($1::text is null or taxonomy = $1)
      order by taxonomy, level, name, id`,
    [input.taxonomy?.trim() || null],
  )
  const ids = nodes.rows.map((row) => row.id)
  const attributes =
    ids.length === 0
      ? { rows: [] as AttributeRow[] }
      : await client.query<AttributeRow>(
          `select id, node_id, key, label, data_type, is_required,
                  enum_values, unit, sort_order
             from platform.taxonomy_attributes
            where node_id = any($1::uuid[])
            order by node_id, sort_order, key`,
          [ids],
        )
  return {
    nodes: nodes.rows.map((row) => ({
      id: row.id,
      taxonomy: row.taxonomy,
      level: row.level,
      parentId: row.parent_id,
      slug: row.slug,
      name: row.name,
      description: row.description,
      version: row.version,
      effectiveFrom: toIso(row.effective_from),
      effectiveTo: row.effective_to === null ? null : toIso(row.effective_to),
      isActive: row.is_active,
    })),
    attributes: attributes.rows.map((row) => ({
      id: row.id,
      nodeId: row.node_id,
      key: row.key,
      label: row.label,
      dataType: row.data_type,
      isRequired: row.is_required,
      enumValues: row.enum_values,
      unit: row.unit,
      sortOrder: row.sort_order,
    })),
  }
}
