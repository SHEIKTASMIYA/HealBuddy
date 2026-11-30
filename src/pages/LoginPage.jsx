import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { UserCheck } from 'lucide-react'
import { supabase, isSupabaseConfigured } from '../lib/supabase.js'
import { fetchUserProfile, isProfileComplete } from '../lib/profile.js'
import { authenticateWithPassword, friendlyLoginError } from '../lib/authHelpers.js'
import { signInToDemoAccount } from '../lib/demoAuth.js'
import AuthLayout from '../components/layout/AuthLayout.jsx'
import Input from '../components/ui/Input.jsx'
import Button from '../components/ui/Button.jsx'
import Notice from '../components/ui/Notice.jsx'

export default function LoginPage() {
  const navigate = useNavigate()
  const [authMode, setAuthMode] = useState(null) // null | 'login' | 'demo'
  const [error, setError] = useState(null) // null | { source: 'login' | 'demo', message: string }
  const inFlightRef = useRef(false)

  const isSubmitting = authMode !== null

  async function executeAuth(source, authTask) {
    if (inFlightRef.current) return

    setError(null)
    inFlightRef.current = true
    setAuthMode(source)

    try {
      const result = await authTask()
      inFlightRef.current = false
      setAuthMode(null)

      if (!result.ok) {
        setError({ source, message: result.error })
        return
      }

      navigate(result.redirectTo)
    } catch (err) {
      inFlightRef.current = false
      setAuthMode(null)
      setError({
        source,
        message: friendlyLoginError(err, {
          isDemo: source === 'demo',
          supabaseConfigured: isSupabaseConfigured,
        }),
      })
    }
  }

  async function handleSubmit(event) {
    event.preventDefault()

    const data = new FormData(event.target)
    const email = data.get('email')?.trim()
    const password = data.get('password')

    await executeAuth('login', () =>
      authenticateWithPassword({
        supabaseClient: supabase,
        fetchProfileFn: fetchUserProfile,
        isProfileCompleteFn: isProfileComplete,
        email,
        password,
        isDemo: false,
        supabaseConfigured: isSupabaseConfigured,
      })
    )
  }

  async function handleDemoLogin() {
    await executeAuth('demo', signInToDemoAccount)
  }

  return (
    <AuthLayout
      title="Welcome back"
      subtitle="Log in to see your health information."
      footer={<>New to HealBuddy? <Link to="/signup">Create an account</Link></>}
    >
      <section className="auth-demo-box" aria-label="Demo account access">
        <p className="auth-demo-text">
          Explore HealBuddy using our demo account. No registration required.
        </p>

        {error?.source === 'demo' && (
          <Notice variant="warning" role="alert">{error.message}</Notice>
        )}

        <Button
          type="button"
          variant="secondary"
          icon={UserCheck}
          className="btn-block auth-demo-btn"
          onClick={handleDemoLogin}
          disabled={isSubmitting}
          aria-busy={authMode === 'demo'}
        >
          {authMode === 'demo' ? 'Signing into demo…' : 'Try Demo Account'}
        </Button>
      </section>

      <div className="auth-divider" role="separator">
        <span>or log in with email</span>
      </div>

      <form className="form-stack" onSubmit={handleSubmit}>
        <Input label="Email address" type="email" name="email" autoComplete="email" required />
        <Input label="Password" type="password" name="password" autoComplete="current-password" required />

        {error?.source === 'login' && (
          <Notice variant="warning" role="alert">{error.message}</Notice>
        )}

        <Button
          type="submit"
          className="btn-block"
          disabled={isSubmitting}
          aria-busy={authMode === 'login'}
        >
          {authMode === 'login' ? 'Logging in…' : 'Log in'}
        </Button>
      </form>
    </AuthLayout>
  )
}

