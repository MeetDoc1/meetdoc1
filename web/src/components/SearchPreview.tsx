import { Link } from 'react-router-dom'
import {
  StethoscopeIcon,
  HeartPulseIcon,
  ShieldCheckIcon,
  ArrowRightIcon,
} from './Icons'
import { useLanguage } from '../context/useLanguage'
import { useApp } from '../context/AppContext'

export const SearchPreview = () => {
  const { language } = useLanguage()
  const { isAuthenticated, currentRole } = useApp()

  const aiRoute =
    isAuthenticated && currentRole === 'patient' ? '/patient/ai-assistant' : '/register'

  const pathways = [
    {
      icon: StethoscopeIcon,
      title: language === 'bn' ? 'বিশেষজ্ঞ ডাক্তার' : 'Verified Specialists',
      desc:
        language === 'bn'
          ? 'ফি ও সময় দেখে বুক করুন'
          : 'Compare upfront fees & instant slots',
      to: '/doctors',
    },
    {
      icon: HeartPulseIcon,
      title: language === 'bn' ? 'CuraAI উপসর্গ যাচাই' : 'CuraAI Triage',
      desc:
        language === 'bn'
          ? 'সঠিক বিশেষজ্ঞ নির্বাচন করুন'
          : 'Match symptoms to the right doctor',
      to: aiRoute,
    },
    {
      icon: ShieldCheckIcon,
      title: language === 'bn' ? 'ডিজিটাল প্রেসক্রিপশন' : 'Digital e-Rx & Vault',
      desc:
        language === 'bn'
          ? 'সুরক্ষিত স্বাস্থ্য রেকর্ড'
          : 'Encrypted prescriptions & history',
      to: '/faq',
    },
  ]

  return (
    <section id="find-doctors" className="pathways-section" aria-label="Care Pathways">
      <div className="container">
        <div className="pathways-grid">
          {pathways.map((item) => {
            const Icon = item.icon
            return (
              <Link key={item.title} to={item.to} className="pathway-card">
                <div className="pathway-icon-wrap">
                  <Icon size={19} />
                </div>
                <div className="pathway-body">
                  <h2 className="pathway-title">{item.title}</h2>
                  <p className="pathway-desc">{item.desc}</p>
                </div>
                <ArrowRightIcon size={16} className="pathway-arrow" />
              </Link>
            )
          })}
        </div>
      </div>
    </section>
  )
}
