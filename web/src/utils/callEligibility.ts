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
    | 'paymentStatus'
    | 'isDelayed'
    | 'delayOverflow'
    | 'callClosed'
    | 'doctorInCall'
    | 'patientInCall'
    | 'doctorEverJoined'
    | 'patientEverJoined'
    | 'callLastHeartbeatAt'
    | 'rescheduledFromId'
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

  // Stale IN_PROGRESS calls (even before slot end) must not appear live when heartbeat stopped
  if (apt.status === 'IN_PROGRESS') {
    if (apt.callClosed) {
      return 'COMPLETED'
    }
    if (apt.callLastHeartbeatAt) {
      const heartbeatMs = Date.parse(apt.callLastHeartbeatAt)
      if (!Number.isNaN(heartbeatMs) && nowMs - heartbeatMs > STALE_CALL_HEARTBEAT_MS) {
        if (endMs !== null && nowMs > endMs) {
          return apt.doctorEverJoined === false && apt.patientEverJoined === false
            ? 'NO_SHOW'
            : 'COMPLETED'
        }
        return apt.rescheduledFromId ? 'RESCHEDULED' : 'UPCOMING'
      }
    }
  }

  if (endMs === null || nowMs <= endMs) {
    return apt.status
  }
  if (apt.status === 'IN_PROGRESS') {
    if (apt.callClosed || (!apt.doctorInCall && !apt.patientInCall)) {
      return 'COMPLETED'
    }
    return 'IN_PROGRESS'
  }
  // Paid same-day appointments whose doctor missed the 20m entry window are auto-pushed
  // by reconcile_past_appointments (or remain accessible at their allotted slot until
  // pushed/resolved unless explicitly marked NO_SHOW or past-day expired).
  const clinicToday = new Date(nowMs + 6 * 60 * 60 * 1000).toISOString().slice(0, 10)
  if (apt.isDelayed && apt.date >= clinicToday && !apt.delayOverflow) {
    return apt.status
  }
  return 'NO_SHOW'
}

export function isLiveCallRunning(
  apt: Parameters<typeof resolveEffectiveAppointmentStatus>[0],
  nowMs: number = Date.now()
): boolean {
  return resolveEffectiveAppointmentStatus(apt, nowMs) === 'IN_PROGRESS' && !apt.callClosed
}

export function withEffectiveAppointmentStatus(
  apt: Appointment,
  nowMs: number = Date.now()
): Appointment {
  const effectiveStatus = resolveEffectiveAppointmentStatus(apt, nowMs)
  return effectiveStatus === apt.status ? apt : { ...apt, status: effectiveStatus }
}

/**
 * Doctor may click to enter/start a video call at any time while the
 * appointment is active (UPCOMING/RESCHEDULED/IN_PROGRESS) and not closed.
 */
export function canDoctorEnterCall(
  apt: Pick<Appointment, 'status' | 'callClosed'>,
  _nowMs: number = Date.now()
): boolean {
  return isActiveCallStatus(apt.status) && !apt.callClosed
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
 * Starts a doctor consultation at any time via attendance RPC, falling back
 * to IN_PROGRESS status transition if the remote DB still enforces a slot check.
 */
export async function startDoctorConsultationSession({
  apt,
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

  if (enterConsultationCall) {
    const rpcRes = await enterConsultationCall(apt.id, 'doctor')
    if (rpcRes.success) return rpcRes
    if (!/not arrived yet|has passed/i.test(rpcRes.error || '')) {
      return rpcRes
    }
  }

  if (apt.status === 'UPCOMING' || apt.status === 'RESCHEDULED') {
    return updateAppointmentStatus(apt.id, 'IN_PROGRESS')
  }

  return { success: true }
}

/**
 * Patient may click to enter a video call at any time when:
 * - The appointment is active (UPCOMING/RESCHEDULED/IN_PROGRESS).
 * - Payment is not pending.
 * - The call has not been closed after both participants exited.
 */
export function canPatientEnterCall(
  apt: Pick<Appointment, 'status' | 'paymentStatus' | 'callClosed'>,
  _nowMs: number = Date.now()
): boolean {
  if (!isActiveCallStatus(apt.status)) return false
  if (apt.paymentStatus === 'PENDING') return false
  if (apt.callClosed) return false
  return true
}
