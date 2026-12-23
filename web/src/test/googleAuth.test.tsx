import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { LoginPage } from '../pages/LoginPage'
import { RegisterPage } from '../pages/RegisterPage'
import { Navbar } from '../components/Navbar'

const mockSignIn = vi.fn()
const mockSignUpPatient = vi.fn()
const mockSignInWithGoogle = vi.fn()
const mockNavigate = vi.fn()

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

vi.mock('../context/AppContext', () => ({
  useApp: () => ({
    isSupabaseReady: true,
    isAuthenticated: false,
    authUser: null,
    signIn: mockSignIn,
    signUpPatient: mockSignUpPatient,
    signInWithGoogle: mockSignInWithGoogle,
    specialties: [{ id: 'sp-1', name: 'Family Medicine & Primary Care' }],
  }),
}))

describe('Google OAuth UI Flows', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockSignInWithGoogle.mockResolvedValue({ success: true })
  })

  it('renders Continue with Google on LoginPage and passes redirect target', () => {
    render(
      <MemoryRouter initialEntries={['/login?redirect=%2Fpatient%2Fappointments']}>
        <LoginPage />
      </MemoryRouter>
    )

    const googleButton = screen.getByRole('button', { name: /Continue with Google/i })
    expect(googleButton).toBeEnabled()

    fireEvent.click(googleButton)
    expect(mockSignInWithGoogle).toHaveBeenCalledTimes(1)
    expect(mockSignInWithGoogle).toHaveBeenCalledWith('/patient/appointments')
  })

  it('displays OAuth callback errors from query string on LoginPage', () => {
    render(
      <MemoryRouter initialEntries={['/login?error_description=Access%20denied%20by%20user']}>
        <LoginPage />
      </MemoryRouter>
    )

    expect(screen.getByText('Access denied by user')).toBeInTheDocument()
  })

  it('shows Continue with Google on Patient registration tab but hides it on Doctor tab', () => {
    render(
      <MemoryRouter initialEntries={['/register']}>
        <RegisterPage />
      </MemoryRouter>
    )

    // Visible on Patient tab
    const googleBtn = screen.getByRole('button', { name: /Continue with Google/i })
    expect(googleBtn).toBeInTheDocument()
    fireEvent.click(googleBtn)
    expect(mockSignInWithGoogle).toHaveBeenCalledTimes(1)

    // Switch to Doctor tab (Admin-only provisioning)
    fireEvent.click(screen.getByRole('button', { name: /Doctor/i }))
    expect(screen.queryByRole('button', { name: /Continue with Google/i })).not.toBeInTheDocument()
  })

  it('shows one Login / Register button in Navbar that switches between Register and Login', () => {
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

    // First click opens Login and button turns into Register
    fireEvent.click(initialBtn)
    const registerBtn = screen.getByRole('link', { name: /^Register$/i })
    expect(registerBtn).toBeInTheDocument()

    // Clicking Register opens Register and button turns into Login
    fireEvent.click(registerBtn)
    expect(screen.getByRole('link', { name: /^Login$/i })).toBeInTheDocument()
  })
})
