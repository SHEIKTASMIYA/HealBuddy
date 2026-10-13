// The title area at the top of every app page.
// `actions` is optional: put buttons there.
export default function PageHeader({ title, description, actions, action }) {
  const headerActions = actions || action
  return (
    <div className="page-header">
      <div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {headerActions && <div className="no-print">{headerActions}</div>}
    </div>
  )
}

