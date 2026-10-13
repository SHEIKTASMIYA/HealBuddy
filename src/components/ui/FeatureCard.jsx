import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'

// A big clickable card that takes the person to another page.
// variant="primary" makes it larger (used for the main dashboard actions).
export default function FeatureCard({ to, icon: Icon, title, description, variant }) {
  const classes = variant === 'primary' ? 'feature-card feature-card--primary' : 'feature-card'

  return (
    <Link to={to} className={classes}>
      <span className="icon-badge">
        <Icon size={26} aria-hidden="true" />
      </span>
      <span>
        <h3>{title}</h3>
        {description && <p>{description}</p>}
      </span>
      <ArrowRight className="feature-card-arrow" size={22} aria-hidden="true" />
    </Link>
  )
}
