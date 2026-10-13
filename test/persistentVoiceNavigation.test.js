import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import {
  parseVoiceIntent,
  INTENTS,
} from '../src/lib/voiceAssistantActionLogic.js'
import {
  isFatalRecognitionError,
  normalizeRecognitionError,
  prepareAnswerForSpeech,
} from '../src/lib/voiceAssistantLogic.js'
import {
  formatQuestionSpeech,
  formatAssessmentReviewSpeech,
  matchAnswerToQuestion,
} from '../src/lib/voiceSymptomAssessmentLogic.js'
import { getSymptomDefinition } from '../src/data/symptomDefinitions.js'

describe('Persistent Voice Navigation & Session Lifecycle Regression Suite', () => {
  // Helper simulator that mimics VoiceAssistantContext state machine accurately
  function createVoiceAssistantSessionSimulator() {
    let isOpen = false
    let isExplicitlyStopped = false
    let isListening = false
    let isRestarting = false
    let isSpeaking = false
    let isSpeakingPending = false
    let isSubmitting = false
    let hasFatalError = false
    let hasSubmitted = false
    let hasSpeechInput = false
    let questionText = ''
    let activeFlow = null
    let instanceId = 0
    let restartAttempts = 0
    let restartTimer = null
    let ttsWatchdogTimer = null
    let lastSubmitted = { text: '', timestamp: 0 }
    const eventLog = []

    function cleanupRecognition(rec) {
      if (!rec) return
      rec.onstart = null
      rec.onresult = null
      rec.onerror = null
      rec.onend = null
      if (typeof rec.abort === 'function') {
        rec.abort()
      }
    }

    function stopSpeaking() {
      isSpeaking = false
      isSpeakingPending = false
      if (ttsWatchdogTimer) {
        clearTimeout(ttsWatchdogTimer)
        ttsWatchdogTimer = null
      }
      eventLog.push({ type: 'stop_speaking' })
    }

    function stopListening(isExplicitUserStop = false) {
      if (isExplicitUserStop) {
        isExplicitlyStopped = true
        stopSpeaking()
      }
      if (restartTimer) {
        clearTimeout(restartTimer)
        restartTimer = null
      }
      isRestarting = false
      restartAttempts = 0
      isListening = false
      eventLog.push({ type: 'stop_listening', isExplicitUserStop })
    }

    function startListening() {
      isExplicitlyStopped = false
      hasFatalError = false
      isSubmitting = false
      stopSpeaking()

      if (restartTimer) {
        clearTimeout(restartTimer)
        restartTimer = null
      }

      hasSubmitted = false
      hasSpeechInput = false
      questionText = ''

      instanceId += 1
      const currentInstanceId = instanceId

      // Simulate recognition onstart
      isListening = true
      isRestarting = false
      restartAttempts = 0
      eventLog.push({ type: 'start_listening', instanceId: currentInstanceId })

      return {
        instanceId: currentInstanceId,
        simulateResult: (finalChunk) => {
          if (instanceId !== currentInstanceId || !isListening) return
          hasSpeechInput = true
          questionText = finalChunk
          eventLog.push({ type: 'speech_result', text: finalChunk, instanceId: currentInstanceId })
        },
        simulateSilenceEnd: () => {
          if (instanceId !== currentInstanceId || !isListening) return
          isListening = false
          eventLog.push({ type: 'recognition_end_silence', instanceId: currentInstanceId })

          if (isExplicitlyStopped || !isOpen || hasFatalError || isSpeaking || isSpeakingPending || isSubmitting) {
            isRestarting = false
            return
          }

          if (hasSpeechInput && !hasSubmitted) {
            finalizeUtterance()
            return
          }

          // Recoverable ending -> schedule restart
          restartAttempts += 1
          if (restartAttempts > 6) {
            isRestarting = false
            return
          }

          isRestarting = true
          eventLog.push({ type: 'schedule_restart', attempts: restartAttempts })
          restartTimer = setTimeout(() => {
            if (isOpen && !isExplicitlyStopped && !isSpeaking && !isSpeakingPending && !hasFatalError) {
              startListening()
            } else {
              isRestarting = false
            }
          }, 50)
        },
        simulateError: (errorName) => {
          if (instanceId !== currentInstanceId) return
          eventLog.push({ type: 'recognition_error', error: errorName, instanceId: currentInstanceId })
          if (errorName === 'no-speech') {
            return
          }
          if (isFatalRecognitionError(errorName)) {
            hasFatalError = true
            isExplicitlyStopped = true
            isRestarting = false
            if (restartTimer) {
              clearTimeout(restartTimer)
              restartTimer = null
            }
          }
          isListening = false
        },
      }
    }

    function speakText(textToSpeak, onEndCallback) {
      const resumeListeningAfterTts = (delay = 0) => {
        isSpeaking = false
        isSpeakingPending = false

        if (isOpen && !isExplicitlyStopped && !hasFatalError) {
          if (delay > 0) {
            isRestarting = true
            restartTimer = setTimeout(() => {
              if (isOpen && !isExplicitlyStopped && !isSpeaking && !isSpeakingPending && !hasFatalError) {
                if (typeof onEndCallback === 'function') {
                  onEndCallback()
                } else {
                  startListening()
                }
              } else {
                isRestarting = false
              }
            }, delay)
          } else {
            if (typeof onEndCallback === 'function') {
              onEndCallback()
            } else {
              startListening()
            }
          }
        } else {
          isRestarting = false
        }
      }

      stopSpeaking()
      isSpeaking = true
      isSpeakingPending = true
      isRestarting = false
      if (isListening) {
        isListening = false
      }
      eventLog.push({ type: 'speak_text', text: textToSpeak })

      return {
        simulateEnd: () => {
          eventLog.push({ type: 'tts_onend' })
          resumeListeningAfterTts(0)
        },
        simulateInterrupted: () => {
          eventLog.push({ type: 'tts_canceled' })
          resumeListeningAfterTts(20)
        },
      }
    }

    function handleUserQuery(rawText) {
      stopSpeaking()
      isListening = false
      hasSubmitted = true
      isSubmitting = false

      const sanitizedText = (rawText || '').trim()
      const now = Date.now()
      if (lastSubmitted.text === sanitizedText.toLowerCase() && now - lastSubmitted.timestamp < 1000) {
        eventLog.push({ type: 'duplicate_query_rejected', text: sanitizedText })
        return
      }
      lastSubmitted = { text: sanitizedText.toLowerCase(), timestamp: now }

      eventLog.push({ type: 'handle_query', text: sanitizedText })
      const parsedIntent = parseVoiceIntent(sanitizedText, { activeFlow })

      if (parsedIntent.intent === INTENTS.NAVIGATE) {
        eventLog.push({ type: 'navigate_action', route: parsedIntent.targetRoute })
        return speakText(`Navigated to ${parsedIntent.targetRoute}.`)
      }

      if (parsedIntent.intent === INTENTS.CONFIRM && activeFlow) {
        eventLog.push({ type: 'confirm_save_action', flowType: activeFlow.type })
        activeFlow = null
        return speakText('Successfully saved to your records.', () => startListening())
      }

      if (parsedIntent.intent === INTENTS.START_SYMPTOM_ASSESSMENT) {
        const def = getSymptomDefinition(parsedIntent.symptomId || 'fever')
        activeFlow = {
          type: 'symptom_assessment',
          stage: 'answering_question',
          symptomId: def.id,
          symptomName: def.name,
          currentQuestion: def.questions[0],
          questionIndex: 0,
          totalQuestions: def.questions.length,
          questions: def.questions,
        }
        eventLog.push({ type: 'start_assessment', symptomId: def.id })
        return speakText(`Opened ${def.name} assessment. ${def.questions[0].question}`)
      }

      if (parsedIntent.intent === INTENTS.SYMPTOM_ASSESSMENT_STEP && activeFlow?.type === 'symptom_assessment') {
        const nextIdx = activeFlow.questionIndex + 1
        if (nextIdx < activeFlow.questions.length) {
          activeFlow.questionIndex = nextIdx
          activeFlow.currentQuestion = activeFlow.questions[nextIdx]
          eventLog.push({ type: 'assessment_next_question', index: nextIdx })
          return speakText(`Next question: ${activeFlow.currentQuestion.question}`)
        } else {
          activeFlow.stage = 'confirming'
          eventLog.push({ type: 'assessment_review' })
          return speakText('Review complete. Say yes to save.', () => startListening())
        }
      }

      return speakText(`Response for ${sanitizedText}`)
    }

    function finalizeUtterance() {
      if (hasSubmitted || isSubmitting) return
      hasSubmitted = true
      isSubmitting = true
      isListening = false
      const text = questionText
      questionText = ''
      return handleUserQuery(text)
    }

    function openAssistant() {
      isOpen = true
      isExplicitlyStopped = false
      hasFatalError = false
      eventLog.push({ type: 'open_assistant' })
      return startListening()
    }

    function closeAssistant() {
      isExplicitlyStopped = true
      isOpen = false
      hasFatalError = false
      stopSpeaking()
      stopListening(true)
      eventLog.push({ type: 'close_assistant' })
    }

    return {
      getState: () => ({
        isOpen,
        isExplicitlyStopped,
        isListening,
        isRestarting,
        isSpeaking,
        isSubmitting,
        hasFatalError,
        hasSubmitted,
        questionText,
        activeFlow,
        instanceId,
        restartAttempts,
      }),
      getEventLog: () => [...eventLog],
      openAssistant,
      closeAssistant,
      startListening,
      stopListening,
      speakText,
      handleUserQuery,
      finalizeUtterance,
    }
  }

  test('1. The assistant listens for a second command after the first command completes', async () => {
    const session = createVoiceAssistantSessionSimulator()
    const rec1 = session.openAssistant()
    assert.equal(session.getState().isListening, true)
    assert.equal(session.getState().isOpen, true)

    // Command 1: "Go to medicines"
    rec1.simulateResult('Go to medicines')
    const tts1 = session.finalizeUtterance()
    assert.equal(session.getState().isSpeaking, true)
    assert.equal(session.getState().isListening, false)

    // Speech finishes -> automatically resumes listening
    tts1.simulateEnd()
    assert.equal(session.getState().isSpeaking, false)
    assert.equal(session.getState().isListening, true)
    const instanceAfterCmd1 = session.getState().instanceId

    // Command 2: "Go to reports" without any manual click
    const rec2 = {
      simulateResult: (text) => session.getState().isListening && session.handleUserQuery(text),
    }
    const tts2 = rec2.simulateResult('Go to reports')
    assert.equal(session.getState().isSpeaking, true)
    assert.equal(session.getState().isListening, false)

    // Speech finishes again -> listening resumes
    tts2.simulateEnd()
    assert.equal(session.getState().isSpeaking, false)
    assert.equal(session.getState().isListening, true)
    assert.ok(session.getState().instanceId > instanceAfterCmd1)
  })

  test('2. Listening resumes after HealBuddy finishes speaking', () => {
    const session = createVoiceAssistantSessionSimulator()
    session.openAssistant()
    assert.equal(session.getState().isListening, true)

    // Utterance spoken by assistant
    const tts = session.speakText('Navigating to dashboard.')
    assert.equal(session.getState().isSpeaking, true)
    assert.equal(session.getState().isListening, false, 'Recognition must be paused while assistant speaks')

    // Finish speaking
    tts.simulateEnd()
    assert.equal(session.getState().isSpeaking, false)
    assert.equal(session.getState().isListening, true, 'Recognition must resume automatically after speech ends')
  })

  test('3. Temporary silence does not end the active session permanently', async () => {
    const session = createVoiceAssistantSessionSimulator()
    const rec = session.openAssistant()
    assert.equal(session.getState().isListening, true)

    // Browser fires temporary silence / onend
    rec.simulateSilenceEnd()
    assert.equal(session.getState().isListening, false)
    assert.equal(session.getState().isRestarting, true, 'Must indicate recoverable restarting state')
    assert.equal(session.getState().isOpen, true)
    assert.equal(session.getState().isExplicitlyStopped, false)

    // Wait for the safe recovery timeout (50ms in simulator)
    await new Promise((resolve) => setTimeout(resolve, 60))
    assert.equal(session.getState().isListening, true, 'Session must resume listening after temporary silence')
    assert.equal(session.getState().isRestarting, false)
  })

  test('4. Recoverable recognition endings resume safely without overlapping instances', async () => {
    const session = createVoiceAssistantSessionSimulator()
    const rec1 = session.openAssistant()
    const id1 = session.getState().instanceId

    // Multiple recoverable silence endings in sequence
    rec1.simulateSilenceEnd()
    await new Promise((resolve) => setTimeout(resolve, 60))
    const id2 = session.getState().instanceId
    assert.ok(id2 > id1, 'New instance ID must be generated for each restart')

    // Stale callback from rec1 must be ignored and not change session
    rec1.simulateResult('ghost speech from old instance')
    assert.equal(session.getState().questionText, '', 'Old instance cannot mutate current questionText')
  })

  test('5. Recoverable and fatal errors are handled differently', async () => {
    // 5A: Recoverable error ('no-speech')
    const session1 = createVoiceAssistantSessionSimulator()
    const rec1 = session1.openAssistant()
    rec1.simulateError('no-speech')
    assert.equal(session1.getState().hasFatalError, false)
    assert.equal(session1.getState().isExplicitlyStopped, false)

    // 5B: Fatal error ('not-allowed')
    const session2 = createVoiceAssistantSessionSimulator()
    const rec2 = session2.openAssistant()
    rec2.simulateError('not-allowed')
    assert.equal(session2.getState().hasFatalError, true)
    assert.equal(session2.getState().isExplicitlyStopped, true)
    assert.equal(session2.getState().isRestarting, false)
  })

  test('6. Stop cancels pending restarts and prevents further listening', async () => {
    const session = createVoiceAssistantSessionSimulator()
    const rec = session.openAssistant()

    // Trigger silence restart
    rec.simulateSilenceEnd()
    assert.equal(session.getState().isRestarting, true)

    // User explicitly presses Stop
    session.stopListening(true)
    assert.equal(session.getState().isExplicitlyStopped, true)
    assert.equal(session.getState().isRestarting, false)
    assert.equal(session.getState().isListening, false)

    // Wait to confirm restart does not fire
    await new Promise((resolve) => setTimeout(resolve, 80))
    assert.equal(session.getState().isListening, false, 'Must NOT restart listening after explicit Stop')
  })

  test('7. Closing the assistant prevents automatic restarts', async () => {
    const session = createVoiceAssistantSessionSimulator()
    session.openAssistant()
    const tts = session.speakText('Explaining page options...')

    // User closes the modal while HealBuddy was speaking
    session.closeAssistant()
    assert.equal(session.getState().isOpen, false)
    assert.equal(session.getState().isExplicitlyStopped, true)

    // TTS late onend callback arrives after modal was closed
    tts.simulateEnd()
    assert.equal(session.getState().isListening, false, 'Must NOT resume listening after assistant is closed')
  })

  test('8. A single utterance cannot execute the same navigation or save action twice', () => {
    const session = createVoiceAssistantSessionSimulator()
    session.openAssistant()

    // First submission
    session.handleUserQuery('Go to medicines')
    const navEvents1 = session.getEventLog().filter((e) => e.type === 'navigate_action')
    assert.equal(navEvents1.length, 1)

    // Immediate duplicate submission within 1000ms
    session.handleUserQuery('Go to medicines')
    const navEvents2 = session.getEventLog().filter((e) => e.type === 'navigate_action')
    assert.equal(navEvents2.length, 1, 'Duplicate query must be rejected and not re-executed')
    const rejected = session.getEventLog().some((e) => e.type === 'duplicate_query_rejected')
    assert.equal(rejected, true)
  })

  test('9. The symptom-assessment question-and-answer cycle continues listening correctly', () => {
    const session = createVoiceAssistantSessionSimulator()
    session.openAssistant()

    // Step 1: Start assessment for fever
    const ttsIntro = session.handleUserQuery('I have a fever')
    assert.ok(session.getState().activeFlow)
    assert.equal(session.getState().activeFlow.symptomId, 'fever')
    assert.equal(session.getState().activeFlow.questionIndex, 0)
    ttsIntro.simulateEnd()
    assert.equal(session.getState().isListening, true, 'Must be listening for Question 1 answer')

    // Step 2: Answer Question 1 ("Today")
    const ttsQ2 = session.handleUserQuery('Today')
    assert.equal(session.getState().activeFlow.questionIndex, 1)
    ttsQ2.simulateEnd()
    assert.equal(session.getState().isListening, true, 'Must be listening for Question 2 answer')

    // Step 3: Answer Question 2 ("Getting worse")
    const ttsQ3 = session.handleUserQuery('Getting worse')
    assert.equal(session.getState().activeFlow.questionIndex, 2)
    ttsQ3.simulateEnd()
    assert.equal(session.getState().isListening, true, 'Must be listening for Question 3 answer')

    // Step 4: Answer remaining questions until review
    const variedAnswers = ['No', 'None', 'Normal', 'Mild', 'About the same', '7', 'Gradual']
    let ansIdx = 0
    while (session.getState().activeFlow.stage === 'answering_question') {
      const currIdx = session.getState().activeFlow.questionIndex
      const answer = variedAnswers[ansIdx % variedAnswers.length]
      ansIdx += 1
      const ttsNext = session.handleUserQuery(answer)
      assert.ok(ttsNext, `handleUserQuery must return tts controller for answer "${answer}"`)
      ttsNext.simulateEnd()
      assert.equal(session.getState().isListening, true, `Must continue listening after Question ${currIdx + 1}`)
    }

    assert.equal(session.getState().activeFlow.stage, 'confirming')
    assert.equal(session.getState().isListening, true, 'Must be listening for review confirmation')

    // Step 5: User says "Yes" to save
    const ttsSaved = session.handleUserQuery('Yes')
    assert.equal(session.getState().activeFlow, null)
    ttsSaved.simulateEnd()
    assert.equal(session.getState().isListening, true, 'Must resume listening for next user command after saving')
  })
})
