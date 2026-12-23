import { buildSupabaseServerHeaders, getBkashConfig } from './bkashClient.mjs'

function cleanEnv(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function getEmailConfig(env = process.env) {
  const resendApiKey = cleanEnv(env.RESEND_API_KEY)
  const brevoApiKey = cleanEnv(env.BREVO_API_KEY)
  const fromEmail = cleanEnv(env.EMAIL_FROM) || 'MeetDoc Administration <onboarding@resend.dev>'
  const publicAppUrl = (cleanEnv(env.PUBLIC_APP_URL) || 'https://meetdoc-live.vercel.app').replace(/\/+$/, '')

  return {
    resendApiKey,
    brevoApiKey,
    fromEmail,
    publicAppUrl,
    provider: resendApiKey ? 'resend' : brevoApiKey ? 'brevo' : null,
    configured: Boolean(resendApiKey || brevoApiKey),
  }
}

export async function verifyAdminCaller(env, authHeader, fetchImpl = globalThis.fetch) {
  const token =
    typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ')
      ? authHeader.slice(7).trim()
      : ''

  if (!token) {
    return { ok: false, status: 401, error: 'Missing Authorization bearer token.' }
  }

  const bkashCfg = getBkashConfig(env)
  if (!bkashCfg.supabaseSettlementConfigured) {
    return {
      ok: false,
      status: 503,
      error: 'SUPABASE_SECRET_KEY is not configured on the notification server.',
    }
  }

  const userRes = await fetchImpl(`${bkashCfg.supabaseUrl}/auth/v1/user`, {
    method: 'GET',
    headers: {
      apikey: bkashCfg.supabaseSecretKey,
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
    },
  })

  if (!userRes.ok) {
    return { ok: false, status: 401, error: 'Invalid or expired Supabase session token.' }
  }

  const authUser = await userRes.json().catch(() => null)
  if (!authUser?.id) {
    return { ok: false, status: 401, error: 'Unable to resolve authenticated user.' }
  }

  const profileRes = await fetchImpl(
    `${bkashCfg.supabaseUrl}/rest/v1/profiles?id=eq.${encodeURIComponent(authUser.id)}&select=id,role,account_status`,
    {
      method: 'GET',
      headers: buildSupabaseServerHeaders(bkashCfg.supabaseSecretKey),
    }
  )

  if (!profileRes.ok) {
    return { ok: false, status: 500, error: 'Unable to verify administrator role in Supabase.' }
  }

  const rows = await profileRes.json().catch(() => [])
  const profile = Array.isArray(rows) ? rows[0] : null
  if (!profile || profile.role !== 'admin' || profile.account_status !== 'active') {
    return { ok: false, status: 403, error: 'Administrator privileges are required.' }
  }

  return { ok: true, adminId: profile.id }
}

export function buildDoctorDecisionEmail({
  doctorName,
  decision,
  message,
  consultationFee,
  bmdcRegNumber,
  appUrl,
}) {
  const safeName = escapeHtml(doctorName || 'Doctor')
  const safeBmdc = escapeHtml(bmdcRegNumber || '')
  const safeMsg = escapeHtml(message || '')
  const safeBaseUrl = String(appUrl || 'https://meetdoc-live.vercel.app').replace(/\/+$/, '')

  if (decision === 'APPROVED') {
    const ctaUrl = `${safeBaseUrl}/login?role=doctor`
    const subject = 'MeetDoc: Your Doctor Profile & BMDC Verification Are Approved'
    const text = [
      `Dear ${doctorName || 'Doctor'},`,
      '',
      'Congratulations! Your BMDC registration, medical degree, and NID/Passport credentials have been verified by MeetDoc Administration.',
      bmdcRegNumber ? `BMDC Reg. Number: ${bmdcRegNumber}` : null,
      consultationFee ? `Consultation Fee: BDT ${consultationFee}` : null,
      '',
      `Sign in to your Doctor Dashboard now: ${ctaUrl}`,
      '',
      '— MeetDoc Medical Credentialing Team',
    ]
      .filter(Boolean)
      .join('\n')

    const html = `
      <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #1e293b; background: #f9faf7; border: 1px solid #d9e0d4; border-radius: 16px;">
        <div style="font-size: 13px; font-weight: 700; color: #497f06; text-transform: uppercase; letter-spacing: 0.06em;">MeetDoc Credentialing</div>
        <h2 style="margin: 8px 0 12px; color: #212c61;">Doctor Account Approved</h2>
        <p style="line-height: 1.6;">Dear <strong>${safeName}</strong>,</p>
        <p style="line-height: 1.6;">Your BMDC, medical degree, and NID/Passport documents have been verified and approved. Your MeetDoc Doctor Portal is now active.</p>
        <div style="background: #f2f4ee; border: 1px solid #d9e0d4; border-radius: 12px; padding: 14px 16px; margin: 16px 0; font-size: 14px;">
          ${safeBmdc ? `<div><strong>BMDC License:</strong> ${safeBmdc}</div>` : ''}
          ${consultationFee ? `<div><strong>Consultation Fee:</strong> ৳${escapeHtml(consultationFee)} BDT</div>` : ''}
        </div>
        <a href="${ctaUrl}" style="display: inline-block; background: #497f06; color: #ffffff; text-decoration: none; font-weight: 700; padding: 12px 22px; border-radius: 10px;">Open Doctor Dashboard</a>
      </div>
    `
    return { subject, text, html }
  }

  if (decision === 'INFO_REQUESTED') {
    const ctaUrl = `${safeBaseUrl}/login?role=doctor`
    const subject = 'MeetDoc: Additional Certification / Details Requested for Your Doctor Application'
    const text = [
      `Dear ${doctorName || 'Doctor'},`,
      '',
      'MeetDoc Administration reviewed your doctor application and requested additional certification or clarification before approval:',
      '',
      message || 'Please review your verification documents and provide the requested details.',
      '',
      `Sign in under the Doctor tab to upload updated documents and respond: ${ctaUrl}`,
      '',
      '— MeetDoc Medical Credentialing Team',
    ].join('\n')

    const html = `
      <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #1e293b; background: #f9faf7; border: 1px solid #d9e0d4; border-radius: 16px;">
        <div style="font-size: 13px; font-weight: 700; color: #b45309; text-transform: uppercase; letter-spacing: 0.06em;">Action Required</div>
        <h2 style="margin: 8px 0 12px; color: #212c61;">More Certification or Details Needed</h2>
        <p style="line-height: 1.6;">Dear <strong>${safeName}</strong>,</p>
        <p style="line-height: 1.6;">Our credentialing administrator requested additional details before approving your doctor profile:</p>
        <div style="background: #fef3c7; border: 1px solid #f59e0b; border-radius: 12px; padding: 14px 16px; margin: 16px 0; color: #92400e; font-size: 14px; line-height: 1.55;">
          ${safeMsg || 'Please sign in and upload the missing verification documents.'}
        </div>
        <a href="${ctaUrl}" style="display: inline-block; background: #212c61; color: #ffffff; text-decoration: none; font-weight: 700; padding: 12px 22px; border-radius: 10px;">Upload Documents &amp; Respond</a>
      </div>
    `
    return { subject, text, html }
  }

  const ctaUrl = `${safeBaseUrl}/login?role=doctor`
  const subject = 'MeetDoc: Update on Your Doctor Verification Request'
  const text = [
    `Dear ${doctorName || 'Doctor'},`,
    '',
    'Your MeetDoc doctor verification request was not approved at this time.',
    message ? `Reason: ${message}` : null,
    '',
    `You may sign in under the Doctor tab to review the feedback and resubmit updated certifications: ${ctaUrl}`,
    '',
    '— MeetDoc Medical Credentialing Team',
  ]
    .filter(Boolean)
    .join('\n')

  const html = `
    <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #1e293b; background: #f9faf7; border: 1px solid #d9e0d4; border-radius: 16px;">
      <div style="font-size: 13px; font-weight: 700; color: #b91c1c; text-transform: uppercase; letter-spacing: 0.06em;">Verification Update</div>
      <h2 style="margin: 8px 0 12px; color: #212c61;">Doctor Application Not Approved</h2>
      <p style="line-height: 1.6;">Dear <strong>${safeName}</strong>,</p>
      <p style="line-height: 1.6;">We were unable to approve your doctor profile at this time.</p>
      <div style="background: #fee2e2; border: 1px solid #fca5a5; border-radius: 12px; padding: 14px 16px; margin: 16px 0; color: #991b1b; font-size: 14px; line-height: 1.55;">
        <strong>Reason:</strong> ${safeMsg || 'BMDC or supporting credentials could not be verified.'}
      </div>
      <a href="${ctaUrl}" style="display: inline-block; background: #212c61; color: #ffffff; text-decoration: none; font-weight: 700; padding: 12px 22px; border-radius: 10px;">Review &amp; Resubmit Certifications</a>
    </div>
  `
  return { subject, text, html }
}

export async function sendTransactionalEmail(
  env,
  { to, recipientName = 'User', subject, html, text },
  fetchImpl = globalThis.fetch
) {
  const emailCfg = getEmailConfig(env)
  const recipient = String(to || '').trim()
  if (!recipient || !recipient.includes('@')) {
    return { sent: false, configured: emailCfg.configured, reason: 'Valid recipient email is required.' }
  }

  if (!emailCfg.configured) {
    return {
      sent: false,
      configured: false,
      provider: null,
      reason: 'RESEND_API_KEY (or BREVO_API_KEY) is not configured in Vercel Environment Variables yet; in-app notification was sent.',
    }
  }

  if (emailCfg.provider === 'resend') {
    const res = await fetchImpl('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${emailCfg.resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: emailCfg.fromEmail,
        to: [recipient],
        subject,
        html,
        text,
      }),
    })
    const body = await res.json().catch(() => ({}))
    if (!res.ok) {
      throw new Error(body.message || body.error || `Resend email API failed (HTTP ${res.status})`)
    }
    return { sent: true, configured: true, provider: 'resend', messageId: body.id || null }
  }

  // Brevo transactional email API fallback
  const senderMatch = emailCfg.fromEmail.match(/^(.*)<([^>]+)>$/)
  const senderName = senderMatch ? senderMatch[1].trim() : 'MeetDoc Administration'
  const senderEmail = senderMatch ? senderMatch[2].trim() : emailCfg.fromEmail

  const res = await fetchImpl('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'api-key': emailCfg.brevoApiKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      sender: { name: senderName, email: senderEmail },
      to: [{ email: recipient, name: recipientName }],
      subject,
      htmlContent: html,
      textContent: text,
    }),
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(body.message || `Brevo email API failed (HTTP ${res.status})`)
  }
  return { sent: true, configured: true, provider: 'brevo', messageId: body.messageId || null }
}

export async function sendDoctorDecisionEmail(env, payload, fetchImpl = globalThis.fetch) {
  const emailCfg = getEmailConfig(env)
  const content = buildDoctorDecisionEmail({
    doctorName: payload.doctorName,
    decision: payload.decision,
    message: payload.message,
    consultationFee: payload.consultationFee,
    bmdcRegNumber: payload.bmdcRegNumber,
    appUrl: emailCfg.publicAppUrl,
  })

  return sendTransactionalEmail(
    env,
    {
      to: payload?.to,
      recipientName: payload?.doctorName || 'Doctor',
      subject: content.subject,
      html: content.html,
      text: content.text,
    },
    fetchImpl
  )
}
