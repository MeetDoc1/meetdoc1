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
import { useOptionalApp } from '../context/AppContext'
import { resolveSpecialtyOptions } from '../constants/specialties'

const SPECIALTY_IMAGES = [
  spec8Img,
  spec3Img,
  spec1Img,
  spec6Img,
  spec2Img,
  spec7Img,
  spec5Img,
  spec4Img,
]

export const Specialties = () => {
  const { t, language } = useLanguage()
  const app = useOptionalApp()
  const specialtyList = resolveSpecialtyOptions(app?.specialties)

  return (
    <section id="specialties" className="specialties-section">
      <div className="container">
        <div className="section-header text-center">
          <span className="section-eyebrow">{t.specialties.eyebrow}</span>
          <h2 className="section-heading">{t.specialties.heading}</h2>
        </div>

        <div className="specialties-grid">
          {specialtyList.map((spec, idx) => {
            const image = SPECIALTY_IMAGES[idx % SPECIALTY_IMAGES.length]
            const title = language === 'bn' ? spec.nameBn : spec.name
            return (
              <Link
                key={spec.id || spec.name}
                to={`/doctors?specialty=${encodeURIComponent(spec.name)}`}
                className="specialty-card"
              >
                <div className="specialty-media-frame">
                  <img
                    src={image}
                    alt={title}
                    className="specialty-media-img"
                    loading="lazy"
                  />
                </div>
                <div className="specialty-card-bottom">
                  <h3 className="specialty-card-title">{title}</h3>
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
