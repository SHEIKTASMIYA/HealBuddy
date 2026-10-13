import { createContext, useContext, useState, useRef, useEffect, useCallback } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase.js'
import { fetchUserProfile, saveUserProfile } from '../lib/profile.js'
import {
  isSpeechRecognitionSupported,
  getSpeechRecognitionConstructor,
  normalizeRecognitionError,
  mergeInterimTranscript,
  validateQuestionLength,
  parseAssistantResponse,
  screenVoiceQuestionSafety,
  isSpeechSynthesisSupported,
  createSpeechUtterance,
  prepareAnswerForSpeech,
  selectPreferredTtsVoice,
  formatGreeting,
  isFatalRecognitionError,
  DEFAULT_TTS_RATE,
  DEFAULT_TTS_PITCH,
  UNSUPPORTED_NOTICE,
} from '../lib/voiceAssistantLogic.js'
import {
  parseVoiceIntent,
  validateMedicineData,
  validateSymptomData,
  formatMedicineReadback,
  formatSymptomReadback,
  isValidIsoDate,
  parseSpokenDate,
  isSkipPhrase,
  INTENTS,
} from '../lib/voiceAssistantActionLogic.js'
import { getPageGuidance } from '../lib/voiceAssistantGuidance.js'
import { getSymptomDefinition } from '../data/symptomDefinitions.js'
import {
  formatQuestionSpeech,
  formatAssessmentReviewSpeech,
} from '../lib/voiceSymptomAssessmentLogic.js'

const VoiceAssistantContext = createContext(null)

