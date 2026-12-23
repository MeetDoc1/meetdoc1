import benefit1Img from '../assets/benefit-1.svg'
import benefit2Img from '../assets/benefit-2.svg'
import benefit3Img from '../assets/benefit-3.svg'
import benefit4Img from '../assets/benefit-4.svg'
import benefit5Img from '../assets/benefit-5.svg'
import benefit6Img from '../assets/benefit-6.svg'
import { useLanguage } from '../context/useLanguage'

const BENEFIT_IMAGES = [
  benefit1Img,
  benefit2Img,
  benefit3Img,
  benefit4Img,
  benefit5Img,
  benefit6Img,
]

export const Benefits = () => {
  const { t } = useLanguage()

  return (
    <section id="benefits" className="benefits-section">
      <div className="container">
        <div className="section-header text-center">
          <span className="section-eyebrow">{t.benefits.eyebrow}</span>
          <h2 className="section-heading">{t.benefits.heading}</h2>
        </div>

        <div className="benefits-grid">
          {t.benefits.items.map((benefit, idx) => {
            const imgSrc = BENEFIT_IMAGES[idx] || benefit1Img
            return (
              <div key={benefit.title} className="benefit-card">
                <div className="benefit-media-frame">
                  <img
                    src={imgSrc}
                    alt={benefit.title}
                    className="benefit-media-img"
                    loading="lazy"
                  />
                </div>
                <h3 className="benefit-title">{benefit.title}</h3>
                <p className="benefit-description">{benefit.description}</p>
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
