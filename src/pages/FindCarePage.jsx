import { useState, useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import {
  AlertTriangle,
  PhoneCall,
  Activity,
  MapPin,
  Navigation,
  Building2,
  Compass,
  ExternalLink,
} from 'lucide-react'
import { supabase } from '../lib/supabase.js'
import { getSpecialistRecommendation } from '../lib/specialistRecommendations.js'
import PageHeader from '../components/ui/PageHeader.jsx'
import Card from '../components/ui/Card.jsx'
import Badge from '../components/ui/Badge.jsx'
import Button from '../components/ui/Button.jsx'
import Input from '../components/ui/Input.jsx'
import Notice from '../components/ui/Notice.jsx'
import EmptyState from '../components/ui/EmptyState.jsx'

const careLevels = [
  { id: 1, badge: 'error', label: 'Emergency', title: 'Get emergency help now', examples: 'Severe chest pain, trouble breathing, fainting, heavy bleeding, signs of a stroke.' },
  { id: 2, badge: 'warning', label: 'Urgent', title: 'Seek care today', examples: 'A fever that will not go down, a deep cut, strong pain, being unable to keep fluids down.' },
  { id: 3, badge: 'info', label: 'Soon', title: 'See a doctor in the next few days', examples: 'Symptoms lasting more than a few days, new changes in your body, follow-up after a report.' },
  { id: 4, badge: 'success', label: 'Routine', title: 'Plan a regular visit or ask a pharmacist', examples: 'Check-ups, vaccines, questions about medicines or everyday health.' },
]

/**
 * Safely extracts assessment metadata from a saved symptom record.
 * Does NOT infer urgency from severity 1-10.
 * Does NOT use an LLM.
 * Falls back safely to neutral/non-urgent presentation when no recognizable safety state exists.
 */
function extractAssessmentMetadata(record) {
  if (!record) return null

  let safetyState = null
  let careCategory = null

  // 1. Check direct table columns if present
  const directSafety = record.safety_state || record.safety_status
  if (directSafety && typeof directSafety === 'string') {
    const trimmed = directSafety.trim().toUpperCase()
    if (['NORMAL', 'CAUTION', 'URGENT'].includes(trimmed)) {
      safetyState = trimmed
    }
  }

  if (record.care_category && typeof record.care_category === 'string') {
    careCategory = record.care_category.trim()
  }

  // 2. Parse serialized metadata from notes if present
  if (record.notes && typeof record.notes === 'string') {
    if (!safetyState) {
      const safetyMatch = record.notes.match(/Safety status:\s*(NORMAL|CAUTION|URGENT)/i)
      if (safetyMatch && safetyMatch[1]) {
        safetyState = safetyMatch[1].toUpperCase()
      }
    }

    if (!careCategory) {
      const careMatch = record.notes.match(/(?:Care category|Healthcare professional to consider|Healthcare professional):\s*([^\n\r]+)/i)
      if (careMatch && careMatch[1]) {
        careCategory = careMatch[1].trim()
      }
    }
  }

  // Established fallback care category in HealBuddy
  if (!careCategory) {
    const rec = getSpecialistRecommendation({
      symptomName: record.symptom_name,
      safetyResult: safetyState ? { state: safetyState } : null,
    })
    careCategory = rec.category || 'General Physician / Primary Care'
  }

  return {
    symptomName: record.symptom_name || 'Recorded symptom',
    safetyState, // 'NORMAL' | 'CAUTION' | 'URGENT' | null
    careCategory,
    source: 'database',
  }
}

/**
 * Safely constructs a Google Maps search URL for finding care options.
 * Does NOT send symptom names, answers, severity, health history, or user identity.
 * Only sends the healthcare professional category and location (coords or city/area).
 */
function buildGoogleMapsSearchUrl(careCategory, locationData) {
  const categoryTerm = careCategory?.trim() || 'Doctor or clinic'
  const searchBase =
    categoryTerm.toLowerCase().includes('clinic') ||
    categoryTerm.toLowerCase().includes('physician') ||
    categoryTerm.toLowerCase().includes('doctor')
      ? categoryTerm
      : `${categoryTerm} clinic`

  let query = searchBase

  if (locationData?.type === 'device' && locationData.coords) {
    const lat = Number(locationData.coords.latitude).toFixed(5)
    const lng = Number(locationData.coords.longitude).toFixed(5)
    query = `${searchBase} near ${lat},${lng}`
  } else if (locationData?.type === 'manual' && locationData.city) {
    const locationPart = locationData.area
      ? `${locationData.area}, ${locationData.city}`
      : locationData.city
    query = `${searchBase} in ${locationPart}`
  }

  const params = new URLSearchParams()
  params.set('api', '1')
  params.set('query', query)

  return `https://www.google.com/maps/search/?${params.toString()}`
}

export default function FindCarePage() {
  const location = useLocation()
  const routeState = location.state

  // Determine if valid route state exists
  const hasRouteState = Boolean(routeState?.symptomName)

  let initialActiveSymptom = null
  if (hasRouteState) {
    let routeSafetyState = null
    if (routeState.safetyState && typeof routeState.safetyState === 'string') {
      const trimmed = routeState.safetyState.trim().toUpperCase()
      if (['NORMAL', 'CAUTION', 'URGENT'].includes(trimmed)) {
        routeSafetyState = trimmed
      }
    }

    initialActiveSymptom = {
      symptomName: routeState.symptomName,
      safetyState: routeSafetyState,
      careCategory:
        routeState.careCategory ||
        getSpecialistRecommendation({
          symptomName: routeState.symptomName,
          safetyResult: routeSafetyState ? { state: routeSafetyState } : null,
        }).category ||
        'General Physician / Primary Care',
      source: 'route',
    }
  }

  const [activeSymptom, setActiveSymptom] = useState(initialActiveSymptom)
  const [loading, setLoading] = useState(!hasRouteState)
  const [error, setError] = useState(null)

  // ─── Location State (Kept in component memory only - never persisted) ───
  const [locationData, setLocationData] = useState(null) // { type: 'device', coords: { latitude, longitude } } | { type: 'manual', city, area }
  const [isLocating, setIsLocating] = useState(false)
  const [locationError, setLocationError] = useState(null)
  const [showManualForm, setShowManualForm] = useState(false)
  const [manualCity, setManualCity] = useState('')
  const [manualArea, setManualArea] = useState('')
  const [manualValidationError, setManualValidationError] = useState('')

  useEffect(() => {
    // If valid route state is already present, do not refactor or query DB
    if (hasRouteState) {
      return
    }

    let isMounted = true

    async function loadLatestSymptom() {
      setLoading(true)
      setError(null)

      try {
        const { data: { session } } = await supabase.auth.getSession()
        const userId = session?.user?.id

        if (!userId) {
          if (isMounted) {
            setActiveSymptom(null)
            setLoading(false)
          }
          return
        }

        const { data, error: queryError } = await supabase
          .from('symptoms')
          .select('*')
          .eq('user_id', userId)
          .order('created_at', { ascending: false })
          .limit(1)

        if (queryError) {
          throw queryError
        }

        if (!isMounted) return

        if (data && data.length > 0) {
          const parsed = extractAssessmentMetadata(data[0])
          setActiveSymptom(parsed)
        } else {
          setActiveSymptom(null)
        }
      } catch (err) {
        if (isMounted) {
          // Display user-friendly error without exposing raw database/auth details
          setError('Could not retrieve your latest symptom record. You can still use the general care guide below.')
        }
      } finally {
        if (isMounted) {
          setLoading(false)
        }
      }
    }

    loadLatestSymptom()

    return () => {
      isMounted = false
    }
  }, [hasRouteState])

  // ─── Location Handlers ──────────────────────────────────────────────────
  function handleUseDeviceLocation() {
    setLocationError(null)
    setManualValidationError('')

    // Check if geolocation is supported
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setLocationError('Device geolocation is not supported in this browser. Please enter your location manually below.')
      setShowManualForm(true)
      return
    }

    setIsLocating(true)

    navigator.geolocation.getCurrentPosition(
      (position) => {
        setIsLocating(false)
        setLocationError(null)
        setShowManualForm(false)
        // Store in component state only - never save to localStorage, cookies, or database
        setLocationData({
          type: 'device',
          coords: {
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
          },
        })
      },
      (geoError) => {
        setIsLocating(false)
        // Display friendly error without logging sensitive values or error details
        let friendlyMsg = 'Could not access device location. Please enter your city or locality manually below.'
        if (geoError && geoError.code === 1) {
          friendlyMsg = 'Location permission was not granted. You can enter your city or area manually below.'
        } else if (geoError && geoError.code === 2) {
          friendlyMsg = 'Location information is currently unavailable from your device. You can enter your city manually below.'
        } else if (geoError && geoError.code === 3) {
          friendlyMsg = 'Location request timed out. You can try again or enter your city manually below.'
        }
        setLocationError(friendlyMsg)
        setShowManualForm(true)
      },
      {
        enableHighAccuracy: false,
        timeout: 10000,
        maximumAge: 60000,
      }
    )
  }

  function handleSaveManualLocation(e) {
    if (e) e.preventDefault()
    const trimmedCity = manualCity.trim()
    const trimmedArea = manualArea.trim()

    if (!trimmedCity) {
      setManualValidationError('Please enter a city or town name.')
      return
    }

    setManualValidationError('')
    setLocationError(null)
    setShowManualForm(false)
    // Kept in component state only - never sent to external servers in this step
    setLocationData({
      type: 'manual',
      city: trimmedCity,
      area: trimmedArea,
    })
  }

  function handleEditManualLocation() {
    if (locationData?.type === 'manual') {
      setManualCity(locationData.city || '')
      setManualArea(locationData.area || '')
    }
    setManualValidationError('')
    setLocationError(null)
    setShowManualForm(true)
  }

  function handleClearLocation() {
    setLocationData(null)
    setLocationError(null)
    setShowManualForm(false)
    setManualCity('')
    setManualArea('')
    setManualValidationError('')
  }

  const isUrgent = activeSymptom?.safetyState === 'URGENT'
  const careCategoryForSearch = activeSymptom?.careCategory || 'General Physician / Primary Care'
  const googleMapsUrl = buildGoogleMapsSearchUrl(careCategoryForSearch, locationData)

  return (
    <div>
      <PageHeader
        title="Find Care"
        description="Not sure where to turn? These general guides can help you think about how quickly to seek care and what kind."
      />

      {/* ─── 1. URGENT EMERGENCY SECTION (When latest symptom is URGENT) ─── */}
      {isUrgent && (
        <div className="symptom-urgent-card" role="alert" style={{ marginBottom: '1.5rem' }}>
          <div className="symptom-urgent-header">
            <div className="symptom-urgent-icon-wrap">
              <AlertTriangle size={24} className="symptom-urgent-icon" aria-hidden="true" />
            </div>
            <div>
              <h3 className="symptom-urgent-title">Urgent medical attention may be required</h3>
              <p className="symptom-urgent-subtitle">
                The assessment for <strong>{activeSymptom.symptomName}</strong> indicated warning signs that may require urgent or emergency medical evaluation.
              </p>
            </div>
          </div>

          <div className="symptom-urgent-reasons-box" style={{ background: '#ffffff', border: '1px solid #fee2e2' }}>
            <h4 className="symptom-urgent-reasons-title" style={{ color: '#991b1b', marginBottom: '0.25rem' }}>
              India Emergency Service: 112
            </h4>
            <p style={{ margin: 0, fontSize: '0.9375rem', fontWeight: 600, color: '#1e293b' }}>
              Call 112 for immediate emergency response
            </p>
            <p style={{ margin: '0.35rem 0 0', fontSize: '0.875rem', color: 'var(--color-text-secondary)', lineHeight: 1.45 }}>
              HealBuddy does not provide emergency medical care. If you or someone near you has critical or life-threatening symptoms, contact emergency services right away.
            </p>
          </div>

          <div className="symptom-urgent-actions">
            <a
              href="tel:112"
              className="btn btn-danger symptom-emergency-btn"
              style={{ textDecoration: 'none', alignSelf: 'flex-start', display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}
            >
              <PhoneCall size={18} aria-hidden="true" />
              <span>Call 112</span>
            </a>
          </div>
        </div>
      )}

      {/* ─── 2. ACTIVE SYMPTOM CONTEXT (Route state or Latest saved symptom) ─── */}
      {activeSymptom && (
        <div style={{ marginBottom: '1.5rem' }}>
          <Card>
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.75rem',
                marginBottom: '0.75rem',
              }}
            >
              <div>
                <span
                  style={{
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.04em',
                    color: 'var(--color-primary)',
                  }}
                >
                  {activeSymptom.source === 'route' ? 'Active Assessment' : 'Latest Recorded Symptom'}
                </span>
                <h3 style={{ margin: '0.25rem 0 0', fontSize: '1.2rem', color: 'var(--color-text)' }}>
                  {activeSymptom.symptomName}
                </h3>
              </div>

              {activeSymptom.safetyState ? (
                <Badge
                  variant={
                    activeSymptom.safetyState === 'URGENT'
                      ? 'error'
                      : activeSymptom.safetyState === 'CAUTION'
                      ? 'warning'
                      : 'success'
                  }
                >
                  Safety state: {activeSymptom.safetyState}
                </Badge>
              ) : (
                <Badge variant="neutral">Safety state: Not specified</Badge>
              )}
            </div>

            <div
              style={{
                padding: '0.85rem 1rem',
                backgroundColor: 'var(--color-primary-soft)',
                borderRadius: 'var(--radius-sm)',
                border: '1px solid var(--color-border)',
                marginTop: '0.5rem',
              }}
            >
              <div style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--color-text-secondary)' }}>
                Healthcare professional to consider
              </div>
              <div style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--color-primary-dark)', marginTop: '0.2rem' }}>
                {activeSymptom.careCategory}
              </div>
              <p style={{ margin: '0.35rem 0 0', fontSize: '0.8125rem', color: 'var(--color-text-muted)' }}>
                Find nearby care options below using this professional category and your location.
              </p>
            </div>

            {activeSymptom.safetyState === 'CAUTION' && (
              <p style={{ margin: '0.65rem 0 0', fontSize: '0.8125rem', color: 'var(--color-text-secondary)' }}>
                Some symptoms reported may warrant discussing with a healthcare professional in a timely manner.
              </p>
            )}

            {activeSymptom.safetyState === 'NORMAL' && (
              <p style={{ margin: '0.65rem 0 0', fontSize: '0.8125rem', color: 'var(--color-text-secondary)' }}>
                No urgent warning flags were detected during assessment. Consult a healthcare provider if symptoms persist or change.
              </p>
            )}

            {!activeSymptom.safetyState && (
              <p style={{ margin: '0.65rem 0 0', fontSize: '0.8125rem', color: 'var(--color-text-secondary)', fontStyle: 'italic' }}>
                No safety screening status was found with this record. Presented in neutral non-urgent mode.
              </p>
            )}
          </Card>
        </div>
      )}

      {/* ─── 3. LOADING STATE ─── */}
      {loading && (
        <div style={{ marginBottom: '1.5rem' }}>
          <Card>
            <div style={{ padding: '0.85rem 0', textAlign: 'center', color: 'var(--color-text-secondary)' }}>
              <p style={{ margin: 0, fontSize: '0.9375rem' }}>
                Checking for your latest symptom record...
              </p>
            </div>
          </Card>
        </div>
      )}

      {/* ─── 4. FRIENDLY ERROR STATE ─── */}
      {error && (
        <div style={{ marginBottom: '1.5rem' }}>
          <Notice variant="warning" title="Could not load latest symptom">
            {error}
          </Notice>
        </div>
      )}

      {/* ─── 5. EMPTY STATE (When authenticated user has no recorded symptoms) ─── */}
      {!loading && !activeSymptom && !error && (
        <div style={{ marginBottom: '1.5rem' }}>
          <EmptyState>
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '0.75rem',
                padding: '1rem 0',
                textAlign: 'center',
              }}
            >
              <Activity size={32} style={{ color: 'var(--color-primary)' }} aria-hidden="true" />
              <h3 style={{ margin: 0, color: 'var(--color-text)' }}>No recorded symptoms found</h3>
              <p
                style={{
                  margin: 0,
                  maxWidth: '520px',
                  color: 'var(--color-text-secondary)',
                  fontSize: '0.9375rem',
                  lineHeight: 1.5,
                }}
              >
                Recording a symptom can help HealBuddy guide you toward an appropriate healthcare professional category.
              </p>
              <Button to="/symptoms" variant="primary" style={{ marginTop: '0.5rem' }}>
                Record a symptom
              </Button>
            </div>
          </EmptyState>
        </div>
      )}

      {/* ─── 6. GENERAL MEDICAL DISCLAIMER ─── */}
      <Notice variant="warning" title="These are general guides, not a diagnosis">
        Only a health professional can tell what is right for you. If you are unsure or worried, contact a doctor or
        health helpline. If it feels like an emergency, treat it as one.
      </Notice>

      {/* ─── 7. GENERAL CARE TIMEFRAMES ─── */}
      <section className="section" aria-labelledby="levels-title">
        <h2 id="levels-title" className="section-title">How quickly should I seek care?</h2>
        <div className="grid-cards">
          {careLevels.map((level) => (
            <Card key={level.id} title={level.title} headingLevel={3}>
              <p><Badge variant={level.badge}>{level.label}</Badge></p>
              <p className="item-meta">{level.examples}</p>
            </Card>
          ))}
        </div>
      </section>

      {/* ─── 8. LOCATION & NEARBY PLACES SECTION ─── */}
      <section className="section" aria-labelledby="nearby-title">
        <h2 id="nearby-title" className="section-title">Find a place near you</h2>

        {/* ── Location Handler Card ── */}
        <div style={{ marginBottom: '1.25rem' }}>
          {/* State A: Current Device Location Available */}
          {locationData?.type === 'device' && (
            <Card>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', marginBottom: '0.5rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <MapPin size={20} style={{ color: 'var(--color-primary)' }} aria-hidden="true" />
                  <h3 style={{ margin: 0, fontSize: '1.1rem', color: 'var(--color-text)' }}>
                    Current location available
                  </h3>
                </div>
                <Badge variant="success">Current device location</Badge>
              </div>
              <p style={{ margin: '0 0 1rem 0', color: 'var(--color-text-secondary)', fontSize: '0.875rem', lineHeight: 1.5 }}>
                Coordinates have been detected from your browser for local care lookups. This data is held in temporary memory only and is never stored or tracked.
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
                <Button
                  variant="secondary"
                  onClick={() => {
                    setShowManualForm(true)
                    setManualCity('')
                    setManualArea('')
                    setManualValidationError('')
                  }}
                >
                  Switch to manual location
                </Button>
                <Button variant="ghost" onClick={handleClearLocation}>
                  Clear location
                </Button>
              </div>
            </Card>
          )}

          {/* State B: Manually Entered Location Available */}
          {locationData?.type === 'manual' && !showManualForm && (
            <Card>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', marginBottom: '0.5rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Building2 size={20} style={{ color: 'var(--color-primary)' }} aria-hidden="true" />
                  <h3 style={{ margin: 0, fontSize: '1.1rem', color: 'var(--color-text)' }}>
                    {locationData.city}{locationData.area ? `, ${locationData.area}` : ''}
                  </h3>
                </div>
                <Badge variant="info">Manually entered location</Badge>
              </div>
              <p style={{ margin: '0 0 1rem 0', color: 'var(--color-text-secondary)', fontSize: '0.875rem', lineHeight: 1.5 }}>
                Care options will be guided using this city. This location is held in memory for this session and can be edited or cleared anytime.
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
                <Button variant="secondary" onClick={handleEditManualLocation}>
                  Edit location
                </Button>
                <Button variant="ghost" onClick={handleClearLocation}>
                  Clear location
                </Button>
              </div>
            </Card>
          )}

          {/* State C: Manual Form Open */}
          {showManualForm && (
            <Card title="Enter your location manually">
              <form onSubmit={handleSaveManualLocation} noValidate>
                <p style={{ margin: '0 0 1.25rem 0', color: 'var(--color-text-secondary)', fontSize: '0.875rem', lineHeight: 1.5 }}>
                  Enter your city or area to prepare for finding care options near you. Your location is not saved permanently.
                </p>

                <div style={{ display: 'grid', gap: '1rem', marginBottom: '1.25rem' }}>
                  <Input
                    label="City *"
                    name="city"
                    placeholder="e.g. Mumbai, Bengaluru, Delhi"
                    value={manualCity}
                    onChange={(e) => {
                      setManualCity(e.target.value)
                      if (manualValidationError) setManualValidationError('')
                    }}
                    error={manualValidationError}
                    required
                  />

                  <Input
                    label="Area or locality (optional)"
                    name="area"
                    placeholder="e.g. Indiranagar, Bandra West"
                    value={manualArea}
                    onChange={(e) => setManualArea(e.target.value)}
                    hint="Helpful for narrowing down nearby areas in large cities."
                  />
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
                  <button type="submit" className="btn btn-primary">
                    Save location
                  </button>
                  <Button
                    variant="ghost"
                    onClick={() => {
                      setShowManualForm(false)
                      setManualValidationError('')
                    }}
                  >
                    Cancel
                  </Button>
                </div>
              </form>
            </Card>
          )}

          {/* State D: Initial State (No location set, manual form closed) */}
          {!locationData && !showManualForm && (
            <Card>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem', marginBottom: '0.75rem' }}>
                <span className="icon-badge">
                  <MapPin size={24} style={{ color: 'var(--color-primary)' }} aria-hidden="true" />
                </span>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.15rem', color: 'var(--color-text)' }}>
                    Find care near you
                  </h3>
                  <p style={{ margin: '0.35rem 0 0 0', color: 'var(--color-text-secondary)', fontSize: '0.9375rem', lineHeight: 1.5 }}>
                    You can use your current device location to prepare for finding nearby clinics and healthcare professionals. Geolocation is requested only when you choose to share it.
                  </p>
                </div>
              </div>

              {locationError && (
                <div style={{ margin: '0.75rem 0' }}>
                  <Notice variant="warning">
                    {locationError}
                  </Notice>
                </div>
              )}

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', marginTop: '1rem' }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleUseDeviceLocation}
                  disabled={isLocating}
                >
                  <Navigation size={18} aria-hidden="true" />
                  <span>{isLocating ? 'Detecting location...' : 'Use my location'}</span>
                </button>

                <Button
                  variant="secondary"
                  onClick={() => {
                    setShowManualForm(true)
                    setLocationError(null)
                  }}
                  disabled={isLocating}
                >
                  Enter location manually
                </Button>
              </div>
            </Card>
          )}
        </div>

        {/* ── Google Maps Care Search Handoff Card ── */}
        <Card>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem', marginBottom: '0.75rem' }}>
            <span className="icon-badge">
              <Compass size={24} style={{ color: 'var(--color-primary)' }} aria-hidden="true" />
            </span>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.15rem', color: 'var(--color-text)' }}>
                Find nearby care options
              </h3>
              <p style={{ margin: '0.35rem 0 0 0', color: 'var(--color-text-secondary)', fontSize: '0.9375rem', lineHeight: 1.5 }}>
                Open Google Maps to view nearby healthcare facilities and clinics matching your care category.
              </p>
            </div>
          </div>

          <div
            style={{
              padding: '0.85rem 1rem',
              backgroundColor: '#f8fafc',
              borderRadius: 'var(--radius-sm)',
              border: '1px solid var(--color-border)',
              margin: '0.75rem 0 1rem 0',
              display: 'grid',
              gap: '0.5rem',
            }}
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: '0.5rem', fontSize: '0.875rem' }}>
              <span style={{ color: 'var(--color-text-secondary)', fontWeight: 500 }}>Healthcare professional category:</span>
              <strong style={{ color: 'var(--color-primary-dark)' }}>{careCategoryForSearch}</strong>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: '0.5rem', fontSize: '0.875rem' }}>
              <span style={{ color: 'var(--color-text-secondary)', fontWeight: 500 }}>Target location:</span>
              <span style={{ color: 'var(--color-text)', fontWeight: 600 }}>
                {locationData?.type === 'device'
                  ? 'Current device location'
                  : locationData?.type === 'manual'
                  ? `${locationData.city}${locationData.area ? ` (${locationData.area})` : ''}`
                  : 'Local area (via Google Maps)'}
              </span>
            </div>
          </div>

          {isUrgent && (
            <div style={{ marginBottom: '1rem' }}>
              <Notice variant="warning">
                <strong>Emergency reminder:</strong> Searching nearby care options is supplementary and does not replace emergency medical response. If you or someone with you has critical or life-threatening symptoms, call <strong>112</strong> immediately.
              </Notice>
            </div>
          )}

          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '1rem' }}>
            <a
              href={googleMapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-primary"
              style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}
            >
              <Compass size={18} aria-hidden="true" />
              <span>Find nearby care options</span>
              <ExternalLink size={16} aria-hidden="true" />
            </a>
          </div>

          <p style={{ margin: '0.85rem 0 0 0', fontSize: '0.78125rem', color: 'var(--color-text-muted)', lineHeight: 1.45 }}>
            Opens Google Maps in a new tab. Google Maps is an external service with its own privacy practices and terms. HealBuddy does not verify, rank, or endorse external provider listings, and no private medical notes, symptom answers, or personal details are shared in the search.
          </p>
        </Card>
      </section>
    </div>
  )
}
