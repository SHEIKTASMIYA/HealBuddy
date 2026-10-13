import { useState, useEffect } from 'react'
import {
  History,
  Stethoscope,
  FileText,
  ImageIcon,
  File,
  Download,
  ChevronDown,
  ChevronUp,
  Clock,
  Calendar,
  Pill,
} from 'lucide-react'
import { supabase } from '../lib/supabase.js'
import {
  formatDate,
  formatRelativeStarted,
  friendlyFileType,
  parseSymptomDetails,
  normalizeTimelineItems,
  filterTimelineItems,
} from '../lib/healthHistoryLogic.js'
import PageHeader from '../components/ui/PageHeader.jsx'
import Card from '../components/ui/Card.jsx'
import Badge from '../components/ui/Badge.jsx'
import Button from '../components/ui/Button.jsx'
import Notice from '../components/ui/Notice.jsx'
import EmptyState from '../components/ui/EmptyState.jsx'

const BUCKET = 'medical-reports'
const SIGNED_URL_EXPIRY_SECONDS = 60

function getReportFileIcon(mimeType) {
  if (mimeType === 'application/pdf') return FileText
  if (mimeType?.startsWith('image/')) return ImageIcon
  return File
}

export default function HealthHistoryPage() {
  const [loading, setLoading] = useState(true)
  const [timelineError, setTimelineError] = useState(null)
  const [timelineItems, setTimelineItems] = useState([])
  const [filter, setFilter] = useState('all') // 'all' | 'symptoms' | 'reports' | 'medicines'
  const [expandedCards, setExpandedCards] = useState({})
  const [downloadingId, setDownloadingId] = useState(null)

  function toggleCardExpanded(id) {
    setExpandedCards((prev) => ({
      ...prev,
      [id]: !prev[id],
    }))
  }

  // ── Load User Records ────────────────────────────────────────────────────────
  useEffect(() => {
    let isMounted = true

    async function loadHealthHistory() {
      setLoading(true)
      setTimelineError(null)

      try {
        const {
          data: { session },
        } = await supabase.auth.getSession()
        const userId = session?.user?.id

        if (!userId) {
          if (isMounted) {
            setTimelineError('Please log in to view your health history.')
            setLoading(false)
          }
          return
        }

        // Fetch symptoms, reports, and medications concurrently
        const [symptomsRes, reportsRes, medicationsRes] = await Promise.all([
          supabase
            .from('symptoms')
            .select(
              'id, user_id, symptom_name, severity, started_at, duration, frequency, triggers, notes, currently_taking_anything, treatment_name, treatment_source, treatment_details, healthcare_professional_consulted, healthcare_professional_type, created_at'
            )
            .eq('user_id', userId)
            .order('created_at', { ascending: false }),
          supabase
            .from('reports')
            .select('id, user_id, title, file_path, file_type, uploaded_at')
            .eq('user_id', userId)
            .order('uploaded_at', { ascending: false }),
          supabase
            .from('medications')
            .select(
              'id, user_id, name, dosage, frequency, instructions, is_current, start_date, end_date, notes, created_at, updated_at'
            )
            .eq('user_id', userId)
            .order('created_at', { ascending: false }),
        ])

        if (!isMounted) return

        // If queries fail, explain the issue clearly; do not silently present a partial timeline
        if (symptomsRes.error && reportsRes.error && medicationsRes.error) {
          setTimelineError(
            'Could not load your health history records. Please check your internet connection and refresh the page.'
          )
          setLoading(false)
          return
        }
        if (symptomsRes.error) {
          setTimelineError(
            'Could not load your symptom assessments. To avoid displaying an incomplete timeline, please refresh the page.'
          )
          setLoading(false)
          return
        }
        if (reportsRes.error) {
          setTimelineError(
            'Could not load your medical reports. To avoid displaying an incomplete timeline, please refresh the page.'
          )
          setLoading(false)
          return
        }
        if (medicationsRes.error) {
          setTimelineError(
            'Could not load your medication history. To avoid displaying an incomplete timeline, please refresh the page.'
          )
          setLoading(false)
          return
        }

        // Normalize into a single unified timeline sorted newest first
        const combined = normalizeTimelineItems({
          symptoms: symptomsRes.data || [],
          reports: reportsRes.data || [],
          medications: medicationsRes.data || [],
        })

        setTimelineItems(combined)
      } catch {
        if (isMounted) {
          setTimelineError(
            'An unexpected error occurred while loading your health history. Please refresh to try again.'
          )
        }
      } finally {
        if (isMounted) {
          setLoading(false)
        }
      }
    }

    loadHealthHistory()

    return () => {
      isMounted = false
    }
  }, [])

  // ── Secure Report Download ───────────────────────────────────────────────────
  async function handleViewReport(report) {
    if (downloadingId) return

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession()
      const userId = session?.user?.id
      if (!userId) {
        alert('Your session has expired. Please log in again.')
        return
      }

      // Guard: file path must belong to this user
      if (!report.file_path || !report.file_path.startsWith(userId + '/')) {
        alert('You do not have permission to view this report.')
        return
      }

      setDownloadingId(report.id)

      const { data, error } = await supabase.storage
        .from(BUCKET)
        .createSignedUrl(report.file_path, SIGNED_URL_EXPIRY_SECONDS)

      if (error || !data?.signedUrl) {
        alert('Could not generate a temporary download link. Please try again.')
        return
      }

      window.open(data.signedUrl, '_blank', 'noopener,noreferrer')
    } catch {
      alert('An unexpected error occurred while accessing the file. Please try again.')
    } finally {
      setDownloadingId(null)
    }
  }

  // ── Filtered items ───────────────────────────────────────────────────────────
  const filteredItems = filterTimelineItems(timelineItems, filter)

  const symptomsCount = timelineItems.filter((i) => i.type === 'symptom').length
  const reportsCount = timelineItems.filter((i) => i.type === 'report').length
  const medicinesCount = timelineItems.filter((i) => i.type === 'medicine').length

  return (
    <div>
      <PageHeader
        title="My Health History"
        description="A unified, chronological timeline of your recorded symptom assessments, uploaded medical reports, and medication history."
      />

      {/* ─── Loading State ─── */}
      {loading && (
        <div style={{ marginBottom: '1.5rem' }}>
          <Card>
            <div style={{ padding: '1.25rem 0', textAlign: 'center', color: 'var(--color-text-secondary)' }}>
              <p style={{ margin: 0, fontSize: '0.9375rem' }}>Loading your health history timeline...</p>
            </div>
          </Card>
        </div>
      )}

      {/* ─── Error State ─── */}
      {timelineError && !loading && (
        <div style={{ marginBottom: '1.5rem' }}>
          <Notice variant="warning" role="alert">
            {timelineError}
          </Notice>
        </div>
      )}

      {/* ─── Timeline Content ─── */}
      {!loading && !timelineError && (
        <>
          {timelineItems.length === 0 ? (
            /* ─── Overall Empty State ─── */
            <div className="section stack">
              <EmptyState>
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: '1rem',
                    padding: '1.25rem 0',
                    textAlign: 'center',
                  }}
                >
                  <History size={40} style={{ color: 'var(--color-primary)' }} aria-hidden="true" />
                  <h3 style={{ margin: 0, color: 'var(--color-text)', fontSize: '1.15rem' }}>
                    No health records yet
                  </h3>
                  <p
                    style={{
                      margin: 0,
                      maxWidth: '460px',
                      color: 'var(--color-text-secondary)',
                      fontSize: '0.9375rem',
                      lineHeight: 1.5,
                    }}
                  >
                    Your recorded symptom assessments, uploaded medical reports, and medication records will
                    appear here in one organized timeline to help you track your health over time.
                  </p>
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: '0.75rem',
                      justifyContent: 'center',
                      marginTop: '0.5rem',
                    }}
                  >
                    <Button to="/symptoms" variant="primary">
                      Record a symptom
                    </Button>
                    <Button to="/reports" variant="secondary">
                      Upload a report
                    </Button>
                    <Button to="/medicines?tab=medicines" variant="secondary">
                      Manage medicines
                    </Button>
                  </div>
                </div>
              </EmptyState>
            </div>
          ) : (
            /* ─── Unified Timeline List ─── */
            <div className="section">
              {/* Filter Tabs */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '0.75rem',
                  marginBottom: '1.5rem',
                }}
              >
                <div style={{ display: 'inline-flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <button
                    type="button"
                    className={`toggle-pill-btn ${filter === 'all' ? 'active' : ''}`}
                    onClick={() => setFilter('all')}
                  >
                    All ({timelineItems.length})
                  </button>
                  <button
                    type="button"
                    className={`toggle-pill-btn ${filter === 'symptoms' ? 'active' : ''}`}
                    onClick={() => setFilter('symptoms')}
                  >
                    Symptoms ({symptomsCount})
                  </button>
                  <button
                    type="button"
                    className={`toggle-pill-btn ${filter === 'reports' ? 'active' : ''}`}
                    onClick={() => setFilter('reports')}
                  >
                    Reports ({reportsCount})
                  </button>
                  <button
                    type="button"
                    className={`toggle-pill-btn ${filter === 'medicines' ? 'active' : ''}`}
                    onClick={() => setFilter('medicines')}
                  >
                    Medicines ({medicinesCount})
                  </button>
                </div>
                <span style={{ fontSize: '0.8125rem', color: 'var(--color-text-secondary)' }}>
                  Newest records first
                </span>
              </div>

              {/* Filter-specific Empty State */}
              {filteredItems.length === 0 ? (
                <Card>
                  <div style={{ padding: '2rem 1rem', textAlign: 'center', color: 'var(--color-text-secondary)' }}>
                    <p style={{ margin: 0, fontSize: '1rem', fontWeight: 600, color: 'var(--color-text)' }}>
                      {filter === 'medicines'
                        ? 'No medication records found'
                        : filter === 'symptoms'
                        ? 'No symptom assessments found'
                        : filter === 'reports'
                        ? 'No medical reports found'
                        : 'No records found'}
                    </p>
                    <p style={{ margin: '0.5rem auto 1.25rem', maxWidth: '440px', fontSize: '0.875rem' }}>
                      {filter === 'medicines'
                        ? 'You have not added any medications yet. You can add and manage your active and past medications in the Medicines section.'
                        : filter === 'symptoms'
                        ? 'You have not recorded any symptom assessments yet.'
                        : filter === 'reports'
                        ? 'You have not uploaded any medical reports yet.'
                        : 'No health history items match the selected filter.'}
                    </p>
                    {filter === 'medicines' && (
                      <Button to="/medicines?tab=medicines" variant="primary">
                        Manage Medicines
                      </Button>
                    )}
                    {filter === 'symptoms' && (
                      <Button to="/symptoms" variant="primary">
                        Record a Symptom
                      </Button>
                    )}
                    {filter === 'reports' && (
                      <Button to="/reports" variant="primary">
                        Upload a Report
                      </Button>
                    )}
                  </div>
                </Card>
              ) : (
                /* Timeline Items List */
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                  {filteredItems.map((item) => {
                    // ─── Symptom Timeline Item ───
                    if (item.type === 'symptom') {
                      const symptom = item.data
                      const isExpanded = Boolean(expandedCards[item.id])
                      const parsed = parseSymptomDetails(symptom)

                      return (
                        <div
                          key={item.id}
                          className="card"
                          style={{
                            borderLeft: '4px solid var(--color-primary)',
                            padding: '1.25rem',
                          }}
                        >
                          {/* Header */}
                          <div
                            style={{
                              display: 'flex',
                              flexWrap: 'wrap',
                              alignItems: 'flex-start',
                              justifyContent: 'space-between',
                              gap: '0.75rem',
                              marginBottom: '0.75rem',
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem' }}>
                              <div
                                style={{
                                  width: '38px',
                                  height: '38px',
                                  borderRadius: '50%',
                                  backgroundColor: 'var(--color-primary-soft)',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  flexShrink: 0,
                                  color: 'var(--color-primary)',
                                }}
                              >
                                <Stethoscope size={20} aria-hidden="true" />
                              </div>
                              <div>
                                <div
                                  style={{
                                    fontSize: '0.75rem',
                                    fontWeight: 700,
                                    textTransform: 'uppercase',
                                    letterSpacing: '0.04em',
                                    color: 'var(--color-primary)',
                                    marginBottom: '0.15rem',
                                  }}
                                >
                                  Symptom Assessment
                                </div>
                                <h3
                                  style={{
                                    margin: 0,
                                    fontSize: '1.15rem',
                                    fontWeight: 700,
                                    color: 'var(--color-text)',
                                  }}
                                >
                                  {symptom.symptom_name}
                                </h3>
                                <div
                                  style={{
                                    fontSize: '0.8125rem',
                                    color: 'var(--color-text-secondary)',
                                    marginTop: '0.2rem',
                                  }}
                                >
                                  Recorded on {formatDate(symptom.created_at)}
                                </div>
                              </div>
                            </div>

                            {/* Badges */}
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', alignItems: 'center' }}>
                              <span
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  padding: '0.2rem 0.65rem',
                                  borderRadius: '9999px',
                                  fontSize: '0.8125rem',
                                  fontWeight: 600,
                                  backgroundColor: '#F1F5F9',
                                  color: '#334155',
                                }}
                              >
                                Reported severity: {symptom.severity}/10
                              </span>

                              {parsed.safetyState && (
                                <Badge
                                  variant={
                                    parsed.safetyState === 'URGENT'
                                      ? 'error'
                                      : parsed.safetyState === 'CAUTION'
                                      ? 'warning'
                                      : 'success'
                                  }
                                >
                                  Safety: {parsed.safetyState}
                                </Badge>
                              )}
                            </div>
                          </div>

                          {/* Reported Start Date (shown separately) */}
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '0.5rem',
                              fontSize: '0.875rem',
                              color: 'var(--color-text-secondary)',
                              backgroundColor: '#F8FAF9',
                              padding: '0.5rem 0.75rem',
                              borderRadius: 'var(--radius-sm)',
                              border: '1px solid var(--color-border)',
                            }}
                          >
                            <Clock size={15} style={{ color: 'var(--color-primary)' }} aria-hidden="true" />
                            <span>
                              <strong>Reported onset:</strong> {formatRelativeStarted(symptom.started_at)}
                              {symptom.duration ? ` · Duration: ${symptom.duration}` : ''}
                              {symptom.frequency ? ` · Frequency: ${symptom.frequency}` : ''}
                            </span>
                          </div>

                          {/* Expand / Collapse Button */}
                          <div style={{ marginTop: '0.75rem' }}>
                            <button
                              type="button"
                              className="btn-ghost"
                              onClick={() => toggleCardExpanded(item.id)}
                              style={{
                                fontSize: '0.8125rem',
                                padding: '0.25rem 0.5rem',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.35rem',
                                color: 'var(--color-primary)',
                                background: 'none',
                                border: 'none',
                                cursor: 'pointer',
                                fontWeight: 600,
                              }}
                            >
                              {isExpanded ? (
                                <>
                                  <ChevronUp size={15} aria-hidden="true" /> Hide assessment details
                                </>
                              ) : (
                                <>
                                  <ChevronDown size={15} aria-hidden="true" /> View assessment details
                                </>
                              )}
                            </button>

                            {/* Expanded Details Box */}
                            {isExpanded && (
                              <div
                                style={{
                                  marginTop: '0.5rem',
                                  padding: '0.85rem 1rem',
                                  backgroundColor: '#F8FAF9',
                                  borderRadius: 'var(--radius-sm)',
                                  border: '1px solid var(--color-border)',
                                  fontSize: '0.875rem',
                                  display: 'grid',
                                  gap: '0.6rem',
                                }}
                              >
                                {symptom.triggers && (
                                  <div style={{ display: 'grid', gridTemplateColumns: '130px 1fr', gap: '0.5rem' }}>
                                    <span style={{ color: 'var(--color-text-secondary)', fontWeight: 600 }}>
                                      Triggers:
                                    </span>
                                    <span style={{ color: 'var(--color-text)' }}>{symptom.triggers}</span>
                                  </div>
                                )}

                                {parsed.assessmentFields.map((field, idx) => (
                                  <div
                                    key={idx}
                                    style={{ display: 'grid', gridTemplateColumns: '130px 1fr', gap: '0.5rem' }}
                                  >
                                    <span style={{ color: 'var(--color-text-secondary)', fontWeight: 600 }}>
                                      {field.label}:
                                    </span>
                                    <span style={{ color: 'var(--color-text)' }}>{field.value}</span>
                                  </div>
                                ))}

                                {symptom.currently_taking_anything && (
                                  <div style={{ display: 'grid', gridTemplateColumns: '130px 1fr', gap: '0.5rem' }}>
                                    <span style={{ color: 'var(--color-text-secondary)', fontWeight: 600 }}>
                                      Remedy / Medicine:
                                    </span>
                                    <span style={{ color: 'var(--color-text)' }}>
                                      {symptom.treatment_name || 'Taking remedy'}
                                      {symptom.treatment_source ? ` (Source: ${symptom.treatment_source})` : ''}
                                    </span>
                                  </div>
                                )}

                                {symptom.healthcare_professional_consulted && (
                                  <div style={{ display: 'grid', gridTemplateColumns: '130px 1fr', gap: '0.5rem' }}>
                                    <span style={{ color: 'var(--color-text-secondary)', fontWeight: 600 }}>
                                      Doctor consulted:
                                    </span>
                                    <span style={{ color: 'var(--color-text)' }}>
                                      {symptom.healthcare_professional_type
                                        ? `Yes (${symptom.healthcare_professional_type})`
                                        : 'Yes'}
                                    </span>
                                  </div>
                                )}

                                {parsed.userNotes && (
                                  <div style={{ display: 'grid', gridTemplateColumns: '130px 1fr', gap: '0.5rem' }}>
                                    <span style={{ color: 'var(--color-text-secondary)', fontWeight: 600 }}>
                                      Your notes:
                                    </span>
                                    <span style={{ color: 'var(--color-text)' }}>{parsed.userNotes}</span>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      )
                    }

                    // ─── Medical Report Timeline Item ───
                    if (item.type === 'report') {
                      const report = item.data
                      const FileIcon = getReportFileIcon(report.file_type)
                      const isOpening = downloadingId === report.id

                      return (
                        <div
                          key={item.id}
                          className="card"
                          style={{
                            borderLeft: '4px solid #3B82F6',
                            padding: '1.25rem',
                          }}
                        >
                          <div
                            style={{
                              display: 'flex',
                              flexWrap: 'wrap',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: '0.75rem',
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem' }}>
                              <div
                                style={{
                                  width: '38px',
                                  height: '38px',
                                  borderRadius: '50%',
                                  backgroundColor: '#EFF6FF',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  flexShrink: 0,
                                  color: '#2563EB',
                                }}
                              >
                                <FileIcon size={20} aria-hidden="true" />
                              </div>
                              <div>
                                <div
                                  style={{
                                    fontSize: '0.75rem',
                                    fontWeight: 700,
                                    textTransform: 'uppercase',
                                    letterSpacing: '0.04em',
                                    color: '#2563EB',
                                    marginBottom: '0.15rem',
                                  }}
                                >
                                  Medical Report
                                </div>
                                <h3
                                  style={{
                                    margin: 0,
                                    fontSize: '1.15rem',
                                    fontWeight: 700,
                                    color: 'var(--color-text)',
                                  }}
                                >
                                  {report.title}
                                </h3>
                                <div
                                  style={{
                                    fontSize: '0.8125rem',
                                    color: 'var(--color-text-secondary)',
                                    marginTop: '0.2rem',
                                  }}
                                >
                                  Uploaded on {formatDate(report.uploaded_at)}
                                </div>
                              </div>
                            </div>

                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                              <Badge variant="info">{friendlyFileType(report.file_type)}</Badge>

                              <button
                                type="button"
                                className="btn btn-secondary"
                                onClick={() => handleViewReport(report)}
                                disabled={isOpening}
                                style={{
                                  padding: '0.45rem 0.85rem',
                                  fontSize: '0.875rem',
                                  minHeight: 'unset',
                                }}
                              >
                                <Download size={15} aria-hidden="true" />
                                <span>{isOpening ? 'Opening...' : 'View / Download'}</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      )
                    }

                    // ─── Medication History Timeline Item ───
                    if (item.type === 'medicine') {
                      const med = item.data
                      const isExpanded = Boolean(expandedCards[item.id])
                      const hasNotesOrInstructions = Boolean(med.instructions || med.notes)

                      return (
                        <div
                          key={item.id}
                          className="card"
                          style={{
                            borderLeft: '4px solid #10B981',
                            padding: '1.25rem',
                          }}
                        >
                          {/* Header */}
                          <div
                            style={{
                              display: 'flex',
                              flexWrap: 'wrap',
                              alignItems: 'flex-start',
                              justifyContent: 'space-between',
                              gap: '0.75rem',
                              marginBottom: '0.75rem',
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem' }}>
                              <div
                                style={{
                                  width: '38px',
                                  height: '38px',
                                  borderRadius: '50%',
                                  backgroundColor: '#ECFDF5',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  flexShrink: 0,
                                  color: '#059669',
                                }}
                              >
                                <Pill size={20} aria-hidden="true" />
                              </div>
                              <div>
                                <div
                                  style={{
                                    fontSize: '0.75rem',
                                    fontWeight: 700,
                                    textTransform: 'uppercase',
                                    letterSpacing: '0.04em',
                                    color: '#059669',
                                    marginBottom: '0.15rem',
                                  }}
                                >
                                  Medication Record
                                </div>
                                <h3
                                  style={{
                                    margin: 0,
                                    fontSize: '1.15rem',
                                    fontWeight: 700,
                                    color: 'var(--color-text)',
                                  }}
                                >
                                  {med.name}
                                </h3>
                                <div
                                  style={{
                                    fontSize: '0.8125rem',
                                    color: 'var(--color-text-secondary)',
                                    marginTop: '0.2rem',
                                  }}
                                >
                                  {med.start_date
                                    ? `Started on ${formatDate(med.start_date)}`
                                    : med.created_at
                                    ? `Recorded on ${formatDate(med.created_at)}`
                                    : 'Date not recorded'}
                                </div>
                              </div>
                            </div>

                            {/* Badges & Navigation Action */}
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                              {med.dosage && (
                                <span
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    padding: '0.2rem 0.65rem',
                                    borderRadius: '9999px',
                                    fontSize: '0.8125rem',
                                    fontWeight: 600,
                                    backgroundColor: '#F1F5F9',
                                    color: '#334155',
                                  }}
                                >
                                  {med.dosage}
                                </span>
                              )}

                              <Badge variant={med.is_current ? 'success' : 'neutral'}>
                                {med.is_current ? 'Currently taking' : 'Stopped / Past'}
                              </Badge>

                              <Button
                                to="/medicines?tab=medicines"
                                variant="secondary"
                                style={{
                                  padding: '0.45rem 0.85rem',
                                  fontSize: '0.875rem',
                                  minHeight: 'unset',
                                }}
                              >
                                Manage in Medicines
                              </Button>
                            </div>
                          </div>

                          {/* Date Span and Frequency Box */}
                          <div
                            style={{
                              display: 'flex',
                              flexWrap: 'wrap',
                              alignItems: 'center',
                              gap: '1rem',
                              fontSize: '0.875rem',
                              color: 'var(--color-text-secondary)',
                              backgroundColor: '#F8FAF9',
                              padding: '0.625rem 0.85rem',
                              borderRadius: 'var(--radius-sm)',
                              border: '1px solid var(--color-border)',
                            }}
                          >
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                              <Calendar size={15} style={{ color: '#059669' }} aria-hidden="true" />
                              <span>
                                <strong>Start date:</strong>{' '}
                                {med.start_date ? formatDate(med.start_date) : 'Not specified'}
                              </span>
                            </div>
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                              <Clock size={15} style={{ color: '#059669' }} aria-hidden="true" />
                              <span>
                                <strong>End date:</strong>{' '}
                                {med.end_date
                                  ? formatDate(med.end_date)
                                  : med.is_current
                                  ? 'Ongoing'
                                  : 'Not specified'}
                              </span>
                            </div>
                            {med.frequency && (
                              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                                <span>
                                  <strong>Frequency:</strong> {med.frequency}
                                </span>
                              </div>
                            )}
                          </div>

                          {/* Expand / Collapse Button for extra details (instructions, notes) */}
                          {hasNotesOrInstructions && (
                            <div style={{ marginTop: '0.75rem' }}>
                              <button
                                type="button"
                                className="btn-ghost"
                                onClick={() => toggleCardExpanded(item.id)}
                                style={{
                                  fontSize: '0.8125rem',
                                  padding: '0.25rem 0.5rem',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '0.35rem',
                                  color: 'var(--color-primary)',
                                  background: 'none',
                                  border: 'none',
                                  cursor: 'pointer',
                                  fontWeight: 600,
                                }}
                              >
                                {isExpanded ? (
                                  <>
                                    <ChevronUp size={15} aria-hidden="true" /> Hide medication notes & instructions
                                  </>
                                ) : (
                                  <>
                                    <ChevronDown size={15} aria-hidden="true" /> View medication notes & instructions
                                  </>
                                )}
                              </button>

                              {isExpanded && (
                                <div
                                  style={{
                                    marginTop: '0.5rem',
                                    padding: '0.85rem 1rem',
                                    backgroundColor: '#F8FAF9',
                                    borderRadius: 'var(--radius-sm)',
                                    border: '1px solid var(--color-border)',
                                    fontSize: '0.875rem',
                                    display: 'grid',
                                    gap: '0.6rem',
                                  }}
                                >
                                  {med.instructions && (
                                    <div
                                      style={{
                                        display: 'grid',
                                        gridTemplateColumns: '130px 1fr',
                                        gap: '0.5rem',
                                      }}
                                    >
                                      <span style={{ color: 'var(--color-text-secondary)', fontWeight: 600 }}>
                                        Instructions:
                                      </span>
                                      <span style={{ color: 'var(--color-text)' }}>{med.instructions}</span>
                                    </div>
                                  )}
                                  {med.notes && (
                                    <div
                                      style={{
                                        display: 'grid',
                                        gridTemplateColumns: '130px 1fr',
                                        gap: '0.5rem',
                                      }}
                                    >
                                      <span style={{ color: 'var(--color-text-secondary)', fontWeight: 600 }}>
                                        Notes:
                                      </span>
                                      <span style={{ color: 'var(--color-text)' }}>{med.notes}</span>
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )
                    }

                    return null
                  })}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}
