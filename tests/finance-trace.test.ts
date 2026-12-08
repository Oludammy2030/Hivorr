import type { PoolClient } from "pg"
import { describe, expect, it } from "vitest"

import { ApiError } from "../server/src/common/errors"
import {
  MAXIMUM_TRACE_CORRELATION_LENGTH,
  MINIMUM_TRACE_CORRELATION_LENGTH,
  buildFinancialTrace,
  readFinancialTrace,
} from "../server/src/modules/finance"

/**
 * Financial trace mapping (EP-02-056).
 *
 * The database returns five sections keyed by name. These tests fix the mapping
 * — snake_case to camelCase, timestamp normalisation, null handling — and the
 * two behaviours that are easy to break silently: an empty section is an answer,
 * and an invalid correlation id never reaches the database.
 */

const CORRELATION_ID = "corr-trace-0001"
const ACTOR_ID = "11111111-1111-4111-8111-111111111111"

interface QueryCall {
  readonly text: string
  readonly values: readonly unknown[] | undefined
}

function recordingClient(rows: Array<{ section: string; payload: unknown }>): {
  client: PoolClient
  calls: QueryCall[]
} {
  const calls: QueryCall[] = []
  const client = {
    query: async (text: string, values?: readonly unknown[]) => {
      calls.push({ text, values })
      return { rows }
    },
  } as unknown as PoolClient
  return { client, calls }
}

describe("buildFinancialTrace", () => {
  it("maps every section to its view without dropping a link", () => {
    const trace = buildFinancialTrace(CORRELATION_ID, {
      audit: [
        {
          id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          occurred_at: new Date("2026-12-08T10:00:00.000Z"),
          actor_type: "admin",
          actor_id: ACTOR_ID,
          action: "finance.trace_read",
          target_type: "correlation",
          target_id: CORRELATION_ID,
          before_summary: null,
          after_summary: { audit: 1 },
          reason: null,
          capability: "admin.report.read",
        },
      ],
      entry: [
        {
          id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
          kind: "deposit",
          reference: "TRACE-DEP-1",
          currency: "NGN",
          activity_id: null,
          created_by: ACTOR_ID,
          reverses_entry_id: null,
          created_at: "2026-12-08T10:00:01.000Z",
        },
      ],
      posting: [
        {
          id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
          entry_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
          ledger_account_id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
          direction: "debit",
          amount: "100.0000",
          currency: "NGN",
          created_at: "2026-12-08T10:00:02.000Z",
        },
      ],
      provider_reference: [
        {
          id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
          provider: "paystack",
          provider_reference: "PS-TRACE-1",
          direction: "deposit",
          status: "posted",
          amount: "100.0000",
          currency: "NGN",
          journal_entry_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
          created_at: "2026-12-08T10:00:03.000Z",
        },
      ],
      reconciliation_item: [
        {
          id: "ffffffff-ffff-4fff-8fff-ffffffffffff",
          run_id: "99999999-9999-4999-8999-999999999999",
          provider_reference: "PS-TRACE-1",
          journal_entry_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
          item_type: "amount_mismatch",
          provider_amount: "100.0000",
          ledger_amount: "90.0000",
          difference: "10.0000",
          resolution: null,
          resolved_at: null,
          created_at: "2026-12-08T10:00:04.000Z",
        },
      ],
    })

    expect(trace).toEqual({
      correlationId: CORRELATION_ID,
      audit: [
        {
          id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          occurredAt: "2026-12-08T10:00:00.000Z",
          actorType: "admin",
          actorId: ACTOR_ID,
          action: "finance.trace_read",
          targetType: "correlation",
          targetId: CORRELATION_ID,
          beforeSummary: null,
          afterSummary: { audit: 1 },
          reason: null,
          capability: "admin.report.read",
        },
      ],
      entries: [
        {
          id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
          kind: "deposit",
          reference: "TRACE-DEP-1",
          currency: "NGN",
          activityId: null,
          createdBy: ACTOR_ID,
          reversesEntryId: null,
          createdAt: "2026-12-08T10:00:01.000Z",
        },
      ],
      postings: [
        {
          id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
          entryId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
          ledgerAccountId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
          direction: "debit",
          amount: "100.0000",
          currency: "NGN",
          createdAt: "2026-12-08T10:00:02.000Z",
        },
      ],
      providerReferences: [
        {
          id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
          provider: "paystack",
          providerReference: "PS-TRACE-1",
          direction: "deposit",
          status: "posted",
          amount: "100.0000",
          currency: "NGN",
          journalEntryId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
          createdAt: "2026-12-08T10:00:03.000Z",
        },
      ],
      reconciliationItems: [
        {
          id: "ffffffff-ffff-4fff-8fff-ffffffffffff",
          runId: "99999999-9999-4999-8999-999999999999",
          providerReference: "PS-TRACE-1",
          journalEntryId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
          itemType: "amount_mismatch",
          providerAmount: "100.0000",
          ledgerAmount: "90.0000",
          difference: "10.0000",
          resolution: null,
          resolvedAt: null,
          createdAt: "2026-12-08T10:00:04.000Z",
        },
      ],
    })
  })

  it("returns every section as an empty array when the trace has no links", () => {
    expect(buildFinancialTrace(CORRELATION_ID, {})).toEqual({
      correlationId: CORRELATION_ID,
      audit: [],
      entries: [],
      postings: [],
      providerReferences: [],
      reconciliationItems: [],
    })
  })
})

