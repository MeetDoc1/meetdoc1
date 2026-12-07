import express from 'express'
import {
  computeAuthoritativePaymentAmount,
  createBkashCheckout,
  executeBkashCheckout,
  fetchAuthoritativeAppointment,
  getBkashConfig,
  settleAppointmentInSupabase,
} from './bkashClient.mjs'
import {
  getEmailConfig,
  sendDoctorDecisionEmail,
  verifyAdminCaller,
} from './emailNotifier.mjs'

export function createPaymentsApp({ env = process.env, fetchImpl = globalThis.fetch } = {}) {
  const app = express()
  app.use(express.json({ limit: '1mb' }))

  const defaultAllowed = [
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'http://localhost:4173',
    'https://meetdoc-live.vercel.app',
  ]
  const rawAllowed = (env.ALLOWED_ORIGINS || '').trim()
  const allowlist = new Set(
    rawAllowed
      ? rawAllowed.split(',').map((o) => o.trim().replace(/\/+$/, '')).filter(Boolean)
      : defaultAllowed
  )
  const publicOrigin = (env.PUBLIC_APP_URL || '').trim().replace(/\/+$/, '')
  if (publicOrigin) allowlist.add(publicOrigin)

  app.use((req, res, next) => {
    const reqOrigin = (req.headers.origin || '').trim().replace(/\/+$/, '')
    const isAllowed =
      allowlist.has(reqOrigin) || /^https:\/\/meetdoc[a-z0-9-]*\.vercel\.app$/i.test(reqOrigin)

    res.setHeader('Vary', 'Origin')
    if (isAllowed && reqOrigin) {
      res.setHeader('Access-Control-Allow-Origin', reqOrigin)
    } else if (!reqOrigin) {
      res.setHeader('Access-Control-Allow-Origin', publicOrigin || 'https://meetdoc-live.vercel.app')
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('X-Frame-Options', 'DENY')
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
    res.setHeader('Cache-Control', 'no-store')

    if (req.method === 'OPTIONS') {
      res.status(204).end()
      return
    }
    next()
  })

  const router = express.Router()

  router.get('/status', (_req, res) => {
    const config = getBkashConfig(env)
    res.json({
      provider: 'bKash',
      configured: config.bkashConfigured,
      settlementConfigured: config.supabaseSettlementConfigured,
      mode: config.mode,
    })
  })

  router.post('/create', async (req, res) => {
    try {
      const config = getBkashConfig(env)
      if (!config.bkashConfigured) {
        res.status(503).json({
          error:
            'bKash Tokenized Checkout is not configured yet. Set BKASH_APP_KEY, BKASH_APP_SECRET, BKASH_USERNAME, and BKASH_PASSWORD in Vercel Environment Variables.',
        })
        return
      }

      const {
        appointmentId,
        customId,
        amount,
        payerReference,
        callbackOrigin,
        source = 'web',
        paymentPurpose = 'ALL',
      } = req.body || {}

      let effectivePurpose = paymentPurpose === 'RESCHEDULING_FEE' ? 'RESCHEDULING_FEE' : 'ALL'
      let authoritativeAmount = amount
      let invoiceNumber = customId || (appointmentId ? `APT-${String(appointmentId).slice(0, 8)}` : `MD-${Date.now()}`)

      if (appointmentId && config.supabaseSettlementConfigured) {
        const apt = await fetchAuthoritativeAppointment(config, appointmentId, fetchImpl)
        const computed = computeAuthoritativePaymentAmount(apt, effectivePurpose)
        if (computed.alreadyPaid) {
          res.status(409).json({
            error:
              effectivePurpose === 'RESCHEDULING_FEE'
                ? 'There is no pending rescheduling fee for this appointment.'
                : 'This appointment has already been paid.',
          })
          return
        }
        authoritativeAmount = computed.amount
        effectivePurpose = computed.purpose
        if (apt.custom_id) {
          invoiceNumber = apt.custom_id
        }
      }

      const merchantInvoiceNumber =
        effectivePurpose === 'RESCHEDULING_FEE'
          ? `${invoiceNumber}-R${Date.now().toString(36).slice(-4).toUpperCase()}`
          : invoiceNumber

      const origin =
        typeof callbackOrigin === 'string' && /^https?:\/\/[^/\s]+$/i.test(callbackOrigin.trim())
          ? callbackOrigin.trim().replace(/\/+$/, '')
          : config.publicAppUrl

      const query = new URLSearchParams()
      if (appointmentId) query.set('appointmentId', String(appointmentId))
      if (invoiceNumber) query.set('customId', String(invoiceNumber))
      query.set('purpose', effectivePurpose)

      let callbackURL
      if (source === 'mobile') {
        query.set('source', 'mobile')
        callbackURL = `${origin}/api/bkash/callback?${query.toString()}`
      } else {
        callbackURL = `${origin}/payment/bkash/callback?${query.toString()}`
      }

      const checkout = await createBkashCheckout(
        config,
        {
          amount: authoritativeAmount,
          payerReference: payerReference || invoiceNumber,
          callbackURL,
          merchantInvoiceNumber,
        },
        fetchImpl
      )

      res.json({
        success: true,
        paymentPurpose: effectivePurpose,
        ...checkout,
      })
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to create bKash checkout session.',
      })
    }
  })

  router.post('/execute', async (req, res) => {
    try {
      const config = getBkashConfig(env)
      const { paymentID, appointmentId, paymentPurpose = 'ALL' } = req.body || {}

      if (!paymentID) {
        res.status(400).json({ error: 'paymentID is required.' })
        return
      }

      const normalizedPurpose = paymentPurpose === 'RESCHEDULING_FEE' ? 'RESCHEDULING_FEE' : 'ALL'
      const executed = await executeBkashCheckout(config, paymentID, fetchImpl)
      const settlement = await settleAppointmentInSupabase(
        config,
        {
          appointmentId,
          trxID: executed.trxID,
          paymentMethod: 'bKash',
          paymentPurpose: normalizedPurpose,
        },
        fetchImpl
      )

      res.json({
        success: true,
        status: 'PAID',
        paymentPurpose: normalizedPurpose,
        paymentID: executed.paymentID,
        trxID: executed.trxID,
        amount: executed.amount,
        currency: executed.currency,
        merchantInvoiceNumber: executed.merchantInvoiceNumber,
        settled: settlement.settled,
        settlementNotice: settlement.reason || null,
      })
    } catch (err) {
      res.status(502).json({
        success: false,
        error: err instanceof Error ? err.message : 'bKash payment execution failed.',
      })
    }
  })

  router.get('/callback', async (req, res) => {
    const config = getBkashConfig(env)
    const paymentID = typeof req.query.paymentID === 'string' ? req.query.paymentID : ''
    const status = typeof req.query.status === 'string' ? req.query.status : 'failure'
    const appointmentId = typeof req.query.appointmentId === 'string' ? req.query.appointmentId : ''
    const customId = typeof req.query.customId === 'string' ? req.query.customId : ''
    const source = typeof req.query.source === 'string' ? req.query.source : 'web'
    const purpose = req.query.purpose === 'RESCHEDULING_FEE' ? 'RESCHEDULING_FEE' : 'ALL'

    const redirectBase =
      source === 'mobile'
        ? config.mobileDeepLinkCallback
        : `${config.publicAppUrl}/payment/bkash/callback`

    const params = new URLSearchParams()
    if (appointmentId) params.set('appointmentId', appointmentId)
    if (customId) params.set('customId', customId)
    params.set('purpose', purpose)

    if (status !== 'success' || !paymentID) {
      params.set('status', status || 'cancelled')
      res.redirect(302, `${redirectBase}?${params.toString()}`)
      return
    }

    try {
      const executed = await executeBkashCheckout(config, paymentID, fetchImpl)
      await settleAppointmentInSupabase(
        config,
        {
          appointmentId,
          trxID: executed.trxID,
          paymentMethod: 'bKash',
          paymentPurpose: purpose,
        },
        fetchImpl
      )
      params.set('status', 'success')
      params.set('trxID', executed.trxID)
      params.set('paymentID', executed.paymentID)
      if (executed.amount) params.set('amount', String(executed.amount))
      res.redirect(302, `${redirectBase}?${params.toString()}`)
    } catch (err) {
      params.set('status', 'failure')
      params.set('message', err instanceof Error ? err.message : 'Payment execution failed')
      res.redirect(302, `${redirectBase}?${params.toString()}`)
    }
  })

  // Mount at both /api/bkash (Vercel services path preservation) and root (standalone local)
  app.use('/api/bkash', router)
  app.use('/', router)

  const notificationRouter = express.Router()

  notificationRouter.get('/status', (_req, res) => {
    const emailCfg = getEmailConfig(env)
    res.json({
      configured: emailCfg.configured,
      provider: emailCfg.provider,
    })
  })

  notificationRouter.post('/doctor-decision', async (req, res) => {
    try {
      const authCheck = await verifyAdminCaller(env, req.headers.authorization, fetchImpl)
      if (!authCheck.ok) {
        res.status(authCheck.status).json({ sent: false, error: authCheck.error })
        return
      }

      const { to, doctorName, decision, message, consultationFee, bmdcRegNumber } = req.body || {}
      if (!['APPROVED', 'REJECTED', 'INFO_REQUESTED'].includes(decision)) {
        res.status(400).json({ sent: false, error: 'decision must be APPROVED, REJECTED, or INFO_REQUESTED.' })
        return
      }

      const result = await sendDoctorDecisionEmail(
        env,
        { to, doctorName, decision, message, consultationFee, bmdcRegNumber },
        fetchImpl
      )
      res.json(result)
    } catch (err) {
      res.status(502).json({
        sent: false,
        error: err instanceof Error ? err.message : 'Failed to deliver decision email.',
      })
    }
  })

  app.use('/api/notifications', notificationRouter)

  return app
}

const app = createPaymentsApp()
export default app
