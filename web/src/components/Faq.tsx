import { useState } from 'react'
import { ChevronDownIcon } from './Icons'
import { useLanguage } from '../context/useLanguage'

export const Faq = () => {
  const { t } = useLanguage()
  const [openIndex, setOpenIndex] = useState<number | null>(0)

  const toggle = (idx: number) => {
    setOpenIndex(openIndex === idx ? null : idx)
  }

  return (
    <section id="faq" className="faq-section">
      <div className="container faq-container">
        <div className="section-header text-center">
          <span className="section-eyebrow">{t.faq.eyebrow}</span>
          <h2 className="section-heading">{t.faq.heading}</h2>
        </div>

        <div className="faq-accordion">
          {t.faq.items.map((faq, idx) => {
            const isOpen = openIndex === idx
            return (
              <div key={faq.question} className={`faq-item ${isOpen ? 'open' : ''}`}>
                <button
                  type="button"
                  className="faq-question"
                  onClick={() => toggle(idx)}
                  aria-expanded={isOpen}
                >
                  <span className="faq-question-text">{faq.question}</span>
                  <span className={`faq-icon ${isOpen ? 'rotate' : ''}`}>
                    <ChevronDownIcon size={20} />
                  </span>
                </button>
                {isOpen && (
                  <div className="faq-answer">
                    <p>{faq.answer}</p>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
