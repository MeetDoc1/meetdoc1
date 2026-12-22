import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { LanguageProvider } from '../context/LanguageContext'
import { ThemeProvider } from '../context/ThemeContext'
import { useApp } from '../context/AppContext'
import { DashboardLayout } from '../layouts/DashboardLayout'
import { MedicineReminderSettingsCard } from '../components/patient/MedicineReminderSettingsCard'
import {
  buildActiveMedicinePlan,
  findDueMedicineReminders,
  formatTime12h,
  parseMedicineDoseSlots,
  parseMedicineDurationDays,
  type MedicineReminderSettings,
} from '../utils/medicineReminders'
import type { Appointment, NotificationItem } from '../types/models'

vi.mock('../context/AppContext', () => ({
  useApp: vi.fn(),
}))

const mockedUseApp = vi.mocked(useApp)

function makePrescriptionApt(overrides: Partial<Appointment> = {}): Appointment {
  return {
    id: 'apt-med-1',
    customId: 'APT-9501',
    patientId: 'pat-1',
    patientName: 'Najmus Patient',
    patientNameBn: 'নাজমুস',
    patientPhone: '01700000000',
    doctorId: 'doc-1',
    doctorName: 'Dr. Rahim Ahmed',
    doctorNameBn: 'ডা. রহিম',
    doctorSpecialty: 'General Medicine',
    doctorSpecialtyBn: 'সাধারণ চিকিৎসা',
    date: '2026-12-15',
    time: '10:00',
    durationMinutes: 20,
    consultationFee: 800,
    platformFee: 80,
    doctorShare: 720,
    paymentStatus: 'PAID',
    status: 'COMPLETED',
    meetingRoomId: 'meetdoc-9501',
    reasonForVisit: 'Fever and headache',
    symptoms: ['Fever'],
    createdAt: '2026-12-15T10:00:00Z',
    prescription: {
      diagnosis: 'Viral Fever',
      advice: 'Drink water and rest',
      medicines: [
        {
          name: 'Napa 500mg',
          dosage: '1 tablet',
          frequency: '1+0+1',
          duration: '5 days',
          instructions: 'After meal',
        },
        {
          name: 'Azithromycin 500mg',
          dosage: '1 tablet',
          frequency: '0+0+1',
          duration: '3 days',
          instructions: 'At night',
        },
      ],
    },
    ...overrides,
  }
}

