const DEFAULT_SANDBOX_BASE_URL = 'https://tokenized.sandbox.bka.sh/v1.2.0-beta'
const DEFAULT_SUPABASE_URL = 'https://mubtuzslqoujoelzpxbg.supabase.co'

let cachedToken = null

function cleanEnv(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function isPlaceholder(value) {
  if (!value) return true
  const lower = value.toLowerCase()
  return (
    lower.includes('your_bkash') ||
    lower.includes('your_rotated') ||
    lower.includes('your-supabase') ||
    lower.includes('paste-your') ||
    lower.includes('placeholder') ||
    (value.startsWith('<') && value.endsWith('>'))
  )
}

function isValidSupabaseServerKeyFormat(value) {
  if (isPlaceholder(value)) return false
  return value.startsWith('sb_secret_') || value.split('.').length === 3
}

export function getBkashConfig(env = process.env) {
  const baseUrl = (cleanEnv(env.BKASH_BASE_URL) || DEFAULT_SANDBOX_BASE_URL).replace(/\/+$/, '')
  const appKey = cleanEnv(env.BKASH_APP_KEY)
  const appSecret = cleanEnv(env.BKASH_APP_SECRET)
  const username = cleanEnv(env.BKASH_USERNAME)
  const password = cleanEnv(env.BKASH_PASSWORD)

  const supabaseUrl = (
    cleanEnv(env.SUPABASE_URL) ||
    cleanEnv(env.VITE_SUPABASE_URL) ||
    DEFAULT_SUPABASE_URL
  ).replace(/\/+$/, '')
  const supabaseSecretKey = cleanEnv(env.SUPABASE_SECRET_KEY) || cleanEnv(env.SUPABASE_SERVICE_ROLE_KEY)

  const bkashConfigured =
    !isPlaceholder(appKey) &&
    !isPlaceholder(appSecret) &&
    !isPlaceholder(username) &&
    !isPlaceholder(password)

  const supabaseSettlementConfigured =
    Boolean(supabaseUrl) && isValidSupabaseServerKeyFormat(supabaseSecretKey)

  const isSandbox = baseUrl.includes('sandbox')

  return {
    baseUrl,
    appKey,
    appSecret,
    username,
    password,
    supabaseUrl,
    supabaseSecretKey,
    bkashConfigured,
    supabaseSettlementConfigured,
    mode: isSandbox ? 'sandbox' : 'live',
    publicAppUrl: (cleanEnv(env.PUBLIC_APP_URL) || 'https://meetdoc.websy.bd').replace(/\/+$/, ''),
    mobileDeepLinkCallback:
      cleanEnv(env.MOBILE_DEEP_LINK_CALLBACK) || 'com.meetdoc.meetdocmobile://payment-callback',
  }
}

export function clearTokenCache() {
  cachedToken = null
}

export function buildSupabaseServerHeaders(secretKey, extra = {}) {
  const headers = {
    apikey: secretKey,
    Accept: 'application/json',
    ...extra,
  }
  // Legacy service_role JWTs (3 dot-separated parts) require Authorization: Bearer,
  // whereas new opaque sb_secret_ keys must ONLY be sent in the apikey header.
  if (typeof secretKey === 'string' && secretKey.split('.').length === 3) {
    headers.Authorization = `Bearer ${secretKey}`
  }
  return headers
}

export async function grantBkashToken(config, fetchImpl = globalThis.fetch) {
  if (!config.bkashConfigured) {
    throw new Error(
      'bKash credentials are not configured. Set BKASH_APP_KEY, BKASH_APP_SECRET, BKASH_USERNAME, and BKASH_PASSWORD in Hostnin environment variables.'
    )
  }

  const cacheKey = `${config.baseUrl}|${config.appKey}|${config.username}`
  if (
    cachedToken &&
    cachedToken.cacheKey === cacheKey &&
    Date.now() < cachedToken.expiresAt
  ) {
    return cachedToken.idToken
  }

  const res = await fetchImpl(`${config.baseUrl}/tokenized/checkout/token/grant`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      username: config.username,
      password: config.password,
    },
    body: JSON.stringify({
      app_key: config.appKey,
      app_secret: config.appSecret,
    }),
  })

  const data = await res.json().catch(() => ({}))
  if (!res.ok || !data.id_token || (data.statusCode && data.statusCode !== '0000')) {
    throw new Error(data.statusMessage || data.msg || `bKash token grant failed (HTTP ${res.status})`)
  }

  const ttlSeconds = Number(data.expires_in) > 120 ? Number(data.expires_in) - 60 : 3000
  cachedToken = {
    cacheKey,
    idToken: data.id_token,
    expiresAt: Date.now() + ttlSeconds * 1000,
  }

  return data.id_token
}

