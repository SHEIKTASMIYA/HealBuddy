import { Info, AlertTriangle } from 'lucide-react'

// A highlighted message box.
// variant: 'info' (calm teal) or 'warning' (amber, for safety messages)
export default function Notice({ variant = 'info', title, children, ...props }) {
  const Icon = variant === 'warning' ? AlertTriangle : Info

  return (
    <div className={`notice notice--${variant}`} {...props}>
      <Icon className="notice-icon" size={24} aria-hidden="true" />
      <div>
        {title && <p className="notice-title">{title}</p>}
        <p>{children}</p>
      </div>
    </div>
  )
}
