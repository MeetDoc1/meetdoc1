import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { LoginPage } from '../pages/LoginPage'
import { RegisterPage } from '../pages/RegisterPage'
import { Navbar } from '../components/Navbar'
import { ProtectedRoute } from '../components/ProtectedRoute'
import { checkGoogleOAuthProviderEnabled } from '../lib/supabaseAuthHelpers'
import type { AccountPortal } from '../context/AppContext'
import type { AuthUserProfile } from '../types/models'

const mockSignIn = vi.fn()
const mockSignUpPatient = vi.fn()
const mockSignUpDoctorAccount = vi.fn()
const mockSignInWithGoogle = vi.fn()
const mockNavigate = vi.fn()

let mockAuthState: {
  authLoading: boolean
  session: unknown
  isAuthenticated: boolean
  authUser: AuthUserProfile | null
  accountPortal: AccountPortal
  dataError?: string | null
} = {
  authLoading: false,
  session: null,
  isAuthenticated: false,
  authUser: null,
  accountPortal: null,
  dataError: null,
}

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  }
})

vi.mock('../context/useTheme', () => ({
  useTheme: () => ({
    theme: 'light',
    toggleTheme: vi.fn(),
  }),
}))

vi.mock('../context/useLanguage', () => ({
  useLanguage: () => ({
    language: 'en',
    toggleLanguage: vi.fn(),
    t: {
      nav: {
        brandTag: 'Telehealth',
        home: 'Home',
        findDoctors: 'Find Doctors',
        howItWorks: 'How It Works',
        aboutUs: 'About Us',
        faq: 'FAQ',
        langSwitch: 'Switch language',
        themeToggleLight: 'Light mode',
        themeToggleDark: 'Dark mode',
        mobileMenuOpen: 'Open menu',
        mobileMenuClose: 'Close menu',
      },
      auth: {
        loginTitle: 'Welcome Back to MeetDoc',
        loginSubtitle: 'Sign in to access your dashboard',
        rememberMe: 'Remember this device',
        signInBtn: 'Sign In',
        noAccount: "Don't have an account?",
        createAccount: 'Create an account',
        registerLink: 'Create an account',
        registerTitle: 'Create Your Account',
        registerSubtitle: 'Join MeetDoc for online consultations',
        tabPatient: 'Patient',
        tabDoctor: 'Doctor',
        hasAccount: 'Already have an account?',
        signInLink: 'Sign In',
      },
      dashboard: {
        backToHome: 'Back to Home',
      },
    },
  }),
}))

const buildAppValue = () => ({
  isSupabaseReady: true,
  authLoading: mockAuthState.authLoading,
  session: mockAuthState.session,
  isAuthenticated: mockAuthState.isAuthenticated,
  authUser: mockAuthState.authUser,
  accountPortal: mockAuthState.accountPortal,
  dataError: mockAuthState.dataError ?? null,
  myDoctorApplication: null,
  signIn: mockSignIn,
  signUpPatient: mockSignUpPatient,
  signUpDoctorAccount: mockSignUpDoctorAccount,
  signInWithGoogle: mockSignInWithGoogle,
  specialties: [{ id: 'sp-1', name: 'General Medicine', nameBn: 'সাধারণ চিকিৎসা (জেনারেল মেডিসিন)' }],
})

vi.mock('../context/AppContext', () => ({
  useApp: () => buildAppValue(),
  useOptionalApp: () => buildAppValue(),
}))

