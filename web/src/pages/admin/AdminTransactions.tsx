import { useState, useMemo } from 'react'
import {
  SearchIcon,
  AlertCircleIcon,
  CloseIcon,
  CreditCardIcon,
  DollarSignIcon,
} from '../../components/Icons'
import { StatusBadge } from '../../components/common/StatusBadge'
import { useApp } from '../../context/AppContext'
import type { Transaction } from '../../types/models'

export const AdminTransactions = () => {
  const { transactions, processRefund } = useApp()

  const [searchTerm, setSearchTerm] = useState('')
  const [selectedStatus, setSelectedStatus] = useState<string>('all')
  const [reviewingTxn, setReviewingTxn] = useState<Transaction | null>(null)
  const [refundReason, setRefundReason] = useState('Patient advance cancellation approved by medical dispute desk')
  const [refundSuccessMsg, setRefundSuccessMsg] = useState<string | null>(null)

  const filtered = useMemo(() => {
    return transactions.filter((t) => {
      if (selectedStatus !== 'all' && t.status !== selectedStatus) return false
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase()
        const matchesId = t.id.toLowerCase().includes(q)
        const matchesApt = t.appointmentId.toLowerCase().includes(q)
        const matchesPat = t.patientName.toLowerCase().includes(q)
        const matchesDoc = t.doctorName.toLowerCase().includes(q)
        if (!matchesId && !matchesApt && !matchesPat && !matchesDoc) return false
      }
      return true
    })
  }, [transactions, selectedStatus, searchTerm])

  const totalGross = transactions.filter((t) => t.status === 'PAID').reduce((sum, t) => sum + t.totalAmount, 0)
  const totalDoctorShare = transactions.filter((t) => t.status === 'PAID').reduce((sum, t) => sum + t.doctorShare, 0)
  const totalPlatformCut = transactions.filter((t) => t.status === 'PAID').reduce((sum, t) => sum + t.platformFee, 0)
  const totalRefunded = transactions.filter((t) => t.status === 'REFUNDED').reduce((sum, t) => sum + t.totalAmount, 0)

  const handleApproveRefund = async () => {
    if (!reviewingTxn) return
    const res = await processRefund(reviewingTxn.id, refundReason)
    if (!res.success) {
      setRefundSuccessMsg(`Error: ${res.error || 'Refund authorization failed.'}`)
      return
    }
    setRefundSuccessMsg(`Refund of ৳${reviewingTxn.totalAmount} recorded in Supabase for ${reviewingTxn.patientName}.`)
    setTimeout(() => {
      setReviewingTxn(null)
      setRefundSuccessMsg(null)
    }, 1500)
  }

  return (
    <div>
      {/* Title */}
      <div style={{ marginBottom: '1.5rem' }}>
        <h2 style={{ fontSize: '1.4rem', fontWeight: 700, margin: 0, color: 'var(--color-text-title)' }}>
          Financial Ledger & Escrow Settlement
        </h2>
        <span style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)' }}>
          Mock digital ledger of patient payments, doctor disbursement splits (75%), platform cut (25%), and refund approvals.
        </span>
      </div>

      {/* Financial Overview Cards */}
      <div className="stat-cards-grid" style={{ marginBottom: '1.5rem' }}>
        <div className="stat-card">
          <div>
            <div className="stat-card-label">Settled Gross Volume</div>
            <div className="stat-card-value" style={{ color: 'var(--color-primary)' }}>৳{totalGross.toLocaleString()}</div>
            <div className="stat-card-sub">bKash, Nagad, Visa</div>
          </div>
          <div className="stat-card-icon-wrap icon-blue">
            <CreditCardIcon size={22} />
          </div>
        </div>

        <div className="stat-card">
          <div>
            <div className="stat-card-label">Doctor Disbursement Share</div>
            <div className="stat-card-value" style={{ color: 'var(--color-secondary)' }}>৳{totalDoctorShare.toLocaleString()}</div>
            <div className="stat-card-sub">75% Clinical revenue</div>
          </div>
          <div className="stat-card-icon-wrap icon-teal">
            <DollarSignIcon size={22} />
          </div>
        </div>

        <div className="stat-card">
          <div>
            <div className="stat-card-label">MeetDoc Platform Margin</div>
            <div className="stat-card-value" style={{ color: '#16a34a' }}>৳{totalPlatformCut.toLocaleString()}</div>
            <div className="stat-card-sub">25% SaaS infrastructure fee</div>
          </div>
          <div className="stat-card-icon-wrap icon-green">
            <DollarSignIcon size={22} />
          </div>
        </div>

        <div className="stat-card">
          <div>
            <div className="stat-card-label">Total Refunded & Credited</div>
            <div className="stat-card-value" style={{ color: '#c2410c' }}>৳{totalRefunded.toLocaleString()}</div>
            <div className="stat-card-sub">Cancelled appointments</div>
          </div>
          <div className="stat-card-icon-wrap icon-amber">
            <AlertCircleIcon size={22} />
          </div>
        </div>
      </div>

      {/* Toolbar */}
      <div className="dashboard-card" style={{ marginBottom: '1.5rem', padding: '1rem' }}>
        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center' }}>
          <div className="input-with-icon" style={{ flex: 1, minWidth: '240px' }}>
            <SearchIcon size={18} className="input-icon" />
            <input
              type="text"
              className="search-input"
              placeholder="Search by Transaction ID, Appointment ID, Patient, or Doctor..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>

          <div style={{ display: 'flex', gap: '6px' }}>
            <button
              type="button"
              className={`filter-btn-pill ${selectedStatus === 'all' ? 'active' : ''}`}
              onClick={() => setSelectedStatus('all')}
            >
              All ({transactions.length})
            </button>
            <button
              type="button"
              className={`filter-btn-pill ${selectedStatus === 'PAID' ? 'active' : ''}`}
              onClick={() => setSelectedStatus('PAID')}
            >
              Paid
            </button>
            <button
              type="button"
              className={`filter-btn-pill ${selectedStatus === 'REFUNDED' ? 'active' : ''}`}
              onClick={() => setSelectedStatus('REFUNDED')}
            >
              Refunded
            </button>
          </div>
        </div>
      </div>

      {/* Ledger Table */}
      <div className="dashboard-card">
        <div className="responsive-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Txn ID</th>
                <th>Appointment</th>
                <th>Patient</th>
                <th>Doctor</th>
                <th>Total BDT</th>
                <th>Doctor Share</th>
                <th>Platform Fee</th>
                <th>Gateway / Method</th>
                <th>Date & Time</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((txn) => (
                <tr key={txn.id}>
                  <td><strong>{txn.id}</strong></td>
                  <td>{txn.appointmentId}</td>
                  <td>{txn.patientName}</td>
                  <td>{txn.doctorName}</td>
                  <td><strong>৳{txn.totalAmount}</strong></td>
                  <td><span style={{ color: 'var(--color-secondary)', fontWeight: 600 }}>৳{txn.doctorShare}</span></td>
                  <td><span style={{ color: '#16a34a', fontWeight: 600 }}>৳{txn.platformFee}</span></td>
                  <td>
                    <span style={{ fontSize: '0.78rem', padding: '2px 8px', borderRadius: '4px', backgroundColor: 'var(--color-bg-card-alt)' }}>
                      {txn.paymentMethod}
                    </span>
                  </td>
                  <td>{txn.date}</td>
                  <td><StatusBadge status={txn.status} /></td>
                  <td style={{ textAlign: 'right' }}>
                    {txn.status === 'PAID' ? (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => setReviewingTxn(txn)}
                        style={{ padding: '3px 8px', fontSize: '0.75rem' }}
                      >
                        Review Refund
                      </button>
                    ) : (
                      <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                        Settled
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Refund Review & Approval Modal */}
      {reviewingTxn && (
        <div className="modal-overlay" onClick={() => setReviewingTxn(null)}>
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Refund & Credit Review — {reviewingTxn.id}</h3>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setReviewingTxn(null)}
              >
                <CloseIcon size={20} />
              </button>
            </div>

            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div
                style={{
                  backgroundColor: 'var(--color-bg-card-alt)',
                  padding: '12px',
                  borderRadius: '8px',
                  fontSize: '0.85rem',
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: '8px',
                }}
              >
                <div>Patient: <strong>{reviewingTxn.patientName}</strong></div>
                <div>Doctor: <strong>{reviewingTxn.doctorName}</strong></div>
                <div>Total Consultation Charge: <strong>৳{reviewingTxn.totalAmount}</strong></div>
                <div>Gateway: <strong>{reviewingTxn.paymentMethod}</strong></div>
              </div>

              <div>
                <label className="form-label" style={{ fontWeight: 600 }}>Administrative Refund Reason:</label>
                <input
                  type="text"
                  className="form-input"
                  value={refundReason}
                  onChange={(e) => setRefundReason(e.target.value)}
                />
              </div>

              <div style={{ padding: '10px', backgroundColor: '#fef3c7', borderRadius: '8px', color: '#92400e', fontSize: '0.82rem' }}>
                Approving this refund will immediately reverse the ledger entry, update transaction status to REFUNDED, and deliver an automated credit receipt to the patient.
              </div>

              {refundSuccessMsg && (
                <div style={{ padding: '10px', backgroundColor: '#dcfce7', borderRadius: '8px', color: '#166534', fontSize: '0.85rem' }}>
                  ✓ {refundSuccessMsg}
                </div>
              )}
            </div>

            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setReviewingTxn(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleApproveRefund}
                style={{ backgroundColor: '#c2410c', borderColor: '#c2410c' }}
              >
                Authorize Simulated Refund (৳{reviewingTxn.totalAmount})
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
