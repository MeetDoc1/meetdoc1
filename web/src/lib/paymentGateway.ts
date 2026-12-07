import type { DbPaymentMethod } from '../types/database'

export interface PaymentInitiationRequest {
  amount: number
  currency: string
  method: DbPaymentMethod
  customerPhone?: string
  description: string
}

export interface PaymentInitiationResult {
  gatewayConfigured: boolean
  status: 'PAID' | 'PENDING'
  transactionReference: string | null
  notice: string
}

export interface BkashGatewayStatus {
  provider: 'bKash'
  configured: boolean
  settlementConfigured: boolean
  mode: 'sandbox' | 'live'
}

export type BkashPaymentPurpose = 'ALL' | 'RESCHEDULING_FEE'

export interface BkashCreateSessionRequest {
  appointmentId: string
  customId?: string
  amount: number
  payerReference?: string
  callbackOrigin?: string
  paymentPurpose?: BkashPaymentPurpose
}

export interface BkashCreateSessionResult {
  paymentID: string
  bkashURL: string
  amount: string
  currency: string
  merchantInvoiceNumber: string
  mode: 'sandbox' | 'live'
  paymentPurpose?: BkashPaymentPurpose
}

export interface BkashExecuteResult {
  success: boolean
  status: 'PAID'
  paymentID: string
  trxID: string
  amount?: string
  currency?: string
  merchantInvoiceNumber?: string | null
  paymentPurpose?: BkashPaymentPurpose
  settled: boolean
  settlementNotice?: string | null
}

/**
 * Payment gateway configuration check.
 * Real payments require a server-side gateway integration (e.g., bKash Tokenized Checkout PGW)
 * that verifies execution/webhooks before marking payments PAID.
 */
const configuredGateway = import.meta.env.VITE_PAYMENT_GATEWAY_URL as string | undefined

export const isPaymentGatewayConfigured = Boolean(
  configuredGateway &&
    configuredGateway.trim().length > 0 &&
    !configuredGateway.includes('placeholder')
)

export function getBkashApiBaseUrl(): string {
  if (isPaymentGatewayConfigured && configuredGateway) {
    return configuredGateway.trim().replace(/\/+$/, '')
  }
  return '/api/bkash'
}

export async function fetchBkashStatus(): Promise<BkashGatewayStatus> {
  try {
    const res = await fetch(`${getBkashApiBaseUrl()}/status`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    })
    if (!res.ok) {
      return { provider: 'bKash', configured: false, settlementConfigured: false, mode: 'sandbox' }
    }
    const data = (await res.json()) as Partial<BkashGatewayStatus>
    return {
      provider: 'bKash',
      configured: Boolean(data.configured),
      settlementConfigured: Boolean(data.settlementConfigured),
      mode: data.mode === 'live' ? 'live' : 'sandbox',
    }
  } catch {
    return { provider: 'bKash', configured: false, settlementConfigured: false, mode: 'sandbox' }
  }
}

export interface BkashPopupResultMessage {
  type: 'meetdoc:bkash-result'
  status: 'success' | 'cancelled' | 'error'
  appointmentId?: string
  customId?: string
  paymentPurpose?: BkashPaymentPurpose
  trxID?: string
  amount?: string
  message?: string
  timestamp: number
}

export const BKASH_BROADCAST_CHANNEL = 'meetdoc-bkash'
export const BKASH_STORAGE_RESULT_KEY = 'meetdoc_bkash_last_result'

/**
 * Opens a centered bKash checkout popup window synchronously inside a click handler
 * so browsers do not treat it as an unprompted blocked popup.
 */
export function openBkashCheckoutWindow(initialTitle = 'Connecting to bKash Checkout...'): Window | null {
  if (typeof window === 'undefined' || typeof window.open !== 'function') {
    return null
  }
  const width = Math.min(540, Math.max(380, window.outerWidth - 40))
  const height = Math.min(760, Math.max(580, window.outerHeight - 60))
  const left = Math.round(window.screenX + Math.max(0, (window.outerWidth - width) / 2))
  const top = Math.round(window.screenY + Math.max(0, (window.outerHeight - height) / 2))

  const popup = window.open(
    'about:blank',
    'meetdoc_bkash_checkout',
    `popup=yes,width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=yes`
  )

  if (popup) {
    try {
      popup.document.title = initialTitle
      popup.document.body.innerHTML =
        '<div style="font-family:system-ui,-apple-system,sans-serif;display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:90vh;margin:0;background:#fff5f9;color:#1e293b;text-align:center;padding:24px;">' +
        '<div style="width:46px;height:46px;border-radius:14px;background:#e2136e;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:20px;margin-bottom:14px;">b</div>' +
        '<h2 style="margin:0 0 6px;font-size:18px;color:#0f172a;">Connecting to bKash Gateway...</h2>' +
        '<p style="margin:0;font-size:13px;color:#64748b;max-width:300px;line-height:1.5;">Preparing secure Tokenized Checkout. Please do not close this popup window.</p>' +
        '</div>'
    } catch {
      // Cross-origin document write ignored
    }
  }
  return popup
}

export function publishBkashResultToOpener(payload: Omit<BkashPopupResultMessage, 'type' | 'timestamp'>): void {
  const fullPayload: BkashPopupResultMessage = {
    type: 'meetdoc:bkash-result',
    ...payload,
    timestamp: Date.now(),
  }

  try {
    if (window.opener && !window.opener.closed) {
      window.opener.postMessage(fullPayload, window.location.origin)
    }
  } catch {
    // Opener cross-origin restricted
  }

  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(BKASH_BROADCAST_CHANNEL)
      ch.postMessage(fullPayload)
      ch.close()
    }
  } catch {
    // BroadcastChannel unavailable
  }

  try {
    window.localStorage.setItem(BKASH_STORAGE_RESULT_KEY, JSON.stringify(fullPayload))
  } catch {
    // localStorage unavailable
  }
}

