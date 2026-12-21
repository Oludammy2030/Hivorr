import { useState } from "react"

import { CalendarPlus, Clock } from "lucide-react"
import { useQueryClient } from "@tanstack/react-query"

import { TextField, colorTokens, fontTokens } from "@hivorr/design"
import type { Appointment, Engagement } from "@hivorr/shared"

import { denialFrom } from "../finance/action-dialog"
import type { DenialCopy } from "../finance/denials"
import { apiClient } from "../identity/client"
import { expectResult } from "../hire/result"
import {
  Card,
  DenialNotice,
  EmptyState,
  SectionHeader,
  StatusFor,
  TextAreaField,
  formatDateTime,
  useBreakpoint,
} from "../hire/ui"
import { AccentButton, isoToLocalInput, toIsoUtc, type ContractRole } from "./ui"

function isActiveAppointment(status: Appointment["status"]): boolean {
  return status === "SCHEDULED" || status === "RESCHEDULED"
}

export function SchedulingPanel({
  role,
  engagement,
  appointments,
  loading = false,
  denial,
  onRefresh,
}: {
  readonly role: ContractRole
  readonly engagement: Engagement
  readonly appointments?: readonly Appointment[]
  readonly loading?: boolean
  readonly denial?: DenialCopy
  readonly onRefresh: () => void
}) {
  const { isDesktop } = useBreakpoint()
  const queryClient = useQueryClient()
  const [createOpen, setCreateOpen] = useState(false)
  const [startInput, setStartInput] = useState("")
  const [endInput, setEndInput] = useState("")
  const [timezone, setTimezone] = useState("UTC")
  const [note, setNote] = useState("")
  const [createBusy, setCreateBusy] = useState(false)
  const [createDenial, setCreateDenial] = useState<DenialCopy | undefined>()
  const [rescheduleId, setRescheduleId] = useState<string | undefined>()
  const [rescheduleStart, setRescheduleStart] = useState("")
  const [rescheduleEnd, setRescheduleEnd] = useState("")
  const [rescheduleTimezone, setRescheduleTimezone] = useState("UTC")
  const [rescheduleReason, setRescheduleReason] = useState("")
  const [rescheduleBusy, setRescheduleBusy] = useState(false)
  const [rescheduleDenial, setRescheduleDenial] = useState<DenialCopy | undefined>()
  const [cancelId, setCancelId] = useState<string | undefined>()
  const [cancelReason, setCancelReason] = useState("")
  const [cancelBusy, setCancelBusy] = useState(false)
  const [cancelDenial, setCancelDenial] = useState<DenialCopy | undefined>()
  const [notice, setNotice] = useState<string | undefined>()

  async function refreshAll() {
    await queryClient.invalidateQueries({ queryKey: ["contracts"] })
    onRefresh()
  }

  async function createAppointment() {
    setCreateBusy(true)
    setCreateDenial(undefined)
    setNotice(undefined)
    try {
      expectResult(
        await apiClient.createAppointment(
          { id: engagement.id },
          {
            startsAt: toIsoUtc(startInput),
            endsAt: toIsoUtc(endInput),
            timezone: timezone.trim(),
            ...(note.trim() ? { note: note.trim() } : {}),
          },
        ),
      )
      await refreshAll()
      setCreateOpen(false)
      setStartInput("")
      setEndInput("")
      setTimezone("UTC")
      setNote("")
      setNotice("Appointment scheduled.")
    } catch (error) {
      setCreateDenial(denialFrom(error))
    } finally {
      setCreateBusy(false)
    }
  }

  async function rescheduleAppointment() {
    if (!rescheduleId) return
    setRescheduleBusy(true)
    setRescheduleDenial(undefined)
    setNotice(undefined)
    try {
      expectResult(
        await apiClient.rescheduleAppointment(
          { appointmentId: rescheduleId },
          {
            startsAt: toIsoUtc(rescheduleStart),
            endsAt: toIsoUtc(rescheduleEnd),
            timezone: rescheduleTimezone.trim(),
            reason: rescheduleReason.trim(),
          },
        ),
      )
      await refreshAll()
      setRescheduleId(undefined)
      setRescheduleReason("")
      setNotice("Appointment rescheduled.")
    } catch (error) {
      setRescheduleDenial(denialFrom(error))
    } finally {
      setRescheduleBusy(false)
    }
  }

  async function cancelAppointment() {
    if (!cancelId) return
    setCancelBusy(true)
    setCancelDenial(undefined)
    setNotice(undefined)
    try {
      expectResult(
        await apiClient.cancelAppointment(
          { appointmentId: cancelId },
          { reason: cancelReason.trim() },
        ),
      )
      await refreshAll()
      setCancelId(undefined)
      setCancelReason("")
      setNotice("Appointment cancelled.")
    } catch (error) {
      setCancelDenial(denialFrom(error))
    } finally {
      setCancelBusy(false)
    }
  }

  return (
    <div>
      {denial ? <DenialNotice denial={denial} /> : null}
      {notice ? (
        <p role="status" style={{ fontSize: 12, color: colorTokens.success, marginBottom: 12 }}>
          {notice}
        </p>
      ) : null}

      <SectionHeader
        title="Appointments"
        description="UTC timestamps with an explicit IANA timezone. Either participant can schedule, reschedule or cancel active appointments with a reason."
        action={
          createOpen ? null : (
            <AccentButton
              role={role}
              size="sm"
              onClick={() => {
                setCreateDenial(undefined)
                setCreateOpen(true)
              }}
              icon={<CalendarPlus size={14} />}
            >
              New appointment
            </AccentButton>
          )
        }
      />

      {createOpen ? (
        <Card style={{ marginBottom: 16 }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-start",
              gap: 12,
              marginBottom: 12,
              flexWrap: "wrap",
            }}
          >
            <p style={{ fontSize: 14, fontWeight: 800, color: colorTokens.ink }}>
              Schedule an appointment
            </p>
            <AccentButton
              role={role}
              size="sm"
              variant="ghost"
              onClick={() => {
                setCreateOpen(false)
                setCreateDenial(undefined)
              }}
              disabled={createBusy}
            >
              Cancel
            </AccentButton>
          </div>
          {createDenial ? <DenialNotice denial={createDenial} /> : null}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: isDesktop ? "1fr 1fr" : "1fr",
              gap: 12,
            }}
          >
            <TextField
              label="Starts at (UTC)"
              type="datetime-local"
              value={startInput}
              onChange={(event) => setStartInput(event.target.value)}
              disabled={createBusy}
              required
            />
            <TextField
              label="Ends at (UTC)"
              type="datetime-local"
              value={endInput}
              onChange={(event) => setEndInput(event.target.value)}
              disabled={createBusy}
              required
            />
            <TextField
              label="Timezone (IANA)"
              value={timezone}
              onChange={(event) => setTimezone(event.target.value)}
              placeholder="UTC or Africa/Lagos"
              disabled={createBusy}
              required
            />
            <TextField
              label="Note (optional)"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="What will you discuss?"
              disabled={createBusy}
            />
          </div>
          <p style={{ fontSize: 11, color: colorTokens.mutedText, lineHeight: 1.5, marginTop: 10 }}>
            Times are entered in UTC and converted to ISO 8601 for the server. The server validates
            the IANA timezone, duration and overlap rules.
          </p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
            <AccentButton
              role={role}
              onClick={() => void createAppointment()}
              disabled={createBusy}
              icon={<CalendarPlus size={14} />}
            >
              {createBusy ? "Scheduling…" : "Schedule appointment"}
            </AccentButton>
          </div>
        </Card>
      ) : null}

      {loading ? (
        <p role="status" style={{ color: colorTokens.gray, fontSize: 12 }}>
          Loading appointments…
        </p>
      ) : !appointments || appointments.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Clock size={22} color={colorTokens.gray} />}
            title="No appointments yet"
            description="Schedule a check-in or milestone review. Active appointments appear here with their server status."
          />
        </Card>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {appointments.map((appointment) => {
            const active = isActiveAppointment(appointment.status)
            const rescheduling = rescheduleId === appointment.id
            const cancelling = cancelId === appointment.id
            return (
              <Card key={appointment.id} padding={16}>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    gap: 10,
                    alignItems: "flex-start",
                    flexWrap: "wrap",
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 6 }}>
                      <StatusFor value={appointment.status} />
                      <span style={{ fontSize: 11, color: colorTokens.mutedText }}>
                        {appointment.timezone}
                      </span>
                    </div>
                    <p
                      style={{
                        fontFamily: fontTokens.display,
                        fontWeight: 700,
                        fontSize: 14,
                        color: colorTokens.ink,
                      }}
                    >
                      {formatDateTime(appointment.startsAt)} – {formatDateTime(appointment.endsAt)}
                    </p>
                    {appointment.note ? (
                      <p style={{ fontSize: 12, color: colorTokens.gray, marginTop: 5 }}>
                        {appointment.note}
                      </p>
                    ) : null}
                    {appointment.rescheduleReason ? (
                      <p style={{ fontSize: 11, color: colorTokens.mutedText, marginTop: 4 }}>
                        Reschedule reason: {appointment.rescheduleReason}
                      </p>
                    ) : null}
                    {appointment.cancelReason ? (
                      <p style={{ fontSize: 11, color: colorTokens.mutedText, marginTop: 4 }}>
                        Cancel reason: {appointment.cancelReason}
                      </p>
                    ) : null}
                  </div>
                  {active ? (
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      <AccentButton
                        role={role}
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setRescheduleId(appointment.id)
                          setRescheduleStart(isoToLocalInput(appointment.startsAt))
                          setRescheduleEnd(isoToLocalInput(appointment.endsAt))
                          setRescheduleTimezone(appointment.timezone)
                          setRescheduleReason("")
                          setRescheduleDenial(undefined)
                          setCancelId(undefined)
                        }}
                      >
                        Reschedule
                      </AccentButton>
                      <AccentButton
                        role={role}
                        size="sm"
                        variant="danger"
                        onClick={() => {
                          setCancelId(appointment.id)
                          setCancelReason("")
                          setCancelDenial(undefined)
                          setRescheduleId(undefined)
                        }}
                      >
                        Cancel
                      </AccentButton>
                    </div>
                  ) : null}
                </div>

                {rescheduling ? (
                  <div
                    style={{
                      marginTop: 14,
                      paddingTop: 14,
                      borderTop: `1px solid ${colorTokens.border}`,
                      display: "flex",
                      flexDirection: "column",
                      gap: 12,
                    }}
                  >
                    {rescheduleDenial ? <DenialNotice denial={rescheduleDenial} /> : null}
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: isDesktop ? "1fr 1fr" : "1fr",
                        gap: 12,
                      }}
                    >
                      <TextField
                        label="New start (UTC)"
                        type="datetime-local"
                        value={rescheduleStart}
                        onChange={(event) => setRescheduleStart(event.target.value)}
                        disabled={rescheduleBusy}
                      />
                      <TextField
                        label="New end (UTC)"
                        type="datetime-local"
                        value={rescheduleEnd}
                        onChange={(event) => setRescheduleEnd(event.target.value)}
                        disabled={rescheduleBusy}
                      />
                      <TextField
                        label="Timezone (IANA)"
                        value={rescheduleTimezone}
                        onChange={(event) => setRescheduleTimezone(event.target.value)}
                        disabled={rescheduleBusy}
                      />
                    </div>
                    <TextAreaField
                      label="Reason for rescheduling *"
                      value={rescheduleReason}
                      onChange={setRescheduleReason}
                      placeholder="Tell the other party why the appointment is moving."
                      rows={2}
                      disabled={rescheduleBusy}
                    />
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <AccentButton
                        role={role}
                        onClick={() => void rescheduleAppointment()}
                        disabled={rescheduleBusy}
                      >
                        {rescheduleBusy ? "Rescheduling…" : "Reschedule appointment"}
                      </AccentButton>
                      <AccentButton
                        role={role}
                        variant="ghost"
                        onClick={() => setRescheduleId(undefined)}
                        disabled={rescheduleBusy}
                      >
                        Cancel
                      </AccentButton>
                    </div>
                  </div>
                ) : null}

                {cancelling ? (
                  <div
                    style={{
                      marginTop: 14,
                      paddingTop: 14,
                      borderTop: `1px solid ${colorTokens.border}`,
                      display: "flex",
                      flexDirection: "column",
                      gap: 12,
                    }}
                  >
                    {cancelDenial ? <DenialNotice denial={cancelDenial} /> : null}
                    <TextAreaField
                      label="Reason for cancelling *"
                      value={cancelReason}
                      onChange={setCancelReason}
                      placeholder="Tell the other party why the appointment is cancelled."
                      rows={2}
                      disabled={cancelBusy}
                    />
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <AccentButton
                        role={role}
                        variant="danger"
                        onClick={() => void cancelAppointment()}
                        disabled={cancelBusy}
                      >
                        {cancelBusy ? "Cancelling…" : "Cancel appointment"}
                      </AccentButton>
                      <AccentButton
                        role={role}
                        variant="ghost"
                        onClick={() => setCancelId(undefined)}
                        disabled={cancelBusy}
                      >
                        Keep appointment
                      </AccentButton>
                    </div>
                  </div>
                ) : null}
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}
