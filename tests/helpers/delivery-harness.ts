import { vi } from "vitest"

import type { DeliveryStatus, DeliveryStopStatus, EvidenceScanState } from "@hivorr/shared"

import type { DatabaseService } from "../../server/src/db/database.service"
import type { ApiConfig } from "../../server/src/config"
import type { ObjectStorage } from "../../server/src/integrations/storage"
import type { LogisticsActor } from "../../server/src/modules/logistics"
import {
  LogisticsDeliveryEvidenceService,
  LogisticsDeliveryService,
} from "../../server/src/modules/logistics"
import {
  derivePodConfirmationCode,
  hashPodConfirmationCode,
} from "../../server/src/modules/logistics/pod-confirmation"

const TEST_POD_CONFIRMATION_KEY = "DDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD="
const POD_CONFIRMATION_CONFIG = {
  podConfirmation: { key: TEST_POD_CONFIRMATION_KEY, keyId: "v1" },
} as unknown as ApiConfig

export const REQUESTER_ACCOUNT_ID = "33333333-3333-4333-8333-333333333333"
export const REQUESTER_USER_ID = "44444444-4444-4444-8444-444444444444"
export const PROVIDER_ACCOUNT_ID = "55555555-5555-4555-8555-555555555555"
export const PROVIDER_USER_ID = "66666666-6666-4666-8666-666666666666"
export const OUTSIDER_ACCOUNT_ID = "77777777-7777-4777-8777-777777777777"
export const OUTSIDER_USER_ID = "88888888-8888-4888-8888-888888888888"

export const ASSIGNMENT_ID = "01900000-0000-7000-8000-00000000a201"
export const CONTEXT_ID = "01900000-0000-7000-8000-00000000d201"
export const DELIVERY_ID = "01900000-0000-7000-8000-00000000e201"
export const STOP_ONE_ID = "01900000-0000-7000-8000-00000000e202"
export const STOP_TWO_ID = "01900000-0000-7000-8000-00000000e203"
export const LEG_ID = "01900000-0000-7000-8000-00000000e204"

export const context = {
  audience: "app" as const,
  environment: "staging" as const,
  ip: "127.0.0.1",
  userAgent: "vitest",
  correlationId: "corr-delivery",
}

export const requesterActor: LogisticsActor = {
  accountId: REQUESTER_ACCOUNT_ID,
  userId: REQUESTER_USER_ID,
  context,
}

export const riderActor: LogisticsActor = {
  accountId: PROVIDER_ACCOUNT_ID,
  userId: PROVIDER_USER_ID,
  context,
}

export const outsiderActor: LogisticsActor = {
  accountId: OUTSIDER_ACCOUNT_ID,
  userId: OUTSIDER_USER_ID,
  context,
}

interface DeliveryState {
  id: string
  assignment_id: string
  context_type: "order" | "errand"
  context_id: string
  requester_account_id: string
  provider_account_id: string
  status: DeliveryStatus
  proof_note: string | null
  proof_recorded_at: Date | null
  proof_recorded_by_account_id: string | null
  completed_at: Date | null
  created_at: Date
  updated_at: Date
}

interface StopState {
  id: string
  delivery_id: string
  sequence: number
  label: string
  status: DeliveryStopStatus
  completed_at: Date | null
  created_at: Date
  updated_at: Date
}

interface LegState {
  id: string
  delivery_id: string
  sequence: number
  status: "PENDING" | "IN_PROGRESS" | "COMPLETED" | "FAILED" | "CANCELLED"
  started_at: Date | null
  completed_at: Date | null
  created_at: Date
  updated_at: Date
}

interface EventState {
  id: string
  delivery_id: string
  context_type: "order" | "errand"
  context_id: string
  sequence: number
  event_type: string
  delivery_status: DeliveryStatus
  stop_sequence: number | null
  occurred_at: Date
}

interface EvidenceState {
  id: string
  delivery_id: string
  uploader_account_id: string
  bucket: string
  object_key: string
  content_type: string
  size_bytes: number
  sha256: string
  scan_state: EvidenceScanState
  uploaded_at: Date
  scanned_at: Date | null
  scan_detail: string | null
  scan_attempts: number
}

interface ConfirmationState {
  delivery_id: string
  code_hash: string
  key_id: string
  failed_attempts: number
  locked_until: Date | null
  used_at: Date | null
  invalidated_at: Date | null
  created_at: Date
  updated_at: Date
}

