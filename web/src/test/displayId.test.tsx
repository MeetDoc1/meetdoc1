import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { formatDisplayId, isUuid } from '../utils/displayId'
import { AdminAppointments } from '../pages/admin/AdminAppointments'
import { AdminReviews } from '../pages/admin/AdminReviews'
import { AdminAudit } from '../pages/admin/AdminAudit'

const APT_UUID = '10dae0fd-b65d-4507-aedd-e3c6ea351d7e'
const DOC_UUID = '20dae0fd-b65d-4507-aedd-e3c6ea351d7e'
const PAT_UUID = '30dae0fd-b65d-4507-aedd-e3c6ea351d7e'
const REV_UUID = '40dae0fd-b65d-4507-aedd-e3c6ea351d7e'
const DSP_UUID = '50dae0fd-b65d-4507-aedd-e3c6ea351d7e'
const AUD_UUID = '60dae0fd-b65d-4507-aedd-e3c6ea351d7e'
const LOG_UUID = '70dae0fd-b65d-4507-aedd-e3c6ea351d7e'

vi.mock('../context/useLanguage', () => ({
  useLanguage: () => ({
    language: 'en',
    toggleLanguage: vi.fn(),
  }),
}))

vi.mock('../context/AppContext', () => ({
  useApp: () => ({
    doctors: [
      {
        id: DOC_UUID,
        customId: 'doc-001',
        name: 'Dr. Rafiqul Islam',
        nameBn: 'ডা. রফিকুল ইসলাম',
        degrees: 'MBBS',
        specialty: 'General Medicine',
        specialtyBn: 'সাধারণ চিকিৎসা (জেনারেল মেডিসিন)',
        experienceYears: 10,
        affiliation: 'DMC',
        affiliationBn: 'ঢামেক',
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
        about: '',
        aboutBn: '',
      },
    ],
    appointments: [
      {
        id: APT_UUID,
        customId: 'APT-8401',
        patientId: PAT_UUID,
        patientCustomId: 'pat-101',
        patientName: 'Anisur Rahman',
        patientNameBn: 'আনিসুর রহমান',
        patientPhone: '01711111111',
        doctorId: DOC_UUID,
        doctorCustomId: 'doc-001',
        doctorName: 'Dr. Rafiqul Islam',
        doctorNameBn: 'ডা. রফিকুল ইসলাম',
        doctorSpecialty: 'General Medicine',
        doctorSpecialtyBn: 'সাধারণ চিকিৎসা (জেনারেল মেডিসিন)',
        date: '2026-12-11',
        time: '10:00',
        durationMinutes: 20,
        consultationFee: 800,
        doctorShare: 600,
        platformFee: 200,
        status: 'UPCOMING',
        paymentStatus: 'PAID',
        reasonForVisit: 'Checkup',
        createdAt: '2026-12-10 10:00',
        meetingRoomId: 'meetdoc-apt-8401',
      },
    ],
    reviews: [
      {
        id: REV_UUID,
        customId: 'rev-01',
        appointmentId: APT_UUID,
        appointmentCustomId: 'APT-8401',
        patientId: PAT_UUID,
        patientName: 'Anisur Rahman',
        doctorId: DOC_UUID,
        doctorName: 'Dr. Rafiqul Islam',
        rating: 5,
        comment: 'Great consultation',
        date: '2026-12-10',
        status: 'visible',
      },
    ],
    disputes: [
      {
        id: DSP_UUID,
        customId: 'DSP-101',
        appointmentId: APT_UUID,
        appointmentCustomId: 'APT-8401',
        patientId: PAT_UUID,
        patientName: 'Anisur Rahman',
        doctorId: DOC_UUID,
        doctorName: 'Dr. Rafiqul Islam',
        reason: 'Audio drop',
        status: 'OPEN',
        createdAt: '2026-12-10 11:00',
      },
    ],
    auditSessions: [
      {
        id: AUD_UUID,
        customId: 'AUD-501',
        appointmentId: APT_UUID,
        appointmentCustomId: 'APT-8401',
        doctorName: 'Dr. Rafiqul Islam',
        patientName: 'Anisur Rahman',
        startTime: '2026-12-10 10:00',
        durationMinutes: 20,
        status: 'ACTIVE',
        verifiedStatus: 'VERIFIED',
        encryption: 'E2EE',
      },
    ],
    auditLogs: [
      {
        id: LOG_UUID,
        customId: 'LOG-1001',
        action: 'BOOK_APPOINTMENT',
        actorName: 'Anisur Rahman',
        actorRole: 'patient',
        target: 'APT-8401',
        status: 'SUCCESS',
        timestamp: '2026-12-10 10:00',
      },
    ],
    moderateReview: vi.fn(),
    resolveDispute: vi.fn(),
  }),
}))

describe('formatDisplayId & UI custom ID rendering', () => {
  it('prefers Supabase customId and never exposes raw UUIDs', () => {
    expect(isUuid(APT_UUID)).toBe(true)
    expect(formatDisplayId('APT-8401', APT_UUID, 'Appointment')).toBe('APT-8401')
    expect(formatDisplayId(undefined, APT_UUID, 'Appointment')).toBe('Appointment')
    expect(formatDisplayId(null, 'apt-10', 'Appointment')).toBe('apt-10')
  })

  it('displays real Supabase codes instead of raw UUIDs across Admin pages', () => {
    render(
      <MemoryRouter>
        <AdminAppointments />
        <AdminReviews />
        <AdminAudit />
      </MemoryRouter>
    )

    expect(screen.getAllByText('APT-8401').length).toBeGreaterThanOrEqual(2)
    expect(screen.getByText('rev-01')).toBeInTheDocument()
    expect(screen.getByText('AUD-501')).toBeInTheDocument()
    expect(screen.getByText('LOG-1001')).toBeInTheDocument()

    expect(screen.queryByText(APT_UUID)).not.toBeInTheDocument()
    expect(screen.queryByText(REV_UUID)).not.toBeInTheDocument()
    expect(screen.queryByText(AUD_UUID)).not.toBeInTheDocument()
    expect(screen.queryByText(LOG_UUID.substring(0, 8))).not.toBeInTheDocument()
  })
})
