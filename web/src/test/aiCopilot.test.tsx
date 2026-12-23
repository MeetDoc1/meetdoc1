import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { LanguageProvider } from '../context/LanguageContext'
import { useApp } from '../context/AppContext'
import { DoctorConsultation } from '../pages/doctor/DoctorConsultation'
import { PatientMedicalRecords } from '../pages/patient/PatientMedicalRecords'
import * as aiClient from '../lib/aiClient'
import type { Appointment, MedicalRecordItem } from '../types/models'

vi.mock('../context/AppContext', () => ({
  useApp: vi.fn(),
}))

const mockedUseApp = vi.mocked(useApp)

describe('Claude AI Copilot & Medical Record Analyzer UI', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('DoctorConsultation generates and applies AI SOAP draft notes', async () => {
    const draftSpy = vi.spyOn(aiClient, 'draftSoapNotesWithAi').mockResolvedValue({
      status: 'OK',
      soap_notes: 'Subjective: Dry cough 3d.\nAssessment: Acute Viral Bronchitis',
      suggested_diagnosis: 'Acute Viral Bronchitis',
      patient_advice: 'Stay hydrated and rest.',
      patient_advice_bn: 'পর্যাপ্ত পানি পান করুন।',
      provider: 'anthropic',
    })

    const apt: Appointment = {
      id: 'apt-10',
      customId: 'APT-1010',
      patientId: 'pat-1',
      patientName: 'Anisur Rahman',
      patientNameBn: 'আনিসুর রহমান',
      patientPhone: '01711111111',
      doctorId: 'doc-1',
      doctorName: 'Dr. Nadia Islam',
      doctorNameBn: 'ডা. নাদিয়া ইসলাম',
      doctorSpecialty: 'Cardiology',
      doctorSpecialtyBn: 'হৃদরোগ',
      date: '2026-12-07',
      time: '11:00',
      durationMinutes: 20,
      consultationFee: 1000,
      doctorShare: 750,
      platformFee: 250,
      reschedulingFee: 0,
      status: 'UPCOMING',
      paymentStatus: 'PAID',
      reasonForVisit: 'Dry cough',
      createdAt: '2026-12-07 09:00',
      meetingRoomId: 'meetdoc-apt-1010',
    }

    mockedUseApp.mockReturnValue({
      currentDoctor: { id: 'doc-1', name: 'Dr. Nadia Islam' },
      appointments: [apt],
      medicalRecords: [],
      saveClinicalNotes: vi.fn(),
      completeConsultation: vi.fn(),
      updateAppointmentStatus: vi.fn(),
      getMedicalRecordDownloadUrl: vi.fn(),
    } as unknown as ReturnType<typeof useApp>)

    render(
      <MemoryRouter initialEntries={['/doctor/consultations?appointmentId=apt-10']}>
        <DoctorConsultation />
      </MemoryRouter>
    )

    fireEvent.click(screen.getByRole('button', { name: /AI Draft SOAP/i }))

    await waitFor(() => {
      expect(draftSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          patient_name: 'Anisur Rahman',
          chief_complaint: 'Dry cough',
        })
      )
    })

    expect(await screen.findByText(/AI SOAP draft ready \(anthropic\)/i)).toBeInTheDocument()
    expect(screen.getAllByDisplayValue(/Acute Viral Bronchitis/i)).toHaveLength(2)
  })

  it('PatientMedicalRecords analyzes a clinical document with Claude AI in English & Bangla', async () => {
    const interpretSpy = vi.spyOn(aiClient, 'interpretMedicalRecordWithAi').mockResolvedValue({
      status: 'OK',
      summary: 'Lipid profile shows borderline LDL cholesterol.',
      summary_bn: 'লিপিড প্রোফাইলে এলডিএল সামান্য বেশি।',
      findings: ['Total Cholesterol: 210 mg/dL'],
      findings_bn: ['মোট কোলেস্টেরল: ২১০ mg/dL'],
      disclaimer: 'Consult your physician.',
      provider: 'anthropic',
    })

    const rec: MedicalRecordItem = {
      id: 'rec-ai-1',
      patientId: 'pat-1',
      title: 'Lipid Profile Panel',
      titleBn: 'লিপিড প্রোফাইল',
      type: 'Lab Report',
      doctorName: 'Dr. Nadia Islam',
      date: '2026-12-07',
      fileName: 'lipid-panel.pdf',
      fileSize: '180 KB',
    }

    mockedUseApp.mockReturnValue({
      medicalRecords: [rec],
      currentPatient: { id: 'pat-1', name: 'Mahin Ahmad' },
      dataLoading: false,
      uploadMedicalRecord: vi.fn(),
      deleteMedicalRecord: vi.fn(),
      getMedicalRecordDownloadUrl: vi.fn(),
    } as unknown as ReturnType<typeof useApp>)

    render(
      <MemoryRouter>
        <LanguageProvider>
          <PatientMedicalRecords />
        </LanguageProvider>
      </MemoryRouter>
    )

    fireEvent.click(screen.getByRole('button', { name: /Analyze with AI/i }))

    await waitFor(() => {
      expect(interpretSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Lipid Profile Panel',
          record_type: 'Lab Report',
        })
      )
    })

    expect(await screen.findByText('Lipid profile shows borderline LDL cholesterol.')).toBeInTheDocument()
    expect(screen.getByText('Total Cholesterol: 210 mg/dL')).toBeInTheDocument()

    // Switch to Bangla view
    fireEvent.click(screen.getByRole('button', { name: 'বাংলা' }))
    expect(await screen.findByText('লিপিড প্রোফাইলে এলডিএল সামান্য বেশি।')).toBeInTheDocument()
  })
})
