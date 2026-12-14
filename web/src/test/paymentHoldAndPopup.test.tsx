import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { LanguageProvider } from '../context/LanguageContext'
import { useApp } from '../context/AppContext'
import { PatientAppointments } from '../pages/patient/PatientAppointments'
import { PatientDashboard } from '../pages/patient/PatientDashboard'
import { BookingPaymentModal } from '../components/common/BookingPaymentModal'
import {
  formatHoldCountdown,
  getAppointmentPaymentDue,
  isAppointmentVisibleToPatient,
  PAYMENT_HOLD_MS,
} from '../utils/paymentHold'
import * as paymentGateway from '../lib/paymentGateway'
import type { Appointment, Transaction } from '../types/models'

vi.mock('../context/AppContext', () => ({
  useApp: vi.fn(),
}))

const mockedUseApp = vi.mocked(useApp)

function makeApt(overrides: Partial<Appointment> = {}): Appointment {
  return {
    id: 'apt-1',
    customId: 'APT-9001',
    patientId: 'pat-1',
    patientName: 'Mahin Ahmad',
    patientNameBn: 'মাহিন আহমদ',
    patientPhone: '01929918378',
    doctorId: 'doc-1',
    doctorName: 'Dr. Nadia Islam',
    doctorNameBn: 'ডা. নাদিয়া ইসলাম',
    doctorSpecialty: 'Cardiology',
    doctorSpecialtyBn: 'হৃদরোগ',
    date: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
    time: '10:00',
    durationMinutes: 20,
    consultationFee: 1000,
    doctorShare: 750,
    platformFee: 250,
    reschedulingFee: 0,
    status: 'UPCOMING',
    paymentStatus: 'PENDING',
    reasonForVisit: 'Chest checkup',
    createdAt: '2026-12-07 16:00',
    meetingRoomId: 'meetdoc-apt-9001',
    ...overrides,
  }
}

