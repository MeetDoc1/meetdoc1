import type { Appointment, NotificationItem } from '../types/models'

export type DoseSlot = 'morning' | 'noon' | 'night'

export interface MedicineReminderSettings {
  enabled: boolean
  morningTime: string // 24h HH:mm
  noonTime: string    // 24h HH:mm
  nightTime: string   // 24h HH:mm
}

export const DEFAULT_MEDICINE_REMINDER_SETTINGS: MedicineReminderSettings = {
  enabled: true,
  morningTime: '09:00',
  noonTime: '14:00',
  nightTime: '22:00',
}

export interface PlannedMedicineItem {
  key: string
  appointmentId: string
  medicineName: string
  dosage: string
  frequency: string
  duration: string
  instructions: string
  doctorName: string
  startDate: string
  endDate: string
  slots: DoseSlot[]
  scheduledTimes: { slot: DoseSlot; time24: string; timeLabel: string }[]
}

const BENGALI_DIGITS: Record<string, string> = {
  '০': '0',
  '১': '1',
  '২': '2',
  '৩': '3',
  '৪': '4',
  '৫': '5',
  '৬': '6',
  '৭': '7',
  '৮': '8',
  '৯': '9',
}

const FRACTION_SYMBOLS: Record<string, string> = {
  '½': '0.5',
  '¼': '0.25',
  '¾': '0.75',
}

export function normalizeNumericText(input: string): string {
  return input
    .replace(/[০-৯]/g, (d) => BENGALI_DIGITS[d] ?? d)
    .replace(/[½¼¾]/g, (f) => FRACTION_SYMBOLS[f] ?? f)
}

function parseDoseAmount(token: string): number {
  const cleaned = token.trim()
  if (cleaned.includes('/')) {
    const [num, den] = cleaned.split('/').map(Number)
    if (Number.isFinite(num) && Number.isFinite(den) && den > 0) {
      return num / den
    }
  }
  const value = Number(cleaned)
  return Number.isFinite(value) ? value : 0
}

/**
 * Normalizes a time string to `HH:mm` (24-hour). Falls back to default if invalid.
 */
export function normalizeTimeHm(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback
  const match = raw.trim().match(/^(\d{1,2}):(\d{2})$/)
  if (!match) return fallback
  const h = Number(match[1])
  const m = Number(match[2])
  if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return fallback
  }
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

export function normalizeMedicineReminderSettings(raw: unknown): MedicineReminderSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_MEDICINE_REMINDER_SETTINGS }
  }
  const obj = raw as Record<string, unknown>
  return {
    enabled: typeof obj.enabled === 'boolean' ? obj.enabled : DEFAULT_MEDICINE_REMINDER_SETTINGS.enabled,
    morningTime: normalizeTimeHm(obj.morningTime, DEFAULT_MEDICINE_REMINDER_SETTINGS.morningTime),
    noonTime: normalizeTimeHm(obj.noonTime, DEFAULT_MEDICINE_REMINDER_SETTINGS.noonTime),
    nightTime: normalizeTimeHm(obj.nightTime, DEFAULT_MEDICINE_REMINDER_SETTINGS.nightTime),
  }
}

function toBanglaDigits(input: string): string {
  const digits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯']
  return input.replace(/\d/g, (d) => digits[Number(d)])
}

export function formatTime12h(hhmm: string, language: 'en' | 'bn' = 'en'): string {
  const normalized = normalizeTimeHm(hhmm, '09:00')
  const [hStr, mStr] = normalized.split(':')
  const h = Number(hStr)
  const isBn = language === 'bn'
  const suffix = h >= 12 ? (isBn ? 'পিএম' : 'PM') : (isBn ? 'এএম' : 'AM')
  const hour12 = h % 12 === 0 ? 12 : h % 12
  const formatted = `${hour12}:${mStr}`
  return `${isBn ? toBanglaDigits(formatted) : formatted} ${suffix}`
}

