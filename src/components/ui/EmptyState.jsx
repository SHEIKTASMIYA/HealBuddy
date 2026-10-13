// Shown when there is nothing to display yet. Tell people what to do next.
export default function EmptyState({ children }) {
  return (
    <div className="empty-state">
      <p>{children}</p>
    </div>
  )
}
