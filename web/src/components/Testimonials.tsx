import { StarIcon, CheckCircleIcon } from './Icons'
import { useLanguage } from '../context/useLanguage'

export const Testimonials = () => {
  const { t } = useLanguage()

  return (
    <section className="testimonials-section">
      <div className="container">
        <div className="section-header text-center">
          <span className="section-eyebrow">{t.testimonials.eyebrow}</span>
          <h2 className="section-heading">{t.testimonials.heading}</h2>
        </div>

        <div className="testimonials-grid">
          {t.testimonials.items.map((item) => (
            <div key={item.author} className="testimonial-card">
              <div className="testimonial-stars">
                {[...Array(item.rating)].map((_, i) => (
                  <StarIcon key={i} size={15} className="star-gold" />
                ))}
              </div>

              <h3 className="testimonial-title">"{item.title}"</h3>
              <p className="testimonial-body">{item.comment}</p>

              <div className="testimonial-footer">
                <div className="patient-avatar">
                  <span>{item.author.split(' ').map((n) => n[0]).join('')}</span>
                </div>
                <div className="patient-info">
                  <div className="patient-name-row">
                    <strong className="patient-name">{item.author}</strong>
                    <CheckCircleIcon size={14} className="text-teal" />
                  </div>
                  <span className="patient-role">{item.location}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
