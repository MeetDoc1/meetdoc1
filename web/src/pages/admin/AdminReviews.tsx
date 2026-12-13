import { useState } from 'react'
import {
  StarIcon,
  CloseIcon,
} from '../../components/Icons'
import { useApp } from '../../context/AppContext'
import { formatDisplayId } from '../../utils/displayId'
import type { DisputeItem } from '../../types/models'

export const AdminReviews = () => {
  const { reviews, disputes, appointments = [], moderateReview, resolveDispute } = useApp()

  const [activeTab, setActiveTab] = useState<'reviews' | 'disputes'>('reviews')
  const [selectedDispute, setSelectedDispute] = useState<DisputeItem | null>(null)
  const [resolutionNotes, setResolutionNotes] = useState('Reviewed consultation log. Clarification provided to patient.')
  const [grantRefund, setGrantRefund] = useState(false)
  const [disputeSuccessNotice, setDisputeSuccessNotice] = useState<string | null>(null)

  const handleResolveDispute = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedDispute) return
    const res = await resolveDispute(selectedDispute.id, resolutionNotes, grantRefund)
    if (!res.success) {
      setDisputeSuccessNotice(`Error: ${res.error || 'Failed to resolve dispute.'}`)
      return
    }
    setDisputeSuccessNotice(`Dispute ${selectedDispute.customId || selectedDispute.id} resolved in Supabase.`)
    setTimeout(() => {
      setSelectedDispute(null)
      setDisputeSuccessNotice(null)
    }, 1500)
  }

  return (
    <div>
      {/* Header */}
      <div style={{ marginBottom: '1.5rem' }}>
        <h2 style={{ fontSize: '1.4rem', fontWeight: 700, margin: 0, color: 'var(--color-text-title)' }}>
          Review Moderation & Patient Disputes
        </h2>
        <span style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)' }}>
          Moderate public feedback, investigate clinical quality complaints, and manage dispute resolution.
        </span>
      </div>

      {/* Tabs */}
      <div className="dashboard-card" style={{ marginBottom: '1.5rem', padding: '1rem' }}>
        <div className="tabs-nav-bar" style={{ margin: 0, border: 'none' }}>
          <button
            type="button"
            className={`tab-btn ${activeTab === 'reviews' ? 'active' : ''}`}
            onClick={() => setActiveTab('reviews')}
          >
            <span>Patient Reviews ({reviews.length})</span>
          </button>
          <button
            type="button"
            className={`tab-btn ${activeTab === 'disputes' ? 'active' : ''}`}
            onClick={() => setActiveTab('disputes')}
          >
            <span>Clinical Quality Disputes ({disputes.length})</span>
          </button>
        </div>
      </div>

      {/* TAB 1: REVIEWS MODERATION */}
      {activeTab === 'reviews' && (
        <div className="dashboard-card">
          <div className="responsive-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Patient</th>
                  <th>Doctor</th>
                  <th>Rating</th>
                  <th>Review Comment</th>
                  <th>Date</th>
                  <th>Moderation Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {reviews.map((rev) => (
                  <tr key={rev.id}>
                    <td><strong>{formatDisplayId(rev.customId, rev.id, 'Review')}</strong></td>
                    <td>{rev.patientName}</td>
                    <td>{rev.doctorName}</td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '3px' }}>
                        <StarIcon size={14} className="star-gold" />
                        <strong>{rev.rating}</strong>
                      </div>
                    </td>
                    <td style={{ maxWidth: '300px', fontSize: '0.82rem' }}>
                      "{rev.comment}"
                    </td>
                    <td>{rev.date}</td>
                    <td>
                      <span
                        style={{
                          fontSize: '0.72rem',
                          padding: '3px 8px',
                          borderRadius: '9999px',
                          fontWeight: 700,
                          backgroundColor:
                            rev.status === 'visible'
                              ? '#dcfce7'
                              : rev.status === 'hidden'
                              ? '#fee2e2'
                              : '#fef3c7',
                          color:
                            rev.status === 'visible'
                              ? '#166534'
                              : rev.status === 'hidden'
                              ? '#991b1b'
                              : '#92400e',
                        }}
                      >
                        {rev.status.toUpperCase()}
                      </span>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: '4px' }}>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => moderateReview(rev.id, 'visible')}
                          style={{ padding: '2px 6px', fontSize: '0.72rem' }}
                          title="Make visible publicly"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost"
                          onClick={() => moderateReview(rev.id, 'hidden')}
                          style={{ padding: '2px 6px', fontSize: '0.72rem', color: 'var(--color-rose)' }}
                          title="Hide from public"
                        >
                          Hide
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost"
                          onClick={() => moderateReview(rev.id, 'under_review')}
                          style={{ padding: '2px 6px', fontSize: '0.72rem' }}
                          title="Flag for audit"
                        >
                          Flag
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: DISPUTES LIST */}
      {activeTab === 'disputes' && (
        <div className="dashboard-card">
          <div className="responsive-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Dispute ID</th>
                  <th>Appointment</th>
                  <th>Patient</th>
                  <th>Doctor</th>
                  <th>Issue Complaint</th>
                  <th>Created At</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {disputes.map((dsp) => {
                  const aptCustomId =
                    dsp.appointmentCustomId ||
                    appointments.find((a) => a.id === dsp.appointmentId)?.customId
                  return (
                  <tr key={dsp.id}>
                    <td><strong>{formatDisplayId(dsp.customId, dsp.id, 'Dispute')}</strong></td>
                    <td>{formatDisplayId(aptCustomId, dsp.appointmentId, 'Appointment')}</td>
                    <td>{dsp.patientName}</td>
                    <td>{dsp.doctorName}</td>
                    <td style={{ maxWidth: '320px', fontSize: '0.82rem' }}>
                      {dsp.reason}
                    </td>
                    <td>{dsp.createdAt}</td>
                    <td>
                      <span
                        style={{
                          fontSize: '0.72rem',
                          padding: '3px 8px',
                          borderRadius: '9999px',
                          fontWeight: 700,
                          backgroundColor: dsp.status === 'RESOLVED' ? '#dcfce7' : '#fef3c7',
                          color: dsp.status === 'RESOLVED' ? '#166534' : '#92400e',
                        }}
                      >
                        {dsp.status}
                      </span>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => setSelectedDispute(dsp)}
                        style={{ padding: '4px 8px', fontSize: '0.75rem' }}
                      >
                        Investigate
                      </button>
                    </td>
                  </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Dispute Resolution Modal */}
      {selectedDispute && (
        <div className="modal-overlay" onClick={() => setSelectedDispute(null)}>
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">
                Dispute Investigation — {formatDisplayId(selectedDispute.customId, selectedDispute.id, 'Dispute')}
              </h3>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setSelectedDispute(null)}
              >
                <CloseIcon size={20} />
              </button>
            </div>

            <form onSubmit={handleResolveDispute}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <div style={{ backgroundColor: 'var(--color-bg-card-alt)', padding: '12px', borderRadius: '8px', fontSize: '0.85rem' }}>
                  <div>Patient: <strong>{selectedDispute.patientName}</strong></div>
                  <div>Doctor: <strong>{selectedDispute.doctorName}</strong></div>
                  <div>
                    Appointment Reference:{' '}
                    <strong>
                      {formatDisplayId(
                        selectedDispute.appointmentCustomId ||
                          appointments.find((a) => a.id === selectedDispute.appointmentId)?.customId,
                        selectedDispute.appointmentId,
                        'Appointment'
                      )}
                    </strong>
                  </div>
                  <div style={{ marginTop: '6px' }}><strong>Complaint:</strong> {selectedDispute.reason}</div>
                </div>

                <div>
                  <label className="form-label" style={{ fontWeight: 600 }}>Administrative Resolution Findings:</label>
                  <textarea
                    className="form-input"
                    rows={3}
                    value={resolutionNotes}
                    onChange={(e) => setResolutionNotes(e.target.value)}
                  />
                </div>

                <div>
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={grantRefund}
                      onChange={(e) => setGrantRefund(e.target.checked)}
                    />
                    <span>Authorize patient wallet credit / compensation refund</span>
                  </label>
                </div>

                {disputeSuccessNotice && (
                  <div style={{ padding: '10px', backgroundColor: '#dcfce7', borderRadius: '8px', color: '#166534', fontSize: '0.85rem' }}>
                    ✓ {disputeSuccessNotice}
                  </div>
                )}
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setSelectedDispute(null)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Finalize Dispute Resolution
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
