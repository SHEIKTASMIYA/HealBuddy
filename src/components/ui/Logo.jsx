import { Link } from 'react-router-dom'
import { HeartPulse } from 'lucide-react'

export default function Logo({ to = '/' }) {
  return (
    <Link to={to} className="logo" aria-label="HealBuddy home">
      <span className="logo-mark">
        <HeartPulse size={24} aria-hidden="true" />
      </span>
      <span>HealBuddy</span>
    </Link>
  )
}