export function getDoseSlotLabel(slot: DoseSlot, language: 'en' | 'bn' = 'en'): string {
  if (language === 'bn') {
    if (slot === 'morning') return 'সকাল'
    if (slot === 'noon') return 'দুপুর'
    return 'রাত'
  }
  if (slot === 'morning') return 'Morning'
  if (slot === 'noon') return 'Noon'
  return 'Night'
}

export function getSlotTime(settings: MedicineReminderSettings, slot: DoseSlot): string {
  if (slot === 'morning') return settings.morningTime
  if (slot === 'noon') return settings.noonTime
  return settings.nightTime
}

/**
 * Parses doctor prescription frequencies such as `1+0+1`, `1-0-1 (After meals)`,
 * `1+1+1`, `0+0+1`, `Twice daily`, `Once daily at night`, `3 times daily`, etc.
 */
export function parseMedicineDoseSlots(frequency: string): DoseSlot[] {
  const norm = normalizeNumericText(frequency || '').trim().toLowerCase()
  if (!norm) return []

  const threeSlotMatch = norm.match(
    /(\d+(?:\.\d+)?|\d+\/\d+)\s*[+\-\s]\s*(\d+(?:\.\d+)?|\d+\/\d+)\s*[+\-\s]\s*(\d+(?:\.\d+)?|\d+\/\d+)/
  )
  if (threeSlotMatch) {
    const slots: DoseSlot[] = []
    if (parseDoseAmount(threeSlotMatch[1]) > 0) slots.push('morning')
    if (parseDoseAmount(threeSlotMatch[2]) > 0) slots.push('noon')
    if (parseDoseAmount(threeSlotMatch[3]) > 0) slots.push('night')
    return slots
  }

  const keywordSlots: DoseSlot[] = []
  if (/(morning|সকাল|breakfast|\bam\b)/.test(norm)) keywordSlots.push('morning')
  if (/(noon|afternoon|lunch|midday|দুপুর)/.test(norm)) keywordSlots.push('noon')
  if (/(night|bedtime|dinner|sleep|\bhs\b|রাত)/.test(norm)) keywordSlots.push('night')
  if (keywordSlots.length > 0) {
    return keywordSlots
  }

  if (/(3\s*times|three\s*times|thrice|\btds\b|\btid\b|3\s*বার)/.test(norm)) {
    return ['morning', 'noon', 'night']
  }
  if (/(2\s*times|twice|\bbd\b|\bbid\b|2\s*বার)/.test(norm)) {
    return ['morning', 'night']
  }
  if (/(1\s*time|once|\bod\b|\bqd\b|daily|1\s*বার)/.test(norm)) {
    return ['morning']
  }

  return []
}

export function parseMedicineDurationDays(duration?: string): number {
  const norm = normalizeNumericText(duration || '').trim().toLowerCase()
  if (!norm) return 7
  if (/(ongoing|continue|indefinite|চলমান)/.test(norm)) return 3650
  const numMatch = norm.match(/(\d+)/)
  if (!numMatch) return 7
  const n = Math.max(1, Number(numMatch[1]))
  if (/(week|সপ্তাহ)/.test(norm)) return n * 7
  if (/(month|মাস)/.test(norm)) return n * 30
  return n
}

function addDaysIso(isoDate: string, offsetDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number)
  const dt = new Date(Date.UTC(y || 2026, (m || 1) - 1, (d || 1) + offsetDays))
  return dt.toISOString().slice(0, 10)
}

export function getLocalDateAndHm(now: Date = new Date()): { dateIso: string; hhmm: string } {
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  const hh = String(now.getHours()).padStart(2, '0')
  const mm = String(now.getMinutes()).padStart(2, '0')
  return { dateIso: `${y}-${m}-${d}`, hhmm: `${hh}:${mm}` }
}

