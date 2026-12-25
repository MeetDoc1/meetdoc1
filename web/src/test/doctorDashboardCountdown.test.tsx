import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, act, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { DoctorDashboard } from '../pages/doctor/DoctorDashboard'
import { LanguageProvider } from '../context/LanguageContext'
import * as AppContextModule from '../context/AppContext'
import * as supabaseModule from '../lib/supabase'
import type { Appointment } from '../types/models'

const baseDoctor = {
  id: 'doc-1',
  name: 'Dr. Rafiqul Islam',
  nameBn: 'ডা. রফিকুল ইসলাম',
  specialty: 'Cardiology',
  specialtyBn: 'কার্ডিওলজি',
  affiliation: 'Dhaka Medical College',
  fee: 1000,
  rating: 4.9,
  reviewsCount: 120,
  experienceYears: 12,
  bmdcNumber: 'A-12345',
  image: '',
  isVerified: true,
}

function makeUpcomingApt(date: string, time: string): Appointment {
  return {
    id: 'apt-next-1',
    customId: 'APT-7001',
    patientId: 'pat-1',
    patientName: 'Anisur Rahman',
    patientNameBn: 'আনিসুর রহমান',
    patientPhone: '01711112222',
    doctorId: 'doc-1',
    doctorName: baseDoctor.name,
    doctorNameBn: baseDoctor.nameBn,
    doctorSpecialty: baseDoctor.specialty,
    doctorSpecialtyBn: baseDoctor.specialtyBn,
    date,
    time,
    durationMinutes: 20,
    consultationFee: 1000,
    doctorShare: 750,
    platformFee: 250,
    status: 'UPCOMING',
    paymentStatus: 'PAID',
    reasonForVisit: 'Routine cardiac follow-up',
    createdAt: '2026-12-25T08:00:00+06:00',
    meetingRoomId: 'meetdoc-apt-7001',
  }
}

function mockDoctorApp(apt: Appointment) {
  vi.spyOn(AppContextModule, 'useApp').mockReturnValue({
    currentDoctor: baseDoctor,
    appointments: [apt],
    transactions: [],
    blackoutDates: [],
    schedule: [],
    patients: [],
    medicalRecords: [],
    dataLoading: false,
    updateAppointmentStatus: vi.fn(),
    enterConsultationCall: vi.fn(),
    getMedicalRecordDownloadUrl: vi.fn(),
    syncPatientsFromSupabase: vi.fn(),
  } as unknown as ReturnType<typeof AppContextModule.useApp>)
}

describe('DoctorDashboard Next Scheduled Patient Live Countdown', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('shows live "Starts in 14m 22s" countdown and ticks every second without pulsing Consult Now', () => {
    // Appointment at 10:00:00+06:00; current time 09:45:38+06:00 => 14m 22s remaining
    vi.setSystemTime(new Date('2026-12-26T09:45:38+06:00'))
    mockDoctorApp(makeUpcomingApt('2026-12-26', '10:00'))

    const { unmount } = render(
      <LanguageProvider>
        <MemoryRouter>
          <DoctorDashboard />
        </MemoryRouter>
      </LanguageProvider>
    )

    const pill = screen.getByTestId('next-visit-countdown')
    expect(pill).toHaveTextContent('Starts in 14m 22s')
    expect(pill).not.toHaveClass('is-soon')

    const consultButtons = screen.getAllByRole('button', { name: /Consult Now/i })
    expect(consultButtons.length).toBeGreaterThan(0)
    consultButtons.forEach((btn) => {
      expect(btn).not.toHaveClass('consult-now-pulse')
    })

    // Advance by 1 second and verify live tick
    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(screen.getByTestId('next-visit-countdown')).toHaveTextContent('Starts in 14m 21s')

    const clearSpy = vi.spyOn(window, 'clearInterval')
    unmount()
    expect(clearSpy).toHaveBeenCalled()
  })

  it('shows "Starting Soon" under 10 minutes and highlights Consult Now with pulsing border within 5 minutes', () => {
    // 7m 30s before 10:00:00+06:00 => Starting Soon, not yet within 5 min
    vi.setSystemTime(new Date('2026-12-26T09:52:30+06:00'))
    mockDoctorApp(makeUpcomingApt('2026-12-26', '10:00'))

    render(
      <LanguageProvider>
        <MemoryRouter>
          <DoctorDashboard />
        </MemoryRouter>
      </LanguageProvider>
    )

    const pill = screen.getByTestId('next-visit-countdown')
    expect(pill).toHaveTextContent('Starting Soon · 7m 30s')
    expect(pill).toHaveClass('is-soon')
    screen.getAllByRole('button', { name: /Consult Now/i }).forEach((btn) => {
      expect(btn).not.toHaveClass('consult-now-pulse')
    })

    // Advance 3 minutes => 4m 30s left (within 5 minutes) => Consult Now gets pulsing highlight
    act(() => {
      vi.advanceTimersByTime(3 * 60 * 1000)
    })
    expect(screen.getByTestId('next-visit-countdown')).toHaveTextContent('Starting Soon · 4m 30s')
    const pulsingButtons = screen
      .getAllByRole('button', { name: /Consult Now/i })
      .filter((btn) => btn.classList.contains('consult-now-pulse'))
    expect(pulsingButtons.length).toBeGreaterThanOrEqual(2)
  })

  it('renders Accepting Visits / On Break toggle pill next to Availability and persists is_available to Supabase', async () => {
    vi.setSystemTime(new Date('2026-12-26T09:45:00+06:00'))
    mockDoctorApp(makeUpcomingApt('2026-12-26', '10:00'))

    const updatePayloads: Array<Record<string, unknown>> = []
    if (supabaseModule.supabase) {
      vi.spyOn(supabaseModule.supabase, 'from').mockImplementation(
        () =>
          ({
            select: () => ({
              eq: () => ({
                maybeSingle: () =>
                  Promise.resolve({ data: { is_available: true }, error: null }),
              }),
            }),
            update: (payload: Record<string, unknown>) => {
              updatePayloads.push(payload)
              return {
                eq: () => Promise.resolve({ error: null }),
              }
            },
          }) as unknown as ReturnType<NonNullable<typeof supabaseModule.supabase>['from']>
      )
    }

    render(
      <LanguageProvider>
        <MemoryRouter>
          <DoctorDashboard />
        </MemoryRouter>
      </LanguageProvider>
    )

    const toggle = screen.getByTestId('doctor-availability-toggle')
    expect(toggle).toHaveTextContent('Accepting Visits')
    expect(toggle).toHaveClass('is-available')
    expect(toggle).toHaveAttribute('aria-checked', 'true')

    await act(async () => {
      fireEvent.click(toggle)
      await Promise.resolve()
    })

    expect(toggle).toHaveTextContent('On Break')
    expect(toggle).toHaveClass('is-on-break')
    expect(toggle).toHaveAttribute('aria-checked', 'false')

    await act(async () => {
      fireEvent.click(toggle)
      await Promise.resolve()
    })

    expect(toggle).toHaveTextContent('Accepting Visits')
    expect(toggle).toHaveClass('is-available')
    expect(toggle).toHaveAttribute('aria-checked', 'true')
    if (supabaseModule.supabase) {
      expect(updatePayloads).toEqual([{ is_available: false }, { is_available: true }])
    }
  })
})
