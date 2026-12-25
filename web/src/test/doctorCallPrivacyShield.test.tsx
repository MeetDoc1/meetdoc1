import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { DoctorCallPrivacyShield } from '../components/common/DoctorCallPrivacyShield'

describe('DoctorCallPrivacyShield (Doctor-Side Anti-Screenshot Protection)', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('passes children through untouched when disabled (Patient / Admin view)', () => {
    render(
      <DoctorCallPrivacyShield
        enabled={false}
        doctorName="Patient Anisur"
        roomLabel="room-101"
      >
        <div>Live Video Stream</div>
      </DoctorCallPrivacyShield>
    )

    expect(screen.getByText('Live Video Stream')).toBeInTheDocument()
    expect(screen.queryByTestId('doctor-forensic-watermark')).not.toBeInTheDocument()

    fireEvent.keyDown(window, { key: 'PrintScreen', code: 'PrintScreen' })
    fireEvent.blur(window)

    expect(screen.queryByTestId('doctor-screenshot-blocked-curtain')).not.toBeInTheDocument()
  })

  it('stamps live forensic watermark with doctor name and room label when enabled', () => {
    render(
      <DoctorCallPrivacyShield
        enabled
        doctorName="Dr. Rafiqul Islam"
        roomLabel="APT-9042"
      >
        <div>Patient Video Stream</div>
      </DoctorCallPrivacyShield>
    )

    const watermark = screen.getByTestId('doctor-forensic-watermark')
    expect(watermark).toBeInTheDocument()
    expect(watermark.textContent).toContain('Dr. Rafiqul Islam')
    expect(watermark.textContent).toContain('APT-9042')
  })

  it('blacks out video immediately on PrintScreen and Ctrl+Shift+S and counts blocked attempts', () => {
    render(
      <DoctorCallPrivacyShield
        enabled
        doctorName="Dr. Rafiqul Islam"
        roomLabel="APT-9042"
      >
        <div>Patient Video Stream</div>
      </DoctorCallPrivacyShield>
    )

    fireEvent.keyDown(window, { key: 'PrintScreen', code: 'PrintScreen' })

    const curtain = screen.getByTestId('doctor-screenshot-blocked-curtain')
    expect(curtain).toBeInTheDocument()
    expect(screen.getByText(/Screenshot \/ Screen Capture Blocked/i)).toBeInTheDocument()
    expect(screen.getByText(/Blocked capture attempts: 1/i)).toBeInTheDocument()

    fireEvent.keyDown(window, { key: 'S', ctrlKey: true, shiftKey: true })
    expect(screen.getByText(/Blocked capture attempts: 2/i)).toBeInTheDocument()
  })

  it('blacks out video on window blur (Snipping Tool) and restores on resume or focus', () => {
    render(
      <DoctorCallPrivacyShield
        enabled
        doctorName="Dr. Rafiqul Islam"
        roomLabel="APT-9042"
      >
        <div>Patient Video Stream</div>
      </DoctorCallPrivacyShield>
    )

    fireEvent.blur(window)
    expect(screen.getByTestId('doctor-screenshot-blocked-curtain')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Resume Consultation View/i }))
    expect(screen.queryByTestId('doctor-screenshot-blocked-curtain')).not.toBeInTheDocument()

    fireEvent.blur(window)
    expect(screen.getByTestId('doctor-screenshot-blocked-curtain')).toBeInTheDocument()

    fireEvent.focus(window)
    expect(screen.queryByTestId('doctor-screenshot-blocked-curtain')).not.toBeInTheDocument()
  })
})
