import type { TimeInterval, DoctorScheduleDay } from '../types/models'

/**
 * Converts "HH:mm" 24-hour time to minutes since midnight.
 */
export function timeToMinutes(time: string): number {
  if (!time) return 0
  const [hStr, mStr] = time.split(':')
  const h = parseInt(hStr, 10) || 0
  const m = parseInt(mStr, 10) || 0
  return h * 60 + m
}

/**
 * Converts minutes since midnight back to "HH:mm" 24-hour time.
 */
export function minutesToTime(mins: number): string {
  const normalized = Math.max(0, Math.min(mins, 24 * 60 - 1))
  const h = Math.floor(normalized / 60)
  const m = normalized % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

/**
 * Formats "HH:mm" time string into 12-hour AM/PM string (e.g. "10:00 AM", "1:30 PM").
 */
export function formatTime12Hour(time: string): string {
  if (!time) return ''
  const [hStr, mStr] = time.split(':')
  const hour = parseInt(hStr, 10)
  const ampm = hour >= 12 ? 'PM' : 'AM'
  const displayHour = hour % 12 === 0 ? 12 : hour % 12
  return `${displayHour}:${mStr} ${ampm}`
}

/**
 * Formats a time interval for display (e.g. "10:00 AM – 1:00 PM").
 */
export function formatInterval(interval: TimeInterval): string {
  return `${formatTime12Hour(interval.startTime)} – ${formatTime12Hour(interval.endTime)}`
}

/**
 * Validates a single interval against constraints and checks for collisions
 * with other intervals in the same weekday list.
 */
export function validateInterval(
  startTime: string,
  endTime: string,
  existingIntervals: TimeInterval[] = [],
  ignoreIndex: number = -1
): { valid: boolean; error?: string } {
  if (!startTime || !endTime) {
    return { valid: false, error: 'Start and end times are required.' }
  }

  const startMins = timeToMinutes(startTime)
  const endMins = timeToMinutes(endTime)

  if (endMins <= startMins) {
    return { valid: false, error: 'End time must be strictly later than start time.' }
  }

  const duration = endMins - startMins
  if (duration < 20) {
    return {
      valid: false,
      error: 'Interval duration must be at least 20 minutes to accommodate a consultation slot.',
    }
  }

  for (let i = 0; i < existingIntervals.length; i++) {
    if (i === ignoreIndex) continue
    const other = existingIntervals[i]
    const otherStart = timeToMinutes(other.startTime)
    const otherEnd = timeToMinutes(other.endTime)

    // Overlap condition: max(start1, start2) < min(end1, end2)
    const overlapStart = Math.max(startMins, otherStart)
    const overlapEnd = Math.min(endMins, otherEnd)

    if (overlapStart < overlapEnd) {
      return {
        valid: false,
        error: `Interval (${startTime}–${endTime}) overlaps with existing interval (${other.startTime}–${other.endTime}).`,
      }
    }
  }

  return { valid: true }
}

/**
 * Validates an entire list of intervals for a day.
 */
export function validateDayIntervals(intervals: TimeInterval[]): { valid: boolean; error?: string } {
  for (let i = 0; i < intervals.length; i++) {
    const item = intervals[i]
    const check = validateInterval(item.startTime, item.endTime, intervals, i)
    if (!check.valid) return check
  }
  return { valid: true }
}

/**
 * Automatically generates strict 20-minute consultation slots inside availability intervals.
 * 
 * Rules:
 * - Every slot is exactly 20 minutes (per MeetDoc business rules).
 * - No partial appointments.
 * - No appointments cross interval boundaries.
 * - Slots are sorted chronologically and deduplicated.
 */
export function generateSlotsForIntervals(intervals: TimeInterval[]): string[] {
  if (!intervals || intervals.length === 0) return []

  // Sort intervals chronologically by start time
  const sorted = [...intervals].sort(
    (a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime)
  )

  const slotsSet = new Set<string>()

  for (const interval of sorted) {
    const startMins = timeToMinutes(interval.startTime)
    const endMins = timeToMinutes(interval.endTime)

    // Fit complete 20-minute slots strictly within [startMins, endMins]
    for (let t = startMins; t + 20 <= endMins; t += 20) {
      slotsSet.add(minutesToTime(t))
    }
  }

  return Array.from(slotsSet).sort((a, b) => timeToMinutes(a) - timeToMinutes(b))
}

/**
 * Returns available 20-minute appointment slots for a given schedule day,
 * excluding blackout dates and already booked appointment times.
 */
export function getAvailableSlotsForDay(
  scheduleDay: DoctorScheduleDay | undefined,
  bookedSlotTimes: string[] = [],
  isBlackout: boolean = false
): string[] {
  if (isBlackout || !scheduleDay || !scheduleDay.isAvailable) {
    return []
  }

  const intervals = scheduleDay.intervals && scheduleDay.intervals.length > 0
    ? scheduleDay.intervals
    : (scheduleDay.startTime && scheduleDay.endTime
        ? [{ startTime: scheduleDay.startTime, endTime: scheduleDay.endTime }]
        : [])

  if (intervals.length === 0) {
    return []
  }

  const allSlots = generateSlotsForIntervals(intervals)
  const bookedSet = new Set(bookedSlotTimes)

  return allSlots.filter((slot) => !bookedSet.has(slot))
}