describe('Medicine Dose Schedule Parser & Patient Reminder Alerts', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('parses 1+0+1, 1-1-1, Bengali digits, and English frequency phrases accurately', () => {
    expect(parseMedicineDoseSlots('1+0+1')).toEqual(['morning', 'night'])
    expect(parseMedicineDoseSlots('1-1-1 (After meal)')).toEqual(['morning', 'noon', 'night'])
    expect(parseMedicineDoseSlots('0+1+0')).toEqual(['noon'])
    expect(parseMedicineDoseSlots('0+0+1')).toEqual(['night'])
    expect(parseMedicineDoseSlots('১+০+১')).toEqual(['morning', 'night'])
    expect(parseMedicineDoseSlots('Twice daily')).toEqual(['morning', 'night'])
    expect(parseMedicineDoseSlots('Once daily at night')).toEqual(['night'])
    expect(parseMedicineDoseSlots('3 times daily (if fever)')).toEqual(['morning', 'noon', 'night'])
    expect(parseMedicineDurationDays('2 weeks')).toBe(14)
    expect(parseMedicineDurationDays('5 days')).toBe(5)
    expect(formatTime12h('09:00')).toBe('9:00 AM')
    expect(formatTime12h('14:00')).toBe('2:00 PM')
    expect(formatTime12h('22:00')).toBe('10:00 PM')
  })

  it('fires morning and night reminders for Napa 1+0+1 at patient-configured times and skips noon', () => {
    const settings: MedicineReminderSettings = {
      enabled: true,
      morningTime: '09:00',
      noonTime: '14:00',
      nightTime: '22:00',
    }
    const apt = makePrescriptionApt()
    const plan = buildActiveMedicinePlan([apt], settings, '2026-12-16')
    expect(plan).toHaveLength(2)
    expect(plan[0].scheduledTimes.map((s) => s.time24)).toEqual(['09:00', '22:00'])

    const triggered = new Set<string>()

    // 8:30 AM: before morning dose time
    const beforeMorning = findDueMedicineReminders({
      appointments: [apt],
      settings,
      recipientId: 'user-1',
      triggeredKeys: triggered,
      now: new Date(2026, 11, 16, 8, 30),
    })
    expect(beforeMorning.notifications).toHaveLength(0)

    // 9:05 AM: Napa 1+0+1 morning dose due
    const morning = findDueMedicineReminders({
      appointments: [apt],
      settings,
      recipientId: 'user-1',
      triggeredKeys: triggered,
      now: new Date(2026, 11, 16, 9, 5),
    })
    expect(morning.notifications).toHaveLength(1)
    expect(morning.notifications[0].title).toContain('Napa 500mg (Morning)')
    morning.newlyTriggeredKeys.forEach((k) => triggered.add(k))

    // 2:15 PM: 1+0+1 and 0+0+1 have no noon dose, so zero new alerts
    const noon = findDueMedicineReminders({
      appointments: [apt],
      settings,
      recipientId: 'user-1',
      triggeredKeys: triggered,
      now: new Date(2026, 11, 16, 14, 15),
    })
    expect(noon.notifications).toHaveLength(0)

    // 10:05 PM: Napa 1+0+1 night + Azithromycin 0+0+1 night due
    const night = findDueMedicineReminders({
      appointments: [apt],
      settings,
      recipientId: 'user-1',
      triggeredKeys: triggered,
      now: new Date(2026, 11, 16, 22, 5),
    })
    expect(night.notifications).toHaveLength(2)
    expect(night.notifications.map((n) => n.title)).toEqual([
      'Medicine Reminder: Napa 500mg (Night)',
      'Medicine Reminder: Azithromycin 500mg (Night)',
    ])
  })

  it('lets patients customize morning, noon, and night dose times and previews active medicines', async () => {
    const updateSettingsMock = vi.fn().mockResolvedValue({ success: true })
    const todayLocal = new Date()
    const todayIso = `${todayLocal.getFullYear()}-${String(todayLocal.getMonth() + 1).padStart(2, '0')}-${String(todayLocal.getDate()).padStart(2, '0')}`

    mockedUseApp.mockReturnValue({
      currentPatient: {
        id: 'pat-1',
        name: 'Najmus Patient',
        nameBn: 'নাজমুস',
      },
      appointments: [makePrescriptionApt({ date: todayIso })],
      medicineReminderSettings: {
        enabled: true,
        morningTime: '09:00',
        noonTime: '14:00',
        nightTime: '22:00',
      },
      updateMedicineReminderSettings: updateSettingsMock,
    } as unknown as ReturnType<typeof useApp>)

    render(
      <MemoryRouter>
        <LanguageProvider>
          <MedicineReminderSettingsCard />
        </LanguageProvider>
      </MemoryRouter>
    )

    expect(screen.getByText(/Napa 500mg/i)).toBeInTheDocument()
    expect(screen.getByText('Morning 9:00 AM')).toBeInTheDocument()
    expect(screen.getAllByText('Night 10:00 PM')).toHaveLength(2)

    fireEvent.change(screen.getByLabelText(/Morning/i), { target: { value: '08:30' } })
    fireEvent.change(screen.getByLabelText(/Noon/i), { target: { value: '13:30' } })
    fireEvent.change(screen.getByLabelText(/Night/i), { target: { value: '21:30' } })

    fireEvent.click(screen.getByRole('button', { name: /Save Medicine Times/i }))

    await waitFor(() => {
      expect(updateSettingsMock).toHaveBeenCalledWith({
        enabled: true,
        morningTime: '08:30',
        noonTime: '13:30',
        nightTime: '21:30',
      })
    })
  })

  it('renders active medicine alerts in DashboardLayout and dismisses them on Mark Taken', async () => {
    const dismissMock = vi.fn()
    const markReadMock = vi.fn().mockResolvedValue({ success: true })
    const alert: NotificationItem = {
      id: 'med:apt-med-1:napa:morning:2026-12-16',
      recipientRole: 'patient',
      recipientId: 'user-1',
      title: 'Medicine Reminder: Napa 500mg (Morning)',
      titleBn: 'ওষুধ খাওয়ার সময়: Napa 500mg (সকাল)',
      message: 'Take 1 tablet after meal.',
      messageBn: 'খাবারের পর ১টি ট্যাবলেট নিন।',
      timestamp: '2026-12-16T03:00:00Z',
      read: false,
      category: 'reminder',
    }

    mockedUseApp.mockReturnValue({
      authUser: {
        id: 'user-1',
        role: 'patient',
        fullName: 'Najmus Patient',
        fullNameBn: 'নাজমুস',
        email: 'patient@example.com',
        preferredLanguage: 'en',
      },
      currentRole: 'patient',
      currentPatient: {
        id: 'pat-1',
        name: 'Najmus Patient',
        nameBn: 'নাজমুস',
      },
      currentDoctor: null,
      unreadNotificationCount: 1,
      signOut: vi.fn().mockResolvedValue(undefined),
      dataLoading: false,
      dataError: null,
      refreshAllData: vi.fn().mockResolvedValue(undefined),
      activeMedicineAlerts: [alert],
      dismissMedicineAlert: dismissMock,
      markNotificationAsRead: markReadMock,
    } as unknown as ReturnType<typeof useApp>)

    render(
      <MemoryRouter>
        <ThemeProvider>
          <LanguageProvider>
            <DashboardLayout />
          </LanguageProvider>
        </ThemeProvider>
      </MemoryRouter>
    )

    expect(screen.getByRole('status')).toHaveTextContent('Medicine Reminder: Napa 500mg (Morning)')
    expect(screen.getByText('Take 1 tablet after meal.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Mark Taken/i }))

    await waitFor(() => {
      expect(markReadMock).toHaveBeenCalledWith(alert.id)
      expect(dismissMock).toHaveBeenCalledWith(alert.id)
    })
  })
})
