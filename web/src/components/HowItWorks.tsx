import step1Img from '../assets/step-1.svg'
import step2Img from '../assets/step-2.svg'
import step3Img from '../assets/step-3.svg'
import step4Img from '../assets/step-4.svg'
import { useLanguage } from '../context/useLanguage'

const STEP_IMAGES = [step1Img, step2Img, step3Img, step4Img]

export const HowItWorks = () => {
  const { t } = useLanguage()

  return (
    <section id="how-it-works" className="how-it-works-section">
      <div className="container">
        <div className="section-header text-center">
          <span className="section-eyebrow">{t.howItWorks.eyebrow}</span>
          <h2 className="section-heading">{t.howItWorks.heading}</h2>
        </div>

        <div className="steps-grid">
          {t.howItWorks.steps.map((step, idx) => {
            const imgSrc = STEP_IMAGES[idx] || step1Img
            return (
              <div key={step.stepNumber} className="step-card">
                <div className="step-media-frame">
                  <img
                    src={imgSrc}
                    alt={step.title}
                    className="step-media-img"
                    loading="lazy"
                  />
                  <span className="step-number-badge">{step.stepNumber}</span>
                </div>
                <h3 className="step-title">{step.title}</h3>
                <p className="step-description">{step.description}</p>
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