export async function fetchAuthoritativeAppointment(config, appointmentId, fetchImpl = globalThis.fetch) {
  if (!config.supabaseSettlementConfigured || !appointmentId) {
    return null
  }

  const res = await fetchImpl(
    `${config.supabaseUrl}/rest/v1/appointments?id=eq.${encodeURIComponent(appointmentId)}&select=id,custom_id,consultation_fee,rescheduling_fee,payment_status,status`,
    {
      method: 'GET',
      headers: buildSupabaseServerHeaders(config.supabaseSecretKey),
    }
  )

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}))
    const detail = errBody.message || errBody.error || errBody.hint || ''
    if (res.status === 401) {
      throw new Error(
        `Supabase rejected SUPABASE_SECRET_KEY (HTTP 401${detail ? `: ${detail}` : ''}). Update SUPABASE_SECRET_KEY on Hostnin with your active sb_secret_... key from Supabase Settings -> API Keys and restart the app.`
      )
    }
    throw new Error(
      `Failed to verify appointment in Supabase (HTTP ${res.status}${detail ? `: ${detail}` : ''})`
    )
  }

  const rows = await res.json()
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error('Appointment not found in Supabase.')
  }

  const apt = rows[0]

  // Fetch pending ledger entries (INITIAL_BOOKING + RESCHEDULING_FEE) so reschedule charges are always included
  let pendingRows = []
  try {
    const ledgerRes = await fetchImpl(
      `${config.supabaseUrl}/rest/v1/payments_and_refunds?appointment_id=eq.${encodeURIComponent(appointmentId)}&status=eq.PENDING&select=id,event_type,amount`,
      {
        method: 'GET',
        headers: buildSupabaseServerHeaders(config.supabaseSecretKey),
      }
    )
    if (ledgerRes.ok) {
      const parsed = await ledgerRes.json().catch(() => [])
      if (Array.isArray(parsed)) pendingRows = parsed
    }
  } catch {
    pendingRows = []
  }

  const pendingRescheduleFee = pendingRows
    .filter((row) => row.event_type === 'RESCHEDULING_FEE')
    .reduce((sum, row) => sum + (Number(row.amount) || 0), 0)

  const pendingInitialFee = pendingRows
    .filter((row) => row.event_type === 'INITIAL_BOOKING')
    .reduce((sum, row) => sum + (Number(row.amount) || 0), 0)

  return {
    ...apt,
    pendingRows,
    pendingRescheduleFee,
    pendingInitialFee,
  }
}

export function computeAuthoritativePaymentAmount(apt, paymentPurpose = 'ALL') {
  const normalizedPurpose = paymentPurpose === 'RESCHEDULING_FEE' ? 'RESCHEDULING_FEE' : 'ALL'
  const consultationFee = Number(apt?.consultation_fee) || 0
  const reschedulingFeeColumn = Number(apt?.rescheduling_fee) || 0
  const pendingRescheduleFee = Number(apt?.pendingRescheduleFee) || 0
  const pendingInitialFee = Number(apt?.pendingInitialFee) || 0
  const isInitialPaid = apt?.payment_status === 'PAID'

  if (normalizedPurpose === 'RESCHEDULING_FEE') {
    const due = pendingRescheduleFee > 0 ? pendingRescheduleFee : reschedulingFeeColumn
    if (due <= 0) {
      return {
        alreadyPaid: true,
        amount: 0,
        purpose: 'RESCHEDULING_FEE',
        includesInitial: false,
        includesReschedule: false,
      }
    }
    return {
      alreadyPaid: false,
      amount: due,
      purpose: 'RESCHEDULING_FEE',
      includesInitial: false,
      includesReschedule: true,
    }
  }

  const initialDue = isInitialPaid
    ? 0
    : pendingInitialFee > 0
    ? pendingInitialFee
    : consultationFee
  const rescheduleDue =
    pendingRescheduleFee > 0
      ? pendingRescheduleFee
      : isInitialPaid
      ? 0
      : reschedulingFeeColumn

  const totalDue = initialDue + rescheduleDue
  if (totalDue <= 0) {
    return {
      alreadyPaid: true,
      amount: 0,
      purpose: 'ALL',
      includesInitial: false,
      includesReschedule: false,
    }
  }

  return {
    alreadyPaid: false,
    amount: totalDue,
    purpose: initialDue === 0 && rescheduleDue > 0 ? 'RESCHEDULING_FEE' : 'ALL',
    includesInitial: initialDue > 0,
    includesReschedule: rescheduleDue > 0,
  }
}

