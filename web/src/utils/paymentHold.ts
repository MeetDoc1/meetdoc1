import type { BkashPaymentPurpose } from '../lib/paymentGateway'
import type { Appointment, Transaction } from '../types/models'

export const PAYMENT_HOLD_MINUTES = 30
export const PAYMENT_HOLD_MS = PAYMENT_HOLD_MINUTES * 60 * 1000

export interface AppointmentPaymentDue {
  consultationDue: number
  pendingRescheduleFee: number
  totalDue: number
  purpose: BkashPaymentPurpose
  expiresAtMs: number | null
  remainingMs: number | null
  isHoldActive: boolean
  isHoldExpired: boolean
}

function parseTimestampMs(raw?: string): number | null {
  if (!raw) return null
  const normalized = raw.includes('T') ? raw : raw.replace(' ', 'T')
  const ms = Date.parse(normalized)
  return Number.isFinite(ms) ? ms : null
}

/**
 * Computes pending consultation / rescheduling amounts due and the 30-minute hold window.
 * If payment_expires_at is present from Supabase Migration 12, it is authoritative.
 * Otherwise falls back to 30 minutes from the latest pending transaction (or appointment createdAt).
 */
export function getAppointmentPaymentDue(
  apt: Appointment,
  transactions: Transaction[],
  nowMs: number = Date.now()
): AppointmentPaymentDue {
  const reschedTxns = transactions.filter(
    (t) => t.appointmentId === apt.id && t.eventType === 'RESCHEDULING_FEE'
  )
  const pendingReschedTxns = reschedTxns.filter((t) => t.status === 'PENDING')
  const pendingReschedFromLedger = pendingReschedTxns.reduce((sum, t) => sum + t.totalAmount, 0)

  const pendingRescheduleFee =
    reschedTxns.length > 0
      ? pendingReschedFromLedger
      : apt.paymentStatus === 'PENDING'
      ? apt.reschedulingFee || 0
      : 0

  const consultationDue = apt.paymentStatus === 'PENDING' ? apt.consultationFee : 0
  const totalDue = consultationDue + pendingRescheduleFee
  const purpose: BkashPaymentPurpose =
    consultationDue === 0 && pendingRescheduleFee > 0 ? 'RESCHEDULING_FEE' : 'ALL'

  let expiresAtMs: number | null = parseTimestampMs(apt.paymentExpiresAt)
  if (expiresAtMs === null && totalDue > 0) {
    const anchorStr = pendingReschedTxns[0]?.date || apt.createdAt
    const anchorMs = parseTimestampMs(anchorStr)
    if (anchorMs !== null) {
      expiresAtMs = anchorMs + PAYMENT_HOLD_MS
    }
  }

  const remainingMs =
    totalDue > 0 && expiresAtMs !== null ? Math.max(0, expiresAtMs - nowMs) : null
  const isHoldExpired = totalDue > 0 && expiresAtMs !== null && nowMs >= expiresAtMs
  const isHoldActive = totalDue > 0 && !isHoldExpired

  return {
    consultationDue,
    pendingRescheduleFee,
    totalDue,
    purpose,
    expiresAtMs,
    remainingMs,
    isHoldActive,
    isHoldExpired,
  }
}

export function isAppointmentVisibleToPatient(
  apt: Appointment,
  transactions: Transaction[],
  nowMs: number = Date.now()
): boolean {
  const due = getAppointmentPaymentDue(apt, transactions, nowMs)
  if (
    due.isHoldExpired &&
    apt.paymentStatus === 'PENDING' &&
    (apt.status === 'UPCOMING' || apt.status === 'RESCHEDULED' || apt.status === 'PENDING')
  ) {
    return false
  }
  return true
}

export function formatHoldCountdown(remainingMs: number | null): string {
  if (remainingMs === null) return '30:00'
  const totalSec = Math.max(0, Math.ceil(remainingMs / 1000))
  const mins = Math.floor(totalSec / 60)
  const secs = totalSec % 60
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}
