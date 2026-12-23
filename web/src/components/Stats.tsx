import { useLanguage } from '../context/useLanguage'

export const Stats = () => {
  const { t } = useLanguage()

  return (
    <section className="stats-section" aria-label="Platform Clinical Metrics">
      <div className="container">
        <div className="stats-grid">
          {t.stats.items.map((stat) => (
            <div key={stat.label} className="stat-card">
              <div className="stat-number">{stat.number}</div>
              <div className="stat-label">{stat.label}</div>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
