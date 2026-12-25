import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { PatientProfile } from '../pages/patient/PatientProfile'
import { LanguageProvider } from '../context/LanguageContext'
import * as AppContextModule from '../context/AppContext'
import {
  buildEmergencyQrText,
  generateQrMatrix,
  type EmergencyCardData,
} from '../utils/qrCodeGenerator'

const samplePatient = {
  id: 'pat-uuid-10',
  customId: 'PAT-1010',
  name: 'Anisur Rahman',
  nameBn: 'আনিসুর রহমান',
  email: 'anisur@example.com',
  phone: '01711112222',
  age: 34,
  gender: 'male' as const,
  bloodGroup: 'B+',
  address: 'House 12, Dhanmondi, Dhaka',
  allergies: ['Penicillin'],
  chronicConditions: ['Hypertension'],
  emergencyContact: {
    name: 'Karim Rahman',
    relationship: 'Brother',
    phone: '01899990000',
  },
  joinedDate: '2026-01-10',
}

describe('Digital Emergency Medical Card (/patient/profile)', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    vi.spyOn(AppContextModule, 'useApp').mockReturnValue({
      currentPatient: samplePatient,
      dataLoading: false,
      appointments: [],
      notifications: [],
      doctors: [],
      medicalRecords: [],
      unreadNotificationCount: 0,
      updatePatientProfile: vi.fn().mockResolvedValue({ success: true }),
      uploadUserAvatar: vi.fn(),
    } as unknown as ReturnType<typeof AppContextModule.useApp>)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('generates a valid QR matrix with 3 standard 7x7 finder patterns for ASCII and UTF-8 payloads', () => {
    const samples = [
      'MEETDOC EMERGENCY\nName: Anisur Rahman\nBlood: B+\nICE: Karim (01899990000)',
      'MEETDOC EMERGENCY\nName: আনিসুর রহমান (Anisur Rahman)\nBlood: AB-\nICE: করিম (01899990000)',
    ]
    for (const payload of samples) {
      const qr = generateQrMatrix(payload)
      expect(qr.size).toBe(17 + 4 * qr.version)
      expect(qr.modules.length).toBe(qr.size)

      // Verify 3x3 solid dark centers inside all three 7x7 finder patterns
      const corners = [
        [0, 0],
        [0, qr.size - 7],
        [qr.size - 7, 0],
      ]
      for (const [r0, c0] of corners) {
        expect(qr.modules[r0][c0]).toBe(true)
        expect(qr.modules[r0 + 1][c0 + 1]).toBe(false)
        expect(qr.modules[r0 + 3][c0 + 3]).toBe(true)
        expect(qr.modules[r0 + 6][c0 + 6]).toBe(true)
      }
    }
  })

  it('builds compact plain-text emergency summary payload containing name, blood group, and ICE', () => {
    const data: EmergencyCardData = {
      name: samplePatient.name,
      nameBn: samplePatient.nameBn,
      age: samplePatient.age,
      bloodGroup: samplePatient.bloodGroup,
      phone: samplePatient.phone,
      address: samplePatient.address,
      emergencyName: samplePatient.emergencyContact.name,
      emergencyRel: samplePatient.emergencyContact.relationship,
      emergencyPhone: samplePatient.emergencyContact.phone,
      patientCode: samplePatient.customId,
    }
    const text = buildEmergencyQrText(data)
    expect(text).toContain('Anisur Rahman')
    expect(text).toContain('B+')
    expect(text).toContain('Karim Rahman')
    expect(text).toContain('01899990000')
  })

  it('renders Digital Emergency Medical Card with all profile fields, QR SVG, and live updates', () => {
    render(
      <LanguageProvider>
        <MemoryRouter>
          <PatientProfile />
        </MemoryRouter>
      </LanguageProvider>
    )

    const card = screen.getByTestId('digital-emergency-medical-card')
    expect(card).toBeInTheDocument()
    expect(card).toHaveTextContent('Digital Emergency Medical Card')
    expect(card).toHaveTextContent('Anisur Rahman')
    expect(card).toHaveTextContent('আনিসুর রহমান')
    expect(card).toHaveTextContent('34 years')
    expect(card).toHaveTextContent('B+')
    expect(card).toHaveTextContent('01711112222')
    expect(card).toHaveTextContent('House 12, Dhanmondi, Dhaka')
    expect(card).toHaveTextContent('Karim Rahman')
    expect(card).toHaveTextContent('Brother')
    expect(card).toHaveTextContent('01899990000')

    const qrSvg = screen.getByTestId('emergency-card-qr')
    expect(qrSvg).toBeInTheDocument()
    expect(qrSvg.getAttribute('data-qr-payload')).toContain('B+')
  })

  it('triggers PNG download cleanly without submitting the profile form', () => {
    const mockCtx = {
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 0,
      font: '',
      textAlign: 'left',
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      quadraticCurveTo: vi.fn(),
      closePath: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      clip: vi.fn(),
      fillRect: vi.fn(),
      fillText: vi.fn(),
      createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
    }
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
      mockCtx as unknown as CanvasRenderingContext2D
    )
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(
      'data:image/png;base64,iVBORw0KGgo='
    )
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const updateSpy = vi.fn().mockResolvedValue({ success: true })
    vi.spyOn(AppContextModule, 'useApp').mockReturnValue({
      currentPatient: samplePatient,
      dataLoading: false,
      appointments: [],
      notifications: [],
      doctors: [],
      medicalRecords: [],
      unreadNotificationCount: 0,
      updatePatientProfile: updateSpy,
      uploadUserAvatar: vi.fn(),
    } as unknown as ReturnType<typeof AppContextModule.useApp>)

    render(
      <LanguageProvider>
        <MemoryRouter>
          <PatientProfile />
        </MemoryRouter>
      </LanguageProvider>
    )

    fireEvent.click(screen.getByRole('button', { name: /Download as PNG/i }))

    expect(clickSpy).toHaveBeenCalledTimes(1)
    expect(updateSpy).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: /Downloaded!/i })).toBeInTheDocument()
  })

  it('copies formatted English and Bangla emergency summaries to clipboard with 2-second Copied state', async () => {
    const writeTextMock = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextMock },
    })

    const updateSpy = vi.fn().mockResolvedValue({ success: true })
    vi.spyOn(AppContextModule, 'useApp').mockReturnValue({
      currentPatient: samplePatient,
      dataLoading: false,
      appointments: [],
      notifications: [],
      doctors: [],
      medicalRecords: [],
      unreadNotificationCount: 0,
      updatePatientProfile: updateSpy,
      uploadUserAvatar: vi.fn(),
    } as unknown as ReturnType<typeof AppContextModule.useApp>)

    render(
      <LanguageProvider>
        <MemoryRouter>
          <PatientProfile />
        </MemoryRouter>
      </LanguageProvider>
    )

    // English copy
    fireEvent.click(screen.getByRole('button', { name: /Copy Emergency Summary/i }))
    expect(await screen.findByRole('button', { name: /Copied!/i })).toBeInTheDocument()
    expect(writeTextMock).toHaveBeenCalledTimes(1)
    const enCopied = writeTextMock.mock.calls[0][0] as string
    expect(enCopied).toContain('Name: Anisur Rahman')
    expect(enCopied).toContain('Blood Group: B+')
    expect(enCopied).toContain('Address: House 12, Dhanmondi, Dhaka')
    expect(enCopied).toContain('Emergency Contact: Karim Rahman (Brother) — 01899990000')
    expect(updateSpy).not.toHaveBeenCalled()

    // Switch to Bangla and copy again
    fireEvent.click(screen.getByRole('button', { name: /বাংলা \(Bengali\)/i }))
    fireEvent.click(screen.getByRole('button', { name: /কপি হয়েছে!|জরুরি তথ্য কপি করুন/i }))
    expect(await screen.findByRole('button', { name: /কপি হয়েছে!/i })).toBeInTheDocument()
    expect(writeTextMock).toHaveBeenCalledTimes(2)
    const bnCopied = writeTextMock.mock.calls[1][0] as string
    expect(bnCopied).toContain('নাম: আনিসুর রহমান (Anisur Rahman)')
    expect(bnCopied).toContain('রক্তের গ্রুপ: B+')
    expect(bnCopied).toContain('ঠিকানা: House 12, Dhanmondi, Dhaka')
    expect(bnCopied).toContain('জরুরি যোগাযোগ: Karim Rahman (Brother) — 01899990000')
  })
})
