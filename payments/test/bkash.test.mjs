import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildSupabaseServerHeaders,
  clearTokenCache,
  computeAuthoritativePaymentAmount,
  createBkashCheckout,
  executeBkashCheckout,
  getBkashConfig,
  settleAppointmentInSupabase,
} from '../bkashClient.mjs'
import { createPaymentsApp } from '../index.mjs'
import {
  buildDoctorDecisionEmail,
  sendDoctorDecisionEmail,
} from '../emailNotifier.mjs'

test('buildSupabaseServerHeaders omits Authorization Bearer for opaque sb_secret_ keys', () => {
  const opaqueHeaders = buildSupabaseServerHeaders('sb_secret_example_opaque_key')
  assert.equal(opaqueHeaders.apikey, 'sb_secret_example_opaque_key')
  assert.equal(opaqueHeaders.Authorization, undefined)

  const jwtHeaders = buildSupabaseServerHeaders('eyJhbGci.eyJyb2xlIjoi.c2lnbmF0dXJl')
  assert.equal(jwtHeaders.Authorization, 'Bearer eyJhbGci.eyJyb2xlIjoi.c2lnbmF0dXJl')
})

test('getBkashConfig reports unconfigured when credentials are missing or placeholders', () => {
  const cfg = getBkashConfig({
    BKASH_APP_KEY: 'your_bkash_app_key',
    BKASH_APP_SECRET: '',
    SUPABASE_SECRET_KEY: '<paste-your-supabase-sb_secret-key-here>',
  })
  assert.equal(cfg.bkashConfigured, false)
  assert.equal(cfg.supabaseSettlementConfigured, false)
  assert.equal(cfg.mode, 'sandbox')
})

test('createBkashCheckout grants token and returns paymentID + bkashURL', async () => {
  clearTokenCache()
  const calls = []
  const mockFetch = async (url, opts) => {
    calls.push({ url, opts })
    if (url.endsWith('/tokenized/checkout/token/grant')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ statusCode: '0000', id_token: 'tok-123', expires_in: 3600 }),
      }
    }
    if (url.endsWith('/tokenized/checkout/create')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          statusCode: '0000',
          paymentID: 'TR0011TEST',
          bkashURL: 'https://sandbox.payment.bkash.com/redirect/tokenized/?paymentID=TR0011TEST',
          amount: '800',
          currency: 'BDT',
          merchantInvoiceNumber: 'APT-9101',
        }),
      }
    }
    throw new Error(`Unexpected URL: ${url}`)
  }

  const cfg = getBkashConfig({
    BKASH_BASE_URL: 'https://tokenized.sandbox.bka.sh/v1.2.0-beta',
    BKASH_APP_KEY: 'app-key',
    BKASH_APP_SECRET: 'app-secret',
    BKASH_USERNAME: 'sandbox-user',
    BKASH_PASSWORD: 'sandbox-password',
  })

  const res = await createBkashCheckout(
    cfg,
    {
      amount: 800,
      payerReference: '01770618575',
      callbackURL: 'https://meetdoc-live.vercel.app/payment/bkash/callback?appointmentId=apt-1',
      merchantInvoiceNumber: 'APT-9101',
    },
    mockFetch
  )

  assert.equal(res.paymentID, 'TR0011TEST')
  assert.match(res.bkashURL, /sandbox\.payment\.bkash\.com/)
  assert.equal(calls.length, 2)
})

