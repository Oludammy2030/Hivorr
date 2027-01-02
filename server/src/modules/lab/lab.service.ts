import { Inject, Injectable } from "@nestjs/common"

import { DatabaseService } from "../../db/database.service"
import {
  assertLabText,
  canTransitionLabProject,
  isLabProjectStatus,
  validateLabAssetInput,
  validateLabBrandKitInput,
  validateLabExportInput,
  validateLabProjectInput,
  validateLabTemplateInput,
  type LabProjectStatus,
} from "../../domain/lab"

export interface LabProjectView {
  readonly id: string
  readonly ownerAccountId: string
  readonly title: string
  readonly status: LabProjectStatus
  readonly templateId: string | null
  readonly brandKitId: string | null
  readonly sourceModule: string | null
  readonly sourceEntityId: string | null
  readonly createdAt: string
}

interface ProjectRow {
  id: string
  owner_account_id: string
  title: string
  status: LabProjectStatus
  template_id: string | null
  brand_kit_id: string | null
  source_module: string | null
  source_entity_id: string | null
  created_at: string | Date
}

function toIso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : value
}

function projectView(row: ProjectRow): LabProjectView {
  return {
    id: row.id,
    ownerAccountId: row.owner_account_id,
    title: row.title,
    status: row.status,
    templateId: row.template_id,
    brandKitId: row.brand_kit_id,
    sourceModule: row.source_module,
    sourceEntityId: row.source_entity_id,
    createdAt: toIso(row.created_at),
  }
}

const PROJECT_COLUMNS =
  "id, owner_account_id, title, status, template_id, brand_kit_id, source_module, source_entity_id, created_at"

/**
 * Hivorr Lab public service contract foundation (EP-09-002).
 *
 * Metadata/repository operations only: no rendering, binary content, AI
 * provider, HTTP controller or UI. Every operation runs in a caller-identity
 * transaction so RLS binds rows to the session account/user.
 */
