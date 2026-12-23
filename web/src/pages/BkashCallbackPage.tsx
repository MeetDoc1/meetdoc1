import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CheckCircleIcon, AlertCircleIcon, ClockIcon, ArrowRightIcon } from '../components/Icons'
import { executeBkashPaymentSession } from '../lib/paymentGateway'
import { useApp } from '../context/AppContext'

type CallbackViewState =
  | { kind: 'verifying' }
  | {
      kind: 'success'
      trxID: string
      amount?: string
      customId?: string
      settled: boolean
      settlementNotice?: string | null
    }
  | { kind: 'cancelled'; customId?: string; message: string }
  | { kind: 'error'; customId?: string; message: string }

export const BkashCallbackPage = () => {
  const [searchParams] = useSearchParams()
  const { refreshAllData } = useApp()
  const executedRef = useRef(false)

  const paymentID = searchParams.get('paymentID') || ''
  const status = (searchParams.get('status') || '').toLowerCase()
  const appointmentId = searchParams.get('appointmentId') || ''
  const customId = searchParams.get('customId') || undefined
  const existingTrxId = searchParams.get('trxID') || ''
  const queryMessage = searchParams.get('message') || ''

  const [viewState, setViewState] = useState<CallbackViewState>(() => {
    if (existingTrxId && status === 'success') {
      return { kind: 'success', trxID: existingTrxId, customId, settled: true }
    }
    if (status === 'cancel' || status === 'cancelled') {
      return {
        kind: 'cancelled',
        customId,
        message: 'You cancelled the bKash checkout. Your appointment slot remains reserved with payment status PENDING.',
      }
    }
    if (status === 'failure' || status === 'failed') {
      return {
        kind: 'error',
        customId,
        message:
          queryMessage ||
          'bKash could not authorize the payment. Your appointment slot remains reserved with payment status PENDING.',
      }
    }
    if (!paymentID) {
      return {
        kind: 'error',
        customId,
        message: 'Missing bKash paymentID in callback URL.',
      }
    }
    return { kind: 'verifying' }
  })

  useEffect(() => {
    if (viewState.kind !== 'verifying' || executedRef.current) return
    executedRef.current = true

    void (async () => {
      try {
        const res = await executeBkashPaymentSession({
          paymentID,
          appointmentId: appointmentId || undefined,
        })
        await refreshAllData()
        setViewState({
          kind: 'success',
          trxID: res.trxID,
          amount: res.amount,
          customId: customId || res.merchantInvoiceNumber || undefined,
          settled: res.settled,
          settlementNotice: res.settlementNotice,
        })
      } catch (err) {
        setViewState({
          kind: 'error',
          customId,
          message:
            err instanceof Error
              ? err.message
              : 'Unable to verify bKash payment execution. Please check your appointments.',
        })
      }
    })()
  }, [appointmentId, customId, paymentID, refreshAllData, viewState.kind])

  return (
    <div className="auth-page-wrapper">
      <div className="container auth-container">
        <div className="auth-card" style={{ maxWidth: '500px', padding: '32px 26px', textAlign: 'center' }}>
          {viewState.kind === 'verifying' && (
            <>
              <div className="auth-modal-icon-wrap" style={{ background: '#fdf2f8', color: '#be185d' }}>
                <ClockIcon size={26} />
              </div>
              <h1 className="auth-heading">Verifying bKash Payment...</h1>
              <p className="auth-subheading" style={{ marginTop: '8px' }}>
                Confirming your transaction with bKash and updating your MeetDoc appointment ledger. Please do not close this tab.
              </p>
            </>
          )}

          {viewState.kind === 'success' && (
            <>
              <div className="auth-modal-icon-wrap" style={{ background: '#dcfce7', color: '#15803d' }}>
                <CheckCircleIcon size={28} />
              </div>
              <h1 className="auth-heading">bKash Payment Confirmed</h1>
              <p className="auth-subheading" style={{ marginTop: '8px', marginBottom: '18px' }}>
                Your consultation payment has been verified by bKash.
              </p>
              <div
                style={{
                  textAlign: 'left',
                  background: 'var(--color-bg-page)',
                  border: '1px solid var(--color-border)',
                  borderRadius: '14px',
                  padding: '14px 16px',
                  marginBottom: '20px',
                  fontSize: '0.88rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px',
                }}
              >
                <div>
                  <strong>bKash TrxID:</strong> <code>{viewState.trxID}</code>
                </div>
                {viewState.customId && (
                  <div>
                    <strong>Appointment Ref:</strong> {viewState.customId}
                  </div>
                )}
                {viewState.amount && (
                  <div>
                    <strong>Amount Paid:</strong> ৳{viewState.amount} BDT
                  </div>
                )}
                <div>
                  <strong>Ledger Status:</strong>{' '}
                  {viewState.settled ? 'PAID (Verified in Supabase)' : 'Verified with bKash (Pending server settlement)'}
                </div>
                {!viewState.settled && viewState.settlementNotice && (
                  <div style={{ color: '#92400e', fontSize: '0.8rem', marginTop: '4px' }}>
                    {viewState.settlementNotice}
                  </div>
                )}
              </div>
              <Link to="/patient/appointments" className="btn btn-primary w-full">
                <span>View My Appointments</span>
                <ArrowRightIcon size={16} />
              </Link>
            </>
          )}

          {(viewState.kind === 'cancelled' || viewState.kind === 'error') && (
            <>
              <div className="auth-modal-icon-wrap" style={{ background: '#fee2e2', color: '#b91c1c' }}>
                <AlertCircleIcon size={28} />
              </div>
              <h1 className="auth-heading">
                {viewState.kind === 'cancelled' ? 'bKash Payment Cancelled' : 'Payment Verification Issue'}
              </h1>
              <p className="auth-subheading" style={{ marginTop: '8px', marginBottom: '20px' }}>
                {viewState.message}
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <Link to="/patient/appointments" className="btn btn-primary w-full">
                  <span>Go to My Appointments</span>
                  <ArrowRightIcon size={16} />
                </Link>
                <Link to="/doctors" className="btn btn-secondary w-full">
                  <span>Browse Doctors</span>
                </Link>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
