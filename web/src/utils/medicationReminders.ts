import type { MedicationReminderItem } from '../types/models'

export interface MedicationReminderPreferences {
  enabled: boolean
  morningTime: string // HH:mm
  noonTime: string // HH:mm
  nightTime: string // HH:mm
}

export const DEFAULT_MEDICATION_REMINDER_PREFS: MedicationReminderPreferences = {
  enabled: true,
  morningTime: '10:00',
  noonTime: '14:00',
  nightTime: '20:00',
}

export interface ParsedMedicationSchedule {
  morningDose: boolean
  noonDose: boolean
  nightDose: boolean
  durationDays: number
}

const HH_MM_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/

export function isValidReminderTime(value: string): boolean {
  return HH_MM_PATTERN.test(value.trim())
}

export function normalizeReminderTime(value: string | null | undefined, fallback: string): string {
  const trimmed = (value || '').trim()
  return isValidReminderTime(trimmed) ? trimmed : fallback
}

/**
 * Parses prescription frequency strings like "1+0+1", "1-0-1 (After meals)",
 * "1+1+1", "Twice daily", "Night only" and duration strings like "5 days", "2 weeks".
 */
export function parseMedicationSchedule(
  frequency?: string,
  duration?: string
): ParsedMedicationSchedule {
  const freq = (frequency || '').trim().toLowerCase()
  const dur = (duration || '').trim().toLowerCase()

  let morningDose = false
  let noonDose = false
  let nightDose = false

  const triplet = freq.match(/(\d+)\s*[+-]\s*(\d+)\s*[+-]\s*(\d+)/)
  if (triplet) {
    morningDose = Number.parseInt(triplet[1], 10) > 0
    noonDose = Number.parseInt(triplet[2], 10) > 0
    nightDose = Number.parseInt(triplet[3], 10) > 0
  } else if (/(twice|2\s*times|two\s*times|\bbd\b|bid|morning.*night)/.test(freq)) {
    morningDose = true
    nightDose = true
  } else if (/(thrice|three\s*times|3\s*times|\btds\b|\btid\b)/.test(freq)) {
    morningDose = true
    noonDose = true
    nightDose = true
  } else if (/(bedtime|night|\bhs\b|evening)/.test(freq)) {
    nightDose = true
  } else if (/(noon|afternoon|lunch)/.test(freq)) {
    noonDose = true
  } else if (/(once|daily|morning|\bod\b|\bqd\b)/.test(freq)) {
    morningDose = true
  }

  let durationDays = 7
  const numMatch = dur.match(/(\d+)/)
  if (numMatch) {
    const raw = Number.parseInt(numMatch[1], 10)
    if (Number.isFinite(raw) && raw > 0) {
      durationDays = raw
      if (/week/.test(dur)) durationDays *= 7
      else if (/month/.test(dur)) durationDays *= 30
      durationDays = Math.max(1, Math.min(365, durationDays))
    }
  }

  return { morningDose, noonDose, nightDose, durationDays }
}

function toBanglaDigits(input: string): string {
  const digits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯']
  return input.replace(/\d/g, (d) => digits[Number(d)])
}

export function formatReminderTime12h(hhmm: string, language: 'en' | 'bn' = 'en'): string {
  const match = hhmm.trim().match(HH_MM_PATTERN)
  if (!match) return hhmm
  const h24 = Number.parseInt(match[1], 10)
  const mins = match[2]
  const isBn = language === 'bn'
  const period = h24 >= 12 ? (isBn ? 'পিএম' : 'PM') : (isBn ? 'এএম' : 'AM')
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12
  const formatted = `${h12}:${mins}`
  return `${isBn ? toBanglaDigits(formatted) : formatted} ${period}`
}

export function formatReminderSlotsSummary(
  item: Pick<
    MedicationReminderItem,
    'morningDose' | 'noonDose' | 'nightDose' | 'morningTime' | 'noonTime' | 'nightTime'
  >,
  language: 'en' | 'bn' = 'en'
): string {
  const parts: string[] = []
  if (item.morningDose) {
    parts.push(`${language === 'bn' ? 'সকাল' : 'Morning'} (${formatReminderTime12h(item.morningTime, language)})`)
  }
  if (item.noonDose) {
    parts.push(`${language === 'bn' ? 'দুপুর' : 'Noon'} (${formatReminderTime12h(item.noonTime, language)})`)
  }
  if (item.nightDose) {
    parts.push(`${language === 'bn' ? 'রাত' : 'Night'} (${formatReminderTime12h(item.nightTime, language)})`)
  }
  return parts.join(' • ')
}

/**
 * Plays a gentle two-tone medication alert chime using Web Audio API.
 * Safe no-op in headless/test environments or before user audio unlock.
 */
export function playPillReminderChime(): boolean {
  if (typeof window === 'undefined') return false
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!AudioCtx) return false

  try {
    const ctx = new AudioCtx()
    const now = ctx.currentTime
    const notes = [659.25, 880.0, 1046.5]
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(freq, now + idx * 0.14)
      gain.gain.setValueAtTime(0.001, now + idx * 0.14)
      gain.gain.exponentialRampToValueAtTime(0.16, now + idx * 0.14 + 0.03)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.14 + 0.28)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now + idx * 0.14)
      osc.stop(now + idx * 0.14 + 0.3)
    })
    window.setTimeout(() => {
      void ctx.close().catch(() => {})
    }, 1000)
    return true
  } catch {
    return false
  }
}

export async function requestWebNotificationPermission(): Promise<'granted' | 'denied' | 'default' | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported'
  }
  if (Notification.permission === 'granted' || Notification.permission === 'denied') {
    return Notification.permission
  }
  try {
    return await Notification.requestPermission()
  } catch {
    return Notification.permission
  }
}

export function showBrowserPillNotification(title: string, body: string): boolean {
  if (typeof window === 'undefined' || !('Notification' in window)) return false
  if (Notification.permission !== 'granted') return false
  try {
    new Notification(title, {
      body,
      tag: `meetdoc-pill-${Date.now()}`,
    })
    return true
  } catch {
    return false
  }
}
