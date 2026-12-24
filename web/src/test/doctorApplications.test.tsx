import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { RegisterPage } from '../pages/RegisterPage'
import { DoctorOnboardingPage } from '../pages/DoctorOnboardingPage'
import { AdminDoctors } from '../pages/admin/AdminDoctors'
import { LanguageProvider } from '../context/LanguageContext'
import { useApp } from '../context/AppContext'

const mockNavigate = vi.fn()

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  }
})

vi.mock('../context/AppContext', () => ({
  useApp: vi.fn(),
  useOptionalApp: vi.fn(),
}))

const mockedUseApp = vi.mocked(useApp)

describe('Two-Step Doctor Registration, Mandatory Certifications & Admin Review Workflow', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('registers a Doctor account on Step 1 (RegisterPage) and routes to /doctor-onboarding for certifications', async () => {
    const signUpDoctorAccountMock = vi.fn().mockResolvedValue({
      success: true,
      needsDoctorOnboarding: true,
    })

    mockedUseApp.mockReturnValue({
      session: null,
      isAuthenticated: false,
      authUser: null,
      signUpPatient: vi.fn(),
      signUpDoctorAccount: signUpDoctorAccountMock,
      signInWithGoogle: vi.fn(),
      specialties: [],
    } as unknown as ReturnType<typeof useApp>)

    render(
      <LanguageProvider>
        <MemoryRouter>
          <RegisterPage />
        </MemoryRouter>
      </LanguageProvider>
    )

    fireEvent.click(screen.getByRole('tab', { name: /doctor/i }))

    // Certification uploads should NOT appear before signing in
    expect(screen.queryByLabelText(/bmdc registration certificate/i)).not.toBeInTheDocument()

    fireEvent.change(screen.getByPlaceholderText(/dr\. full name/i), {
      target: { value: 'Dr. Nadia Islam' },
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

    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.click(screen.getByRole('button', { name: /continue to doctor certifications/i }))

    await waitFor(() => {
      expect(signUpDoctorAccountMock).toHaveBeenCalledWith(
        expect.objectContaining({
          email: 'nadia.islam@clinic.bd',
          fullName: 'Dr. Nadia Islam',
        })
      )
    })

    expect(mockNavigate).toHaveBeenCalledWith('/doctor-onboarding', { replace: true })
  })

  it('enforces all 3 mandatory certifications (BMDC, Medical Degree, NID/Passport) on DoctorOnboardingPage', async () => {
    const submitOnboardingMock = vi.fn().mockResolvedValue({
      success: true,
      message: 'Your doctor profile and mandatory certifications have been sent to Admin for review.',
    })

    mockedUseApp.mockReturnValue({
      session: {
        user: {
          id: 'doc-user-1',
          email: 'nadia.islam@clinic.bd',
          user_metadata: { full_name: 'Dr. Nadia Islam' },
        },
      },
      authLoading: false,
      authUser: null,
      myDoctorApplication: null,
      applicantNotifications: [],
      specialties: [
        {
          id: 'spec-1',
          name: 'Cardiology',
          nameBn: 'হৃদরোগ',
          description: '',
          icon: 'HeartIcon',
          popular: true,
          active: true,
        },
      ],
      submitDoctorOnboarding: submitOnboardingMock,
      resubmitDoctorApplication: vi.fn(),
      refreshMyDoctorApplication: vi.fn(),
      getDoctorCredentialUrl: vi.fn(),
      signOut: vi.fn(),
    } as unknown as ReturnType<typeof useApp>)

    const { container } = render(
      <LanguageProvider>
        <MemoryRouter>
          <DoctorOnboardingPage />
        </MemoryRouter>
      </LanguageProvider>
    )

    fireEvent.change(screen.getByLabelText(/bmdc license id/i), {
      target: { value: 'A-91234' },
    })
    fireEvent.change(screen.getByLabelText(/nid \/ passport number/i), {
      target: { value: '1990123456789' },
    })
    fireEvent.change(screen.getByLabelText(/degrees \/ qualifications/i), {
      target: { value: 'MBBS, MD' },
    })

    const certFile = new File(['cert-content'], 'bmdc_cert.pdf', { type: 'application/pdf' })
    const degreeFile = new File(['mbbs-content'], 'mbbs_degree.pdf', { type: 'application/pdf' })
    const nidFile = new File(['nid-content'], 'nid_front.jpg', { type: 'image/jpeg' })

    // Attach only 2 of 3 mandatory certifications -> must block submission
    fireEvent.change(screen.getByLabelText(/1\. bmdc registration certificate/i), {
      target: { files: [certFile] },
    })
    fireEvent.change(screen.getByLabelText(/3\. national id/i), {
      target: { files: [nidFile] },
    })

    const form = container.querySelector('form')!
    fireEvent.submit(form)

    expect(
      await screen.findByText(/all 3 certifications are mandatory/i)
    ).toBeInTheDocument()
    expect(submitOnboardingMock).not.toHaveBeenCalled()

    // Attach the 3rd mandatory certification (MBBS / Medical Degree) -> succeeds
    fireEvent.change(screen.getByLabelText(/2\. medical degree/i), {
      target: { files: [degreeFile] },
    })
    expect(screen.getByText(/3\/3 required uploaded/i)).toBeInTheDocument()

    fireEvent.submit(form)

    await waitFor(() => {
      expect(submitOnboardingMock).toHaveBeenCalledWith(
        expect.objectContaining({
          fullName: 'Dr. Nadia Islam',
          bmdcRegNumber: 'A-91234',
          nidNumber: '1990123456789',
          degrees: 'MBBS, MD',
          credentialFiles: expect.arrayContaining([
            expect.objectContaining({ type: 'bmdc_certificate', file: certFile }),
            expect.objectContaining({ type: 'medical_degree', file: degreeFile }),
            expect.objectContaining({ type: 'nid', file: nidFile }),
          ]),
        })
      )
    })

    expect(
      await screen.findByText(/your doctor profile and mandatory certifications have been sent to admin/i)
    ).toBeInTheDocument()
  })

  it('displays Admin INFO_REQUESTED feedback & notifications on DoctorOnboardingPage and resubmits updated certifications', async () => {
    const resubmitMock = vi.fn().mockResolvedValue({
      success: true,
      message: 'Updated certifications and response sent back to Admin for verification.',
    })

    mockedUseApp.mockReturnValue({
      session: {
        user: {
          id: 'doc-user-1',
          email: 'nadia.islam@clinic.bd',
          user_metadata: { full_name: 'Dr. Nadia Islam' },
        },
      },
      authLoading: false,
      authUser: null,
      myDoctorApplication: {
        id: 'app-1',
        userId: 'doc-user-1',
        fullName: 'Dr. Nadia Islam',
        fullNameBn: 'ডা. নাদিয়া ইসলাম',
        email: 'nadia.islam@clinic.bd',
        phone: '+8801711000000',
        bmdcRegNumber: 'A-91234',
        nidNumber: '1990123456789',
        degrees: 'MBBS, MD',
        specialty: 'Cardiology',
        affiliation: 'National Heart Foundation',
        gender: 'female',
        consultationFee: 1000,
        documents: [
          {
            type: 'bmdc_certificate',
            label: 'BMDC Registration Certificate',
            fileName: 'bmdc_cert.pdf',
            fileSize: '420 KB',
            storagePath: 'doc-user-1/bmdc_cert.pdf',
            uploadedAt: '2026-12-05T12:00:00Z',
          },
        ],
        status: 'INFO_REQUESTED',
        infoRequestMessage: 'Please upload the back side of your NID.',
        createdAt: '2026-12-05 12:00',
      },
      applicantNotifications: [
        {
          id: 'notif-1',
          userId: 'doc-user-1',
          type: 'system',
          title: 'More Information Requested by Admin',
          titleBn: 'অ্যাডমিন আরও তথ্য চেয়েছেন',
          message: 'Please upload the back side of your NID.',
          messageBn: 'অনুগ্রহ করে আপনার এনআইডির পেছনের অংশ আপলোড করুন।',
          read: false,
          createdAt: '2026-12-06 10:00',
        },
      ],
      specialties: [],
      submitDoctorOnboarding: vi.fn(),
      resubmitDoctorApplication: resubmitMock,
      refreshMyDoctorApplication: vi.fn(),
      getDoctorCredentialUrl: vi.fn(),
      signOut: vi.fn(),
    } as unknown as ReturnType<typeof useApp>)

    render(
      <LanguageProvider>
        <MemoryRouter>
          <DoctorOnboardingPage />
        </MemoryRouter>
      </LanguageProvider>
    )

    expect(screen.getByText(/admin requested more certifications \/ details/i)).toBeInTheDocument()
    expect(screen.getAllByText(/please upload the back side of your nid/i).length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText(/verification notifications \(1\)/i)).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText(/message \/ response to admin/i), {
      target: { value: 'Uploaded both sides of my NID.' },
    })
    fireEvent.click(screen.getByRole('button', { name: /resubmit updated certifications to admin/i }))

    await waitFor(() => {
      expect(resubmitMock).toHaveBeenCalledWith(
        expect.objectContaining({
          applicationId: 'app-1',
          userId: 'doc-user-1',
          applicantResponse: 'Uploaded both sides of my NID.',
        })
      )
    })
  })

  it('supports Approve, Request Info, Reject, and Update actions with notification feedback in AdminDoctors', async () => {
    const approveMock = vi.fn().mockResolvedValue({
      success: true,
      message: 'Dr. Nadia Islam has been approved. Confirmation email sent to nadia.islam@clinic.bd.',
    })
    const rejectMock = vi.fn().mockResolvedValue({
      success: true,
      message: 'Application declined and applicant notified.',
    })
    const requestInfoMock = vi.fn().mockResolvedValue({
      success: true,
      message: 'More-info request sent to Dr. Nadia Islam (in-app notification & email).',
    })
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
          specialty: 'Cardiology',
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
      <LanguageProvider>
        <MemoryRouter>
          <AdminDoctors />
        </MemoryRouter>
      </LanguageProvider>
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
    expect(
      await screen.findByText(/confirmation email sent to nadia\.islam@clinic\.bd/i)
    ).toBeInTheDocument()
  })

  it('redirects regular Patient accounts away from /doctor-onboarding back to /patient/dashboard', () => {
    mockedUseApp.mockReturnValue({
      session: { user: { id: 'pat-1', email: 'pat@example.com' } },
      authLoading: false,
      authUser: {
        id: 'pat-1',
        fullName: 'Patient One',
        fullNameBn: 'Patient One',
        email: 'pat@example.com',
        phone: '',
        role: 'patient',
        accountStatus: 'active',
        preferredLanguage: 'en',
      },
      accountPortal: 'patient',
      myDoctorApplication: null,
      applicantNotifications: [],
      specialties: [],
      submitDoctorOnboarding: vi.fn(),
      resubmitDoctorApplication: vi.fn(),
      refreshMyDoctorApplication: vi.fn(),
      getDoctorCredentialUrl: vi.fn(),
      signOut: vi.fn(),
    } as unknown as ReturnType<typeof useApp>)

    render(
      <LanguageProvider>
        <MemoryRouter>
          <DoctorOnboardingPage />
        </MemoryRouter>
      </LanguageProvider>
    )

    expect(mockNavigate).toHaveBeenCalledWith('/patient/dashboard', { replace: true })
  })

  it('opens certifications inside the current tab and navigates one by one with Left/Right controls', async () => {
    const windowOpenSpy = vi.spyOn(window, 'open').mockImplementation(() => null)
    const getUrlMock = vi.fn().mockImplementation(async (path: string) => `https://example.com/${path}`)

    mockedUseApp.mockReturnValue({
      doctors: [],
      doctorApplications: [
        {
          id: 'app-carousel-1',
          userId: 'user-1',
          fullName: 'Flare Full',
          fullNameBn: 'Flare Full',
          email: 'flarefull1@gmail.com',
          phone: '01010101',
          bmdcRegNumber: '41343',
          nidNumber: '142',
          degrees: 'MBBS',
          specialty: 'Cardiology',
          affiliation: 'DMC',
          gender: 'male',
          consultationFee: 800,
          documents: [
            {
              type: 'bmdc_certificate',
              label: 'BMDC Registration Certificate',
              fileName: 'bmdc.png',
              fileSize: '320 KB',
              storagePath: 'user-1/bmdc.png',
              uploadedAt: '2026-12-07T09:50:00Z',
            },
            {
              type: 'nid',
              label: 'National ID (NID / Passport)',
              fileName: 'nid.jpg',
              fileSize: '280 KB',
              storagePath: 'user-1/nid.jpg',
              uploadedAt: '2026-12-07T09:50:00Z',
            },
            {
              type: 'medical_degree',
              label: 'Medical Degree Certificate (MBBS / Relevant)',
              fileName: 'degree.pdf',
              fileSize: '510 KB',
              storagePath: 'user-1/degree.pdf',
              uploadedAt: '2026-12-07T09:50:00Z',
            },
          ],
          status: 'PENDING',
          createdAt: '2026-12-07 09:50',
        },
      ],
      addDoctor: vi.fn(),
      approveDoctorApplication: vi.fn(),
      rejectDoctorApplication: vi.fn(),
      requestMoreInfoDoctorApplication: vi.fn(),
      updateDoctorApplication: vi.fn(),
      getDoctorCredentialUrl: getUrlMock,
      updateDoctor: vi.fn(),
      toggleDoctorStatus: vi.fn(),
      toggleDoctorVerification: vi.fn(),
    } as unknown as ReturnType<typeof useApp>)

    render(
      <LanguageProvider>
        <MemoryRouter>
          <AdminDoctors />
        </MemoryRouter>
      </LanguageProvider>
    )

    fireEvent.click(screen.getByRole('button', { name: /pending requests/i }))
    fireEvent.click(screen.getByRole('button', { name: /BMDC Registration Certificate/i }))

    // Must NOT open a new browser tab
    expect(windowOpenSpy).not.toHaveBeenCalled()

    // Full-screen minimal viewer opens showing ONLY the certification title + Left/Right arrows (no zoom buttons)
    const dialog1 = await screen.findByRole('dialog', {
      name: /Certification viewer — BMDC Registration Certificate/i,
    })
    expect(dialog1).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /zoom in/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument()

    // Mouse wheel scroll zooms the image smoothly
    const img = await screen.findByRole('img', { name: /BMDC Registration Certificate/i })
    fireEvent.wheel(img.parentElement!.parentElement!, { deltaY: -120 })
    expect(img.style.transform).toContain('scale(1.18)')

    // Press Next (Right arrow) -> National ID
    fireEvent.click(screen.getByRole('button', { name: /Next certification/i }))
    expect(
      await screen.findByRole('dialog', {
        name: /Certification viewer — National ID \(NID \/ Passport\)/i,
      })
    ).toBeInTheDocument()

    // Press Right Arrow key -> Medical Degree PDF
    fireEvent.keyDown(window, { key: 'ArrowRight' })
    expect(
      await screen.findByRole('dialog', {
        name: /Certification viewer — Medical Degree Certificate/i,
      })
    ).toBeInTheDocument()

    // Press Previous (Left arrow) -> back to National ID
    fireEvent.click(screen.getByRole('button', { name: /Previous certification/i }))
    expect(
      await screen.findByRole('dialog', {
        name: /Certification viewer — National ID \(NID \/ Passport\)/i,
      })
    ).toBeInTheDocument()

    // Press Escape -> closes viewer cleanly
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    windowOpenSpy.mockRestore()
  })

  it('applies left-icon clearance outside .auth-sheet on DoctorOnboardingPage so icons do not overlap text', () => {
    mockedUseApp.mockReturnValue({
      session: { user: { id: 'doc-u-pad', email: 'dr.pad@meetdoc.bd', user_metadata: {} } },
      isAuthenticated: true,
      authLoading: false,
      accountPortal: 'applicant',
      authUser: {
        id: 'doc-u-pad',
        email: 'dr.pad@meetdoc.bd',
        role: 'patient',
        fullName: 'Dr. Pad Check',
        phone: '',
        customId: 'PAT-PAD',
      },
      specialties: [{ id: 'spec-1', name: 'Cardiology' }],
      myDoctorApplication: null,
      applicantNotifications: [],
      submitDoctorOnboarding: vi.fn(),
      resubmitDoctorApplication: vi.fn(),
      refreshMyDoctorApplication: vi.fn(),
      getDoctorCredentialUrl: vi.fn(),
      signOut: vi.fn(),
    } as unknown as ReturnType<typeof useApp>)

    render(
      <LanguageProvider>
        <MemoryRouter>
          <DoctorOnboardingPage />
        </MemoryRouter>
      </LanguageProvider>
    )

    for (const labelPattern of [/doctor full name/i, /phone number/i, /bmdc license id/i]) {
      const input = screen.getByLabelText(labelPattern)
      expect(input).toHaveClass('form-input', 'has-left-icon')
      const wrap = input.closest('.auth-input-wrap')
      expect(wrap).not.toBeNull()
      expect(wrap?.querySelector('.auth-input-icon')).not.toBeNull()
    }
  })

  it('renders all 20 canonical specialties in a scrollable dropdown on DoctorOnboardingPage and submits selected specialty', async () => {
    const submitOnboardingMock = vi.fn().mockResolvedValue({
      success: true,
      message: 'Application submitted.',
    })

    mockedUseApp.mockReturnValue({
      session: { user: { id: 'doc-u-spec', email: 'dr.spec@meetdoc.bd', user_metadata: {} } },
      isAuthenticated: true,
      authLoading: false,
      accountPortal: 'applicant',
      authUser: {
        id: 'doc-u-spec',
        email: 'dr.spec@meetdoc.bd',
        role: 'patient',
        fullName: 'Dr. Spec Check',
        phone: '',
        customId: 'PAT-SPEC',
      },
      specialties: [
        {
          id: 'spec-1',
          name: 'Cardiology',
          nameBn: 'হৃদরোগ',
          description: '',
          icon: 'HeartIcon',
          popular: true,
          active: true,
        },
      ],
      myDoctorApplication: null,
      applicantNotifications: [],
      submitDoctorOnboarding: submitOnboardingMock,
      resubmitDoctorApplication: vi.fn(),
      refreshMyDoctorApplication: vi.fn(),
      getDoctorCredentialUrl: vi.fn(),
      signOut: vi.fn(),
    } as unknown as ReturnType<typeof useApp>)

    const { container } = render(
      <LanguageProvider>
        <MemoryRouter>
          <DoctorOnboardingPage />
        </MemoryRouter>
      </LanguageProvider>
    )

    const specialtyTrigger = screen.getByLabelText(/medical specialty/i)
    expect(specialtyTrigger).toHaveAttribute('aria-haspopup', 'listbox')
    fireEvent.click(specialtyTrigger)

    const listbox = screen.getByRole('listbox')
    expect(listbox).toHaveClass('specialty-dropdown-list')
    expect(screen.getByText(/showing 20 of 20 specialties/i)).toBeInTheDocument()

    const options = within(listbox).getAllByRole('option')
    expect(options).toHaveLength(20)
    expect(within(listbox).getByRole('option', { name: 'Cardiology' })).toBeInTheDocument()
    expect(within(listbox).getByRole('option', { name: 'Radiology' })).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText(/search medical specialties/i), {
      target: { value: 'Radiol' },
    })
    expect(within(listbox).getAllByRole('option')).toHaveLength(1)

    fireEvent.click(within(listbox).getByRole('option', { name: 'Radiology' }))
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(specialtyTrigger).toHaveTextContent('Radiology')

    fireEvent.change(screen.getByLabelText(/bmdc license id/i), {
      target: { value: 'A-77123' },
    })
    fireEvent.change(screen.getByLabelText(/nid \/ passport number/i), {
      target: { value: '1991123456789' },
    })
    fireEvent.change(screen.getByLabelText(/degrees \/ qualifications/i), {
      target: { value: 'MBBS, MD' },
    })

    const certFile = new File(['cert'], 'bmdc.pdf', { type: 'application/pdf' })
    const degreeFile = new File(['deg'], 'degree.pdf', { type: 'application/pdf' })
    const nidFile = new File(['nid'], 'nid.jpg', { type: 'image/jpeg' })

    fireEvent.change(screen.getByLabelText(/1\. bmdc registration certificate/i), {
      target: { files: [certFile] },
    })
    fireEvent.change(screen.getByLabelText(/2\. medical degree/i), {
      target: { files: [degreeFile] },
    })
    fireEvent.change(screen.getByLabelText(/3\. national id/i), {
      target: { files: [nidFile] },
    })

    fireEvent.submit(container.querySelector('form')!)

    await waitFor(() => {
      expect(submitOnboardingMock).toHaveBeenCalledWith(
        expect.objectContaining({
          specialty: 'Radiology',
        })
      )
    })
  })
})
