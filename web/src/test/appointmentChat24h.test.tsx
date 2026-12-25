import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { AppointmentChatWidget } from '../components/AppointmentChatWidget'
import { ThemeProvider } from '../context/ThemeContext'
import { LanguageProvider } from '../context/LanguageContext'
import * as AppContextModule from '../context/AppContext'
import * as chatClient from '../lib/appointmentChatClient'
import type { Appointment } from '../types/models'

function makeAppointment(overrides: Partial<Appointment> = {}): Appointment {
  return {
    id: 'apt-uuid-1',
    customId: 'APT-9001',
    patientId: 'pat-1',
    patientName: 'Anisur Rahman',
    patientNameBn: 'আনিসুর রহমান',
    patientPhone: '01700000000',
    doctorId: 'doc-1',
    doctorName: 'Dr. Rafiqul Islam',
    doctorNameBn: 'ডা. রফিকুল ইসলাম',
    doctorSpecialty: 'Cardiology',
    doctorSpecialtyBn: 'কার্ডিওলজি',
    date: '2026-12-26',
    time: '10:00',
    durationMinutes: 20,
    consultationFee: 1200,
    doctorShare: 960,
    platformFee: 240,
    status: 'UPCOMING',
    paymentStatus: 'PAID',
    reasonForVisit: 'Chest discomfort',
    createdAt: new Date().toISOString(),
    meetingRoomId: 'meetdoc-apt-9001',
    ...overrides,
  }
}

describe('24-Hour Post-Booking Patient <-> Doctor Chat Add-on', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    vi.spyOn(chatClient, 'subscribeAppointmentChatMessages').mockReturnValue(() => {})
  })

  it('computes 24-hour writable vs read-only expiry state accurately', () => {
    const base = Date.parse('2026-12-25T10:00:00.000Z')
    const active = chatClient.computeChatWindowState(
      '2026-12-25T10:00:00.000Z',
      'UPCOMING',
      base + 60 * 60 * 1000
    )
    expect(active.isWritable).toBe(true)
    expect(active.isExpired).toBe(false)

    const expired = chatClient.computeChatWindowState(
      '2026-12-25T10:00:00.000Z',
      'UPCOMING',
      base + 24 * 60 * 60 * 1000 + 1000
    )
    expect(expired.isWritable).toBe(false)
    expect(expired.isExpired).toBe(true)

    const cancelled = chatClient.computeChatWindowState(
      '2026-12-25T10:00:00.000Z',
      'CANCELLED',
      base + 1000
    )
    expect(cancelled.isWritable).toBe(false)
  })

  it('stays hidden when patient has no PAID appointments', () => {
    vi.spyOn(AppContextModule, 'useApp').mockReturnValue({
      authUser: { id: 'user-p1', role: 'patient', fullName: 'Anisur Rahman' },
      appointments: [makeAppointment({ paymentStatus: 'PENDING' })],
    } as unknown as ReturnType<typeof AppContextModule.useApp>)

    render(
      <ThemeProvider>
        <LanguageProvider>
          <AppointmentChatWidget />
        </LanguageProvider>
      </ThemeProvider>
    )

    expect(
      screen.queryByRole('button', { name: /Open 24-hour doctor chatbox/i })
    ).not.toBeInTheDocument()
  })

  it('allows sending live messages within 24 hours of payment', async () => {
    const recentPaidIso = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString()
    vi.spyOn(AppContextModule, 'useApp').mockReturnValue({
      authUser: { id: 'user-p1', role: 'patient', fullName: 'Anisur Rahman' },
      appointments: [makeAppointment({ createdAt: recentPaidIso })],
    } as unknown as ReturnType<typeof AppContextModule.useApp>)

    vi.spyOn(chatClient, 'fetchInitialPaymentTimestamps').mockResolvedValue({
      'apt-uuid-1': recentPaidIso,
    })
    vi.spyOn(chatClient, 'fetchAppointmentChatMessages').mockResolvedValue([])
    const sendSpy = vi.spyOn(chatClient, 'sendAppointmentChatMessage').mockResolvedValue({
      data: {
        id: 'msg-1',
        appointmentId: 'apt-uuid-1',
        senderUserId: 'user-p1',
        senderRole: 'patient',
        senderName: 'Anisur Rahman',
        message: 'Hello Doctor, should I bring my ECG report?',
        createdAt: new Date().toISOString(),
      },
      error: null,
    })

    render(
      <ThemeProvider>
        <LanguageProvider>
          <AppointmentChatWidget />
        </LanguageProvider>
      </ThemeProvider>
    )

    fireEvent.click(screen.getByRole('button', { name: /Open 24-hour doctor chatbox/i }))

    const input = await screen.findByPlaceholderText(/Type your message/i)
    fireEvent.change(input, {
      target: { value: 'Hello Doctor, should I bring my ECG report?' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Send message/i }))

    await waitFor(() => {
      expect(sendSpy).toHaveBeenCalledTimes(1)
      expect(
        screen.getByText(/Hello Doctor, should I bring my ECG report\?/i)
      ).toBeInTheDocument()
    })
  })

  it('remains visible in read-only mode after 24 hours have passed', async () => {
    const expiredPaidIso = new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString()
    vi.spyOn(AppContextModule, 'useApp').mockReturnValue({
      authUser: { id: 'user-p1', role: 'patient', fullName: 'Anisur Rahman' },
      appointments: [makeAppointment({ createdAt: expiredPaidIso })],
    } as unknown as ReturnType<typeof AppContextModule.useApp>)

    vi.spyOn(chatClient, 'fetchInitialPaymentTimestamps').mockResolvedValue({
      'apt-uuid-1': expiredPaidIso,
    })
    vi.spyOn(chatClient, 'fetchAppointmentChatMessages').mockResolvedValue([
      {
        id: 'msg-old-1',
        appointmentId: 'apt-uuid-1',
        senderUserId: 'user-d1',
        senderRole: 'doctor',
        senderName: 'Dr. Rafiqul Islam',
        message: 'Please fast for 8 hours before your blood test.',
        createdAt: expiredPaidIso,
      },
    ])

    render(
      <ThemeProvider>
        <LanguageProvider>
          <AppointmentChatWidget />
        </LanguageProvider>
      </ThemeProvider>
    )

    fireEvent.click(screen.getByRole('button', { name: /Open 24-hour doctor chatbox/i }))

    await waitFor(() => {
      expect(
        screen.getByText(/Please fast for 8 hours before your blood test\./i)
      ).toBeInTheDocument()
      expect(
        screen.getByText(/24-hour chat window ended — Read-only history\./i)
      ).toBeInTheDocument()
    })
    expect(screen.queryByPlaceholderText(/Type your message/i)).not.toBeInTheDocument()
  })
})
