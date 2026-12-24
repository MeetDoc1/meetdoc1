import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import bdConsultBanner from '../assets/bd-consult-banner.jpg'
import { SearchIcon, ArrowRightIcon, VideoIcon, DownloadIcon } from './Icons'
import { useLanguage } from '../context/useLanguage'

export const ANDROID_APK_DOWNLOAD_URL = '/downloads/MeetDoc-Android.apk'

export const Hero = () => {
  const { language } = useLanguage()
  const navigate = useNavigate()
  const [searchTerm, setSearchTerm] = useState('')

  const handleHeroSearch = (e: React.FormEvent) => {
    e.preventDefault()
    const q = searchTerm.trim()
    navigate(q ? `/doctors?q=${encodeURIComponent(q)}` : '/doctors')
  }

  const bannerAlt =
    language === 'bn'
      ? 'ঘরে বসে চিকিৎসকের সাথে অনলাইন ভিডিও পরামর্শ'
      : 'Patient consulting a doctor online via video call'

  return (
    <section id="home" className="hero-section">
      {/* Right-weighted consultation photo fading seamlessly with high right-side opacity */}
      <div className="hero-media-stage" aria-hidden="true">
        <img
          src={bdConsultBanner}
          alt={bannerAlt}
          className="hero-media-img"
        />
      </div>

      {/* Minimal Editorial Starting Point */}
      <div className="container hero-stage-container">
        <div className="hero-editorial">
          <a
            href={ANDROID_APK_DOWNLOAD_URL}
            download="MeetDoc-Android.apk"
            className="hero-app-pill"
          >
            <span className="hero-app-pill-badge" aria-hidden="true">
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
              >
                <path d="M17.523 15.3414c-.5511 0-.9993-.4486-.9993-.9997s.4483-.9993.9993-.9993c.5511 0 .9993.4482.9993.9993.0001.5511-.4482.9997-.9993.9997m-11.046 0c-.5511 0-.9993-.4486-.9993-.9997s.4482-.9993.9993-.9993c.5511 0 .9993.4482.9993.9993 0 .5511-.4482.9997-.9993.9997m11.4045-6.02l1.9973-3.4592a.416.416 0 00-.1521-.5676.416.416 0 00-.5676.1521l-2.0223 3.503C15.5902 8.2439 13.8533 7.8508 12 7.8508s-3.5902.3931-5.1367 1.0989L4.841 5.4467a.4161.4161 0 00-.5677-.1521.4157.4157 0 00-.1521.5676l1.9973 3.4592C2.6889 11.1867.3432 14.6589 0 18.761h24c-.3435-4.1021-2.6892-7.5743-6.1185-9.4396" />
              </svg>
            </span>
            <span className="hero-app-pill-text">
              {language === 'bn'
                ? 'অ্যান্ড্রয়েড অ্যাপ · APK ডাউনলোড'
                : 'Android App · Download APK'}
            </span>
            <DownloadIcon size={14} className="hero-app-pill-dl" aria-hidden="true" />
          </a>

          <h1 className="hero-title">
            {language === 'bn' ? (
              <>
                ঘরে বসেই{' '}
                <span className="hero-title-accent">বিশেষজ্ঞ সেবা।</span>
              </>
            ) : (
              <>
                Expert Care,{' '}
                <span className="hero-title-accent">Anytime.</span>
              </>
            )}
          </h1>

          <p className="hero-subtitle">
            {language === 'bn'
              ? '১৫ মিনিটের মধ্যে যাচাইকৃত ডাক্তারের পরামর্শ নিন।'
              : 'Consult verified doctors in under 15 minutes.'}
          </p>

          <div className="hero-dock-ctas">
            <Link to="/doctors" className="btn btn-primary btn-lg">
              <span>{language === 'bn' ? 'ডাক্তার খুঁজুন' : 'Find a Doctor'}</span>
              <ArrowRightIcon size={17} />
            </Link>
            <a href="#how-it-works" className="btn btn-secondary btn-lg">
              <VideoIcon size={17} />
              <span>{language === 'bn' ? 'কিভাবে কাজ করে' : 'How It Works'}</span>
            </a>
          </div>

          <form onSubmit={handleHeroSearch} className="hero-search-form" role="search">
            <div className="search-input-group hero-search-bar">
              <div className="input-with-icon flex-grow">
                <SearchIcon size={17} className="input-icon" />
                <input
                  type="text"
                  className="search-input"
                  placeholder={
                    language === 'bn'
                      ? 'ডাক্তার বা বিভাগ খুঁজুন...'
                      : 'Search doctor or specialty...'
                  }
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  aria-label="Search doctor or specialty"
                />
              </div>

              <button type="submit" className="btn btn-primary btn-search">
                <span>{language === 'bn' ? 'খুঁজুন' : 'Search'}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </section>
  )
}
