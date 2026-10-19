import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase.js'
import {
  validateSignupInput,
  friendlyAuthError,
  evaluateSignupResponse,
} from '../lib/authHelpers.js'
import AuthLayout from '../components/layout/AuthLayout.jsx'
import Input from '../components/ui/Input.jsx'
import Button from '../components/ui/Button.jsx'
import Notice from '../components/ui/Notice.jsx'

export default function SignupPage() {
  const navigate = useNavigate()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [success, setSuccess] = useState(false)

  async function handleSubmit(event) {
    event.preventDefault()

    // Read values directly from the form
    const data = new FormData(event.target)
    const name = (data.get('name') || '').trim()
    const email = (data.get('email') || '').trim()
    const password = data.get('password') || ''

    // 1. Client-side input validation
    const validation = validateSignupInput({ name, email, password })
    if (!validation.isValid) {
      setError(validation.error)
      return
    }

    setLoading(true)
    setError(null)

    try {
      // 2. Dispatch Supabase signup with user metadata
      const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            full_name: name,
            name: name,
          },
        },
      })

      // 3. Evaluate outcome including duplicate detection and session state
      const result = evaluateSignupResponse({ signUpData, signUpError })

      if (result.outcome === 'error' || result.outcome === 'duplicate') {
        setLoading(false)
        setError(result.error)
        return
      }

      // If user is immediately authenticated (auto-confirm or email verification disabled)
      if (result.outcome === 'authenticated') {
        try {
          if (name && result.user?.id) {
            await supabase.from('profiles').upsert({
              id: result.user.id,
              full_name: name,
              updated_at: new Date().toISOString(),
            })
          }
        } catch {
          // Non-fatal: profile setup will capture remaining onboarding
        }
        setLoading(false)
        navigate('/profile-setup', { replace: true })
        return
      }

      // 4. Confirmation email flow
      setLoading(false)
      setSuccess(true)
    } catch (err) {
      setLoading(false)
      setError(friendlyAuthError(err))
    }
  }

  // After a successful signup show only the confirmation message
  if (success) {
    return (
      <AuthLayout
        title="Check your email"
        subtitle="Your account has been created."
        footer={<>Already confirmed? <Link to="/login">Log in</Link></>}
      >
        <Notice>
          We have sent a confirmation link to your email address. Please open it
          to activate your account, then log in.
        </Notice>
        <p style={{ marginTop: '1rem', fontSize: 'var(--text-sm)', color: 'var(--color-text-muted)' }}>
          If the email does not arrive within a few minutes, check your spam folder.
        </p>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout
      title="Create your account"
      subtitle="It only takes a minute."
      footer={<>Already have an account? <Link to="/login">Log in</Link></>}
    >
      <form className="form-stack" onSubmit={handleSubmit}>
        <Input label="Full name" name="name" autoComplete="name" required />
        <Input label="Email address" type="email" name="email" autoComplete="email" required />
        <Input
          label="Password"
          type="password"
          name="password"
          autoComplete="new-password"
          hint="Use at least 8 characters."
          minLength={8}
          required
        />
        <label className="choice">
          <input type="checkbox" name="understand" required />
          <span>I understand HealBuddy gives general information and does not replace a doctor.</span>
        </label>

        {error && (
          <Notice variant="warning">{error}</Notice>
        )}

        <Button type="submit" className="btn-block" disabled={loading}>
          {loading ? 'Creating account…' : 'Create account'}
        </Button>
      </form>
    </AuthLayout>
  )
}
