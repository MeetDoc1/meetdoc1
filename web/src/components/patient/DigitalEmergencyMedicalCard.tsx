import { useMemo, useState } from 'react'
import {
  buildEmergencyQrText,
  generateQrMatrix,
  renderEmergencyCardToPngDataUrl,
  type EmergencyCardData,
} from '../../utils/qrCodeGenerator'

interface DigitalEmergencyMedicalCardProps {
  data: EmergencyCardData
  language?: 'en' | 'bn'
}

export function DigitalEmergencyMedicalCard({
  data,
  language = 'en',
}: DigitalEmergencyMedicalCardProps) {
  const isBn = language === 'bn'
  const [downloaded, setDownloaded] = useState(false)

  const qrText = useMemo(() => buildEmergencyQrText(data), [data])
  const qrMatrix = useMemo(() => generateQrMatrix(qrText), [qrText])

  const quiet = 4
  const svgSize = qrMatrix.size + quiet * 2

  const handleDownloadPng = () => {
    const dataUrl = renderEmergencyCardToPngDataUrl(data, qrMatrix)
    if (!dataUrl) return

    const link = document.createElement('a')
    link.href = dataUrl
    const slug = (data.name || 'patient')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '')
    link.download = `meetdoc-emergency-card-${slug || 'patient'}.png`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)

    setDownloaded(true)
    window.setTimeout(() => setDownloaded(false), 2500)
  }

  return (
    <div className="dashboard-card" data-testid="digital-emergency-medical-card">
      {/* Section Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '12px',
          marginBottom: '1rem',
        }}
      >
        <div>
          <h3
            className="dashboard-card-title"
            style={{
              fontSize: '1.1rem',
              margin: 0,
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
            }}
          >
            <svg
              width="19"
              height="19"
              viewBox="0 0 24 24"
              fill="none"
              stroke="var(--color-primary, #1f6f54)"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <rect x="2" y="5" width="20" height="14" rx="2" />
              <line x1="12" y1="9" x2="12" y2="15" />
              <line x1="9" y1="12" x2="15" y2="12" />
            </svg>
            <span>
              {isBn ? 'ডিজিটাল জরুরি মেডিকেল কার্ড' : 'Digital Emergency Medical Card'}
            </span>
          </h3>
          <span style={{ fontSize: '0.82rem', color: 'var(--color-text-muted)' }}>
            {isBn
              ? 'জরুরি পরিস্থিতিতে দ্রুত দেখানোর জন্য আপনার তথ্য ও QR কোড সংরক্ষণ করুন।'
              : 'Instant offline emergency ID generated from your profile with a scannable QR summary.'}
          </span>
        </div>

        <button
          type="button"
          className="btn btn-primary"
          onClick={handleDownloadPng}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '7px' }}
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="7 10 12 15 17 10" />
            <line x1="12" y1="15" x2="12" y2="3" />
          </svg>
          <span>
            {downloaded
              ? isBn
                ? 'ডাউনলোড হয়েছে!'
                : 'Downloaded!'
              : isBn
                ? 'PNG হিসেবে ডাউনলোড করুন'
                : 'Download as PNG'}
          </span>
        </button>
      </div>

      {/* Printable / Previewable MeetDoc Green & White Card */}
      <div
        style={{
          borderRadius: '18px',
          overflow: 'hidden',
          border: '1.5px solid #bbf7d0',
          backgroundColor: 'var(--color-bg-card, #ffffff)',
          boxShadow: '0 10px 28px rgba(31, 111, 84, 0.1)',
        }}
      >
        {/* Green Card Header */}
        <div
          style={{
            background: 'linear-gradient(135deg, #1f6f54 0%, #14533e 100%)',
            color: '#ffffff',
            padding: '16px 20px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '12px',
          }}
        >
          <div>
            <div style={{ fontSize: '1.25rem', fontWeight: 800, letterSpacing: '-0.01em' }}>
              MeetDoc
            </div>
            <div style={{ fontSize: '0.74rem', fontWeight: 600, opacity: 0.9, letterSpacing: '0.06em' }}>
              {data.patientCode
                ? `EMERGENCY MEDICAL ID · ${data.patientCode}`
                : 'EMERGENCY MEDICAL ID'}
            </div>
          </div>

          <div
            style={{
              backgroundColor: '#ffffff',
              color: '#0f172a',
              borderRadius: '12px',
              padding: '6px 14px',
              textAlign: 'center',
              minWidth: '88px',
            }}
          >
            <div style={{ fontSize: '0.66rem', fontWeight: 700, color: '#64748b', letterSpacing: '0.04em' }}>
              {isBn ? 'রক্তের গ্রুপ' : 'BLOOD GROUP'}
            </div>
            <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#b91c1c', lineHeight: 1.15 }}>
              {data.bloodGroup.trim() || 'N/A'}
            </div>
          </div>
        </div>

        {/* Card Body: Responsive 2-column grid */}
        <div
          style={{
            padding: '20px',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))',
            gap: '20px',
            alignItems: 'center',
          }}
        >
          {/* Left: Patient & Emergency Info */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div>
              <div
                style={{
                  fontSize: '1.3rem',
                  fontWeight: 800,
                  color: 'var(--color-text-title, #0f172a)',
                  lineHeight: 1.25,
                }}
              >
                {data.name.trim() || 'Not provided'}
              </div>
              {data.nameBn.trim() && (
                <div
                  style={{
                    fontSize: '1rem',
                    fontWeight: 600,
                    color: 'var(--color-primary, #1f6f54)',
                    marginTop: '2px',
                  }}
                >
                  {data.nameBn.trim()}
                </div>
              )}
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
                gap: '10px',
              }}
            >
              <div>
                <div
                  style={{
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    color: 'var(--color-text-muted, #64748b)',
                    textTransform: 'uppercase',
                    letterSpacing: '0.04em',
                  }}
                >
                  {isBn ? 'বয়স' : 'Age'}
                </div>
                <div style={{ fontSize: '0.94rem', fontWeight: 600, color: 'var(--color-text-title, #0f172a)' }}>
                  {data.age > 0 ? `${data.age} years` : 'Not provided'}
                </div>
              </div>

              <div>
                <div
                  style={{
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    color: 'var(--color-text-muted, #64748b)',
                    textTransform: 'uppercase',
                    letterSpacing: '0.04em',
                  }}
                >
                  {isBn ? 'ফোন নম্বর' : 'Phone Number'}
                </div>
                <div style={{ fontSize: '0.94rem', fontWeight: 600, color: 'var(--color-text-title, #0f172a)' }}>
                  {data.phone.trim() || 'Not provided'}
                </div>
              </div>
            </div>

            <div>
              <div
                style={{
                  fontSize: '0.7rem',
                  fontWeight: 700,
                  color: 'var(--color-text-muted, #64748b)',
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                }}
              >
                {isBn ? 'বর্তমান ঠিকানা' : 'Residential Address'}
              </div>
              <div style={{ fontSize: '0.92rem', fontWeight: 500, color: 'var(--color-text-body, #334155)' }}>
                {data.address.trim() || 'Not provided'}
              </div>
            </div>

            {/* Emergency Contact Box */}
            <div
              style={{
                backgroundColor: '#ecfdf5',
                border: '1px solid #86efac',
                borderRadius: '12px',
                padding: '12px 14px',
              }}
            >
              <div
                style={{
                  fontSize: '0.7rem',
                  fontWeight: 700,
                  color: '#166534',
                  letterSpacing: '0.05em',
                  marginBottom: '4px',
                }}
              >
                {isBn ? 'জরুরি যোগাযোগ (ICE)' : 'EMERGENCY CONTACT (ICE)'}
              </div>
              <div style={{ fontSize: '0.96rem', fontWeight: 700, color: '#0f172a' }}>
                {data.emergencyName.trim() || 'Not provided'}
                {data.emergencyRel.trim() && (
                  <span
                    style={{
                      marginLeft: '6px',
                      fontSize: '0.74rem',
                      fontWeight: 600,
                      color: '#166534',
                      backgroundColor: '#dcfce7',
                      padding: '1px 7px',
                      borderRadius: '999px',
                    }}
                  >
                    {data.emergencyRel.trim()}
                  </span>
                )}
              </div>
              <div style={{ fontSize: '0.94rem', fontWeight: 700, color: '#1f6f54', marginTop: '2px' }}>
                {data.emergencyPhone.trim() || 'Not provided'}
              </div>
            </div>
          </div>

          {/* Right: Scannable QR Code */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '14px',
              borderRadius: '14px',
              backgroundColor: '#f8fafc',
              border: '1px solid #e2e8f0',
              justifySelf: 'center',
            }}
          >
            <svg
              width="176"
              height="176"
              viewBox={`0 0 ${svgSize} ${svgSize}`}
              shapeRendering="crispEdges"
              role="img"
              aria-label="Emergency medical summary QR code"
              data-testid="emergency-card-qr"
              data-qr-payload={qrText}
              style={{ backgroundColor: '#ffffff', borderRadius: '6px', display: 'block' }}
            >
              <rect width={svgSize} height={svgSize} fill="#ffffff" />
              {qrMatrix.modules.map((row, r) =>
                row.map((dark, c) =>
                  dark ? (
                    <rect
                      key={`${r}-${c}`}
                      x={c + quiet}
                      y={r + quiet}
                      width={1}
                      height={1}
                      fill="#0f172a"
                    />
                  ) : null
                )
              )}
            </svg>
            <div
              style={{
                fontSize: '0.75rem',
                fontWeight: 600,
                color: '#475569',
                marginTop: '8px',
                textAlign: 'center',
              }}
            >
              {isBn ? 'জরুরি সারাংশের জন্য স্ক্যান করুন' : 'Scan for emergency summary'}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
