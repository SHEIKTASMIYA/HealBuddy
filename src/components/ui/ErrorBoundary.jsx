import React from 'react'
import { AlertCircle, RotateCcw, Home } from 'lucide-react'
import Button from './Button.jsx'

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false, error: null }
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error }
  }

  componentDidCatch(error, errorInfo) {
    // Log safe error diagnostics without leaking sensitive data
    console.error('ErrorBoundary caught an unhandled React render error:', error?.message || error)
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null })
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          className="error-boundary-container"
          style={{
            minHeight: '60vh',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '2rem 1rem',
            textAlign: 'center',
            maxWidth: '560px',
            margin: '0 auto',
          }}
        >
          <div
            style={{
              width: '56px',
              height: '56px',
              borderRadius: '50%',
              backgroundColor: 'rgba(239, 68, 68, 0.1)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: '1.25rem',
              color: 'var(--color-error, #ef4444)',
            }}
          >
            <AlertCircle size={32} aria-hidden="true" />
          </div>

          <h2
            style={{
              fontSize: '1.5rem',
              fontWeight: 700,
              color: 'var(--color-text, #111827)',
              marginBottom: '0.75rem',
            }}
          >
            Something unexpected happened
          </h2>

          <p
            style={{
              fontSize: '1rem',
              color: 'var(--color-text-secondary, #4b5563)',
              marginBottom: '1.5rem',
              lineHeight: 1.6,
            }}
          >
            Your health data and saved records are completely safe. You can refresh this view or return to the Dashboard.
          </p>

          <div
            style={{
              display: 'flex',
              gap: '1rem',
              flexWrap: 'wrap',
              justifyContent: 'center',
            }}
          >
            <Button
              variant="secondary"
              onClick={() => {
                this.handleReset()
                window.location.href = '/dashboard'
              }}
              icon={Home}
            >
              Return to Dashboard
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                this.handleReset()
                window.location.reload()
              }}
              icon={RotateCcw}
            >
              Try Again
            </Button>
          </div>
        </div>
      )
    }

    return this.props.children
  }
}
