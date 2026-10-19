import { useState, useEffect, useRef } from 'react'
import {
  Plus,
  Trash2,
  Edit3,
  Calendar,
  Clock,
  Pill,
  UserCheck,
  ChevronDown,
  ChevronUp,
  Activity,
  AlertCircle,
  Compass,
} from 'lucide-react'
import { supabase } from '../lib/supabase.js'
import PageHeader from '../components/ui/PageHeader.jsx'
import Card from '../components/ui/Card.jsx'
import Button from '../components/ui/Button.jsx'
import Notice from '../components/ui/Notice.jsx'
import EmptyState from '../components/ui/EmptyState.jsx'
import Modal from '../components/ui/Modal.jsx'
import Badge from '../components/ui/Badge.jsx'
import SymptomAssessmentModal from '../components/symptoms/SymptomAssessmentModal.jsx'
import { extractCareCategoryFromSymptom } from '../lib/specialistRecommendations.js'
import { useVoiceAssistant } from '../context/VoiceAssistantContext.jsx'

// ─── Helpers ───────────────────────────────────────────────────────────────────
function formatDate(isoString) {
  if (!isoString) return '—'
  try {
    const d = new Date(isoString)
    const day = String(d.getDate()).padStart(2, '0')
    const month = String(d.getMonth() + 1).padStart(2, '0')
    const year = d.getFullYear()
    return `${day}/${month}/${year}`
  } catch {
    return isoString
  }
}

function formatRelativeStarted(isoString) {
  if (!isoString) return 'Not specified'
  try {
    const date = new Date(isoString)
    const now = new Date()
    const diffDays = Math.floor((now - date) / (1000 * 60 * 60 * 24))
    if (diffDays === 0) return 'Today'
    if (diffDays === 1) return 'Yesterday'
    if (diffDays > 1 && diffDays < 30) return `${diffDays} days ago`
    return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
  } catch {
    return isoString
  }
}

function getSeverityBadge(severity) {
  const num = Number(severity)
  if (num <= 3) {
    return {
      label: `${num}/10 · Mild`,
      className: 'badge badge-neutral',
      color: '#0F766E',
    }
  }
  if (num <= 6) {
    return {
      label: `${num}/10 · Moderate`,
      className: 'badge badge-neutral',
      color: '#0284C7',
    }
  }
  return {
    label: `${num}/10 · Severe`,
    className: 'badge badge-neutral',
    color: '#D97706',
  }
}

