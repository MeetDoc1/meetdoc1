import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { Hero, ANDROID_APK_DOWNLOAD_URL } from '../components/Hero'
import { LanguageProvider } from '../context/LanguageContext'

describe('Hero Android APK download CTA', () => {
  it('renders a direct downloadable Android APK link above the headline', () => {
    render(
      <LanguageProvider>
        <MemoryRouter>
          <Hero />
        </MemoryRouter>
      </LanguageProvider>
    )

    const link = screen.getByRole('link', { name: /Android App/i })
    expect(link).toHaveAttribute('href', ANDROID_APK_DOWNLOAD_URL)
    expect(link).toHaveAttribute('download', 'MeetDoc-Android.apk')
  })
})
