import { useState, useEffect } from 'react'
import { useNavigate, Navigate } from 'react-router-dom'
import { User, Phone, ShieldCheck, Heart } from 'lucide-react'
import { supabase } from '../lib/supabase.js'
import { fetchUserProfile, saveUserProfile, isProfileComplete } from '../lib/profile.js'
import Logo from '../components/ui/Logo.jsx'
import Card from '../components/ui/Card.jsx'
import Input from '../components/ui/Input.jsx'
import Button from '../components/ui/Button.jsx'
import Notice from '../components/ui/Notice.jsx'

export default function ProfileSetupPage() {
  const navigate = useNavigate()
  const [session, setSession] = useState(undefined)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [validationErrors, setValidationErrors] = useState({})

  // Form state
  const [fullName, setFullName] = useState('')
  const [dateOfBirth, setDateOfBirth] = useState('')
  const [gender, setGender] = useState('')
  const [phone, setPhone] = useState('')
  const [preferredLanguage, setPreferredLanguage] = useState('English')
  const [accountFor, setAccountFor] = useState('Myself')
  const [emergencyContactName, setEmergencyContactName] = useState('')
  const [emergencyContactRelationship, setEmergencyContactRelationship] = useState('')
  const [emergencyContactPhone, setEmergencyContactPhone] = useState('')

  useEffect(() => {
    async function loadAuthAndProfile() {
      const { data: { session: currentSession } } = await supabase.auth.getSession()
      setSession(currentSession)

      if (!currentSession?.user) {
        setLoading(false)
        return
      }

      // Check if profile is already complete
      const { profile } = await fetchUserProfile(currentSession.user.id)
      if (profile && isProfileComplete(profile)) {
        navigate('/dashboard', { replace: true })
        return
      }

      // Pre-fill existing fields if available
      if (profile) {
        if (profile.full_name) setFullName(profile.full_name)
        if (profile.date_of_birth) setDateOfBirth(profile.date_of_birth)
        if (profile.gender) setGender(profile.gender)
        if (profile.phone) setPhone(profile.phone)
        if (profile.preferred_language) setPreferredLanguage(profile.preferred_language)
        if (profile.account_for) setAccountFor(profile.account_for)
        if (profile.emergency_contact_name) setEmergencyContactName(profile.emergency_contact_name)
        if (profile.emergency_contact_relationship) setEmergencyContactRelationship(profile.emergency_contact_relationship)
        if (profile.emergency_contact_phone) setEmergencyContactPhone(profile.emergency_contact_phone)
      } else if (currentSession.user?.user_metadata) {
        const meta = currentSession.user.user_metadata
        const metaName = meta.full_name || meta.name
        if (metaName) setFullName(metaName)
      }

      setLoading(false)
    }

    loadAuthAndProfile()
  }, [navigate])

  async function handleLogout() {
    await supabase.auth.signOut()
    navigate('/login')
  }

  function validate() {
    const errs = {}
    if (!fullName.trim()) errs.fullName = 'Full name is required.'
    if (!dateOfBirth) errs.dateOfBirth = 'Date of birth is required.'
    if (!gender) errs.gender = 'Please select a gender.'
    if (!phone.trim()) errs.phone = 'Phone number is required.'
    if (!preferredLanguage) errs.preferredLanguage = 'Preferred language is required.'
    if (!accountFor) errs.accountFor = 'Please select who this account is for.'
    if (!emergencyContactName.trim()) errs.emergencyContactName = 'Emergency contact name is required.'
    if (!emergencyContactRelationship.trim()) errs.emergencyContactRelationship = 'Relationship is required.'
    if (!emergencyContactPhone.trim()) errs.emergencyContactPhone = 'Emergency contact phone number is required.'

    setValidationErrors(errs)
    return Object.keys(errs).length === 0
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setError(null)

    if (!validate()) {
      setError('Please fill in all required fields before continuing.')
      return
    }

    setSaving(true)

    const profileData = {
      full_name: fullName,
      date_of_birth: dateOfBirth,
      gender,
      phone,
      preferred_language: preferredLanguage,
      account_for: accountFor,
      emergency_contact_name: emergencyContactName,
      emergency_contact_relationship: emergencyContactRelationship,
      emergency_contact_phone: emergencyContactPhone,
    }

    const { error: saveError } = await saveUserProfile(session.user.id, profileData)

    if (saveError) {
      setSaving(false)
      // Check if failure is due to missing columns in database schema
      const isMissingColumns =
        saveError.message?.toLowerCase().includes('column') ||
        saveError.code === 'PGRST204'

      if (isMissingColumns) {
        setError(
          'Could not complete profile setup: The database schema is missing required onboarding columns (emergency contact and account details). Please update the database schema.'
        )
      } else {
        setError('Could not save your profile. Please check your connection and try again.')
      }
      return
    }

    setSaving(false)
    navigate('/dashboard', { replace: true })
  }

  // Still checking session on initial load
  if (loading || session === undefined) {
    return null
  }

  // Not authenticated: redirect to login
  if (!session) {
    return <Navigate to="/login" replace />
  }

  return (
    <div className="onboarding-page">
      <main className="onboarding-box">
        <div className="onboarding-header">
          <div className="auth-logo">
            <Logo />
          </div>
          <div className="onboarding-badge">
            <ShieldCheck size={16} aria-hidden="true" />
            <span>First-time setup</span>
          </div>
          <h1>Set up your HealBuddy profile</h1>
          <p>
            Please take a moment to provide these basic details. They help personalize your experience,
            organize your health history, and ensure you have an emergency contact on hand.
          </p>
        </div>

        <form className="form-stack" onSubmit={handleSubmit} noValidate>
          {error && (
            <Notice variant="warning" role="alert">
              {error}
            </Notice>
          )}

          {/* Section 1: Personal Details */}
          <Card title="Personal details" icon={User}>
            <p className="field-hint" style={{ marginBottom: 'var(--space-3)' }}>
              All fields are required to help organize your health records.
            </p>

            <div className="form-grid">
              <Input
                label="Full name"
                name="fullName"
                autoComplete="name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                error={validationErrors.fullName}
                required
              />

              <Input
                label="Date of birth"
                type="date"
                name="dateOfBirth"
                value={dateOfBirth}
                max={new Date().toISOString().split('T')[0]}
                onChange={(e) => setDateOfBirth(e.target.value)}
                error={validationErrors.dateOfBirth}
                required
              />

              <Input
                label="Gender"
                as="select"
                name="gender"
                value={gender}
                onChange={(e) => setGender(e.target.value)}
                error={validationErrors.gender}
                required
              >
                <option value="">Select gender</option>
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Prefer not to say">Prefer not to say</option>
                <option value="Other">Other</option>
              </Input>

              <Input
                label="Phone number"
                type="tel"
                name="phone"
                autoComplete="tel"
                placeholder="e.g. 9876543210"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                error={validationErrors.phone}
                required
              />

              <Input
                label="Preferred language"
                as="select"
                name="preferredLanguage"
                value={preferredLanguage}
                onChange={(e) => setPreferredLanguage(e.target.value)}
                error={validationErrors.preferredLanguage}
                required
              >
                <option value="English">English</option>
                <option value="Hindi">Hindi</option>
                <option value="Telugu">Telugu</option>
              </Input>
            </div>

            <fieldset className="choice-group" style={{ marginTop: 'var(--space-3)' }}>
              <legend>Who is this account for? <span style={{ color: 'var(--color-error)' }}>*</span></legend>
              <div className="choice-options" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
                <label className="choice">
                  <input
                    type="radio"
                    name="accountFor"
                    value="Myself"
                    checked={accountFor === 'Myself'}
                    onChange={(e) => setAccountFor(e.target.value)}
                  />
                  <div>
                    <strong>Myself</strong>
                    <small>I am tracking my own health</small>
                  </div>
                </label>
                <label className="choice">
                  <input
                    type="radio"
                    name="accountFor"
                    value="A family member I care for"
                    checked={accountFor === 'A family member I care for'}
                    onChange={(e) => setAccountFor(e.target.value)}
                  />
                  <div>
                    <strong>A family member</strong>
                    <small>I care for a parent, child, or relative</small>
                  </div>
                </label>
              </div>
              {validationErrors.accountFor && (
                <p className="field-error" style={{ marginTop: 'var(--space-1)' }}>
                  {validationErrors.accountFor}
                </p>
              )}
            </fieldset>
          </Card>

          {/* Section 2: Emergency Contact */}
          <Card title="Emergency contact" icon={Phone}>
            <p className="field-hint" style={{ marginBottom: 'var(--space-3)' }}>
              Someone trusted your doctors or care providers can contact if needed.
            </p>

            <div className="form-grid">
              <Input
                label="Contact name"
                name="emergencyContactName"
                placeholder="e.g. Priya Sharma"
                value={emergencyContactName}
                onChange={(e) => setEmergencyContactName(e.target.value)}
                error={validationErrors.emergencyContactName}
                required
              />

              <Input
                label="Relationship"
                name="emergencyContactRelationship"
                placeholder="e.g. Spouse, Parent, Daughter"
                value={emergencyContactRelationship}
                onChange={(e) => setEmergencyContactRelationship(e.target.value)}
                error={validationErrors.emergencyContactRelationship}
                required
              />

              <div style={{ gridColumn: '1 / -1' }}>
                <Input
                  label="Contact phone number"
                  type="tel"
                  name="emergencyContactPhone"
                  placeholder="e.g. 9876543210"
                  value={emergencyContactPhone}
                  onChange={(e) => setEmergencyContactPhone(e.target.value)}
                  error={validationErrors.emergencyContactPhone}
                  required
                />
              </div>
            </div>
          </Card>

          <Notice variant="info">
            <Heart size={18} style={{ display: 'inline', marginRight: '6px', verticalAlign: 'text-bottom' }} />
            Your information is stored privately and securely. You can update these details anytime from your profile settings.
          </Notice>

          <Button type="submit" className="btn-block" disabled={saving}>
            {saving ? 'Saving profile…' : 'Complete profile & continue'}
          </Button>
        </form>

        <div className="onboarding-footer">
          <p className="auth-back">
            <button
              type="button"
              className="btn btn-ghost"
              onClick={handleLogout}
              style={{ fontSize: 'var(--text-sm)' }}
            >
              Sign out of this account
            </button>
          </p>
        </div>
      </main>
    </div>
  )
}