interface IdempotencyState {
  key: string
  scope: string
  request_hash: string
  response_status: number | null
  response_body: unknown
  expires_at: string
}

export interface SeedDeliveryOptions {
  readonly deliveryId?: string
  readonly assignmentId?: string
  readonly contextType?: "order" | "errand"
  readonly contextId?: string
  readonly requesterAccountId?: string
  readonly providerAccountId?: string
  readonly status?: DeliveryStatus
  readonly stops?: readonly {
    readonly id?: string
    readonly label: string
    readonly status: DeliveryStopStatus
  }[]
  readonly legStatus?: LegState["status"]
  readonly proofNote?: string | null
  readonly proofRecordedAt?: Date | null
  readonly completedAt?: Date | null
  readonly evidence?: readonly {
    readonly id?: string
    readonly scanState: EvidenceScanState
    readonly contentType?: string
    readonly sizeBytes?: number
    readonly sha256?: string
    readonly objectKey?: string
  }[]
  readonly seedInitialEvent?: boolean
}

export interface DeliveryHarnessOptions {
  readonly activities?: readonly { activity_id: string; state: string }[]
  readonly verification?: Readonly<Record<string, string>>
  readonly kycTier?: string
  readonly storageConfigured?: boolean
}

function normalize(text: string): string {
  return text.replace(/\s+/g, " ").trim()
}

function copyDelivery(row: DeliveryState): Record<string, unknown> {
  return { ...row }
}

function copyStop(row: StopState): Record<string, unknown> {
  return {
    id: row.id,
    delivery_id: row.delivery_id,
    sequence: row.sequence,
    label: row.label,
    status: row.status,
    completed_at: row.completed_at,
  }
}

function copyLeg(row: LegState): Record<string, unknown> {
  return {
    id: row.id,
    delivery_id: row.delivery_id,
    sequence: row.sequence,
    status: row.status,
    started_at: row.started_at,
    completed_at: row.completed_at,
  }
}

function copyEvent(row: EventState): Record<string, unknown> {
  return {
    id: row.id,
    delivery_id: row.delivery_id,
    context_type: row.context_type,
    context_id: row.context_id,
    sequence: row.sequence,
    event_type: row.event_type,
    delivery_status: row.delivery_status,
    stop_sequence: row.stop_sequence,
    occurred_at: row.occurred_at,
  }
}

function copyEvidence(row: EvidenceState): Record<string, unknown> {
  return {
    id: row.id,
    delivery_id: row.delivery_id,
    uploader_account_id: row.uploader_account_id,
    bucket: row.bucket,
    object_key: row.object_key,
    content_type: row.content_type,
    size_bytes: row.size_bytes,
    sha256: row.sha256,
    scan_state: row.scan_state,
    uploaded_at: row.uploaded_at,
    scanned_at: row.scanned_at,
    scan_detail: row.scan_detail,
    scan_attempts: row.scan_attempts,
  }
}