export default function SymptomsPage() {
  const [symptoms, setSymptoms] = useState([])
  const [loading, setLoading] = useState(true)
  const [fetchError, setFetchError] = useState(null)

  // Assessment wizard modal state (Add / Edit)
  const [assessmentModalOpen, setAssessmentModalOpen] = useState(false)
  const [editingSymptom, setEditingSymptom] = useState(null)
  const [voicePrefillSlots, setVoicePrefillSlots] = useState(null)

  let registerPageActions = null
  try {
    const voiceCtx = useVoiceAssistant()
    registerPageActions = voiceCtx?.registerPageActions
  } catch {
    // ignore if outside VoiceAssistantProvider
  }

  // Delete modal state
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState(null)

  // Expanded cards state
  const [expandedCards, setExpandedCards] = useState({})

  function toggleCardExpanded(id) {
    setExpandedCards((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  // ── Auth Helper ────────────────────────────────────────────────────────────
  async function getAuthenticatedUserId() {
    const { data: { session } } = await supabase.auth.getSession()
    return session?.user?.id ?? null
  }

  // ── Load Symptoms ──────────────────────────────────────────────────────────
  async function loadSymptoms(showSpinner = true) {
    if (showSpinner) setLoading(true)
    setFetchError(null)

    const userId = await getAuthenticatedUserId()
    if (!userId) {
      setFetchError('You are not signed in. Please log in to view your symptoms.')
      if (showSpinner) setLoading(false)
      return
    }

    const { data, error } = await supabase
      .from('symptoms')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })

    if (error) {
      setFetchError('Could not load your symptoms. Please refresh the page to try again.')
    } else {
      setSymptoms(data || [])
    }
    if (showSpinner) setLoading(false)
  }

  useEffect(() => {
    loadSymptoms()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ── Open Add Assessment Wizard ─────────────────────────────────────────────
  function handleOpenAdd() {
    setEditingSymptom(null)
    setVoicePrefillSlots(null)
    setAssessmentModalOpen(true)
  }

  function handleOpenAddWithSlots(slots = {}) {
    setEditingSymptom(null)
    setVoicePrefillSlots(slots)
    setAssessmentModalOpen(true)
  }

  function handleSymptomSaved(savedData) {
    if (savedData) {
      setSymptoms((prev) => [savedData, ...prev.filter((s) => s.id !== savedData.id)])
    }
    setAssessmentModalOpen(false)
    setVoicePrefillSlots(null)
    setEditingSymptom(null)
    loadSymptoms(false)
  }

  async function handleSaveSymptomFromVoice(slots = {}) {
    const symName = (slots.symptom_name || '').trim()
    if (!symName) {
      return { success: false, error: 'Symptom name is required.' }
    }
    const userId = await getAuthenticatedUserId()
    if (!userId) {
      return { success: false, error: 'Your session has expired. Please log in again.' }
    }
    const payload = {
      user_id: userId,
      symptom_name: symName,
      severity: typeof slots.severity === 'number' ? slots.severity : 5,
      started_at: new Date().toISOString(),
      notes: slots.notes ? slots.notes.trim() : null,
    }
    try {
      const { data, error } = await supabase
        .from('symptoms')
        .insert([payload])
        .select()
        .single()
      if (error) throw error
      setSymptoms((prev) => [data, ...prev.filter((s) => s.id !== data.id)])
      setAssessmentModalOpen(false)
      setVoicePrefillSlots(null)
      loadSymptoms(false)
      return { success: true, data }
    } catch (err) {
      return { success: false, error: err.message || 'Could not save symptom record.' }
    }
  }

  const assessmentBridgeRef = useRef(null)

  // Register page actions with shared Voice Assistant
  useEffect(() => {
    if (typeof registerPageActions === 'function') {
      const unregister = registerPageActions({
        openRecordSymptom: (slots) => {
          handleOpenAddWithSlots(slots)
        },
        openAssessment: (options = {}) => {
          setEditingSymptom(null)
          setVoicePrefillSlots(options)
          setAssessmentModalOpen(true)
        },
        getAssessmentBridge: () => assessmentBridgeRef.current,
        selectSymptom: (id, name) => {
          if (assessmentBridgeRef.current?.selectSymptom) {
            assessmentBridgeRef.current.selectSymptom(id, name)
          }
        },
        answerAssessmentQuestion: (val) => {
          if (assessmentBridgeRef.current?.answerCurrentQuestion) {
            return assessmentBridgeRef.current.answerCurrentQuestion(val)
          }
          return null
        },
        previousAssessmentQuestion: () => {
          if (assessmentBridgeRef.current?.previousQuestion) {
            return assessmentBridgeRef.current.previousQuestion()
          }
          return null
        },
        saveAssessment: async () => {
          if (assessmentBridgeRef.current?.saveAssessment) {
            return await assessmentBridgeRef.current.saveAssessment()
          }
        },
        cancelAssessment: () => {
          setAssessmentModalOpen(false)
          setVoicePrefillSlots(null)
        },
        updateSymptomSlots: (slots) => {
          setVoicePrefillSlots((prev) => ({
            ...(prev || {}),
            ...(slots || {}),
          }))
        },
        saveSymptom: async (slots) => {
          return await handleSaveSymptomFromVoice(slots)
        },
        cancelSymptom: () => {
          setAssessmentModalOpen(false)
          setVoicePrefillSlots(null)
        },
      })
      return unregister
    }
  }, [registerPageActions])

  // ── Open Edit Assessment Wizard ────────────────────────────────────────────
  function handleOpenEdit(symptom) {
    setEditingSymptom(symptom)
    setVoicePrefillSlots(null)
    setAssessmentModalOpen(true)
  }

  // ── Assessment Saved Callback ──────────────────────────────────────────────
  function handleSymptomSaved(record, type) {
    if (type === 'create') {
      setSymptoms((prev) => [record, ...prev.filter((s) => s.id !== record.id)])
    } else {
      setSymptoms((prev) => prev.map((s) => (s.id === record.id ? record : s)))
    }
    // Refresh quietly in background
    loadSymptoms(false)
  }

  // ── Delete Symptom ─────────────────────────────────────────────────────────
  async function confirmDelete() {
    if (!deleteTarget) return
    setDeleting(true)
    setDeleteError(null)

    const userId = await getAuthenticatedUserId()
    if (!userId) {
      setDeleteError('Your session has expired. Please log in again.')
      setDeleting(false)
      return
    }

    const { error } = await supabase
      .from('symptoms')
      .delete()
      .eq('id', deleteTarget.id)
      .eq('user_id', userId)

    if (error) {
      setDeleteError('Could not delete symptom. Please try again.')
      setDeleting(false)
      return
    }

    setSymptoms((prev) => prev.filter((s) => s.id !== deleteTarget.id))
    setDeleting(false)
    setDeleteTarget(null)
  }

  return (
    <div>
      <PageHeader
        title="Symptoms"
        description="Track how you feel over time. Clear, organized records help your doctor understand your health story."
        actions={
          <Button icon={Plus} onClick={handleOpenAdd}>
            Record New Symptom
          </Button>
        }
      />

      <Notice variant="warning" title="In an emergency, do not wait">
        If you or someone near you has chest pain, trouble breathing, signs of a stroke, heavy bleeding, or is not
        responding, contact your local emergency number immediately.
      </Notice>

      {/* Error state */}
      {fetchError && (
        <div style={{ marginTop: '1.25rem' }}>
          <Notice variant="error" title="Unable to load symptoms">
            {fetchError}
          </Notice>
        </div>
      )}

      {/* Loading state */}
      {loading && !fetchError && (
        <div style={{ padding: '3rem 1rem', textAlign: 'center', color: 'var(--color-text-secondary)' }}>
          <Activity size={28} className="spin" style={{ margin: '0 auto 0.75rem auto', color: 'var(--color-primary)' }} />
          <p style={{ margin: 0, fontWeight: 500 }}>Loading your symptoms...</p>
        </div>
      )}

      {/* Empty state */}
      {!loading && !fetchError && symptoms.length === 0 && (
        <section className="section" style={{ marginTop: '1.5rem' }}>
          <EmptyState>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.875rem', padding: '1.5rem 0' }}>
              <div style={{ width: '48px', height: '48px', borderRadius: '50%', background: '#F0FDFA', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#0F766E' }}>
                <Activity size={26} />
              </div>
              <h3 style={{ margin: 0, fontSize: '1.125rem', color: 'var(--color-text)' }}>No symptoms recorded yet.</h3>
              <p style={{ margin: 0, color: 'var(--color-text-secondary)', maxWidth: '420px', textAlign: 'center' }}>
                Record a symptom to start your assessment and organize your health history.
              </p>
              <Button icon={Plus} onClick={handleOpenAdd} style={{ marginTop: '0.5rem' }}>
                Record New Symptom
              </Button>
            </div>
          </EmptyState>
        </section>
      )}

      {/* Symptom list */}
      {!loading && !fetchError && symptoms.length > 0 && (
        <section className="section" style={{ marginTop: '1.5rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '1rem' }}>
            <h2 className="section-title" style={{ margin: 0 }}>
              Symptom Records ({symptoms.length})
            </h2>
            <span style={{ fontSize: '0.8125rem', color: 'var(--color-text-secondary)' }}>
              Ordered newest first
            </span>
          </div>

          <div className="symptoms-list">
            {symptoms.map((symptom) => {
              const badgeInfo = getSeverityBadge(symptom.severity)
              const isExpanded = Boolean(expandedCards[symptom.id])
              const hasExtraDetails = Boolean(
                symptom.triggers ||
                symptom.notes ||
                (symptom.currently_taking_anything && symptom.treatment_details)
              )

              return (
                <div key={symptom.id} className="symptom-card">
                  {/* Card Header */}
                  <div className="symptom-card-header">
                    <div>
                      <div className="symptom-card-title">{symptom.symptom_name}</div>
                      <div className="symptom-card-subtitle">
                        Recorded on {formatDate(symptom.created_at)}
                      </div>
                    </div>

                    <div className="symptom-card-actions">
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.35rem',
                          padding: '0.25rem 0.65rem',
                          borderRadius: '9999px',
                          fontSize: '0.8125rem',
                          fontWeight: 600,
                          backgroundColor: '#F1F5F9',
                          color: badgeInfo.color,
                        }}
                      >
                        Severity: {badgeInfo.label}
                      </span>
                      <button
                        type="button"
                        className="icon-button"
                        onClick={() => handleOpenEdit(symptom)}
                        title="Edit symptom record"
                        aria-label="Edit symptom"
                      >
                        <Edit3 size={17} />
                      </button>
                      <button
                        type="button"
                        className="icon-button"
                        onClick={() => setDeleteTarget(symptom)}
                        title="Delete symptom record"
                        aria-label="Delete symptom"
                        style={{ color: 'var(--color-error)' }}
                      >
                        <Trash2 size={17} />
                      </button>
                    </div>
                  </div>

                  {/* Metrics Quick-Grid */}
                  <div className="symptom-metrics-grid">
                    <div className="symptom-metric-item">
                      <div className="symptom-metric-label">
                        <Calendar size={13} style={{ verticalAlign: 'text-bottom', marginRight: '4px' }} />
                        Started
                      </div>
                      <div className="symptom-metric-val">
                        {symptom.started_at ? formatRelativeStarted(symptom.started_at) : 'Not specified'}
                      </div>
                    </div>

                    <div className="symptom-metric-item">
                      <div className="symptom-metric-label">
                        <Clock size={13} style={{ verticalAlign: 'text-bottom', marginRight: '4px' }} />
                        Duration
                      </div>
                      <div className="symptom-metric-val">
                        {symptom.duration || 'Not specified'}
                      </div>
                    </div>

                    <div className="symptom-metric-item">
                      <div className="symptom-metric-label">
                        <Activity size={13} style={{ verticalAlign: 'text-bottom', marginRight: '4px' }} />
                        Frequency
                      </div>
                      <div className="symptom-metric-val">
                        {symptom.frequency || 'Not specified'}
                      </div>
                    </div>

                    <div className="symptom-metric-item">
                      <div className="symptom-metric-label">
                        <Pill size={13} style={{ verticalAlign: 'text-bottom', marginRight: '4px' }} />
                        Treatment
                      </div>
                      <div className="symptom-metric-val">
                        {symptom.currently_taking_anything
                          ? symptom.treatment_name ? `Taking: ${symptom.treatment_name}` : 'Taking remedy'
                          : 'None reported'}
                      </div>
                    </div>

                    <div className="symptom-metric-item">
                      <div className="symptom-metric-label">
                        <UserCheck size={13} style={{ verticalAlign: 'text-bottom', marginRight: '4px' }} />
                        Professional Consulted
                      </div>
                      <div className="symptom-metric-val">
                        {symptom.healthcare_professional_consulted
                          ? symptom.healthcare_professional_type ? `Yes (${symptom.healthcare_professional_type})` : 'Yes'
                          : 'No'}
                      </div>
                    </div>
                  </div>

                  {/* Healthcare Professional Guidance Box */}
                  <div className="symptom-care-guidance-box">
                    <div className="symptom-care-guidance-title">Healthcare professional to consider</div>
                    <div className="symptom-care-guidance-text">
                      {extractCareCategoryFromSymptom(symptom)} — Consult a healthcare provider for personalized medical evaluation.
                    </div>
                  </div>

                  {/* Expand / Collapse Details Button */}
                  {hasExtraDetails && (
                    <div style={{ marginTop: '0.75rem' }}>
                      <button
                        type="button"
                        className="btn-ghost"
                        onClick={() => toggleCardExpanded(symptom.id)}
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
                          fontWeight: 500,
                        }}
                      >
                        {isExpanded ? (
                          <>
                            <ChevronUp size={15} /> Hide notes & assessment details
                          </>
                        ) : (
                          <>
                            <ChevronDown size={15} /> View notes & assessment details
                          </>
                        )}
                      </button>

                      {isExpanded && (
                        <div className="symptom-notes-box">
                          {symptom.triggers && (
                            <div className="symptom-notes-row">
                              <span className="symptom-notes-label">Triggers:</span>
                              <span className="symptom-notes-content">{symptom.triggers}</span>
                            </div>
                          )}
                          {symptom.notes && (
                            <div className="symptom-notes-row">
                              <span className="symptom-notes-label">Notes & Details:</span>
                              <span className="symptom-notes-content">{symptom.notes}</span>
                            </div>
                          )}
                          {symptom.currently_taking_anything && symptom.treatment_source && (
                            <div className="symptom-notes-row">
                              <span className="symptom-notes-label">Treatment source:</span>
                              <span className="symptom-notes-content">{symptom.treatment_source}</span>
                            </div>
                          )}
                          {symptom.currently_taking_anything && symptom.treatment_details && (
                            <div className="symptom-notes-row">
                              <span className="symptom-notes-label">Treatment notes:</span>
                              <span className="symptom-notes-content">{symptom.treatment_details}</span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </section>
      )}

      {/* ── Symptom Assessment Wizard Modal ───────────────────────────────────── */}
      <SymptomAssessmentModal
        isOpen={assessmentModalOpen}
        onClose={() => {
          setAssessmentModalOpen(false)
          setVoicePrefillSlots(null)
        }}
        onSaved={handleSymptomSaved}
        editingSymptom={editingSymptom}
        initialSlots={voicePrefillSlots}
        voiceBridgeRef={assessmentBridgeRef}
      />

      {/* ── Delete Confirmation Modal ────────────────────────────────────────── */}
      <Modal
        isOpen={Boolean(deleteTarget)}
        onClose={() => {
          if (!deleting) setDeleteTarget(null)
        }}
        title="Delete Symptom Record"
        footer={
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', width: '100%' }}>
            <Button
              variant="secondary"
              type="button"
              disabled={deleting}
              onClick={() => setDeleteTarget(null)}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              type="button"
              disabled={deleting}
              onClick={confirmDelete}
            >
              {deleting ? 'Deleting...' : 'Delete record'}
            </Button>
          </div>
        }
      >
        <p style={{ margin: '0 0 1rem 0', color: 'var(--color-text)' }}>
          Are you sure you want to delete the record for{' '}
          <strong>{deleteTarget?.symptom_name}</strong>?
        </p>
        <p style={{ margin: 0, color: 'var(--color-text-secondary)', fontSize: '0.875rem' }}>
          This will permanently remove the record from your symptom history. This action cannot be undone.
        </p>
        {deleteError && (
          <div style={{ marginTop: '1rem' }}>
            <Notice variant="error" title="Delete failed">
              {deleteError}
            </Notice>
          </div>
        )}
      </Modal>
    </div>
  )
}
