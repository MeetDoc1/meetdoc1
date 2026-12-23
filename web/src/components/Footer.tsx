import { Link, useLocation } from 'react-router-dom'
import { LogoIcon, MailIcon, ClockIcon } from './Icons'
import { useLanguage } from '../context/useLanguage'

export const Footer = () => {
  const { t, language } = useLanguage()
  const { pathname } = useLocation()

  const handleLogoClick = () => {
    if (pathname === '/') {
      window.scrollTo({ top: 0, left: 0, behavior: 'smooth' })
    }
  }

  return (
    <footer className="footer-wrapper">
      <div className="container footer-main">
        <div className="footer-grid footer-grid-minimal">
          <div className="footer-brand-col">
            <Link
              to="/"
              className="footer-brand"
              aria-label="MeetDoc Home"
              onClick={handleLogoClick}
            >
              <LogoIcon size={30} />
              <div className="brand-text">
                <span className="brand-title">
                  Meet<span className="brand-accent">Doc</span>
                </span>
                <span className="brand-tag">{t.nav.brandTag}</span>
              </div>
            </Link>
            <p className="footer-bio">
              {language === 'bn'
                ? '২৪/৭ যাচাইকৃত অনলাইন ডাক্তার পরামর্শ।'
                : 'Verified online doctor consultations, 24/7.'}
            </p>
          </div>

          <div className="footer-col">
            <h4 className="footer-heading">
              {language === 'bn' ? 'প্ল্যাটফর্ম' : 'Platform'}
            </h4>
            <ul className="footer-links">
              <li><Link to="/doctors">{t.nav.findDoctors}</Link></li>
              <li><a href="/#how-it-works">{t.nav.howItWorks}</a></li>
              <li><Link to="/about">{t.nav.aboutUs}</Link></li>
              <li><Link to="/faq">{t.nav.faq}</Link></li>
            </ul>
          </div>

          <div className="footer-col footer-contact-col">
            <h4 className="footer-heading">
              {language === 'bn' ? 'সহায়তা' : 'Support'}
            </h4>
            <div className="contact-details">
              <div className="contact-item">
                <div className="contact-icon-bubble">
                  <MailIcon size={15} />
                </div>
                <a href="mailto:support@meetdoc.health" className="contact-value">
                  support@meetdoc.health
                </a>
              </div>
              <div className="contact-item">
                <div className="contact-icon-bubble">
                  <ClockIcon size={15} />
                </div>
                <span className="contact-value">
                  {language === 'bn' ? '২৪/৭ ভার্চুয়াল সেবা' : '24/7 Care'}
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="footer-bottom">
          <p className="copyright">&copy; {new Date().getFullYear()} MeetDoc</p>
          <div className="footer-legal-links">
            <Link to="/faq">{t.footer.privacy}</Link>
            <span className="dot-divider">·</span>
            <Link to="/faq">{t.footer.terms}</Link>
          </div>
        </div>
      </div>
    </footer>
  )
}
