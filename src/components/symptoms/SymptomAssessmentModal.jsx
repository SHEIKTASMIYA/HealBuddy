import { useState, useEffect, useRef, useCallback } from 'react'
import Modal from '../ui/Modal.jsx'
import Notice from '../ui/Notice.jsx'
import SymptomSelector from './SymptomSelector.jsx'
import SymptomQuestions from './SymptomQuestions.jsx'
import AssessmentResult from './AssessmentResult.jsx'
import { evaluateSafety, SAFETY_STATES } from './SafetyScreening.js'
import { getSymptomDefinition } from '../../data/symptomDefinitions.js'
import { getSpecialistRecommendation } from '../../lib/specialistRecommendations.js'
import { supabase } from '../../lib/supabase.js'
import { useVoiceAssistant } from '../../context/VoiceAssistantContext.jsx'

function getTodayString() {
  return new Date().toISOString().split('T')[0]
}

function convertStartedAtToISO(startedVal) {
  if (!startedVal) return new Date().toISOString()
  const now = new Date()
  const s = String(startedVal).trim()
  if (s === 'Today') {
    return now.toISOString()
  }
  if (s === '1–3 days ago' || s === '1-3 days ago') {
    return new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000).toISOString()
  }
  if (s === '4–7 days ago' || s === '4-7 days ago') {
    return new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000).toISOString()
  }
  if (s === '1–4 weeks ago' || s === '1-4 weeks ago') {
    return new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000).toISOString()
  }
  if (s === 'More than a month ago') {
    return new Date(now.getTime() - 40 * 24 * 60 * 60 * 1000).toISOString()
  }
  if (s === 'Not sure') {
    return now.toISOString()
  }
  const parsed = new Date(startedVal)
  if (!isNaN(parsed.getTime())) {
    return parsed.toISOString()
  }
  return now.toISOString()
}

const INITIAL_ANSWERS = {
  severity: 5,
  started_at: 'Today',
  duration: '',
  frequency: '',
  progression: 'About the same',
  notes: '',
  currently_taking_anything: false,
  treatment_name: '',
  treatment_source: '',
  treatment_details: '',
  healthcare_professional_consulted: false,
  healthcare_professional_type: '',
}

