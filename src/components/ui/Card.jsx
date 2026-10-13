// A white box with an optional title and icon.
export default function Card({
  title,
  icon: Icon,
  headingLevel = 2,
  className = '',
  children,
}) {
  const Heading = `h${headingLevel}`

  return (
    <section className={`card ${className}`.trim()}>
      {title && (
        <div className="card-header">
          {Icon && (
            <span className="icon-badge">
              <Icon size={24} aria-hidden="true" />
            </span>
          )}
          <Heading className="card-title">{title}</Heading>
        </div>
      )}
      {children}
    </section>
  )
}
