import { Link } from 'react-router-dom'
import {
  ShieldCheckIcon,
  AwardIcon,
  HeartPulseIcon,
  LockIcon,
  VideoIcon,
  ArrowRightIcon,
  CheckCircleIcon,
} from '../components/Icons'
import { useLanguage } from '../context/useLanguage'

export const AboutPage = () => {
  const { t } = useLanguage()

  return (
    <div className="about-page-view">
      {/* Header Banner */}
      <section className="about-hero-section">
        <div className="container">
          <div className="about-hero-content text-center">
            <h1 className="section-heading">{t.aboutPage.title}</h1>
            <p className="section-subheading">{t.aboutPage.subtitle}</p>
          </div>
        </div>
      </section>

      {/* Mission & Vision Cards */}
      <section className="about-mission-section">
        <div className="container">
          <div className="mission-vision-grid">
            <div className="mission-card">
              <div className="mission-icon-box bg-teal-light text-teal">
                <HeartPulseIcon size={28} />
              </div>
              <h2 className="mission-card-title">{t.aboutPage.missionTitle}</h2>
              <p className="mission-card-desc">{t.aboutPage.missionDesc}</p>
            </div>

            <div className="mission-card">
              <div className="mission-icon-box bg-sky-light text-sky">
                <VideoIcon size={28} />
              </div>
              <h2 className="mission-card-title">{t.aboutPage.visionTitle}</h2>
              <p className="mission-card-desc">{t.aboutPage.visionDesc}</p>
            </div>
          </div>
        </div>
      </section>

      {/* Clinical Standards & HIPAA Security */}
      <section className="about-standards-section">
        <div className="container">
          <div className="standards-split-grid">
            {/* Left: Quality Verification */}
            <div className="standard-box">
              <div className="standard-header">
                <div className="standard-icon bg-teal-light text-teal">
                  <AwardIcon size={24} />
                </div>
                <h3 className="standard-title">{t.aboutPage.qualityTitle}</h3>
              </div>
              <p className="standard-desc">{t.aboutPage.qualityDesc}</p>
              <ul className="standard-bullets">
                <li className="bullet-item">
                  <CheckCircleIcon size={18} className="text-teal" />
                  <span>Primary-source license validation with state and national medical boards</span>
                </li>
                <li className="bullet-item">
                  <CheckCircleIcon size={18} className="text-teal" />
                  <span>Minimum 5+ years of clinical outpatient or hospital experience required</span>
                </li>
                <li className="bullet-item">
                  <CheckCircleIcon size={18} className="text-teal" />
                  <span>Continuous peer review and patient satisfaction score tracking</span>
                </li>
              </ul>
            </div>

            {/* Right: Security & Privacy */}
            <div className="standard-box">
              <div className="standard-header">
                <div className="standard-icon bg-sky-light text-sky">
                  <LockIcon size={24} />
                </div>
                <h3 className="standard-title">{t.aboutPage.securityTitle}</h3>
              </div>
              <p className="standard-desc">{t.aboutPage.securityDesc}</p>
              <ul className="standard-bullets">
                <li className="bullet-item">
                  <ShieldCheckIcon size={18} className="text-sky" />
                  <span>End-to-end 256-bit encrypted WebRTC video consultation architecture</span>
                </li>
                <li className="bullet-item">
                  <ShieldCheckIcon size={18} className="text-sky" />
                  <span>Zero storage of raw video or audio streams on unencrypted servers</span>
                </li>
                <li className="bullet-item">
                  <ShieldCheckIcon size={18} className="text-sky" />
                  <span>Encrypted database rows for patient electronic health summaries</span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Guiding Principles */}
      <section className="about-pillars-section">
        <div className="container">
          <div className="section-header text-center">
            <h2 className="section-heading">{t.aboutPage.pillarsHeading}</h2>
          </div>

          <div className="pillars-grid">
            <div className="pillar-card">
              <div className="pillar-num">01</div>
              <h3 className="pillar-title">{t.aboutPage.pillar1Title}</h3>
              <p className="pillar-desc">{t.aboutPage.pillar1Desc}</p>
            </div>

            <div className="pillar-card">
              <div className="pillar-num">02</div>
              <h3 className="pillar-title">{t.aboutPage.pillar2Title}</h3>
              <p className="pillar-desc">{t.aboutPage.pillar2Desc}</p>
            </div>

            <div className="pillar-card">
              <div className="pillar-num">03</div>
              <h3 className="pillar-title">{t.aboutPage.pillar3Title}</h3>
              <p className="pillar-desc">{t.aboutPage.pillar3Desc}</p>
            </div>
          </div>
        </div>
      </section>

      {/* Action Banner */}
      <section className="about-cta-section">
        <div className="container">
          <div className="about-cta-card">
            <div className="about-cta-content text-center">
              <h2 className="about-cta-title">{t.aboutPage.ctaHeading}</h2>
              <p className="about-cta-desc">{t.aboutPage.ctaDesc}</p>
              <Link to="/doctors" className="btn btn-primary btn-lg">
                <span>{t.aboutPage.ctaBtn}</span>
                <ArrowRightIcon size={18} />
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}

