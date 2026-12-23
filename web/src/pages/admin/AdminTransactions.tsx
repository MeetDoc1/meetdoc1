import { Fragment, useState, useMemo } from 'react'
import {
  SearchIcon,
  AlertCircleIcon,
  CloseIcon,
  CreditCardIcon,
  DollarSignIcon,
  ChevronDownIcon,
  CheckIcon,
  ShieldCheckIcon,
  FileTextIcon,
} from '../../components/Icons'
import { BkashLogo } from '../../components/common/BkashLogo'
import { StatusBadge } from '../../components/common/StatusBadge'
import { useApp } from '../../context/AppContext'
import { useLanguage } from '../../context/useLanguage'
import { formatDisplayId } from '../../utils/displayId'
import type { Transaction } from '../../types/models'

function getInitials(name: string): string {
  const cleaned = name.replace(/^Dr\.\s*/i, '').trim()
  if (!cleaned) return 'PT'
  const parts = cleaned.split(/\s+/)
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
}

function formatEventLabel(eventType?: Transaction['eventType']): string {
  switch (eventType) {
    case 'RESCHEDULING_FEE':
      return 'Reschedule Fee'
    case 'PARTIAL_REFUND':
      return 'Partial Refund'
    case 'FULL_REFUND':
      return 'Full Refund'
    case 'DISPUTE_REFUND':
      return 'Dispute Refund'
    default:
      return 'Consultation'
  }
}

function splitDateTime(raw: string): { datePart: string; timePart: string } {
  const trimmed = raw.trim()
  const idx = trimmed.indexOf(' ')
  if (idx === -1) return { datePart: trimmed, timePart: '' }
  return {
    datePart: trimmed.slice(0, idx),
    timePart: trimmed.slice(idx + 1),
  }
}

