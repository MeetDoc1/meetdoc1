import { useNavigate } from 'react-router-dom'
import { Hero } from '../components/Hero'
import { SearchPreview } from '../components/SearchPreview'
import { HowItWorks } from '../components/HowItWorks'
import { Specialties } from '../components/Specialties'
import { Benefits } from '../components/Benefits'
import { Stats } from '../components/Stats'
import { Testimonials } from '../components/Testimonials'
import { Faq } from '../components/Faq'
import { CtaSection } from '../components/CtaSection'
import { useLanguage } from '../context/useLanguage'

export const HomePage = () => {
  const navigate = useNavigate()
  const { language } = useLanguage()

  return (
    <div className="home-page-view">
      <Hero />
      <SearchPreview />
      <div className="home-emergency-notice-wrap">
        <div className="container">
          <div className="emergency-banner" role="note" aria-label="Medical emergency notice">
            <span className="emergency-tag">
              {language === 'bn' ? 'জরুরি সতর্কতা' : 'Notice'}
            </span>
            <p className="emergency-text">
              {language === 'bn'
                ? 'সাধারণ চিকিৎসা পরামর্শের জন্য। জরুরি অবস্থায় ৯৯৯-এ কল করুন বা নিকটস্থ হাসপাতালে যান।'
                : 'Non-emergency care only. For emergencies, call 999 or visit the nearest hospital.'}
            </p>
          </div>
        </div>
      </div>
      <HowItWorks />
      <Specialties />
      <Benefits />
      <Stats />
      <Testimonials />
      <Faq />
      <CtaSection onOpenAuthNotice={() => navigate('/register')} />
    </div>
  )
}

