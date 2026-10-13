import { NavLink } from 'react-router-dom'
import { LogOut, X } from 'lucide-react'
import Logo from '../ui/Logo.jsx'
import Button from '../ui/Button.jsx'
import { mainNav } from '../../data/navigation.js'

// The side menu. On phones it slides in; `isOpen` controls that.
export default function Sidebar({ isOpen, onClose, onLogout }) {
  return (
    <aside className={`sidebar ${isOpen ? 'is-open' : ''}`.trim()} id="sidebar">
      <div className="sidebar-header">
        <Logo to="/dashboard" />
        <button type="button" className="icon-button sidebar-close" onClick={onClose} aria-label="Close menu">
          <X size={24} aria-hidden="true" />
        </button>
      </div>

      <nav aria-label="Main">
        <ul className="nav-list">
          {mainNav.map(({ to, label, icon: Icon }) => (
            <li key={to}>
              {/* NavLink adds aria-current="page" to the active link for us */}
              <NavLink
                to={to}
                onClick={onClose}
                className={({ isActive }) => `nav-link ${isActive ? 'is-active' : ''}`.trim()}
              >
                <Icon size={22} aria-hidden="true" />
                <span>{label}</span>
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>

      <div className="sidebar-footer">
        <Button variant="ghost" icon={LogOut} onClick={onLogout}>
          Log out
        </Button>
      </div>
    </aside>
  )
}
