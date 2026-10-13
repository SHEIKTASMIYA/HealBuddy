import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import {
  parseVoiceIntent,
  INTENTS,
} from '../src/lib/voiceAssistantActionLogic.js'
import {
  formatQuestionSpeech,
  formatAssessmentReviewSpeech,
  matchAnswerToQuestion,
} from '../src/lib/voiceSymptomAssessmentLogic.js'
import { getSymptomDefinition } from '../src/data/symptomDefinitions.js'

describe('Symptoms Page Voice Cycle & Resilience Suite', () => {
  // Helper simulator mirroring VoiceAssistantContext and SymptomAssessmentModal state
  function createSymptomVoiceSession() {
    let isOpen = true
    let isExplicitlyStopped = false
    let isListening = false
    let isSpeaking = false
    let isSpeakingPending = false
    let isSubmitting = false
    let hasSubmitted = false
    let activeUtterance = null
    let lastSpokenQuestionKey = null
    let activeFlow = null
    let currentQuestionIndex = 0
    const spokenUtterances = []
    const eventLog = []

    const symptomDef = getSymptomDefinition('leg_pain') || {
      id: 'leg_pain',
      name: 'Leg pain',
      questions: [
        {
          id: 'affected_side',
          question: 'Which side is affected?',
          type: 'single',
          options: ['Left leg', 'Right leg', 'Both legs', 'Not sure'],
        },
        {
          id: 'severity',
          question: 'How severe is the pain on a scale from 1 to 10?',
          type: 'scale',
          min: 1,
          max: 10,
        },
        {
          id: 'started_at',
          question: 'When did the pain start?',
          type: 'single',
          options: ['Today', '1–3 days ago', '4–7 days ago', 'Not sure'],
        },
      ],
    }

    const answers = {}

    function startListening() {
      if (isExplicitlyStopped || !isOpen) return
      isListening = true
      isSpeaking = false
      isSpeakingPending = false
      isSubmitting = false
      hasSubmitted = false
      eventLog.push({ type: 'start_listening' })
    }

    function stopListening(isExplicitUserStop = false) {
      isListening = false
      if (isExplicitUserStop) {
        isExplicitlyStopped = true
        eventLog.push({ type: 'explicit_stop' })
      } else {
        eventLog.push({ type: 'stop_listening' })
      }
    }

    function stopSpeaking() {
      isSpeaking = false
      isSpeakingPending = false
      activeUtterance = null
      eventLog.push({ type: 'stop_speaking' })
    }

    function speakText(text, onEnd) {
      stopSpeaking()
      isSpeaking = true
      isSpeakingPending = true
      isListening = false
      const utterance = { text, id: Date.now() + Math.random(), onEnd }
      activeUtterance = utterance
      spokenUtterances.push(text)
      eventLog.push({ type: 'speak_text', text })

      function finishSpeaking() {
        if (activeUtterance !== utterance) return
        isSpeaking = false
        isSpeakingPending = false
        activeUtterance = null
        eventLog.push({ type: 'tts_ended', text })
        if (typeof onEnd === 'function') {
          onEnd()
        } else if (!isExplicitlyStopped && isOpen) {
          startListening()
        }
      }

      function cancelSpeaking() {
        if (activeUtterance !== utterance) {
          // Cancelled old utterance while another utterance is active: MUST NOT restart listening!
          eventLog.push({ type: 'tts_ignored_old_cancel', text })
          return
        }
        isSpeaking = false
        isSpeakingPending = false
        activeUtterance = null
        eventLog.push({ type: 'tts_canceled', text })
        if (!isExplicitlyStopped && isOpen && !isSpeakingPending) {
          startListening()
        }
      }

      return { finishSpeaking, cancelSpeaking, utterance }
    }

    function speakSymptomQuestion(question, symptomName = '', qIndex = 0, total = 0) {
      if (!question || !isOpen || isExplicitlyStopped) return null

      const questionKey = `q_${question.id || qIndex}_${qIndex}`
      if (lastSpokenQuestionKey === questionKey) {
        eventLog.push({ type: 'dedup_skipped_question', questionKey })
        return null
      }
      lastSpokenQuestionKey = questionKey

      activeFlow = {
        type: 'symptom_assessment',
        stage: 'answering_question',
        symptomName: symptomName || 'Leg pain',
        currentQuestion: question,
        questionIndex: qIndex,
        totalQuestions: total,
      }

      const speech = formatQuestionSpeech(question, symptomName || 'Leg pain')
      return speakText(speech, () => {
        if (isOpen && !isExplicitlyStopped && !isSpeaking && !isSpeakingPending) {
          startListening()
        }
      })
    }

    function answerAssessmentQuestion(spokenText) {
      hasSubmitted = true
      isSubmitting = true
      isListening = false

      const currentQ = symptomDef.questions[currentQuestionIndex]
      const matchResult = matchAnswerToQuestion(spokenText, currentQ)

      // Submission state resets after local action
      isSubmitting = false
      hasSubmitted = false

      if (!matchResult.matched) {
        return {
          error: "I didn't quite catch that. Could you please repeat your answer?",
        }
      }

      answers[currentQ.id] = matchResult.value
      const nextIndex = currentQuestionIndex + 1

      if (nextIndex < symptomDef.questions.length) {
        currentQuestionIndex = nextIndex
        const nextQ = symptomDef.questions[nextIndex]
        const playback = speakSymptomQuestion(nextQ, symptomDef.name, nextIndex, symptomDef.questions.length)
        return {
          isComplete: false,
          nextQuestion: nextQ,
          index: nextIndex,
          total: symptomDef.questions.length,
          playback,
        }
      } else {
        activeFlow = {
          type: 'symptom_assessment',
          stage: 'confirming',
          symptomName: symptomDef.name,
        }
        const reviewPlayback = speakText(
          formatAssessmentReviewSpeech(symptomDef.name, { state: 'Normal' }),
          () => {
            if (isOpen && !isExplicitlyStopped) startListening()
          }
        )
        return {
          isComplete: true,
          total: symptomDef.questions.length,
          playback: reviewPlayback,
        }
      }
    }

    return {
      get isOpen() { return isOpen },
      get isListening() { return isListening },
      get isSpeaking() { return isSpeaking },
      get isSubmitting() { return isSubmitting },
      get spokenUtterances() { return spokenUtterances },
      get eventLog() { return eventLog },
      get currentQuestionIndex() { return currentQuestionIndex },
      get answers() { return answers },
      symptomDef,
      startListening,
      stopListening,
      speakText,
      speakSymptomQuestion,
      answerAssessmentQuestion,
    }
  }

  test('1. Each symptom assessment question is spoken once', () => {
    const session = createSymptomVoiceSession()
    const q0 = session.symptomDef.questions[0]

    const playback1 = session.speakSymptomQuestion(q0, session.symptomDef.name, 0, 3)
    assert.ok(playback1 !== null, 'First speech call should proceed')
    assert.equal(session.spokenUtterances.length, 1)

    // Re-render / effect re-run with same question
    const playback2 = session.speakSymptomQuestion(q0, session.symptomDef.name, 0, 3)
    assert.equal(playback2, null, 'Duplicate call with same question key must be skipped')
    assert.equal(session.spokenUtterances.length, 1, 'Question must be spoken only once')
  })

  test('2. Listening resumes after question speech completes', () => {
    const session = createSymptomVoiceSession()
    const q0 = session.symptomDef.questions[0]

    const playback = session.speakSymptomQuestion(q0, session.symptomDef.name, 0, 3)
    assert.equal(session.isSpeaking, true)
    assert.equal(session.isListening, false)

    // Speech finishes naturally
    playback.finishSpeaking()
    assert.equal(session.isSpeaking, false)
    assert.equal(session.isListening, true, 'Listening must resume automatically when TTS finishes')
  })

  test('3. A spoken answer advances to the next assessment question and speaks it once', () => {
    const session = createSymptomVoiceSession()
    const q0 = session.symptomDef.questions[0]

    // Start Question 0
    const p0 = session.speakSymptomQuestion(q0, session.symptomDef.name, 0, 3)
    p0.finishSpeaking()
    assert.equal(session.isListening, true)

    // User speaks answer to Question 0
    const stepResult = session.answerAssessmentQuestion('Left leg')
    assert.equal(stepResult.isComplete, false)
    assert.equal(stepResult.index, 1)
    assert.equal(session.answers.affected_side, 'Left leg')

    // Question 1 is speaking
    assert.equal(session.spokenUtterances.length, 2)
    assert.match(session.spokenUtterances[1], /Which areas are affected/)
  })

  test('4. Two consecutive question-and-answer cycles succeed without microphone clicks', () => {
    const session = createSymptomVoiceSession()

    // Question 0
    const p0 = session.speakSymptomQuestion(session.symptomDef.questions[0], session.symptomDef.name, 0, 3)
    p0.finishSpeaking()
    assert.equal(session.isListening, true, 'Listening active before Turn 1 answer')

    // Turn 1 Answer
    const r1 = session.answerAssessmentQuestion('Right leg')
    assert.equal(session.answers.affected_side, 'Right leg')
    assert.equal(session.isSpeaking, true)
    r1.playback.finishSpeaking()
    assert.equal(session.isListening, true, 'Listening active after Turn 1 speech without mic click')

    // Turn 2 Answer
    const r2 = session.answerAssessmentQuestion('knee and calf')
    assert.deepEqual(session.answers.affected_areas, ['Knee', 'Calf'])
    assert.equal(session.isSpeaking, true)
    r2.playback.finishSpeaking()
    assert.equal(session.isListening, true, 'Listening active after Turn 2 speech without mic click')

    assert.equal(session.spokenUtterances.length, 3)
    assert.equal(session.answers.affected_side, 'Right leg')
    assert.deepEqual(session.answers.affected_areas, ['Knee', 'Calf'])
  })

  test('5. Cancelled speech does not restart recognition prematurely while another utterance is speaking', () => {
    const session = createSymptomVoiceSession()

    // Utterance 1 starts
    const p1 = session.speakText('Question one is being spoken now.')
    assert.equal(session.isSpeaking, true)

    // Utterance 2 supersedes Utterance 1
    const p2 = session.speakText('Question two supersedes question one.')
    assert.equal(session.isSpeaking, true)

    // Old Utterance 1 triggers cancellation callback
    p1.cancelSpeaking()
    // It must NOT set isListening to true while Utterance 2 is still speaking!
    assert.equal(session.isSpeaking, true, 'Session must remain in speaking state for Utterance 2')
    assert.equal(session.isListening, false, 'Recognition must NOT start prematurely during Utterance 2')

    // Utterance 2 finishes
    p2.finishSpeaking()
    assert.equal(session.isSpeaking, false)
    assert.equal(session.isListening, true, 'Recognition starts only after the active utterance finishes')
  })

  test('6. Recognition and submission state cleanly recovers after local symptom actions', () => {
    const session = createSymptomVoiceSession()
    const q0 = session.symptomDef.questions[0]
    session.speakSymptomQuestion(q0, session.symptomDef.name, 0, 3).finishSpeaking()

    // When an answer is processed
    session.answerAssessmentQuestion('both')
    assert.equal(session.isSubmitting, false, 'isSubmitting must be reset after local action')

    // Even if an invalid answer was spoken
    const invalidResult = session.answerAssessmentQuestion('gibberish answer')
    assert.ok(invalidResult.error)
    assert.equal(session.isSubmitting, false, 'isSubmitting must be reset even on unparseable answer')
  })

  test('7. Explicit Stop prevents listening from restarting automatically', () => {
    const session = createSymptomVoiceSession()
    const q0 = session.symptomDef.questions[0]
    const p = session.speakSymptomQuestion(q0, session.symptomDef.name, 0, 3)

    // User explicitly stops the assistant during question speech
    session.stopListening(true)
    p.finishSpeaking()

    assert.equal(session.isListening, false, 'Listening must NOT restart after explicit Stop')
  })

  test('8. Existing voice navigation on other pages remains unaffected', () => {
    // Navigate to medicines
    const medIntent = parseVoiceIntent('Go to my medicines', { currentPage: '/symptoms' })
    assert.equal(medIntent.intent, INTENTS.NAVIGATE)
    assert.equal(medIntent.targetRoute, '/medicines')

    // Navigate to reports
    const repIntent = parseVoiceIntent('Show my lab reports', { currentPage: '/medicines' })
    assert.equal(repIntent.intent, INTENTS.NAVIGATE)
    assert.equal(repIntent.targetRoute, '/reports')

    // Navigate to profile
    const profIntent = parseVoiceIntent('Open my profile settings', { currentPage: '/dashboard' })
    assert.equal(profIntent.intent, INTENTS.NAVIGATE)
    assert.equal(profIntent.targetRoute, '/profile')

    // Medicine dose filter
    const doseFilterIntent = parseVoiceIntent('Show missed doses', { currentPage: '/medicines' })
    assert.equal(doseFilterIntent.intent, INTENTS.FILTER_DOSES)
    assert.equal(doseFilterIntent.filter, 'not_taken')
  })
})
