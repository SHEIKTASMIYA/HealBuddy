import { useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase.js'
import AuthLayout from '../components/layout/AuthLayout.jsx'
import Input from '../components/ui/Input.jsx'
import Button from '../components/ui/Button.jsx'
import Notice from '../components/ui/Notice.jsx'

export default function SignupPage() {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [success, setSuccess] = useState(false)

  async function handleSubmit(event) {
    event.preventDefault()

    // Read values directly from the form
    const data = new FormData(event.target)
    const email = data.get('email').trim()
    const password = data.get('password')

    setLoading(true)
    setError(null)

    const { error: signUpError } = await supabase.auth.signUp({ email, password })

    setLoading(false)

    if (signUpError) {
      // Surface a friendly message — never expose internal tokens or keys
      setError(friendlyError(signUpError.message))
      return
    }

    // Signup succeeded. Supabase may send a confirmation email before the
    // account is fully active, so we show a success notice rather than
    // navigating straight to the dashboard.
    setSuccess(true)
  }

  // Turn common Supabase error strings into plain language
  function friendlyError(message) {
    if (!message) return 'Something went wrong. Please try again.'
    const m = message.toLowerCase()
    if (m.includes('already registered') || m.includes('already exists')) {
      return 'An account with this email address already exists. Try logging in instead.'
    }
    if (m.includes('password') && m.includes('characters')) {
      return 'Your password must be at least 8 characters long.'
    }
    if (m.includes('invalid email')) {
      return 'Please enter a valid email address.'
    }
    if (m.includes('network') || m.includes('fetch')) {
      return 'Could not reach the server. Check your internet connection and try again.'
    }
    return 'Something went wrong. Please try again.'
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
