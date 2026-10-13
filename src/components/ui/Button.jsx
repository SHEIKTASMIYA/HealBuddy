import { Link } from 'react-router-dom'

// Usage:
//   <Button>Save</Button>                          -> a normal button
//   <Button to="/login">Log in</Button>            -> looks like a button, but is a link
//   <Button variant="secondary" icon={Plus}>Add</Button>
// variant: 'primary' | 'secondary' | 'ghost' | 'danger'
export default function Button({
  variant = 'primary',
  to,
  icon: Icon,
  className = '',
  children,
  ...props
}) {
  const classes = `btn btn-${variant} ${className}`.trim()

  const content = (
    <>
      {Icon && <Icon size={20} aria-hidden="true" />}
      <span>{children}</span>
    </>
  )

  if (to) {
    return (
      <Link to={to} className={classes} {...props}>
        {content}
      </Link>
    )
  }

  return (
    <button type="button" className={classes} {...props}>
      {content}
    </button>
  )
}