describe("readFinancialTrace", () => {
  it("reads the five sections, trims the correlation id and maps the result", async () => {
    const { client, calls } = recordingClient([
      {
        section: "audit",
        payload: [
          {
            id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
            occurred_at: "2026-12-08T10:00:00.000Z",
            actor_type: "system",
            actor_id: null,
            action: "finance.reconciliation_completed",
            target_type: "reconciliation_run",
            target_id: "99999999-9999-4999-8999-999999999999",
            before_summary: { status: "running" },
            after_summary: { status: "matched" },
            reason: null,
            capability: null,
          },
        ],
      },
      { section: "entry", payload: [] },
      { section: "posting", payload: [] },
      { section: "provider_reference", payload: [] },
      { section: "reconciliation_item", payload: [] },
    ])

    const trace = await readFinancialTrace(client, ACTOR_ID, `  ${CORRELATION_ID}  `)

    expect(calls).toEqual([
      {
        text: "select section, payload from finance.trace_correlation($1, $2)",
        values: [ACTOR_ID, CORRELATION_ID],
      },
    ])
    expect(trace.correlationId).toBe(CORRELATION_ID)
    expect(trace.audit).toHaveLength(1)
    expect(trace.audit[0]).toMatchObject({ actorType: "system", capability: null })
    expect(trace.entries).toEqual([])
  })

  it("ignores unknown sections and malformed payloads instead of inventing links", async () => {
    const { client } = recordingClient([
      { section: "audit", payload: [] },
      { section: "unexpected", payload: [{ id: "not-a-link" }] },
      { section: "entry", payload: { not: "an array" } },
    ])

    const trace = await readFinancialTrace(client, ACTOR_ID, CORRELATION_ID)

    expect(trace.audit).toEqual([])
    expect(trace.entries).toEqual([])
    expect(trace.postings).toEqual([])
  })

  it("rejects a correlation id that is too short before querying", async () => {
    const { client, calls } = recordingClient([])

    await expect(
      readFinancialTrace(client, ACTOR_ID, "x".repeat(MINIMUM_TRACE_CORRELATION_LENGTH - 1)),
    ).rejects.toMatchObject({ statusCode: 400 })
    expect(calls).toEqual([])
  })

  it("rejects a correlation id that is too long before querying", async () => {
    const { client, calls } = recordingClient([])

    await expect(
      readFinancialTrace(client, ACTOR_ID, "x".repeat(MAXIMUM_TRACE_CORRELATION_LENGTH + 1)),
    ).rejects.toBeInstanceOf(ApiError)
    expect(calls).toEqual([])
  })
})
