import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { PatientMedicalRecords } from '../pages/patient/PatientMedicalRecords'
import { DoctorDashboard } from '../pages/doctor/DoctorDashboard'
import { DoctorAppointments } from '../pages/doctor/DoctorAppointments'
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

const patientWithFlags = {
  id: 'pat-101-uuid',
  userId: 'user-101',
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
  allergies: ['Penicillin', 'Dust mite'],
  chronicConditions: ['Hypertension (Stage 1)'],
  status: 'active' as const,
  joinedDate: '2026-01-15',
}

const pastRecord = {
  id: 'rec-1',
  patientId: 'pat-101-uuid',
  doctorId: undefined,
  title: 'Prior Lipid & CBC Report',
  titleBn: 'পূর্ববর্তী লিপিড ও সিবিসি রিপোর্ট',
  type: 'Lab Report' as const,
  doctorName: 'Self-uploaded / External Lab',
  date: '2026-11-28',
  fileName: 'lipid_cbc.pdf',
  fileSize: '540 KB',
  interpretation: {
    summary: 'Mildly elevated LDL cholesterol; normal fasting glucose.',
    summaryBn: 'সামান্য উচ্চ এলডিএল কোলেস্টেরল।',
    findings: ['LDL: 142 mg/dL', 'HbA1c: 5.5%'],
    findingsBn: ['এলডিএল: ১৪২'],
    medicines: [],
  },
}

const upcomingAppointment = {
  id: 'apt-upcoming-1',
  customId: 'APT-9100',
  patientId: 'pat-101-uuid',
  patientName: 'Anisur Rahman',
  patientNameBn: 'আনিসুর রহমান',
  patientPhone: '+880 1712-345678',
  doctorId: 'doc-1-uuid',
  doctorName: 'Dr. Rafiqul Islam',
  doctorNameBn: 'ডা. রফিকুল ইসলাম',
  doctorSpecialty: 'General Medicine',
  doctorSpecialtyBn: 'সাধারণ চিকিৎসা',
  date: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
  time: '10:00',
  durationMinutes: 20,
  consultationFee: 800,
  doctorShare: 600,
  platformFee: 200,
  status: 'UPCOMING' as const,
  paymentStatus: 'PAID' as const,
  reasonForVisit: 'Blood pressure follow-up',
  meetingRoomId: 'room-9100',
  createdAt: '2026-12-11',
}

const currentDoctor = {
  id: 'doc-1-uuid',
  userId: 'doc-user-1',
  customId: 'doc-001',
  name: 'Dr. Rafiqul Islam',
  nameBn: 'ডা. রফিকুল ইসলাম',
  degrees: 'MBBS, FCPS',
  specialty: 'General Medicine',
  specialtyBn: 'সাধারণ চিকিৎসা',
  experienceYears: 14,
  affiliation: 'DMC',
  affiliationBn: 'ঢামেক',
  rating: 4.9,
  reviewCount: 50,
  languages: ['English', 'Bengali'],
  languagesBn: ['ইংরেজি', 'বাংলা'],
  consultationFee: 800,
  currency: '৳',
  nextAvailable: 'Today',
  nextAvailableBn: 'আজ',
  isOnline: true,
  gender: 'male' as const,
  about: '',
  aboutBn: '',
}

describe('Patient Allergies/Chronic Conditions & Doctor Upcoming Call Records Access (Web)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('displays allergies and chronic conditions on PatientMedicalRecords even when empty', () => {
    mockedUseApp.mockReturnValue({
      currentPatient: patientWithFlags,
      medicalRecords: [pastRecord],
      dataLoading: false,
      uploadMedicalRecord: vi.fn(),
      deleteMedicalRecord: vi.fn(),
      getMedicalRecordDownloadUrl: vi.fn(),
    } as unknown as ReturnType<typeof useApp>)

    render(
      <LanguageProvider>
        <MemoryRouter>
          <PatientMedicalRecords />
        </MemoryRouter>
      </LanguageProvider>
    )

    expect(screen.getByText('Known Allergies')).toBeInTheDocument()
    expect(screen.getByText(/Penicillin/)).toBeInTheDocument()
    expect(screen.getByText(/Dust mite/)).toBeInTheDocument()
    expect(screen.getByText('Chronic Conditions')).toBeInTheDocument()
    expect(screen.getByText('Hypertension (Stage 1)')).toBeInTheDocument()
  })

  it('allows doctor with upcoming appointment to inspect patient past medical records on DoctorDashboard and DoctorAppointments', () => {
    mockedUseApp.mockReturnValue({
      currentDoctor,
      patients: [patientWithFlags],
      appointments: [upcomingAppointment],
      transactions: [],
      blackoutDates: [],
      schedule: [],
      medicalRecords: [pastRecord],
      dataLoading: false,
      updateAppointmentStatus: vi.fn(),
      doctorDelayAppointments: vi.fn(),
      getMedicalRecordDownloadUrl: vi.fn().mockResolvedValue('https://example.com/signed.pdf'),
    } as unknown as ReturnType<typeof useApp>)

    const { unmount } = render(
      <LanguageProvider>
        <MemoryRouter>
          <DoctorDashboard />
        </MemoryRouter>
      </LanguageProvider>
    )

    fireEvent.click(screen.getByRole('button', { name: /Past Records \(1\)/i }))
    expect(screen.getByRole('dialog', { name: /Past Medical Records — Anisur Rahman/i })).toBeInTheDocument()
    expect(screen.getByText('Prior Lipid & CBC Report')).toBeInTheDocument()
    expect(screen.getByText('Penicillin, Dust mite')).toBeInTheDocument()
    expect(screen.getByText('Hypertension (Stage 1)')).toBeInTheDocument()
    unmount()

    render(
      <LanguageProvider>
        <MemoryRouter>
          <DoctorAppointments />
        </MemoryRouter>
      </LanguageProvider>
    )

    fireEvent.click(screen.getByRole('button', { name: /Records \(1\)/i }))
    expect(screen.getByRole('dialog', { name: /Past Medical Records — Anisur Rahman/i })).toBeInTheDocument()
    expect(screen.getByText('Mildly elevated LDL cholesterol; normal fasting glucose.')).toBeInTheDocument()
  })
})