/**
 * Extracts active prescribed medicines for a given date along with the patient's
 * resolved daily dose reminder schedule.
 */
export function buildActiveMedicinePlan(
  appointments: Appointment[],
  settings: MedicineReminderSettings,
  todayIso: string = getLocalDateAndHm().dateIso
): PlannedMedicineItem[] {
  const planned: PlannedMedicineItem[] = []
  for (const apt of appointments) {
    if (apt.status === 'CANCELLED' || apt.status === 'NO_SHOW') continue
    const medicines = apt.prescription?.medicines
    if (!medicines || medicines.length === 0) continue

    for (const med of medicines) {
      const slots = parseMedicineDoseSlots(med.frequency)
      if (slots.length === 0) continue
      const durationDays = parseMedicineDurationDays(med.duration)
      const endDate = addDaysIso(apt.date, durationDays - 1)
      if (todayIso < apt.date || todayIso > endDate) continue

      planned.push({
        key: `${apt.id}|${med.name}`,
        appointmentId: apt.id,
        medicineName: med.name,
        dosage: med.dosage || '1 dose',
        frequency: med.frequency,
        duration: med.duration || `${durationDays} days`,
        instructions: med.instructions || '',
        doctorName: apt.doctorName,
        startDate: apt.date,
        endDate,
        slots,
        scheduledTimes: slots.map((slot) => {
          const time24 = getSlotTime(settings, slot)
          return { slot, time24, timeLabel: formatTime12h(time24) }
        }),
      })
    }
  }
  return planned
}

/**
 * Computes due medicine reminder notifications for today whose scheduled slot time
 * (`morningTime`, `noonTime`, `nightTime`) has arrived and has not yet been triggered.
 */
export function findDueMedicineReminders(params: {
  appointments: Appointment[]
  settings: MedicineReminderSettings
  recipientId: string
  triggeredKeys: ReadonlySet<string>
  now?: Date
}): { notifications: NotificationItem[]; newlyTriggeredKeys: string[] } {
  const { appointments, settings, recipientId, triggeredKeys, now = new Date() } = params
  if (!settings.enabled || !recipientId) {
    return { notifications: [], newlyTriggeredKeys: [] }
  }

  const { dateIso, hhmm } = getLocalDateAndHm(now)
  const plan = buildActiveMedicinePlan(appointments, settings, dateIso)
  const notifications: NotificationItem[] = []
  const newlyTriggeredKeys: string[] = []

  for (const item of plan) {
    for (const sched of item.scheduledTimes) {
      if (hhmm < sched.time24) continue
      const doseKey = `med:${item.appointmentId}:${item.medicineName}:${dateIso}:${sched.slot}`
      if (triggeredKeys.has(doseKey)) continue

      const slotEn = getDoseSlotLabel(sched.slot, 'en')
      const slotBn = getDoseSlotLabel(sched.slot, 'bn')
      const instrText = item.instructions ? ` ${item.instructions}.` : ''

      newlyTriggeredKeys.push(doseKey)
      notifications.push({
        id: doseKey,
        recipientRole: 'patient',
        recipientId,
        title: `Medicine Reminder: ${item.medicineName} (${slotEn})`,
        titleBn: `ওষুধের সময়: ${item.medicineName} (${slotBn})`,
        message: `Time for your ${slotEn.toLowerCase()} dose (${sched.timeLabel}): ${item.medicineName} — ${item.dosage} (${item.frequency}).${instrText} Prescribed by ${item.doctorName}.`,
        messageBn: `${slotBn} (${sched.timeLabel}) ওষুধ সেবনের সময় হয়েছে: ${item.medicineName} — ${item.dosage} (${item.frequency})। চিকিৎসক: ${item.doctorName}।`,
        timestamp: now.toISOString(),
        read: false,
        category: 'reminder',
        link: '/patient/notifications',
      })
    }
  }

  return { notifications, newlyTriggeredKeys }
}