export default function SymptomAssessmentModal({
  isOpen,
  onClose,
  onSaved,
  editingSymptom = null,
  initialSlots = null,
  voiceBridgeRef = null,
}) {
  const [step, setStep] = useState(1) // 1: Selector, 2: Questions, 3: Result
  const [selectedSymptomId, setSelectedSymptomId] = useState(null)
  const [selectedSymptomName, setSelectedSymptomName] = useState('')
  const [answers, setAnswers] = useState(INITIAL_ANSWERS)

  const questionsControllerRef = useRef(null)

  const [photoFile, setPhotoFile] = useState(null)
  const [photoPreview, setPhotoPreview] = useState(null)

  const [safetyResult, setSafetyResult] = useState({
    state: SAFETY_STATES.NORMAL,
    reasons: [],
    guidance: '',
  })

  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState(null)

  let voiceAssistant = null
  try {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    voiceAssistant = useVoiceAssistant()
  } catch {
    // Graceful fallback outside VoiceAssistantProvider (e.g. test environments)
  }

  const voiceAssistantRef = useRef(voiceAssistant)
  useEffect(() => {
    voiceAssistantRef.current = voiceAssistant
  }, [voiceAssistant])

  // Initialize modal state on open or edit
  useEffect(() => {
    if (!isOpen) {
      setStep(1)
      setSelectedSymptomId(null)
      setSelectedSymptomName('')
      setAnswers(INITIAL_ANSWERS)
      setPhotoFile(null)
      setPhotoPreview(null)
      setSaving(false)
      setSaveError(null)
      return
    }

    if (editingSymptom) {
      const match = getSymptomDefinition(
        editingSymptom.symptom_name?.toLowerCase().replace(/\s+/g, '_')
      )
      const symId = match ? match.id : 'leg_pain'
      setSelectedSymptomId(symId)
      setSelectedSymptomName(editingSymptom.symptom_name || '')
      setAnswers({
        ...INITIAL_ANSWERS,
        severity: editingSymptom.severity ?? 5,
        started_at: editingSymptom.started_at ? 'Previously recorded' : 'Today',
        duration: editingSymptom.duration || '',
        frequency: editingSymptom.frequency || '',
        notes: editingSymptom.notes || '',
        currently_taking_anything: Boolean(editingSymptom.currently_taking_anything),
        treatment_name: editingSymptom.treatment_name || '',
        treatment_source: editingSymptom.treatment_source || '',
        treatment_details: editingSymptom.treatment_details || '',
        healthcare_professional_consulted: Boolean(
          editingSymptom.healthcare_professional_consulted
        ),
        healthcare_professional_type:
          editingSymptom.healthcare_professional_type || '',
      })
      setStep(2)
    } else if (
      initialSlots &&
      (initialSlots.symptom_name ||
        initialSlots.severity ||
        initialSlots.symptomId ||
        initialSlots.customSymptom ||
        initialSlots.isCustom)
    ) {
      if (
        initialSlots.symptomId === 'something_else' ||
        initialSlots.isCustom ||
        initialSlots.customSymptom
      ) {
        const customText = (
          initialSlots.customSymptom || initialSlots.symptom_name || ''
        ).trim()
        setSelectedSymptomId('something_else')
        setSelectedSymptomName(customText)
        setAnswers({ ...INITIAL_ANSWERS })
        if (customText) {
          setStep(2)
        } else {
          setStep(1)
        }
      } else {
        const match = initialSlots.symptomId
          ? getSymptomDefinition(initialSlots.symptomId)
          : initialSlots.symptom_name
          ? getSymptomDefinition(
              initialSlots.symptom_name.toLowerCase().replace(/\s+/g, '_')
            )
          : null
        const symId = match ? match.id : null
        if (symId) {
          setSelectedSymptomId(symId)
          setSelectedSymptomName(initialSlots.symptom_name || match.name || '')
          setAnswers({
            ...INITIAL_ANSWERS,
            severity: typeof initialSlots.severity === 'number' ? initialSlots.severity : 5,
            started_at: initialSlots.started_at || 'Today',
            notes: initialSlots.notes || '',
          })
          setStep(2)
        } else {
          setStep(1)
          setSelectedSymptomId(null)
          setSelectedSymptomName('')
          setAnswers({ ...INITIAL_ANSWERS })
        }
      }
    } else {
      setStep(1)
      setSelectedSymptomId(null)
      setSelectedSymptomName('')
      setAnswers({ ...INITIAL_ANSWERS })
    }
  }, [isOpen, editingSymptom, initialSlots])

  // Get active definition
  const activeSymptomDef =
    getSymptomDefinition(selectedSymptomId) || {
      id: selectedSymptomId || 'general_symptom',
      name: selectedSymptomName || 'General symptom',
      category: 'General',
      description: 'Symptom assessment',
      questions: [
        {
          id: 'started_at',
          type: 'single',
          question: 'When did this symptom start?',
          options: [
            'Today',
            '1–3 days ago',
            '4–7 days ago',
            '1–4 weeks ago',
            'More than 1 month ago',
            'Not sure',
          ],
          required: true,
        },
        {
          id: 'progression',
          type: 'single',
          question: 'How is it progressing over time?',
          options: [
            'Getting better',
            'Getting worse',
            'About the same',
            'Not sure',
          ],
          required: false,
        },
        {
          id: 'severity',
          type: 'scale',
          question: 'How severe does it feel to you on a scale from 1 to 10?',
          subtitle:
            'This reflects how the symptom feels to you right now (1 = Very mild, 10 = Extremely severe).',
          min: 1,
          max: 10,
          required: true,
        },
      ],
    }

  // Connect voice bridge with current assessment state and controls
  useEffect(() => {
    if (voiceBridgeRef) {
      if (isOpen) {
        voiceBridgeRef.current = {
          isOpen: true,
          step,
          selectedSymptomId,
          activeSymptomDef,
          answers,
          safetyResult,
          selectSymptom: handleSelectSymptom,
          proceedToReview: handleProceedToReview,
          saveAssessment: handleSaveAssessment,
          cancelAssessment: onClose,
          getCurrentQuestion: () => questionsControllerRef.current?.currentQuestion,
          answerCurrentQuestion: (val) => questionsControllerRef.current?.answerCurrentQuestion(val),
          previousQuestion: () => questionsControllerRef.current?.previousQuestion(),
          changeCurrentAnswer: () => questionsControllerRef.current?.changeCurrentAnswer(),
        }
      } else {
        voiceBridgeRef.current = null
      }
    }
  })

  // Handle Question Displayed
  const handleQuestionDisplayed = useCallback(
    (question, index, total) => {
      const symName = selectedSymptomName || activeSymptomDef?.name
      if (voiceBridgeRef?.current?.notifyQuestionDisplayed) {
        voiceBridgeRef.current.notifyQuestionDisplayed(
          question,
          symName,
          index,
          total
        )
      }
      if (voiceAssistantRef.current?.speakSymptomQuestion) {
        voiceAssistantRef.current.speakSymptomQuestion(
          question,
          symName,
          index,
          total
        )
      }
    },
    [selectedSymptomName, activeSymptomDef?.name, voiceBridgeRef]
  )

  // Handle Symptom Selection in Step 1
  function handleSelectSymptom(id, name) {
    setSelectedSymptomId(id)
    setSelectedSymptomName(name)
    setStep(2)
  }

  // Reset spoken question key on step or symptom changes to ensure new questions are spoken once
  useEffect(() => {
    if (voiceAssistantRef.current?.resetSpokenQuestionKey) {
      voiceAssistantRef.current.resetSpokenQuestionKey()
    }
  }, [step, selectedSymptomId])

  // Speak assessment review and clinical safety result when entering review step
  useEffect(() => {
    if (step === 3 && voiceAssistantRef.current?.speakAssessmentReview) {
      voiceAssistantRef.current.speakAssessmentReview(
        selectedSymptomName || activeSymptomDef?.name,
        safetyResult
      )
    }
  }, [step, safetyResult?.state, selectedSymptomName, activeSymptomDef?.name])

  // Handle Photo Actions
  function handlePhotoSelected(file, previewUrl) {
    setPhotoFile(file)
    setPhotoPreview(previewUrl)
  }

  function handlePhotoRemoved() {
    setPhotoFile(null)
    setPhotoPreview(null)
  }

  // Transition from Step 2 to Step 3 (Run Safety Screening)
  function handleProceedToReview() {
    setSaveError(null)
    const evaluation = evaluateSafety(selectedSymptomId, answers)
    setSafetyResult(evaluation)
    setStep(3)
  }

  // Save Complete Record to Supabase
  async function handleSaveAssessment() {
    setSaving(true)
    setSaveError(null)

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession()
      const userId = session?.user?.id

      if (!userId) {
        const authErr = new Error('Your session has expired. Please log in again.')
        setSaveError(authErr.message)
        setSaving(false)
        throw authErr
      }

      // Compile rich assessment context into structured notes so existing schema stores all answers
      const assessmentNotesSections = []

      // User's original notes
      if (answers.notes && answers.notes.trim()) {
        assessmentNotesSections.push(answers.notes.trim())
      }

      // Assessment metadata details
      const metaLines = []
      const side = answers.affected_side || answers.side
      if (side) metaLines.push(`Side: ${side}`)

      const areas =
        answers.pain_locations ||
        answers.joint_locations ||
        answers.affected_areas ||
        answers.body_areas ||
        answers.weakness_locations ||
        answers.location
      if (areas) {
        const areasText = Array.isArray(areas) ? areas.join(', ') : areas
        const areasOther =
          answers.pain_locations_other ||
          answers.joint_locations_other ||
          answers.affected_areas_other ||
          answers.body_areas_other ||
          answers.weakness_locations_other
        metaLines.push(`Area(s): ${areasText}${areasOther ? ` (Other: ${areasOther})` : ''}`)
      }

      const sens =
        answers.sensations ||
        answers.sensation_character ||
        answers.pain_character
      if (sens) {
        const sensText = Array.isArray(sens) ? sens.join(', ') : sens
        const sensOther =
          answers.sensations_other || answers.sensation_character_other
        metaLines.push(`Sensation: ${sensText}${sensOther ? ` (Other: ${sensOther})` : ''}`)
      }

      if (answers.started_at) metaLines.push(`Started: ${answers.started_at}`)
      if (answers.onset || answers.pain_onset) {
        metaLines.push(`Onset: ${answers.onset || answers.pain_onset}`)
      }
      if (answers.frequency) metaLines.push(`Frequency: ${answers.frequency}`)
      if (answers.progression) metaLines.push(`Trend: ${answers.progression}`)
      if (answers.happening_now) metaLines.push(`Happening now: ${answers.happening_now}`)

      if (answers.pain_radiation) {
        const radText = Array.isArray(answers.pain_radiation)
          ? answers.pain_radiation.join(', ')
          : answers.pain_radiation
        const radOther = answers.pain_radiation_other
        metaLines.push(`Pain travels to: ${radText}${radOther ? ` (Other: ${radOther})` : ''}`)
      }

      const assoc = answers.associated_symptoms
      if (assoc) {
        const assocText = Array.isArray(assoc) ? assoc.join(', ') : assoc
        metaLines.push(`Associated symptoms: ${assocText}`)
      }

      if (answers.swelling_side) metaLines.push(`Swelling side: ${answers.swelling_side}`)
      if (answers.swelling_scope) metaLines.push(`Swelling distribution: ${answers.swelling_scope}`)
      if (answers.numbness_location) {
        const numbText = Array.isArray(answers.numbness_location)
          ? answers.numbness_location.join(', ')
          : answers.numbness_location
        metaLines.push(`Numbness location: ${numbText}`)
      }
      if (answers.speech_onset) {
        metaLines.push(`Speech onset: ${answers.speech_onset}`)
      }
      if (answers.weakness_onset || answers.weakness_onset_nerve) {
        metaLines.push(`Weakness onset: ${answers.weakness_onset || answers.weakness_onset_nerve}`)
      }
      if (answers.injury_timing) {
        metaLines.push(`Injury timing: ${answers.injury_timing}`)
      }

      if (answers.temperature) {
        const tempText =
          typeof answers.temperature === 'number' ||
          (!isNaN(parseFloat(answers.temperature)) && !isNaN(answers.temperature))
            ? `${answers.temperature} °C`
            : answers.temperature
        metaLines.push(`Temperature: ${tempText}`)
      }
      if (answers.measurement_method) {
        const methodOther = answers.measurement_method_other
        metaLines.push(`Measured via: ${answers.measurement_method}${methodOther ? ` (Other: ${methodOther})` : ''}`)
      }
      if (answers.cough_type) metaLines.push(`Cough type: ${answers.cough_type}`)
      if (answers.cough_frequency) metaLines.push(`Cough frequency: ${answers.cough_frequency}`)
      if (answers.mucus_character) {
        const mucusText = Array.isArray(answers.mucus_character) ? answers.mucus_character.join(', ') : answers.mucus_character
        metaLines.push(`Mucus / phlegm: ${mucusText}`)
      }
      if (answers.cough_triggers) {
        const trigText = Array.isArray(answers.cough_triggers) ? answers.cough_triggers.join(', ') : answers.cough_triggers
        const trigOther = answers.cough_triggers_other
        metaLines.push(`Triggers: ${trigText}${trigOther ? ` (Other: ${trigOther})` : ''}`)
      }
      if (answers.symptoms_experienced) {
        const expText = Array.isArray(answers.symptoms_experienced) ? answers.symptoms_experienced.join(', ') : answers.symptoms_experienced
        const expOther = answers.symptoms_experienced_other
        metaLines.push(`Symptoms experienced: ${expText}${expOther ? ` (Other: ${expOther})` : ''}`)
      }
      if (answers.breathing_affected) metaLines.push(`Breathing impact: ${answers.breathing_affected}`)
      if (answers.fluid_intake) metaLines.push(`Fluid intake: ${answers.fluid_intake}`)
      if (answers.throat_sensations) {
        const thText = Array.isArray(answers.throat_sensations) ? answers.throat_sensations.join(', ') : answers.throat_sensations
        const thOther = answers.throat_sensations_other
        metaLines.push(`Throat sensation: ${thText}${thOther ? ` (Other: ${thOther})` : ''}`)
      }
      if (answers.swallowing_ability) metaLines.push(`Swallowing ability: ${answers.swallowing_ability}`)
      if (answers.stool_frequency) metaLines.push(`Stool frequency: ${answers.stool_frequency}`)
      if (answers.stool_appearance) {
        const stText = Array.isArray(answers.stool_appearance) ? answers.stool_appearance.join(', ') : answers.stool_appearance
        metaLines.push(`Stool appearance: ${stText}`)
      }
      if (answers.hydration) metaLines.push(`Hydration: ${answers.hydration}`)
      if (answers.urination) metaLines.push(`Urination: ${answers.urination}`)
      if (answers.bowel_experiences) {
        const bwText = Array.isArray(answers.bowel_experiences) ? answers.bowel_experiences.join(', ') : answers.bowel_experiences
        const bwOther = answers.bowel_experiences_other
        metaLines.push(`Bowel symptoms: ${bwText}${bwOther ? ` (Other: ${bwOther})` : ''}`)
      }
      if (answers.pass_gas) metaLines.push(`Passing gas: ${answers.pass_gas}`)

      if (safetyResult.state) metaLines.push(`Safety status: ${safetyResult.state}`)
      if (safetyResult.reasons && safetyResult.reasons.length > 0) {
        metaLines.push(`Reported flags: ${safetyResult.reasons.join('; ')}`)
      }

      const specialistRec = getSpecialistRecommendation({
        symptomId: selectedSymptomId,
        symptomName: selectedSymptomName || activeSymptomDef?.name,
        answers,
        safetyResult,
      })
      if (specialistRec?.category) {
        metaLines.push(`Healthcare professional to consider: ${specialistRec.category}`)
      }

      if (metaLines.length > 0) {
        assessmentNotesSections.push(`[Assessment Details]\n${metaLines.join('\n')}`)
      }

      const compiledNotes = assessmentNotesSections.join('\n\n') || null
      const isTakingRemedy = Boolean(
        answers.treatments_taking || answers.currently_taking_anything
      )

      const recordPayload = {
        user_id: userId,
        symptom_name: selectedSymptomName || activeSymptomDef.name,
        severity: parseInt(answers.severity, 10) || 5,
        started_at: convertStartedAtToISO(answers.started_at),
        duration: answers.duration?.trim() || null,
        frequency: answers.frequency?.trim() || null,
        triggers: answers.triggers?.trim() || null,
        notes: compiledNotes,
        currently_taking_anything: isTakingRemedy,
        treatment_name: isTakingRemedy ? answers.treatment_name?.trim() || null : null,
        treatment_details: isTakingRemedy ? answers.treatment_details?.trim() || null : null,
        treatment_source: isTakingRemedy ? answers.treatment_source?.trim() || null : null,
        healthcare_professional_consulted: Boolean(
          answers.healthcare_professional_consulted
        ),
        healthcare_professional_type: answers.healthcare_professional_consulted
          ? answers.healthcare_professional_type?.trim() || null
          : null,
      }

      if (editingSymptom?.id) {
        // Update existing
        const { data, error } = await supabase
          .from('symptoms')
          .update(recordPayload)
          .eq('id', editingSymptom.id)
          .eq('user_id', userId)
          .select()
          .single()

        if (error) throw error
        if (typeof onSaved === 'function') {
          onSaved(data, 'update')
        }
      } else {
        // Insert new
        const { data, error } = await supabase
          .from('symptoms')
          .insert([recordPayload])
          .select()
          .single()

        if (error) throw error
        if (typeof onSaved === 'function') {
          onSaved(data, 'create')
        }
      }

      onClose()
      return { success: true }
    } catch (err) {
      console.error('Error saving symptom assessment:', err)
      setSaveError(
        err.message ||
          'Could not save your symptom record. Please check your internet connection and try again.'
      )
      throw err
    } finally {
      setSaving(false)
    }
  }

  const modalTitle =
    step === 1
      ? 'Record a Symptom'
      : step === 2
      ? `Understand Symptom: ${selectedSymptomName || activeSymptomDef.name}`
      : `Assessment Summary: ${selectedSymptomName || activeSymptomDef.name}`

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => {
        if (!saving) onClose()
      }}
      title={modalTitle}
    >
      <div className="symptom-modal-body">
        {saveError && (
          <div style={{ marginBottom: '1rem' }}>
            <Notice variant="error" title="Unable to save record">
              {saveError}
            </Notice>
          </div>
        )}

        {/* Step Indicator */}
        <div className="symptom-stepper" aria-label="Assessment progress">
          <div className={`symptom-step-item ${step >= 1 ? 'active' : ''} ${step > 1 ? 'completed' : ''}`}>
            <span className="step-circle">1</span>
            <span className="step-name">Choose Symptom</span>
          </div>
          <div className="step-divider" />
          <div className={`symptom-step-item ${step >= 2 ? 'active' : ''} ${step > 2 ? 'completed' : ''}`}>
            <span className="step-circle">2</span>
            <span className="step-name">Questions</span>
          </div>
          <div className="step-divider" />
          <div className={`symptom-step-item ${step >= 3 ? 'active' : ''}`}>
            <span className="step-circle">3</span>
            <span className="step-name">Result & Safety</span>
          </div>
        </div>

        {/* ─── Step 1: Symptom Selector ───────────────────────────────────── */}
        {step === 1 && (
          <SymptomSelector
            onSelectSymptom={handleSelectSymptom}
            selectedSymptomId={selectedSymptomId}
            initialCustomText={
              selectedSymptomId === 'something_else'
                ? selectedSymptomName
                : initialSlots?.customSymptom || initialSlots?.symptom_name || ''
            }
            initialCustomSelected={
              selectedSymptomId === 'something_else' ||
              Boolean(initialSlots?.customSymptom || initialSlots?.isCustom)
            }
          />
        )}

        {/* ─── Step 2: Symptom Questions ─────────────────────────────────── */}
        {step === 2 && (
          <SymptomQuestions
            symptom={activeSymptomDef}
            answers={answers}
            onAnswerChange={setAnswers}
            photoFile={photoFile}
            photoPreview={photoPreview}
            onPhotoSelected={handlePhotoSelected}
            onPhotoRemoved={handlePhotoRemoved}
            onBack={() => setStep(1)}
            onProceedToReview={handleProceedToReview}
            controllerRef={questionsControllerRef}
            onQuestionDisplayed={handleQuestionDisplayed}
          />
        )}

        {/* ─── Step 3: Result & Safety ───────────────────────────────────── */}
        {step === 3 && (
          <AssessmentResult
            symptom={activeSymptomDef}
            answers={answers}
            safetyResult={safetyResult}
            photoPreview={photoPreview}
            onSave={handleSaveAssessment}
            saving={saving}
            onBackToEdit={() => setStep(2)}
          />
        )}
      </div>
    </Modal>
  )
}
