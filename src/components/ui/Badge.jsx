// A small coloured label, e.g. <Badge variant="success">Taken</Badge>
// variant: 'neutral' | 'info' | 'success' | 'warning' | 'error'
export default function Badge({ variant = 'neutral', children }) {
  return <span className={`badge badge-${variant}`}>{children}</span>
}
