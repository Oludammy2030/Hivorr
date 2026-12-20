import { describe, expect, it } from "vitest"

import type { DatabaseService } from "../server/src/db/database.service"
import { findEp02AuditAction } from "../server/src/modules/platform/audit-actions"
import {
  NOTIFICATION_AUDIT_ACTIONS,
  NotificationsService,
} from "../server/src/modules/messaging/notifications.service"
import { encodeCursor } from "../server/src/common/pagination"

const ACCOUNT_A = "11111111-1111-4111-8111-111111111111"
const USER_A = "22222222-2222-4222-8222-222222222222"
const ACCOUNT_B = "33333333-3333-4333-8333-333333333333"
const USER_B = "44444444-4444-4444-8444-444444444444"
const NOTIFICATION_1 = "01900000-0000-7000-8000-000000000101"
const NOTIFICATION_2 = "01900000-0000-7000-8000-000000000102"
const NOTIFICATION_3 = "01900000-0000-7000-8000-000000000103"
const OTHER_NOTIFICATION = "01900000-0000-7000-8000-000000000104"
const NOW = "2026-12-20T10:00:00.000Z"
const EARLIER = "2026-12-20T09:00:00.000Z"
const LATEST = "2026-12-20T11:00:00.000Z"

const context = {
  audience: "app" as const,
  environment: "staging" as const,
  ip: "127.0.0.1",
  userAgent: "vitest",
  correlationId: "corr-notifications",
}

const actorA = { accountId: ACCOUNT_A, userId: USER_A, context }
const actorB = { accountId: ACCOUNT_B, userId: USER_B, context }

interface NotificationRow {
  id: string
  recipient_account_id: string
  event_type: string
  template_key: string
  template_version: number
  title: string
  body: string
  read_at: Date | string | null
  created_at: Date | string
}

function row(overrides: Partial<NotificationRow> = {}): NotificationRow {
  return {
    id: NOTIFICATION_1,
    recipient_account_id: ACCOUNT_A,
    event_type: "milestone.submitted",
    template_key: "milestone.submitted",
    template_version: 1,
    title: "Deliverable submitted",
    body: "A deliverable has been submitted for your review.",
    read_at: null,
    created_at: NOW,
    ...overrides,
  }
}

function harness(initial: readonly NotificationRow[] = []) {
  const rows = new Map(initial.map((entry) => [entry.id, { ...entry }]))
  const audits: unknown[][] = []
  let now = LATEST

  const client = {
    async query(text: string, values: readonly unknown[] = []) {
      if (text.includes("insert into platform.audit_log")) {
        audits.push([...values])
        return { rows: [], rowCount: 1 }
      }
      if (text.includes("from messaging.notifications") && text.includes("for update")) {
        const found = rows.get(String(values[0]))
        if (!found || found.recipient_account_id !== values[1]) {
          return { rows: [], rowCount: 0 }
        }
        return { rows: [{ ...found }], rowCount: 1 }
      }
      if (text.includes("update messaging.notifications") && text.includes("set read_at")) {
        const found = rows.get(String(values[0]))
        if (!found || found.recipient_account_id !== values[1]) {
          return { rows: [], rowCount: 0 }
        }
        found.read_at = new Date(now)
        return { rows: [{ ...found }], rowCount: 1 }
      }
      if (
        text.includes("from messaging.notifications") &&
        text.includes("recipient_account_id = $1")
      ) {
        const accountId = String(values[0])
        const cursorCreatedAt = values[1] as string | null
        const cursorId = values[2] as string | null
        const limit = Number(values[3])
        const visible = [...rows.values()]
          .filter((entry) => entry.recipient_account_id === accountId)
          .filter((entry) => {
            if (!cursorCreatedAt || !cursorId) return true
            const createdAt = new Date(entry.created_at).toISOString()
            return (
              createdAt < cursorCreatedAt || (createdAt === cursorCreatedAt && entry.id < cursorId)
            )
          })
          .sort((left, right) => {
            const byTime =
              new Date(right.created_at).getTime() - new Date(left.created_at).getTime()
            return byTime !== 0 ? byTime : right.id.localeCompare(left.id)
          })
          .slice(0, limit)
          .map((entry) => ({ ...entry }))
        return { rows: visible, rowCount: visible.length }
      }
      return { rows: [], rowCount: 0 }
    },
  }

  const transaction = { client, query: client.query }
  const database = {
    withTransaction: async <T>(
      _options: unknown,
      work: (value: typeof transaction) => Promise<T>,
    ): Promise<T> => work(transaction),
  } as unknown as DatabaseService

  return {
    service: new NotificationsService(database),
    rows,
    audits,
    setNow(value: string) {
      now = value
    },
  }
}

