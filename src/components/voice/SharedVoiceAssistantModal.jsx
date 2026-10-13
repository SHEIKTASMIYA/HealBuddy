import { useState, useRef, useEffect } from 'react'
import {
  Mic,
  Square,
  Send,
  RotateCcw,
  Volume2,
  VolumeX,
  Sparkles,
  AlertTriangle,
  AlertCircle,
  PhoneCall,
  CheckCircle2,
  X,
  Compass,
  Pill,
  Stethoscope,
  Keyboard,
  Info,
} from 'lucide-react'
import { useVoiceAssistant } from '../../context/VoiceAssistantContext.jsx'
import Button from '../ui/Button.jsx'
import Badge from '../ui/Badge.jsx'
import Notice from '../ui/Notice.jsx'
import Input from '../ui/Input.jsx'
import {
  EMERGENCY_ALERT_HEADER,
  EMERGENCY_DISCLAIMER,
  MAX_QUESTION_LENGTH,
} from '../../lib/voiceAssistantLogic.js'

export default function SharedVoiceAssistantModal() {
  const {
    isOpen,
    closeAssistant,
    isSupported,
    isListening,
    isRestarting,
    startListening,
    stopListening,
    toggleListening,
    questionText,
    setQuestionText,
    interimTranscript,
    errorMessage,
    safetyScreen,
    uncertainAdvisory,
    aiResponse,
    isSubmitting,
    submitError,
    pageGuidance,
    navigationNotice,
    activeFlow,
    flowSuccessMessage,
    flowErrorMessage,
    saveConfirmedMedicine,
    saveConfirmedSymptom,
    cancelActiveFlow,
    isTtsSupported,
    isSpeaking,
    speakText,
    stopSpeaking,
    ttsError,
    clearQuestion,
    handleUserQuery,
    greetingMessage,
  } = useVoiceAssistant()

  const [showTypedInput, setShowTypedInput] = useState(false)
  const [typedText, setTypedText] = useState('')
  const typedInputRef = useRef(null)

  // Automatically show typed input fallback if speech recognition errors or is unsupported
  useEffect(() => {
    if (!isSupported || errorMessage) {
      setShowTypedInput(true)
    }
  }, [isSupported, errorMessage])

  // Focus typed input when opened
  useEffect(() => {
    if (showTypedInput && typedInputRef.current) {
      typedInputRef.current.focus()
    }
  }, [showTypedInput])

  if (!isOpen) return null

  function handleTypedSubmit(e) {
    if (e) e.preventDefault()
    const text = typedText.trim()
    if (!text) return
    setTypedText('')
    handleUserQuery(text)
  }

  // Determine current status
  const statusLabel = isListening
    ? 'Listening...'
    : isSubmitting
    ? 'Processing...'
    : isSpeaking
    ? 'Speaking...'
    : isRestarting
    ? 'Connecting microphone...'
    : errorMessage
    ? 'Microphone issue'
    : isSupported
    ? 'Ready'
    : 'Voice unsupported'

  const statusVariant = isListening
    ? 'error'
    : isSubmitting
    ? 'warning'
    : isSpeaking
    ? 'success'
    : isRestarting
    ? 'info'
    : errorMessage
    ? 'error'
    : isSupported
    ? 'info'
    : 'neutral'

  return (
    <div
      className="floating-voice-controller"
      role="region"
      aria-label="HealBuddy Voice Assistant Controller"
    >
      {/* ─── Top Header Bar ──────────────────────────────────────────────── */}
      <div className="floating-voice-header">
        <div className="floating-voice-status">
          <span
            className={`voice-status-dot ${isListening ? 'is-pulsing' : ''}`}
            aria-hidden="true"
          />
          <Badge variant={statusVariant}>{statusLabel}</Badge>
        </div>

        <div className="floating-voice-actions">
          {isSpeaking && (
            <button
              type="button"
              className="voice-action-btn"
              onClick={stopSpeaking}
              aria-label="Stop spoken audio"
              title="Stop spoken audio"
            >
              <VolumeX size={17} aria-hidden="true" />
              <span>Stop audio</span>
            </button>
          )}

          {(isListening || isSpeaking || isRestarting) && (
            <button
              type="button"
              className="voice-action-btn voice-action-btn-danger"
              onClick={() => {
                stopSpeaking()
                stopListening(true)
              }}
              aria-label="Stop listening"
              title="Stop listening"
            >
              <Square size={15} aria-hidden="true" />
              <span>Stop</span>
            </button>
          )}

          <button
            type="button"
            className={`voice-action-btn ${showTypedInput ? 'active' : ''}`}
            onClick={() => setShowTypedInput(!showTypedInput)}
            aria-label={showTypedInput ? 'Hide typed input' : 'Type request instead'}
            title="Type request instead"
          >
            <Keyboard size={17} aria-hidden="true" />
            <span>Type</span>
          </button>

          <button
            type="button"
            className="voice-close-btn"
            onClick={closeAssistant}
            aria-label="Dismiss voice assistant"
            title="Close voice controller"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* ─── Concise Status & Transcript Display ─────────────────────────── */}
      <div className="floating-voice-body">
        {/* Real-time speech hearing feedback */}
        {isListening && interimTranscript && (
          <div className="voice-hearing-pill" aria-live="polite">
            <span className="voice-wave-dot" aria-hidden="true" />
            <strong>Hearing: </strong>
            <span>{interimTranscript}</span>
          </div>
        )}

        {/* Friendly Spoken Greeting */}
        {greetingMessage && !activeFlow && !aiResponse && !pageGuidance && !navigationNotice && !safetyScreen && (
          <div className="voice-bubble voice-bubble-greeting" aria-live="polite">
            <Sparkles size={18} color="var(--color-primary)" aria-hidden="true" />
            <span>{greetingMessage}</span>
          </div>
        )}

        {/* Notices and messages */}
        {errorMessage && (
          <Notice variant="warning" title="Voice notice">
            {errorMessage}
          </Notice>
        )}

        {ttsError && (
          <Notice variant="info" title="Audio notice">
            {ttsError}
          </Notice>
        )}

        {submitError && (
          <Notice variant="warning" title="Assistant notice">
            {submitError}
          </Notice>
        )}

        {flowSuccessMessage && (
          <Notice variant="success" title="Success">
            {flowSuccessMessage}
          </Notice>
        )}

        {flowErrorMessage && (
          <Notice variant="error" title="Notice">
            {flowErrorMessage}
          </Notice>
        )}

        {navigationNotice && (
          <div className="voice-bubble voice-bubble-navigation" aria-live="polite">
            <Compass size={18} color="var(--color-primary)" aria-hidden="true" />
            <span>{navigationNotice}</span>
          </div>
        )}

        {/* ─── Emergency Safety Alert Banner ─────────────────────────────── */}
        {safetyScreen?.isEmergency && (
          <div
            className="voice-emergency-banner floating-emergency"
            role="alert"
            aria-live="assertive"
          >
            <div className="voice-emergency-header">
              <AlertTriangle size={24} color="var(--color-error)" aria-hidden="true" />
              <h3>{EMERGENCY_ALERT_HEADER}</h3>
            </div>
            <div className="voice-emergency-body">
              <p style={{ margin: 0, fontSize: 'var(--text-sm)' }}>
                Your request mentions signs that may indicate an urgent medical emergency:
              </p>
              <ul className="voice-emergency-reasons" style={{ fontSize: 'var(--text-sm)' }}>
                {safetyScreen.reasons?.map((reason, idx) => (
                  <li key={idx}>{reason}</li>
                ))}
              </ul>
              <div className="voice-emergency-actions">
                <a
                  href={`tel:${safetyScreen.emergencyContact?.number || '112'}`}
                  className="btn btn-danger"
                  style={{ textDecoration: 'none' }}
                >
                  <PhoneCall size={18} aria-hidden="true" />
                  <span>Call {safetyScreen.emergencyContact?.number || '112'} immediately</span>
                </a>
                <Button to="/find-care" variant="secondary" onClick={closeAssistant}>
                  Find Care options
                </Button>
              </div>
              <p className="voice-emergency-disclaimer">{EMERGENCY_DISCLAIMER}</p>
            </div>
          </div>
        )}

        {/* ─── Uncertain Advisory ────────────────────────────────────────── */}
        {uncertainAdvisory && (
          <div className="voice-bubble voice-bubble-warning" role="region">
            <AlertCircle size={20} color="var(--color-warning)" aria-hidden="true" />
            <div>
              <strong>{uncertainAdvisory.title || 'Evaluation recommended'}: </strong>
              <span>{uncertainAdvisory.message}</span>
            </div>
          </div>
        )}

        {/* ─── Active Guided Flow (Medicine / Symptom) ───────────────────── */}
        {activeFlow && (
          <div className="voice-flow-card">
            <div className="voice-flow-header">
              {activeFlow.type === 'medicine' ? (
                <Pill size={18} color="var(--color-primary)" aria-hidden="true" />
              ) : (
                <Stethoscope size={18} color="var(--color-primary)" aria-hidden="true" />
              )}
              <strong>
                {activeFlow.type === 'medicine'
                  ? 'Medicine Entry'
                  : activeFlow.type === 'symptom_assessment'
                  ? `Assessment: ${activeFlow.symptomName || 'Symptom'}`
                  : 'Symptom Entry'}
              </strong>
            </div>

            {/* Assessment question step */}
            {activeFlow.type === 'symptom_assessment' && activeFlow.stage === 'answering_question' && (
              <div className="voice-flow-prompt" aria-live="polite">
                <p style={{ margin: 0, fontWeight: 600, fontSize: 'var(--text-sm)' }}>
                  Question {(activeFlow.questionIndex ?? 0) + 1}
                  {activeFlow.totalQuestions ? ` of ${activeFlow.totalQuestions}` : activeFlow.symptomDef?.questions?.length ? ` of ${activeFlow.symptomDef.questions.length}` : ''}:{' '}
                  {activeFlow.currentQuestion?.question || activeFlow.currentQuestion?.title || 'Answering question'}
                </p>
                <p style={{ margin: '0.25rem 0 0', fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>
                  Speak your choice, or say &ldquo;Repeat&rdquo;, &ldquo;Explain&rdquo;, or &ldquo;Previous&rdquo;.
                </p>
              </div>
            )}

            {/* Assessment symptom selection step */}
            {activeFlow.type === 'symptom_assessment' && activeFlow.stage === 'select_symptom' && (
              <div className="voice-flow-prompt" aria-live="polite">
                <p style={{ margin: 0, fontWeight: 600, fontSize: 'var(--text-sm)' }}>
                  Which symptom are you experiencing?
                </p>
                <p style={{ margin: '0.25rem 0 0', fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>
                  For example: leg pain, back pain, cough, fever, or choose on screen.
                </p>
              </div>
            )}

            {activeFlow.type !== 'symptom_assessment' && activeFlow.stage === 'collecting' && (
              <div className="voice-flow-prompt" aria-live="polite">
                <p style={{ margin: 0, fontWeight: 600 }}>{activeFlow.prompt}</p>
                <p style={{ margin: '0.25rem 0 0', fontSize: 'var(--text-sm)', color: 'var(--color-text-muted)' }}>
                  Speak your answer clearly or type below.
                </p>
              </div>
            )}

            {activeFlow.stage === 'confirming' && (
              <div className="voice-flow-confirm" aria-live="polite">
                <p style={{ margin: '0 0 var(--space-2)', fontSize: 'var(--text-sm)', fontWeight: 600 }}>
                  Please confirm the details on the form:
                </p>

                <div className="voice-flow-slots">
                  {activeFlow.type === 'medicine' ? (
                    <ul style={{ margin: 0, paddingLeft: '1.25rem', fontSize: 'var(--text-sm)' }}>
                      <li><strong>Medicine:</strong> {activeFlow.data?.name || '—'}</li>
                      <li><strong>Dosage:</strong> {activeFlow.data?.dosage || 'Not specified'}</li>
                      <li><strong>Frequency:</strong> {activeFlow.data?.frequency || 'Not specified'}</li>
                      {activeFlow.data?.start_date ? (
                        <li><strong>Start Date:</strong> {activeFlow.data.start_date}</li>
                      ) : null}
                      {activeFlow.data?.end_date ? (
                        <li><strong>End Date:</strong> {activeFlow.data.end_date}</li>
                      ) : null}
                      {activeFlow.data?.instructions ? (
                        <li><strong>Instructions:</strong> {activeFlow.data.instructions}</li>
                      ) : null}
                    </ul>
                  ) : activeFlow.type === 'symptom_assessment' ? (
                    <p style={{ margin: 0, fontSize: 'var(--text-sm)' }}>
                      {activeFlow.readback || 'Assessment complete and safety check evaluated.'}
                    </p>
                  ) : (
                    <ul style={{ margin: 0, paddingLeft: '1.25rem', fontSize: 'var(--text-sm)' }}>
                      <li><strong>Symptom:</strong> {activeFlow.data?.symptom_name || '—'}</li>
                      <li><strong>Severity:</strong> {activeFlow.data?.severity ? `${activeFlow.data.severity}/10` : 'Not specified'}</li>
                      <li><strong>Started:</strong> {activeFlow.data?.started_at || 'Today'}</li>
                    </ul>
                  )}
                </div>

                <p style={{ margin: 'var(--space-2) 0', fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>
                  Say &ldquo;Yes&rdquo; to save, or &ldquo;Cancel&rdquo; to discard.
                </p>

                <div className="voice-flow-buttons">
                  <Button
                    variant="primary"
                    className="btn-sm"
                    onClick={() => handleUserQuery('yes')}
                    disabled={activeFlow.stage === 'saving'}
                    icon={CheckCircle2}
                  >
                    {activeFlow.stage === 'saving' ? 'Saving...' : 'Confirm & Save'}
                  </Button>
                  <Button
                    variant="secondary"
                    className="btn-sm"
                    onClick={cancelActiveFlow}
                    disabled={activeFlow.stage === 'saving'}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ─── Page Guidance Section ─────────────────────────────────────── */}
        {pageGuidance && !activeFlow && (
          <div className="voice-bubble voice-bubble-guidance">
            <Compass size={20} color="var(--color-primary)" aria-hidden="true" />
            <div>
              <strong>{pageGuidance.title}: </strong>
              <span>{pageGuidance.spokenGuidance || pageGuidance.overview}</span>
            </div>
          </div>
        )}

        {/* ─── AI Health Literacy Answer ─────────────────────────────────── */}
        {aiResponse && !activeFlow && (
          <div className="voice-bubble voice-bubble-answer">
            <Sparkles size={20} color="var(--color-primary)" aria-hidden="true" />
            <div>
              <strong>Health Literacy Guidance: </strong>
              <p style={{ margin: '0.25rem 0 0' }}>{aiResponse.answer}</p>
              {aiResponse.when_to_seek_care && (
                <p style={{ margin: '0.25rem 0 0', fontSize: 'var(--text-sm)', color: 'var(--color-text-muted)' }}>
                  <strong>When to seek care: </strong>{aiResponse.when_to_seek_care}
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* ─── Primary Voice Controls Row ─────────────────────────────────── */}
      <div className="floating-voice-controls-row">
        <button
          type="button"
          className={`floating-mic-btn ${isListening ? 'is-listening' : isRestarting ? 'is-restarting' : ''}`}
          disabled={!isSupported || isSubmitting}
          onClick={() => {
            if (isListening || isSpeaking || isRestarting) {
              stopSpeaking()
              stopListening(true)
            } else {
              startListening()
            }
          }}
          aria-label={
            isListening
              ? 'Stop microphone listening'
              : isRestarting
              ? 'Connecting microphone'
              : isSupported
              ? 'Start speaking to assistant'
              : 'Microphone not supported'
          }
          aria-pressed={isListening}
        >
          {isListening ? (
            <Square size={24} aria-hidden="true" />
          ) : (
            <Mic size={26} aria-hidden="true" />
          )}
        </button>

        <div className="floating-voice-hint" aria-live="polite">
          {isSpeaking && greetingMessage ? (
            <span>HealBuddy is greeting you... listening starts in a moment</span>
          ) : isListening ? (
            <span>Listening... speak your request naturally</span>
          ) : isRestarting ? (
            <span>Resuming listening session...</span>
          ) : activeFlow?.stage === 'confirming' ? (
            <span>Say &ldquo;Yes&rdquo; to save, or &ldquo;Cancel&rdquo; to discard</span>
          ) : (
            <span>Tap mic to speak, or type request</span>
          )}
        </div>

        {questionText && (
          <button
            type="button"
            className="voice-action-btn"
            onClick={clearQuestion}
            aria-label="Clear question"
            title="Clear text"
          >
            <RotateCcw size={15} aria-hidden="true" />
            <span>Clear</span>
          </button>
        )}
      </div>

      {/* ─── Typed Fallback Input ────────────────────────────────────────── */}
      {showTypedInput && (
        <form onSubmit={handleTypedSubmit} className="floating-typed-form">
          <input
            type="text"
            ref={typedInputRef}
            className="floating-typed-input"
            placeholder="Type your request (e.g. Add medicine, Open reports)..."
            value={typedText}
            onChange={(e) => setTypedText(e.target.value)}
            disabled={isSubmitting}
            maxLength={MAX_QUESTION_LENGTH}
            aria-label="Type your request"
          />
          <button
            type="submit"
            className="floating-typed-submit"
            disabled={isSubmitting || !typedText.trim()}
            aria-label="Send typed request"
          >
            <Send size={16} aria-hidden="true" />
          </button>
        </form>
      )}
    </div>
  )
}