export async function createBkashCheckout(
  config,
  { amount, payerReference, callbackURL, merchantInvoiceNumber },
  fetchImpl = globalThis.fetch
) {
  const idToken = await grantBkashToken(config, fetchImpl)
  const numericAmount = Number(amount)
  if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
    throw new Error('Invalid payment amount.')
  }

  const safePayerRef = String(payerReference || '01700000000').replace(/[^0-9a-zA-Z_-]/g, '').slice(0, 48) || 'meetdoc'
  const safeInvoice = String(merchantInvoiceNumber || `MD-${Date.now()}`).replace(/[^0-9a-zA-Z_-]/g, '').slice(0, 64)

  const res = await fetchImpl(`${config.baseUrl}/tokenized/checkout/create`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      authorization: idToken,
      'x-app-key': config.appKey,
    },
    body: JSON.stringify({
      mode: '0011',
      payerReference: safePayerRef,
      callbackURL,
      amount: String(numericAmount),
      currency: 'BDT',
      intent: 'sale',
      merchantInvoiceNumber: safeInvoice,
    }),
  })

  const data = await res.json().catch(() => ({}))
  if (!res.ok || !data.paymentID || !data.bkashURL || (data.statusCode && data.statusCode !== '0000')) {
    throw new Error(data.statusMessage || data.msg || `bKash create payment failed (HTTP ${res.status})`)
  }

  return {
    paymentID: data.paymentID,
    bkashURL: data.bkashURL,
    amount: data.amount || String(numericAmount),
    currency: data.currency || 'BDT',
    merchantInvoiceNumber: data.merchantInvoiceNumber || safeInvoice,
    mode: config.mode,
  }
}

export async function executeBkashCheckout(config, paymentID, fetchImpl = globalThis.fetch) {
  if (!paymentID || typeof paymentID !== 'string') {
    throw new Error('paymentID is required to execute bKash payment.')
  }

  const idToken = await grantBkashToken(config, fetchImpl)
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    authorization: idToken,
    'x-app-key': config.appKey,
  }

  let data = {}
  let executeOk = false

  try {
    const res = await fetchImpl(`${config.baseUrl}/tokenized/checkout/execute`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ paymentID }),
    })
    data = await res.json().catch(() => ({}))
    executeOk = res.ok && data.statusCode === '0000' && data.transactionStatus === 'Completed' && Boolean(data.trxID)
  } catch {
    executeOk = false
  }

  if (!executeOk && !data.trxID) {
    // Per bKash Tokenized Checkout spec: query payment status if execute timed out or was uncertain
    const queryRes = await fetchImpl(`${config.baseUrl}/tokenized/checkout/payment/status`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ paymentID }),
    })
    const queryData = await queryRes.json().catch(() => ({}))
    if (queryRes.ok && queryData.transactionStatus === 'Completed' && queryData.trxID) {
      data = queryData
      executeOk = true
    }
  }

  if (!executeOk) {
    throw new Error(
      data.statusMessage ||
        data.msg ||
        `bKash payment execution was not completed (status: ${data.transactionStatus || data.statusCode || 'unknown'}).`
    )
  }

  return {
    paymentID: data.paymentID || paymentID,
    trxID: data.trxID,
    transactionStatus: data.transactionStatus,
    amount: data.amount,
    currency: data.currency || 'BDT',
    merchantInvoiceNumber: data.merchantInvoiceNumber || null,
    customerMsisdn: data.customerMsisdn || null,
  }
}

