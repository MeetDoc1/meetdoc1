import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import bdConsultBanner from '../assets/bd-consult-banner.jpg'
import { SearchIcon, ArrowRightIcon, VideoIcon } from './Icons'
import { useLanguage } from '../context/useLanguage'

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
