import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase.js'
import { fetchUserProfile, isProfileComplete } from '../lib/profile.js'
import AuthLayout from '../components/layout/AuthLayout.jsx'
import Input from '../components/ui/Input.jsx'
import Button from '../components/ui/Button.jsx'
import Notice from '../components/ui/Notice.jsx'

export default function LoginPage() {
  const navigate = useNavigate()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  async function handleSubmit(event) {
    event.preventDefault()

    const data = new FormData(event.target)
    const email = data.get('email')?.trim()
    const password = data.get('password')

    if (!email || !password) {
      setError('Please enter both your email address and password.')
      return
    }

    setLoading(true)
    setError(null)

    const { data: signInData, error: signInError } = await supabase.auth.signInWithPassword({
      email,
      password,
    })

    if (signInError) {
      setLoading(false)
      setError(friendlyError(signInError.message))
      return
    }

    if (signInData?.user) {
      const { profile } = await fetchUserProfile(signInData.user.id)
      setLoading(false)
      if (isProfileComplete(profile)) {
        navigate('/dashboard')
      } else {
        navigate('/profile-setup')
      }
    } else {
      setLoading(false)
      navigate('/dashboard')
    }
  }

  function friendlyError(message) {
    if (!message) return 'Invalid email or password. Please try again.'
    const m = message.toLowerCase()
    if (m.includes('invalid login credentials') || m.includes('invalid credentials')) {
      return 'Incorrect email or password. Please try again.'
    }
    if (m.includes('email not confirmed')) {
      return 'Your email address has not been confirmed yet. Please check your inbox for the confirmation link.'
    }
    if (m.includes('network') || m.includes('fetch')) {
      return 'Could not reach the server. Check your internet connection and try again.'
    }
    return 'Invalid email or password. Please try again.'
  }

  return (
    <AuthLayout
      title="Welcome back"
      subtitle="Log in to see your health information."
      footer={<>New to HealBuddy? <Link to="/signup">Create an account</Link></>}
    >
      <form className="form-stack" onSubmit={handleSubmit}>
        <Input label="Email address" type="email" name="email" autoComplete="email" required />
        <Input label="Password" type="password" name="password" autoComplete="current-password" required />

        {error && (
          <Notice variant="warning">{error}</Notice>
        )}

        <Button type="submit" className="btn-block" disabled={loading}>
          {loading ? 'Logging in…' : 'Log in'}
        </Button>
      </form>
    </AuthLayout>
  )
}

