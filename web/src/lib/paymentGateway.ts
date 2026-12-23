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

/**
 * Payment gateway configuration check.
 * Real payments require a server-side gateway integration (e.g., SSLCommerz, bKash PGW, Nagad PGW, or Stripe)
 * that verifies webhooks before marking payments PAID.
 */
const configuredGateway = import.meta.env.VITE_PAYMENT_GATEWAY_URL as string | undefined

export const isPaymentGatewayConfigured = Boolean(
  configuredGateway &&
    configuredGateway.trim().length > 0 &&
    !configuredGateway.includes('placeholder')
)

/**
 * Honest payment gateway interface:
 * - Never pretends a real bKash/Nagad/card charge succeeded when no gateway is configured.
 * - When unconfigured, records the appointment reservation with payment_status = 'PENDING'
 *   so the database ledger accurately reflects unpaid/pending checkout state.
 */
export async function initiatePayment(
  req: PaymentInitiationRequest
): Promise<PaymentInitiationResult> {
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
