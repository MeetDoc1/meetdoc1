import { describe, it, expect, afterEach } from 'vitest'
import { getApiBaseUrl } from '../lib/apiConfig'
import {
  buildEmptyWeekSchedule,
  formatTimestamp,
  groupSchedulesByDoctor,
  mapAppointmentRow,
  mapDoctorRow,
  mapNotificationRow,
  mapPublicDoctor,
} from '../lib/supabaseMappers'
import type {
  DbAppointmentRow,
  DbDoctorRow,
  DbDoctorScheduleRow,
  DbNotificationRow,
  DbPublicDoctorRow,
} from '../types/database'

describe('supabaseMappers & apiConfig', () => {
  afterEach(() => {
    delete (import.meta.env as Record<string, string | undefined>).VITE_API_URL
  })

  it('normalizes timestamps and builds an empty 7-day schedule', () => {
    expect(formatTimestamp('2026-12-13T10:30:00.000Z')).toBe('2026-12-13 10:30')
    expect(formatTimestamp(null)).toBe('')

    const week = buildEmptyWeekSchedule('doc-1')
    expect(week).toHaveLength(7)
    expect(week[0].day).toBe('Monday')
    expect(week[6].day).toBe('Sunday')
    expect(week.every((d) => !d.isAvailable && d.slotDurationMinutes === 20)).toBe(true)
  })

  it('groups sparse doctor_schedules rows into ordered 7-day weekly maps', () => {
    const rows: DbDoctorScheduleRow[] = [
      {
        id: 'sch-1',
        doctor_id: 'doc-1',
        day_of_week: 'Wednesday',
        is_available: true,
        intervals: [{ startTime: '09:00', endTime: '12:00' }],
        slot_duration_minutes: 30,
        created_at: '2026-12-13T00:00:00Z',
        updated_at: '2026-12-13T00:00:00Z',
      },
    ]
    const grouped = groupSchedulesByDoctor(rows)
    expect(grouped['doc-1']).toHaveLength(7)
    const wed = grouped['doc-1'].find((d) => d.day === 'Wednesday')
    expect(wed?.isAvailable).toBe(true)
    expect(wed?.slotDurationMinutes).toBe(30)
    expect(wed?.intervals).toHaveLength(1)
  })

  it('maps public and joined doctor rows cleanly without losing bilingual defaults', () => {
    const pubRow = {
      id: 'doc-1',
      user_id: 'usr-1',
      full_name: 'Dr. Nadia Islam',
      degrees: 'MBBS, FCPS',
      specialty: 'Cardiology',
      experience_years: 10,
      affiliation: 'NICVD',
      rating: 4.9,
      review_count: 42,
      consultation_fee: 1000,
      is_online: true,
      gender: 'female',
      is_verified: true,
      status: 'active',
      bmdc_reg_number: 'A-12345',
    } as unknown as DbPublicDoctorRow
    const doc = mapPublicDoctor(pubRow)
    expect(doc.nameBn).toBe('Dr. Nadia Islam')
    expect(doc.currency).toBe('৳')

    const joinedRow = {
      ...pubRow,
      profiles: {
        id: 'usr-1',
        full_name: 'Dr. Tariq',
        full_name_bn: 'ডা. তারিক',
        email: 'tariq@meetdoc.test',
        phone: '01700000000',
      },
    } as unknown as DbDoctorRow
    const joined = mapDoctorRow(joinedRow)
    expect(joined.name).toBe('Dr. Tariq')
    expect(joined.email).toBe('tariq@meetdoc.test')
  })

  it('maps appointment and notification rows cleanly', () => {
    const aptRow = {
      id: 'apt-1',
      patient_id: 'pat-1',
      doctor_id: 'doc-1',
      appointment_date: '2026-12-20',
      start_time: '14:30:00',
      duration_minutes: 20,
      consultation_fee: 800,
      doctor_share: 640,
      platform_fee: 160,
      status: 'UPCOMING',
      payment_status: 'PAID',
      reason_for_visit: 'Checkup',
      meeting_room_id: 'room-1',
      is_delayed: false,
      delay_minutes: 0,
      created_at: '2026-12-13T09:00:00Z',
    } as unknown as DbAppointmentRow
    const apt = mapAppointmentRow(aptRow)
    expect(apt.time).toBe('14:30')
    expect(apt.createdAt).toBe('2026-12-13 09:00')

    const notif = mapNotificationRow({
      id: 'n-1',
      recipient_role: 'doctor',
      recipient_id: 'usr-1',
      title: 'Approved',
      title_bn: '',
      message: 'Welcome',
      message_bn: '',
      read: false,
      category: 'system',
      created_at: '2026-12-13T09:00:00Z',
    } as unknown as DbNotificationRow)
    expect(notif.titleBn).toBe('Approved')
    expect(notif.messageBn).toBe('Welcome')
  })

  it('resolves default API base URL cleanly', () => {
    expect(getApiBaseUrl()).toBe('/api')
  })
})
