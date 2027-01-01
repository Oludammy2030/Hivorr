import { Inject, Injectable } from "@nestjs/common"
import type { CapabilityId, ModuleId } from "@hivorr/shared"
import type { PoolClient } from "pg"

import type { AccessContext } from "../../domain/capabilities"
import {
  listModuleHubEntries,
  type ModuleEligibilityBaseline,
  type ModuleHubEntryView,
  type ModuleRegistryEntry,
  type ModuleSurface,
} from "../../domain/module-registry"
import { DatabaseService } from "../../db/database.service"

interface ModuleRegistryRow {
  id: ModuleId
  kind: "module"
  display_name: string
  description: string
  icon_token: string
  accent_token: string
  route_base: string
  required_capability: CapabilityId
  eligibility: ModuleEligibilityBaseline
  availability_state: "hidden" | "available"
  surface: ModuleSurface
  sort_order: number
  enabled: boolean
}

function toEntry(row: ModuleRegistryRow): ModuleRegistryEntry {
  return {
    id: row.id,
    kind: row.kind,
    displayName: row.display_name,
    description: row.description,
    iconToken: row.icon_token,
    accentToken: row.accent_token,
    routeBase: row.route_base,
    requiredCapability: row.required_capability,
    eligibility: row.eligibility,
    availabilityState: row.availability_state,
    surface: row.surface,
    sortOrder: row.sort_order,
    enabled: row.enabled,
  }
}

/**
 * Read-only projection of `platform.module_registry` for the authenticated
 * Central Module Hub. Availability is computed per caller from the descriptor
 * state and the capability engine; hidden/unreleased descriptors are omitted.
 */
@Injectable()
export class ModuleRegistryService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  async listForAccess(context: AccessContext, client?: PoolClient): Promise<ModuleHubEntryView[]> {
    const query = async (queryClient: PoolClient) => {
      const result = await queryClient.query<ModuleRegistryRow>(
        `select id, kind, display_name, description, icon_token, accent_token,
                route_base, required_capability, eligibility, availability_state,
                surface, sort_order, enabled
           from platform.module_registry
          where enabled and availability_state = 'available'
          order by sort_order, id`,
      )
      return result.rows
    }
    const rows = client
      ? await query(client)
      : await this.database.withTransaction({}, (transaction) => query(transaction.client))
    return listModuleHubEntries(rows.map(toEntry), context)
  }
}
