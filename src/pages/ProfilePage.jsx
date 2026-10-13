import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { User, Phone, Edit3, CheckCircle } from 'lucide-react'
import { supabase } from '../lib/supabase.js'
import { fetchUserProfile, saveUserProfile } from '../lib/profile.js'
import { useVoiceAssistant } from '../context/VoiceAssistantContext.jsx'
import PageHeader from '../components/ui/PageHeader.jsx'
import Card from '../components/ui/Card.jsx'
import Input from '../components/ui/Input.jsx'
import Button from '../components/ui/Button.jsx'
import Notice from '../components/ui/Notice.jsx'
import EmptyState from '../components/ui/EmptyState.jsx'

function formatDate(dateStr) {
  if (!dateStr) return '—'
  try {
    const [year, month, day] = dateStr.split('-')
    if (year && month && day) {
      const date = new Date(Number(year), Number(month) - 1, Number(day))
      return date.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })
    }
    return dateStr
  } catch {
    return dateStr
  }
}

export default function ProfilePage() {
  const [session, setSession] = useState(null)
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(true)
  const [isEditing, setIsEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [successMessage, setSuccessMessage] = useState(null)
  const [validationErrors, setValidationErrors] = useState({})

  let registerPageActions = null
  try {
    const voiceCtx = useVoiceAssistant()
    registerPageActions = voiceCtx?.registerPageActions
  } catch {
    // ignore if outside VoiceAssistantProvider
  }

  // Editable form state
  const [formData, setFormData] = useState({
    full_name: '',
    date_of_birth: '',
    gender: '',
    phone: '',
    preferred_language: 'English',
    account_for: 'Myself',
    emergency_contact_name: '',
    emergency_contact_relationship: '',
    emergency_contact_phone: '',
  })

  useEffect(() => {
    async function loadProfile() {
      setLoading(true)
      setError(null)

      const { data: { session: currentSession } } = await supabase.auth.getSession()
      setSession(currentSession)

      if (!currentSession?.user) {
        setLoading(false)
        return
      }

      const { profile: loadedProfile, error: loadError } = await fetchUserProfile(currentSession.user.id)

      if (loadError) {
        setError('Could not load your profile information. Please refresh the page to try again.')
      } else if (loadedProfile) {
        setProfile(loadedProfile)
        setFormData({
          full_name: loadedProfile.full_name || '',
          date_of_birth: loadedProfile.date_of_birth || '',
          gender: loadedProfile.gender || '',
          phone: loadedProfile.phone || '',
          preferred_language: loadedProfile.preferred_language || 'English',
          account_for: loadedProfile.account_for || 'Myself',
          emergency_contact_name: loadedProfile.emergency_contact_name || '',
          emergency_contact_relationship: loadedProfile.emergency_contact_relationship || '',
          emergency_contact_phone: loadedProfile.emergency_contact_phone || '',
        })
      }

      setLoading(false)
    }

    loadProfile()
  }, [])

  function handleStartEdit() {
    if (profile) {
      setFormData({
        full_name: profile.full_name || '',
        date_of_birth: profile.date_of_birth || '',
        gender: profile.gender || '',
        phone: profile.phone || '',
        preferred_language: profile.preferred_language || 'English',
        account_for: profile.account_for || 'Myself',
        emergency_contact_name: profile.emergency_contact_name || '',
        emergency_contact_relationship: profile.emergency_contact_relationship || '',
        emergency_contact_phone: profile.emergency_contact_phone || '',
      })
    }
    setValidationErrors({})
    setError(null)
    setSuccessMessage(null)
    setIsEditing(true)
  }

  function handleCancel() {
    if (profile) {
      setFormData({
        full_name: profile.full_name || '',
        date_of_birth: profile.date_of_birth || '',
        gender: profile.gender || '',
        phone: profile.phone || '',
        preferred_language: profile.preferred_language || 'English',
        account_for: profile.account_for || 'Myself',
        emergency_contact_name: profile.emergency_contact_name || '',
        emergency_contact_relationship: profile.emergency_contact_relationship || '',
        emergency_contact_phone: profile.emergency_contact_phone || '',
      })
    }
    setValidationErrors({})
    setError(null)
    setIsEditing(false)
  }

  // Register page actions with Voice Assistant
  useEffect(() => {
    if (typeof registerPageActions === 'function') {
      const unregister = registerPageActions({
        openEditProfile: () => {
          handleStartEdit()
        },
        updateProfileFields: (fields = {}) => {
          setIsEditing(true)
          setFormData((prev) => ({
            ...prev,
            ...(fields || {}),
          }))
        },
        saveProfile: async (overrideFields = {}) => {
          const toSave = {
            ...formData,
            ...(overrideFields || {}),
          }
          if (!toSave.full_name?.trim()) {
            return { success: false, error: 'Full name is required.' }
          }
          if (!session?.user?.id) {
            return { success: false, error: 'Session expired. Please log in again.' }
          }
          setSaving(true)
          const { data: updatedProfile, error: saveErr } = await saveUserProfile(
            session.user.id,
            toSave
          )
          setSaving(false)
          if (saveErr) {
            return {
              success: false,
              error: saveErr.message || 'Could not update profile.',
            }
          }
          setProfile(updatedProfile || { ...profile, ...toSave })
          setFormData(toSave)
          setIsEditing(false)
          setSuccessMessage('Your profile has been successfully updated.')
          return { success: true, data: updatedProfile || toSave }
        },
        cancelEdit: () => {
          handleCancel()
        },
      })
      return () => {
        if (typeof unregister === 'function') unregister()
      }
    }
  }, [registerPageActions, session, formData, profile])

  function validate() {
    const errs = {}
    if (!formData.full_name.trim()) errs.full_name = 'Full name is required.'
    if (!formData.date_of_birth) errs.date_of_birth = 'Date of birth is required.'
    if (!formData.gender) errs.gender = 'Please select a gender.'
    if (!formData.phone.trim()) errs.phone = 'Phone number is required.'
    if (!formData.preferred_language) errs.preferred_language = 'Preferred language is required.'
    if (!formData.account_for) errs.account_for = 'Please select who this account is for.'
    if (!formData.emergency_contact_name.trim()) errs.emergency_contact_name = 'Emergency contact name is required.'
    if (!formData.emergency_contact_relationship.trim()) errs.emergency_contact_relationship = 'Relationship is required.'
    if (!formData.emergency_contact_phone.trim()) errs.emergency_contact_phone = 'Contact phone number is required.'

    setValidationErrors(errs)
    return Object.keys(errs).length === 0
  }

  async function handleSave(event) {
    event.preventDefault()
    setError(null)
    setSuccessMessage(null)

    if (!validate()) {
      setError('Please fill in all required fields before saving.')
      return
    }

    if (!session?.user?.id) {
      setError('Session expired. Please log in again.')
      return
    }

    setSaving(true)

    const { data: updatedProfile, error: saveError } = await saveUserProfile(session.user.id, {
      ...formData,
    })

    setSaving(false)

    if (saveError) {
      setError('Could not update your profile. Please check your connection and try again.')
      return
    }

    setProfile(updatedProfile || { ...profile, ...formData })
    setIsEditing(false)
    setSuccessMessage('Your profile has been successfully updated.')
  }

  if (loading) {
    return (
      <div>
        <PageHeader
          title="My Profile"
          description="Your personal health details and emergency contact."
        />
        <EmptyState>
          <p style={{ margin: 0 }}>Loading your profile details…</p>
        </EmptyState>
      </div>
    )
  }

  if (!profile && !error) {
    return (
      <div>
        <PageHeader
          title="My Profile"
          description="Your personal health details and emergency contact."
        />
        <EmptyState>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1rem', padding: '1rem 0' }}>
            <h3 style={{ margin: 0, color: 'var(--color-text)' }}>No profile found</h3>
            <p style={{ margin: 0 }}>You haven’t completed profile setup yet.</p>
            <Button to="/profile-setup">Complete Profile Setup</Button>
          </div>
        </EmptyState>
      </div>
    )
  }

  return (
    <div>
      <PageHeader
        title="My Profile"
        description={
          isEditing
            ? 'Update your personal health details and emergency contacts below.'
            : 'Your personal health details and emergency contact.'
        }
        actions={
          !isEditing && profile && (
            <Button icon={Edit3} onClick={handleStartEdit}>
              Edit Profile
            </Button>
          )
        }
      />

      {successMessage && !isEditing && (
        <div style={{ marginBottom: 'var(--space-4)' }}>
          <Notice variant="info">
            <CheckCircle size={18} style={{ display: 'inline', marginRight: '6px', verticalAlign: 'text-bottom' }} />
            {successMessage}
          </Notice>
        </div>
      )}

      {error && (
        <div style={{ marginBottom: 'var(--space-4)' }}>
          <Notice variant="warning" role="alert">
            {error}
          </Notice>
        </div>
      )}

      {isEditing ? (
        /* Edit Mode Form */
        <form className="stack" onSubmit={handleSave} noValidate>
          <Card title="Personal details" icon={User}>
            <p className="field-hint" style={{ marginBottom: 'var(--space-3)' }}>
              All fields are required.
            </p>

            <div className="form-grid">
              <Input
                label="Full name"
                name="fullName"
                autoComplete="name"
                value={formData.full_name}
                onChange={(e) => setFormData({ ...formData, full_name: e.target.value })}
                error={validationErrors.full_name}
                required
              />

              <Input
                label="Date of birth"
                type="date"
                name="dateOfBirth"
                value={formData.date_of_birth}
                max={new Date().toISOString().split('T')[0]}
                onChange={(e) => setFormData({ ...formData, date_of_birth: e.target.value })}
                error={validationErrors.date_of_birth}
                required
              />

              <Input
                label="Gender"
                as="select"
                name="gender"
                value={formData.gender}
                onChange={(e) => setFormData({ ...formData, gender: e.target.value })}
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
                value={formData.phone}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                error={validationErrors.phone}
                required
              />

              <Input
                label="Preferred language"
                as="select"
                name="preferredLanguage"
                value={formData.preferred_language}
                onChange={(e) => setFormData({ ...formData, preferred_language: e.target.value })}
                error={validationErrors.preferred_language}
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
                    checked={formData.account_for === 'Myself'}
                    onChange={(e) => setFormData({ ...formData, account_for: e.target.value })}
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
                    checked={formData.account_for === 'A family member I care for'}
                    onChange={(e) => setFormData({ ...formData, account_for: e.target.value })}
                  />
                  <div>
                    <strong>A family member</strong>
                    <small>I care for a parent, child, or relative</small>
                  </div>
                </label>
              </div>
              {validationErrors.account_for && (
                <p className="field-error" style={{ marginTop: 'var(--space-1)' }}>
                  {validationErrors.account_for}
                </p>
              )}
            </fieldset>
          </Card>

          <Card title="Emergency contact" icon={Phone}>
            <p className="field-hint" style={{ marginBottom: 'var(--space-3)' }}>
              Someone trusted your doctors or care providers can contact if needed.
            </p>

            <div className="form-grid">
              <Input
                label="Contact name"
                name="emergencyContactName"
                value={formData.emergency_contact_name}
                onChange={(e) => setFormData({ ...formData, emergency_contact_name: e.target.value })}
                error={validationErrors.emergency_contact_name}
                required
              />

              <Input
                label="Relationship"
                name="emergencyContactRelationship"
                placeholder="e.g. Spouse, Parent, Daughter"
                value={formData.emergency_contact_relationship}
                onChange={(e) => setFormData({ ...formData, emergency_contact_relationship: e.target.value })}
                error={validationErrors.emergency_contact_relationship}
                required
              />

              <div style={{ gridColumn: '1 / -1' }}>
                <Input
                  label="Contact phone number"
                  type="tel"
                  name="emergencyContactPhone"
                  value={formData.emergency_contact_phone}
                  onChange={(e) => setFormData({ ...formData, emergency_contact_phone: e.target.value })}
                  error={validationErrors.emergency_contact_phone}
                  required
                />
              </div>
            </div>
          </Card>

          <div className="profile-actions-bar">
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving changes…' : 'Save changes'}
            </Button>
            <Button variant="secondary" type="button" onClick={handleCancel} disabled={saving}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        /* Display Mode (Read-Only) */
        <div className="stack">
          <Card title="Personal details" icon={User}>
            <div className="profile-details-grid">
              <div className="profile-detail">
                <span className="profile-detail-label">Full name</span>
                <span className="profile-detail-value">{profile?.full_name || '—'}</span>
              </div>

              <div className="profile-detail">
                <span className="profile-detail-label">Date of birth</span>
                <span className="profile-detail-value">{formatDate(profile?.date_of_birth)}</span>
              </div>

              <div className="profile-detail">
                <span className="profile-detail-label">Gender</span>
                <span className="profile-detail-value">{profile?.gender || '—'}</span>
              </div>

              <div className="profile-detail">
                <span className="profile-detail-label">Phone number</span>
                <span className="profile-detail-value">{profile?.phone || '—'}</span>
              </div>

              <div className="profile-detail">
                <span className="profile-detail-label">Preferred language</span>
                <span className="profile-detail-value">{profile?.preferred_language || '—'}</span>
              </div>

              <div className="profile-detail" style={{ gridColumn: '1 / -1' }}>
                <span className="profile-detail-label">Who this account is for</span>
                <span className="profile-detail-value">{profile?.account_for || '—'}</span>
              </div>
            </div>
          </Card>

          <Card title="Emergency contact" icon={Phone}>
            <div className="profile-details-grid">
              <div className="profile-detail">
                <span className="profile-detail-label">Contact name</span>
                <span className="profile-detail-value">{profile?.emergency_contact_name || '—'}</span>
              </div>

              <div className="profile-detail">
                <span className="profile-detail-label">Relationship</span>
                <span className="profile-detail-value">{profile?.emergency_contact_relationship || '—'}</span>
              </div>

              <div className="profile-detail" style={{ gridColumn: '1 / -1' }}>
                <span className="profile-detail-label">Contact phone number</span>
                <span className="profile-detail-value">{profile?.emergency_contact_phone || '—'}</span>
              </div>
            </div>
          </Card>
        </div>
      )}
    </div>
  )
}