export function VoiceAssistantProvider({ children }) {
  const location = useLocation()
  const navigate = useNavigate()

  // Assistant open/visible state
  const [isOpen, setIsOpen] = useState(false)

  // User display name & greeting state
  const [userDisplayName, setUserDisplayName] = useState('')
  const [greetingMessage, setGreetingMessage] = useState(null)
  const userDisplayNameRef = useRef('')
  const hasGreetedRef = useRef(false)

  // Speech Recognition state
  const [isSupported, setIsSupported] = useState(false)
  const [isListening, setIsListening] = useState(false)
  const [isRestarting, setIsRestarting] = useState(false)
  const [questionText, setQuestionText] = useState('')
  const [interimTranscript, setInterimTranscript] = useState('')
  const [errorMessage, setErrorMessage] = useState(null)

  // Safety & AI response state
  const [safetyScreen, setSafetyScreen] = useState(null)
  const [uncertainAdvisory, setUncertainAdvisory] = useState(null)
  const [aiResponse, setAiResponse] = useState(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState(null)

  // Page guidance & Navigation feedback state
  const [pageGuidance, setPageGuidance] = useState(null)
  const [navigationNotice, setNavigationNotice] = useState(null)

  // Guided action flow state (Medicine Entry, Symptom Recording)
  // activeFlow: { type: 'medicine'|'symptom', stage: 'collecting'|'confirming'|'saving'|'saved', data: {}, readback: string }
  const [activeFlow, setActiveFlow] = useState(null)
  const [flowSuccessMessage, setFlowSuccessMessage] = useState(null)
  const [flowErrorMessage, setFlowErrorMessage] = useState(null)

  // Text-to-Speech (TTS) state
  const [isTtsSupported, setIsTtsSupported] = useState(false)
  const [isSpeaking, setIsSpeaking] = useState(false)
  const [selectedVoice, setSelectedVoice] = useState(null)
  const [ttsError, setTtsError] = useState(null)
  const utteranceRef = useRef(null)
  const ttsWatchdogRef = useRef(null)

  // References for reliable real-time recognition & auto-submission
  const recognitionRef = useRef(null)
  const interimTranscriptRef = useRef('')
  const questionTextRef = useRef('')
  const isSubmittingRef = useRef(false)
  const hasSubmittedRef = useRef(false)
  const hasSpeechInputRef = useRef(false)
  const silenceTimerRef = useRef(null)
  const handleUserQueryRef = useRef(null)
  const startListeningRef = useRef(null)
  const isOpenRef = useRef(false)
  const isExplicitlyStoppedRef = useRef(false)
  const isRestartingRef = useRef(false)
  const instanceIdRef = useRef(0)
  const restartAttemptsRef = useRef(0)
  const safetyScreenRef = useRef(null)
  const isSpeakingRef = useRef(false)
  const isSpeakingPendingRef = useRef(false)
  const hasFatalErrorRef = useRef(false)
  const lastSubmittedQueryRef = useRef({ text: '', timestamp: 0 })

  // Page Action Handlers (registered by active page, e.g. MedicinesPage, SymptomsPage)
  const pageActionsRef = useRef(null)
  const pendingPageActionRef = useRef(null)
  const isSavingMedicineRef = useRef(false)
  const restartTimeoutRef = useRef(null)
  const lastSpokenQuestionKeyRef = useRef(null)

  useEffect(() => {
    isOpenRef.current = isOpen
  }, [isOpen])

  useEffect(() => {
    isRestartingRef.current = isRestarting
  }, [isRestarting])

  useEffect(() => {
    safetyScreenRef.current = safetyScreen
  }, [safetyScreen])

  useEffect(() => {
    isSpeakingRef.current = isSpeaking
  }, [isSpeaking])

  useEffect(() => {
    questionTextRef.current = questionText
  }, [questionText])

  useEffect(() => {
    userDisplayNameRef.current = userDisplayName
  }, [userDisplayName])

  useEffect(() => {
    isSubmittingRef.current = isSubmitting
  }, [isSubmitting])

  const activeFlowRef = useRef(activeFlow)
  useEffect(() => {
    activeFlowRef.current = activeFlow
  }, [activeFlow])

  // Capability detection on mount
  useEffect(() => {
    setIsSupported(isSpeechRecognitionSupported(window))
    setIsTtsSupported(isSpeechSynthesisSupported(window))
  }, [])

  // Fetch signed-in user display name for personalized greeting
  useEffect(() => {
    async function loadUser() {
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession()
        if (session?.user) {
          const metaName =
            session.user.user_metadata?.full_name ||
            session.user.user_metadata?.name
          if (metaName) {
            setUserDisplayName(metaName)
          }
          const { profile } = await fetchUserProfile(session.user.id)
          if (profile?.full_name) {
            setUserDisplayName(profile.full_name)
          }
        }
      } catch {
        // ignore
      }
    }
    loadUser()

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (_event, session) => {
      if (session?.user) {
        const metaName =
          session.user.user_metadata?.full_name ||
          session.user.user_metadata?.name
        if (metaName) setUserDisplayName(metaName)
        const { profile } = await fetchUserProfile(session.user.id)
        if (profile?.full_name) setUserDisplayName(profile.full_name)
      } else {
        setUserDisplayName('')
      }
    })

    return () => {
      subscription?.unsubscribe?.()
    }
  }, [])

  // Load and listen for available synthesis voices (prefer English female persona)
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

  // Cleanup synthesis on unmount
  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        try {
          window.speechSynthesis.cancel()
        } catch {
          // ignore
        }
      }
      if (silenceTimerRef.current) {
        clearTimeout(silenceTimerRef.current)
        silenceTimerRef.current = null
      }
      if (restartTimeoutRef.current) {
        clearTimeout(restartTimeoutRef.current)
        restartTimeoutRef.current = null
      }
      if (ttsWatchdogRef.current) {
        clearTimeout(ttsWatchdogRef.current)
        ttsWatchdogRef.current = null
      }
    }
  }, [])

  // Page Action Registration: allows underlying pages to link real forms and actions
  const registerPageActions = useCallback((actions) => {
    pageActionsRef.current = actions
    // If an action was queued prior to the page mounting, execute it when ready
    if (pendingPageActionRef.current) {
      const pending = pendingPageActionRef.current

      // If page is still loading reports, retain queued report action until loading completes
      if (
        (pending.type === 'understand_report' || pending.type === 'view_report') &&
        typeof actions?.isLoading === 'function' &&
        actions.isLoading()
      ) {
        return () => {
          if (pageActionsRef.current === actions) {
            pageActionsRef.current = null
          }
        }
      }

      pendingPageActionRef.current = null

      if (pending.type === 'add_medicine') {
        const isAlreadyOpen = Boolean(actions?.isAddMedicineOpen?.())
        if (!isAlreadyOpen && actions?.openAddMedicine) {
          actions.openAddMedicine(pending.slots || {})
        } else if (actions?.updateMedicineSlots) {
          actions.updateMedicineSlots(pending.slots || {})
        }
      } else if (pending.type === 'record_symptom' && actions?.openRecordSymptom) {
        actions.openRecordSymptom(pending.slots)
      } else if (pending.type === 'start_symptom_assessment' && actions?.openAssessment) {
        actions.openAssessment(pending.options || {})
      } else if (pending.type === 'filter_doses' && actions?.filterDoses) {
        if (actions?.switchTab) actions.switchTab('doses')
        const res = actions.filterDoses(pending.filter)
        const labelMap = {
          taken: 'marked as taken',
          not_taken: 'marked as not taken',
          unconfirmed: 'unconfirmed',
          all: 'scheduled for today',
        }
        if (res && res.count === 0) {
          const emptyMsg = `No doses are currently ${labelMap[pending.filter] || 'found'}. Showing the empty list on screen.`
          setNavigationNotice(emptyMsg)
          speakText(emptyMsg, () => startListening())
        } else {
          const countMsg = res && res.count > 0
            ? `Showing ${res.count} dose${res.count === 1 ? '' : 's'} ${labelMap[pending.filter] || 'scheduled for today'}.`
            : "Showing today's scheduled doses."
          setNavigationNotice(countMsg)
          speakText(countMsg, () => startListening())
        }
      } else if (pending.type === 'understand_report' && actions?.understandReport) {
        const res = actions.understandReport(pending.target || pending.query)
        if (res && res.success && res.report) {
          const msg = `Analyzing ${res.report.title}. I am preparing the explanation for you.`
          setNavigationNotice(msg)
          speakText(msg, () => startListening())
        } else if (res && res.reason === 'not_found') {
          const list = actions?.getReports?.() || []
          const titles = list.slice(0, 3).map((r) => r.title).join(', ')
          const msg = list.length > 0
            ? `I couldn't identify that report. You have ${list.length} reports, including ${titles}. Which report would you like to understand?`
            : 'You do not have any uploaded reports yet.'
          setNavigationNotice(msg)
          speakText(msg, () => startListening())
        }
      } else if (pending.type === 'view_report' && actions?.viewReport) {
        const res = actions.viewReport(pending.target || pending.query)
        if (res && res.success && res.report) {
          const msg = `Viewing ${res.report.title}.`
          setNavigationNotice(msg)
          speakText(msg, () => startListening())
        } else if (res && res.reason === 'not_found') {
          const list = actions?.getReports?.() || []
          const titles = list.slice(0, 3).map((r) => r.title).join(', ')
          const msg = list.length > 0
            ? `I couldn't identify that report. You have ${list.length} reports, including ${titles}. Which report would you like to view?`
            : 'You do not have any uploaded reports yet.'
          setNavigationNotice(msg)
          speakText(msg, () => startListening())
        }
      } else if (pending.type === 'upload_report' && actions?.openUploadReport) {
        actions.openUploadReport()
      }
    }
    return () => {
      if (pageActionsRef.current === actions) {
        pageActionsRef.current = null
      }
    }
  }, [])

  // Safely cleanup and detach recognition instance without ghost callbacks
  const cleanupRecognition = useCallback((rec) => {
    if (!rec) return
    try {
      rec.onstart = null
      rec.onresult = null
      rec.onerror = null
      rec.onend = null
      rec.abort()
    } catch {
      // ignore
    }
  }, [])

  // Stop speaking
  const stopSpeaking = useCallback(() => {
    isSpeakingRef.current = false
    isSpeakingPendingRef.current = false
    setIsSpeaking(false)
    if (ttsWatchdogRef.current) {
      clearTimeout(ttsWatchdogRef.current)
      ttsWatchdogRef.current = null
    }
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      try {
        if (window.speechSynthesis.speaking || window.speechSynthesis.pending || utteranceRef.current) {
          window.speechSynthesis.cancel()
        }
      } catch {
        // ignore
      }
    }
    utteranceRef.current = null
  }, [])

  // Speak text automatically using preferred voice and rate 0.65
  const speakText = useCallback(
    (textToSpeak, onEndCallback) => {
      const resumeListeningAfterTts = (delay = 0) => {
        if (ttsWatchdogRef.current) {
          clearTimeout(ttsWatchdogRef.current)
          ttsWatchdogRef.current = null
        }
        isSpeakingRef.current = false
        isSpeakingPendingRef.current = false
        setIsSpeaking(false)
        utteranceRef.current = null

        if (
          isOpenRef.current &&
          !isExplicitlyStoppedRef.current &&
          !hasFatalErrorRef.current &&
          !safetyScreenRef.current?.isEmergency
        ) {
          if (delay > 0) {
            if (restartTimeoutRef.current) clearTimeout(restartTimeoutRef.current)
            setIsRestarting(true)
            restartTimeoutRef.current = setTimeout(() => {
              if (
                isOpenRef.current &&
                !isExplicitlyStoppedRef.current &&
                !isSpeakingRef.current &&
                !isSpeakingPendingRef.current &&
                !hasFatalErrorRef.current &&
                !safetyScreenRef.current?.isEmergency
              ) {
                if (typeof onEndCallback === 'function') {
                  onEndCallback()
                } else if (startListeningRef.current) {
                  startListeningRef.current()
                }
              } else {
                setIsRestarting(false)
              }
            }, delay)
          } else {
            if (typeof onEndCallback === 'function') {
              onEndCallback()
            } else if (startListeningRef.current) {
              startListeningRef.current()
            }
          }
        } else {
          setIsRestarting(false)
        }
      }

      if (!textToSpeak || !isTtsSupported || typeof window === 'undefined' || !window.speechSynthesis) {
        if (!isTtsSupported || typeof window === 'undefined' || !window.speechSynthesis) {
          setTtsError('Voice playback is unavailable in this browser. The question is displayed on screen.')
        }
        resumeListeningAfterTts(0)
        return
      }

      stopSpeaking()

      const clean = prepareAnswerForSpeech(textToSpeak)
      if (!clean) {
        resumeListeningAfterTts(0)
        return
      }

      // Mark speaking state SYNCHRONOUSLY before stopping recognition
      isSpeakingRef.current = true
      isSpeakingPendingRef.current = true
      setIsSpeaking(true)
      setIsRestarting(false)

      // Cancel any pending speech recognition restarts
      if (restartTimeoutRef.current) {
        clearTimeout(restartTimeoutRef.current)
        restartTimeoutRef.current = null
      }

      // Pause speech recognition while speaking to prevent speaker audio acoustic feedback
      if (recognitionRef.current) {
        cleanupRecognition(recognitionRef.current)
        recognitionRef.current = null
        setIsListening(false)
      }

      let voiceToUse = selectedVoice
      if (!voiceToUse) {
        try {
          const vList = window.speechSynthesis.getVoices() || []
          if (vList.length > 0) {
            voiceToUse = selectPreferredTtsVoice(vList)
            if (voiceToUse) setSelectedVoice(voiceToUse)
          }
        } catch {
          // ignore
        }
      }

      const utterance = createSpeechUtterance(
        clean,
        {
          voice: voiceToUse,
          rate: DEFAULT_TTS_RATE, // 0.65
          pitch: DEFAULT_TTS_PITCH,
        },
        window
      )

      if (!utterance) {
        setTtsError('Could not start voice playback. The question is displayed on screen.')
        resumeListeningAfterTts(0)
        return
      }

      utterance.onstart = () => {
        isSpeakingRef.current = true
        isSpeakingPendingRef.current = false
        setIsSpeaking(true)
        setIsRestarting(false)
        setTtsError(null)
      }

      utterance.onend = () => {
        if (utteranceRef.current !== utterance) return
        resumeListeningAfterTts(0)
      }

      utterance.onerror = (event) => {
        if (utteranceRef.current !== utterance) return
        const wasCanceled = event && (event.error === 'canceled' || event.error === 'interrupted')
        if (event && event.error && !wasCanceled) {
          setTtsError(
            'Voice playback was unavailable or interrupted. The question is displayed on screen.'
          )
        }
        // Cancelled or interrupted utterances must not trigger an early listening restart while another utterance is speaking
        if (wasCanceled) {
          if (!isOpenRef.current || isExplicitlyStoppedRef.current || isSpeakingPendingRef.current) {
            return
          }
        }
        // Recoverable speech ending / cancellation resumes listening safely with stabilization delay
        resumeListeningAfterTts(wasCanceled ? 120 : 0)
      }

      utteranceRef.current = utterance
      if (typeof window !== 'undefined') {
        window.__healbuddyUtterance = utterance
      }

      // Speech synthesis watchdog: guarantees recognition resumes even if browser fails to fire onend
      const wordCount = (clean || '').trim().split(/\s+/).filter(Boolean).length
      const watchdogMs = Math.min(Math.max(4000, Math.round((wordCount / 1.5) * 1000 + 4000)), 35000)
      if (ttsWatchdogRef.current) clearTimeout(ttsWatchdogRef.current)
      ttsWatchdogRef.current = setTimeout(() => {
        ttsWatchdogRef.current = null
        if (isSpeakingRef.current || isSpeakingPendingRef.current) {
          resumeListeningAfterTts(0)
        }
      }, watchdogMs)

      try {
        window.speechSynthesis.speak(utterance)
      } catch {
        setTtsError(
          'Could not start voice playback. The question is displayed on screen.'
        )
        resumeListeningAfterTts(0)
      }
    },
    [cleanupRecognition, isTtsSupported, selectedVoice, stopSpeaking]
  )

  const resetSpokenQuestionKey = useCallback(() => {
    lastSpokenQuestionKeyRef.current = null
  }, [])

  // Speak newly displayed symptom assessment question once
  const speakSymptomQuestion = useCallback(
    (question, symptomName = '', questionIndex = 0, totalQuestions = 0) => {
      if (!question || !isOpenRef.current || isExplicitlyStoppedRef.current) return

      const questionKey = `q_${question.id || questionIndex}_${questionIndex}`
      if (lastSpokenQuestionKeyRef.current === questionKey) {
        return
      }
      lastSpokenQuestionKeyRef.current = questionKey

      setActiveFlow((prev) => ({
        ...(prev || {}),
        type: 'symptom_assessment',
        stage: 'answering_question',
        symptomName: symptomName || prev?.symptomName || prev?.customSymptom || 'symptom',
        currentQuestion: question,
        questionIndex,
        totalQuestions: totalQuestions || prev?.totalQuestions,
      }))

      const resolvedName =
        symptomName ||
        activeFlowRef.current?.symptomName ||
        activeFlowRef.current?.customSymptom ||
        ''
      let speech = formatQuestionSpeech(question, resolvedName)
      if (question.subtitle && !speech.includes(question.subtitle)) {
        speech = `${speech} ${question.subtitle}`
      }

      speakText(speech, () => {
        if (
          isOpenRef.current &&
          !isExplicitlyStoppedRef.current &&
          !isSpeakingRef.current &&
          !isSpeakingPendingRef.current
        ) {
          startListeningRef.current?.()
        }
      })
    },
    [speakText]
  )

  // Speak symptom assessment review summary once
  const speakAssessmentReview = useCallback(
    (symptomName, safetyResult) => {
      if (!isOpenRef.current || isExplicitlyStoppedRef.current) return
      const resolvedName =
        symptomName ||
        activeFlowRef.current?.symptomName ||
        activeFlowRef.current?.customSymptom ||
        'symptom'
      const reviewKey = `review_${resolvedName}_${safetyResult?.state || 'Normal'}`
      if (lastSpokenQuestionKeyRef.current === reviewKey) return
      lastSpokenQuestionKeyRef.current = reviewKey

      const reviewSpeech = formatAssessmentReviewSpeech(resolvedName, safetyResult)
      setActiveFlow((prev) => ({
        ...(prev || {}),
        type: 'symptom_assessment',
        stage: 'confirming',
        symptomName: resolvedName,
        readback: reviewSpeech,
      }))

      speakText(reviewSpeech, () => {
        if (
          isOpenRef.current &&
          !isExplicitlyStoppedRef.current &&
          !isSpeakingRef.current &&
          !isSpeakingPendingRef.current
        ) {
          startListeningRef.current?.()
        }
      })
    },
    [speakText]
  )

  // Stop listening
  const stopListening = useCallback((isExplicitUserStop = false) => {
    if (isExplicitUserStop) {
      isExplicitlyStoppedRef.current = true
    }

    if (restartTimeoutRef.current) {
      clearTimeout(restartTimeoutRef.current)
      restartTimeoutRef.current = null
    }

    if (silenceTimerRef.current) {
      clearTimeout(silenceTimerRef.current)
      silenceTimerRef.current = null
    }

    if (ttsWatchdogRef.current) {
      clearTimeout(ttsWatchdogRef.current)
      ttsWatchdogRef.current = null
    }

    setIsRestarting(false)
    restartAttemptsRef.current = 0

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
      cleanupRecognition(recognitionRef.current)
      recognitionRef.current = null
    }

    setIsListening(false)

    if (isExplicitUserStop) {
      stopSpeaking()
    }
  }, [cleanupRecognition, stopSpeaking])

  // Auto finalize and submit complete utterance
  const autoFinalizeUtterance = useCallback(() => {
    if (hasSubmittedRef.current || isSubmittingRef.current) return

    if (silenceTimerRef.current) {
      clearTimeout(silenceTimerRef.current)
      silenceTimerRef.current = null
    }

    const leftover = interimTranscriptRef.current || ''
    interimTranscriptRef.current = ''
    setInterimTranscript('')

    const currentBase = questionTextRef.current || ''
    const fullText = (currentBase ? (leftover ? currentBase + ' ' + leftover : currentBase) : leftover).trim()

    if (fullText.length > 0) {
      hasSubmittedRef.current = true
      isSubmittingRef.current = true
      stopListening()
      setQuestionText('')
      questionTextRef.current = ''
      if (handleUserQueryRef.current) {
        handleUserQueryRef.current(fullText)
      }
    } else {
      hasSpeechInputRef.current = false
    }
  }, [stopListening])

  // Start speech recognition
  const startListening = useCallback(() => {
    isExplicitlyStoppedRef.current = false
    hasFatalErrorRef.current = false
    isSubmittingRef.current = false
    setIsSubmitting(false)
    stopSpeaking()

    if (!isSupported) {
      setErrorMessage(UNSUPPORTED_NOTICE)
      setIsRestarting(false)
      return
    }

    if (restartTimeoutRef.current) {
      clearTimeout(restartTimeoutRef.current)
      restartTimeoutRef.current = null
    }

    if (silenceTimerRef.current) {
      clearTimeout(silenceTimerRef.current)
      silenceTimerRef.current = null
    }

    setErrorMessage(null)
    setSafetyScreen(null)
    setUncertainAdvisory(null)
    setSubmitError(null)
    setTtsError(null)
    setQuestionText('')
    questionTextRef.current = ''
    setInterimTranscript('')
    interimTranscriptRef.current = ''
    hasSubmittedRef.current = false
    hasSpeechInputRef.current = false

    if (recognitionRef.current) {
      const oldRec = recognitionRef.current
      recognitionRef.current = null
      cleanupRecognition(oldRec)
    }

    try {
      const SpeechRecognition = getSpeechRecognitionConstructor(window)
      if (!SpeechRecognition) {
        setErrorMessage(UNSUPPORTED_NOTICE)
        setIsRestarting(false)
        return
      }

      instanceIdRef.current += 1
      const currentInstanceId = instanceIdRef.current

      const recognition = new SpeechRecognition()
      recognition.continuous = true
      recognition.interimResults = true
      recognition.lang =
        typeof navigator !== 'undefined' && navigator.language
          ? navigator.language
          : 'en-US'

      recognition.onstart = () => {
        if (recognitionRef.current !== recognition || instanceIdRef.current !== currentInstanceId) return
        setIsListening(true)
        setIsRestarting(false)
        restartAttemptsRef.current = 0
        setErrorMessage(null)
      }

      recognition.onresult = (event) => {
        if (recognitionRef.current !== recognition || instanceIdRef.current !== currentInstanceId) return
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
          hasSpeechInputRef.current = true
          setQuestionText((prev) => {
            const updated = mergeInterimTranscript(prev, newFinalChunk)
            questionTextRef.current = updated
            return updated
          })

          // Automatic utterance finalization after natural pause of speech
          if (silenceTimerRef.current) {
            clearTimeout(silenceTimerRef.current)
          }
          silenceTimerRef.current = setTimeout(() => {
            autoFinalizeUtterance()
          }, 2000)
        }

        if (currentInterim) {
          hasSpeechInputRef.current = true
        }

        interimTranscriptRef.current = currentInterim
        setInterimTranscript(currentInterim)
      }

      recognition.onerror = (event) => {
        if (recognitionRef.current !== recognition || instanceIdRef.current !== currentInstanceId) return

        if (silenceTimerRef.current) {
          clearTimeout(silenceTimerRef.current)
          silenceTimerRef.current = null
        }

        if (event.error === 'aborted') {
          setIsListening(false)
          interimTranscriptRef.current = ''
          setInterimTranscript('')
          return
        }

        // Temporary silence is recoverable in continuous session mode
        if (event.error === 'no-speech') {
          return
        }

        if (isFatalRecognitionError(event.error)) {
          hasFatalErrorRef.current = true
          isExplicitlyStoppedRef.current = true
          setIsRestarting(false)
          if (restartTimeoutRef.current) {
            clearTimeout(restartTimeoutRef.current)
            restartTimeoutRef.current = null
          }
        }

        const friendlyMessage = normalizeRecognitionError(event.error)
        setErrorMessage(friendlyMessage)
        setIsListening(false)
        interimTranscriptRef.current = ''
        setInterimTranscript('')
      }

      recognition.onend = () => {
        if (recognitionRef.current !== recognition || instanceIdRef.current !== currentInstanceId) return
        recognitionRef.current = null
        setIsListening(false)
        setInterimTranscript('')

        if (
          isExplicitlyStoppedRef.current ||
          !isOpenRef.current ||
          hasFatalErrorRef.current ||
          safetyScreenRef.current?.isEmergency
        ) {
          setIsRestarting(false)
          return
        }

        if (isSpeakingRef.current || isSpeakingPendingRef.current || isSubmittingRef.current) {
          setIsRestarting(false)
          return
        }

        // If speech was captured and not yet submitted, auto finalize on end
        if (hasSpeechInputRef.current && !hasSubmittedRef.current) {
          const leftover = interimTranscriptRef.current || ''
          const currentBase = questionTextRef.current || ''
          const fullText = (currentBase ? (leftover ? currentBase + ' ' + leftover : currentBase) : leftover).trim()
          if (fullText.length > 0) {
            autoFinalizeUtterance()
            return
          }
          hasSpeechInputRef.current = false
        }

        // Natural end / silence in active session -> safely recover and resume listening
        restartAttemptsRef.current = (restartAttemptsRef.current || 0) + 1
        if (restartAttemptsRef.current > 6) {
          setIsRestarting(false)
          setErrorMessage(
            'Microphone stopped responding. Tap the microphone when you are ready to speak.'
          )
          return
        }

        setIsRestarting(true)
        if (restartTimeoutRef.current) {
          clearTimeout(restartTimeoutRef.current)
        }
        const delay = Math.min(250 + (restartAttemptsRef.current - 1) * 150, 1500)
        restartTimeoutRef.current = setTimeout(() => {
          if (
            isOpenRef.current &&
            !isExplicitlyStoppedRef.current &&
            !isSpeakingRef.current &&
            !isSpeakingPendingRef.current &&
            !isSubmittingRef.current &&
            !hasFatalErrorRef.current &&
            !safetyScreenRef.current?.isEmergency
          ) {
            startListeningRef.current?.()
          } else {
            setIsRestarting(false)
          }
        }, delay)
      }

      recognitionRef.current = recognition
      recognition.start()
    } catch (err) {
      const isInvalidState =
        err?.name === 'InvalidStateError' ||
        err?.code === 11 ||
        /already started/i.test(err?.message || '')
      if (isInvalidState && !isExplicitlyStoppedRef.current && isOpenRef.current) {
        setIsRestarting(true)
        if (restartTimeoutRef.current) clearTimeout(restartTimeoutRef.current)
        restartTimeoutRef.current = setTimeout(() => {
          if (
            isOpenRef.current &&
            !isExplicitlyStoppedRef.current &&
            !isSpeakingRef.current &&
            !isSpeakingPendingRef.current &&
            !hasFatalErrorRef.current
          ) {
            startListeningRef.current?.()
          } else {
            setIsRestarting(false)
          }
        }, 400)
        return
      }
      setIsRestarting(false)
      setErrorMessage(
        'Could not start speech recognition. You can type your request in the text box below.'
      )
      setIsListening(false)
      interimTranscriptRef.current = ''
      setInterimTranscript('')
    }
  }, [autoFinalizeUtterance, cleanupRecognition, isSupported, stopSpeaking])

  useEffect(() => {
    startListeningRef.current = startListening
  }, [startListening])

  // Safely handle tab visibility / background suspension
  useEffect(() => {
    function handleVisibilityChange() {
      if (document.hidden) {
        if (recognitionRef.current) {
          try {
            recognitionRef.current.stop()
          } catch {
            // ignore
          }
        }
      } else {
        if (
          isOpenRef.current &&
          !isExplicitlyStoppedRef.current &&
          !isSpeakingRef.current &&
          isSupported &&
          !safetyScreenRef.current?.isEmergency
        ) {
          startListeningRef.current?.()
        }
      }
    }

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange)
      return () => {
        document.removeEventListener('visibilitychange', handleVisibilityChange)
      }
    }
  }, [isSupported])

  const toggleListening = useCallback(() => {
    if (isListening) {
      stopListening(true)
    } else {
      startListening()
    }
  }, [isListening, startListening, stopListening])

  // Clear question / active state
  const clearQuestion = useCallback(() => {
    stopSpeaking()
    if (isListening) {
      stopListening()
    }
    if (silenceTimerRef.current) {
      clearTimeout(silenceTimerRef.current)
      silenceTimerRef.current = null
    }
    interimTranscriptRef.current = ''
    questionTextRef.current = ''
    hasSubmittedRef.current = false
    hasSpeechInputRef.current = false
    setQuestionText('')
    setInterimTranscript('')
    setSafetyScreen(null)
    setUncertainAdvisory(null)
    setSubmitError(null)
    setAiResponse(null)
    setPageGuidance(null)
    setNavigationNotice(null)
    setActiveFlow(null)
    setFlowSuccessMessage(null)
    setFlowErrorMessage(null)
    setErrorMessage(null)
    setTtsError(null)
    setGreetingMessage(null)
  }, [isListening, stopListening, stopSpeaking])

  // Cancel active guided flow
  const cancelActiveFlow = useCallback(() => {
    stopSpeaking()
    if (pageActionsRef.current?.cancelMedicine) {
      try {
        pageActionsRef.current.cancelMedicine()
      } catch {
        // ignore
      }
    }
    if (pageActionsRef.current?.cancelSymptom) {
      try {
        pageActionsRef.current.cancelSymptom()
      } catch {
        // ignore
      }
    }
    if (pageActionsRef.current?.cancelAssessment) {
      try {
        pageActionsRef.current.cancelAssessment()
      } catch {
        // ignore
      }
    }
    setActiveFlow(null)
    setFlowErrorMessage(null)
    isSavingMedicineRef.current = false
    const msg = 'Operation cancelled. No changes were saved.'
    setFlowSuccessMessage(msg)
    speakText(msg)
    setTimeout(() => setFlowSuccessMessage(null), 5000)
  }, [speakText, stopSpeaking])

  // Save confirmed medicine directly to Supabase as authenticated fallback
  const saveConfirmedMedicine = useCallback(
    async (medData) => {
      setFlowErrorMessage(null)
      const validation = validateMedicineData(medData)
      if (!validation.isValid) {
        return { success: false, error: validation.error }
      }

      try {
        const {
          data: { session },
        } = await supabase.auth.getSession()
        const userId = session?.user?.id
        if (!userId) {
          return { success: false, error: 'Your session has expired. Please log in again.' }
        }

        // Sanitize dates to strict ISO YYYY-MM-DD or null
        let cleanStartDate = null
        if (medData.start_date && typeof medData.start_date === 'string' && medData.start_date.trim()) {
          const sTrim = medData.start_date.trim()
          if (isSkipPhrase(sTrim)) {
            cleanStartDate = new Date().toISOString().split('T')[0]
          } else if (isValidIsoDate(sTrim)) {
            cleanStartDate = sTrim
          } else {
            const parsed = parseSpokenDate(sTrim)
            if (parsed && isValidIsoDate(parsed)) {
              cleanStartDate = parsed
            } else {
              return { success: false, error: `Invalid start date "${medData.start_date}". Please provide a calendar date or say skip.` }
            }
          }
        } else {
          cleanStartDate = new Date().toISOString().split('T')[0]
        }

        let cleanEndDate = null
        if (medData.end_date && typeof medData.end_date === 'string' && medData.end_date.trim()) {
          const eTrim = medData.end_date.trim()
          if (isSkipPhrase(eTrim) || /^(ongoing|no end date|none|null|undefined|blank)$/i.test(eTrim)) {
            cleanEndDate = null
          } else if (isValidIsoDate(eTrim)) {
            cleanEndDate = eTrim
          } else {
            const parsed = parseSpokenDate(eTrim)
            if (parsed && isValidIsoDate(parsed)) {
              cleanEndDate = parsed
            } else {
              return { success: false, error: `Invalid end date "${medData.end_date}". Please provide a calendar date or say skip.` }
            }
          }
        }

        if (cleanStartDate && cleanEndDate && cleanEndDate < cleanStartDate) {
          return { success: false, error: 'End date cannot be earlier than start date.' }
        }

        const payload = {
          user_id: userId,
          name: medData.name.trim(),
          dosage: medData.dosage?.trim() || null,
          frequency: medData.frequency?.trim() || null,
          instructions: medData.instructions?.trim() || null,
          start_date: cleanStartDate,
          end_date: cleanEndDate,
          notes: medData.notes?.trim() || null,
          is_current: cleanEndDate
            ? new Date().toISOString().split('T')[0] <= cleanEndDate
            : medData.is_current !== undefined
            ? Boolean(medData.is_current)
            : true,
          updated_at: new Date().toISOString(),
        }

        const { data, error } = await supabase
          .from('medications')
          .insert([payload])
          .select()
          .single()

        if (error) throw error
        return { success: true, data }
      } catch (err) {
        return {
          success: false,
          error: err.message || 'Could not save medicine record. Please try again.',
        }
      }
    },
    []
  )

  // Save confirmed symptom directly to Supabase as authenticated fallback
  const saveConfirmedSymptom = useCallback(
    async (symData) => {
      setFlowErrorMessage(null)
      const validation = validateSymptomData(symData)
      if (!validation.isValid) {
        setFlowErrorMessage(validation.error)
        speakText(validation.error)
        return false
      }

      try {
        const {
          data: { session },
        } = await supabase.auth.getSession()
        const userId = session?.user?.id
        if (!userId) {
          const err = 'Your session has expired. Please log in again.'
          setFlowErrorMessage(err)
          speakText(err)
          return false
        }

        const payload = {
          user_id: userId,
          symptom_name: symData.symptom_name.trim(),
          severity: typeof symData.severity === 'number' ? symData.severity : 5,
          started_at: new Date().toISOString(),
          notes: symData.notes?.trim() || null,
        }

        const { data, error } = await supabase
          .from('symptoms')
          .insert([payload])
          .select()
          .single()

        if (error) throw error

        setActiveFlow(null)
        const msg = `Successfully recorded ${data.symptom_name} in your symptoms history. What else can I help you with today?`
        setFlowSuccessMessage(msg)
        speakText(msg, () => {
          startListening()
        })
        return true
      } catch (err) {
        const errorMsg =
          err.message || 'Could not save symptom record. Please try again.'
        setFlowErrorMessage(errorMsg)
        speakText(errorMsg)
        return false
      }
    },
    [speakText, startListening]
  )

  // Primary user request submission handler
  const handleUserQuery = useCallback(
    async (rawText) => {
      stopSpeaking()

      let textToSubmit = rawText || questionTextRef.current || questionText

      // If currently listening, stop and finalize cleanly
      if (isListening && recognitionRef.current) {
        if (interimTranscriptRef.current) {
          textToSubmit = mergeInterimTranscript(
            textToSubmit,
            interimTranscriptRef.current
          )
          interimTranscriptRef.current = ''
          setInterimTranscript('')
        }
        stopListening()
      }

      setQuestionText(textToSubmit)
      questionTextRef.current = textToSubmit
      hasSubmittedRef.current = true
      isSubmittingRef.current = false
      setIsSubmitting(false)

      setSubmitError(null)
      setUncertainAdvisory(null)
      setFlowErrorMessage(null)
      setNavigationNotice(null)
      setTtsError(null)
      setGreetingMessage(null)

      // 1. Check for empty submission
      if (!textToSubmit || !textToSubmit.trim()) {
        const emptyMsg = 'Please speak or enter your request.'
        setSubmitError(emptyMsg)
        speakText(emptyMsg)
        return
      }

      const sanitizedText = textToSubmit.trim()

      const now = Date.now()
      if (
        lastSubmittedQueryRef.current.text === sanitizedText.toLowerCase() &&
        now - lastSubmittedQueryRef.current.timestamp < 1000
      ) {
        return
      }
      lastSubmittedQueryRef.current = { text: sanitizedText.toLowerCase(), timestamp: now }

      // 2. Controlled Action & Semantic Intent Analysis
      const effectiveFlow = activeFlow
        ? {
            ...activeFlow,
            currentQuestion:
              pageActionsRef.current?.getAssessmentBridge?.()?.getCurrentQuestion?.() ||
              activeFlow.currentQuestion,
          }
        : null

      const parsedIntent = parseVoiceIntent(sanitizedText, {
        currentPage: location.pathname,
        activeFlow: effectiveFlow,
      })

      // 2A. Emergency Indicator Check (Strict priority before everything)
      if (parsedIntent.intent === INTENTS.EMERGENCY) {
        stopSpeaking()
        setSafetyScreen(parsedIntent.safetyScreen)
        setAiResponse(null)
        setUncertainAdvisory(null)
        setActiveFlow(null)
        const emergencySpeech =
          'Your request mentions signs that may indicate an urgent medical emergency. Please call 112 immediately or seek emergency care.'
        speakText(emergencySpeech)
        return
      }

      // 2B. Cancellation intent
      if (parsedIntent.intent === INTENTS.CANCEL) {
        cancelActiveFlow()
        return
      }

      // 2C. Confirmation intent during active flow
      if (parsedIntent.intent === INTENTS.CONFIRM && activeFlow) {
        if (activeFlow.stage === 'saving') return
        setActiveFlow((prev) => ({ ...(prev || {}), stage: 'saving' }))

        if (activeFlow.type === 'symptom_assessment') {
          if (pageActionsRef.current?.saveAssessment) {
            try {
              const symName = activeFlow.symptomName || 'symptom'
              const res = await pageActionsRef.current.saveAssessment()
              if (res && res.success === false) {
                throw new Error(res.error || 'Could not save assessment record.')
              }
              setActiveFlow(null)
              const msg = `Your ${symName} assessment has been successfully saved to your records. What else can I help you with today?`
              setFlowSuccessMessage(msg)
              speakText(msg, () => {
                startListening()
              })
            } catch (err) {
              setActiveFlow((prev) => ({ ...(prev || {}), stage: 'confirming' }))
              const errMsg = err.message || 'Could not save assessment record. Please check your internet connection and try again.'
              setFlowErrorMessage(errMsg)
              speakText(errMsg)
            }
          } else {
            setActiveFlow((prev) => ({ ...(prev || {}), stage: 'confirming' }))
            const errMsg = 'The symptom assessment form is not currently open or ready to save. Please review your answers on screen.'
            setFlowErrorMessage(errMsg)
            speakText(errMsg)
          }
          return
        }

        if (activeFlow.type === 'medicine') {
          if (isSavingMedicineRef.current) return
          isSavingMedicineRef.current = true
          setActiveFlow((prev) => ({ ...(prev || {}), stage: 'saving' }))

          try {
            let res = null
            if (pageActionsRef.current?.saveMedicine) {
              res = await pageActionsRef.current.saveMedicine(activeFlow.data)
            } else {
              res = await saveConfirmedMedicine(activeFlow.data)
            }

            if (res && res.success) {
              const name = activeFlow.data?.name || res.data?.name || 'medicine'
              setActiveFlow(null)
              const msg = `Successfully saved ${name} to your medicines list. What else can I help you with today?`
              setFlowSuccessMessage(msg)
              speakText(msg, () => {
                startListening()
              })
            } else {
              setActiveFlow((prev) => ({ ...(prev || {}), stage: 'confirming' }))
              const err = (res?.error || 'Could not save medicine record.') + ' You can say yes to try saving again, or cancel.'
              setFlowErrorMessage(err)
              speakText(err)
            }
          } catch (err) {
            setActiveFlow((prev) => ({ ...(prev || {}), stage: 'confirming' }))
            const errMsg = (err.message || 'Could not save medicine record.') + ' You can say yes to try saving again, or cancel.'
            setFlowErrorMessage(errMsg)
            speakText(errMsg)
          } finally {
            isSavingMedicineRef.current = false
          }
          return
        } else if (activeFlow.type === 'symptom') {
          if (pageActionsRef.current?.saveSymptom) {
            try {
              const res = await pageActionsRef.current.saveSymptom(activeFlow.data)
              if (res && res.success) {
                const name = activeFlow.data?.symptom_name || res.data?.symptom_name || 'symptom'
                setActiveFlow(null)
                const msg = `Successfully recorded ${name} in your symptoms history. What else can I help you with today?`
                setFlowSuccessMessage(msg)
                speakText(msg, () => {
                  startListening()
                })
              } else {
                const err = res?.error || 'Could not save symptom.'
                setFlowErrorMessage(err)
                speakText(err)
              }
            } catch (err) {
              await saveConfirmedSymptom(activeFlow.data)
            }
          } else {
            await saveConfirmedSymptom(activeFlow.data)
          }
        } else if (activeFlow.type === 'profile') {
          if (pageActionsRef.current?.saveProfile) {
            try {
              const res = await pageActionsRef.current.saveProfile(activeFlow.data)
              if (res && res.success) {
                if (activeFlow.data?.full_name) {
                  setUserDisplayName(activeFlow.data.full_name)
                }
                setActiveFlow(null)
                const msg = 'Your profile has been successfully updated. What else can I help you with today?'
                setFlowSuccessMessage(msg)
                speakText(msg, () => {
                  startListening()
                })
              } else {
                const err = res?.error || 'Could not save profile.'
                setFlowErrorMessage(err)
                speakText(err)
              }
            } catch (err) {
              const errMsg = err.message || 'Could not save profile.'
              setFlowErrorMessage(errMsg)
              speakText(errMsg)
            }
          } else {
            try {
              const {
                data: { session },
              } = await supabase.auth.getSession()
              if (!session?.user?.id) throw new Error('Session expired. Please log in again.')
              const { error: saveErr } = await saveUserProfile(session.user.id, activeFlow.data)
              if (saveErr) throw saveErr
              if (activeFlow.data?.full_name) {
                setUserDisplayName(activeFlow.data.full_name)
              }
              setActiveFlow(null)
              const msg = 'Your profile has been successfully updated. What else can I help you with today?'
              setFlowSuccessMessage(msg)
              speakText(msg, () => {
                startListening()
              })
            } catch (err) {
              const errMsg = err.message || 'Could not save profile.'
              setFlowErrorMessage(errMsg)
              speakText(errMsg)
            }
          }
        } else if (activeFlow.type === 'reminder') {
          if (pageActionsRef.current?.saveSchedule) {
            try {
              const res = await pageActionsRef.current.saveSchedule(activeFlow.data)
              if (res && res.success) {
                const med = activeFlow.data?.medication_name || 'your medicine'
                const time = activeFlow.data?.reminder_time || '8:00 AM'
                setActiveFlow(null)
                const msg = `Successfully saved your daily reminder for ${med} at ${time}. What else can I help you with today?`
                setFlowSuccessMessage(msg)
                speakText(msg, () => {
                  startListening()
                })
              } else {
                const err = res?.error || 'Could not save reminder schedule.'
                setFlowErrorMessage(err)
                speakText(err)
              }
            } catch (err) {
              const errMsg = err.message || 'Could not save reminder schedule.'
              setFlowErrorMessage(errMsg)
              speakText(errMsg)
            }
          }
        }
        return
      }

      // 2D. Page Help / Explanation of Current Page ("What can I do here?")
      if (parsedIntent.intent === INTENTS.PAGE_HELP) {
        const guidance =
          parsedIntent.pageGuidance || getPageGuidance(location.pathname)
        setPageGuidance(guidance)
        setAiResponse(null)
        setActiveFlow(null)
        const speechGuidance =
          guidance?.spokenGuidance || guidance?.overview || `This is the ${guidance?.title || 'current'} page.`
        speakText(speechGuidance)
        return
      }

      // 2E. Navigation Intent
      if (parsedIntent.intent === INTENTS.NAVIGATE && parsedIntent.targetRoute) {
        const target = parsedIntent.targetRoute
        setAiResponse(null)
        setActiveFlow(null)

        const tabMatch = target.match(/tab=([a-z]+)/)
        if (tabMatch && pageActionsRef.current?.switchTab) {
          pageActionsRef.current.switchTab(tabMatch[1])
        }

        const isSame = location.pathname === target || (location.pathname + location.search) === target
        if (isSame) {
          const guidance = getPageGuidance(target)
          const notice =
            parsedIntent.spokenMessage ||
            guidance?.spokenGuidance ||
            `You are already on the ${guidance?.title || 'requested'} page.`
          setNavigationNotice(notice)
          setPageGuidance(guidance)
          speakText(notice)
        } else {
          navigate(target)
          const guidance = getPageGuidance(target)
          const notice =
            parsedIntent.spokenMessage ||
            guidance?.destinationIntro ||
            guidance?.spokenGuidance ||
            `Navigated to ${guidance?.title || target}.`
          setNavigationNotice(notice)
          setPageGuidance(guidance)
          speakText(notice)
        }
        return
      }

      // 2E-0a. Go Back Navigation Intent
      if (parsedIntent.intent === INTENTS.GO_BACK) {
        setAiResponse(null)
        setActiveFlow(null)
        navigate(-1)
        const msg = 'Going back to the previous page.'
        setNavigationNotice(msg)
        speakText(msg)
        return
      }

      // 2E-0b. Upload Report Intent
      if (parsedIntent.intent === INTENTS.UPLOAD_REPORT) {
        setAiResponse(null)
        setActiveFlow(null)

        if (location.pathname !== '/reports') {
          navigate('/reports')
          pendingPageActionRef.current = {
            type: 'upload_report',
          }
        } else {
          if (pageActionsRef.current?.openUploadReport) {
            pageActionsRef.current.openUploadReport()
          }
        }

        const msg = "I've opened the report upload form. Please click to select your PDF or image report file, and then click Upload."
        setNavigationNotice(msg)
        speakText(msg, () => {
          startListening()
        })
        return
      }

      // 2E-1. Dose Status Filter Intent
      if (parsedIntent.intent === INTENTS.FILTER_DOSES) {
        setAiResponse(null)
        setActiveFlow(null)
        const filter = parsedIntent.filter || 'all'

        let result = null
        if (location.pathname !== '/medicines') {
          navigate('/medicines?tab=doses')
          pendingPageActionRef.current = {
            type: 'filter_doses',
            filter,
          }
        } else {
          if (pageActionsRef.current?.switchTab) {
            pageActionsRef.current.switchTab('doses')
          }
          if (pageActionsRef.current?.filterDoses) {
            result = pageActionsRef.current.filterDoses(filter)
          }
        }

        const labelMap = {
          taken: 'marked as taken',
          not_taken: 'marked as not taken',
          unconfirmed: 'unconfirmed',
          all: 'scheduled for today',
        }
        const filterLabel = labelMap[filter] || 'scheduled'

        let msg = "Showing today's scheduled doses."
        if (result && result.count === 0) {
          msg = `No doses are currently ${filterLabel}. Showing the empty list on screen.`
        } else if (result && result.count > 0) {
          msg = `Showing ${result.count} dose${result.count === 1 ? '' : 's'} ${filterLabel}.`
        } else {
          if (filter === 'taken') msg = 'Showing doses marked as taken.'
          else if (filter === 'not_taken') msg = 'Showing medicines and doses marked as not taken.'
          else if (filter === 'unconfirmed') msg = 'Showing unconfirmed doses.'
        }

        setNavigationNotice(msg)
        speakText(msg, () => {
          startListening()
        })
        return
      }

      // 2E-2. Understand Report Intent
      if (parsedIntent.intent === INTENTS.UNDERSTAND_REPORT) {
        setAiResponse(null)
        setActiveFlow(null)

        if (location.pathname !== '/reports') {
          navigate('/reports')
          pendingPageActionRef.current = {
            type: 'understand_report',
            target: parsedIntent.target,
            query: parsedIntent.query,
          }
          const spokenNotice = parsedIntent.target?.type === 'latest'
            ? 'Opening your reports to understand the latest report.'
            : parsedIntent.target?.type === 'index'
            ? `Opening your reports to understand report number ${parsedIntent.target.index + 1}.`
            : "Opening your reports page to understand the requested report."
          setNavigationNotice(spokenNotice)
          speakText(spokenNotice)
          return
        }

        if (pageActionsRef.current?.understandReport) {
          if (pageActionsRef.current.isLoading?.()) {
            const msg = 'Your reports are currently loading. Please wait a moment.'
            speakText(msg, () => startListening())
            return
          }
          if (pageActionsRef.current.isUploading?.()) {
            const msg = 'A report is currently uploading. Please wait until the upload finishes.'
            speakText(msg, () => startListening())
            return
          }

          const res = pageActionsRef.current.understandReport(parsedIntent.target || parsedIntent.query)
          if (res && res.success && res.report) {
            const msg = `Analyzing ${res.report.title}. I am preparing the explanation for you.`
            setNavigationNotice(msg)
            speakText(msg, () => startListening())
            return
          }

          const list = pageActionsRef.current.getReports?.() || []
          if (list.length === 0) {
            const msg = 'You do not have any uploaded reports yet. You can upload a report using the Upload button on this page.'
            speakText(msg, () => startListening())
            return
          }

          const titles = list.slice(0, 3).map((r) => r.title).join(', ')
          const msg = `You have multiple reports, including ${titles}. Which report would you like me to understand? You can say the first report, second report, or the name of the report.`
          speakText(msg, () => startListening())
          return
        }
      }

      // 2E-3. View Report Intent
      if (parsedIntent.intent === INTENTS.VIEW_REPORT) {
        setAiResponse(null)
        setActiveFlow(null)

        if (location.pathname !== '/reports') {
          navigate('/reports')
          pendingPageActionRef.current = {
            type: 'view_report',
            target: parsedIntent.target,
            query: parsedIntent.query,
          }
          const spokenNotice = parsedIntent.target?.type === 'latest'
            ? 'Opening your reports to view the latest report.'
            : parsedIntent.target?.type === 'index'
            ? `Opening your reports to view report number ${parsedIntent.target.index + 1}.`
            : "Opening your reports page to view the requested report."
          setNavigationNotice(spokenNotice)
          speakText(spokenNotice)
          return
        }

        if (pageActionsRef.current?.viewReport) {
          if (pageActionsRef.current.isLoading?.()) {
            const msg = 'Your reports are currently loading. Please wait a moment.'
            speakText(msg, () => startListening())
            return
          }
          if (pageActionsRef.current.isUploading?.()) {
            const msg = 'A report is currently uploading. Please wait until the upload finishes.'
            speakText(msg, () => startListening())
            return
          }

          const res = pageActionsRef.current.viewReport(parsedIntent.target || parsedIntent.query)
          if (res && res.success && res.report) {
            const msg = `Viewing ${res.report.title}.`
            setNavigationNotice(msg)
            speakText(msg, () => startListening())
            return
          }

          const list = pageActionsRef.current.getReports?.() || []
          if (list.length === 0) {
            const msg = 'You do not have any uploaded reports yet. You can upload a report using the Upload button on this page.'
            speakText(msg, () => startListening())
            return
          }

          const titles = list.slice(0, 3).map((r) => r.title).join(', ')
          const msg = `You have multiple reports, including ${titles}. Which report would you like to view? You can say the first report, second report, or the name of the report.`
          speakText(msg, () => startListening())
          return
        }
      }

      // 2F. Voice-Assisted Medicine Entry Intent
      if (parsedIntent.intent === INTENTS.ADD_MEDICINE) {
        setAiResponse(null)
        setPageGuidance(null)

        const isFormAlreadyOpen = Boolean(pageActionsRef.current?.isAddMedicineOpen?.())

        // Ensure user is on /medicines tab=medicines
        if (location.pathname !== '/medicines') {
          navigate('/medicines?tab=medicines')
          pendingPageActionRef.current = {
            type: 'add_medicine',
            slots: parsedIntent.slots || {},
          }
        } else {
          if (!isFormAlreadyOpen && pageActionsRef.current?.openAddMedicine) {
            pageActionsRef.current.openAddMedicine(parsedIntent.slots || {})
          } else if (pageActionsRef.current?.updateMedicineSlots) {
            pageActionsRef.current.updateMedicineSlots(parsedIntent.slots || {})
          }
        }

        if (pageActionsRef.current?.updateMedicineSlots && parsedIntent.slots) {
          pageActionsRef.current.updateMedicineSlots(parsedIntent.slots)
        }

        if (parsedIntent.requiresClarification) {
          setActiveFlow({
            type: 'medicine',
            stage: 'collecting',
            currentField: parsedIntent.currentField,
            data: parsedIntent.slots || {},
            prompt: parsedIntent.clarificationPrompt,
          })
          speakText(parsedIntent.clarificationPrompt, () => {
            startListening()
          })
          return
        }

        // Ready for confirmation readback
        setActiveFlow({
          type: 'medicine',
          stage: 'confirming',
          data: parsedIntent.slots,
          readback: parsedIntent.readback,
        })
        speakText(parsedIntent.readback, () => {
          startListening()
        })
        return
      }

      // 2G. Voice-Assisted Symptom Recording Intent
      if (parsedIntent.intent === INTENTS.RECORD_SYMPTOM) {
        setAiResponse(null)
        setPageGuidance(null)

        // Ensure user is on /symptoms
        if (location.pathname !== '/symptoms') {
          navigate('/symptoms')
          pendingPageActionRef.current = {
            type: 'record_symptom',
            slots: parsedIntent.slots || {},
          }
        } else {
          if (pageActionsRef.current?.openRecordSymptom) {
            pageActionsRef.current.openRecordSymptom(parsedIntent.slots || {})
          } else if (pageActionsRef.current?.updateSymptomSlots) {
            pageActionsRef.current.updateSymptomSlots(parsedIntent.slots || {})
          }
        }

        if (pageActionsRef.current?.updateSymptomSlots && parsedIntent.slots) {
          pageActionsRef.current.updateSymptomSlots(parsedIntent.slots)
        }

        if (parsedIntent.requiresClarification) {
          setActiveFlow({
            type: 'symptom',
            stage: 'collecting',
            data: parsedIntent.slots || {},
            prompt: parsedIntent.clarificationPrompt,
          })
          speakText(parsedIntent.clarificationPrompt, () => {
            startListening()
          })
          return
        }

        // Ready for confirmation readback
        setActiveFlow({
          type: 'symptom',
          stage: 'confirming',
          data: parsedIntent.slots,
          readback: parsedIntent.readback,
        })
        speakText(parsedIntent.readback, () => {
          startListening()
        })
        return
      }

      // 2H. Voice-Guided Clinical Symptom Assessment
      if (parsedIntent.intent === INTENTS.START_SYMPTOM_ASSESSMENT) {
        setAiResponse(null)
        setPageGuidance(null)

        if (parsedIntent.isCustom || parsedIntent.symptomId === 'something_else') {
          const customText = (parsedIntent.customSymptom || parsedIntent.customSymptomText || '').trim()
          const customOptions = {
            symptomId: 'something_else',
            customSymptom: customText,
            symptom_name: customText,
            isCustom: true,
          }

          if (location.pathname !== '/symptoms') {
            navigate('/symptoms')
            pendingPageActionRef.current = {
              type: 'start_symptom_assessment',
              options: customOptions,
            }
          } else {
            if (pageActionsRef.current?.openAssessment) {
              pageActionsRef.current.openAssessment(customOptions)
            } else if (pageActionsRef.current?.selectSymptom && customText) {
              pageActionsRef.current.selectSymptom('something_else', customText)
            }
          }

          if (customText) {
            const def = {
              id: 'something_else',
              name: customText,
              category: 'General',
              description: 'Custom symptom assessment',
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
            const firstQ = def.questions[0]
            setActiveFlow({
              type: 'symptom_assessment',
              stage: 'answering_question',
              symptomId: 'something_else',
              symptomName: customText,
              isCustom: true,
              customSymptom: customText,
              symptomDef: def,
              currentQuestion: firstQ,
              questionIndex: 0,
              totalQuestions: def.questions.length,
            })

            const intro = `I've opened the symptom assessment for ${customText}. I'll ask you a few questions, one at a time. Tell me your answer, and you can ask me to repeat or explain any question. ${formatQuestionSpeech(firstQ, customText)}`
            speakText(intro, () => {
              startListening()
            })
            return
          }

          setActiveFlow({
            type: 'symptom_assessment',
            stage: 'select_symptom',
            customSymptom: '',
          })

          const msg = "I've opened Something else so you can describe your symptom. What symptom are you experiencing?"
          setNavigationNotice(msg)
          speakText(msg, () => {
            startListening()
          })
          return
        }

        const assessmentOptions = parsedIntent.symptomId ? { symptomId: parsedIntent.symptomId } : {}

        if (location.pathname !== '/symptoms') {
          navigate('/symptoms')
          pendingPageActionRef.current = {
            type: 'start_symptom_assessment',
            options: assessmentOptions,
          }
        } else {
          if (pageActionsRef.current?.openAssessment) {
            pageActionsRef.current.openAssessment(assessmentOptions)
          }
        }

        if (parsedIntent.symptomId) {
          const def = getSymptomDefinition(parsedIntent.symptomId)
          const firstQ = def?.questions?.[0]
          setActiveFlow({
            type: 'symptom_assessment',
            stage: 'answering_question',
            symptomId: def.id,
            symptomName: def.name,
            symptomDef: def,
            currentQuestion: firstQ,
            questionIndex: 0,
            totalQuestions: def.questions?.length,
          })

          const intro = `I've opened the symptom assessment for ${def.name}. I'll ask you a few questions, one at a time. Tell me your answer, and you can ask me to repeat or explain any question. ${formatQuestionSpeech(firstQ, def.name)}`
          speakText(intro, () => {
            startListening()
          })
          return
        }

        // Ambiguous or general symptom request
        setActiveFlow({
          type: 'symptom_assessment',
          stage: 'select_symptom',
        })

        const prompt =
          parsedIntent.clarificationPrompt ||
          "I've opened the symptom assessment. Which symptom or body area are you experiencing? For example, leg pain, back pain, fever, or cough."
        speakText(prompt, () => {
          startListening()
        })
        return
      }

      // 2I. Clinical Symptom Assessment Question Step & Controls
      if (parsedIntent.intent === INTENTS.SYMPTOM_ASSESSMENT_STEP) {
        if (parsedIntent.controlAction) {
          isSubmittingRef.current = false
          setIsSubmitting(false)
          hasSubmittedRef.current = false
          const action = parsedIntent.controlAction
          if (action === 'repeat') {
            const speech = formatQuestionSpeech(
              activeFlow?.currentQuestion,
              activeFlow?.symptomName
            )
            speakText(speech, () => startListening())
            return
          }
          if (action === 'explain') {
            const subtitle =
              activeFlow?.currentQuestion?.subtitle ||
              'Please choose the option that best describes how you feel right now.'
            speakText(subtitle, () => startListening())
            return
          }
          if (action === 'previous') {
            let prevResult = null
            if (pageActionsRef.current?.previousAssessmentQuestion) {
              prevResult = pageActionsRef.current.previousAssessmentQuestion()
            }
            if (prevResult && prevResult.previousQuestion) {
              const prevQ = prevResult.previousQuestion
              setActiveFlow({
                ...activeFlow,
                currentQuestion: prevQ,
                questionIndex: prevResult.index,
                totalQuestions: prevResult.total || activeFlow?.totalQuestions,
              })
              const speech = `Previous question: ${formatQuestionSpeech(
                prevQ,
                activeFlow?.symptomName
              )}`
              speakText(speech, () => startListening())
              return
            }
            const currIdx = activeFlow?.questionIndex || 0
            const prevIdx = Math.max(0, currIdx - 1)
            const prevQ = activeFlow?.symptomDef?.questions?.[prevIdx]
            setActiveFlow({
              ...activeFlow,
              currentQuestion: prevQ,
              questionIndex: prevIdx,
            })
            const speech = `Previous question: ${formatQuestionSpeech(
              prevQ,
              activeFlow?.symptomName
            )}`
            speakText(speech, () => startListening())
            return
          }
          if (action === 'change') {
            const speech = `Let's try that question again. ${formatQuestionSpeech(
              activeFlow?.currentQuestion,
              activeFlow?.symptomName
            )}`
            speakText(speech, () => startListening())
            return
          }
        }

        if (parsedIntent.error) {
          isSubmittingRef.current = false
          setIsSubmitting(false)
          hasSubmittedRef.current = false
          speakText(parsedIntent.error, () => startListening())
          return
        }

        if (parsedIntent.answerValue !== undefined) {
          isSubmittingRef.current = false
          setIsSubmitting(false)
          hasSubmittedRef.current = false

          let stepResult = null
          if (pageActionsRef.current?.answerAssessmentQuestion) {
            stepResult = pageActionsRef.current.answerAssessmentQuestion(
              parsedIntent.answerValue
            )
          }

          if (stepResult) {
            if (stepResult.isComplete) {
              const bridge = pageActionsRef.current?.getAssessmentBridge?.()
              const safetyResult = bridge?.safetyResult || { state: 'Normal' }
              speakAssessmentReview(
                activeFlowRef.current?.symptomName || activeFlow?.symptomName,
                safetyResult
              )
              return
            } else if (stepResult.nextQuestion) {
              const nextQ = stepResult.nextQuestion
              speakSymptomQuestion(
                nextQ,
                activeFlowRef.current?.symptomName || activeFlow?.symptomName,
                stepResult.index,
                stepResult.total || activeFlowRef.current?.totalQuestions || activeFlow?.totalQuestions
              )
              return
            }
          }

          const currIdx = activeFlowRef.current?.questionIndex || activeFlow?.questionIndex || 0
          const nextIdx = currIdx + 1
          const questions = activeFlowRef.current?.symptomDef?.questions || activeFlow?.symptomDef?.questions || []

          if (nextIdx < questions.length) {
            const nextQ = questions[nextIdx]
            speakSymptomQuestion(
              nextQ,
              activeFlowRef.current?.symptomName || activeFlow?.symptomName,
              nextIdx,
              questions.length
            )
            return
          }

          // Last question completed -> proceed to Review & Safety
          const bridge = pageActionsRef.current?.getAssessmentBridge?.()
          const safetyResult = bridge?.safetyResult || { state: 'Normal' }
          speakAssessmentReview(
            activeFlowRef.current?.symptomName || activeFlow?.symptomName,
            safetyResult
          )
          return
        }
      }

      // 2J. Voice-Assisted Profile Updates
      if (parsedIntent.intent === INTENTS.UPDATE_PROFILE) {
        setAiResponse(null)
        setPageGuidance(null)

        if (location.pathname !== '/profile') {
          navigate('/profile')
          pendingPageActionRef.current = {
            type: 'update_profile',
            slots: parsedIntent.slots || {},
          }
        } else {
          if (pageActionsRef.current?.openEditProfile) {
            pageActionsRef.current.openEditProfile()
          }
          if (pageActionsRef.current?.updateProfileFields && parsedIntent.slots) {
            pageActionsRef.current.updateProfileFields(parsedIntent.slots)
          }
        }

        if (pageActionsRef.current?.updateProfileFields && parsedIntent.slots) {
          pageActionsRef.current.updateProfileFields(parsedIntent.slots)
        }

        setActiveFlow({
          type: 'profile',
          stage: 'confirming',
          data: parsedIntent.slots || {},
          readback: parsedIntent.readback,
        })
        speakText(parsedIntent.readback, () => startListening())
        return
      }

      // 2K. Voice-Assisted Medication Reminder / Schedule
      if (parsedIntent.intent === INTENTS.ADD_REMINDER) {
        setAiResponse(null)
        setPageGuidance(null)

        if (location.pathname !== '/medicines') {
          navigate('/medicines?tab=schedules')
          pendingPageActionRef.current = {
            type: 'add_schedule',
            slots: parsedIntent.slots || {},
          }
        } else {
          if (pageActionsRef.current?.openAddSchedule) {
            pageActionsRef.current.openAddSchedule(parsedIntent.slots || {})
          }
        }

        if (parsedIntent.requiresClarification) {
          setActiveFlow({
            type: 'reminder',
            stage: 'collecting',
            data: parsedIntent.slots || {},
            prompt: parsedIntent.clarificationPrompt,
          })
          speakText(parsedIntent.clarificationPrompt, () => startListening())
          return
        }

        setActiveFlow({
          type: 'reminder',
          stage: 'confirming',
          data: parsedIntent.slots,
          readback: parsedIntent.readback,
        })
        speakText(parsedIntent.readback, () => startListening())
        return
      }

      // 2L. General Health Educational Inquiry -> Invoke AI Edge Function
      const validation = validateQuestionLength(sanitizedText)
      if (!validation.isValid) {
        setSubmitError(validation.error)
        speakText("Could you please tell me a bit more about what you'd like to know?")
        return
      }
      setIsSubmitting(true)
      isSubmittingRef.current = true
      setAiResponse(null)
      setSafetyScreen(null)
      setUncertainAdvisory(null)
      setPageGuidance(null)
      setActiveFlow(null)

      try {
        const { data, error } = await supabase.functions.invoke(
          'voice-assistant',
          {
            body: { question: sanitizedText },
          }
        )

        if (error) {
          const errMsg =
            error.message ||
            'Could not get an answer from the assistant. Please try again.'
          setSubmitError(errMsg)
          speakText(errMsg)
          return
        }

        if (data?.isEmergency) {
          stopSpeaking()
          const emergencyData = data.emergency || {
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
          setSafetyScreen(emergencyData)
          speakText(
            'Your question mentions symptoms that may indicate an urgent medical emergency. Please call 112 immediately.'
          )
          return
        }

        if (data?.isUncertain || data?.classification === 'uncertain') {
          stopSpeaking()
          const uncertainData = data.uncertain || {
            title: 'Clinical evaluation recommended',
            message:
              'HealBuddy could not safely assess your symptoms from the description provided.',
            guidance:
              'If your symptoms are severe or worsening, please seek urgent medical assessment right away.',
            emergencyContact: {
              number: '112',
              description: 'Emergency Response Support System (112 in India)',
            },
          }
          setUncertainAdvisory(uncertainData)
          speakText(uncertainData.message)
          return
        }

        if (!data?.success || !data?.response) {
          const errMsg =
            data?.error ||
            'The assistant could not complete your request. Please try again.'
          setSubmitError(errMsg)
          speakText(errMsg)
          return
        }

        const parsed = parseAssistantResponse(data)
        if (!parsed) {
          const errMsg =
            'Received an unformatted response from the assistant. Please try again.'
          setSubmitError(errMsg)
          speakText(errMsg)
          return
        }

        setAiResponse(parsed)
        // Automatically speak the health answer aloud
        if (parsed.answer) {
          speakText(parsed.answer)
        }
      } catch {
        const errMsg =
          'A network connection error occurred while consulting the assistant. Please try again.'
        setSubmitError(errMsg)
        speakText(errMsg)
      } finally {
        isSubmittingRef.current = false
        setIsSubmitting(false)
      }
    },
    [
      activeFlow,
      cancelActiveFlow,
      isListening,
      location.pathname,
      navigate,
      questionText,
      saveConfirmedMedicine,
      saveConfirmedSymptom,
      speakText,
      stopListening,
      stopSpeaking,
    ]
  )

  // Keep handleUserQueryRef synced
  useEffect(() => {
    handleUserQueryRef.current = handleUserQuery
  }, [handleUserQuery])

  // Open assistant: automatically begins listening on patient tap, speaking greeting on activation
  const openAssistant = useCallback(
    (options = { autoListen: true, greet: true }) => {
      isExplicitlyStoppedRef.current = false
      hasFatalErrorRef.current = false
      isOpenRef.current = true
      setIsOpen(true)
      const shouldGreet = !hasGreetedRef.current && options?.greet !== false

      if (shouldGreet) {
        hasGreetedRef.current = true
        const greeting = formatGreeting(userDisplayNameRef.current || userDisplayName)
        setGreetingMessage(greeting)
        if (isTtsSupported) {
          speakText(greeting, () => {
            if (options?.autoListen !== false) {
              startListening()
            }
          })
        } else {
          if (options?.autoListen !== false) {
            startListening()
          }
        }
      } else {
        if (options?.autoListen !== false) {
          startListening()
        }
      }
    },
    [isTtsSupported, speakText, startListening, userDisplayName]
  )

  // Close assistant and cancel all audio & listening
  const closeAssistant = useCallback(() => {
    isExplicitlyStoppedRef.current = true
    isOpenRef.current = false
    hasFatalErrorRef.current = false
    lastSpokenQuestionKeyRef.current = null
    setIsOpen(false)
    stopSpeaking()
    stopListening(true)
    setGreetingMessage(null)
  }, [stopListening, stopSpeaking])

  const contextValue = {
    isOpen,
    openAssistant,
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
    setActiveFlow,
    flowSuccessMessage,
    flowErrorMessage,
    saveConfirmedMedicine,
    saveConfirmedSymptom,
    cancelActiveFlow,
    isTtsSupported,
    isSpeaking,
    speakText,
    stopSpeaking,
    speakSymptomQuestion,
    speakAssessmentReview,
    resetSpokenQuestionKey,
    ttsError,
    clearQuestion,
    handleUserQuery,
    registerPageActions,
    greetingMessage,
    userDisplayName,
  }

  return (
    <VoiceAssistantContext.Provider value={contextValue}>
      {children}
    </VoiceAssistantContext.Provider>
  )
}

export function useVoiceAssistant() {
  const ctx = useContext(VoiceAssistantContext)
  if (!ctx) {
    throw new Error(
      'useVoiceAssistant must be used within a VoiceAssistantProvider'
    )
  }
  return ctx
}
