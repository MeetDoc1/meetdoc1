import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { LanguageProvider } from '../context/LanguageContext'
import { useApp } from '../context/AppContext'
import { DoctorConsultation } from '../pages/doctor/DoctorConsultation'
import { PatientAiAssistant } from '../pages/patient/PatientAiAssistant'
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

  it('PatientAiAssistant renders verified NIH MedlinePlus citation link and specialist reasoning', async () => {
    Element.prototype.scrollIntoView = vi.fn()
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        session_id: 's-uti-ui',
        status: 'FINAL',
        reply: 'A urinary tract infection affects the bladder and urethra.',
        disease: 'Urinary Tract Infections',
        recommended_specialty: 'Urology',
        recommended_specialist: 'Urologist',
        specialist_reason: 'Urologist is matched to your reported symptoms.',
        knowledge_source: 'NIH MedlinePlus',
        confidence: 'HIGH',
        citation: 'NIH MedlinePlus — Urinary Tract Infections (https://medlineplus.gov/urinarytractinfections.html)',
        is_emergency: false,
      }),
    } as Response)

    mockedUseApp.mockReturnValue({
      doctors: [],
    } as unknown as ReturnType<typeof useApp>)

    render(
      <MemoryRouter>
        <LanguageProvider>
          <PatientAiAssistant />
        </LanguageProvider>
      </MemoryRouter>
    )

    const input = screen.getByPlaceholderText(/Describe how you feel/i)
    fireEvent.change(input, { target: { value: 'I have burning urination' } })
    fireEvent.submit(input.closest('form')!)

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalled()
    })

    expect(await screen.findByText(/Urologist is matched to your reported symptoms/i)).toBeInTheDocument()
    expect(screen.getByText(/Source \(NIH MedlinePlus\):/i)).toBeInTheDocument()
    const medlineLink = screen.getByRole('link', {
      name: /https:\/\/medlineplus\.gov\/urinarytractinfections\.html/i,
    })
    expect(medlineLink).toHaveAttribute('href', 'https://medlineplus.gov/urinarytractinfections.html')
    fetchSpy.mockRestore()
  })

  it('binds Symptom Summary strictly to backend present_symptoms and avoids locking specialist on LOW follow-up', async () => {
    Element.prototype.scrollIntoView = vi.fn()
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          session_id: 's-aip-1',
          status: 'FOLLOWUP_REQUIRED',
          reply: 'Have you noticed any limb weakness or dark urine?',
          followup_question: 'Have you noticed any limb weakness or dark urine?',
          recommended_specialty: 'General Medicine',
          recommended_specialist: 'Pulmonologist',
          disease: 'Pneumonia',
          confidence: 'LOW',
          is_emergency: false,
          present_symptoms: ['Severe abdominal pain'],
          ruled_out_symptoms: ['Fever', 'Typhoid Fever'],
        }),
      } as Response)

    mockedUseApp.mockReturnValue({
      doctors: [],
    } as unknown as ReturnType<typeof useApp>)

    render(
      <MemoryRouter>
        <LanguageProvider>
          <PatientAiAssistant />
        </LanguageProvider>
      </MemoryRouter>
    )

    const input = screen.getByPlaceholderText(/Describe how you feel/i)
    fireEvent.change(input, { target: { value: "no fever and not typhoid, I have severe abdominal pain" } })
    fireEvent.submit(input.closest('form')!)

    const symptomsDropdownBtn = await screen.findByRole('button', { name: /Symptoms \(1\)/i })
    expect(symptomsDropdownBtn).toBeInTheDocument()
    expect(screen.queryByText(/✓ Severe abdominal pain/i)).not.toBeInTheDocument()

    fireEvent.click(symptomsDropdownBtn)
    expect(await screen.findByText(/✓ Severe abdominal pain/i)).toBeInTheDocument()
    expect(screen.queryByText(/✓ no fever/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/✓ Pneumonia/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/Recommended specialist/i)).not.toBeInTheDocument()
    fetchSpy.mockRestore()
  })

  it('renders clean FALLBACK internal medicine routing without fake condition or confidence pill', async () => {
    Element.prototype.scrollIntoView = vi.fn()
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        session_id: 's-aip-fallback',
        status: 'FALLBACK',
        reply:
          'Unusual or complex symptom combination — please consult an Internal Medicine specialist or General Physician.',
        disease: null,
        confidence: null,
        recommended_specialty: 'General Medicine',
        recommended_specialist: 'Internal Medicine / General Physician',
        specialist_reason: 'An Internal Medicine physician can evaluate complex multi-system symptoms.',
        is_emergency: false,
        present_symptoms: ['Abdominal pain', 'Dark urine', 'Confusion'],
        ruled_out_symptoms: ['Fever'],
      }),
    } as Response)

    mockedUseApp.mockReturnValue({
      doctors: [
        {
          id: 'doc-gp-1',
          name: 'Dr. Anisur Rahman',
          nameBn: 'ডা. আনিসুর রহমান',
          specialty: 'General Medicine',
          specialtyBn: 'সাধারণ চিকিৎসা (জেনারেল মেডিসিন)',
          degrees: 'MBBS, FCPS',
          experienceYears: 10,
          rating: 4.8,
          reviewCount: 40,
          consultationFee: 700,
          currency: '৳',
          affiliation: 'Dhaka Medical',
          affiliationBn: 'ঢাকা মেডিকেল',
          about: '',
          aboutBn: '',
          languages: ['English', 'Bengali'],
          languagesBn: ['ইংরেজি', 'বাংলা'],
          isOnline: true,
          gender: 'Male',
          status: 'active',
        },
      ],
    } as unknown as ReturnType<typeof useApp>)

    render(
      <MemoryRouter>
        <LanguageProvider>
          <PatientAiAssistant />
        </LanguageProvider>
      </MemoryRouter>
    )

    const input = screen.getByPlaceholderText(/Describe how you feel/i)
    fireEvent.change(input, { target: { value: 'dark urine and confusion' } })
    fireEvent.submit(input.closest('form')!)

    expect(
      await screen.findByText(/Find Internal Medicine \/ General Physician on MeetDoc/i)
    ).toBeInTheDocument()
    expect(screen.getByText(/Dr\. Anisur Rahman/i)).toBeInTheDocument()
    expect(screen.queryByText(/Possible condition:/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/Confidence:/i)).not.toBeInTheDocument()
    fetchSpy.mockRestore()
  })
})
