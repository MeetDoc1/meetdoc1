import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildSupabaseServerHeaders,
  clearTokenCache,
  createBkashCheckout,
  executeBkashCheckout,
  getBkashConfig,
  settleAppointmentInSupabase,
} from '../bkashClient.mjs'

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
