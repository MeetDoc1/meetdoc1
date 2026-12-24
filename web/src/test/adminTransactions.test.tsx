import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { AdminTransactions } from '../pages/admin/AdminTransactions'
import { buildMonthlyIncomeReport } from '../utils/financeMetrics'
import type { Transaction } from '../types/models'

const sampleTransactions: Transaction[] = [
  {
    id: 'a427aa4a-6859-4e85-adfd-4e6f48c60551',
    customId: 'TXN-1018',
    appointmentId: '10dae0fd-b65d-4507-aedd-e3c6ea351d7e',
    appointmentCustomId: 'APT-9219',
    patientId: 'pat-1',
    patientName: 'Mahin Ahmad',
    doctorId: 'doc-1',
    doctorName: 'Dr. Rafiqul Islam',
    eventType: 'INITIAL_BOOKING',
    totalAmount: 800,
    doctorShare: 600,
    platformFee: 200,
    paymentMethod: 'bKash',
    transactionReference: 'DL510QJ309',
    status: 'PAID',
    date: '2026-12-06 09:14',
  },
  {
    id: 'b222bb2b-0000-4e85-adfd-4e6f48c60552',
    customId: 'TXN-1010',
    appointmentId: '20dae0fd-b65d-4507-aedd-e3c6ea351d7f',
    appointmentCustomId: 'APT-9190',
    patientId: 'pat-2',
    patientName: 'Najmus Patient',
    doctorId: 'doc-1',
    doctorName: 'Dr. Rafiqul Islam',
    eventType: 'RESCHEDULING_FEE',
    totalAmount: 400,
    doctorShare: 300,
    platformFee: 100,
    paymentMethod: 'bKash',
    transactionReference: 'DL510NOV01',
    status: 'PAID',
    date: '2026-11-18 14:20',
  },
  {
    id: 'c333cc3c-0000-4e85-adfd-4e6f48c60553',
    customId: 'TXN-1011',
    appointmentId: '30dae0fd-b65d-4507-aedd-e3c6ea351d80',
    appointmentCustomId: 'APT-9191',
    patientId: 'pat-3',
    patientName: 'Failed Caller',
    doctorId: 'doc-1',
    doctorName: 'Dr. Rafiqul Islam',
    eventType: 'INITIAL_BOOKING',
    totalAmount: 900,
    doctorShare: 675,
    platformFee: 225,
    paymentMethod: 'bKash',
    status: 'FAILED',
    date: '2026-12-24 03:43',
  },
]

let mockTxns: Transaction[] = sampleTransactions

vi.mock('../context/useLanguage', () => ({
  useLanguage: () => ({
    language: 'en',
    toggleLanguage: vi.fn(),
  }),
}))

vi.mock('../context/AppContext', () => ({
  useApp: () => ({
    transactions: mockTxns,
    processRefund: vi.fn().mockResolvedValue({ success: true }),
  }),
}))

describe('AdminTransactions progressive disclosure ledger & monthly income', () => {
  beforeEach(() => {
    mockTxns = sampleTransactions
  })

  it('hides raw UUIDs by default and reveals Txn ID & Appointment ID when the row is pressed', () => {
    render(<AdminTransactions />)

    // Clean row surface shows patient, doctor, and split without raw UUID clutter
    expect(screen.getByText('Mahin Ahmad')).toBeInTheDocument()
    expect(screen.queryByText('a427aa4a-6859-4e85-adfd-4e6f48c60551')).not.toBeInTheDocument()
    expect(screen.queryByText('10dae0fd-b65d-4507-aedd-e3c6ea351d7e')).not.toBeInTheDocument()

    // Pressing the row expands the progressive disclosure inspector
    const row = screen.getByRole('button', { name: /Inspect transaction for Mahin Ahmad/i })
    fireEvent.click(row)

    expect(screen.getByText('a427aa4a-6859-4e85-adfd-4e6f48c60551')).toBeInTheDocument()
    expect(screen.getByText('10dae0fd-b65d-4507-aedd-e3c6ea351d7e')).toBeInTheDocument()
    expect(screen.getByText('DL510QJ309')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Review Refund' })).toBeInTheDocument()

    // Pressing the row again collapses the inspector
    fireEvent.click(row)
    expect(screen.queryByText('a427aa4a-6859-4e85-adfd-4e6f48c60551')).not.toBeInTheDocument()
  })

  it('aggregates monthly business income with MoM growth and filters ledger when selecting a month', () => {
    const report = buildMonthlyIncomeReport(sampleTransactions)
    expect(report.monthsDesc).toHaveLength(2)
    expect(report.monthsDesc[0].monthKey).toBe('2026-12')
    expect(report.monthsDesc[0].grossRevenue).toBe(800)
    expect(report.monthsDesc[0].platformNetIncome).toBe(200)
    expect(report.monthsDesc[0].failedCount).toBe(1)
    expect(report.monthsDesc[0].momPlatformGrowthPct).toBe(100)
    expect(report.monthsDesc[1].monthKey).toBe('2026-11')
    expect(report.monthsDesc[1].rescheduleIncome).toBe(100)

    render(<AdminTransactions />)

    const statementSection = screen.getByRole('region', {
      name: /Monthly Business Income Statement/i,
    })
    expect(within(statementSection).getByText('+100%')).toBeInTheDocument()

    // Selecting November 2026 filters out December rows
    const novRow = screen.getByRole('button', { name: /Filter ledger by November 2026/i })
    fireEvent.click(novRow)

    expect(screen.getByText('Najmus Patient')).toBeInTheDocument()
    expect(screen.queryByText('Mahin Ahmad')).not.toBeInTheDocument()
    expect(screen.queryByText('Failed Caller')).not.toBeInTheDocument()

    // Clicking the active month again clears the filter back to all months
    fireEvent.click(novRow)
    expect(screen.getByText('Mahin Ahmad')).toBeInTheDocument()
    expect(screen.getByText('Failed Caller')).toBeInTheDocument()
  })
})
