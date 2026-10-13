import { Link } from 'react-router-dom'
import Logo from '../ui/Logo.jsx'

// Shared frame for the Login and Signup pages.
export default function AuthLayout({ title, subtitle, children, footer }) {
  return (
    <div className="auth-page">
      <main className="auth-box">
        <div className="auth-logo">
          <Logo />
        </div>
        <div className="card">
          <h1>{title}</h1>
          <p className="auth-subtitle">{subtitle}</p>
          {children}
          {footer && <p className="auth-switch">{footer}</p>}
        </div>
        <p className="auth-back">
          <Link to="/">Back to the home page</Link>
        </p>
      </main>
    </div>
  )
}
