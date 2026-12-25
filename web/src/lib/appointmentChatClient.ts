import { supabase, isSupabaseConfigured } from './supabase'
import type { Appointment } from '../types/models'

export const CHAT_WINDOW_MS = 24 * 60 * 60 * 1000

export interface AppointmentChatMessage {
  id: string
  appointmentId: string
  senderUserId: string
  senderRole: 'patient' | 'doctor'
  senderName: string
  message: string
  createdAt: string
}

export interface ChatWindowState {
  paidAtMs: number
  expiresAtMs: number
  remainingMs: number
  isWritable: boolean
  isExpired: boolean
}

export interface AppointmentChatThread {
  appointmentId: string
  customId?: string
  counterpartName: string
  counterpartNameBn: string
  counterpartSubtitle: string
  appointmentDate: string
  appointmentTime: string
  status: Appointment['status']
  paidAtIso: string
}

export function computeChatWindowState(
  paidAtIso: string,
  status: Appointment['status'],
  nowMs: number = Date.now()
): ChatWindowState {
  const parsed = Date.parse(paidAtIso)
  const paidAtMs = Number.isNaN(parsed) ? nowMs : parsed
  const expiresAtMs = paidAtMs + CHAT_WINDOW_MS
  const remainingMs = Math.max(0, expiresAtMs - nowMs)
  const isExpired = remainingMs <= 0
  const isWritable = !isExpired && status !== 'CANCELLED'
  return {
    paidAtMs,
    expiresAtMs,
    remainingMs,
    isWritable,
    isExpired,
  }
}

export function formatRemainingChatWindow(remainingMs: number, isBn: boolean): string {
  if (remainingMs <= 0) {
    return isBn ? '২৪ ঘণ্টা শেষ · শুধু পড়ার জন্য' : '24h ended · Read-only'
  }
  const totalMinutes = Math.max(1, Math.ceil(remainingMs / 60_000))
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  if (isBn) {
    if (hours > 0) return `${hours} ঘণ্টা ${minutes} মি. বাকি`
    return `${minutes} মিনিট বাকি`
  }
  if (hours > 0) return `${hours}h ${minutes}m left`
  return `${minutes}m left`
}

export async function fetchInitialPaymentTimestamps(
  appointmentIds: string[]
): Promise<Record<string, string>> {
  if (!isSupabaseConfigured || typeof supabase?.from !== 'function' || appointmentIds.length === 0) {
    return {}
  }
  try {
    const { data, error } = await supabase
      .from('payments_and_refunds')
      .select('appointment_id, created_at')
      .in('appointment_id', appointmentIds)
      .eq('event_type', 'INITIAL_BOOKING')
      .order('created_at', { ascending: true })

    if (error || !data) return {}

    const map: Record<string, string> = {}
    for (const row of data as Array<{ appointment_id: string; created_at: string }>) {
      if (row.appointment_id && row.created_at && !map[row.appointment_id]) {
        map[row.appointment_id] = row.created_at
      }
    }
    return map
  } catch {
    return {}
  }
}

export function buildPaidChatThreads(
  appointments: Appointment[],
  userRole: 'patient' | 'doctor',
  paymentTimestamps: Record<string, string>,
  nowMs: number = Date.now()
): AppointmentChatThread[] {
  const paidAppointments = appointments.filter((apt) => apt.paymentStatus === 'PAID')

  const threads: AppointmentChatThread[] = paidAppointments.map((apt) => ({
    appointmentId: apt.id,
    customId: apt.customId,
    counterpartName: userRole === 'patient' ? apt.doctorName : apt.patientName,
    counterpartNameBn: userRole === 'patient' ? apt.doctorNameBn : apt.patientNameBn,
    counterpartSubtitle:
      userRole === 'patient' ? apt.doctorSpecialty : `${apt.date} · ${apt.time}`,
    appointmentDate: apt.date,
    appointmentTime: apt.time,
    status: apt.status,
    paidAtIso: paymentTimestamps[apt.id] || apt.createdAt,
  }))

  // Active 24h writable threads first (newest payment first), followed by read-only history
  return threads.sort((a, b) => {
    const wa = computeChatWindowState(a.paidAtIso, a.status, nowMs)
    const wb = computeChatWindowState(b.paidAtIso, b.status, nowMs)
    if (wa.isWritable !== wb.isWritable) {
      return wa.isWritable ? -1 : 1
    }
    return wb.paidAtMs - wa.paidAtMs
  })
}

function mapRow(row: Record<string, unknown>): AppointmentChatMessage {
  return {
    id: String(row.id ?? ''),
    appointmentId: String(row.appointment_id ?? ''),
    senderUserId: String(row.sender_user_id ?? ''),
    senderRole: row.sender_role === 'doctor' ? 'doctor' : 'patient',
    senderName: String(row.sender_name ?? ''),
    message: String(row.message ?? ''),
    createdAt: String(row.created_at ?? new Date().toISOString()),
  }
}

export async function fetchAppointmentChatMessages(
  appointmentId: string
): Promise<AppointmentChatMessage[]> {
  if (!isSupabaseConfigured || typeof supabase?.from !== 'function' || !appointmentId) return []
  try {
    const { data, error } = await supabase
      .from('appointment_chat_messages')
      .select('id, appointment_id, sender_user_id, sender_role, sender_name, message, created_at')
      .eq('appointment_id', appointmentId)
      .order('created_at', { ascending: true })
      .limit(200)

    if (error || !data) return []
    return (data as Record<string, unknown>[]).map(mapRow)
  } catch {
    return []
  }
}

export async function sendAppointmentChatMessage(params: {
  appointmentId: string
  senderUserId: string
  senderRole: 'patient' | 'doctor'
  senderName: string
  message: string
}): Promise<{ data: AppointmentChatMessage | null; error: string | null }> {
  const trimmed = params.message.trim()
  if (!trimmed) {
    return { data: null, error: 'Message cannot be empty.' }
  }
  if (!isSupabaseConfigured || typeof supabase?.from !== 'function') {
    return { data: null, error: 'Chat service is unavailable right now.' }
  }
  try {
    const { data, error } = await supabase
      .from('appointment_chat_messages')
      .insert({
        appointment_id: params.appointmentId,
        sender_user_id: params.senderUserId,
        sender_role: params.senderRole,
        sender_name: params.senderName,
        message: trimmed,
      })
      .select('id, appointment_id, sender_user_id, sender_role, sender_name, message, created_at')
      .single()

    if (error || !data) {
      return {
        data: null,
        error:
          error?.message?.includes('row-level security')
            ? 'The 24-hour chat window has ended. This chat is now read-only.'
            : error?.message || 'Unable to send message.',
      }
    }
    return { data: mapRow(data as Record<string, unknown>), error: null }
  } catch (err) {
    return {
      data: null,
      error: err instanceof Error ? err.message : 'Unable to send message.',
    }
  }
}

export function subscribeAppointmentChatMessages(
  appointmentId: string,
  onInsert: (msg: AppointmentChatMessage) => void
): () => void {
  if (!isSupabaseConfigured || !supabase || !appointmentId) {
    return () => {}
  }

  const client = supabase
  const channel = client
    .channel(`apt-chat-${appointmentId}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'appointment_chat_messages',
        filter: `appointment_id=eq.${appointmentId}`,
      },
      (payload) => {
        if (payload?.new && typeof payload.new === 'object') {
          onInsert(mapRow(payload.new as Record<string, unknown>))
        }
      }
    )
    .subscribe()

  return () => {
    void client.removeChannel(channel)
  }
}