export const AdminTransactions = () => {
  const { transactions, processRefund } = useApp()
  const { language } = useLanguage()
  const isBn = language === 'bn'

  const [searchTerm, setSearchTerm] = useState('')
  const [selectedStatus, setSelectedStatus] = useState<string>('all')
  const [selectedGateway, setSelectedGateway] = useState<string>('all')
  const [expandedTxnId, setExpandedTxnId] = useState<string | null>(null)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)

  const [reviewingTxn, setReviewingTxn] = useState<Transaction | null>(null)
  const [refundReason, setRefundReason] = useState(
    'Patient advance cancellation approved by medical dispute desk'
  )
  const [isSubmittingRefund, setIsSubmittingRefund] = useState(false)
  const [refundFeedback, setRefundFeedback] = useState<{
    kind: 'success' | 'error'
    text: string
  } | null>(null)

  const counts = useMemo(() => {
    let paid = 0
    let pending = 0
    let refunded = 0
    for (const t of transactions) {
      if (t.status === 'PAID') paid += 1
      else if (t.status === 'PENDING') pending += 1
      else if (t.status === 'REFUNDED' || t.status === 'CREDITED') refunded += 1
    }
    return { all: transactions.length, paid, pending, refunded }
  }, [transactions])

  const filtered = useMemo(() => {
    return transactions.filter((t) => {
      if (selectedStatus === 'REFUNDED') {
        if (t.status !== 'REFUNDED' && t.status !== 'CREDITED') return false
      } else if (selectedStatus !== 'all' && t.status !== selectedStatus) {
        return false
      }

      if (selectedGateway !== 'all' && t.paymentMethod !== selectedGateway) {
        return false
      }

      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase().trim()
        const matchesId = t.id.toLowerCase().includes(q)
        const matchesCustomTxn = (t.customId || '').toLowerCase().includes(q)
        const matchesApt = t.appointmentId.toLowerCase().includes(q)
        const matchesCustomApt = (t.appointmentCustomId || '').toLowerCase().includes(q)
        const matchesRef = (t.transactionReference || '').toLowerCase().includes(q)
        const matchesPat = t.patientName.toLowerCase().includes(q)
        const matchesDoc = t.doctorName.toLowerCase().includes(q)
        if (
          !matchesId &&
          !matchesCustomTxn &&
          !matchesApt &&
          !matchesCustomApt &&
          !matchesRef &&
          !matchesPat &&
          !matchesDoc
        ) {
          return false
        }
      }
      return true
    })
  }, [transactions, selectedStatus, selectedGateway, searchTerm])

  const totalGross = transactions
    .filter((t) => t.status === 'PAID')
    .reduce((sum, t) => sum + t.totalAmount, 0)
  const totalDoctorShare = transactions
    .filter((t) => t.status === 'PAID')
    .reduce((sum, t) => sum + t.doctorShare, 0)
  const totalPlatformCut = transactions
    .filter((t) => t.status === 'PAID')
    .reduce((sum, t) => sum + t.platformFee, 0)
  const totalRefunded = transactions
    .filter((t) => t.status === 'REFUNDED' || t.status === 'CREDITED')
    .reduce((sum, t) => sum + t.totalAmount, 0)

  const toggleExpandRow = (id: string) => {
    setExpandedTxnId((prev) => (prev === id ? null : id))
  }

  const handleCopyValue = async (key: string, value: string, e: React.MouseEvent) => {
    e.stopPropagation()
    try {
      await navigator.clipboard.writeText(value)
      setCopiedKey(key)
      window.setTimeout(() => {
        setCopiedKey((current) => (current === key ? null : current))
      }, 1800)
    } catch {
      // Clipboard unavailable
    }
  }

  const handleApproveRefund = async () => {
    if (!reviewingTxn) return
    setIsSubmittingRefund(true)
    setRefundFeedback(null)
    const res = await processRefund(reviewingTxn.id, refundReason)
    setIsSubmittingRefund(false)

    if (!res.success) {
      setRefundFeedback({
        kind: 'error',
        text: res.error || 'Refund authorization failed.',
      })
      return
    }

    setRefundFeedback({
      kind: 'success',
      text: `Refund of ৳${reviewingTxn.totalAmount.toLocaleString('en-BD')} recorded in Supabase for ${reviewingTxn.patientName}.`,
    })
    window.setTimeout(() => {
      setReviewingTxn(null)
      setRefundFeedback(null)
    }, 1400)
  }

  const resetFilters = () => {
    setSearchTerm('')
    setSelectedStatus('all')
    setSelectedGateway('all')
  }

  return (
    <div>
      {/* Page Header */}
      <div style={{ marginBottom: '1.4rem' }}>
        <h2 style={{ fontSize: '1.4rem', fontWeight: 800, margin: 0, color: 'var(--color-text-title)', letterSpacing: '-0.02em' }}>
          Financial Ledger & Escrow Settlement
        </h2>
        <span style={{ fontSize: '0.86rem', color: 'var(--color-text-muted)' }}>
          Live consultation settlements, 75% clinical disbursements, 25% platform margin, and refund controls.
        </span>
      </div>

      {/* Financial Overview Metrics */}
      <div className="stat-cards-grid" style={{ marginBottom: '1.4rem' }}>
        <div className="stat-card">
          <div>
            <div className="stat-card-label">Settled Gross Volume</div>
            <div className="stat-card-value" style={{ color: 'var(--color-primary)', fontVariantNumeric: 'tabular-nums' }}>
              ৳{totalGross.toLocaleString('en-BD')}
            </div>
            <div className="stat-card-sub">{counts.paid} verified settlements</div>
          </div>
          <div className="stat-card-icon-wrap icon-blue">
            <CreditCardIcon size={22} />
          </div>
        </div>

        <div className="stat-card">
          <div>
            <div className="stat-card-label">Doctor Disbursement Share</div>
            <div className="stat-card-value" style={{ color: 'var(--color-secondary)', fontVariantNumeric: 'tabular-nums' }}>
              ৳{totalDoctorShare.toLocaleString('en-BD')}
            </div>
            <div className="stat-card-sub">75% clinical revenue</div>
          </div>
          <div className="stat-card-icon-wrap icon-teal">
            <DollarSignIcon size={22} />
          </div>
        </div>

        <div className="stat-card">
          <div>
            <div className="stat-card-label">MeetDoc Platform Margin</div>
            <div className="stat-card-value" style={{ color: '#16a34a', fontVariantNumeric: 'tabular-nums' }}>
              ৳{totalPlatformCut.toLocaleString('en-BD')}
            </div>
            <div className="stat-card-sub">25% infrastructure fee</div>
          </div>
          <div className="stat-card-icon-wrap icon-green">
            <DollarSignIcon size={22} />
          </div>
        </div>

        <div className="stat-card">
          <div>
            <div className="stat-card-label">Total Refunded & Credited</div>
            <div className="stat-card-value" style={{ color: '#c2410c', fontVariantNumeric: 'tabular-nums' }}>
              ৳{totalRefunded.toLocaleString('en-BD')}
            </div>
            <div className="stat-card-sub">{counts.refunded} reversed entries</div>
          </div>
          <div className="stat-card-icon-wrap icon-amber">
            <AlertCircleIcon size={22} />
          </div>
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="dashboard-card" style={{ marginBottom: '1.25rem', padding: '0.95rem 1.15rem' }}>
        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
          <div className="input-with-icon" style={{ flex: 1, minWidth: '250px' }}>
            <SearchIcon size={17} className="input-icon" />
            <input
              type="text"
              className="search-input"
              aria-label="Search transactions"
              placeholder={
                isBn
                  ? 'রোগী, ডাক্তার, বিকাশ TrxID, Txn ID বা অ্যাপয়েন্টমেন্ট আইডি খুঁজুন...'
                  : 'Search patient, doctor, bKash TrxID, Txn ID, or Appointment ID...'
              }
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
            <select
              aria-label={isBn ? 'পেমেন্ট গেটওয়ে অনুযায়ী ফিল্টার' : 'Filter by payment gateway'}
              className="form-input"
              value={selectedGateway}
              onChange={(e) => setSelectedGateway(e.target.value)}
              style={{ width: 'auto', minWidth: '142px', padding: '7px 12px', fontSize: '0.82rem' }}
            >
              <option value="all">{isBn ? 'সব গেটওয়ে' : 'All Gateways'}</option>
              <option value="bKash">{isBn ? 'বিকাশ' : 'bKash'}</option>
              <option value="Nagad">{isBn ? 'নগদ' : 'Nagad'}</option>
              <option value="Visa/Mastercard">{isBn ? 'ভিসা / কার্ড' : 'Visa / Card'}</option>
              <option value="Demo Credit">{isBn ? 'ডেমো ক্রেডিট' : 'Demo Credit'}</option>
            </select>

            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              <button
                type="button"
                className={`filter-btn-pill ${selectedStatus === 'all' ? 'active' : ''}`}
                onClick={() => setSelectedStatus('all')}
              >
                All ({counts.all})
              </button>
              <button
                type="button"
                className={`filter-btn-pill ${selectedStatus === 'PAID' ? 'active' : ''}`}
                onClick={() => setSelectedStatus('PAID')}
              >
                Paid ({counts.paid})
              </button>
              <button
                type="button"
                className={`filter-btn-pill ${selectedStatus === 'PENDING' ? 'active' : ''}`}
                onClick={() => setSelectedStatus('PENDING')}
              >
                Pending ({counts.pending})
              </button>
              <button
                type="button"
                className={`filter-btn-pill ${selectedStatus === 'REFUNDED' ? 'active' : ''}`}
                onClick={() => setSelectedStatus('REFUNDED')}
              >
                Refunded ({counts.refunded})
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Progressive-Disclosure Ledger Table */}
      <div className="dashboard-card ledger-shell-card">
        <div className="ledger-card-topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <strong style={{ fontSize: '0.92rem', color: 'var(--color-text-title)' }}>
              Transactions ({filtered.length})
            </strong>
            {expandedTxnId && (
              <span className="ledger-event-chip" style={{ color: 'var(--color-primary)', borderColor: 'var(--color-primary-border)' }}>
                1 row expanded
              </span>
            )}
          </div>
          <span style={{ fontSize: '0.77rem', color: 'var(--color-text-muted)', fontWeight: 500 }}>
            Select any row to inspect Transaction ID, Appointment ID, and split details
          </span>
        </div>

        {filtered.length > 0 ? (
          <div className="responsive-table-wrap">
            <table className="ledger-table">
              <thead>
                <tr>
                  <th style={{ textAlign: 'left' }}>Patient & Doctor</th>
                  <th style={{ textAlign: 'left' }}>Gateway</th>
                  <th style={{ textAlign: 'left' }}>Total & Split</th>
                  <th style={{ textAlign: 'left' }}>Date & Time</th>
                  <th style={{ textAlign: 'left' }}>Status</th>
                  <th style={{ textAlign: 'right' }}>Details</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((txn) => {
                  const isExpanded = expandedTxnId === txn.id
                  const { datePart, timePart } = splitDateTime(txn.date)
                  const docPct =
                    txn.totalAmount > 0
                      ? Math.round((txn.doctorShare / txn.totalAmount) * 100)
                      : 75
                  const platPct = Math.max(0, 100 - docPct)

                  return (
                    <Fragment key={txn.id}>
                      <tr
                        className={`ledger-row ${isExpanded ? 'is-expanded' : ''}`}
                        onClick={() => toggleExpandRow(txn.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            toggleExpandRow(txn.id)
                          }
                        }}
                        tabIndex={0}
                        role="button"
                        aria-expanded={isExpanded}
                        aria-label={`Inspect transaction for ${txn.patientName} with ${txn.doctorName}, amount ৳${txn.totalAmount}`}
                      >
                        {/* 1. Patient & Doctor */}
                        <td>
                          <div className="ledger-party-cell">
                            <div className="ledger-party-avatar" aria-hidden="true">
                              {getInitials(txn.patientName)}
                            </div>
                            <div style={{ minWidth: 0 }}>
                              <div
                                style={{
                                  fontWeight: 700,
                                  fontSize: '0.9rem',
                                  color: 'var(--color-text-title)',
                                  lineHeight: 1.25,
                                }}
                              >
                                {txn.patientName}
                              </div>
                              <div
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '6px',
                                  flexWrap: 'wrap',
                                  marginTop: '3px',
                                  fontSize: '0.78rem',
                                  color: 'var(--color-text-muted)',
                                }}
                              >
                                <span>{txn.doctorName}</span>
                                <span className="ledger-event-chip">
                                  {formatEventLabel(txn.eventType)}
                                </span>
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* 2. Gateway */}
                        <td>
                          {txn.paymentMethod === 'bKash' ? (
                            <span className="ledger-gateway-pill is-bkash">
                              <BkashLogo size="sm" />
                            </span>
                          ) : (
                            <span className="ledger-gateway-pill">
                              <CreditCardIcon size={14} style={{ color: 'var(--color-text-muted)' }} />
                              <span>{txn.paymentMethod}</span>
                            </span>
                          )}
                        </td>

                        {/* 3. Total & Split */}
                        <td>
                          <div
                            style={{
                              fontWeight: 800,
                              fontSize: '0.96rem',
                              color: 'var(--color-text-title)',
                              fontVariantNumeric: 'tabular-nums',
                            }}
                          >
                            ৳{txn.totalAmount.toLocaleString('en-BD')}
                          </div>
                          <div
                            style={{
                              fontSize: '0.74rem',
                              color: 'var(--color-text-muted)',
                              fontVariantNumeric: 'tabular-nums',
                              marginTop: '2px',
                            }}
                          >
                            Doc <strong style={{ color: 'var(--color-secondary)' }}>৳{txn.doctorShare}</strong>
                            {' · '}
                            Fee <strong style={{ color: '#16a34a' }}>৳{txn.platformFee}</strong>
                          </div>
                        </td>

                        {/* 4. Date & Time */}
                        <td>
                          <div
                            style={{
                              fontWeight: 600,
                              fontSize: '0.84rem',
                              color: 'var(--color-text-body)',
                              fontVariantNumeric: 'tabular-nums',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {datePart}
                          </div>
                          {timePart && (
                            <div
                              style={{
                                fontSize: '0.74rem',
                                color: 'var(--color-text-muted)',
                                fontVariantNumeric: 'tabular-nums',
                              }}
                            >
                              {timePart}
                            </div>
                          )}
                        </td>

                        {/* 5. Status */}
                        <td>
                          <StatusBadge status={txn.status} />
                        </td>

                        {/* 6. Inspect Toggle */}
                        <td style={{ textAlign: 'right' }}>
                          <span className="ledger-inspect-btn">
                            <span>{isExpanded ? 'Hide IDs' : 'View IDs'}</span>
                            <ChevronDownIcon
                              size={14}
                              className={`ledger-chevron ${isExpanded ? 'is-open' : ''}`}
                            />
                          </span>
                        </td>
                      </tr>

                      {/* EXPANDED INSPECTOR DRAWER: Txn ID, Appointment ID, TrxID, Split & Refund Action */}
                      {isExpanded && (
                        <tr className="ledger-detail-row">
                          <td colSpan={6}>
                            <div
                              className="ledger-inspector-panel"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {/* Left: Full IDs with 1-Click Copy */}
                              <div className="ledger-id-stack">
                                <div style={{ fontSize: '0.75rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--color-text-muted)' }}>
                                  Reference Identifiers
                                </div>

                                <div className="ledger-id-item">
                                  <div style={{ minWidth: 0 }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '2px' }}>
                                      <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--color-text-muted)' }}>
                                        Transaction ID
                                      </span>
                                      {txn.customId && (
                                        <span className="ledger-event-chip">{txn.customId}</span>
                                      )}
                                    </div>
                                    <div className="ledger-id-code">{txn.id}</div>
                                  </div>
                                  <button
                                    type="button"
                                    className={`ledger-copy-btn ${copiedKey === `txn-${txn.id}` ? 'is-copied' : ''}`}
                                    onClick={(e) => void handleCopyValue(`txn-${txn.id}`, txn.id, e)}
                                  >
                                    {copiedKey === `txn-${txn.id}` ? (
                                      <>
                                        <CheckIcon size={12} />
                                        <span>Copied</span>
                                      </>
                                    ) : (
                                      <span>Copy</span>
                                    )}
                                  </button>
                                </div>

                                <div className="ledger-id-item">
                                  <div style={{ minWidth: 0 }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '2px' }}>
                                      <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--color-text-muted)' }}>
                                        Appointment ID
                                      </span>
                                      {txn.appointmentCustomId && (
                                        <span className="ledger-event-chip">{txn.appointmentCustomId}</span>
                                      )}
                                    </div>
                                    <div className="ledger-id-code">{txn.appointmentId}</div>
                                  </div>
                                  <button
                                    type="button"
                                    className={`ledger-copy-btn ${copiedKey === `apt-${txn.id}` ? 'is-copied' : ''}`}
                                    onClick={(e) =>
                                      void handleCopyValue(`apt-${txn.id}`, txn.appointmentId, e)
                                    }
                                  >
                                    {copiedKey === `apt-${txn.id}` ? (
                                      <>
                                        <CheckIcon size={12} />
                                        <span>Copied</span>
                                      </>
                                    ) : (
                                      <span>Copy</span>
                                    )}
                                  </button>
                                </div>

                                {txn.transactionReference && (
                                  <div className="ledger-id-item">
                                    <div style={{ minWidth: 0 }}>
                                      <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--color-text-muted)', marginBottom: '2px' }}>
                                        Gateway Reference (TrxID)
                                      </div>
                                      <div className="ledger-id-code">{txn.transactionReference}</div>
                                    </div>
                                    <button
                                      type="button"
                                      className={`ledger-copy-btn ${copiedKey === `ref-${txn.id}` ? 'is-copied' : ''}`}
                                      onClick={(e) =>
                                        void handleCopyValue(
                                          `ref-${txn.id}`,
                                          txn.transactionReference || '',
                                          e
                                        )
                                      }
                                    >
                                      {copiedKey === `ref-${txn.id}` ? (
                                        <>
                                          <CheckIcon size={12} />
                                          <span>Copied</span>
                                        </>
                                      ) : (
                                        <span>Copy</span>
                                      )}
                                    </button>
                                  </div>
                                )}
                              </div>

                              {/* Right: Escrow Split & Administrative Action */}
                              <div className="ledger-split-card">
                                <div>
                                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                                    <span style={{ fontSize: '0.75rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--color-text-muted)' }}>
                                      Escrow Split Breakdown
                                    </span>
                                    <span style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--color-text-title)' }}>
                                      {docPct}% / {platPct}%
                                    </span>
                                  </div>

                                  <div className="ledger-split-bar" aria-hidden="true">
                                    <div className="ledger-split-seg-doc" style={{ width: `${docPct}%` }} />
                                    <div className="ledger-split-seg-plat" style={{ width: `${platPct}%` }} />
                                  </div>

                                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', marginTop: '10px', fontSize: '0.8rem' }}>
                                    <div>
                                      <span style={{ color: 'var(--color-text-muted)', display: 'block', fontSize: '0.72rem' }}>
                                        Doctor Share
                                      </span>
                                      <strong style={{ color: 'var(--color-secondary)', fontVariantNumeric: 'tabular-nums' }}>
                                        ৳{txn.doctorShare.toLocaleString('en-BD')}
                                      </strong>
                                    </div>
                                    <div style={{ textAlign: 'right' }}>
                                      <span style={{ color: 'var(--color-text-muted)', display: 'block', fontSize: '0.72rem' }}>
                                        Platform Margin
                                      </span>
                                      <strong style={{ color: '#16a34a', fontVariantNumeric: 'tabular-nums' }}>
                                        ৳{txn.platformFee.toLocaleString('en-BD')}
                                      </strong>
                                    </div>
                                  </div>

                                  {txn.refundReason && (
                                    <div
                                      style={{
                                        marginTop: '10px',
                                        padding: '8px 10px',
                                        borderRadius: '8px',
                                        background: 'var(--color-bg-card)',
                                        border: '1px solid var(--color-border)',
                                        fontSize: '0.76rem',
                                        color: 'var(--color-text-body)',
                                      }}
                                    >
                                      <strong>Refund Note:</strong> {txn.refundReason}
                                    </div>
                                  )}
                                </div>

                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', paddingTop: '10px', borderTop: '1px solid var(--color-border)', flexWrap: 'wrap' }}>
                                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '0.75rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>
                                    <ShieldCheckIcon size={14} className="text-teal" />
                                    <span>
                                      {txn.status === 'PAID'
                                        ? 'Verified settlement'
                                        : txn.status === 'PENDING'
                                        ? 'Awaiting gateway confirmation'
                                        : 'Ledger closed'}
                                    </span>
                                  </span>

                                  {txn.status === 'PAID' && (
                                    <button
                                      type="button"
                                      className="btn btn-secondary"
                                      style={{ minHeight: '38px', padding: '6px 14px', fontSize: '0.8rem' }}
                                      onClick={() => {
                                        setRefundFeedback(null)
                                        setReviewingTxn(txn)
                                      }}
                                    >
                                      Review Refund
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-state-box" style={{ padding: '3rem 1.5rem' }}>
            <FileTextIcon size={38} className="empty-state-icon" />
            <h3 style={{ fontSize: '1.05rem', color: 'var(--color-text-title)', margin: '6px 0 4px' }}>
              No matching ledger entries
            </h3>
            <p style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)', marginBottom: '14px' }}>
              No transactions match your current search or filter selection.
            </p>
            <button type="button" className="btn btn-secondary" onClick={resetFilters}>
              Reset Filters
            </button>
          </div>
        )}
      </div>

      {/* Refund Review & Authorization Modal */}
      {reviewingTxn && (
        <div
          className="modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="refund-review-title"
          onClick={() => {
            if (!isSubmittingRefund) setReviewingTxn(null)
          }}
        >
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '520px' }}>
            <div className="modal-header">
              <div>
                <h3 id="refund-review-title" className="modal-title">
                  Authorize Ledger Refund
                </h3>
                <span style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)' }}>
                  {formatDisplayId(reviewingTxn.customId, reviewingTxn.id, 'Transaction')} • {reviewingTxn.patientName}
                </span>
              </div>
              <button
                type="button"
                className="btn btn-ghost"
                style={{ padding: '6px' }}
                aria-label="Close refund dialog"
                onClick={() => setReviewingTxn(null)}
              >
                <CloseIcon size={20} />
              </button>
            </div>

            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div
                className="responsive-modal-grid"
                style={{
                  backgroundColor: 'var(--color-bg-card-alt)',
                  border: '1px solid var(--color-border)',
                  padding: '13px 15px',
                  borderRadius: '12px',
                  fontSize: '0.84rem',
                }}
              >
                <div>
                  <span style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', display: 'block' }}>Patient</span>
                  <strong>{reviewingTxn.patientName}</strong>
                </div>
                <div>
                  <span style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', display: 'block' }}>Doctor</span>
                  <strong>{reviewingTxn.doctorName}</strong>
                </div>
                <div>
                  <span style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', display: 'block' }}>Refund Amount</span>
                  <strong style={{ fontVariantNumeric: 'tabular-nums' }}>
                    ৳{reviewingTxn.totalAmount.toLocaleString('en-BD')}
                  </strong>
                </div>
                <div>
                  <span style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', display: 'block' }}>Gateway</span>
                  <strong>{reviewingTxn.paymentMethod}</strong>
                </div>
              </div>

              <div>
                <label
                  htmlFor="admin-refund-reason"
                  className="form-label"
                  style={{ fontWeight: 700, fontSize: '0.84rem' }}
                >
                  Administrative Refund Reason
                </label>
                <input
                  id="admin-refund-reason"
                  type="text"
                  className="form-input"
                  value={refundReason}
                  onChange={(e) => setRefundReason(e.target.value)}
                />
              </div>

              <div
                style={{
                  padding: '10px 12px',
                  backgroundColor: '#fef3c7',
                  border: '1px solid #fde68a',
                  borderRadius: '10px',
                  color: '#92400e',
                  fontSize: '0.8rem',
                  lineHeight: 1.45,
                }}
              >
                Authorizing this refund updates the ledger status to <strong>REFUNDED</strong> in Supabase and notifies the patient automatically.
              </div>

              {refundFeedback && (
                <div
                  role="alert"
                  style={{
                    padding: '10px 12px',
                    backgroundColor: refundFeedback.kind === 'success' ? '#dcfce7' : '#fee2e2',
                    border: `1px solid ${refundFeedback.kind === 'success' ? '#86efac' : '#fca5a5'}`,
                    borderRadius: '10px',
                    color: refundFeedback.kind === 'success' ? '#166534' : '#991b1b',
                    fontSize: '0.84rem',
                  }}
                >
                  {refundFeedback.text}
                </div>
              )}
            </div>

            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                disabled={isSubmittingRefund}
                onClick={() => setReviewingTxn(null)}
                style={{ minHeight: '42px' }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={isSubmittingRefund}
                onClick={() => void handleApproveRefund()}
                style={{ backgroundColor: '#c2410c', borderColor: '#c2410c', minHeight: '42px' }}
              >
                {isSubmittingRefund
                  ? 'Processing Refund...'
                  : `Authorize Refund (৳${reviewingTxn.totalAmount.toLocaleString('en-BD')})`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
