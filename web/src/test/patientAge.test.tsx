import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { PatientProfile } from '../pages/patient/PatientProfile'
import { PatientDashboard } from '../pages/patient/PatientDashboard'
import { DoctorPatients } from '../pages/doctor/DoctorPatients'
import { AdminPatients } from '../pages/admin/AdminPatients'
import { LanguageProvider } from '../context/LanguageContext'
import { useApp } from '../context/AppContext'

vi.mock('../context/AppContext', async () => {
  const actual = await vi.importActual<typeof import('../context/AppContext')>('../context/AppContext')
  return {
    ...actual,
    useApp: vi.fn(),
  }
})

const mockedUseApp = vi.mocked(useApp)

const samplePatient = {
  id: 'pat-uuid-1',
  userId: 'user-uuid-1',
  customId: 'pat-101',
  name: 'Anisur Rahman',
  nameBn: 'আনিসুর রহমান',
  email: 'patient.demo@meetdoc.com.bd',
  phone: '+880 1712-345678',
  age: 34,
  gender: 'male' as const,
  bloodGroup: 'B+',
  address: 'Banani, Dhaka',
  preferredLanguage: 'en' as const,
  emergencyContact: {
    name: 'Farzana Rahman',
    relationship: 'Spouse',
    phone: '+880 1715-998877',
  },
  allergies: ['Penicillin'],
  chronicConditions: ['Hypertension'],
  status: 'active' as const,
  joinedDate: '2026-01-15',
}

describe('Supabase Account Age Sync & Display across Web Portals', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('syncs and updates Supabase age in PatientProfile and renders age in PatientDashboard', async () => {
    const updatePatientProfileMock = vi.fn().mockResolvedValue({ success: true })

    mockedUseApp.mockReturnValue({
      currentPatient: { ...samplePatient, age: 0 },
      dataLoading: false,
      appointments: [],
      notifications: [],
      doctors: [],
      medicalRecords: [],
      unreadNotificationCount: 0,
      updatePatientProfile: updatePatientProfileMock,
      uploadUserAvatar: vi.fn(),
      markNotificationAsRead: vi.fn(),
      rescheduleAppointment: vi.fn(),
      cancelAppointment: vi.fn(),
    } as unknown as ReturnType<typeof useApp>)

    const { rerender } = render(
      <LanguageProvider>
        <MemoryRouter>
          <PatientProfile />
        </MemoryRouter>
      </LanguageProvider>
    )

    // Rerender once Supabase patient data arrives with age 34
    mockedUseApp.mockReturnValue({
      currentPatient: samplePatient,
      dataLoading: false,
      appointments: [],
      notifications: [],
      doctors: [],
      medicalRecords: [],
      unreadNotificationCount: 0,
      updatePatientProfile: updatePatientProfileMock,
      uploadUserAvatar: vi.fn(),
      markNotificationAsRead: vi.fn(),
      rescheduleAppointment: vi.fn(),
      cancelAppointment: vi.fn(),
    } as unknown as ReturnType<typeof useApp>)

    rerender(
      <LanguageProvider>
        <MemoryRouter>
          <PatientProfile />
        </MemoryRouter>
      </LanguageProvider>
    )

    const ageInput = screen.getByLabelText(/^Age:$/i) as HTMLInputElement
    expect(ageInput.value).toBe('34')

    fireEvent.change(ageInput, { target: { value: '36' } })
    fireEvent.submit(ageInput.closest('form')!)

    await waitFor(() => {
      expect(updatePatientProfileMock).toHaveBeenCalledWith(
        'pat-uuid-1',
        expect.objectContaining({ age: 36 })
      )
    })

    render(
      <LanguageProvider>
        <MemoryRouter>
          <PatientDashboard />
        </MemoryRouter>
      </LanguageProvider>
    )
    expect(screen.getByText('34 yrs')).toBeInTheDocument()
  })

  it('displays Supabase patient age in DoctorPatients and AdminPatients table and modal', () => {
    mockedUseApp.mockReturnValue({
      patients: [samplePatient],
      appointments: [
        {
          id: 'apt-1',
          customId: 'APT-9001',
          patientId: 'pat-uuid-1',
          patientName: 'Anisur Rahman',
          patientNameBn: 'আনিসুর রহমান',
          patientPhone: '+880 1712-345678',
          doctorId: 'doc-uuid-1',
          doctorName: 'Dr. Rafiqul Islam',
          doctorNameBn: 'ডা. রফিকুল ইসলাম',
          doctorSpecialty: 'General Medicine',
          doctorSpecialtyBn: 'সাধারণ চিকিৎসা',
          date: '2026-12-12',
          time: '10:00',
          durationMinutes: 20,
          consultationFee: 800,
          doctorShare: 600,
          platformFee: 200,
          status: 'UPCOMING',
          paymentStatus: 'PAID',
          reasonForVisit: 'Checkup',
          meetingRoomId: 'room-1',
          createdAt: '2026-12-11',
        },
      ],
      currentDoctor: {
        id: 'doc-uuid-1',
        userId: 'doc-user-1',
        name: 'Dr. Rafiqul Islam',
        nameBn: 'ডা. রফিকুল ইসলাম',
        degrees: 'MBBS',
        specialty: 'General Medicine',
        specialtyBn: 'সাধারণ চিকিৎসা',
        experienceYears: 10,
        affiliation: 'DMC',
        affiliationBn: 'ঢামেক',
        rating: 4.9,
        reviewCount: 20,
        languages: ['English'],
        languagesBn: ['ইংরেজি'],
        consultationFee: 800,
        currency: '৳',
        nextAvailable: 'Today',
        nextAvailableBn: 'আজ',
        isOnline: true,
        gender: 'male',
        about: '',
        aboutBn: '',
      },
      updatePatientStatus: vi.fn(),
    } as unknown as ReturnType<typeof useApp>)

    render(
      <LanguageProvider>
        <MemoryRouter>
          <DoctorPatients />
          <AdminPatients />
        </MemoryRouter>
      </LanguageProvider>
    )

    expect(screen.getAllByText(/34 yrs/).length).toBeGreaterThanOrEqual(2)
    expect(screen.getByText(/Age: 34 yrs/i)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /administrative view/i }))
    expect(screen.getAllByText('34 yrs').length).toBeGreaterThanOrEqual(1)
  })
})
