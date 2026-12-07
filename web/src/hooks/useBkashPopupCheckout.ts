import { useState, useRef, useEffect, useCallback } from 'react'
import {
  createBkashPaymentSession,
  openBkashCheckoutWindow,
  subscribeToBkashPopupResults,
  type BkashPaymentPurpose,
} from '../lib/paymentGateway'
import type { BkashPopupSessionState } from '../components/common/BkashPopupCheckoutModal'

interface StartPopupCheckoutParams {
  appointmentId: string
  customId?: string
  doctorName: string
  amount: number
  paymentPurpose: BkashPaymentPurpose
  payerReference?: string
  /** Pre-opened popup window handle created synchronously in the click handler */
  preopenedWindow?: Window | null
}

interface UseBkashPopupCheckoutOptions {
  refreshAllData: () => Promise<void>
  onSettled?: (appointmentId: string, purpose: BkashPaymentPurpose) => void
  onCancelledOrError?: (
    kind: 'cancelled' | 'error',
    appointmentId: string,
    message: string
  ) => void
}

export function useBkashPopupCheckout({
  refreshAllData,
  onSettled,
  onCancelledOrError,
}: UseBkashPopupCheckoutOptions) {
  const [popupSession, setPopupSession] = useState<BkashPopupSessionState | null>(null)
  const popupWindowRef = useRef<Window | null>(null)
  const lastParamsRef = useRef<StartPopupCheckoutParams | null>(null)

  const closePopupWindow = useCallback(() => {
    try {
      if (popupWindowRef.current && !popupWindowRef.current.closed) {
        popupWindowRef.current.close()
      }
    } catch {
      // Ignore cross-origin window close errors
    }
    popupWindowRef.current = null
  }, [])

  // Subscribe to postMessage / BroadcastChannel / localStorage results from BkashCallbackPage
  useEffect(() => {
    if (!popupSession || popupSession.phase !== 'waiting') return

    const unsubscribe = subscribeToBkashPopupResults((msg) => {
      if (msg.appointmentId && msg.appointmentId !== popupSession.appointmentId) {
        return
      }
      if (msg.status === 'success') {
        closePopupWindow()
        void refreshAllData()
        setPopupSession({
          phase: 'success',
          appointmentId: popupSession.appointmentId,
          customId: msg.customId || popupSession.customId,
          doctorName: popupSession.doctorName,
          amount: popupSession.amount,
          trxID: msg.trxID,
          purpose: popupSession.purpose,
        })
        onSettled?.(popupSession.appointmentId, popupSession.purpose)
      } else {
        closePopupWindow()
        const holdMsg =
          msg.message ||
          (msg.status === 'cancelled'
            ? 'bKash checkout was cancelled. Your appointment stays held in Overview & My Appointments for 30 minutes.'
            : 'Payment encountered an error. Your appointment stays held in Overview & My Appointments for 30 minutes.')
        void refreshAllData()
        setPopupSession({
          phase: msg.status,
          appointmentId: popupSession.appointmentId,
          customId: popupSession.customId,
          doctorName: popupSession.doctorName,
          amount: popupSession.amount,
          purpose: popupSession.purpose,
          message: holdMsg,
        })
        onCancelledOrError?.(msg.status, popupSession.appointmentId, holdMsg)
      }
    })

    return unsubscribe
  }, [popupSession, refreshAllData, onSettled, onCancelledOrError, closePopupWindow])

  // Detect if user manually closed the popup window before finishing
  useEffect(() => {
    if (!popupSession || popupSession.phase !== 'waiting' || !popupWindowRef.current) return

    const timer = window.setInterval(() => {
      const win = popupWindowRef.current
      if (!win) return
      if (win.closed) {
        popupWindowRef.current = null
        window.clearInterval(timer)
        const cancelMsg =
          'bKash popup window was closed before completing payment. Your slot stays held in Patient Overview & My Appointments for 30 minutes.'
        void refreshAllData()
        setPopupSession((cur) => {
          if (!cur || cur.phase !== 'waiting') return cur
          return {
            phase: 'cancelled',
            appointmentId: cur.appointmentId,
            customId: cur.customId,
            doctorName: cur.doctorName,
            amount: cur.amount,
            purpose: cur.purpose,
            message: cancelMsg,
          }
        })
        onCancelledOrError?.('cancelled', popupSession.appointmentId, cancelMsg)
      }
    }, 500)

    return () => window.clearInterval(timer)
  }, [popupSession, refreshAllData, onCancelledOrError])

  const startPopupCheckout = useCallback(
    async (params: StartPopupCheckoutParams): Promise<{ launched: boolean; error?: string }> => {
      lastParamsRef.current = params
      const popupWin = params.preopenedWindow ?? openBkashCheckoutWindow()
      popupWindowRef.current = popupWin

      try {
        const checkout = await createBkashPaymentSession({
          appointmentId: params.appointmentId,
          customId: params.customId,
          amount: params.amount,
          paymentPurpose: params.paymentPurpose,
          payerReference: params.payerReference,
          callbackOrigin: window.location.origin,
        })

        let popupBlocked = false
        if (popupWin && !popupWin.closed) {
          popupWin.location.href = checkout.bkashURL
          popupWin.focus()
        } else {
          popupBlocked = true
        }

        setPopupSession({
          phase: 'waiting',
          appointmentId: params.appointmentId,
          customId: params.customId,
          doctorName: params.doctorName,
          amount: Number(checkout.amount) || params.amount,
          purpose: params.paymentPurpose,
          bkashURL: checkout.bkashURL,
          popupBlocked,
        })
        return { launched: true }
      } catch (err) {
        closePopupWindow()
        const msg =
          err instanceof Error
            ? err.message
            : 'Unable to open bKash checkout right now.'
        onCancelledOrError?.('error', params.appointmentId, msg)
        return { launched: false, error: msg }
      }
    },
    [closePopupWindow, onCancelledOrError]
  )

  const focusOrReopenPopup = useCallback(() => {
    if (!popupSession || popupSession.phase !== 'waiting') return
    if (popupWindowRef.current && !popupWindowRef.current.closed) {
      popupWindowRef.current.focus()
      return
    }
    const reopened = openBkashCheckoutWindow()
    if (reopened) {
      reopened.location.href = popupSession.bkashURL
      reopened.focus()
      popupWindowRef.current = reopened
      setPopupSession((prev) =>
        prev && prev.phase === 'waiting' ? { ...prev, popupBlocked: false } : prev
      )
    } else {
      window.location.assign(popupSession.bkashURL)
    }
  }, [popupSession])

  const retryNewCheckout = useCallback(() => {
    if (!lastParamsRef.current) return
    const syncWin = openBkashCheckoutWindow()
    void startPopupCheckout({ ...lastParamsRef.current, preopenedWindow: syncWin })
  }, [startPopupCheckout])

  const dismissPopupSession = useCallback(() => {
    closePopupWindow()
    setPopupSession(null)
  }, [closePopupWindow])

  return {
    popupSession,
    setPopupSession,
    startPopupCheckout,
    focusOrReopenPopup,
    retryNewCheckout,
    dismissPopupSession,
  }
}
