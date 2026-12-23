import type { Appointment, AppointmentStatus } from '../types/models'

/**
 * Parses clinic appointment date & time (`YYYY-MM-DD`, `HH:mm`) in Asia/Dhaka (UTC+6).
 */
export function getAppointmentStartMs(
  apt: Pick<Appointment, 'date' | 'time'>
): number | null {
  const dt = new Date(`${apt.date}T${apt.time}:00+06:00`)
  const ms = dt.getTime()
  return Number.isNaN(ms) ? null : ms
}

/**
 * Computes scheduled slot end timestamp in Asia/Dhaka (UTC+6).
 */
export function getAppointmentEndMs(
  apt: Pick<Appointment, 'date' | 'time' | 'durationMinutes'>
): number | null {
  const startMs = getAppointmentStartMs(apt)
  if (startMs === null) return null
  const durationMinutes = apt.durationMinutes > 0 ? apt.durationMinutes : 20
  return startMs + durationMinutes * 60 * 1000
}

export function isActiveCallStatus(status: Appointment['status']): boolean {
  return status === 'UPCOMING' || status === 'RESCHEDULED' || status === 'IN_PROGRESS'
}

export const STALE_CALL_HEARTBEAT_MS = 3 * 60 * 1000

/**
 * Reconciles stale client-side appointment statuses against clinic time (Asia/Dhaka):
 * - Past IN_PROGRESS meetings where nobody is actively in the call, callClosed is true,
 *   or the last active heartbeat is older than 3 minutes resolve to COMPLETED (or NO_SHOW if nobody ever joined).
 * - Past UPCOMING / RESCHEDULED / PENDING appointments resolve to NO_SHOW.
 */
export function resolveEffectiveAppointmentStatus(
  apt: Pick<
    Appointment,
    | 'status'
    | 'date'
    | 'time'
    | 'durationMinutes'
    | 'callClosed'
    | 'doctorInCall'
    | 'patientInCall'
    | 'doctorEverJoined'
    | 'patientEverJoined'
    | 'callLastHeartbeatAt'
  >,
  nowMs: number = Date.now()
): AppointmentStatus {
  if (
    apt.status === 'COMPLETED' ||
    apt.status === 'CANCELLED' ||
    apt.status === 'NO_SHOW'
  ) {
    return apt.status
  }
  const endMs = getAppointmentEndMs(apt)
  if (endMs === null || nowMs <= endMs) {
    return apt.status
  }
  if (apt.status === 'IN_PROGRESS') {
    if (apt.callClosed || (!apt.doctorInCall && !apt.patientInCall)) {
      return 'COMPLETED'
    }
    if (apt.callLastHeartbeatAt) {
      const heartbeatMs = Date.parse(apt.callLastHeartbeatAt)
      if (!Number.isNaN(heartbeatMs) && nowMs - heartbeatMs > STALE_CALL_HEARTBEAT_MS) {
        return apt.doctorEverJoined === false && apt.patientEverJoined === false
          ? 'NO_SHOW'
          : 'COMPLETED'
      }
    }
    return 'IN_PROGRESS'
  }
  return 'NO_SHOW'
}

export function withEffectiveAppointmentStatus(
  apt: Appointment,
  nowMs: number = Date.now()
): Appointment {
  const effectiveStatus = resolveEffectiveAppointmentStatus(apt, nowMs)
  return effectiveStatus === apt.status ? apt : { ...apt, status: effectiveStatus }
}

/**
 * Doctor may click to enter/start a video call only when the appointment start
 * time has arrived, provided the call is not closed after both participants exited.
 */
export function canDoctorEnterCall(
  apt: Appointment,
  nowMs: number = Date.now()
): boolean {
  if (!isActiveCallStatus(apt.status)) return false
  if (apt.callClosed) return false
  const startMs = getAppointmentStartMs(apt)
  if (startMs === null) return false
  return nowMs >= startMs
}

/**
 * Doctor may launch an immediate "Consult Now" override at any time while
 * an appointment is still active (UPCOMING/RESCHEDULED/IN_PROGRESS) and not closed.
 */
export function canDoctorConsultNow(
  apt: Pick<Appointment, 'status' | 'callClosed'>
): boolean {
  return isActiveCallStatus(apt.status) && !apt.callClosed
}

interface StartDoctorCallDeps {
  apt: Pick<Appointment, 'id' | 'status' | 'date' | 'time' | 'callClosed'>
  nowMs?: number
  immediate?: boolean
  enterConsultationCall?: (
    appointmentId: string,
    role: 'doctor' | 'patient'
  ) => Promise<{ success: boolean; error?: string }>
  updateAppointmentStatus: (
    appointmentId: string,
    status: AppointmentStatus
  ) => Promise<{ success: boolean; error?: string }>
}

/**
 * Starts a doctor consultation via scheduled attendance RPC when slot time has
 * arrived, or via immediate IN_PROGRESS status transition for Consult Now overrides.
 */
export async function startDoctorConsultationSession({
  apt,
  nowMs = Date.now(),
  immediate = false,
  enterConsultationCall,
  updateAppointmentStatus,
}: StartDoctorCallDeps): Promise<{ success: boolean; error?: string }> {
  if (!canDoctorConsultNow(apt)) {
    return {
      success: false,
      error: apt.callClosed
        ? 'Video consultation has ended after both participants exited.'
        : 'Consultation is no longer active.',
    }
  }

  const slotArrived = canDoctorEnterCall(apt as Appointment, nowMs)
  if (!immediate && !slotArrived) {
    return {
      success: false,
      error: `Consultation call can only be started once the appointment time (${apt.time}) arrives.`,
    }
  }

  if (slotArrived && enterConsultationCall) {
    const rpcRes = await enterConsultationCall(apt.id, 'doctor')
    if (rpcRes.success) return rpcRes
    if (!immediate || !/not arrived yet/i.test(rpcRes.error || '')) {
      return rpcRes
    }
  }

  if (apt.status === 'UPCOMING' || apt.status === 'RESCHEDULED') {
    return updateAppointmentStatus(apt.id, 'IN_PROGRESS')
  }

  return { success: true }
}

/**
 * Patient may click to enter a video call only when:
 * - The appointment is paid and not closed after both participants exited.
 * - While `IN_PROGRESS` (including when the doctor starts early via Consult Now)
 *   and not `callClosed`, the patient can join/stay until both exit.
 * - Otherwise, the scheduled start time has arrived and scheduled end time has not passed.
 */
export function canPatientEnterCall(
  apt: Appointment,
  nowMs: number = Date.now()
): boolean {
  if (!isActiveCallStatus(apt.status)) return false
  if (apt.paymentStatus === 'PENDING') return false
  if (apt.callClosed) return false
  const startMs = getAppointmentStartMs(apt)
  const endMs = getAppointmentEndMs(apt)
  if (startMs === null || endMs === null) return false
  if (apt.status === 'IN_PROGRESS') return true
  if (nowMs < startMs) return false
  return nowMs <= endMs
}
