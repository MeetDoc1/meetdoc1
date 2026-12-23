import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { RegisterPage } from '../pages/RegisterPage'
import { AdminDoctors } from '../pages/admin/AdminDoctors'
import { LanguageProvider } from '../context/LanguageContext'
import { useApp } from '../context/AppContext'

vi.mock('../context/AppContext', () => ({
  useApp: vi.fn(),
}))

const mockedUseApp = vi.mocked(useApp)

describe('Doctor Registration & Admin Approval Workflow', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('submits a doctor signup request via signUpDoctor on RegisterPage', async () => {
    const signUpDoctorMock = vi.fn().mockResolvedValue({
      success: true,
      message: 'Your doctor registration request has been submitted!',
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

    // Switch to Doctor tab
    fireEvent.click(screen.getByRole('button', { name: /doctor/i }))

    fireEvent.change(screen.getByPlaceholderText(/dr\. full name/i), {
      target: { value: 'Dr. Nadia Islam' },
    })
    fireEvent.change(screen.getByPlaceholderText(/bmdc license id/i), {
      target: { value: 'A-91234' },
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
    fireEvent.click(screen.getByRole('checkbox'))

    fireEvent.click(screen.getByRole('button', { name: /submit doctor request/i }))

    await waitFor(() => {
      expect(signUpDoctorMock).toHaveBeenCalledWith(
        expect.objectContaining({
          email: 'nadia.islam@clinic.bd',
          fullName: 'Dr. Nadia Islam',
          bmdcRegNumber: 'A-91234',
          degrees: 'MBBS, MD',
        })
      )
    })

    expect(
      await screen.findByText(/your doctor registration request has been submitted/i)
    ).toBeInTheDocument()
  })

  it('displays pending doctor requests in AdminDoctors and invokes approveDoctorApplication', async () => {
    const approveMock = vi.fn().mockResolvedValue({ success: true })
    const rejectMock = vi.fn().mockResolvedValue({ success: true })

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
          degrees: 'MBBS, MD',
          specialty: 'Cardiology & Heart Health',
          affiliation: 'National Heart Foundation',
          gender: 'female',
          consultationFee: 1000,
          status: 'PENDING',
          createdAt: '2026-12-05 12:00',
        },
      ],
      addDoctor: vi.fn(),
      approveDoctorApplication: approveMock,
      rejectDoctorApplication: rejectMock,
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
    expect(screen.getByText('A-91234')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /^approve$/i }))
    fireEvent.click(screen.getByRole('button', { name: /approve & activate doctor/i }))

    await waitFor(() => {
      expect(approveMock).toHaveBeenCalledWith('app-1', 1000)
    })
  })
})
