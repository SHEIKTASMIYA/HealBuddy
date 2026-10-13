import { useState, useRef, useEffect } from 'react'
import {
  Mic,
  Square,
  Send,
  RotateCcw,
  HelpCircle,
  AlertTriangle,
  AlertCircle,
  PhoneCall,
  Sparkles,
  RefreshCw,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { supabase } from '../lib/supabase.js'
import PageHeader from '../components/ui/PageHeader.jsx'
import Card from '../components/ui/Card.jsx'
import Button from '../components/ui/Button.jsx'
import Notice from '../components/ui/Notice.jsx'
import Badge from '../components/ui/Badge.jsx'
import Input from '../components/ui/Input.jsx'
import {
  isSpeechRecognitionSupported,
  getSpeechRecognitionConstructor,
  normalizeRecognitionError,
  appendTranscript,
  mergeInterimTranscript,
  canSubmitQuestion,
  validateQuestionLength,
  parseAssistantResponse,
  screenVoiceQuestionSafety,
  isSpeechSynthesisSupported,
  createSpeechUtterance,
  prepareAnswerForSpeech,
  selectPreferredTtsVoice,
  DEFAULT_TTS_RATE,
  MAX_QUESTION_LENGTH,
  PRIVACY_NOTICE,
  UNSUPPORTED_NOTICE,
  EMERGENCY_ALERT_HEADER,
  EMERGENCY_DISCLAIMER,
  EXAMPLE_QUESTIONS,
} from '../lib/voiceAssistantLogic.js'

export default function VoiceAssistantPage() {
  const [isSupported, setIsSupported] = useState(false)
  const [isListening, setIsListening] = useState(false)
  const [questionText, setQuestionText] = useState('')
  const [interimTranscript, setInterimTranscript] = useState('')
  const [errorMessage, setErrorMessage] = useState(null)
  const [safetyScreen, setSafetyScreen] = useState(null)
  const [uncertainAdvisory, setUncertainAdvisory] = useState(null)

  // Phase 3 AI invocation states
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [aiResponse, setAiResponse] = useState(null)
  const [submitError, setSubmitError] = useState(null)

  // Text-to-speech (TTS) state
  const [isTtsSupported, setIsTtsSupported] = useState(false)
  const [isSpeaking, setIsSpeaking] = useState(false)
  const [selectedVoice, setSelectedVoice] = useState(null)
  const [ttsRate] = useState(DEFAULT_TTS_RATE)
  const utteranceRef = useRef(null)

  const recognitionRef = useRef(null)
  const interimTranscriptRef = useRef('')
  const questionTextRef = useRef('')

  // Keep questionTextRef synchronized with latest questionText state
  useEffect(() => {
    questionTextRef.current = questionText
  }, [questionText])

  // Detect capability on mount without requesting microphone access
  useEffect(() => {
    setIsSupported(isSpeechRecognitionSupported(window))
    setIsTtsSupported(isSpeechSynthesisSupported(window))
  }, [])

  // Load and listen for available synthesis voices (including asynchronous loading)
  useEffect(() => {
    if (typeof window === 'undefined' || !window.speechSynthesis) return

    function loadVoices() {
      try {
        const voices = window.speechSynthesis.getVoices() || []
        if (voices.length > 0) {
          const preferred = selectPreferredTtsVoice(voices)
          setSelectedVoice(preferred)
        }
      } catch {
        // gracefully ignore voice query errors
      }
    }

    loadVoices()

    if (typeof window.speechSynthesis.addEventListener === 'function') {
      window.speechSynthesis.addEventListener('voiceschanged', loadVoices)
      return () => {
        window.speechSynthesis.removeEventListener('voiceschanged', loadVoices)
      }
    } else if ('onvoiceschanged' in window.speechSynthesis) {
      window.speechSynthesis.onvoiceschanged = loadVoices
      return () => {
        window.speechSynthesis.onvoiceschanged = null
      }
    }
  }, [])

  // Safely cleanup speech recognition and speech synthesis on component unmount
  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        try {
          window.speechSynthesis.cancel()
        } catch {
          // ignore cleanup cancel errors
        }
      }
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort()
        } catch {
          // ignore cleanup abort errors
        }
        recognitionRef.current = null
      }
    }
  }, [])

  function handleStopSpeaking() {
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      try {
        window.speechSynthesis.cancel()
      } catch {
        // ignore
      }
    }
    setIsSpeaking(false)
    utteranceRef.current = null
  }

  function handleSpeakAnswer(answer) {
    if (!isTtsSupported || !answer) return

    // Immediately stop any prior speech before beginning
    handleStopSpeaking()

    const preparedText = prepareAnswerForSpeech(answer)
    if (!preparedText) return

    // Resolve voice: use cached state or query just-in-time if voices loaded late
    let voiceToUse = selectedVoice
    if (!voiceToUse && typeof window !== 'undefined' && window.speechSynthesis) {
      try {
        const currentVoices = window.speechSynthesis.getVoices() || []
        if (currentVoices.length > 0) {
          voiceToUse = selectPreferredTtsVoice(currentVoices)
        }
      } catch {
        voiceToUse = null
      }
    }

    const utterance = createSpeechUtterance(
      preparedText,
      {
        rate: ttsRate,
        voice: voiceToUse,
      },
      typeof window !== 'undefined' ? window : null
    )

    if (!utterance) return

    utterance.onstart = () => {
      setIsSpeaking(true)
    }

    utterance.onend = () => {
      setIsSpeaking(false)
      utteranceRef.current = null
    }

    utterance.onerror = () => {
      setIsSpeaking(false)
      utteranceRef.current = null
    }

    utteranceRef.current = utterance

    try {
      window.speechSynthesis.speak(utterance)
    } catch {
      setIsSpeaking(false)
      utteranceRef.current = null
    }
  }

  function handleStartListening() {
    // Immediately stop any active speech playback when microphone starts
    handleStopSpeaking()

    if (!isSupported) {
      setErrorMessage(UNSUPPORTED_NOTICE)
      return
    }

    setErrorMessage(null)
    setSafetyScreen(null)
    setUncertainAdvisory(null)
    setSubmitError(null)
    setInterimTranscript('')
    interimTranscriptRef.current = ''

    try {
      const SpeechRecognition = getSpeechRecognitionConstructor(window)
      if (!SpeechRecognition) {
        setErrorMessage(UNSUPPORTED_NOTICE)
        return
      }

      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort()
        } catch {
          // ignore
        }
      }

      const recognition = new SpeechRecognition()
      recognition.continuous = true
      recognition.interimResults = true
      recognition.lang =
        typeof navigator !== 'undefined' && navigator.language
          ? navigator.language
          : 'en-US'

      recognition.onstart = () => {
        setIsListening(true)
        setErrorMessage(null)
      }

      recognition.onresult = (event) => {
        let newFinalChunk = ''
        let currentInterim = ''

        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i]
          if (!result || !result[0]) continue

          if (result.isFinal) {
            newFinalChunk += (newFinalChunk ? ' ' : '') + result[0].transcript
          } else {
            currentInterim += result[0].transcript
          }
        }

        if (newFinalChunk) {
          setQuestionText((prev) => {
            const updated = mergeInterimTranscript(prev, newFinalChunk)
            questionTextRef.current = updated
            return updated
          })
        }
        interimTranscriptRef.current = currentInterim
        setInterimTranscript(currentInterim)
      }

      recognition.onerror = (event) => {
        if (event.error === 'aborted') {
          setIsListening(false)
          interimTranscriptRef.current = ''
          setInterimTranscript('')
          return
        }
        const friendlyMessage = normalizeRecognitionError(event.error)
        setErrorMessage(friendlyMessage)
        setIsListening(false)
        interimTranscriptRef.current = ''
        setInterimTranscript('')
      }

      recognition.onend = () => {
        if (interimTranscriptRef.current) {
          const leftover = interimTranscriptRef.current
          interimTranscriptRef.current = ''
          setQuestionText((prev) => {
            const updated = mergeInterimTranscript(prev, leftover)
            questionTextRef.current = updated
            return updated
          })
        }
        setIsListening(false)
        setInterimTranscript('')
        recognitionRef.current = null
      }

      recognitionRef.current = recognition
      recognition.start()
    } catch {
      setErrorMessage(
        'Could not start speech recognition. You can type your question in the text box below.'
      )
      setIsListening(false)
      interimTranscriptRef.current = ''
      setInterimTranscript('')
    }
  }

  function handleStopListening() {
    if (interimTranscriptRef.current) {
      const leftover = interimTranscriptRef.current
      interimTranscriptRef.current = ''
      setQuestionText((prev) => {
        const updated = mergeInterimTranscript(prev, leftover)
        questionTextRef.current = updated
        return updated
      })
      setInterimTranscript('')
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop()
      } catch {
        try {
          recognitionRef.current.abort()
        } catch {
          // ignore
        }
      }
      recognitionRef.current = null
    }
    setIsListening(false)
  }

  function handleToggleListening() {
    if (isListening) {
      handleStopListening()
    } else {
      handleStartListening()
    }
  }

  async function handleSubmitQuestion(e) {
    if (e) e.preventDefault()
    if (isSubmitting) return

    // Immediately stop active speech playback when submitting a new question
    handleStopSpeaking()

    let textToSubmit = questionTextRef.current || questionText

    // If currently listening, safely finalize active speech first
    if (isListening && recognitionRef.current) {
      // 1. Immediately consolidate any pending interim words so they are never lost
      if (interimTranscriptRef.current) {
        textToSubmit = mergeInterimTranscript(textToSubmit, interimTranscriptRef.current)
        interimTranscriptRef.current = ''
        setInterimTranscript('')
        setQuestionText(textToSubmit)
        questionTextRef.current = textToSubmit
      }

      // 2. Asynchronously stop recognition and wait for final results to settle
      const activeRecognition = recognitionRef.current
      try {
        await new Promise((resolve) => {
          let settled = false
          const finish = () => {
            if (!settled) {
              settled = true
              resolve()
            }
          }
          const timeoutId = setTimeout(finish, 400)
          const originalOnEnd = activeRecognition.onend
          activeRecognition.onend = (ev) => {
            clearTimeout(timeoutId)
            if (originalOnEnd) {
              try {
                originalOnEnd(ev)
              } catch {
                // ignore
              }
            }
            finish()
          }
          try {
            activeRecognition.stop()
          } catch {
            clearTimeout(timeoutId)
            finish()
          }
        })
      } catch {
        // continue
      }
      setIsListening(false)
      textToSubmit = questionTextRef.current || textToSubmit
    }

    setSubmitError(null)
    setUncertainAdvisory(null)

    // 1. Frontend length validation
    const validation = validateQuestionLength(textToSubmit)
    if (!validation.isValid) {
      setSubmitError(validation.error)
      return
    }

    // 2. Local deterministic emergency screening
    let screenResult
    try {
      screenResult = screenVoiceQuestionSafety(textToSubmit)
    } catch {
      // Fail safely: if safety screening encounters an unexpected runtime error, fail closed
      screenResult = {
        isEmergency: true,
        matchedRuleIds: ['safety_check_fallback'],
        reasons: [
          'A safety screening check could not be completed for this question. If you are experiencing urgent symptoms, please seek emergency care immediately.',
        ],
        guidance:
          'If you are experiencing an urgent medical issue, please contact emergency services immediately.',
        emergencyContact: {
          number: '112',
          description: 'Emergency Response Support System (112 in India)',
        },
      }
    }
    setSafetyScreen(screenResult)

    if (screenResult.isEmergency) {
      // Critical boundary: NEVER send emergency-flagged queries to AI; cancel any speech
      handleStopSpeaking()
      setUncertainAdvisory(null)
      setAiResponse(null)
      return
    }

    // 3. Connect to dedicated Edge Function
    setIsSubmitting(true)
    setAiResponse(null)
    setUncertainAdvisory(null)

    try {
      const { data, error } = await supabase.functions.invoke('voice-assistant', {
        body: { question: validation.sanitizedQuestion },
      })

      if (error) {
        setSubmitError(
          error.message ||
            'Could not get an answer from the assistant. Please try again.'
        )
        return
      }

      // Check if server-side screening identified an emergency
      if (data?.isEmergency) {
        handleStopSpeaking()
        setSafetyScreen(
          data.emergency || {
            isEmergency: true,
            reasons: data.reasons || [
              'Your question mentions symptoms that may indicate an urgent medical emergency.',
            ],
            matchedRuleIds: data.matchedRuleIds || ['server_emergency_flag'],
            emergencyContact: {
              number: '112',
              description: 'Emergency Response Support System (112 in India)',
            },
          }
        )
        setUncertainAdvisory(null)
        setAiResponse(null)
        return
      }

      // Check if server-side classifier returned uncertain advisory
      if (data?.isUncertain || data?.classification === 'uncertain') {
        handleStopSpeaking()
        setUncertainAdvisory(
          data.uncertain || {
            title: 'Clinical evaluation recommended',
            message:
              'HealBuddy could not safely assess your symptoms from the description provided. Because health conditions can change quickly or have multiple causes, online tools cannot rule out an urgent condition.',
            guidance:
              'If your symptoms are severe, sudden, or worsening, please seek urgent professional medical assessment right away. If you believe this may be a life-threatening emergency, call 112 immediately.',
            emergencyContact: {
              number: '112',
              description: 'Emergency Response Support System (112 in India)',
            },
          }
        )
        setSafetyScreen(null)
        setAiResponse(null)
        return
      }

      if (!data?.success || !data?.response) {
        setSubmitError(
          data?.error ||
            'The assistant could not complete your request. Please try again.'
        )
        return
      }

      const parsed = parseAssistantResponse(data)
      if (!parsed) {
        setSubmitError(
          'Received an unformatted response from the assistant. Please try again.'
        )
        return
      }

      setSafetyScreen(null)
      setUncertainAdvisory(null)
      setAiResponse(parsed)
    } catch {
      setSubmitError(
        'A network connection error occurred while consulting the assistant. Please try again.'
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  function handleClearQuestion() {
    handleStopSpeaking()
    if (isListening) {
      handleStopListening()
    }
    interimTranscriptRef.current = ''
    questionTextRef.current = ''
    setQuestionText('')
    setInterimTranscript('')
    setSafetyScreen(null)
    setUncertainAdvisory(null)
    setSubmitError(null)
    setAiResponse(null)
    setErrorMessage(null)
  }

  function handleSelectExample(example) {
    handleStopSpeaking()
    if (isListening) {
      handleStopListening()
    }
    interimTranscriptRef.current = ''
    questionTextRef.current = example
    setQuestionText(example)
    setSafetyScreen(null)
    setUncertainAdvisory(null)
    setSubmitError(null)
    setAiResponse(null)
    setErrorMessage(null)
  }

  const isOverLength = questionText.length > MAX_QUESTION_LENGTH

  return (
    <div>
      <PageHeader
        title="Voice Assistant"
        description="Ask your health questions by speaking or typing. Review and edit your question before sending."
      />

      {/* ─── Privacy and status notices ────────────────────────────────────── */}
      <div className="stack" style={{ marginBottom: 'var(--space-4)' }}>
        <Notice variant="info" title="Privacy notice">
          {PRIVACY_NOTICE}
        </Notice>

        {!isSupported && (
          <Notice variant="warning" title="Voice input not supported in this browser">
            {UNSUPPORTED_NOTICE}
          </Notice>
        )}

        {errorMessage && (
          <Notice variant="warning" title="Voice input notice">
            {errorMessage}
          </Notice>
        )}

        {submitError && (
          <Notice variant="warning" title="Assistant notice">
            {submitError}
          </Notice>
        )}

        {/* ─── Deterministic Emergency Safety Alert ────────────────────────── */}
        {safetyScreen?.isEmergency && (
          <div
            className="voice-emergency-banner"
            role="alert"
            aria-live="assertive"
          >
            <div className="voice-emergency-header">
              <AlertTriangle size={28} color="var(--color-error)" aria-hidden="true" />
              <h3>{EMERGENCY_ALERT_HEADER}</h3>
            </div>
            <div className="voice-emergency-body">
              <p style={{ margin: 0 }}>
                Your question mentions signs that may indicate a life-threatening medical emergency:
              </p>
              <ul className="voice-emergency-reasons">
                {safetyScreen.reasons.map((reason, idx) => (
                  <li key={idx}>{reason}</li>
                ))}
              </ul>
              <p style={{ margin: 0, fontWeight: 600 }}>
                Please seek immediate emergency medical care without delay:
              </p>
              <div className="voice-emergency-actions">
                <a
                  href={`tel:${safetyScreen.emergencyContact?.number || '112'}`}
                  className="btn btn-danger"
                  style={{ textDecoration: 'none' }}
                >
                  <PhoneCall size={18} aria-hidden="true" />
                  <span>Call {safetyScreen.emergencyContact?.number || '112'} ({safetyScreen.emergencyContact?.description || 'Emergency - India'})</span>
                </a>
                {safetyScreen.emergencyContact?.helpline && (
                  <a
                    href={`tel:${safetyScreen.emergencyContact.helpline}`}
                    className="btn btn-outline"
                    style={{ textDecoration: 'none' }}
                  >
                    <PhoneCall size={18} aria-hidden="true" />
                    <span>Call {safetyScreen.emergencyContact.helpline} (Tele-MANAS Mental Health)</span>
                  </a>
                )}
                <Button to="/find-care" variant="secondary">
                  View Find Care options
                </Button>
              </div>
              <p className="voice-emergency-disclaimer">
                {EMERGENCY_DISCLAIMER}
              </p>
            </div>
          </div>
        )}

        {/* ─── AI Uncertain Clinical Advisory ────────────────────────────── */}
        {uncertainAdvisory && (
          <div
            className="voice-uncertain-banner"
            role="region"
            aria-label="Clinical evaluation advisory"
          >
            <div className="voice-uncertain-header">
              <AlertCircle size={28} color="var(--color-warning)" aria-hidden="true" />
              <h3>{uncertainAdvisory.title || 'Clinical evaluation recommended'}</h3>
            </div>
            <div className="voice-uncertain-body">
              <p style={{ margin: 0, fontWeight: 500 }}>
                {uncertainAdvisory.message}
              </p>
              {uncertainAdvisory.reason && (
                <p style={{ margin: 'var(--space-2) 0 0', fontSize: 'var(--text-sm)', color: 'var(--color-text-secondary)' }}>
                  <strong>Assessment note:</strong> {uncertainAdvisory.reason}
                </p>
              )}
              <p style={{ margin: 'var(--space-2) 0 0', fontWeight: 600, color: 'var(--color-warning-text)' }}>
                {uncertainAdvisory.guidance}
              </p>
              <div className="voice-uncertain-actions">
                <a
                  href={`tel:${uncertainAdvisory.emergencyContact?.number || '112'}`}
                  className="btn btn-outline"
                  style={{ textDecoration: 'none' }}
                >
                  <PhoneCall size={18} aria-hidden="true" />
                  <span>Call {uncertainAdvisory.emergencyContact?.number || '112'} for emergencies</span>
                </a>
                <Button to="/find-care" variant="primary">
                  View Find Care options
                </Button>
                <Button
                  variant="secondary"
                  onClick={handleClearQuestion}
                  icon={RotateCcw}
                >
                  Ask another question
                </Button>
              </div>
              <p className="voice-uncertain-disclaimer">
                HealBuddy provides general health education only. If you are ever unsure or your condition deteriorates, always prioritize in-person clinical care.
              </p>
            </div>
          </div>
        )}
      </div>

      <div className="section stack">
        {/* ─── AI Structured Response Card ─────────────────────────────────── */}
        {aiResponse && !safetyScreen?.isEmergency && !uncertainAdvisory && (
          <Card>
            <div className="voice-response-card" role="region" aria-label="Assistant response">
              <div className="voice-response-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Sparkles size={22} color="var(--color-primary)" aria-hidden="true" />
                  <h3>Health Education Guidance</h3>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <Button
                    variant="secondary"
                    disabled={!isTtsSupported}
                    onClick={isSpeaking ? handleStopSpeaking : () => handleSpeakAnswer(aiResponse.answer)}
                    icon={isSpeaking ? VolumeX : Volume2}
                    aria-label={
                      !isTtsSupported
                        ? 'Text-to-speech is not supported on this device'
                        : isSpeaking
                        ? 'Stop speaking answer'
                        : 'Read answer aloud'
                    }
                    title={!isTtsSupported ? 'Text-to-speech is not supported on this device' : undefined}
                  >
                    {isSpeaking ? 'Stop speaking' : 'Read answer'}
                  </Button>
                  <Badge variant="info">Educational Guidance</Badge>
                </div>
              </div>

              {/* 1. Plain-Language Answer */}
              <p className="voice-response-answer">{aiResponse.answer}</p>

              {/* 2. What this may mean */}
              {aiResponse.what_this_may_mean && (
                <div className="voice-response-section">
                  <h4>What this may mean</h4>
                  <p>{aiResponse.what_this_may_mean}</p>
                </div>
              )}

              {/* 3. What to watch for */}
              {aiResponse.what_to_watch_for && (
                <div className="voice-response-section">
                  <h4>What to watch for</h4>
                  <p>{aiResponse.what_to_watch_for}</p>
                </div>
              )}

              {/* 4. When to seek professional care */}
              {aiResponse.when_to_seek_care && (
                <div className="voice-response-section">
                  <h4>When to seek professional care</h4>
                  <p>{aiResponse.when_to_seek_care}</p>
                </div>
              )}

              {/* 5. Questions to ask a healthcare professional */}
              {aiResponse.questions_for_doctor &&
                aiResponse.questions_for_doctor.length > 0 && (
                  <div className="voice-response-section">
                    <h4>Questions to ask your doctor</h4>
                    <ul className="voice-response-questions">
                      {aiResponse.questions_for_doctor.map((q, idx) => (
                        <li key={idx}>{q}</li>
                      ))}
                    </ul>
                  </div>
                )}

              {/* Non-diagnostic disclaimer */}
              <p className="voice-response-disclaimer">{aiResponse.safety_note}</p>

              <div style={{ marginTop: 'var(--space-3)' }}>
                <Button
                  variant="secondary"
                  onClick={handleClearQuestion}
                  icon={RotateCcw}
                >
                  Ask another question
                </Button>
              </div>
            </div>
          </Card>
        )}

        {/* ─── Voice Interaction Panel ──────────────────────────────────────── */}
        <Card>
          <div className="voice-panel">
            <div className="voice-status-indicator" aria-live="polite">
              <Badge
                variant={
                  isListening
                    ? 'error'
                    : isSupported
                    ? 'info'
                    : 'neutral'
                }
              >
                {isListening
                  ? 'Listening...'
                  : isSupported
                  ? 'Microphone ready'
                  : 'Microphone unsupported'}
              </Badge>
            </div>

            <button
              type="button"
              className={`mic-button ${isListening ? 'is-listening' : ''}`}
              disabled={!isSupported || isSubmitting}
              onClick={handleToggleListening}
              aria-label={
                isListening
                  ? 'Stop listening'
                  : isSupported
                  ? 'Start speaking'
                  : 'Microphone not supported'
              }
              aria-pressed={isListening}
            >
              {isListening ? (
                <Square size={52} aria-hidden="true" />
              ) : (
                <Mic size={56} aria-hidden="true" />
              )}
            </button>

            <p className="voice-status-text" aria-live="polite">
              {isListening ? (
                <>
                  <strong>Listening...</strong> Speak clearly into your microphone. Tap the button or &ldquo;Stop listening&rdquo; below when you are finished.
                </>
              ) : isSupported ? (
                'Tap the microphone and speak your question.'
              ) : (
                'Microphone is unavailable in this browser. Please use the text box below to type your question.'
              )}
            </p>

            <div className="voice-controls-row">
              {isListening ? (
                <Button
                  onClick={handleStopListening}
                  variant="danger"
                  icon={Square}
                >
                  Stop listening
                </Button>
              ) : (
                <Button
                  onClick={handleStartListening}
                  disabled={!isSupported || isSubmitting}
                  variant="primary"
                  icon={Mic}
                >
                  Start speaking
                </Button>
              )}

              <Button to="/symptoms" variant="secondary">
                Type your symptoms instead
              </Button>
            </div>

            {interimTranscript && (
              <div
                className="voice-interim-box"
                aria-live="polite"
                aria-label="Interim recognition preview"
              >
                <strong>Hearing: </strong>
                <span>{interimTranscript}</span>
              </div>
            )}
          </div>
        </Card>

        {/* ─── Review, Edit & Type Input Section ────────────────────────────── */}
        <Card
          title="Your question"
          description="Review or edit recognized speech, or type your question directly (up to 1,000 characters)."
        >
          <form onSubmit={handleSubmitQuestion} className="stack">
            <Input
              as="textarea"
              label="Question text"
              hint="You can edit recognized speech or type your own question here."
              id="voice-question-input"
              value={questionText}
              disabled={isSubmitting}
              onChange={(e) => {
                setQuestionText(e.target.value)
                setSubmitError(null)
                setSafetyScreen(null)
                setUncertainAdvisory(null)
              }}
              placeholder="e.g., What does this term in my lab report mean?"
              rows={4}
            />

            <div className="voice-input-actions">
              <div className="voice-input-left-actions">
                <Button
                  type="submit"
                  disabled={isSubmitting || !canSubmitQuestion(questionText)}
                  icon={isSubmitting ? RefreshCw : Send}
                  variant="primary"
                >
                  {isSubmitting ? 'Consulting assistant...' : 'Submit question'}
                </Button>

                <Button
                  onClick={handleClearQuestion}
                  disabled={isSubmitting || (!questionText && !interimTranscript)}
                  variant="ghost"
                  icon={RotateCcw}
                >
                  Clear
                </Button>
              </div>

              <div
                className={`voice-char-counter ${isOverLength ? 'is-over' : ''}`}
                aria-live="polite"
              >
                {questionText.length}/{MAX_QUESTION_LENGTH} characters
              </div>
            </div>
          </form>
        </Card>

        {/* ─── Example Questions ────────────────────────────────────────────── */}
        <Card
          title="Questions you could ask"
          description="Select any question to place it into your question box to edit or submit."
          icon={HelpCircle}
        >
          <ul className="item-list" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
            {EXAMPLE_QUESTIONS.map((question) => (
              <li key={question} className="item-row" style={{ padding: '0.25rem 0' }}>
                <button
                  type="button"
                  className="example-question-button"
                  disabled={isSubmitting}
                  onClick={() => handleSelectExample(question)}
                  aria-label={`Use example question: ${question}`}
                >
                  <span>{question}</span>
                  <span className="example-question-action-label">Use question</span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  )
}
