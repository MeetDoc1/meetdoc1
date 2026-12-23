import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { Navbar } from '../components/Navbar'
import { Footer } from '../components/Footer'
import { ScrollToTop } from '../components/ScrollToTop'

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
      footer: {
        privacy: 'Privacy Policy',
        terms: 'Terms of Service',
      },
    },
  }),
}))

describe('Home & Logo navigation scroll-to-top', () => {
  const scrollToSpy = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
    window.scrollTo = scrollToSpy
  })

  it('smoothly scrolls to top when clicking Navbar Logo or Home on "/"', () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <ScrollToTop />
        <Navbar />
      </MemoryRouter>
    )

    scrollToSpy.mockClear()

    fireEvent.click(screen.getByRole('link', { name: 'MeetDoc Home' }))
    expect(scrollToSpy).toHaveBeenCalledWith({ top: 0, left: 0, behavior: 'smooth' })

    scrollToSpy.mockClear()

    fireEvent.click(screen.getByRole('link', { name: 'Home' }))
    expect(scrollToSpy).toHaveBeenCalledWith({ top: 0, left: 0, behavior: 'smooth' })
  })

  it('smoothly scrolls to top when clicking Footer Logo on "/"', () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <Footer />
      </MemoryRouter>
    )

    fireEvent.click(screen.getByRole('link', { name: 'MeetDoc Home' }))
    expect(scrollToSpy).toHaveBeenCalledWith({ top: 0, left: 0, behavior: 'smooth' })
  })

  it('navigates from another route to "/" and resets scroll to top', () => {
    render(
      <MemoryRouter initialEntries={['/doctors']}>
        <ScrollToTop />
        <Navbar />
        <Routes>
          <Route path="/" element={<div>Home Top</div>} />
          <Route path="/doctors" element={<div>Doctors</div>} />
        </Routes>
      </MemoryRouter>
    )

    scrollToSpy.mockClear()

    fireEvent.click(screen.getByRole('link', { name: 'Home' }))
    expect(screen.getByText('Home Top')).toBeInTheDocument()
    expect(scrollToSpy).toHaveBeenCalledWith({ top: 0, left: 0, behavior: 'instant' })
  })
})