export function createDeliveryHarness(options: DeliveryHarnessOptions = {}) {
  let tick = 0
  let clockOffsetMs = 0
  let sequence = 800
  const base = new Date("2026-12-23T00:00:00.000Z")
  const currentNow = (): Date => new Date(base.getTime() + tick * 1_000 + clockOffsetMs)
  const nextNow = (): Date => {
    tick += 1
    return new Date(base.getTime() + tick * 1_000 + clockOffsetMs)
  }
  const nextId = (): string => {
    sequence += 1
    return `01900000-0000-7000-8000-${String(sequence).padStart(12, "0")}`
  }

  const state = {
    assignments: new Map<
      string,
      {
        id: string
        status: string
        provider_account_id: string
        started_at: Date | null
        completed_at: Date | null
      }
    >(),
    deliveries: new Map<string, DeliveryState>(),
    stops: new Map<string, StopState>(),
    legs: new Map<string, LegState>(),
    events: [] as EventState[],
    evidence: new Map<string, EvidenceState>(),
    confirmations: new Map<string, ConfirmationState>(),
    idempotency: new Map<string, IdempotencyState>(),
  }
  const audits: unknown[][] = []
  const outbox: {
    eventType: string
    aggregateType: string
    aggregateId: string
    payload: unknown
  }[] = []
  const uploadCalls: unknown[] = []
  const downloadCalls: unknown[] = []
  let activities = (
    options.activities ?? [{ activity_id: "logistics.provide", state: "ACTIVE" }]
  ).map((entry) => ({ ...entry }))
  const verification = options.verification ?? {
    identity: "APPROVED",
    logistics: "APPROVED",
  }
  const kycTier = options.kycTier ?? "tier_1"

  function seedDelivery(seed: SeedDeliveryOptions = {}) {
    const now = nextNow()
    const deliveryId = seed.deliveryId ?? DELIVERY_ID
    const status = seed.status ?? "ASSIGNED"
    const completedAt =
      seed.completedAt !== undefined ? seed.completedAt : status === "DELIVERED" ? now : null
    const proofRecordedAt =
      seed.proofRecordedAt !== undefined
        ? seed.proofRecordedAt
        : status === "DELIVERED"
          ? now
          : null
    const delivery: DeliveryState = {
      id: deliveryId,
      assignment_id: seed.assignmentId ?? ASSIGNMENT_ID,
      context_type: seed.contextType ?? "order",
      context_id: seed.contextId ?? CONTEXT_ID,
      requester_account_id: seed.requesterAccountId ?? REQUESTER_ACCOUNT_ID,
      provider_account_id: seed.providerAccountId ?? PROVIDER_ACCOUNT_ID,
      status,
      proof_note: seed.proofNote ?? null,
      proof_recorded_at: proofRecordedAt,
      proof_recorded_by_account_id: proofRecordedAt
        ? (seed.providerAccountId ?? PROVIDER_ACCOUNT_ID)
        : null,
      completed_at: completedAt,
      created_at: now,
      updated_at: now,
    }
    state.deliveries.set(delivery.id, delivery)
    const confirmationCode = derivePodConfirmationCode(TEST_POD_CONFIRMATION_KEY, delivery.id)
    state.confirmations.set(delivery.id, {
      delivery_id: delivery.id,
      code_hash: hashPodConfirmationCode(TEST_POD_CONFIRMATION_KEY, delivery.id, confirmationCode),
      key_id: "v1",
      failed_attempts: 0,
      locked_until: null,
      used_at: status === "DELIVERED" ? now : null,
      invalidated_at: status === "FAILED" || status === "CANCELLED" ? now : null,
      created_at: now,
      updated_at: now,
    })
    const assignmentStatus =
      status === "DELIVERED" ? "COMPLETED" : status === "ASSIGNED" ? "ACCEPTED" : "IN_PROGRESS"
    state.assignments.set(delivery.assignment_id, {
      id: delivery.assignment_id,
      status: assignmentStatus,
      provider_account_id: delivery.provider_account_id,
      started_at: assignmentStatus === "ACCEPTED" ? null : now,
      completed_at: assignmentStatus === "COMPLETED" ? now : null,
    })

    const stops = seed.stops ?? [
      { id: STOP_ONE_ID, label: "Lagos Storefront", status: "PENDING" as const },
      { id: STOP_TWO_ID, label: "Lagos, Lagos", status: "PENDING" as const },
    ]
    stops.forEach((entry, index) => {
      const stop: StopState = {
        id: entry.id ?? (index === 0 ? STOP_ONE_ID : `${STOP_TWO_ID.slice(0, -2)}${index + 10}`),
        delivery_id: delivery.id,
        sequence: index + 1,
        label: entry.label,
        status: entry.status,
        completed_at: entry.status === "COMPLETED" ? now : null,
        created_at: now,
        updated_at: now,
      }
      state.stops.set(stop.id, stop)
    })
    const leg: LegState = {
      id: seed.deliveryId ? nextId() : LEG_ID,
      delivery_id: delivery.id,
      sequence: 1,
      status: seed.legStatus ?? (status === "DELIVERED" ? "COMPLETED" : "PENDING"),
      started_at:
        (seed.legStatus ?? (status === "DELIVERED" ? "COMPLETED" : "PENDING")) === "PENDING"
          ? null
          : now,
      completed_at:
        (seed.legStatus ?? (status === "DELIVERED" ? "COMPLETED" : "PENDING")) === "COMPLETED"
          ? now
          : null,
      created_at: now,
      updated_at: now,
    }
    state.legs.set(leg.id, leg)
    if (seed.seedInitialEvent !== false) {
      state.events.push({
        id: nextId(),
        delivery_id: delivery.id,
        context_type: delivery.context_type,
        context_id: delivery.context_id,
        sequence: 1,
        event_type: "DELIVERY_STATUS_CHANGED",
        delivery_status: status,
        stop_sequence: null,
        occurred_at: now,
      })
    }
    for (const entry of seed.evidence ?? []) {
      const evidence: EvidenceState = {
        id: entry.id ?? nextId(),
        delivery_id: delivery.id,
        uploader_account_id: delivery.provider_account_id,
        bucket: "private-documents",
        object_key:
          entry.objectKey ?? `logistics/${delivery.id}/${delivery.provider_account_id}/seed`,
        content_type: entry.contentType ?? "image/jpeg",
        size_bytes: entry.sizeBytes ?? 2048,
        sha256: entry.sha256 ?? "a".repeat(64),
        scan_state: entry.scanState,
        uploaded_at: now,
        scanned_at: entry.scanState === "PENDING" ? null : now,
        scan_detail: null,
        scan_attempts: 1,
      }
      state.evidence.set(evidence.id, evidence)
    }
    return {
      deliveryId: delivery.id,
      stopIds: stops.map((entry, index) => entry.id ?? (index === 0 ? STOP_ONE_ID : STOP_TWO_ID)),
      confirmationCode,
    }
  }

  const query = async (text: string, values: readonly unknown[] = []) => {
    const q = normalize(text)

    if (q.includes("insert into platform.audit_log")) {
      audits.push([...values])
      return { rows: [], rowCount: 1 }
    }
    if (q.includes("insert into platform.outbox")) {
      const payload = typeof values[3] === "string" ? JSON.parse(String(values[3])) : values[3]
      outbox.push({
        eventType: String(values[0]),
        aggregateType: String(values[1]),
        aggregateId: String(values[2]),
        payload,
      })
      return { rows: [{ id: nextId() }], rowCount: 1 }
    }
    if (q.includes("insert into platform.idempotency_keys")) {
      const key = String(values[0])
      if (state.idempotency.has(key)) return { rows: [], rowCount: 0 }
      state.idempotency.set(key, {
        key,
        scope: String(values[1]),
        request_hash: String(values[2]),
        response_status: null,
        response_body: null,
        expires_at: String(values[3]),
      })
      return { rows: [], rowCount: 1 }
    }
    if (
      q.includes("select request_hash, response_status, response_body") &&
      q.includes("from platform.idempotency_keys")
    ) {
      const row = state.idempotency.get(String(values[0]))
      return {
        rows: row
          ? [
              {
                request_hash: row.request_hash,
                response_status: row.response_status,
                response_body: row.response_body,
              },
            ]
          : [],
        rowCount: row ? 1 : 0,
      }
    }
    if (q.includes("update platform.idempotency_keys")) {
      const row = state.idempotency.get(String(values[0]))
      if (row) {
        row.response_status = Number(values[1])
        row.response_body =
          typeof values[2] === "string" ? JSON.parse(String(values[2])) : values[2]
      }
      return { rows: [], rowCount: row ? 1 : 0 }
    }
    if (q.includes("insert into logistics.delivery_confirmation_codes")) {
      const deliveryId = String(values[0])
      if (!state.confirmations.has(deliveryId)) {
        const now = nextNow()
        state.confirmations.set(deliveryId, {
          delivery_id: deliveryId,
          code_hash: String(values[1]),
          key_id: String(values[2]),
          failed_attempts: 0,
          locked_until: null,
          used_at: null,
          invalidated_at: null,
          created_at: now,
          updated_at: now,
        })
        return { rows: [], rowCount: 1 }
      }
      return { rows: [], rowCount: 0 }
    }
    if (q.startsWith("select key_id") && q.includes("from logistics.delivery_confirmation_codes")) {
      const deliveryId = String(values[0])
      const row = state.confirmations.get(deliveryId)
      return {
        rows: row
          ? [
              {
                key_id: row.key_id,
                used_at: row.used_at,
                invalidated_at: row.invalidated_at,
              },
            ]
          : [],
        rowCount: row ? 1 : 0,
      }
    }
    if (
      q.startsWith("select code_hash, key_id") &&
      q.includes("from logistics.delivery_confirmation_codes")
    ) {
      const deliveryId = String(values[0])
      const row = state.confirmations.get(deliveryId)
      if (!row) return { rows: [], rowCount: 0 }
      const now = currentNow()
      return {
        rows: [
          {
            code_hash: row.code_hash,
            key_id: row.key_id,
            failed_attempts: row.failed_attempts,
            locked_until: row.locked_until,
            used_at: row.used_at,
            invalidated_at: row.invalidated_at,
            is_locked: row.locked_until !== null && row.locked_until > now,
          },
        ],
        rowCount: 1,
      }
    }
    if (
      q.includes("from logistics.record_delivery_confirmation_failure(") &&
      q.includes("failed_attempts, locked_until")
    ) {
      const deliveryId = String(values[0])
      const row = state.confirmations.get(deliveryId)
      if (!row || row.used_at !== null || row.invalidated_at !== null) {
        return { rows: [], rowCount: 0 }
      }
      const now = currentNow()
      if (row.locked_until !== null && row.locked_until > now) {
        return {
          rows: [{ failed_attempts: row.failed_attempts, locked_until: row.locked_until }],
          rowCount: 1,
        }
      }
      const nextAttempts = row.failed_attempts >= 5 ? 1 : row.failed_attempts + 1
      const updatedAt = nextNow()
      row.failed_attempts = nextAttempts
      row.locked_until = nextAttempts >= 5 ? new Date(updatedAt.getTime() + 15 * 60 * 1_000) : null
      row.updated_at = updatedAt
      return {
        rows: [{ failed_attempts: row.failed_attempts, locked_until: row.locked_until }],
        rowCount: 1,
      }
    }
    if (
      q.includes("logistics.consume_delivery_confirmation(") &&
      q.trimStart().startsWith("select")
    ) {
      const deliveryId = String(values[0])
      const row = state.confirmations.get(deliveryId)
      const now = currentNow()
      const consumed =
        row !== undefined &&
        row.used_at === null &&
        row.invalidated_at === null &&
        (row.locked_until === null || row.locked_until <= now)
      if (row && consumed) {
        const consumedAt = nextNow()
        row.used_at = consumedAt
        row.failed_attempts = 0
        row.locked_until = null
        row.updated_at = consumedAt
      }
      return { rows: [{ consumed }], rowCount: 1 }
    }
    if (q.includes("from identity.grants")) return { rows: [], rowCount: 0 }
    if (q.includes("from profile.activity_activations")) {
      const rows = activities
        .filter((entry) => entry.state !== "INACTIVE")
        .map((entry) => ({ ...entry }))
      return { rows, rowCount: rows.length }
    }
    if (q.includes("from profile.verification_cases")) {
      const rows = Object.entries(verification).map(([lane, state]) => ({ lane, state }))
      return { rows, rowCount: rows.length }
    }
    if (q.includes("from identity.memberships")) {
      return { rows: [{ present: true }], rowCount: 1 }
    }
    if (q.includes("from identity.accounts")) {
      return { rows: [{ kyc_tier: kycTier }], rowCount: 1 }
    }
    if (q.includes("from market.record_order_delivery_completed")) {
      return { rows: [], rowCount: 0 }
    }

    if (q.startsWith("select") && q.includes("from logistics.deliveries")) {
      if (q.includes("where id = $1 and requester_account_id = $2")) {
        const deliveryId = String(values[0])
        const accountId = String(values[1])
        const row = state.deliveries.get(deliveryId)
        const visible = row && row.requester_account_id === accountId
        return { rows: visible ? [copyDelivery(row)] : [], rowCount: visible ? 1 : 0 }
      }
      if (q.includes("where assignment_id = $1")) {
        const assignmentId = String(values[0])
        const accountId = String(values[1])
        const rows = [...state.deliveries.values()]
          .filter(
            (row) =>
              row.assignment_id === assignmentId &&
              (row.requester_account_id === accountId || row.provider_account_id === accountId),
          )
          .map(copyDelivery)
        return { rows, rowCount: rows.length }
      }
      if (q.includes("where id = $1 and (requester_account_id = $2 or provider_account_id = $2)")) {
        const deliveryId = String(values[0])
        const accountId = String(values[1])
        const row = state.deliveries.get(deliveryId)
        const visible =
          row && (row.requester_account_id === accountId || row.provider_account_id === accountId)
        return { rows: visible ? [copyDelivery(row)] : [], rowCount: visible ? 1 : 0 }
      }
      if (q.includes("where id = $1 and provider_account_id = $2")) {
        const deliveryId = String(values[0])
        const providerId = String(values[1])
        const row = state.deliveries.get(deliveryId)
        const visible = row && row.provider_account_id === providerId
        return { rows: visible ? [copyDelivery(row)] : [], rowCount: visible ? 1 : 0 }
      }
    }

    if (q.startsWith("insert into logistics.deliveries")) {
      const now = nextNow()
      const assignmentId = String(values[0])
      if (!state.assignments.has(assignmentId)) {
        state.assignments.set(assignmentId, {
          id: assignmentId,
          status: "ACCEPTED",
          provider_account_id: String(values[4]),
          started_at: null,
          completed_at: null,
        })
      }
      const delivery: DeliveryState = {
        id: nextId(),
        assignment_id: assignmentId,
        context_type: values[1] as "order" | "errand",
        context_id: String(values[2]),
        requester_account_id: String(values[3]),
        provider_account_id: String(values[4]),
        status: "ASSIGNED",
        proof_note: null,
        proof_recorded_at: null,
        proof_recorded_by_account_id: null,
        completed_at: null,
        created_at: now,
        updated_at: now,
      }
      state.deliveries.set(delivery.id, delivery)
      return { rows: [{ id: delivery.id }], rowCount: 1 }
    }

    if (
      q.startsWith("update logistics.assignments set status = $3 where id = $1 and status = $2")
    ) {
      const assignmentId = String(values[0])
      const from = String(values[1])
      const to = String(values[2])
      const row = state.assignments.get(assignmentId)
      if (!row || row.status !== from) return { rows: [], rowCount: 0 }
      const now = nextNow()
      row.status = to
      if (to === "IN_PROGRESS") row.started_at = now
      if (to === "COMPLETED") row.completed_at = now
      return {
        rows: [
          {
            id: row.id,
            started_at: row.started_at,
            completed_at: row.completed_at,
          },
        ],
        rowCount: 1,
      }
    }
    if (q.startsWith("update logistics.deliveries set status = 'DELIVERED'")) {
      const deliveryId = String(values[0])
      const note = values[1] === null ? null : String(values[1])
      const row = state.deliveries.get(deliveryId)
      if (!row) return { rows: [], rowCount: 0 }
      const now = nextNow()
      row.status = "DELIVERED"
      row.proof_note = note
      row.completed_at = now
      row.proof_recorded_at = now
      row.proof_recorded_by_account_id = row.provider_account_id
      row.updated_at = now
      return { rows: [copyDelivery(row)], rowCount: 1 }
    }
    if (q.startsWith("update logistics.deliveries set status = $3")) {
      const deliveryId = String(values[0])
      const providerId = String(values[1])
      const status = String(values[2]) as DeliveryStatus
      const row = state.deliveries.get(deliveryId)
      if (!row || row.provider_account_id !== providerId) return { rows: [], rowCount: 0 }
      row.status = status
      row.updated_at = nextNow()
      return { rows: [{ id: row.id }], rowCount: 1 }
    }

    if (q.startsWith("select") && q.includes("from logistics.delivery_stops")) {
      const deliveryId = String(values[0])
      const rows = [...state.stops.values()]
        .filter((row) => row.delivery_id === deliveryId)
        .sort((left, right) => left.sequence - right.sequence || left.id.localeCompare(right.id))
        .map(copyStop)
      return { rows, rowCount: rows.length }
    }
    if (q.startsWith("insert into logistics.delivery_stops")) {
      const deliveryId = String(values[0])
      const inserted: StopState[] = []
      for (const [seq, label] of [
        [1, String(values[1])],
        [2, String(values[2])],
      ] as const) {
        const now = nextNow()
        const stop: StopState = {
          id: nextId(),
          delivery_id: deliveryId,
          sequence: seq,
          label,
          status: "PENDING",
          completed_at: null,
          created_at: now,
          updated_at: now,
        }
        state.stops.set(stop.id, stop)
        inserted.push(stop)
      }
      return { rows: inserted.map(copyStop), rowCount: inserted.length }
    }
    if (q.startsWith("update logistics.delivery_stops s")) {
      const stopId = String(values[0])
      const status = String(values[1]) as DeliveryStopStatus
      const providerId = String(values[2])
      const stop = state.stops.get(stopId)
      if (!stop) return { rows: [], rowCount: 0 }
      const delivery = state.deliveries.get(stop.delivery_id)
      if (!delivery || delivery.provider_account_id !== providerId) {
        return { rows: [], rowCount: 0 }
      }
      stop.status = status
      stop.completed_at = status === "COMPLETED" ? nextNow() : null
      stop.updated_at = nextNow()
      return { rows: [{ id: stop.id }], rowCount: 1 }
    }

    if (q.startsWith("select") && q.includes("from logistics.delivery_legs")) {
      const deliveryId = String(values[0])
      const rows = [...state.legs.values()]
        .filter((row) => row.delivery_id === deliveryId)
        .sort((left, right) => left.sequence - right.sequence || left.id.localeCompare(right.id))
        .map(copyLeg)
      return { rows, rowCount: rows.length }
    }
    if (q.startsWith("insert into logistics.delivery_legs")) {
      const now = nextNow()
      const leg: LegState = {
        id: nextId(),
        delivery_id: String(values[0]),
        sequence: values[1] === undefined ? 1 : Number(values[1]),
        status: "PENDING",
        started_at: null,
        completed_at: null,
        created_at: now,
        updated_at: now,
      }
      state.legs.set(leg.id, leg)
      return { rows: [{ id: leg.id }], rowCount: 1 }
    }
    if (q.startsWith("update logistics.delivery_legs l")) {
      const legId = String(values[0])
      const status = String(values[1]) as LegState["status"]
      const providerId = String(values[2])
      const leg = state.legs.get(legId)
      if (!leg) return { rows: [], rowCount: 0 }
      const delivery = state.deliveries.get(leg.delivery_id)
      if (!delivery || delivery.provider_account_id !== providerId) {
        return { rows: [], rowCount: 0 }
      }
      const now = nextNow()
      leg.status = status
      if (status === "IN_PROGRESS") leg.started_at = now
      if (status === "COMPLETED") leg.completed_at = now
      leg.updated_at = now
      return { rows: [{ id: leg.id }], rowCount: 1 }
    }
    if (q.startsWith("update logistics.delivery_legs set status = 'COMPLETED'")) {
      const deliveryId = String(values[0])
      const rows = [...state.legs.values()]
        .filter((leg) => leg.delivery_id === deliveryId && leg.status === "IN_PROGRESS")
        .map((leg) => {
          const now = nextNow()
          leg.status = "COMPLETED"
          leg.completed_at = now
          leg.updated_at = now
          return { id: leg.id }
        })
      return { rows, rowCount: rows.length }
    }

    if (q.startsWith("select coalesce(max(sequence), 0)::int + 1 as next")) {
      const deliveryId = String(values[0])
      const max = state.events
        .filter((event) => event.delivery_id === deliveryId)
        .reduce((highest, event) => Math.max(highest, event.sequence), 0)
      return { rows: [{ next: max + 1 }], rowCount: 1 }
    }
    if (q.startsWith("insert into logistics.delivery_events")) {
      const event: EventState = {
        id: nextId(),
        delivery_id: String(values[0]),
        context_type: values[1] as "order" | "errand",
        context_id: String(values[2]),
        sequence: Number(values[3]),
        event_type: String(values[4]),
        delivery_status: values[5] as DeliveryStatus,
        stop_sequence: values[6] === null ? null : Number(values[6]),
        occurred_at: nextNow(),
      }
      state.events.push(event)
      return { rows: [copyEvent(event)], rowCount: 1 }
    }
    if (q.startsWith("select sequence from logistics.delivery_events")) {
      const eventId = String(values[0])
      const deliveryId = String(values[1])
      const event = state.events.find((row) => row.id === eventId && row.delivery_id === deliveryId)
      return { rows: event ? [{ sequence: event.sequence }] : [], rowCount: event ? 1 : 0 }
    }
    if (q.startsWith("select") && q.includes("from logistics.delivery_events")) {
      const deliveryId = String(values[0])
      const afterSequence = values[1] === null || values[1] === undefined ? null : Number(values[1])
      const limit = Number(values[2])
      const rows = state.events
        .filter(
          (event) =>
            event.delivery_id === deliveryId &&
            (afterSequence === null || event.sequence > afterSequence),
        )
        .sort((left, right) => left.sequence - right.sequence)
        .slice(0, limit)
        .map(copyEvent)
      return { rows, rowCount: rows.length }
    }

    if (q.startsWith("select count(*)::int as count from logistics.delivery_evidence")) {
      const deliveryId = String(values[0])
      const activeOnly = q.includes("scan_state in ('PENDING', 'CLEAN')")
      const count = [...state.evidence.values()].filter(
        (row) =>
          row.delivery_id === deliveryId &&
          (row.content_type === "image/jpeg" || row.content_type === "image/png") &&
          (!activeOnly || row.scan_state === "PENDING" || row.scan_state === "CLEAN"),
      ).length
      return { rows: [{ count }], rowCount: 1 }
    }
    if (q.startsWith("insert into logistics.delivery_evidence")) {
      const now = nextNow()
      const evidence: EvidenceState = {
        id: nextId(),
        delivery_id: String(values[0]),
        uploader_account_id: String(values[1]),
        bucket: "private-documents",
        object_key: String(values[2]),
        content_type: String(values[3]),
        size_bytes: Number(values[4]),
        sha256: String(values[5]),
        scan_state: "PENDING",
        uploaded_at: now,
        scanned_at: null,
        scan_detail: null,
        scan_attempts: 0,
      }
      state.evidence.set(evidence.id, evidence)
      return { rows: [{ id: evidence.id }], rowCount: 1 }
    }
    if (
      q.startsWith("select id, scan_state") &&
      q.includes("from logistics.delivery_evidence") &&
      q.includes("order by uploaded_at asc")
    ) {
      const deliveryId = String(values[0])
      const rows = [...state.evidence.values()]
        .filter(
          (row) =>
            row.delivery_id === deliveryId &&
            (row.content_type === "image/jpeg" || row.content_type === "image/png"),
        )
        .sort(
          (left, right) =>
            left.uploaded_at.getTime() - right.uploaded_at.getTime() ||
            left.id.localeCompare(right.id),
        )
        .map((row) => ({
          id: row.id,
          scan_state: row.scan_state,
          content_type: row.content_type,
        }))
      return { rows, rowCount: rows.length }
    }
    if (q.startsWith("select") && q.includes("from logistics.delivery_evidence")) {
      if (q.includes("where id = $1 and delivery_id = $2")) {
        const evidenceId = String(values[0])
        const deliveryId = String(values[1])
        const row = state.evidence.get(evidenceId)
        const photosOnly = q.includes("content_type in ('image/jpeg', 'image/png')")
        const match =
          row !== undefined &&
          row.delivery_id === deliveryId &&
          (!photosOnly || row.content_type === "image/jpeg" || row.content_type === "image/png")
        return { rows: match ? [copyEvidence(row)] : [], rowCount: match ? 1 : 0 }
      }
      const deliveryId = String(values[0])
      const photosOnly = q.includes("content_type in ('image/jpeg', 'image/png')")
      const rows = [...state.evidence.values()]
        .filter(
          (row) =>
            row.delivery_id === deliveryId &&
            (!photosOnly || row.content_type === "image/jpeg" || row.content_type === "image/png"),
        )
        .sort(
          (left, right) =>
            left.uploaded_at.getTime() - right.uploaded_at.getTime() ||
            left.id.localeCompare(right.id),
        )
        .map(copyEvidence)
      return { rows, rowCount: rows.length }
    }

    throw new Error(`unexpected delivery fake query: ${q.slice(0, 200)}`)
  }

  const client = { query } as unknown as Parameters<
    ConstructorParameters<typeof LogisticsDeliveryService>[0]["withTransaction"]
  >[0]
  const transaction = {
    client,
    query,
    setIdentity: async () => undefined,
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
    presignUpload(input: Record<string, unknown>) {
      uploadCalls.push(input)
      return {
        url: `https://storage.test/upload/${encodeURIComponent(String(input.key))}`,
        expiresAt: "2026-12-23T00:10:00.000Z",
        headers: { "content-type": String(input.contentType) },
      }
    },
    presignDownload(input: Record<string, unknown>) {
      downloadCalls.push(input)
      return {
        url: `https://storage.test/read/${encodeURIComponent(String(input.key))}`,
        expiresAt: "2026-12-23T00:05:00.000Z",
      }
    },
    head: vi.fn(async () => ({ exists: true })),
    openRead: vi.fn(async () => ({ found: false as const })),
    remove: vi.fn(async () => undefined),
  } as unknown as ObjectStorage

  return {
    deliveries: new LogisticsDeliveryService(database, undefined, POD_CONFIRMATION_CONFIG),
    evidence: new LogisticsDeliveryEvidenceService(database, storage),
    seedDelivery,
    audits,
    outbox,
    state,
    uploadCalls,
    downloadCalls,
    advanceClock(ms: number) {
      clockOffsetMs += ms
    },
    setActivities(next: readonly { activity_id: string; state: string }[]) {
      activities = next.map((entry) => ({ ...entry }))
    },
    setEvidenceScanState(evidenceId: string, scanState: EvidenceScanState) {
      const row = state.evidence.get(evidenceId)
      if (!row) throw new Error("seed evidence missing")
      row.scan_state = scanState
      row.scanned_at = scanState === "PENDING" ? null : nextNow()
    },
  }
}
