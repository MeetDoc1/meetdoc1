import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { AdminTransactions } from '../pages/admin/AdminTransactions'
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
]

vi.mock('../context/useLanguage', () => ({
  useLanguage: () => ({
    language: 'en',
    toggleLanguage: vi.fn(),
  }),
}))

vi.mock('../context/AppContext', () => ({
  useApp: () => ({
    transactions: sampleTransactions,
    processRefund: vi.fn().mockResolvedValue({ success: true }),
  }),
}))

describe('AdminTransactions progressive disclosure ledger', () => {
  it('hides raw UUIDs by default and reveals Txn ID & Appointment ID when the row is pressed', () => {
    render(<AdminTransactions />)

    // Clean row surface shows patient, doctor, and split without raw UUID clutter
    expect(screen.getByText('Mahin Ahmad')).toBeInTheDocument()
    expect(screen.getByText('Dr. Rafiqul Islam')).toBeInTheDocument()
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
})