test('executeBkashCheckout verifies Completed status and settles appointment in Supabase', async () => {
  clearTokenCache()
  const mockFetch = async (url) => {
    if (url.endsWith('/tokenized/checkout/token/grant')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ statusCode: '0000', id_token: 'tok-456', expires_in: 3600 }),
      }
    }
    if (url.endsWith('/tokenized/checkout/execute')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          statusCode: '0000',
          paymentID: 'TR0011TEST',
          trxID: 'BKA9X12345',
          transactionStatus: 'Completed',
          amount: '800',
          currency: 'BDT',
          merchantInvoiceNumber: 'APT-9101',
        }),
      }
    }
    if (url.endsWith('/rest/v1/rpc/confirm_appointment_payment')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ success: true, payment_status: 'PAID' }),
      }
    }
    throw new Error(`Unexpected URL: ${url}`)
  }

  const cfg = getBkashConfig({
    BKASH_APP_KEY: 'app-key',
    BKASH_APP_SECRET: 'app-secret',
    BKASH_USERNAME: 'sandbox-user',
    BKASH_PASSWORD: 'sandbox-password',
    SUPABASE_URL: 'https://mubtuzslqoujoelzpxbg.supabase.co',
    SUPABASE_SECRET_KEY: 'sb_secret_live_server_key',
  })

  const executed = await executeBkashCheckout(cfg, 'TR0011TEST', mockFetch)
  assert.equal(executed.trxID, 'BKA9X12345')

  const settled = await settleAppointmentInSupabase(
    cfg,
    { appointmentId: 'apt-1', trxID: executed.trxID },
    mockFetch
  )
  assert.equal(settled.settled, true)
})

test('computeAuthoritativePaymentAmount includes rescheduling fee for both PENDING and PAID appointments', () => {
  // Unpaid appointment rescheduled once (+300): total due = 1200 + 300 = 1500
  const unpaidWithResched = computeAuthoritativePaymentAmount(
    {
      consultation_fee: 1200,
      rescheduling_fee: 300,
      payment_status: 'PENDING',
      pendingInitialFee: 1200,
      pendingRescheduleFee: 300,
    },
    'ALL'
  )
  assert.equal(unpaidWithResched.alreadyPaid, false)
  assert.equal(unpaidWithResched.amount, 1500)
  assert.equal(unpaidWithResched.purpose, 'ALL')
  assert.equal(unpaidWithResched.includesInitial, true)
  assert.equal(unpaidWithResched.includesReschedule, true)

  // Already-paid appointment rescheduled once (+300): total due = 300 only
  const paidWithResched = computeAuthoritativePaymentAmount(
    {
      consultation_fee: 1200,
      rescheduling_fee: 300,
      payment_status: 'PAID',
      pendingInitialFee: 0,
      pendingRescheduleFee: 300,
    },
    'ALL'
  )
  assert.equal(paidWithResched.alreadyPaid, false)
  assert.equal(paidWithResched.amount, 300)
  assert.equal(paidWithResched.purpose, 'RESCHEDULING_FEE')

  // Standalone reschedule fee checkout on an unpaid appointment: charges 300 only
  const standaloneResched = computeAuthoritativePaymentAmount(
    {
      consultation_fee: 1200,
      rescheduling_fee: 300,
      payment_status: 'PENDING',
      pendingInitialFee: 1200,
      pendingRescheduleFee: 300,
    },
    'RESCHEDULING_FEE'
  )
  assert.equal(standaloneResched.alreadyPaid, false)
  assert.equal(standaloneResched.amount, 300)
  assert.equal(standaloneResched.purpose, 'RESCHEDULING_FEE')

  // Fully paid with zero pending reschedule fees
  const fullyPaid = computeAuthoritativePaymentAmount(
    {
      consultation_fee: 1200,
      rescheduling_fee: 300,
      payment_status: 'PAID',
      pendingInitialFee: 0,
      pendingRescheduleFee: 0,
    },
    'ALL'
  )
  assert.equal(fullyPaid.alreadyPaid, true)
})