describe("notifications service — own feed and pagination", () => {
  it("lists only the caller's notifications newest first with a stable cursor", async () => {
    const h = harness([
      row({ id: NOTIFICATION_1, created_at: EARLIER }),
      row({ id: NOTIFICATION_2, created_at: NOW }),
      row({ id: NOTIFICATION_3, created_at: LATEST }),
      row({
        id: OTHER_NOTIFICATION,
        recipient_account_id: ACCOUNT_B,
        created_at: LATEST,
        title: "Other account notification",
      }),
    ])

    const first = await h.service.listNotifications({ ...actorA, limit: 2 })
    expect(first.data.map((item) => item.id)).toEqual([NOTIFICATION_3, NOTIFICATION_2])
    expect(first.page.hasMore).toBe(true)
    expect(first.page.nextCursor).not.toBeNull()
    expect(JSON.stringify(first)).not.toContain("Other account notification")

    const second = await h.service.listNotifications({
      ...actorA,
      limit: 2,
      cursor: first.page.nextCursor ?? undefined,
    })
    expect(second.data.map((item) => item.id)).toEqual([NOTIFICATION_1])
    expect(second.page).toEqual({ hasMore: false, nextCursor: null })

    const other = await h.service.listNotifications({ ...actorB, limit: 10 })
    expect(other.data.map((item) => item.id)).toEqual([OTHER_NOTIFICATION])
  })

  it("rejects a malformed cursor", async () => {
    const h = harness([row()])
    await expect(
      h.service.listNotifications({ ...actorA, limit: 10, cursor: "not-a-valid-cursor" }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
    await expect(
      h.service.listNotifications({
        ...actorA,
        limit: 10,
        cursor: encodeCursor("missing-id"),
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", statusCode: 400 })
  })
})

describe("notifications service — mark read and audit", () => {
  it("marks an owned notification read once and audits only the read marker", async () => {
    const h = harness([row()])
    const marked = await h.service.markRead({ ...actorA, notificationId: NOTIFICATION_1 })
    expect(marked).toMatchObject({
      id: NOTIFICATION_1,
      recipientAccountId: ACCOUNT_A,
      readAt: LATEST,
    })
    expect(h.audits).toHaveLength(1)
    expect(h.audits[0]?.[4]).toBe(NOTIFICATION_AUDIT_ACTIONS.readMarked)
    expect(h.audits[0]?.[5]).toBe("notification")
    expect(h.audits[0]?.[6]).toBe(NOTIFICATION_1)
    expect(JSON.parse(String(h.audits[0]?.[7]))).toEqual({ readAt: null })
    expect(JSON.parse(String(h.audits[0]?.[8]))).toEqual({ readAt: LATEST })
    expect(JSON.stringify(h.audits)).not.toContain("Deliverable submitted")
    expect(JSON.stringify(h.audits)).not.toContain("submitted for your review")

    h.setNow("2026-12-20T12:00:00.000Z")
    const again = await h.service.markRead({ ...actorA, notificationId: NOTIFICATION_1 })
    expect(again.readAt).toBe(LATEST)
    expect(h.audits).toHaveLength(1)
  })

  it("hides another account's notification and invalid ids behind not-found", async () => {
    const h = harness([row()])
    await expect(
      h.service.markRead({ ...actorB, notificationId: NOTIFICATION_1 }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    await expect(
      h.service.markRead({ ...actorA, notificationId: "not-a-uuid" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 })
    expect(h.audits).toHaveLength(0)
    expect(h.rows.get(NOTIFICATION_1)?.read_at).toBeNull()
  })

  it("declares the notification read audit action", () => {
    expect(findEp02AuditAction(NOTIFICATION_AUDIT_ACTIONS.readMarked)).toBeDefined()
  })
})
