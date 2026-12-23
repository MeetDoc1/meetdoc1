import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { PatientNotifications } from '../pages/patient/PatientNotifications'
import { DoctorNotifications } from '../pages/doctor/DoctorNotifications'
import { LanguageProvider } from '../context/LanguageContext'
import { useApp } from '../context/AppContext'

vi.mock('../context/AppContext', async () => {
  const actual = await vi.importActual<typeof import('../context/AppContext')>('../context/AppContext')
  return {
    ...actual,
    useApp: vi.fn(),
  }
})

const mockedUseApp = vi.mocked(useApp)

const sharedNotifications = [
  {
    id: 'notif-pat-1h',
    recipientRole: 'patient' as const,
    recipientId: 'pat-user-1',
    title: 'Meeting in 1 hour (APT-9901)',
    titleBn: '১ ঘণ্টার মধ্যে পরামর্শ (APT-9901)',
    message:
      'Reminder: Your video consultation with Dr. Rahim Ahmed (General Medicine) starts within 1 hour.',
    messageBn:
      'অনুস্মারক: ডা. রহিম আহমেদের সাথে আপনার ভিডিও পরামর্শ ১ ঘণ্টার মধ্যে শুরু হবে।',
    timestamp: '2026-12-12 22:00',
    read: false,
    category: 'reminder' as const,
    link: '/patient/appointments',
  },
  {
    id: 'notif-doc-1h',
    recipientRole: 'doctor' as const,
    recipientId: 'doc-user-1',
    title: 'Consultation in 1 hour (APT-9901)',
    titleBn: '১ ঘণ্টার মধ্যে রোগীর পরামর্শ (APT-9901)',
    message:
      'Reminder: Video consultation with Najmus Patient starts within 1 hour.',
    messageBn:
      'অনুস্মারক: রোগী নাজমুসের সাথে আপনার পরামর্শ ১ ঘণ্টার মধ্যে শুরু হবে।',
    timestamp: '2026-12-12 22:00',
    read: false,
    category: 'reminder' as const,
    link: '/doctor/appointments',
  },
]

describe('1-Hour Meeting Notifications Sync Across Patient & Doctor Portals (Web)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('displays 1-hour reminder notifications on PatientNotifications and filters by Reminders', () => {
    mockedUseApp.mockReturnValue({
      notifications: sharedNotifications,
      markNotificationAsRead: vi.fn(),
      markAllNotificationsAsRead: vi.fn(),
    } as unknown as ReturnType<typeof useApp>)

    render(
      <LanguageProvider>
        <MemoryRouter>
          <PatientNotifications />
        </MemoryRouter>
      </LanguageProvider>
    )

    expect(screen.getByText('Meeting in 1 hour (APT-9901)')).toBeInTheDocument()
    expect(screen.getByText(/Dr\. Rahim Ahmed/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Reminders' }))
    expect(screen.getByText('Meeting in 1 hour (APT-9901)')).toBeInTheDocument()
  })

  it('displays 1-hour reminder notifications on DoctorNotifications and filters by Reminders (24h / 1h)', () => {
    mockedUseApp.mockReturnValue({
      notifications: sharedNotifications,
      markNotificationAsRead: vi.fn(),
      markAllNotificationsAsRead: vi.fn(),
    } as unknown as ReturnType<typeof useApp>)

    render(
      <LanguageProvider>
        <MemoryRouter>
          <DoctorNotifications />
        </MemoryRouter>
      </LanguageProvider>
    )

    expect(screen.getByText('Consultation in 1 hour (APT-9901)')).toBeInTheDocument()
    expect(screen.getByText(/Najmus Patient/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Reminders \(24h \/ 1h\)/i }))
    expect(screen.getByText('Consultation in 1 hour (APT-9901)')).toBeInTheDocument()
  })
})
