import { Link } from 'react-router-dom'
import { ArrowRightIcon } from './Icons'
import { useLanguage } from '../context/useLanguage'

interface CtaSectionProps {
  onOpenAuthNotice?: (type: 'register') => void
}

export const CtaSection = (_props: CtaSectionProps) => {
  const { t } = useLanguage()

  return (
    <section className="cta-section">
      <div className="container">
        <div className="cta-card">
          <div className="cta-card-content">
            <h2 className="cta-heading">{t.cta.heading}</h2>
            <p className="cta-description">{t.cta.description}</p>

            <div className="cta-buttons">
              <Link to="/doctors" className="btn btn-primary btn-lg">
                <span>{t.cta.btnFind}</span>
                <ArrowRightIcon size={17} />
              </Link>
              <Link to="/register" className="btn btn-secondary btn-lg">
                <span>{t.cta.btnRegister}</span>
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