export function subscribeToBkashPopupResults(
  onResult: (payload: BkashPopupResultMessage) => void
): () => void {
  const handleWindowMessage = (e: MessageEvent) => {
    if (e.origin !== window.location.origin) return
    const data = e.data as Partial<BkashPopupResultMessage> | null
    if (data?.type === 'meetdoc:bkash-result' && data.status) {
      onResult(data as BkashPopupResultMessage)
    }
  }

  const handleStorage = (e: StorageEvent) => {
    if (e.key !== BKASH_STORAGE_RESULT_KEY || !e.newValue) return
    try {
      const parsed = JSON.parse(e.newValue) as Partial<BkashPopupResultMessage>
      if (parsed?.type === 'meetdoc:bkash-result' && parsed.status) {
        onResult(parsed as BkashPopupResultMessage)
      }
    } catch {
      // Ignore malformed JSON
    }
  }

  window.addEventListener('message', handleWindowMessage)
  window.addEventListener('storage', handleStorage)

  let channel: BroadcastChannel | null = null
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(BKASH_BROADCAST_CHANNEL)
      channel.onmessage = (e: MessageEvent) => {
        const data = e.data as Partial<BkashPopupResultMessage> | null
        if (data?.type === 'meetdoc:bkash-result' && data.status) {
          onResult(data as BkashPopupResultMessage)
        }
      }
    }
  } catch {
    channel = null
  }

  return () => {
    window.removeEventListener('message', handleWindowMessage)
    window.removeEventListener('storage', handleStorage)
    channel?.close()
  }
}

export async function createBkashPaymentSession(
  req: BkashCreateSessionRequest
): Promise<BkashCreateSessionResult> {
  const res = await fetch(`${getBkashApiBaseUrl()}/create`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      appointmentId: req.appointmentId,
      customId: req.customId,
      amount: req.amount,
      payerReference: req.payerReference,
      callbackOrigin: req.callbackOrigin || window.location.origin,
      paymentPurpose: req.paymentPurpose || 'ALL',
      source: 'web',
    }),
  })

  const data = (await res.json().catch(() => ({}))) as Partial<BkashCreateSessionResult> & {
    error?: string
  }

  if (!res.ok || !data.bkashURL || !data.paymentID) {
    throw new Error(data.error || `Failed to initialize bKash checkout (HTTP ${res.status}).`)
  }

  return {
    paymentID: data.paymentID,
    bkashURL: data.bkashURL,
    amount: data.amount || String(req.amount),
    currency: data.currency || 'BDT',
    merchantInvoiceNumber: data.merchantInvoiceNumber || req.customId || req.appointmentId,
    mode: data.mode === 'live' ? 'live' : 'sandbox',
  }
}

export async function executeBkashPaymentSession(params: {
  paymentID: string
  appointmentId?: string
  paymentPurpose?: BkashPaymentPurpose
}): Promise<BkashExecuteResult> {
  const res = await fetch(`${getBkashApiBaseUrl()}/execute`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(params),
  })

  const data = (await res.json().catch(() => ({}))) as Partial<BkashExecuteResult> & {
    error?: string
  }

  if (!res.ok || !data.success || !data.trxID) {
    throw new Error(data.error || `bKash payment execution failed (HTTP ${res.status}).`)
  }

  return {
    success: true,
    status: 'PAID',
    paymentID: data.paymentID || params.paymentID,
    trxID: data.trxID,
    amount: data.amount,
    currency: data.currency || 'BDT',
    merchantInvoiceNumber: data.merchantInvoiceNumber ?? null,
    settled: Boolean(data.settled),
    settlementNotice: data.settlementNotice ?? null,
  }
}

/**
 * Honest payment gateway interface:
 * - Never pretends a real bKash/Nagad/card charge succeeded when no gateway is configured.
 * - For bKash Tokenized Checkout, slots are reserved first with payment_status = 'PENDING',
 *   then marked 'PAID' only after server-side /api/bkash/execute verifies trxID with bKash.
 */
export async function initiatePayment(
  req: PaymentInitiationRequest
): Promise<PaymentInitiationResult> {
  if (req.method === 'bKash') {
    return {
      gatewayConfigured: isPaymentGatewayConfigured,
      status: 'PENDING',
      transactionReference: null,
      notice:
        'Your slot has been reserved with payment status PENDING until bKash Tokenized Checkout confirms your transaction.',
    }
  }

  if (!isPaymentGatewayConfigured || !configuredGateway) {
    return {
      gatewayConfigured: false,
      status: 'PENDING',
      transactionReference: null,
      notice:
        `No live ${req.method} payment gateway is configured yet. ` +
        `Your slot has been reserved in Supabase with payment status PENDING until a payment gateway webhook confirms settlement.`,
    }
  }

  const response = await fetch(`${configuredGateway.replace(/\/$/, '')}/initiate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(req),
  })

  if (!response.ok) {
    throw new Error(`Payment gateway returned HTTP ${response.status}`)
  }

  const payload = (await response.json()) as {
    status?: 'PAID' | 'PENDING'
    transaction_reference?: string | null
    message?: string
  }

  return {
    gatewayConfigured: true,
    status: payload.status === 'PAID' && payload.transaction_reference ? 'PAID' : 'PENDING',
    transactionReference: payload.transaction_reference ?? null,
    notice: payload.message ?? 'Payment session initialized with configured payment gateway.',
  }
}
