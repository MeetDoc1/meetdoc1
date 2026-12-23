import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { RegisterPage } from '../pages/RegisterPage'
import { LoginPage } from '../pages/LoginPage'
import { AdminDoctors } from '../pages/admin/AdminDoctors'
import { LanguageProvider } from '../context/LanguageContext'
import { useApp } from '../context/AppContext'

vi.mock('../context/AppContext', () => ({
  useApp: vi.fn(),
}))

const mockedUseApp = vi.mocked(useApp)

describe('Doctor Registration, Credential Uploads & Admin Review Workflow', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('submits a doctor signup request with NID and uploaded certification files on RegisterPage', async () => {
    const signUpDoctorMock = vi.fn().mockResolvedValue({
      success: true,
      message: 'Your doctor registration request and documents have been submitted!',
    })

    mockedUseApp.mockReturnValue({
      isAuthenticated: false,
      authUser: null,
      signUpPatient: vi.fn(),
      signUpDoctor: signUpDoctorMock,
      signInWithGoogle: vi.fn(),
      specialties: [
        {
          id: 'spec-1',
          name: 'Cardiology & Heart Health',
          nameBn: 'হৃদরোগ',
          description: '',
          icon: 'HeartIcon',
          popular: true,
          active: true,
        },
      ],
    } as unknown as ReturnType<typeof useApp>)

    render(
      <LanguageProvider>
        <MemoryRouter>
          <RegisterPage />
        </MemoryRouter>
      </LanguageProvider>
    )

    fireEvent.click(screen.getByRole('button', { name: /doctor/i }))

    fireEvent.change(screen.getByPlaceholderText(/dr\. full name/i), {
      target: { value: 'Dr. Nadia Islam' },
    })
    fireEvent.change(screen.getByPlaceholderText(/bmdc license id/i), {
      target: { value: 'A-91234' },
    })
    fireEvent.change(screen.getByPlaceholderText(/nid number/i), {
      target: { value: '1990123456789' },
    })
    fireEvent.change(screen.getByPlaceholderText(/degrees/i), {
      target: { value: 'MBBS, MD' },
    })
    fireEvent.change(screen.getByPlaceholderText(/email address/i), {
      target: { value: 'nadia.islam@clinic.bd' },
    })
    fireEvent.change(screen.getByPlaceholderText(/password \(8\+\)/i), {
      target: { value: 'SecurePass123!' },
    })
    fireEvent.change(screen.getByPlaceholderText(/confirm password/i), {
      target: { value: 'SecurePass123!' },
    })

    const certFile = new File(['cert-content'], 'bmdc_cert.pdf', { type: 'application/pdf' })
    const nidFile = new File(['nid-content'], 'nid_front.jpg', { type: 'image/jpeg' })
    fireEvent.change(screen.getByLabelText(/bmdc registration certificate/i), {
      target: { files: [certFile] },
    })
    fireEvent.change(screen.getByLabelText(/national id/i), {
      target: { files: [nidFile] },
    })

    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.click(screen.getByRole('button', { name: /submit doctor request/i }))

    await waitFor(() => {
      expect(signUpDoctorMock).toHaveBeenCalledWith(
        expect.objectContaining({
          email: 'nadia.islam@clinic.bd',
          fullName: 'Dr. Nadia Islam',
          bmdcRegNumber: 'A-91234',
          nidNumber: '1990123456789',
          credentialFiles: expect.arrayContaining([
            expect.objectContaining({ type: 'bmdc_certificate', file: certFile }),
            expect.objectContaining({ type: 'nid', file: nidFile }),
          ]),
        })
      )
    })

    expect(
      await screen.findByText(/your doctor registration request and documents have been submitted/i)
    ).toBeInTheDocument()
  })

  it('supports Approve, Request Info, and Update actions in AdminDoctors', async () => {
    const approveMock = vi.fn().mockResolvedValue({ success: true })
    const rejectMock = vi.fn().mockResolvedValue({ success: true })
    const requestInfoMock = vi.fn().mockResolvedValue({ success: true })
    const updateAppMock = vi.fn().mockResolvedValue({ success: true })

    mockedUseApp.mockReturnValue({
      doctors: [],
      doctorApplications: [
        {
          id: 'app-1',
          userId: 'user-1',
          fullName: 'Dr. Nadia Islam',
          fullNameBn: 'ডা. নাদিয়া ইসলাম',
          email: 'nadia.islam@clinic.bd',
          phone: '+8801711000000',
          bmdcRegNumber: 'A-91234',
          nidNumber: '1990123456789',
          degrees: 'MBBS, MD',
          specialty: 'Cardiology & Heart Health',
          affiliation: 'National Heart Foundation',
          gender: 'female',
          consultationFee: 1000,
          documents: [
            {
              type: 'bmdc_certificate',
              label: 'BMDC Certificate',
              fileName: 'bmdc_cert.pdf',
              fileSize: '420 KB',
              storagePath: 'user-1/bmdc_cert.pdf',
              uploadedAt: '2026-12-05T12:00:00Z',
            },
          ],
          status: 'PENDING',
          createdAt: '2026-12-05 12:00',
        },
      ],
      addDoctor: vi.fn(),
      approveDoctorApplication: approveMock,
      rejectDoctorApplication: rejectMock,
      requestMoreInfoDoctorApplication: requestInfoMock,
      updateDoctorApplication: updateAppMock,
      getDoctorCredentialUrl: vi.fn().mockResolvedValue('https://example.com/signed'),
      updateDoctor: vi.fn(),
      toggleDoctorStatus: vi.fn(),
      toggleDoctorVerification: vi.fn(),
    } as unknown as ReturnType<typeof useApp>)

    render(
      <MemoryRouter>
        <AdminDoctors />
      </MemoryRouter>
    )

    fireEvent.click(screen.getByRole('button', { name: /pending requests/i }))

    expect(screen.getByText('Dr. Nadia Islam')).toBeInTheDocument()
    expect(screen.getByText(/BMDC: A-91234/i)).toBeInTheDocument()
    expect(screen.getByText(/NID: 1990123456789/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /bmdc certificate/i })).toBeInTheDocument()

    // Test Request Info button
    fireEvent.click(screen.getByRole('button', { name: /request info/i }))
    fireEvent.change(
      screen.getByPlaceholderText(/specify which certification, nid copy/i),
      { target: { value: 'Please upload the back side of your NID.' } }
    )
    fireEvent.click(screen.getByRole('button', { name: /send info request/i }))

    await waitFor(() => {
      expect(requestInfoMock).toHaveBeenCalledWith(
        'app-1',
        'Please upload the back side of your NID.'
      )
    })

    // Test Update button
    fireEvent.click(screen.getByRole('button', { name: /^update$/i }))
    fireEvent.click(screen.getByRole('button', { name: /save application changes/i }))

    await waitFor(() => {
      expect(updateAppMock).toHaveBeenCalledWith(
        'app-1',
        expect.objectContaining({
          fullName: 'Dr. Nadia Islam',
          bmdcRegNumber: 'A-91234',
          nidNumber: '1990123456789',
        })
      )
    })

    // Test Approve button
    fireEvent.click(screen.getByRole('button', { name: /^approve$/i }))
    fireEvent.click(screen.getByRole('button', { name: /approve & activate doctor/i }))

    await waitFor(() => {
      expect(approveMock).toHaveBeenCalledWith('app-1', 1000)
    })
  })

  it('shows inline resubmit form on LoginPage when Admin requested more info', async () => {
    const resubmitMock = vi.fn().mockResolvedValue({
      success: true,
      message: 'Your updated details have been resubmitted.',
    })
    const signInMock = vi.fn().mockResolvedValue({
      success: false,
      error: 'Please upload NID back copy.',
      infoRequestedApplication: {
        id: 'app-1',
        userId: 'user-1',
        fullName: 'Dr. Nadia Islam',
        fullNameBn: 'ডা. নাদিয়া ইসলাম',
        email: 'nadia.islam@clinic.bd',
        phone: '+8801711000000',
        bmdcRegNumber: 'A-91234',
        nidNumber: '1990123456789',
        degrees: 'MBBS, MD',
        specialty: 'Cardiology & Heart Health',
        affiliation: 'National Heart Foundation',
        gender: 'female',
        consultationFee: 1000,
        documents: [],
        status: 'INFO_REQUESTED',
        infoRequestMessage: 'Please upload NID back copy.',
        createdAt: '2026-12-05 12:00',
      },
    })

    mockedUseApp.mockReturnValue({
      isAuthenticated: false,
      authUser: null,
      signIn: signInMock,
      signInWithGoogle: vi.fn(),
      resubmitDoctorApplication: resubmitMock,
      signOut: vi.fn(),
    } as unknown as ReturnType<typeof useApp>)

    render(
      <LanguageProvider>
        <MemoryRouter>
          <LoginPage />
        </MemoryRouter>
      </LanguageProvider>
    )

    fireEvent.change(screen.getByPlaceholderText(/email address/i), {
      target: { value: 'nadia.islam@clinic.bd' },
    })
    fireEvent.change(screen.getByPlaceholderText(/password/i), {
      target: { value: 'SecurePass123!' },
    })
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }))

    expect(
      await screen.findByText(/additional information requested by admin/i)
    ).toBeInTheDocument()
    expect(screen.getByText(/please upload nid back copy/i)).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText(/your response to admin/i), {
      target: { value: 'Uploaded both sides of my NID.' },
    })
    fireEvent.click(screen.getByRole('button', { name: /resubmit for admin review/i }))

    await waitFor(() => {
      expect(resubmitMock).toHaveBeenCalledWith(
        expect.objectContaining({
          applicationId: 'app-1',
          applicantResponse: 'Uploaded both sides of my NID.',
        })
      )
    })
  })
})