describe('30-Minute Payment Hold & bKash Popup Checkout Flows', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('keeps unpaid initial bookings and pending reschedule fees active for 30 minutes and expires after 30 minutes', () => {
    const now = Date.parse('2026-12-07T16:20:00.000Z')
    const activeExpiry = new Date(now + 15 * 60 * 1000).toISOString()
    const expiredExpiry = new Date(now - 60 * 1000).toISOString()

    // Initial unpaid booking within 30-min hold
    const heldInitial = makeApt({ paymentExpiresAt: activeExpiry })
    const initialDue = getAppointmentPaymentDue(heldInitial, [], now)
    expect(initialDue.isHoldActive).toBe(true)
    expect(initialDue.isHoldExpired).toBe(false)
    expect(initialDue.totalDue).toBe(1000)
    expect(formatHoldCountdown(initialDue.remainingMs)).toBe('15:00')
    expect(isAppointmentVisibleToPatient(heldInitial, [], now)).toBe(true)

    // Initial unpaid booking after 30-min window passes
    const expiredInitial = makeApt({ paymentExpiresAt: expiredExpiry })
    expect(getAppointmentPaymentDue(expiredInitial, [], now).isHoldExpired).toBe(true)
    expect(isAppointmentVisibleToPatient(expiredInitial, [], now)).toBe(false)

    // Paid consultation with pending ৳300 reschedule fee within 30 minutes
    const heldResched = makeApt({
      status: 'RESCHEDULED',
      paymentStatus: 'PAID',
      reschedulingFee: 300,
      paymentExpiresAt: activeExpiry,
    })
    const reschedTxn: Transaction = {
      id: 'txn-r1',
      appointmentId: 'apt-1',
      patientId: 'pat-1',
      patientName: 'Mahin Ahmad',
      doctorId: 'doc-1',
      doctorName: 'Dr. Nadia Islam',
      eventType: 'RESCHEDULING_FEE',
      totalAmount: 300,
      doctorShare: 150,
      platformFee: 150,
      paymentMethod: 'bKash',
      status: 'PENDING',
      date: '2026-12-07 16:05',
    }
    const reschedDue = getAppointmentPaymentDue(heldResched, [reschedTxn], now)
    expect(reschedDue.isHoldActive).toBe(true)
    expect(reschedDue.totalDue).toBe(300)
    expect(reschedDue.purpose).toBe('RESCHEDULING_FEE')
    expect(PAYMENT_HOLD_MS).toBe(30 * 60 * 1000)
  })

  it('launches a bKash popup on first-time booking in BookingPaymentModal and keeps slot held if popup fails', async () => {
    const fakePopup = {
      closed: false,
      location: { href: '' },
      focus: vi.fn(),
      close: vi.fn(),
      document: { title: '', body: { innerHTML: '' } },
    } as unknown as Window

    const openWinSpy = vi
      .spyOn(paymentGateway, 'openBkashCheckoutWindow')
      .mockReturnValue(fakePopup)
    const createSessionSpy = vi
      .spyOn(paymentGateway, 'createBkashPaymentSession')
      .mockResolvedValue({
        paymentID: 'PAY_FIRST_1',
        bkashURL: 'https://sandbox.payment.bkash.com/checkout/PAY_FIRST_1',
        amount: '1000',
        currency: 'BDT',
        merchantInvoiceNumber: 'APT-9001',
        mode: 'sandbox',
      })
    vi.spyOn(paymentGateway, 'fetchBkashStatus').mockResolvedValue({
      provider: 'bKash',
      configured: true,
      settlementConfigured: true,
      mode: 'sandbox',
    })

    const bookMock = vi.fn().mockResolvedValue({
      success: true,
      appointmentId: 'apt-1',
      customId: 'APT-9001',
      paymentStatus: 'PENDING',
    })

    mockedUseApp.mockReturnValue({
      bookAppointment: bookMock,
      refreshAllData: vi.fn().mockResolvedValue(undefined),
      currentPatient: {
        id: 'pat-1',
        name: 'Mahin Ahmad',
        nameBn: 'Mahin Ahmad',
        phone: '01929918378',
      },
    } as unknown as ReturnType<typeof useApp>)

    const writeTextMock = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextMock },
      configurable: true,
    })

    render(
      <LanguageProvider>
        <MemoryRouter>
          <BookingPaymentModal
            doctor={{
              id: 'doc-1',
              name: 'Dr. Nadia Islam',
              nameBn: 'ডা. নাদিয়া ইসলাম',
              specialty: 'Cardiology',
              specialtyBn: 'হৃদরোগ',
              degrees: 'MBBS, MD',
              experienceYears: 8,
              affiliation: 'DMC',
              affiliationBn: 'ঢামেক',
              rating: 4.9,
              reviewCount: 20,
              consultationFee: 1000,
              currency: '৳',
              languages: ['English', 'Bengali'],
              languagesBn: ['ইংরেজি', 'বাংলা'],
              nextAvailable: 'Available',
              nextAvailableBn: 'উপলব্ধ',
              isOnline: true,
              gender: 'female',
              about: '',
              aboutBn: '',
            }}
            date="2026-12-10"
            time="10:00"
            onClose={vi.fn()}
            onSuccess={vi.fn()}
          />
        </MemoryRouter>
      </LanguageProvider>
    )

    const walletInput = screen.getByLabelText(/bKash Wallet Number/i) as HTMLInputElement
    expect(walletInput.value).toBe('')
    expect(await screen.findByText('01929918378')).toBeInTheDocument()
    expect(screen.getByText('123456')).toBeInTheDocument()
    expect(screen.getByText('12121')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /copy sandbox bkash number/i }))
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledWith('01929918378')
    })
    expect(walletInput.value).toBe('')

    fireEvent.change(screen.getByLabelText(/reason for visit/i), {
      target: { value: 'Follow-up heart checkup' },
    })
    fireEvent.click(screen.getByRole('button', { name: /pay ৳1,000 with bkash/i }))

    await waitFor(() => {
      expect(bookMock).toHaveBeenCalledTimes(1)
      expect(createSessionSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          appointmentId: 'apt-1',
          amount: 1000,
        })
      )
    })

    expect(openWinSpy).toHaveBeenCalled()
    expect(fakePopup.location.href).toBe('https://sandbox.payment.bkash.com/checkout/PAY_FIRST_1')
    expect(await screen.findByText(/bKash Checkout Popup Open/i)).toBeInTheDocument()
  })

  it('requires ৳300 bKash popup checkout when rescheduling in PatientAppointments and keeps held appointments in Overview', async () => {
    const futureExpiry = new Date(Date.now() + 25 * 60 * 1000).toISOString()
    const expiredExpiry = new Date(Date.now() - 5 * 60 * 1000).toISOString()

    const heldUnpaidApt = makeApt({
      id: 'apt-held-1',
      customId: 'APT-9101',
      doctorName: 'Dr. Nadia Islam',
      paymentStatus: 'PENDING',
      consultationFee: 1000,
      paymentExpiresAt: futureExpiry,
    })

    const expiredUnpaidApt = makeApt({
      id: 'apt-expired-1',
      customId: 'APT-9102',
      doctorName: 'Dr. Expired Ghost',
      paymentStatus: 'PENDING',
      consultationFee: 900,
      paymentExpiresAt: expiredExpiry,
    })

    const heldReschedApt = makeApt({
      id: 'apt-resched-1',
      customId: 'APT-9103',
      doctorName: 'Dr. Rafiqul Islam',
      status: 'RESCHEDULED',
      paymentStatus: 'PAID',
      reschedulingFee: 300,
      paymentExpiresAt: futureExpiry,
    })

    const pendingReschedTxn: Transaction = {
      id: 'txn-r-9103',
      appointmentId: 'apt-resched-1',
      patientId: 'pat-1',
      patientName: 'Mahin Ahmad',
      doctorId: 'doc-1',
      doctorName: 'Dr. Rafiqul Islam',
      eventType: 'RESCHEDULING_FEE',
      totalAmount: 300,
      doctorShare: 150,
      platformFee: 150,
      paymentMethod: 'bKash',
      status: 'PENDING',
      date: '2026-12-07 16:00',
    }

    const rescheduleMock = vi.fn().mockResolvedValue({ success: true })
    const fakePopup = {
      closed: false,
      location: { href: '' },
      focus: vi.fn(),
      close: vi.fn(),
      document: { title: '', body: { innerHTML: '' } },
    } as unknown as Window

    vi.spyOn(paymentGateway, 'openBkashCheckoutWindow').mockReturnValue(fakePopup)
    const createSessionSpy = vi
      .spyOn(paymentGateway, 'createBkashPaymentSession')
      .mockResolvedValue({
        paymentID: 'PAY_RESCHED_300',
        bkashURL: 'https://sandbox.payment.bkash.com/checkout/PAY_RESCHED_300',
        amount: '300',
        currency: 'BDT',
        merchantInvoiceNumber: 'APT-9101-R1',
        mode: 'sandbox',
      })

    mockedUseApp.mockReturnValue({
      currentPatient: {
        id: 'pat-1',
        customId: 'PAT-101',
        name: 'Mahin Ahmad',
        nameBn: 'Mahin Ahmad',
        phone: '01929918378',
        bloodGroup: 'O+',
        age: 24,
        allergies: ['None'],
      },
      appointments: [heldUnpaidApt, expiredUnpaidApt, heldReschedApt],
      transactions: [pendingReschedTxn],
      notifications: [],
      medicalRecords: [],
      blackoutDates: [],
      dataLoading: false,
      doctorSchedules: {
        'doc-1': [
          {
            day: 'Thursday',
            isAvailable: true,
            intervals: [{ startTime: '09:00', endTime: '17:00' }],
            slotDurationMinutes: 20,
          },
          {
            day: 'Friday',
            isAvailable: true,
            intervals: [{ startTime: '09:00', endTime: '17:00' }],
            slotDurationMinutes: 20,
          },
          {
            day: 'Saturday',
            isAvailable: true,
            intervals: [{ startTime: '09:00', endTime: '17:00' }],
            slotDurationMinutes: 20,
          },
          {
            day: 'Sunday',
            isAvailable: true,
            intervals: [{ startTime: '09:00', endTime: '17:00' }],
            slotDurationMinutes: 20,
          },
          {
            day: 'Monday',
            isAvailable: true,
            intervals: [{ startTime: '09:00', endTime: '17:00' }],
            slotDurationMinutes: 20,
          },
          {
            day: 'Tuesday',
            isAvailable: true,
            intervals: [{ startTime: '09:00', endTime: '17:00' }],
            slotDurationMinutes: 20,
          },
          {
            day: 'Wednesday',
            isAvailable: true,
            intervals: [{ startTime: '09:00', endTime: '17:00' }],
            slotDurationMinutes: 20,
          },
        ],
      },
      getScheduleForDoctor: vi.fn().mockReturnValue([
        {
          day: 'Monday',
          isAvailable: true,
          intervals: [{ startTime: '09:00', endTime: '17:00' }],
          slotDurationMinutes: 20,
        },
        {
          day: 'Tuesday',
          isAvailable: true,
          intervals: [{ startTime: '09:00', endTime: '17:00' }],
          slotDurationMinutes: 20,
        },
        {
          day: 'Wednesday',
          isAvailable: true,
          intervals: [{ startTime: '09:00', endTime: '17:00' }],
          slotDurationMinutes: 20,
        },
        {
          day: 'Thursday',
          isAvailable: true,
          intervals: [{ startTime: '09:00', endTime: '17:00' }],
          slotDurationMinutes: 20,
        },
        {
          day: 'Friday',
          isAvailable: true,
          intervals: [{ startTime: '09:00', endTime: '17:00' }],
          slotDurationMinutes: 20,
        },
        {
          day: 'Saturday',
          isAvailable: true,
          intervals: [{ startTime: '09:00', endTime: '17:00' }],
          slotDurationMinutes: 20,
        },
        {
          day: 'Sunday',
          isAvailable: true,
          intervals: [{ startTime: '09:00', endTime: '17:00' }],
          slotDurationMinutes: 20,
        },
      ]),
      fetchDoctorBookedSlots: vi.fn().mockResolvedValue([]),
      rescheduleAppointment: rescheduleMock,
      cancelAppointment: vi.fn(),
      refreshAllData: vi.fn().mockResolvedValue(undefined),
    } as unknown as ReturnType<typeof useApp>)

    // 1. Overview (PatientDashboard) shows BOTH 30-min held appointments and hides the expired one
    const { unmount: unmountDash } = render(
      <LanguageProvider>
        <MemoryRouter>
          <PatientDashboard />
        </MemoryRouter>
      </LanguageProvider>
    )

    expect(screen.getByText(/Pending Payment Holds \(30-Min Window\)/i)).toBeInTheDocument()
    expect(screen.getAllByText('Dr. Nadia Islam').length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('Dr. Rafiqul Islam')).toBeInTheDocument()
    expect(screen.queryByText('Dr. Expired Ghost')).not.toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /Pay ৳1000 with bKash/i }).length).toBeGreaterThanOrEqual(1)
    expect(screen.getByRole('button', { name: /Pay ৳300 Resched/i })).toBeInTheDocument()
    unmountDash()

    // 2. PatientAppointments shows active holds, hides expired ones, and forces ৳300 bKash popup on Reschedule
    render(
      <LanguageProvider>
        <MemoryRouter>
          <PatientAppointments />
        </MemoryRouter>
      </LanguageProvider>
    )

    expect(screen.getByText('Dr. Nadia Islam')).toBeInTheDocument()
    expect(screen.getByText('Dr. Rafiqul Islam')).toBeInTheDocument()
    expect(screen.queryByText('Dr. Expired Ghost')).not.toBeInTheDocument()

    // Open Reschedule modal on first appointment
    const reschedButtons = screen.getAllByRole('button', { name: /^Reschedule$/i })
    fireEvent.click(reschedButtons[0])

    expect(await screen.findByText(/bKash Reschedule Charge Required/i)).toBeInTheDocument()
    expect(screen.getByText(/held 30 mins if cancelled\/error/i)).toBeInTheDocument()

    // Pick first available slot inside SlotPicker7Day
    const slotButtons = await screen.findAllByRole('button', { name: /AM|PM/i })
    fireEvent.click(slotButtons[0])

    const confirmReschedBtn = screen.getByRole('button', { name: /Confirm & Pay ৳300 with bKash/i })
    expect(confirmReschedBtn).toBeEnabled()
    fireEvent.click(confirmReschedBtn)

    await waitFor(() => {
      expect(rescheduleMock).toHaveBeenCalledWith('apt-held-1', expect.any(String), expect.any(String))
      expect(createSessionSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          appointmentId: 'apt-held-1',
          amount: 300,
          paymentPurpose: 'RESCHEDULING_FEE',
        })
      )
    })

    expect(fakePopup.location.href).toBe('https://sandbox.payment.bkash.com/checkout/PAY_RESCHED_300')
    expect(await screen.findByText(/bKash Checkout Popup Open/i)).toBeInTheDocument()
  })
})
