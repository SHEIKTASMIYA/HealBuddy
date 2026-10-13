import { useState, useEffect } from 'react'
import {
  Printer,
  Calendar,
  User,
  Phone,
  FileText,
  Stethoscope,
  Pill,
  HelpCircle,
  Clock,
  AlertCircle,
  Plus,
} from 'lucide-react'
import { supabase } from '../lib/supabase.js'
import {
  formatDate,
  calculateAge,
  groupMedications,
  sortSymptomsChronological,
  generateDiscussionTopics,
  hasAnyHealthRecords,
} from '../lib/doctorSummaryLogic.js'
import PageHeader from '../components/ui/PageHeader.jsx'
import Card from '../components/ui/Card.jsx'
import Badge from '../components/ui/Badge.jsx'
import Button from '../components/ui/Button.jsx'
import Notice from '../components/ui/Notice.jsx'
import EmptyState from '../components/ui/EmptyState.jsx'

export default function DoctorSummaryPage() {
  const [loading, setLoading] = useState(true)
  const [fetchError, setFetchError] = useState(null)
  const [profile, setProfile] = useState(null)
  const [medications, setMedications] = useState([])
  const [symptoms, setSymptoms] = useState([])
  const [reports, setReports] = useState([])

  useEffect(() => {
    let isMounted = true

    async function loadDoctorSummaryData() {
      setLoading(true)
      setFetchError(null)

      try {
        const {
          data: { session },
        } = await supabase.auth.getSession()
        const userId = session?.user?.id

        if (!userId) {
          if (isMounted) {
            setFetchError('Please log in to view your doctor summary.')
            setLoading(false)
          }
          return
        }

        // Concurrently fetch profile, medications, symptoms, and reports
        const [profileRes, medsRes, symptomsRes, reportsRes] = await Promise.all([
          supabase.from('profiles').select('*').eq('id', userId).maybeSingle(),
          supabase
            .from('medications')
            .select('*')
            .eq('user_id', userId)
            .order('created_at', { ascending: false }),
          supabase
            .from('symptoms')
            .select('*')
            .eq('user_id', userId)
            .order('created_at', { ascending: false }),
          supabase
            .from('reports')
            .select('id, user_id, title, file_type, uploaded_at')
            .eq('user_id', userId)
            .order('uploaded_at', { ascending: false }),
        ])

        if (!isMounted) return

        if (profileRes.error || medsRes.error || symptomsRes.error || reportsRes.error) {
          setFetchError(
            'Could not load your complete health summary. Please check your internet connection and refresh the page.'
          )
          setLoading(false)
          return
        }

        setProfile(profileRes.data || null)
        setMedications(medsRes.data || [])
        setSymptoms(symptomsRes.data || [])
        setReports(reportsRes.data || [])
      } catch {
        if (isMounted) {
          setFetchError(
            'An unexpected error occurred while loading your summary. Please refresh to try again.'
          )
        }
      } finally {
        if (isMounted) {
          setLoading(false)
        }
      }
    }

    loadDoctorSummaryData()

    return () => {
      isMounted = false
    }
  }, [])

  const { current: currentMedications, past: pastMedications } = groupMedications(medications)
  const sortedSymptoms = sortSymptomsChronological(symptoms)
  const discussionTopics = generateDiscussionTopics({
    currentMedications,
    pastMedications,
    symptoms: sortedSymptoms,
    reports,
  })
  const hasRecords = hasAnyHealthRecords({ medications, symptoms, reports })
  const patientAge = calculateAge(profile?.date_of_birth)
  const generatedDateStr = new Date().toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })

  return (
    <div>
      <PageHeader
        title="Doctor Summary"
        description="A clear, organized summary of your recorded health information to share with your doctor."
        actions={
          <Button
            icon={Printer}
            onClick={() => window.print()}
            className="no-print"
            disabled={loading || Boolean(fetchError)}
          >
            Print this page
          </Button>
        }
      />

      {/* ── Loading State ── */}
      {loading && (
        <div style={{ marginBottom: '1.5rem' }}>
          <Card>
            <div style={{ padding: '2rem 0', textAlign: 'center', color: 'var(--color-text-secondary)' }}>
              <p style={{ margin: 0, fontSize: '0.9375rem' }}>Preparing your doctor visit summary...</p>
            </div>
          </Card>
        </div>
      )}

      {/* ── Error State ── */}
      {fetchError && !loading && (
        <div style={{ marginBottom: '1.5rem' }}>
          <Notice variant="warning" role="alert">
            {fetchError}
          </Notice>
        </div>
      )}

      {/* ── Content View ── */}
      {!loading && !fetchError && (
        <>
          {!hasRecords ? (
            /* ─── Empty State ─── */
            <div className="section stack">
              <EmptyState>
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: '1rem',
                    padding: '1.5rem 0',
                    textAlign: 'center',
                  }}
                >
                  <FileText size={42} style={{ color: 'var(--color-primary)' }} aria-hidden="true" />
                  <h3 style={{ margin: 0, color: 'var(--color-text)', fontSize: '1.2rem' }}>
                    No health records to summarize yet
                  </h3>
                  <p
                    style={{
                      margin: 0,
                      maxWidth: '520px',
                      color: 'var(--color-text-secondary)',
                      fontSize: '0.9375rem',
                      lineHeight: 1.5,
                    }}
                  >
                    Your doctor summary gathers your active medications, recorded symptoms, and uploaded medical reports into a one-page consultation sheet. Add relevant health information to view your summary.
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
                    <Button to="/medicines?tab=medicines" variant="secondary">
                      Add a medication
                    </Button>
                    <Button to="/symptoms" variant="primary">
                      Record a symptom
                    </Button>
                    <Button to="/reports" variant="secondary">
                      Upload a report
                    </Button>
                  </div>
                </div>
              </EmptyState>
            </div>
          ) : (
            /* ─── Full Clinical Summary Sheet ─── */
            <div className="section">
              <div className="card summary-sheet">
                {/* ── Section: Header & Demographics ── */}
                <div className="summary-section">
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'flex-start',
                      justifyContent: 'space-between',
                      gap: '1rem',
                      marginBottom: '1rem',
                    }}
                  >
                    <div>
                      <h2 style={{ margin: 0, fontSize: '1.35rem', color: 'var(--color-text)' }}>
                        Clinical Visit Summary
                      </h2>
                      <div style={{ fontSize: '0.8125rem', color: 'var(--color-text-secondary)', marginTop: '0.25rem' }}>
                        Prepared for clinical consultation · Generated on {generatedDateStr}
                      </div>
                    </div>
                    <Badge variant="info">Patient-Provided Health Record</Badge>
                  </div>

                  <dl className="detail-list" style={{ marginTop: '0.75rem' }}>
                    <dt>Patient Name:</dt>
                    <dd>{profile?.full_name || 'Not recorded'}</dd>

                    <dt>Date of Birth:</dt>
                    <dd>
                      {profile?.date_of_birth ? formatDate(profile.date_of_birth) : 'Not specified'}
                      {patientAge !== null ? ` (${patientAge} years old)` : ''}
                    </dd>

                    <dt>Gender:</dt>
                    <dd>{profile?.gender || 'Not specified'}</dd>

                    <dt>Contact Phone:</dt>
                    <dd>{profile?.phone || 'Not specified'}</dd>

                    <dt>Preferred Language:</dt>
                    <dd>{profile?.preferred_language || 'Not specified'}</dd>

                    <dt>Emergency Contact:</dt>
                    <dd>
                      {profile?.emergency_contact_name
                        ? `${profile.emergency_contact_name}${
                            profile.emergency_contact_relationship
                              ? ` (${profile.emergency_contact_relationship})`
                              : ''
                          }${profile.emergency_contact_phone ? ` — ${profile.emergency_contact_phone}` : ''}`
                        : 'Not specified'}
                    </dd>
                  </dl>
                </div>

                {/* ── Section: Current Medications ── */}
                <div className="summary-section">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem' }}>
                    <Pill size={18} style={{ color: '#059669' }} aria-hidden="true" />
                    <h2 style={{ margin: 0, fontSize: '1.15rem' }}>
                      Current Medications ({currentMedications.length})
                    </h2>
                  </div>

                  {currentMedications.length === 0 ? (
                    <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--color-text-secondary)', fontStyle: 'italic' }}>
                      No active medications recorded by patient.
                    </p>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                      {currentMedications.map((med) => (
                        <div
                          key={med.id}
                          style={{
                            padding: '0.75rem 1rem',
                            backgroundColor: '#F8FAF9',
                            borderRadius: 'var(--radius-sm)',
                            border: '1px solid var(--color-border)',
                          }}
                        >
                          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                            <div style={{ fontWeight: 700, fontSize: '0.9375rem', color: 'var(--color-text)' }}>
                              {med.name}
                            </div>
                            <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
                              {med.dosage && <Badge variant="neutral">{med.dosage}</Badge>}
                              <Badge variant="success">Currently taking</Badge>
                            </div>
                          </div>

                          <div style={{ fontSize: '0.8125rem', color: 'var(--color-text-secondary)', marginTop: '0.35rem', display: 'flex', flexWrap: 'wrap', gap: '1rem' }}>
                            <span>
                              <strong>Frequency:</strong> {med.frequency || 'Not specified'}
                            </span>
                            <span>
                              <strong>Start Date:</strong> {med.start_date ? formatDate(med.start_date) : 'Not specified'}
                            </span>
                            {med.instructions && (
                              <span>
                                <strong>Instructions:</strong> {med.instructions}
                              </span>
                            )}
                          </div>

                          {med.notes && (
                            <div style={{ fontSize: '0.8125rem', color: 'var(--color-text)', marginTop: '0.35rem' }}>
                              <strong>Patient Notes:</strong> {med.notes}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* ── Section: Past / Discontinued Medications ── */}
                <div className="summary-section">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem' }}>
                    <Pill size={18} style={{ color: 'var(--color-text-muted)' }} aria-hidden="true" />
                    <h2 style={{ margin: 0, fontSize: '1.15rem' }}>
                      Past / Discontinued Medications ({pastMedications.length})
                    </h2>
                  </div>

                  {pastMedications.length === 0 ? (
                    <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--color-text-secondary)', fontStyle: 'italic' }}>
                      No past or discontinued medications recorded.
                    </p>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                      {pastMedications.map((med) => (
                        <div
                          key={med.id}
                          style={{
                            padding: '0.75rem 1rem',
                            backgroundColor: '#FAFAFA',
                            borderRadius: 'var(--radius-sm)',
                            border: '1px solid var(--color-border)',
                          }}
                        >
                          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                            <div style={{ fontWeight: 600, fontSize: '0.9375rem', color: 'var(--color-text)' }}>
                              {med.name}
                            </div>
                            <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
                              {med.dosage && <Badge variant="neutral">{med.dosage}</Badge>}
                              <Badge variant="neutral">Stopped / Completed</Badge>
                            </div>
                          </div>

                          <div style={{ fontSize: '0.8125rem', color: 'var(--color-text-secondary)', marginTop: '0.35rem', display: 'flex', flexWrap: 'wrap', gap: '1rem' }}>
                            <span>
                              <strong>Started:</strong> {med.start_date ? formatDate(med.start_date) : 'Not specified'}
                            </span>
                            <span>
                              <strong>Discontinued:</strong> {med.end_date ? formatDate(med.end_date) : 'Not specified'}
                            </span>
                          </div>

                          {med.notes && (
                            <div style={{ fontSize: '0.8125rem', color: 'var(--color-text)', marginTop: '0.35rem' }}>
                              <strong>Reason / Notes:</strong> {med.notes}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* ── Section: Recorded Symptoms ── */}
                <div className="summary-section">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem' }}>
                    <Stethoscope size={18} style={{ color: 'var(--color-primary)' }} aria-hidden="true" />
                    <h2 style={{ margin: 0, fontSize: '1.15rem' }}>
                      Recorded Symptoms & Concerns ({sortedSymptoms.length})
                    </h2>
                  </div>

                  {sortedSymptoms.length === 0 ? (
                    <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--color-text-secondary)', fontStyle: 'italic' }}>
                      No symptom assessments recorded by patient.
                    </p>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                      {sortedSymptoms.map((symptom) => (
                        <div
                          key={symptom.id}
                          style={{
                            padding: '0.85rem 1rem',
                            backgroundColor: '#F8FAF9',
                            borderRadius: 'var(--radius-sm)',
                            border: '1px solid var(--color-border)',
                          }}
                        >
                          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                            <div style={{ fontWeight: 700, fontSize: '0.9375rem', color: 'var(--color-text)' }}>
                              {symptom.symptom_name}
                            </div>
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
                          </div>

                          <div style={{ fontSize: '0.8125rem', color: 'var(--color-text-secondary)', marginTop: '0.35rem', display: 'flex', flexWrap: 'wrap', gap: '1rem' }}>
                            <span>
                              <strong>Reported Onset:</strong>{' '}
                              {symptom.started_at ? formatDate(symptom.started_at) : 'Not specified'}
                            </span>
                            <span>
                              <strong>Duration:</strong> {symptom.duration || 'Not specified'}
                            </span>
                            <span>
                              <strong>Frequency:</strong> {symptom.frequency || 'Not specified'}
                            </span>
                          </div>

                          {symptom.triggers && (
                            <div style={{ fontSize: '0.8125rem', color: 'var(--color-text)', marginTop: '0.35rem' }}>
                              <strong>Reported Triggers:</strong> {symptom.triggers}
                            </div>
                          )}

                          {symptom.currently_taking_anything && (
                            <div style={{ fontSize: '0.8125rem', color: 'var(--color-text)', marginTop: '0.35rem' }}>
                              <strong>Remedy / Treatment Tried:</strong>{' '}
                              {symptom.treatment_name || 'Taking remedy'}
                              {symptom.treatment_source ? ` (Source: ${symptom.treatment_source})` : ''}
                            </div>
                          )}

                          {symptom.healthcare_professional_consulted && (
                            <div style={{ fontSize: '0.8125rem', color: 'var(--color-text)', marginTop: '0.35rem' }}>
                              <strong>Prior Medical Consultation:</strong>{' '}
                              {symptom.healthcare_professional_type
                                ? `Yes (${symptom.healthcare_professional_type})`
                                : 'Yes'}
                            </div>
                          )}

                          {symptom.notes && (
                            <div style={{ fontSize: '0.8125rem', color: 'var(--color-text)', marginTop: '0.35rem' }}>
                              <strong>User Notes:</strong> {symptom.notes}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* ── Section: Uploaded Medical Reports ── */}
                <div className="summary-section">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem' }}>
                    <FileText size={18} style={{ color: '#2563EB' }} aria-hidden="true" />
                    <h2 style={{ margin: 0, fontSize: '1.15rem' }}>
                      Uploaded Medical Reports ({reports.length})
                    </h2>
                  </div>

                  {reports.length === 0 ? (
                    <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--color-text-secondary)', fontStyle: 'italic' }}>
                      No medical reports uploaded by patient.
                    </p>
                  ) : (
                    <ul style={{ margin: 0, paddingLeft: '1.25rem', fontSize: '0.875rem' }}>
                      {reports.map((report) => (
                        <li key={report.id} style={{ marginBottom: '0.35rem' }}>
                          <strong>{report.title}</strong>{' '}
                          <span style={{ color: 'var(--color-text-secondary)' }}>
                            · Uploaded on {formatDate(report.uploaded_at)}
                            {report.file_type ? ` (${report.file_type})` : ''}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* ── Section: Questions & Topics to Discuss ── */}
                <div className="summary-section">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}>
                    <HelpCircle size={18} style={{ color: 'var(--color-primary)' }} aria-hidden="true" />
                    <h2 style={{ margin: 0, fontSize: '1.15rem' }}>
                      Questions & Topics to Discuss
                    </h2>
                  </div>
                  <p style={{ margin: '0 0 0.75rem 0', fontSize: '0.8125rem', color: 'var(--color-text-secondary)' }}>
                    Factual discussion prompts based on your recorded information to help guide your visit:
                  </p>

                  <ul style={{ margin: 0, paddingLeft: '1.25rem', fontSize: '0.875rem', lineHeight: 1.6 }}>
                    {discussionTopics.map((topic, index) => (
                      <li key={index} style={{ marginBottom: '0.35rem' }}>
                        {topic.text}
                      </li>
                    ))}
                  </ul>

                  {/* Printable notes area for handwriting additional doctor questions */}
                  <div
                    style={{
                      marginTop: '1.25rem',
                      padding: '0.85rem 1rem',
                      borderRadius: 'var(--radius-sm)',
                      border: '1px dashed var(--color-border)',
                      backgroundColor: '#FAFAF9',
                    }}
                  >
                    <div style={{ fontSize: '0.8125rem', fontWeight: 700, color: 'var(--color-text)', marginBottom: '0.5rem' }}>
                      My personal notes & questions for the doctor:
                    </div>
                    <div style={{ height: '3.5rem', borderBottom: '1px dotted var(--color-border)' }} />
                    <div style={{ height: '2rem', borderBottom: '1px dotted var(--color-border)' }} />
                  </div>
                </div>

                {/* ── Clinical Disclaimer ── */}
                <div
                  className="summary-section"
                  style={{
                    fontSize: '0.75rem',
                    color: 'var(--color-text-muted)',
                    lineHeight: 1.5,
                  }}
                >
                  <p style={{ margin: 0 }}>
                    <strong>Notice:</strong> This summary document compiles patient-recorded information from HealBuddy for reference during a healthcare consultation. It does not provide medical diagnoses or treatment recommendations. All diagnoses, clinical evaluations, and prescription decisions must be made by a qualified healthcare professional.
                  </p>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}