export async function settleAppointmentInSupabase(
  config,
  { appointmentId, trxID, paymentMethod = 'bKash', paymentPurpose = 'ALL' },
  fetchImpl = globalThis.fetch
) {
  if (!appointmentId) {
    return { settled: false, reason: 'No appointmentId provided.' }
  }
  if (!config.supabaseSettlementConfigured) {
    return {
      settled: false,
      reason: 'SUPABASE_SECRET_KEY is not configured on the payment server.',
    }
  }

  const normalizedPurpose = paymentPurpose === 'RESCHEDULING_FEE' ? 'RESCHEDULING_FEE' : 'ALL'

  // Settle ONLY pending RESCHEDULING_FEE ledger rows when paying a standalone reschedule fee
  // (avoids marking an unpaid INITIAL_BOOKING consultation fee as PAID prematurely).
  if (normalizedPurpose === 'RESCHEDULING_FEE') {
    const patchRes = await fetchImpl(
      `${config.supabaseUrl}/rest/v1/payments_and_refunds?appointment_id=eq.${encodeURIComponent(appointmentId)}&event_type=eq.RESCHEDULING_FEE&status=eq.PENDING`,
      {
        method: 'PATCH',
        headers: buildSupabaseServerHeaders(config.supabaseSecretKey, {
          'Content-Type': 'application/json',
          Prefer: 'return=representation',
        }),
        body: JSON.stringify({
          status: 'PAID',
          payment_method: paymentMethod,
          transaction_reference: trxID,
        }),
      }
    )

    const patchedBody = await patchRes.json().catch(() => ([]))
    if (!patchRes.ok) {
      const errMsg =
        (patchedBody && (patchedBody.message || patchedBody.hint)) ||
        `Supabase rescheduling fee settlement failed (HTTP ${patchRes.status})`
      throw new Error(errMsg)
    }

    // Also clear 30-min hold rollback metadata once reschedule fee is settled
    try {
      await fetchImpl(
        `${config.supabaseUrl}/rest/v1/appointments?id=eq.${encodeURIComponent(appointmentId)}&payment_status=eq.PAID`,
        {
          method: 'PATCH',
          headers: buildSupabaseServerHeaders(config.supabaseSecretKey, {
            'Content-Type': 'application/json',
          }),
          body: JSON.stringify({
            payment_expires_at: null,
            pending_reschedule_prev_date: null,
            pending_reschedule_prev_time: null,
            pending_reschedule_prev_end_time: null,
            pending_reschedule_prev_status: null,
          }),
        }
      )
    } catch {
      // Best-effort hold cleanup when Migration 12 columns exist
    }

    return {
      settled: true,
      data: {
        success: true,
        payment_purpose: 'RESCHEDULING_FEE',
        settled_rows: Array.isArray(patchedBody) ? patchedBody.length : 0,
      },
    }
  }

  const res = await fetchImpl(`${config.supabaseUrl}/rest/v1/rpc/confirm_appointment_payment`, {
    method: 'POST',
    headers: buildSupabaseServerHeaders(config.supabaseSecretKey, {
      'Content-Type': 'application/json',
    }),
    body: JSON.stringify({
      p_appointment_id: appointmentId,
      p_payment_reference: trxID,
      p_payment_method: paymentMethod,
    }),
  })

  const body = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(body.message || body.hint || `Supabase settlement failed (HTTP ${res.status})`)
  }

  // Also settle any pending RESCHEDULING_FEE ledger entries idempotently (works even before re-running migration 08)
  try {
    await fetchImpl(
      `${config.supabaseUrl}/rest/v1/payments_and_refunds?appointment_id=eq.${encodeURIComponent(appointmentId)}&event_type=eq.RESCHEDULING_FEE&status=eq.PENDING`,
      {
        method: 'PATCH',
        headers: buildSupabaseServerHeaders(config.supabaseSecretKey, {
          'Content-Type': 'application/json',
        }),
        body: JSON.stringify({
          status: 'PAID',
          payment_method: paymentMethod,
          transaction_reference: trxID,
        }),
      }
    )
  } catch {
    // Best-effort secondary ledger sweep; RPC handles atomically once migration 08 is updated.
  }

  return { settled: true, data: body }
}