describe('Google OAuth & Strict Role-Only Panel Routing', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    window.sessionStorage.clear()
    mockAuthState = {
      authLoading: false,
      session: null,
      isAuthenticated: false,
      authUser: null,
      accountPortal: null,
    }
    mockSignInWithGoogle.mockResolvedValue({ success: true })
  })

  it('renders a clean unified LoginPage without role tabs and passes redirect target to Google sign-in', () => {
    render(
      <MemoryRouter initialEntries={['/login?redirect=%2Fpatient%2Fappointments']}>
        <LoginPage />
      </MemoryRouter>
    )

    expect(screen.queryByRole('tablist')).not.toBeInTheDocument()
    const googleButton = screen.getByRole('button', { name: /Continue with Google/i })
    expect(googleButton).toBeEnabled()

    fireEvent.click(googleButton)
    expect(mockSignInWithGoogle).toHaveBeenCalledTimes(1)
    expect(mockSignInWithGoogle).toHaveBeenCalledWith('/patient/appointments')
  })

  it('routes returning Google Patients ONLY to Patient Panel and returning Google Doctors ONLY to Doctor Panel', () => {
    // 1. Returning Google Patient -> only Patient Panel
    mockAuthState = {
      authLoading: false,
      session: { user: { id: 'pat-1', email: 'pat@example.com' } },
      isAuthenticated: true,
      authUser: {
        id: 'pat-1',
        fullName: 'Patient User',
        fullNameBn: 'Patient User',
        email: 'pat@example.com',
        phone: '',
        role: 'patient',
        accountStatus: 'active',
        preferredLanguage: 'en',
      },
      accountPortal: 'patient',
    }

    const { unmount: unmountPatient } = render(
      <MemoryRouter initialEntries={['/login']}>
        <Navbar />
        <LoginPage />
      </MemoryRouter>
    )
    expect(mockNavigate).toHaveBeenCalledWith('/patient/dashboard', { replace: true })
    expect(screen.getByRole('link', { name: /Patient Panel/i })).toBeInTheDocument()
    unmountPatient()
    mockNavigate.mockClear()

    // 2. Returning Approved Google Doctor -> only Doctor Panel
    mockAuthState = {
      authLoading: false,
      session: { user: { id: 'doc-1', email: 'doc@example.com' } },
      isAuthenticated: true,
      authUser: {
        id: 'doc-1',
        fullName: 'Dr. User',
        fullNameBn: 'Dr. User',
        email: 'doc@example.com',
        phone: '',
        role: 'doctor',
        accountStatus: 'active',
        preferredLanguage: 'en',
      },
      accountPortal: 'doctor',
    }

    const { unmount: unmountDoctor } = render(
      <MemoryRouter initialEntries={['/login']}>
        <Navbar />
        <LoginPage />
      </MemoryRouter>
    )
    expect(mockNavigate).toHaveBeenCalledWith('/doctor/dashboard', { replace: true })
    expect(screen.getByRole('link', { name: /Doctor Panel/i })).toBeInTheDocument()
    unmountDoctor()
    mockNavigate.mockClear()

    // 3. Returning Unapproved Google Doctor -> only Doctor Verification (/doctor-onboarding), blocked from /patient
    mockAuthState = {
      authLoading: false,
      session: {
        user: {
          id: 'doc-pending-1',
          email: 'pending@example.com',
          user_metadata: { signup_intent: 'doctor' },
        },
      },
      isAuthenticated: false,
      authUser: null,
      accountPortal: 'doctor_pending',
    }

    render(
      <MemoryRouter initialEntries={['/patient/dashboard']}>
        <Routes>
          <Route
            path="/patient/dashboard"
            element={
              <ProtectedRoute allowedRoles={['patient']}>
                <div>Secret Patient Panel</div>
              </ProtectedRoute>
            }
          />
          <Route path="/doctor-onboarding" element={<div>Doctor Verification Workspace</div>} />
        </Routes>
      </MemoryRouter>
    )

    expect(screen.queryByText('Secret Patient Panel')).not.toBeInTheDocument()
    expect(screen.getByText('Doctor Verification Workspace')).toBeInTheDocument()
  })

  it('displays OAuth callback errors from query string on LoginPage', () => {
    render(
      <MemoryRouter initialEntries={['/login?error_description=Access%20denied%20by%20user']}>
        <LoginPage />
      </MemoryRouter>
    )

    expect(screen.getByText('Access denied by user')).toBeInTheDocument()
  })

  it('shows Continue with Google on BOTH Patient and Doctor tabs on RegisterPage with explicit role binding', () => {
    const { unmount } = render(
      <MemoryRouter initialEntries={['/register']}>
        <RegisterPage />
      </MemoryRouter>
    )

    const patientGoogleBtn = screen.getByRole('button', { name: /Continue with Google/i })
    expect(patientGoogleBtn).toBeInTheDocument()
    fireEvent.click(patientGoogleBtn)
    expect(mockSignInWithGoogle).toHaveBeenCalledWith(null, 'patient')
    unmount()

    render(
      <MemoryRouter initialEntries={['/register']}>
        <RegisterPage />
      </MemoryRouter>
    )
    fireEvent.click(screen.getByRole('tab', { name: /Doctor/i }))
    const doctorGoogleBtn = screen.getByRole('button', { name: /Continue with Google as Doctor/i })
    expect(doctorGoogleBtn).toBeInTheDocument()
    fireEvent.click(doctorGoogleBtn)
    expect(mockSignInWithGoogle).toHaveBeenCalledWith(null, 'doctor')
  })

  it('shows one Login / Register button in Navbar when logged out that switches between Register and Login', () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <Navbar />
        <Routes>
          <Route path="/" element={<div>Home</div>} />
          <Route path="/login" element={<div>Login View</div>} />
          <Route path="/register" element={<div>Register View</div>} />
        </Routes>
      </MemoryRouter>
    )

    const initialBtn = screen.getByRole('link', { name: /Login \/ Register/i })
    expect(initialBtn).toBeInTheDocument()

    fireEvent.click(initialBtn)
    const registerBtn = screen.getByRole('link', { name: /^Register$/i })
    expect(registerBtn).toBeInTheDocument()

    fireEvent.click(registerBtn)
    expect(screen.getByRole('link', { name: /^Login$/i })).toBeInTheDocument()
  })

  it('recovers LoginPage loading state if signIn throws and surfaces profile session dataError', async () => {
    mockSignIn.mockRejectedValueOnce(new Error('TypeError: Failed to fetch'))
    mockAuthState = {
      authLoading: false,
      session: { user: { id: 'pat-1', email: 'pat@example.com' } },
      isAuthenticated: false,
      authUser: null,
      accountPortal: null,
      dataError: 'Unable to load user profile: TypeError: Failed to fetch',
    }

    render(
      <MemoryRouter initialEntries={['/login']}>
        <LoginPage />
      </MemoryRouter>
    )

    expect(
      screen.getByText('Unable to load user profile: TypeError: Failed to fetch')
    ).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText(/Email address/i), {
      target: { value: 'pat@example.com' },
    })
    fireEvent.change(screen.getByPlaceholderText(/^Password$/i), {
      target: { value: 'Secret123!' },
    })
    fireEvent.click(screen.getByRole('button', { name: /^Sign In$/i }))

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^Sign In$/i })).toBeEnabled()
    })
    expect(screen.getByText('TypeError: Failed to fetch')).toBeInTheDocument()
  })

  it('aborts slow Supabase settings probes quickly instead of hanging Google sign-in', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co')
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'sb_publishable_test_key')
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'))
          })
        })
    )

    try {
      const res = await checkGoogleOAuthProviderEnabled(20)
      expect(res.enabled).toBe(true)
      expect(fetchSpy).toHaveBeenCalledTimes(1)
    } finally {
      fetchSpy.mockRestore()
      vi.unstubAllEnvs()
    }
  })
})