@Injectable()
export class LabService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  async createProject(input: {
    readonly accountId: string
    readonly userId: string
    readonly title: string
    readonly templateId?: string | null
    readonly brandKitId?: string | null
    readonly sourceModule?: string | null
    readonly sourceEntityId?: string | null
  }): Promise<LabProjectView> {
    const { title } = validateLabProjectInput(input)
    return this.database.withTransaction(
      { identity: { accountId: input.accountId, userId: input.userId } },
      async (transaction) => {
        const result = await transaction.query<ProjectRow>(
          `insert into lab.projects
             (owner_account_id, title, template_id, brand_kit_id, source_module, source_entity_id, created_by_user_id)
           values ($1, $2, $3, $4, $5, $6, $7)
           returning ${PROJECT_COLUMNS}`,
          [
            input.accountId,
            title,
            input.templateId ?? null,
            input.brandKitId ?? null,
            input.sourceModule ?? null,
            input.sourceEntityId ?? null,
            input.userId,
          ],
        )
        return projectView(result.rows[0]!)
      },
    )
  }

  async listProjects(accountId: string, userId: string): Promise<LabProjectView[]> {
    return this.database.withTransaction(
      { identity: { accountId, userId } },
      async (transaction) => {
        const result = await transaction.query<ProjectRow>(
          `select ${PROJECT_COLUMNS} from lab.projects
          where owner_account_id = $1 order by created_at desc`,
          [accountId],
        )
        return result.rows.map(projectView)
      },
    )
  }

  async transitionProjectStatus(input: {
    readonly accountId: string
    readonly userId: string
    readonly projectId: string
    readonly status: string
  }): Promise<LabProjectView> {
    const targetStatus = input.status
    if (!isLabProjectStatus(targetStatus)) throw new RangeError("Unknown Lab project status.")
    return this.database.withTransaction(
      { identity: { accountId: input.accountId, userId: input.userId } },
      async (transaction) => {
        const current = await transaction.query<ProjectRow>(
          `select ${PROJECT_COLUMNS} from lab.projects
            where id = $1 and owner_account_id = $2`,
          [input.projectId, input.accountId],
        )
        const row = current.rows[0]
        if (!row) throw new Error("Lab project not found.")
        if (!canTransitionLabProject(row.status, targetStatus)) {
          throw new RangeError(`Illegal Lab project transition ${row.status} -> ${targetStatus}.`)
        }
        const updated = await transaction.query<ProjectRow>(
          `update lab.projects set status = $3, updated_at = now()
            where id = $1 and owner_account_id = $2
            returning ${PROJECT_COLUMNS}`,
          [input.projectId, input.accountId, targetStatus],
        )
        return projectView(updated.rows[0]!)
      },
    )
  }

  async createTemplate(input: {
    readonly accountId: string
    readonly userId: string
    readonly name: string
    readonly category: string
  }): Promise<{ readonly id: string; readonly name: string; readonly category: string }> {
    const { name, category } = validateLabTemplateInput(input)
    return this.database.withTransaction(
      { identity: { accountId: input.accountId, userId: input.userId } },
      async (transaction) => {
        const result = await transaction.query<{ id: string; name: string; category: string }>(
          `insert into lab.templates (owner_account_id, name, category)
           values ($1, $2, $3) returning id, name, category`,
          [input.accountId, name, category],
        )
        return result.rows[0]!
      },
    )
  }

  async createBrandKit(input: {
    readonly accountId: string
    readonly userId: string
    readonly name: string
  }): Promise<{ readonly id: string; readonly name: string }> {
    const { name } = validateLabBrandKitInput(input)
    return this.database.withTransaction(
      { identity: { accountId: input.accountId, userId: input.userId } },
      async (transaction) => {
        const result = await transaction.query<{ id: string; name: string }>(
          `insert into lab.brand_kits (owner_account_id, name)
           values ($1, $2) returning id, name`,
          [input.accountId, name],
        )
        return result.rows[0]!
      },
    )
  }

  async registerAssetMetadata(input: {
    readonly accountId: string
    readonly userId: string
    readonly projectId: string
    readonly kind: string
    readonly format: string
    readonly storageKey: string
    readonly sha256?: string
    readonly versionNumber?: number
  }): Promise<{ readonly id: string; readonly status: string }> {
    const { storageKey } = validateLabAssetInput(input)
    return this.database.withTransaction(
      { identity: { accountId: input.accountId, userId: input.userId } },
      async (transaction) => {
        const result = await transaction.query<{ id: string; status: string }>(
          `insert into lab.assets
             (owner_account_id, project_id, kind, format, storage_key, sha256, version_number)
           values ($1, $2, $3, $4, $5, $6, $7)
           returning id, status`,
          [
            input.accountId,
            input.projectId,
            input.kind,
            input.format,
            storageKey,
            input.sha256 ?? null,
            input.versionNumber ?? 1,
          ],
        )
        return result.rows[0]!
      },
    )
  }

  async enqueueExportJob(input: {
    readonly accountId: string
    readonly userId: string
    readonly projectId: string
    readonly format: string
    readonly idempotencyKey: string
  }): Promise<{ readonly id: string; readonly status: string; readonly format: string }> {
    const idempotencyKey = input.idempotencyKey.trim()
    validateLabExportInput({ ...input, idempotencyKey })
    return this.database.withTransaction(
      { identity: { accountId: input.accountId, userId: input.userId } },
      async (transaction) => {
        const inserted = await transaction.query<{
          id: string
          status: string
          format: string
          project_id: string
        }>(
          `insert into lab.export_jobs (owner_account_id, project_id, format, idempotency_key)
           values ($1, $2, $3, $4)
           on conflict (owner_account_id, idempotency_key) do nothing
           returning id, status, format, project_id`,
          [input.accountId, input.projectId, input.format, idempotencyKey],
        )
        const row =
          inserted.rows[0] ??
          (
            await transaction.query<{
              id: string
              status: string
              format: string
              project_id: string
            }>(
              `select id, status, format, project_id from lab.export_jobs
                where owner_account_id = $1 and idempotency_key = $2`,
              [input.accountId, idempotencyKey],
            )
          ).rows[0]
        if (!row) throw new Error("Lab export job could not be created.")
        if (row.project_id !== input.projectId || row.format !== input.format) {
          throw new RangeError("Idempotency key was already used for a different export job.")
        }
        return { id: row.id, status: row.status, format: row.format }
      },
    )
  }
}
