import { describe, it, expect } from 'vitest'
import {
  generateSlotsForIntervals,
  validateDayIntervals,
  getAvailableSlotsForDay,
} from '../utils/scheduleUtils'
import { initiatePayment, isPaymentGatewayConfigured } from '../lib/paymentGateway'
import { getClinicDateIso, getWeekdayName } from '../lib/supabase'

describe('MeetDoc Supabase Integration & Business Rules', () => {
  it('generates strict 20-minute consultation slots across multiple daily intervals', () => {
    const slots = generateSlotsForIntervals([
      { startTime: '10:00', endTime: '11:00' },
      { startTime: '17:00', endTime: '17:40' },
    ])
    expect(slots).toEqual(['10:00', '10:20', '10:40', '17:00', '17:20'])
  })

  it('rejects overlapping schedule intervals and intervals shorter than 20 minutes', () => {
    const overlap = validateDayIntervals([
      { startTime: '10:00', endTime: '12:00' },
      { startTime: '11:30', endTime: '13:00' },
    ])
    expect(overlap.valid).toBe(false)

    const tooShort = validateDayIntervals([{ startTime: '10:00', endTime: '10:15' }])
    expect(tooShort.valid).toBe(false)
  })

  it('excludes booked slots and blackout dates from available slots', () => {
    const scheduleDay = {
      day: 'Monday' as const,
      isAvailable: true,
      intervals: [{ startTime: '10:00', endTime: '11:00' }],
      slotDurationMinutes: 20,
    }
    expect(getAvailableSlotsForDay(scheduleDay, ['10:20'], false)).toEqual(['10:00', '10:40'])
    expect(getAvailableSlotsForDay(scheduleDay, ['10:20'], true)).toEqual([])
  })

  it('returns honest PENDING payment status when no live payment gateway is configured', async () => {
    expect(isPaymentGatewayConfigured).toBe(false)
    const res = await initiatePayment({
      amount: 800,
      currency: '৳',
      method: 'bKash',
      description: 'Test consultation',
    })
    expect(res.gatewayConfigured).toBe(false)
    expect(res.status).toBe('PENDING')
    expect(res.transactionReference).toBeNull()
  })

  it('computes consistent YYYY-MM-DD clinic dates and weekday names', () => {
    const todayIso = getClinicDateIso(0)
    expect(todayIso).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(getWeekdayName('2026-11-25')).toBe('Wednesday')
  })
})
