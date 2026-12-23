import { Link } from 'react-router-dom'
import spec1Img from '../assets/spec-1.svg'
import spec2Img from '../assets/spec-2.svg'
import spec3Img from '../assets/spec-3.svg'
import spec4Img from '../assets/spec-4.svg'
import spec5Img from '../assets/spec-5.svg'
import spec6Img from '../assets/spec-6.svg'
import spec7Img from '../assets/spec-7.svg'
import spec8Img from '../assets/spec-8.svg'
import { ArrowRightIcon } from './Icons'
import { useLanguage } from '../context/useLanguage'

const SPECIALTY_CONFIG = [
  { image: spec1Img, filter: 'Urgent Care' },
  { image: spec2Img, filter: 'Primary Care' },
  { image: spec3Img, filter: 'Dermatology' },
  { image: spec4Img, filter: 'Mental Health' },
  { image: spec5Img, filter: 'Pediatrics' },
  { image: spec6Img, filter: 'Primary Care' },
  { image: spec7Img, filter: 'Women’s Health' },
  { image: spec8Img, filter: 'Cardiology' },
]

export const Specialties = () => {
  const { t } = useLanguage()

  return (
    <section id="specialties" className="specialties-section">
      <div className="container">
        <div className="section-header text-center">
          <span className="section-eyebrow">{t.specialties.eyebrow}</span>
          <h2 className="section-heading">{t.specialties.heading}</h2>
        </div>

        <div className="specialties-grid">
          {t.specialties.items.map((spec, idx) => {
            const config = SPECIALTY_CONFIG[idx] || SPECIALTY_CONFIG[0]
            return (
              <Link
                key={spec.title}
                to={`/doctors?specialty=${encodeURIComponent(config.filter)}`}
                className="specialty-card"
              >
                <div className="specialty-media-frame">
                  <img
                    src={config.image}
                    alt={spec.title}
                    className="specialty-media-img"
                    loading="lazy"
                  />
                </div>
                <div className="specialty-card-bottom">
                  <h3 className="specialty-card-title">{spec.title}</h3>
                  <span className="specialty-link" aria-hidden="true">
                    <ArrowRightIcon size={16} />
                  </span>
                </div>
              </Link>
            )
          })}
        </div>
      </div>
    </section>
  )
}
