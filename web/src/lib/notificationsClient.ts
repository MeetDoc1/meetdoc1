/** External notification HTTP dispatch helpers decoupled from React state context. */

export interface DoctorDecisionEmailPayload {
  to?: string
  doctorName?: string
  decision: 'APPROVED' | 'REJECTED' | 'INFO_REQUESTED'
  message?: string
  consultationFee?: number
  bmdcRegNumber?: string
}

export async function dispatchDoctorDecisionEmailNotification(
  payload: DoctorDecisionEmailPayload,
  accessToken?: string | null
): Promise<{ sent: boolean; note: string }> {
  if (!payload.to || !accessToken || typeof fetch !== 'function') {
    return { sent: false, note: 'In-app notification delivered.' }
  }
  try {
    const res = await fetch('/api/notifications/doctor-decision', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(payload),
    })
    const data = (await res.json().catch(() => ({}))) as {
      sent?: boolean
      provider?: string
      reason?: string
      error?: string
    }
    if (res.ok && data.sent) {
      return {
        sent: true,
        note: `In-app notification and confirmation email sent to ${payload.to}.`,
      }
    }
    return {
      sent: false,
      note:
        data.reason ||
        data.error ||
        'In-app notification delivered (configure RESEND_API_KEY on the server for external email delivery).',
    }
  } catch {
    return {
      sent: false,
      note: 'In-app notification delivered (email service unreachable).',
    }
  }
}