test('settleAppointmentInSupabase with RESCHEDULING_FEE patches pending rescheduling fee rows and clears 30-min hold', async () => {
  const calls = []
  const mockFetch = async (url, opts) => {
    calls.push({ url, method: opts.method, body: JSON.parse(opts.body) })
    return {
      ok: true,
      status: 200,
      json: async () => [{ id: 'txn-resched-1', status: 'PAID' }],
    }
  }

  const cfg = getBkashConfig({
    SUPABASE_URL: 'https://mubtuzslqoujoelzpxbg.supabase.co',
    SUPABASE_SECRET_KEY: 'sb_secret_live_server_key',
  })

  const res = await settleAppointmentInSupabase(
    cfg,
    {
      appointmentId: 'apt-resched-1',
      trxID: 'BKA_RESCHED_99',
      paymentMethod: 'bKash',
      paymentPurpose: 'RESCHEDULING_FEE',
    },
    mockFetch
  )

  assert.equal(res.settled, true)
  assert.equal(calls.length, 2)
  assert.equal(calls[0].method, 'PATCH')
  assert.match(calls[0].url, /payments_and_refunds\?appointment_id=eq\.apt-resched-1&event_type=eq\.RESCHEDULING_FEE&status=eq\.PENDING/)
  assert.equal(calls[0].body.status, 'PAID')
  assert.equal(calls[0].body.transaction_reference, 'BKA_RESCHED_99')
  assert.equal(calls[1].method, 'PATCH')
  assert.match(calls[1].url, /appointments\?id=eq\.apt-resched-1/)
  assert.equal(calls[1].body.payment_expires_at, null)
})

test('sendDoctorDecisionEmail builds and sends APPROVED/INFO_REQUESTED/REJECTED emails via Resend', async () => {
  const infoContent = buildDoctorDecisionEmail({
    doctorName: 'Dr. Nadia Islam',
    decision: 'INFO_REQUESTED',
    message: 'Please upload the back side of your NID.',
    appUrl: 'https://meetdoc-live.vercel.app',
  })
  assert.match(infoContent.subject, /Additional Certification/i)
  assert.match(infoContent.html, /back side of your NID/i)

  // Graceful fallback when no email API key is configured
  const unconfigured = await sendDoctorDecisionEmail(
    {},
    { to: 'nadia@clinic.bd', doctorName: 'Dr. Nadia', decision: 'APPROVED' }
  )
  assert.equal(unconfigured.sent, false)
  assert.equal(unconfigured.configured, false)

  // Sends cleanly when RESEND_API_KEY is configured
  let sentPayload = null
  const mockFetch = async (url, opts) => {
    sentPayload = { url, body: JSON.parse(opts.body) }
    return { ok: true, status: 200, json: async () => ({ id: 'email_123' }) }
  }
  const delivered = await sendDoctorDecisionEmail(
    { RESEND_API_KEY: 're_test_key', EMAIL_FROM: 'MeetDoc <noreply@meetdoc.health>' },
    {
      to: 'nadia@clinic.bd',
      doctorName: 'Dr. Nadia Islam',
      decision: 'APPROVED',
      bmdcRegNumber: 'A-91234',
      consultationFee: 1000,
    },
    mockFetch
  )
  assert.equal(delivered.sent, true)
  assert.equal(delivered.provider, 'resend')
  assert.equal(sentPayload.url, 'https://api.resend.com/emails')
  assert.deepEqual(sentPayload.body.to, ['nadia@clinic.bd'])
})

test('payments app applies security headers and restricts cross-origin CORS', async () => {
  const app = createPaymentsApp({ env: {} })
  const server = app.listen(0)
  try {
    const port = server.address().port
    const evilRes = await fetch(`http://127.0.0.1:${port}/api/bkash/status`, {
      headers: { Origin: 'https://evil.example.com' },
    })
    assert.equal(evilRes.status, 200)
    assert.equal(evilRes.headers.get('x-content-type-options'), 'nosniff')
    assert.equal(evilRes.headers.get('x-frame-options'), 'DENY')
    assert.equal(evilRes.headers.get('cache-control'), 'no-store')
    assert.equal(evilRes.headers.get('access-control-allow-origin'), null)

    const goodRes = await fetch(`http://127.0.0.1:${port}/api/bkash/status`, {
      headers: { Origin: 'https://meetdoc-live.vercel.app' },
    })
    assert.equal(goodRes.headers.get('access-control-allow-origin'), 'https://meetdoc-live.vercel.app')
  } finally {
    server.close()
  }
})
