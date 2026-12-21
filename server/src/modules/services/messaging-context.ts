import type { TransactionContext } from "../../db/transaction"

/**
 * Services-owned context resolver for messaging threads (EP-03-040).
 *
 * Messaging never reads services tables directly. This narrow public helper
 * resolves the two parties of a job, engagement or milestone context and
 * returns null when the context does not exist or the caller is not a party.
 * The caller must still enforce not-found semantics and create participants
 * from the returned pair.
 */
export type ServicesMessagingContextType = "job" | "engagement" | "milestone"

export interface ServicesMessagingContext {
  readonly participants: readonly [string, string]
}

interface EngagementContextRow {
  client_account_id: string
  professional_account_id: string
}

interface JobContextRow {
  client_account_id: string
}

interface ProfessionalRow {
  professional_account_id: string
}

function distinctPair(first: string, second: string): readonly [string, string] | null {
  if (!first || !second || first === second) return null
  return [first, second]
}

export async function resolveServicesMessagingContextInTransaction(
  transaction: TransactionContext,
  input: {
    readonly contextType: ServicesMessagingContextType
    readonly contextId: string
    readonly accountId: string
  },
): Promise<ServicesMessagingContext | null> {
  if (input.contextType === "engagement") {
    const result = await transaction.query<EngagementContextRow>(
      `select client_account_id, professional_account_id
         from services.engagements
        where id = $1`,
      [input.contextId],
    )
    const row = result.rows[0]
    if (!row) return null
    if (
      row.client_account_id !== input.accountId &&
      row.professional_account_id !== input.accountId
    ) {
      return null
    }
    const participants = distinctPair(row.client_account_id, row.professional_account_id)
    return participants ? { participants } : null
  }

  if (input.contextType === "milestone") {
    const result = await transaction.query<EngagementContextRow>(
      `select e.client_account_id, e.professional_account_id
         from services.milestones m
         join services.engagements e on e.id = m.engagement_id
        where m.id = $1`,
      [input.contextId],
    )
    const row = result.rows[0]
    if (!row) return null
    if (
      row.client_account_id !== input.accountId &&
      row.professional_account_id !== input.accountId
    ) {
      return null
    }
    const participants = distinctPair(row.client_account_id, row.professional_account_id)
    return participants ? { participants } : null
  }

  // Job context: the job client and the job's current professional. The
  // current professional is the professional on an active engagement, else
  // the single accepted application not yet tied to an engagement, else the
  // professional on the most recent completed engagement. Cancelled
  // engagements never grant job-context access, and an ambiguous set of
  // accepted applications returns no context rather than picking one.
  const job = await transaction.query<JobContextRow>(
    `select client_account_id
       from services.jobs
      where id = $1`,
    [input.contextId],
  )
  const jobRow = job.rows[0]
  if (!jobRow) return null

  const activeEngagement = await transaction.query<ProfessionalRow>(
    `select professional_account_id
       from services.engagements
      where job_id = $1
        and status in ('PENDING_FUNDING', 'ACTIVE', 'DISPUTED')
      order by created_at desc, id desc
      limit 1`,
    [input.contextId],
  )
  let professionalAccountId = activeEngagement.rows[0]?.professional_account_id ?? null
  if (!professionalAccountId) {
    const acceptedApplications = await transaction.query<ProfessionalRow>(
      `select a.professional_account_id
         from services.applications a
        where a.job_id = $1
          and a.status = 'ACCEPTED'
          and not exists (
            select 1
              from services.engagements e
             where e.application_id = a.id
          )
        order by a.created_at desc, a.id desc
        limit 2`,
      [input.contextId],
    )
    if (acceptedApplications.rows.length > 1) return null
    professionalAccountId = acceptedApplications.rows[0]?.professional_account_id ?? null
  }
  if (!professionalAccountId) {
    const completedEngagement = await transaction.query<ProfessionalRow>(
      `select professional_account_id
         from services.engagements
        where job_id = $1 and status = 'COMPLETED'
        order by created_at desc, id desc
        limit 1`,
      [input.contextId],
    )
    professionalAccountId = completedEngagement.rows[0]?.professional_account_id ?? null
  }
  if (!professionalAccountId) return null
  if (jobRow.client_account_id !== input.accountId && professionalAccountId !== input.accountId) {
    return null
  }
  const participants = distinctPair(jobRow.client_account_id, professionalAccountId)
  return participants ? { participants } : null
}
