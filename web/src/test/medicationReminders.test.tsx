import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { LanguageProvider } from '../context/LanguageContext'
import { useApp } from '../context/AppContext'
import { PatientProfile } from '../pages/patient/PatientProfile'
import { DoctorProfile } from '../pages/doctor/DoctorProfile'
import { PatientNotifications } from '../pages/patient/PatientNotifications'
import {
  formatReminderSlotsSummary,
  formatReminderTime12h,
  parseMedicationSchedule,
} from '../utils/medicationReminders'

vi.mock('../context/AppContext', () => ({
  useApp: vi.fn(),
}))

const mockedUseApp = vi.mocked(useApp)

describe('Medication Pill Reminders & Profile Time Preferences (Web)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('parses 1+0+1, 1-0-1, 1+1+1, Twice daily, and duration strings accurately', () => {
    expect(parseMedicationSchedule('1+0+1', '5 days')).toEqual({
      morningDose: true,
      noonDose: false,
      nightDose: true,
      durationDays: 5,
    })
    expect(parseMedicationSchedule('1-0-1 (After meals)', '2 weeks')).toEqual({
      morningDose: true,
      noonDose: false,
      nightDose: true,
      durationDays: 14,
    })
    expect(parseMedicationSchedule('1+1+1', '3 days')).toEqual({
      morningDose: true,
      noonDose: true,
      nightDose: true,
      durationDays: 3,
    })
    expect(parseMedicationSchedule('Twice daily', '7 days')).toEqual({
      morningDose: true,
      noonDose: false,
      nightDose: true,
      durationDays: 7,
    })
    expect(formatReminderTime12h('10:00')).toBe('10:00 AM')
    expect(formatReminderTime12h('20:00')).toBe('8:00 PM')
    expect(
      formatReminderSlotsSummary({
        morningDose: true,
        noonDose: false,
        nightDose: true,
        morningTime: '10:00',
        noonTime: '14:00',
        nightTime: '20:00',
      })
    ).toBe('Morning (10:00 AM) • Night (8:00 PM)')
  })

  it('renders and saves custom reminder times in PatientProfile & DoctorProfile, and shows reminders in PatientNotifications', async () => {
    const updatePrefsMock = vi.fn().mockResolvedValue({ success: true })
    const toggleActiveMock = vi.fn().mockResolvedValue({ success: true })

    mockedUseApp.mockReturnValue({
      authUser: {
        id: 'usr-pat-1',
        fullName: 'Najmus Patient',
        fullNameBn: 'নাজমুস',
        email: 'pat@example.com',
        phone: '01700000000',
        role: 'patient',
        accountStatus: 'active',
        preferredLanguage: 'en',
        medicationRemindersEnabled: true,
        reminderMorningTime: '10:00',
        reminderNoonTime: '14:00',
        reminderNightTime: '20:00',
      },
      currentPatient: {
        id: 'pat-1',
        userId: 'usr-pat-1',
        name: 'Najmus Patient',
        nameBn: 'নাজমুস',
        email: 'pat@example.com',
        phone: '01700000000',
        age: 26,
        gender: 'male',
        bloodGroup: 'B+',
        address: 'Dhaka',
        preferredLanguage: 'en',
        emergencyContact: { name: '', relationship: '', phone: '' },
        allergies: [],
        chronicConditions: [],
        status: 'active',
        joinedDate: '2026-01-01',
      },
      currentDoctor: {
        id: 'doc-1',
        userId: 'usr-pat-1',
        name: 'Dr. Rahim Ahmed',
        nameBn: 'ডা. রহিম',
        degrees: 'MBBS',
        specialty: 'Medicine',
        specialtyBn: 'মেডিসিন',
        experienceYears: 8,
        affiliation: 'DMCH',
        affiliationBn: 'DMCH',
        rating: 4.9,
        reviewCount: 10,
        languages: ['English'],
        languagesBn: ['ইংরেজি'],
        consultationFee: 800,
        currency: '৳',
        nextAvailable: 'Today',
        nextAvailableBn: 'আজ',
        isOnline: true,
        gender: 'male',
        isVerified: true,
        status: 'active',
        bmdcRegNumber: 'A-1234',
        about: 'Physician',
        aboutBn: 'চিকিৎসক',
      },
      dataLoading: false,
      medicationReminders: [
        {
          id: 'rem-1',
          appointmentId: 'apt-1',
          patientId: 'pat-1',
          patientUserId: 'usr-pat-1',
          doctorName: 'Dr. Rahim Ahmed',
          medicineName: 'Paracetamol 500mg',
          dosage: '1 tablet',
          frequency: '1+0+1',
          instructions: 'After meals',
          morningDose: true,
          noonDose: false,
          nightDose: true,
          morningTime: '10:00',
          noonTime: '14:00',
          nightTime: '20:00',
          startDate: '2026-12-17',
          durationDays: 5,
          endDate: '2026-12-21',
          isActive: true,
          createdAt: '2026-12-17T10:00:00Z',
        },
      ],
      notifications: [
        {
          id: 'notif-pill-1',
          recipientRole: 'patient',
          recipientId: 'usr-pat-1',
          title: 'Night Pill Reminder: Paracetamol 500mg',
          titleBn: 'রাত-এর ওষুধের সময়: Paracetamol 500mg',
          message: 'Time (20:00) to take Paracetamol 500mg (1 tablet). After meals',
          messageBn: 'এখন (20:00) Paracetamol 500mg খাওয়ার সময় হয়েছে।',
          timestamp: '2026-12-17 20:00',
          read: false,
          category: 'reminder',
          link: '/patient/notifications',
        },
      ],
      updatePatientProfile: vi.fn().mockResolvedValue({ success: true }),
      updateDoctorProfile: vi.fn().mockResolvedValue({ success: true }),
      uploadUserAvatar: vi.fn().mockResolvedValue({ success: true }),
      updateMedicationReminderPreferences: updatePrefsMock,
      toggleMedicationReminderActive: toggleActiveMock,
      markNotificationAsRead: vi.fn().mockResolvedValue({ success: true }),
      markAllNotificationsAsRead: vi.fn().mockResolvedValue({ success: true }),
    } as unknown as ReturnType<typeof useApp>)

    const { unmount } = render(
      <MemoryRouter>
        <LanguageProvider>
          <PatientProfile />
        </LanguageProvider>
      </MemoryRouter>
    )

    const morningInput = screen.getByLabelText(/Morning Dose/i) as HTMLInputElement
    const nightInput = screen.getByLabelText(/Night Dose/i) as HTMLInputElement
    expect(morningInput.value).toBe('10:00')
    expect(nightInput.value).toBe('20:00')

    fireEvent.change(morningInput, { target: { value: '09:30' } })
    fireEvent.change(nightInput, { target: { value: '21:15' } })
    fireEvent.click(screen.getByRole('button', { name: /Save Reminder Times/i }))

    await waitFor(() => {
      expect(updatePrefsMock).toHaveBeenCalledWith({
        enabled: true,
        morningTime: '09:30',
        noonTime: '14:00',
        nightTime: '21:15',
      })
    })

    expect(screen.getByText(/Paracetamol 500mg/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Pause/i }))
    await waitFor(() => {
      expect(toggleActiveMock).toHaveBeenCalledWith('rem-1', false)
    })
    unmount()

    // DoctorProfile also exposes the reminder time preferences card
    const { unmount: unmountDoc } = render(
      <MemoryRouter>
        <LanguageProvider>
          <DoctorProfile />
        </LanguageProvider>
      </MemoryRouter>
    )
    expect(screen.getByText(/Medication Pill Reminder Times/i)).toBeInTheDocument()
    unmountDoc()

    // PatientNotifications renders reminder alerts under Reminders tab
    render(
      <MemoryRouter>
        <LanguageProvider>
          <PatientNotifications />
        </LanguageProvider>
      </MemoryRouter>
    )
    fireEvent.click(screen.getByRole('button', { name: /Reminders/i }))
    expect(screen.getByText(/Night Pill Reminder: Paracetamol 500mg/i)).toBeInTheDocument()
  })
})
