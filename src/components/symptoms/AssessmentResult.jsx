import { useState } from 'react'
import {
  AlertTriangle,
  ShieldCheck,
  AlertCircle,
  PhoneCall,
  UserCheck,
  Save,
  ChevronLeft,
  Calendar,
  Clock,
  Compass,
  CheckCircle2,
  MapPin,
  ExternalLink,
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { SAFETY_STATES } from './SafetyScreening.js'
import { getSpecialistRecommendation } from '../../lib/specialistRecommendations.js'
import Notice from '../ui/Notice.jsx'
import Badge from '../ui/Badge.jsx'

export default function AssessmentResult({
  symptom,
  answers,
  safetyResult,
  photoPreview,
  onSave,
  saving,
  onBackToEdit,
}) {
  const navigate = useNavigate()
  const [showEmergencyModal, setShowEmergencyModal] = useState(false)

  const isUrgent = safetyResult.state === SAFETY_STATES.URGENT
  const isCaution = safetyResult.state === SAFETY_STATES.CAUTION

  // Responsive healthcare professional recommendation based on symptom and safety state
  const recommendation = getSpecialistRecommendation({
    symptomId: symptom?.id,
    symptomName: symptom?.name,
    answers,
    safetyResult,
  })
  const careCategory = recommendation.category

  function handleNavigateFindCare() {
    navigate('/find-care', {
      state: {
        fromAssessment: true,
        symptomName: symptom.name,
        safetyState: safetyResult.state,
        careCategory: careCategory,
        recommendationNote: recommendation.note,
      },
    })
  }

  // Helper to format values with optional "Other" description
  function formatFieldWithOther(val, otherVal) {
    if (Array.isArray(val)) {
      const items = val.map((item) => {
        if (item === 'Other' && otherVal?.trim()) {
          return `Other (${otherVal.trim()})`
        }
        return item
      })
      return items.join(', ')
    }
    if (val === 'Other' && otherVal?.trim()) {
      return `Other (${otherVal.trim()})`
    }
    return val || ''
  }

  const areasVal = formatFieldWithOther(
    answers.pain_locations ||
      answers.joint_locations ||
      answers.affected_areas ||
      answers.body_areas ||
      answers.weakness_locations ||
      answers.location,
    answers.pain_locations_other ||
      answers.joint_locations_other ||
      answers.affected_areas_other ||
      answers.body_areas_other ||
      answers.weakness_locations_other
  )

  const sensationsVal = formatFieldWithOther(
    answers.sensations ||
      answers.sensation_character ||
      answers.pain_character,
    answers.sensations_other || answers.sensation_character_other
  )

  const associatedVal = Array.isArray(answers.associated_symptoms)
    ? answers.associated_symptoms.join(', ')
    : answers.associated_symptoms || ''

  const radiationVal = formatFieldWithOther(
    answers.pain_radiation,
    answers.pain_radiation_other
  )

  const numbnessVal = Array.isArray(answers.numbness_location)
    ? formatFieldWithOther(answers.numbness_location, answers.numbness_location_other)
    : answers.numbness_location || ''

  return (
    <div className="symptom-result-container">
      {/* ─── URGENT WARNING BANNER ─────────────────────────────────────────── */}
      {isUrgent ? (
        <div className="symptom-urgent-card" role="alert">
          <div className="symptom-urgent-header">
            <div className="symptom-urgent-icon-wrap">
              <AlertTriangle size={24} className="symptom-urgent-icon" />
            </div>
            <div>
              <h3 className="symptom-urgent-title">Please seek urgent medical attention</h3>
              <p className="symptom-urgent-subtitle">
                Some of the symptoms you reported can require prompt medical assessment.
              </p>
            </div>
          </div>

          <div className="symptom-urgent-reasons-box">
            <h4 className="symptom-urgent-reasons-title">Reported warning signs:</h4>
            <ul className="symptom-urgent-reasons-list">
              {safetyResult.reasons.map((reason, idx) => (
                <li key={idx}>{reason}</li>
              ))}
            </ul>
          </div>

          <div className="symptom-urgent-actions">
            <button
              type="button"
              className="btn btn-danger symptom-emergency-btn"
              onClick={() => setShowEmergencyModal(true)}
            >
              <PhoneCall size={18} />
              <span>Emergency Help</span>
            </button>
            <p className="symptom-urgent-action-hint">
              If you feel your condition is critical or life-threatening, call your local emergency services right away.
            </p>
          </div>
        </div>
      ) : isCaution ? (
        /* ─── CAUTION BANNER ───────────────────────────────────────────────── */
        <div className="symptom-caution-card">
          <div className="symptom-caution-header">
            <AlertCircle size={22} className="symptom-caution-icon" />
            <div>
              <h3 className="symptom-caution-title">Prompt medical review recommended</h3>
              <p className="symptom-caution-subtitle">
                Some of the symptoms you reported may be worth discussing with a healthcare professional.
              </p>
            </div>
          </div>
          {safetyResult.reasons && safetyResult.reasons.length > 0 && (
            <ul className="symptom-caution-reasons">
              {safetyResult.reasons.map((r, i) => (
                <li key={i}>{r}</li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        /* ─── NORMAL BANNER ────────────────────────────────────────────────── */
        <div className="symptom-normal-card">
          <div className="symptom-normal-header">
            <ShieldCheck size={22} className="symptom-normal-icon" />
            <div>
              <h3 className="symptom-normal-title">No urgent warning flags detected</h3>
              <p className="symptom-normal-subtitle">
                Nothing in your answers matched the urgent warning patterns in this assessment.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ─── STRUCTURED REPORT SUMMARY ───────────────────────────────────────── */}
      <div className="symptom-summary-card">
        <div className="symptom-summary-header">
          <h3 className="symptom-summary-title">Based on what you reported</h3>
          <Badge
            variant={
              isUrgent ? 'error' : isCaution ? 'warning' : 'success'
            }
          >
            Safety: {safetyResult.state}
          </Badge>
        </div>

        <div className="symptom-summary-grid">
          <div className="symptom-summary-item">
            <span className="symptom-summary-label">Symptom</span>
            <span className="symptom-summary-val">{symptom.name}</span>
          </div>

          <div className="symptom-summary-item">
            <span className="symptom-summary-label">Your reported severity</span>
            <span className="symptom-summary-val">
              {answers.severity}/10 ·{' '}
              {Number(answers.severity) <= 3
                ? 'Mild'
                : Number(answers.severity) <= 6
                ? 'Moderate'
                : 'Severe'}
            </span>
          </div>

          {(answers.affected_side || answers.side) && (
            <div className="symptom-summary-item">
              <span className="symptom-summary-label">Side</span>
              <span className="symptom-summary-val">{answers.affected_side || answers.side}</span>
            </div>
          )}

          {areasVal && (
            <div className="symptom-summary-item">
              <span className="symptom-summary-label">Areas</span>
              <span className="symptom-summary-val">{areasVal}</span>
            </div>
          )}

          {sensationsVal && (
            <div className="symptom-summary-item">
              <span className="symptom-summary-label">Sensation</span>
              <span className="symptom-summary-val">{sensationsVal}</span>
            </div>
          )}

          {answers.started_at && (
            <div className="symptom-summary-item">
              <span className="symptom-summary-label">Started</span>
              <span className="symptom-summary-val">{answers.started_at}</span>
            </div>
          )}

          {answers.onset && (
            <div className="symptom-summary-item">
              <span className="symptom-summary-label">Onset</span>
              <span className="symptom-summary-val">{answers.onset}</span>
            </div>
          )}

          {answers.frequency && (
            <div className="symptom-summary-item">
              <span className="symptom-summary-label">Frequency</span>
              <span className="symptom-summary-val">{answers.frequency}</span>
            </div>
          )}

          {answers.progression && (
            <div className="symptom-summary-item">
              <span className="symptom-summary-label">Trend</span>
              <span className="symptom-summary-val">{answers.progression}</span>
            </div>
          )}

          {associatedVal && (
            <div className="symptom-summary-item">
              <span className="symptom-summary-label">Associated symptoms</span>
              <span className="symptom-summary-val">{associatedVal}</span>
            </div>
          )}

          {radiationVal && (
            <div className="symptom-summary-item">
              <span className="symptom-summary-label">Pain travels to</span>
              <span className="symptom-summary-val">{radiationVal}</span>
            </div>
          )}

          {answers.swelling_side && (
            <div className="symptom-summary-item">
              <span className="symptom-summary-label">Swelling location</span>
              <span className="symptom-summary-val">{answers.swelling_side}</span>
            </div>
          )}

          {answers.swelling_scope && (
            <div className="symptom-summary-item">
              <span className="symptom-summary-label">Swelling distribution</span>
              <span className="symptom-summary-val">{answers.swelling_scope}</span>
            </div>
          )}

          {numbnessVal && (
            <div className="symptom-summary-item">
              <span className="symptom-summary-label">Numbness / tingling location</span>
              <span className="symptom-summary-val">{numbnessVal}</span>
            </div>
          )}

          {answers.weakness_onset && (
            <div className="symptom-summary-item">
              <span className="symptom-summary-label">Weakness onset</span>
              <span className="symptom-summary-val">{answers.weakness_onset}</span>
            </div>
          )}

          {answers.injury_timing && (
            <div className="symptom-summary-item">
              <span className="symptom-summary-label">Injury timing</span>
              <span className="symptom-summary-val">{answers.injury_timing}</span>
            </div>
          )}

          {answers.speech_onset && (
            <div className="symptom-summary-item">
              <span className="symptom-summary-label">Speech difficulty onset</span>
              <span className="symptom-summary-val">{answers.speech_onset}</span>
            </div>
          )}

          {answers.happening_now && (
            <div className="symptom-summary-item">
              <span className="symptom-summary-label">Happening right now</span>
              <span className="symptom-summary-val">{answers.happening_now}</span>
            </div>
          )}

          {answers.temperature && (
            <div className="symptom-summary-item">
              <span className="symptom-summary-label">Temperature</span>
              <span className="symptom-summary-val">
                {typeof answers.temperature === 'number' || (!isNaN(parseFloat(answers.temperature)) && !isNaN(answers.temperature))
                  ? `${answers.temperature} °C`
                  : answers.temperature}
              </span>
            </div>
          )}

          {answers.measurement_method && (
            <div className="symptom-summary-item">
              <span className="symptom-summary-label">Measured via</span>
              <span className="symptom-summary-val">
                {formatFieldWithOther(answers.measurement_method, answers.measurement_method_other)}
              </span>
            </div>
          )}

          {answers.cough_type && (
            <div className="symptom-summary-item">
              <span className="symptom-summary-label">Cough type</span>
              <span className="symptom-summary-val">{answers.cough_type}</span>
            </div>
          )}

          {answers.cough_frequency && (
            <div className="symptom-summary-item">
              <span className="symptom-summary-label">Cough frequency</span>
              <span className="symptom-summary-val">{answers.cough_frequency}</span>
            </div>
          )}

          {answers.mucus_character && (
            <div className="symptom-summary-item">
              <span className="symptom-summary-label">Mucus / phlegm</span>
              <span className="symptom-summary-val">
                {Array.isArray(answers.mucus_character)
                  ? answers.mucus_character.join(', ')
                  : answers.mucus_character}
              </span>
            </div>
          )}

          {answers.cough_triggers && (
            <div className="symptom-summary-item">
              <span className="symptom-summary-label">Triggers</span>
              <span className="symptom-summary-val">
                {formatFieldWithOther(answers.cough_triggers, answers.cough_triggers_other)}
              </span>
            </div>
          )}

          {answers.symptoms_experienced && (
            <div className="symptom-summary-item">
              <span className="symptom-summary-label">Symptoms experienced</span>
              <span className="symptom-summary-val">
                {formatFieldWithOther(answers.symptoms_experienced, answers.symptoms_experienced_other)}
              </span>
            </div>
          )}

          {answers.breathing_affected && (
            <div className="symptom-summary-item">
              <span className="symptom-summary-label">Breathing impact</span>
              <span className="symptom-summary-val">{answers.breathing_affected}</span>
            </div>
          )}

          {answers.fluid_intake && (
            <div className="symptom-summary-item">
              <span className="symptom-summary-label">Fluids intake</span>
              <span className="symptom-summary-val">{answers.fluid_intake}</span>
            </div>
          )}

          {answers.throat_sensations && (
            <div className="symptom-summary-item">
              <span className="symptom-summary-label">Throat sensation</span>
              <span className="symptom-summary-val">
                {formatFieldWithOther(answers.throat_sensations, answers.throat_sensations_other)}
              </span>
            </div>
          )}

          {answers.swallowing_ability && (
            <div className="symptom-summary-item">
              <span className="symptom-summary-label">Swallowing ability</span>
              <span className="symptom-summary-val">{answers.swallowing_ability}</span>
            </div>
          )}

          {answers.stool_frequency && (
            <div className="symptom-summary-item">
              <span className="symptom-summary-label">Stool frequency</span>
              <span className="symptom-summary-val">{answers.stool_frequency}</span>
            </div>
          )}

          {answers.stool_appearance && (
            <div className="symptom-summary-item">
              <span className="symptom-summary-label">Stool appearance</span>
              <span className="symptom-summary-val">
                {Array.isArray(answers.stool_appearance)
                  ? answers.stool_appearance.join(', ')
                  : answers.stool_appearance}
              </span>
            </div>
          )}

          {answers.hydration && (
            <div className="symptom-summary-item">
              <span className="symptom-summary-label">Hydration</span>
              <span className="symptom-summary-val">{answers.hydration}</span>
            </div>
          )}

          {answers.urination && (
            <div className="symptom-summary-item">
              <span className="symptom-summary-label">Urination</span>
              <span className="symptom-summary-val">{answers.urination}</span>
            </div>
          )}

          {answers.bowel_experiences && (
            <div className="symptom-summary-item">
              <span className="symptom-summary-label">Bowel symptoms</span>
              <span className="symptom-summary-val">
                {formatFieldWithOther(answers.bowel_experiences, answers.bowel_experiences_other)}
              </span>
            </div>
          )}

          {answers.pass_gas && (
            <div className="symptom-summary-item">
              <span className="symptom-summary-label">Passing gas</span>
              <span className="symptom-summary-val">{answers.pass_gas}</span>
            </div>
          )}
        </div>

        {photoPreview && (
          <div className="symptom-summary-photo-preview">
            <span className="symptom-summary-label">Documented Photo:</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginTop: '0.35rem' }}>
              <img src={photoPreview} alt="Attached symptom" className="symptom-summary-thumb" />
              <span style={{ fontSize: '0.8125rem', color: 'var(--color-text-secondary)' }}>
                Visual finding documented for your consultation record.
              </span>
            </div>
          </div>
        )}
      </div>

      {/* ─── HEALTHCARE PROFESSIONAL TO CONSIDER ─────────────────────────────── */}
      <div className="symptom-care-recommendation-card">
        <div className="symptom-care-rec-header">
          <UserCheck size={20} className="symptom-care-rec-icon" />
          <h4 className="symptom-care-rec-title">Healthcare professional to consider</h4>
        </div>
        <div className="symptom-care-rec-body">
          <p className="symptom-care-rec-name">{careCategory}</p>
          <p className="symptom-care-rec-note">{recommendation.note}</p>
        </div>

        <div className="symptom-find-care-bridge">
          <button
            type="button"
            className="btn btn-secondary symptom-find-care-btn"
            onClick={handleNavigateFindCare}
          >
            <Compass size={17} />
            <span>Find Care</span>
          </button>
          <span className="symptom-find-care-hint">
            View care options and prepare your visit details.
          </span>
        </div>
      </div>

      {/* ─── ACTION BUTTONS ─────────────────────────────────────────────────── */}
      <div className="symptom-result-footer">
        <button
          type="button"
          className="btn btn-secondary"
          onClick={onBackToEdit}
          disabled={saving}
        >
          <ChevronLeft size={17} />
          <span>Edit Answers</span>
        </button>

        <button
          type="button"
          className="btn btn-primary symptom-save-record-btn"
          onClick={onSave}
          disabled={saving}
        >
          <Save size={18} />
          <span>{saving ? 'Saving Record...' : 'Save Symptom Record'}</span>
        </button>
      </div>

      {/* ─── EMERGENCY MODAL ──────────────────────────────────────────────── */}
      {showEmergencyModal && (
        <div className="symptom-emergency-dialog-overlay" onClick={() => setShowEmergencyModal(false)}>
          <div className="symptom-emergency-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="symptom-emergency-dialog-header">
              <AlertTriangle size={24} color="#DC2626" />
              <h3 style={{ margin: 0, color: '#DC2626' }}>Emergency Care Support</h3>
            </div>
            <p style={{ margin: '1rem 0 0.5rem', color: 'var(--color-text)', fontSize: '0.9375rem', lineHeight: 1.5 }}>
              If you or someone near you has severe chest discomfort, breathing difficulty, sudden weakness, or loss of consciousness, contact emergency medical services immediately.
            </p>
            <div className="symptom-emergency-dialog-box">
              <p style={{ margin: 0, fontSize: '0.9375rem', fontWeight: 600, color: '#16302B' }}>
                112 — Emergency Response Support System
              </p>
              <p style={{ margin: '0.35rem 0 0', fontSize: '0.875rem', color: 'var(--color-text-secondary)' }}>
                For immediate emergencies in India, call <strong>112</strong>. HealBuddy does not provide emergency medical care.
              </p>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '1.25rem' }}>
              <a
                href="tel:112"
                className="btn btn-danger"
                style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}
              >
                <PhoneCall size={16} />
                <span>Call 112</span>
              </a>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setShowEmergencyModal(false)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
