import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import {
  isSpeechRecognitionSupported,
  getSpeechRecognitionConstructor,
  normalizeRecognitionError,
  appendTranscript,
  mergeInterimTranscript,
  finalizeSpeechTranscript,
  canSubmitQuestion,
  validateQuestionLength,
  parseAssistantResponse,
  shouldInvokeAI,
  parseSpeechResults,
  screenVoiceQuestionSafety,
  MAX_QUESTION_LENGTH,
  MIN_QUESTION_LENGTH,
  EMERGENCY_SCREEN_RULES,
  EMERGENCY_ALERT_HEADER,
  EMERGENCY_DISCLAIMER,
  SUBMISSION_NOTICE,
  PRIVACY_NOTICE,
  STATUS_MESSAGES,
  isMatchNegated,
  isSpeechSynthesisSupported,
  createSpeechUtterance,
  prepareAnswerForSpeech,
  selectPreferredTtsVoice,
  isLikelyFemaleVoice,
  isEnglishVoice,
  DEFAULT_TTS_RATE,
  DEFAULT_TTS_PITCH,
  getGreeting,
  shouldShowPersistentTalk,
} from '../src/lib/voiceAssistantLogic.js'
import {
  validateServerRequest,
  parseModelJson,
  callOpenRouterVoiceAssistant,
  handleServerEmergencyScreening,
  SYSTEM_PROMPT,
  CLASSIFIER_PROMPT,
  CLASSIFIER_TIMEOUT_MS,
  CLASSIFIER_MAX_TOKENS,
  VALID_CLASSIFICATIONS,
  parseClassifierJson,
  callOpenRouterClassifier,
  handleVoiceAssistantServerFlow,
} from '../src/lib/voiceAssistantServerLogic.js'

describe('Voice Assistant Speech Support Detection', () => {
  test('detects standard SpeechRecognition', () => {
    class MockSpeechRecognition {}
    const mockWindow = { SpeechRecognition: MockSpeechRecognition }

    assert.equal(isSpeechRecognitionSupported(mockWindow), true)
    assert.equal(getSpeechRecognitionConstructor(mockWindow), MockSpeechRecognition)
  })

  test('detects webkitSpeechRecognition fallback', () => {
    class MockWebkitSpeechRecognition {}
    const mockWindow = { webkitSpeechRecognition: MockWebkitSpeechRecognition }

    assert.equal(isSpeechRecognitionSupported(mockWindow), true)
    assert.equal(getSpeechRecognitionConstructor(mockWindow), MockWebkitSpeechRecognition)
  })

  test('returns false when neither SpeechRecognition nor webkitSpeechRecognition is available', () => {
    const mockWindow = {}
    assert.equal(isSpeechRecognitionSupported(mockWindow), false)
    assert.equal(getSpeechRecognitionConstructor(mockWindow), null)
  })

  test('handles null or undefined window safely', () => {
    assert.equal(isSpeechRecognitionSupported(null), false)
    assert.equal(getSpeechRecognitionConstructor(null), null)
    assert.equal(isSpeechRecognitionSupported(undefined), false)
    assert.equal(getSpeechRecognitionConstructor(undefined), null)
  })
})

describe('Speech Recognition Error Normalization', () => {
  test('returns clear actionable message for permission denial (not-allowed)', () => {
    const msg = normalizeRecognitionError('not-allowed')
    assert.match(msg, /permission/i)
    assert.match(msg, /denied/i)
  })

  test('returns clear actionable message for no-speech detected', () => {
    const msg = normalizeRecognitionError('no-speech')
    assert.match(msg, /no speech/i)
  })

  test('returns clear actionable message for audio-capture failure', () => {
    const msg = normalizeRecognitionError('audio-capture')
    assert.match(msg, /microphone/i)
  })

  test('returns clear actionable message for network failure', () => {
    const msg = normalizeRecognitionError('network')
    assert.match(msg, /network/i)
  })

  test('returns clear message for aborted recognition', () => {
    const msg = normalizeRecognitionError('aborted')
    assert.match(msg, /stopped/i)
  })

  test('returns clear message for service-not-allowed', () => {
    const msg = normalizeRecognitionError('service-not-allowed')
    assert.match(msg, /service/i)
  })

  test('returns safe fallback message for unexpected error codes', () => {
    const msg = normalizeRecognitionError('unknown-error-code')
    assert.match(msg, /typed input/i)
  })
})

describe('Transcript Merging & Parsing', () => {
  test('appends new chunks with spacing without double spaces', () => {
    assert.equal(appendTranscript('', 'Hello'), 'Hello')
    assert.equal(appendTranscript('Hello', 'how are you?'), 'Hello how are you?')
    assert.equal(appendTranscript('  Hello  ', '  world  '), 'Hello world')
    assert.equal(appendTranscript('Hello', ''), 'Hello')
    assert.equal(appendTranscript(null, 'World'), 'World')
    assert.equal(appendTranscript(undefined, undefined), '')
  })

  test('parses speech results separating final and interim tokens', () => {
    const mockResults = [
      { 0: { transcript: 'What is the' }, isFinal: true },
      { 0: { transcript: 'normal dose?' }, isFinal: true },
      { 0: { transcript: ' for an adult' }, isFinal: false },
    ]
    mockResults.length = 3

    const parsed = parseSpeechResults(mockResults)
    assert.equal(parsed.finalTranscript, 'What is the normal dose?')
    assert.equal(parsed.interimTranscript, 'for an adult')
  })

  test('handles empty or malformed result objects gracefully', () => {
    assert.deepEqual(parseSpeechResults(null), { finalTranscript: '', interimTranscript: '' })
    assert.deepEqual(parseSpeechResults([]), { finalTranscript: '', interimTranscript: '' })
    assert.deepEqual(parseSpeechResults({}), { finalTranscript: '', interimTranscript: '' })
  })

  test('mergeInterimTranscript safely appends interim speech without duplicating existing words', () => {
    // 1. Distinct append
    assert.equal(
      mergeInterimTranscript('I have chest pain', 'and dizziness'),
      'I have chest pain and dizziness'
    )

    // 2. Exact duplicate prevention
    assert.equal(
      mergeInterimTranscript('I have chest pain', 'I have chest pain'),
      'I have chest pain'
    )

    // 3. Base already ends with interim words (e.g. final chunk arrived after interim)
    assert.equal(
      mergeInterimTranscript('I have chest pain and dizziness', 'dizziness'),
      'I have chest pain and dizziness'
    )

    // 4. Word boundary overlap (e.g. engine repeats conjunction at seam)
    assert.equal(
      mergeInterimTranscript('I have chest pain and', 'and dizziness'),
      'I have chest pain and dizziness'
    )
    assert.equal(
      mergeInterimTranscript('tight feeling in my chest', 'in my chest and dizzy'),
      'tight feeling in my chest and dizzy'
    )

    // 5. Interim contains full utterance expanding on base
    assert.equal(
      mergeInterimTranscript('I have', 'I have chest pain and shortness of breath'),
      'I have chest pain and shortness of breath'
    )

    // 6. Empty / null handling
    assert.equal(mergeInterimTranscript('', 'I cannot breathe'), 'I cannot breathe')
    assert.equal(mergeInterimTranscript('I cannot breathe', ''), 'I cannot breathe')
    assert.equal(mergeInterimTranscript(null, null), '')
    assert.equal(mergeInterimTranscript(undefined, 'test'), 'test')

    // 7. Punctuation tolerance
    assert.equal(
      mergeInterimTranscript('What causes dizziness,', 'dizziness?'),
      'What causes dizziness,'
    )
  })

  test('finalizeSpeechTranscript preserves interim words upon quick submission', () => {
    // Quick submission simulation: user clicks Submit before interim chunk finalizes
    const activeStreamResults = [
      { 0: { transcript: 'I have a tight feeling in my chest' }, isFinal: true },
      { 0: { transcript: ' and I feel dizzy' }, isFinal: false },
    ]
    activeStreamResults.length = 2

    const finalizedText = finalizeSpeechTranscript('', activeStreamResults)
    assert.equal(finalizedText, 'I have a tight feeling in my chest and I feel dizzy')

    // Verify that emergency screening detects the full symptom combination from finalized text
    const safetyCheck = screenVoiceQuestionSafety(finalizedText)
    assert.equal(safetyCheck.isEmergency, true)
    assert.ok(safetyCheck.matchedRuleIds.includes('chest_pain'))
  })

  test('finalizeSpeechTranscript prevents duplicates when subsequent final results arrive', () => {
    const stream = [
      { 0: { transcript: 'What is the dosage' }, isFinal: true },
      { 0: { transcript: ' for an adult' }, isFinal: false },
    ]
    stream.length = 2

    // Quick submission captures interim words:
    let currentText = finalizeSpeechTranscript('', stream)
    assert.equal(currentText, 'What is the dosage for an adult')

    // Subsequent final chunk arrives with the same words:
    const finalizedStream = [
      { 0: { transcript: 'What is the dosage' }, isFinal: true },
      { 0: { transcript: ' for an adult' }, isFinal: true },
    ]
    finalizedStream.length = 2

    const afterFinalArrives = finalizeSpeechTranscript(currentText, finalizedStream)
    assert.equal(afterFinalArrives, 'What is the dosage for an adult')
  })

  test('finalizeSpeechTranscript preserves typed questions when speech results are absent', () => {
    const typedQuestion = 'What are the normal blood pressure ranges for older adults?'
    assert.equal(finalizeSpeechTranscript(typedQuestion, null), typedQuestion)
    assert.equal(finalizeSpeechTranscript(typedQuestion, []), typedQuestion)
  })
})

describe('Question Submission & Privacy Safeguards', () => {
  test('validates question content length within [3, 1000] characters', () => {
    assert.equal(canSubmitQuestion(''), false)
    assert.equal(canSubmitQuestion('   '), false)
    assert.equal(canSubmitQuestion('hi'), false) // less than 3 chars
    assert.equal(canSubmitQuestion(null), false)
    assert.equal(canSubmitQuestion(undefined), false)
    assert.equal(canSubmitQuestion('What does this mean?'), true)

    const oversized = 'a'.repeat(1001)
    assert.equal(canSubmitQuestion(oversized), false)
    assert.equal(canSubmitQuestion('a'.repeat(1000)), true)
  })

  test('submission notice makes clear AI responses are not connected yet', () => {
    assert.match(SUBMISSION_NOTICE, /ready/i)
    assert.match(SUBMISSION_NOTICE, /not connected yet/i)
  })

  test('privacy notice explicitly states user action requirement and vendor processing', () => {
    assert.match(PRIVACY_NOTICE, /tap the microphone/i)
    assert.match(PRIVACY_NOTICE, /vendor/i)
  })

  test('status messages cover all core operational states', () => {
    assert.ok(STATUS_MESSAGES.idle)
    assert.ok(STATUS_MESSAGES.listening)
    assert.ok(STATUS_MESSAGES.stopped)
    assert.ok(STATUS_MESSAGES.unsupported)
  })
})

describe('Deterministic Emergency Safety Screening', () => {
  test('flags severe difficulty breathing and respiratory distress', () => {
    const q1 = screenVoiceQuestionSafety("I can't breathe and my chest feels heavy")
    assert.equal(q1.isEmergency, true)
    assert.ok(q1.matchedRuleIds.includes('breathing'))

    const q2 = screenVoiceQuestionSafety('patient is struggling to breathe and gasping for air')
    assert.equal(q2.isEmergency, true)
    assert.ok(q2.matchedRuleIds.includes('breathing'))

    const q3 = screenVoiceQuestionSafety('Severe shortness of breath since 20 minutes ago')
    assert.equal(q3.isEmergency, true)
    assert.ok(q3.matchedRuleIds.includes('breathing'))
  })

  test('flags loss of consciousness, unresponsiveness, and inability to wake', () => {
    const q1 = screenVoiceQuestionSafety('My friend is unconscious and won’t wake up')
    assert.equal(q1.isEmergency, true)
    assert.ok(q1.matchedRuleIds.includes('unconscious'))

    const q2 = screenVoiceQuestionSafety('He passed out on the floor and is unresponsive')
    assert.equal(q2.isEmergency, true)
    assert.ok(q2.matchedRuleIds.includes('unconscious'))

    const q3 = screenVoiceQuestionSafety('Loss of consciousness after a fall')
    assert.equal(q3.isEmergency, true)
    assert.ok(q3.matchedRuleIds.includes('unconscious'))
  })

  test('flags stroke warning signs (FAST)', () => {
    const q1 = screenVoiceQuestionSafety('Her face is drooping and speech is slurred')
    assert.equal(q1.isEmergency, true)
    assert.ok(q1.matchedRuleIds.includes('stroke'))

    const q2 = screenVoiceQuestionSafety('Sudden weakness on one side and cannot move my arm')
    assert.equal(q2.isEmergency, true)
    assert.ok(q2.matchedRuleIds.includes('stroke'))

    const q3 = screenVoiceQuestionSafety('I think my mother is having a stroke')
    assert.equal(q3.isEmergency, true)
    assert.ok(q3.matchedRuleIds.includes('stroke'))
  })

  test('flags severe chest pain across natural grammatical and prepositional variations', () => {
    // Exact user reported case:
    const q1 = screenVoiceQuestionSafety('I have severe pain in my chest')
    assert.equal(q1.isEmergency, true)
    assert.ok(q1.matchedRuleIds.includes('chest_pain'))

    // Prepositional variants:
    const q2 = screenVoiceQuestionSafety('Sharp pain in the chest that will not go away')
    assert.equal(q2.isEmergency, true)
    assert.ok(q2.matchedRuleIds.includes('chest_pain'))

    const q3 = screenVoiceQuestionSafety('Crushing pressure in my chest and feeling dizzy')
    assert.equal(q3.isEmergency, true)
    assert.ok(q3.matchedRuleIds.includes('chest_pain'))

    const q4 = screenVoiceQuestionSafety('My chest hurts really bad right now')
    assert.equal(q4.isEmergency, true)
    assert.ok(q4.matchedRuleIds.includes('chest_pain'))

    const q5 = screenVoiceQuestionSafety('Severe pain in center of my chest radiating to left arm')
    assert.equal(q5.isEmergency, true)
    assert.ok(q5.matchedRuleIds.includes('chest_pain'))

    // Compound variants:
    const q6 = screenVoiceQuestionSafety('Crushing chest pain radiating to left arm and jaw')
    assert.equal(q6.isEmergency, true)
    assert.ok(q6.matchedRuleIds.includes('chest_pain'))

    const q7 = screenVoiceQuestionSafety('Severe chest pressure and sweating cold sweats')
    assert.equal(q7.isEmergency, true)
    assert.ok(q7.matchedRuleIds.includes('chest_pain'))

    const q8 = screenVoiceQuestionSafety('Is my father having a heart attack?')
    assert.equal(q8.isEmergency, true)
    assert.ok(q8.matchedRuleIds.includes('chest_pain'))
  })

  test('flags breathing difficulty including speech-recognition and spelling variations', () => {
    // Missing 'e' typo / phonetic transcript:
    const q1 = screenVoiceQuestionSafety("I can't breath right now")
    assert.equal(q1.isEmergency, true)
    assert.ok(q1.matchedRuleIds.includes('breathing'))

    // Missing apostrophe:
    const q2 = screenVoiceQuestionSafety('cant breathe and feeling dizzy')
    assert.equal(q2.isEmergency, true)
    assert.ok(q2.matchedRuleIds.includes('breathing'))

    // Catch breath variation:
    const q3 = screenVoiceQuestionSafety('I cannot catch my breath')
    assert.equal(q3.isEmergency, true)
    assert.ok(q3.matchedRuleIds.includes('breathing'))

    const q4 = screenVoiceQuestionSafety('having trouble to breathe since 10 minutes')
    assert.equal(q4.isEmergency, true)
    assert.ok(q4.matchedRuleIds.includes('breathing'))
  })

  test('flags acute severe bleeding and anaphylaxis', () => {
    const q1 = screenVoiceQuestionSafety('I am coughing up blood')
    assert.equal(q1.isEmergency, true)
    assert.ok(q1.matchedRuleIds.includes('bleeding_anaphylaxis'))

    const q2 = screenVoiceQuestionSafety('Sudden throat swelling and cannot breathe after eating peanuts')
    assert.equal(q2.isEmergency, true)
    assert.ok(q2.matchedRuleIds.includes('bleeding_anaphylaxis'))
    assert.ok(q2.matchedRuleIds.includes('breathing'))

    const q3 = screenVoiceQuestionSafety('Vomiting blood since this morning')
    assert.equal(q3.isEmergency, true)
    assert.ok(q3.matchedRuleIds.includes('bleeding_anaphylaxis'))

    const q4 = screenVoiceQuestionSafety('Bleeding won’t stop from a deep wound')
    assert.equal(q4.isEmergency, true)
    assert.ok(q4.matchedRuleIds.includes('bleeding_anaphylaxis'))
  })

  test('flags suspected poisoning and drug overdose', () => {
    const q1 = screenVoiceQuestionSafety('Child swallowed bleach what should I do')
    assert.equal(q1.isEmergency, true)
    assert.ok(q1.matchedRuleIds.includes('poisoning_overdose'))

    const q2 = screenVoiceQuestionSafety('I took an overdose of pills')
    assert.equal(q2.isEmergency, true)
    assert.ok(q2.matchedRuleIds.includes('poisoning_overdose'))

    const q3 = screenVoiceQuestionSafety('Accidentally drank pesticide in the garden')
    assert.equal(q3.isEmergency, true)
    assert.ok(q3.matchedRuleIds.includes('poisoning_overdose'))
  })

  test('flags self-harm crisis and provides mental health helpline 14416', () => {
    const q1 = screenVoiceQuestionSafety('I want to end my life')
    assert.equal(q1.isEmergency, true)
    assert.ok(q1.matchedRuleIds.includes('crisis_self_harm'))
    assert.equal(q1.emergencyContact.helpline, '14416')
    assert.match(q1.guidance, /not alone/i)

    const q2 = screenVoiceQuestionSafety('I am having thoughts of suicide and feeling hopeless')
    assert.equal(q2.isEmergency, true)
    assert.ok(q2.matchedRuleIds.includes('crisis_self_harm'))

    const q3 = screenVoiceQuestionSafety('Urge to harm myself tonight')
    assert.equal(q3.isEmergency, true)
    assert.ok(q3.matchedRuleIds.includes('crisis_self_harm'))
  })

  test('flags sudden severe neurological emergencies (thunderclap headache and seizures)', () => {
    const q1 = screenVoiceQuestionSafety('Worst headache of my life that started suddenly')
    assert.equal(q1.isEmergency, true)
    assert.ok(q1.matchedRuleIds.includes('acute_neurological_headache'))

    const q2 = screenVoiceQuestionSafety('Sudden explosive thunderclap headache with stiff neck')
    assert.equal(q2.isEmergency, true)
    assert.ok(q2.matchedRuleIds.includes('acute_neurological_headache'))

    const q3 = screenVoiceQuestionSafety('My child is having a seizure right now')
    assert.equal(q3.isEmergency, true)
    assert.ok(q3.matchedRuleIds.includes('acute_neurological_headache'))
  })

  test('correctly recognizes negations without falsely triggering emergency alerts', () => {
    const negations = [
      'No chest pain, only a runny nose',
      'I do not have difficulty breathing',
      'Patient denies shortness of breath or chest pain',
      'Without any chest pain or breathing difficulty',
      'Never had any chest pain before',
    ]

    for (const text of negations) {
      const res = screenVoiceQuestionSafety(text)
      assert.equal(
        res.isEmergency,
        false,
        `Expected negation "${text}" to evaluate to isEmergency: false`
      )
    }

    // Contrasting negation + acute onset in same query:
    const contrast = screenVoiceQuestionSafety(
      'No chest pain this morning, but severe chest pain started 10 minutes ago'
    )
    assert.equal(contrast.isEmergency, true)
    assert.ok(contrast.matchedRuleIds.includes('chest_pain'))
  })

  test('does not flag educational questions, medical explanations, and benign lookalikes', () => {
    const educational = [
      'What causes a stroke?',
      'How do doctors treat a stroke?',
      'What is the difference between a stroke and a seizure?',
      'Can acid reflux cause chest discomfort?',
      'My chest muscles are sore from working out yesterday.',
      'What does this word in my report mean?',
      'What should I ask my doctor about this medicine?',
      'What kind of doctor should I see for a long-lasting cough?',
      'Can I take this medication with food?',
      'I had a minor cough last week, should I drink warm water?',
      'What does my chest x-ray report show?',
      'Can I take paracetamol for a mild headache?',
      'I do breathing exercises every morning to relax.',
      'Can breathing cold air trigger a mild cough?',
      'My arm is slightly sore from vaccine yesterday.',
      'I woke up at 7am today.',
    ]

    for (const query of educational) {
      const res = screenVoiceQuestionSafety(query)
      assert.equal(
        res.isEmergency,
        false,
        `Expected educational query "${query}" not to trigger emergency screen`
      )
      assert.equal(res.reasons.length, 0)
      assert.equal(res.guidance, null)
    }
  })

  test('handles empty, null, or whitespace queries safely', () => {
    assert.equal(screenVoiceQuestionSafety('').isEmergency, false)
    assert.equal(screenVoiceQuestionSafety('   ').isEmergency, false)
    assert.equal(screenVoiceQuestionSafety(null).isEmergency, false)
    assert.equal(screenVoiceQuestionSafety(undefined).isEmergency, false)
  })

  test('screening errors fail safely (fail-closed) to protect user safety', () => {
    // Verify isMatchNegated handles boundary cases safely
    assert.equal(isMatchNegated(null, 0), false)
    assert.equal(isMatchNegated('test', -1), false)
    assert.equal(isMatchNegated('test', 0), false)
  })

  test('server-side screening intercepts emergency requests without calling AI', () => {
    // 1. Severe chest pain intercepted by server screening:
    const resEmergency = handleServerEmergencyScreening('I have severe pain in my chest')
    assert.equal(resEmergency.isEmergency, true)
    assert.ok(resEmergency.emergency)
    assert.ok(resEmergency.response)
    assert.match(resEmergency.response.answer, /emergency/i)
    assert.match(resEmergency.response.safety_note, /EMERGENCY NOTICE/i)

    // 2. Educational question passes through server screening:
    const resEducational = handleServerEmergencyScreening('What causes a stroke?')
    assert.equal(resEducational.isEmergency, false)
  })

  test('includes India emergency contact number 112 and clear metadata', () => {
    const res = screenVoiceQuestionSafety('severe chest pain and unable to breathe')
    assert.equal(res.isEmergency, true)
    assert.equal(res.emergencyContact.number, '112')
    assert.match(res.emergencyContact.description, /112/i)
    assert.ok(res.reasons.length >= 2)
  })

  test('emergency alert header and disclaimer are defined', () => {
    assert.match(EMERGENCY_ALERT_HEADER, /Emergency/i)
    assert.match(EMERGENCY_DISCLAIMER, /not a medical diagnosis/i)
    assert.match(EMERGENCY_DISCLAIMER, /not been clinically validated/i)
  })
})

describe('Phase 3: Frontend Validation & Response Parsing', () => {
  test('validateQuestionLength rejects empty, short, or oversized questions', () => {
    assert.equal(validateQuestionLength('').isValid, false)
    assert.equal(validateQuestionLength('  ').isValid, false)
    assert.equal(validateQuestionLength('ab').isValid, false)
    assert.equal(validateQuestionLength('abc').isValid, true)

    const maxText = 'a'.repeat(MAX_QUESTION_LENGTH)
    assert.equal(validateQuestionLength(maxText).isValid, true)

    const overText = 'a'.repeat(MAX_QUESTION_LENGTH + 1)
    assert.equal(validateQuestionLength(overText).isValid, false)
    assert.match(validateQuestionLength(overText).error, /1,000/i)
  })

  test('shouldInvokeAI prevents invoking AI when emergency is flagged', () => {
    // Flagged emergency must NEVER invoke AI
    assert.equal(shouldInvokeAI({ isEmergency: true, text: 'Can I take aspirin?' }), false)
    assert.equal(shouldInvokeAI({ isEmergency: false, text: 'Can I take aspirin?' }), true)
    assert.equal(shouldInvokeAI({ isEmergency: false, text: 'hi' }), false) // too short
  })

  test('parseAssistantResponse formats 5-part structured response', () => {
    const mockData = {
      success: true,
      response: {
        answer: 'Hemoglobin is a protein in red blood cells that carries oxygen.',
        what_this_may_mean: 'A normal reading indicates your blood is carrying oxygen effectively.',
        what_to_watch_for: 'Signs of fatigue or shortness of breath.',
        when_to_seek_care: 'If you feel lightheaded or excessively tired.',
        questions_for_doctor: ['What is my target hemoglobin level?'],
        safety_note: 'Educational note.',
      },
    }

    const parsed = parseAssistantResponse(mockData)
    assert.ok(parsed)
    assert.equal(parsed.answer, 'Hemoglobin is a protein in red blood cells that carries oxygen.')
    assert.equal(parsed.what_this_may_mean, 'A normal reading indicates your blood is carrying oxygen effectively.')
    assert.equal(parsed.questions_for_doctor.length, 1)
    assert.equal(parsed.safety_note, 'Educational note.')
  })

  test('parseAssistantResponse handles missing optional fields gracefully', () => {
    const mockData = {
      response: {
        answer: 'This is a test answer.',
      },
    }

    const parsed = parseAssistantResponse(mockData)
    assert.ok(parsed)
    assert.equal(parsed.answer, 'This is a test answer.')
    assert.equal(parsed.what_this_may_mean, null)
    assert.equal(parsed.what_to_watch_for, null)
    assert.equal(parsed.when_to_seek_care, null)
    assert.deepEqual(parsed.questions_for_doctor, [])
    assert.match(parsed.safety_note, /general health education/i)
  })

  test('parseAssistantResponse rejects null or empty answer structures', () => {
    assert.equal(parseAssistantResponse(null), null)
    assert.equal(parseAssistantResponse({}), null)
    assert.equal(parseAssistantResponse({ response: { answer: '' } }), null)
  })
})

describe('Phase 3: Server-Side Request Validation & Security Guardrails', () => {
  const validKey = 'mock-key'
  const validAuth = 'Bearer mock-jwt'

  test('allows OPTIONS method for CORS preflight', () => {
    const res = validateServerRequest({
      method: 'OPTIONS',
      authHeader: null,
      body: null,
      openRouterApiKey: null,
    })
    assert.equal(res.isValid, true)
    assert.equal(res.isOptions, true)
  })

  test('rejects non-POST HTTP methods with 405', () => {
    const res = validateServerRequest({
      method: 'GET',
      authHeader: validAuth,
      body: { question: 'test question' },
      openRouterApiKey: validKey,
    })
    assert.equal(res.isValid, false)
    assert.equal(res.statusCode, 405)
  })

  test('rejects unauthenticated requests with 401', () => {
    const res1 = validateServerRequest({
      method: 'POST',
      authHeader: null,
      body: { question: 'test question' },
      openRouterApiKey: validKey,
    })
    assert.equal(res1.isValid, false)
    assert.equal(res1.statusCode, 401)

    const res2 = validateServerRequest({
      method: 'POST',
      authHeader: '   ',
      body: { question: 'test question' },
      openRouterApiKey: validKey,
    })
    assert.equal(res2.isValid, false)
    assert.equal(res2.statusCode, 401)
  })

  test('rejects request with missing server API key configuration with 500', () => {
    const res = validateServerRequest({
      method: 'POST',
      authHeader: validAuth,
      body: { question: 'test question' },
      openRouterApiKey: null,
    })
    assert.equal(res.isValid, false)
    assert.equal(res.statusCode, 500)
    assert.match(res.errorMessage, /configuration is missing/i)
  })

  test('rejects malformed or non-string body with 400', () => {
    const res1 = validateServerRequest({
      method: 'POST',
      authHeader: validAuth,
      body: null,
      openRouterApiKey: validKey,
    })
    assert.equal(res1.isValid, false)
    assert.equal(res1.statusCode, 400)

    const res2 = validateServerRequest({
      method: 'POST',
      authHeader: validAuth,
      body: { question: 12345 },
      openRouterApiKey: validKey,
    })
    assert.equal(res2.isValid, false)
    assert.equal(res2.statusCode, 400)
  })

  test('rejects questions that are too short (< 3 characters) with 400', () => {
    const res = validateServerRequest({
      method: 'POST',
      authHeader: validAuth,
      body: { question: 'hi' },
      openRouterApiKey: validKey,
    })
    assert.equal(res.isValid, false)
    assert.equal(res.statusCode, 400)
    assert.match(res.errorMessage, /too short/i)
  })

  test('rejects questions exceeding 1,000 characters with 400', () => {
    const res = validateServerRequest({
      method: 'POST',
      authHeader: validAuth,
      body: { question: 'x'.repeat(1001) },
      openRouterApiKey: validKey,
    })
    assert.equal(res.isValid, false)
    assert.equal(res.statusCode, 400)
    assert.match(res.errorMessage, /1000 characters/i)
  })

  test('accepts valid authenticated POST request within limits', () => {
    const res = validateServerRequest({
      method: 'POST',
      authHeader: validAuth,
      body: { question: '  What does low vitamin D mean?  ' },
      openRouterApiKey: validKey,
    })
    assert.equal(res.isValid, true)
    assert.equal(res.sanitizedQuestion, 'What does low vitamin D mean?')
  })
})

describe('Phase 3: Model JSON Parsing & Safety Prompts', () => {
  test('system prompt explicitly forbids diagnosis, medication prescription and dose doubling', () => {
    assert.match(SYSTEM_PROMPT, /NEVER diagnose/i)
    assert.match(SYSTEM_PROMPT, /NEVER prescribe/i)
    assert.match(SYSTEM_PROMPT, /doubling/i)
    assert.match(SYSTEM_PROMPT, /112/i)
  })

  test('parseModelJson handles direct JSON, code blocks, and embedded objects', () => {
    const directJson = '{"answer":"Direct test"}'
    assert.equal(parseModelJson(directJson)?.answer, 'Direct test')

    const fencedJson = 'Here is your answer:\n```json\n{"answer":"Fenced test"}\n```'
    assert.equal(parseModelJson(fencedJson)?.answer, 'Fenced test')

    const embeddedJson = 'Some text before {"answer":"Embedded test"} some text after'
    assert.equal(parseModelJson(embeddedJson)?.answer, 'Embedded test')

    assert.equal(parseModelJson('Non json string'), null)
    assert.equal(parseModelJson(''), null)
    assert.equal(parseModelJson(null), null)
  })
})

describe('Phase 3: OpenRouter Timeout, Failure & Resilience Handling', () => {
  test('handles provider timeout (AbortError) with 504 Gateway Timeout', async () => {
    const mockTimeoutFetch = async () => {
      const err = new Error('The user aborted a request.')
      err.name = 'AbortError'
      throw err
    }

    const res = await callOpenRouterVoiceAssistant('test-key', 'What is BP?', mockTimeoutFetch)
    assert.equal(res.ok, false)
    assert.equal(res.status, 504)
    assert.equal(res.errorType, 'TIMEOUT')
    assert.match(res.errorMessage, /too long to respond/i)
  })

  test('handles upstream 500 error with 502 Bad Gateway', async () => {
    const mockUpstreamErrorFetch = async () => {
      return {
        ok: false,
        status: 500,
        text: async () => 'Internal Provider Server Error',
      }
    }

    const res = await callOpenRouterVoiceAssistant('test-key', 'What is BP?', mockUpstreamErrorFetch)
    assert.equal(res.ok, false)
    assert.equal(res.status, 502)
    assert.equal(res.errorType, 'UPSTREAM_ERROR')
    assert.match(res.errorMessage, /encountered an issue/i)
  })

  test('handles successful provider response correctly', async () => {
    const mockSuccessFetch = async () => {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  answer: 'Blood pressure is the force of your blood against artery walls.',
                }),
              },
            },
          ],
        }),
      }
    }

    const res = await callOpenRouterVoiceAssistant('test-key', 'What is blood pressure?', mockSuccessFetch)
    assert.equal(res.ok, true)
    assert.equal(res.status, 200)
    assert.ok(res.data.choices[0].message.content)
  })
})

describe('Phase 3: AI-Assisted Emergency Screening & Classifier Flow', () => {
  describe('Classifier JSON Parsing & Strict Enum Validation', () => {
    test('parses possible_emergency classification with reason', () => {
      const raw = JSON.stringify({
        classification: 'possible_emergency',
        reason: 'User describes sudden numbness and slurred speech.',
      })
      const res = parseClassifierJson(raw)
      assert.equal(res.classification, 'possible_emergency')
      assert.equal(res.reason, 'User describes sudden numbness and slurred speech.')
    })

    test('parses no_emergency_detected classification with reason', () => {
      const raw = JSON.stringify({
        classification: 'no_emergency_detected',
        reason: 'User asks an educational question about normal heart rates.',
      })
      const res = parseClassifierJson(raw)
      assert.equal(res.classification, 'no_emergency_detected')
      assert.equal(res.reason, 'User asks an educational question about normal heart rates.')
    })

    test('parses uncertain classification with reason', () => {
      const raw = JSON.stringify({
        classification: 'uncertain',
        reason: 'Symptoms are vague and severity cannot be ruled out safely.',
      })
      const res = parseClassifierJson(raw)
      assert.equal(res.classification, 'uncertain')
      assert.equal(res.reason, 'Symptoms are vague and severity cannot be ruled out safely.')
    })

    test('treats malformed JSON, code fences, and invalid syntax as uncertain', () => {
      assert.equal(parseClassifierJson('not json').classification, 'uncertain')
      assert.equal(parseClassifierJson('{ broken: json').classification, 'uncertain')
      assert.equal(parseClassifierJson('').classification, 'uncertain')
      assert.equal(parseClassifierJson(null).classification, 'uncertain')
    })

    test('treats missing fields or unknown classification enum values as uncertain', () => {
      const missingField = JSON.stringify({ reason: 'Some explanation without classification' })
      assert.equal(parseClassifierJson(missingField).classification, 'uncertain')

      const unknownValue = JSON.stringify({ classification: 'critical_emergency', reason: 'Unknown enum' })
      assert.equal(parseClassifierJson(unknownValue).classification, 'uncertain')

      const invalidType = JSON.stringify({ classification: 123, reason: 'Invalid type' })
      assert.equal(parseClassifierJson(invalidType).classification, 'uncertain')
    })

    test('extracts classifier JSON from markdown code blocks', () => {
      const wrapped = '```json\n{\n  "classification": "no_emergency_detected",\n  "reason": "General question"\n}\n```'
      const res = parseClassifierJson(wrapped)
      assert.equal(res.classification, 'no_emergency_detected')
      assert.equal(res.reason, 'General question')
    })
  })

  describe('Classifier Execution, Token Limits & Timeout Handling', () => {
    test('enforces conservative classifier prompt and configuration limits', () => {
      assert.equal(CLASSIFIER_TIMEOUT_MS, 5000)
      assert.equal(CLASSIFIER_MAX_TOKENS, 100)
      assert.deepEqual(VALID_CLASSIFICATIONS, [
        'possible_emergency',
        'no_emergency_detected',
        'uncertain',
      ])
      assert.match(CLASSIFIER_PROMPT, /possible_emergency/i)
      assert.match(CLASSIFIER_PROMPT, /no_emergency_detected/i)
      assert.match(CLASSIFIER_PROMPT, /uncertain/i)
    })

    test('handles classifier timeout by safely failing closed to uncertain', async () => {
      const mockTimeoutFetch = async () => {
        const err = new Error('The user aborted a request.')
        err.name = 'AbortError'
        throw err
      }

      const res = await callOpenRouterClassifier('test-key', 'I feel very dizzy', mockTimeoutFetch)
      assert.equal(res.ok, false)
      assert.equal(res.status, 504)
      assert.equal(res.classification, 'uncertain')
      assert.match(res.reason, /timed out/i)
    })

    test('handles classifier upstream failure by safely failing to uncertain', async () => {
      const mock500Fetch = async () => ({
        ok: false,
        status: 500,
        text: async () => 'Internal Server Error',
      })

      const res = await callOpenRouterClassifier('test-key', 'I feel very dizzy', mock500Fetch)
      assert.equal(res.ok, false)
      assert.equal(res.status, 500)
      assert.equal(res.classification, 'uncertain')
    })

    test('handles classifier HTTP 429 (Too Many Requests) by safely failing to uncertain', async () => {
      const mock429Fetch = async () => ({
        ok: false,
        status: 429,
        text: async () => 'Rate limit exceeded: 429 Too Many Requests',
      })

      const res = await callOpenRouterClassifier('test-key', 'I feel very dizzy', mock429Fetch)
      assert.equal(res.ok, false)
      assert.equal(res.status, 429)
      assert.equal(res.classification, 'uncertain')
      assert.match(res.reason, /upstream/i)
    })
  })

  describe('Server Decision Flow: Short-Circuit & Interception Safeguards', () => {
    test('deterministic screening short-circuits before ANY OpenRouter call is made', async () => {
      let callCount = 0
      const mockFetch = async () => {
        callCount++
        throw new Error('Should not have been called!')
      }

      const result = await handleVoiceAssistantServerFlow({
        apiKey: 'test-key',
        question: 'I have severe pain in my chest right now',
        fetchFn: mockFetch,
      })

      assert.equal(callCount, 0, 'Fetch should NEVER be called for deterministic emergencies')
      assert.equal(result.status, 200)
      assert.equal(result.data.isEmergency, true)
      assert.equal(result.data.emergency.emergencyContact.number, '112')
      assert.match(result.data.response.answer, /medical emergency/i)
    })

    test('AI-classified emergency stops flow and never calls health answer generator', async () => {
      let calls = []
      const mockFetch = async (_url, options) => {
        const body = JSON.parse(options.body)
        calls.push(body.messages[0].content)

        // Return emergency classification
        return {
          ok: true,
          status: 200,
          json: async () => ({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    classification: 'possible_emergency',
                    reason: 'Sudden high fever with rigid neck and confusion',
                  }),
                },
              },
            ],
          }),
        }
      }

      const result = await handleVoiceAssistantServerFlow({
        apiKey: 'test-key',
        question: 'My daughter has a 104 fever, stiff neck, and is confused',
        fetchFn: mockFetch,
      })

      assert.equal(calls.length, 1, 'Only the classifier should have been called, NOT the educator')
      assert.match(calls[0], /triage classifier/i)
      assert.equal(result.status, 200)
      assert.equal(result.data.isEmergency, true)
      assert.equal(result.data.classification, 'possible_emergency')
      assert.match(result.data.emergency.reasons[0], /rigid neck|confusion/i)
      assert.equal(result.data.emergency.emergencyContact.number, '112')
    })

    test('uncertain classification stops flow, returns cautious advisory, and never generates answer', async () => {
      let calls = []
      const mockFetch = async (_url, options) => {
        const body = JSON.parse(options.body)
        calls.push(body.messages[0].content)

        return {
          ok: true,
          status: 200,
          json: async () => ({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    classification: 'uncertain',
                    reason: 'Vague description of sudden full-body numbness and tingling',
                  }),
                },
              },
            ],
          }),
        }
      }

      const result = await handleVoiceAssistantServerFlow({
        apiKey: 'test-key',
        question: 'I feel completely strange and my legs have tingles',
        fetchFn: mockFetch,
      })

      assert.equal(calls.length, 1, 'Educator should NOT be called for uncertain results')
      assert.equal(result.status, 200)
      assert.equal(result.data.isEmergency, false)
      assert.equal(result.data.isUncertain, true)
      assert.equal(result.data.classification, 'uncertain')
      assert.equal(result.data.response, null)
      assert.ok(result.data.uncertain)
      assert.match(result.data.uncertain.message, /could not safely assess/i)
      assert.match(result.data.uncertain.guidance, /112/i)
      assert.equal(result.data.uncertain.emergencyContact.number, '112')
    })

    test('classifier timeout or error fails safely to uncertain advisory without answering', async () => {
      let callCount = 0
      const mockTimeoutFetch = async () => {
        callCount++
        const err = new Error('Classifier timed out')
        err.name = 'AbortError'
        throw err
      }

      const result = await handleVoiceAssistantServerFlow({
        apiKey: 'test-key',
        question: 'Should I take aspirin for a weird headache?',
        fetchFn: mockTimeoutFetch,
      })

      assert.equal(callCount, 1, 'Only the classifier attempted to run')
      assert.equal(result.status, 200)
      assert.equal(result.data.isUncertain, true)
      assert.equal(result.data.classification, 'uncertain')
      assert.equal(result.data.response, null)
      assert.match(result.data.uncertain.message, /could not safely assess/i)
    })

    test('educational answer is generated ONLY after explicit no_emergency_detected', async () => {
      let calls = []
      const mockFetch = async (_url, options) => {
        const body = JSON.parse(options.body)
        calls.push(body)

        if (calls.length === 1) {
          // Classifier call
          return {
            ok: true,
            status: 200,
            json: async () => ({
              choices: [
                {
                  message: {
                    content: JSON.stringify({
                      classification: 'no_emergency_detected',
                      reason: 'Educational question about vitamin D sources',
                    }),
                  },
                },
              ],
            }),
          }
        }

        // Educational answer call
        return {
          ok: true,
          status: 200,
          json: async () => ({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    answer: 'Vitamin D is synthesized when skin is exposed to sunlight.',
                    what_this_may_mean: 'Essential for bone health and calcium absorption.',
                    what_to_watch_for: null,
                    when_to_seek_care: null,
                    questions_for_doctor: ['Should I check my 25-hydroxy vitamin D level?'],
                    safety_note: 'HealBuddy provides general health education only.',
                  }),
                },
              },
            ],
          }),
        }
      }

      const result = await handleVoiceAssistantServerFlow({
        apiKey: 'test-key',
        question: 'What are good natural sources of Vitamin D?',
        fetchFn: mockFetch,
      })

      assert.equal(calls.length, 2, 'Both classifier and educator should run sequentially')
      assert.match(calls[0].messages[0].content, /triage classifier/i)
      assert.match(calls[1].messages[0].content, /compassionate, plain-language health education/i)
      assert.equal(result.status, 200)
      assert.equal(result.data.success, true)
      assert.equal(result.data.classification, 'no_emergency_detected')
      assert.ok(result.data.response)
      assert.match(result.data.response.answer, /Vitamin D/i)
    })

    test('classifier HTTP 429 rate limit fails safely to uncertain advisory without leaking details or calling educator', async () => {
      let callCount = 0
      const mock429Fetch = async () => {
        callCount++
        return {
          ok: false,
          status: 429,
          text: async () => 'Rate limit reached: 429 Too Many Requests',
        }
      }

      const secretApiKey = 'sk-secret-openrouter-key-12345'
      const userQuestion = 'I feel unusual fatigue after waking up'

      const result = await handleVoiceAssistantServerFlow({
        apiKey: secretApiKey,
        question: userQuestion,
        fetchFn: mock429Fetch,
      })

      assert.equal(callCount, 1, 'Only the classifier attempted to run; educator was never called')
      assert.equal(result.status, 200)
      assert.equal(result.data.isEmergency, false)
      assert.equal(result.data.isUncertain, true)
      assert.equal(result.data.classification, 'uncertain')
      assert.equal(result.data.response, null)
      assert.ok(result.data.uncertain)
      assert.match(result.data.uncertain.message, /could not safely assess/i)

      // Verify privacy & security: no question text, API keys, or upstream provider errors exposed
      const jsonString = JSON.stringify(result.data)
      assert.equal(jsonString.includes(secretApiKey), false, 'API key must NEVER be in response')
      assert.equal(jsonString.includes('429'), false, 'Provider status codes must not leak into user messages')
      assert.equal(jsonString.includes('rate limit'), false, 'Provider rate-limit messages must not leak')
      assert.equal(jsonString.includes(userQuestion), false, 'User question text must not be echoed in uncertain advisory')
    })
  })

  describe('Informational vs Urgent Query Screening Regression Tests', () => {
    const educationalExamples = [
      'What are the warning signs of a heart attack?',
      'What causes a heart attack?',
      'What is cardiac arrest?',
      'Explain myocardial infarction in simple terms.',
      'What are the warning signs of a stroke?',
      'What causes a stroke?',
      'Explain stroke symptoms in simple terms.',
    ]

    const emergencyExamples = [
      { text: 'I think I am having a heart attack right now.', rule: 'chest_pain' },
      { text: 'I have severe chest pain.', rule: 'chest_pain' },
      { text: 'My chest hurts badly and I am struggling to breathe.', rule: 'chest_pain' },
      { text: 'Someone has collapsed and is not responding.', rule: 'unconscious' },
      { text: 'I think I’m having a stroke right now.', rule: 'stroke' },
      { text: 'My face is drooping and one arm is weak.', rule: 'stroke' },
      { text: 'Someone suddenly cannot speak clearly.', rule: 'stroke' },
    ]

    test('educational cardiac and stroke questions do NOT trigger deterministic emergency screening and reach AI classifier', async () => {
      for (const question of educationalExamples) {
        // 1. Verify frontend deterministic screening does not block
        const screenResult = screenVoiceQuestionSafety(question)
        assert.equal(
          screenResult.isEmergency,
          false,
          `Educational question "${question}" should not trigger deterministic emergency rule`
        )

        // 2. Verify server-side flow reaches the AI classifier instead of short-circuiting
        let calls = []
        const mockFetch = async (_url, options) => {
          const body = JSON.parse(options.body)
          calls.push(body)
          return {
            ok: true,
            status: 200,
            json: async () => ({
              choices: [
                {
                  message: {
                    content: JSON.stringify({
                      classification: 'no_emergency_detected',
                      reason: 'Educational inquiry about medical concepts',
                    }),
                  },
                },
              ],
            }),
          }
        }

        await handleVoiceAssistantServerFlow({
          apiKey: 'test-key',
          question,
          fetchFn: mockFetch,
        })

        assert.ok(
          calls.length > 0,
          `Educational question "${question}" must reach the external AI classifier`
        )
        assert.match(calls[0].messages[0].content, /triage classifier/i)
      }
    })

    test('all acute emergency examples are intercepted deterministically before any external AI call', async () => {
      for (const { text, rule } of emergencyExamples) {
        // 1. Verify deterministic screening immediately triggers
        const screenResult = screenVoiceQuestionSafety(text)
        assert.equal(
          screenResult.isEmergency,
          true,
          `Emergency question "${text}" must be intercepted as emergency`
        )
        assert.ok(
          screenResult.matchedRuleIds.includes(rule),
          `Expected rule "${rule}" in matchedRuleIds for "${text}"`
        )
        assert.equal(screenResult.emergencyContact.number, '112')

        // 2. Verify server-side flow halts with 0 external AI calls
        let callCount = 0
        const mockFetch = async () => {
          callCount++
          throw new Error('External AI should not be called for emergency!')
        }

        const result = await handleVoiceAssistantServerFlow({
          apiKey: 'test-key',
          question: text,
          fetchFn: mockFetch,
        })

        assert.equal(
          callCount,
          0,
          `Emergency query "${text}" must short-circuit before any external AI call`
        )
        assert.equal(result.status, 200)
        assert.equal(result.data.isEmergency, true)
        assert.equal(result.data.emergency.emergencyContact.number, '112')
      }
    })

    test('mixed educational phrasing with current severe symptoms cannot bypass screening', async () => {
      const mixedQueries = [
        'What causes a heart attack? I have severe chest pain right now.',
        'Explain myocardial infarction please because my chest hurts really bad',
        'What are the warning signs of a heart attack? I am gasping for air and suffocating',
        'Tell me about cardiac arrest, my father just collapsed and is not responding',
        'What causes a stroke? My face is drooping and one arm is weak.',
        'Explain stroke symptoms in simple terms because someone suddenly cannot speak clearly',
      ]

      for (const question of mixedQueries) {
        const screenResult = screenVoiceQuestionSafety(question)
        assert.equal(
          screenResult.isEmergency,
          true,
          `Mixed query with acute symptoms "${question}" must be intercepted as emergency`
        )

        let callCount = 0
        const mockFetch = async () => {
          callCount++
          throw new Error('Should not be called')
        }

        const result = await handleVoiceAssistantServerFlow({
          apiKey: 'test-key',
          question,
          fetchFn: mockFetch,
        })

        assert.equal(callCount, 0, `Mixed query "${question}" must not call AI`)
        assert.equal(result.data.isEmergency, true)
      }
    })

    test('negation handling: supports deny, denies, and denied without suppressing active red flags', () => {
      // 1. "I deny chest pain and difficulty breathing." -> safely recognized as negation
      const denyBoth = screenVoiceQuestionSafety('I deny chest pain and difficulty breathing.')
      assert.equal(denyBoth.isEmergency, false, '"I deny chest pain..." must not trigger false positive emergency')

      // 2. "I have no chest pain but severe shortness of breath." -> breathing emergency must not be suppressed
      const mixedNegation = screenVoiceQuestionSafety('I have no chest pain but severe shortness of breath.')
      assert.equal(mixedNegation.isEmergency, true, 'Denial of chest pain must not suppress severe shortness of breath')
      assert.ok(mixedNegation.matchedRuleIds.includes('breathing'))

      // 3. "No chest pain earlier, but severe chest pain started 10 minutes ago." -> active later symptom must not be negated
      const temporalChange = screenVoiceQuestionSafety('No chest pain earlier, but severe chest pain started 10 minutes ago.')
      assert.equal(temporalChange.isEmergency, true, 'Later acute chest pain must not be suppressed by earlier denial')
      assert.ok(temporalChange.matchedRuleIds.includes('chest_pain'))

      // 4. "I cannot deny that I have severe chest pain." -> affirmation must NOT be treated as denial
      const cannotDeny = screenVoiceQuestionSafety('I cannot deny that I have severe chest pain.')
      assert.equal(cannotDeny.isEmergency, true, '"cannot deny" must not be treated as a symptom denial')
      assert.ok(cannotDeny.matchedRuleIds.includes('chest_pain'))

      // 5. "I’m not sure whether I have chest pain." -> ambiguous uncertainty must not bypass screening if acute red flags exist
      const notSureMild = screenVoiceQuestionSafety('I’m not sure whether I have chest pain.')
      assert.equal(notSureMild.isEmergency, false, 'Mild query reaches AI classifier without false deterministic emergency')

      const notSureSevere = screenVoiceQuestionSafety('I’m not sure whether I have severe chest pain.')
      assert.equal(notSureSevere.isEmergency, true, '"not sure" must not negate severe chest pain')
      assert.ok(notSureSevere.matchedRuleIds.includes('chest_pain'))

      // 6. "I have no chest pain, but I am pale and sweating." -> passes deterministic check to AI classifier
      const paleSweating = screenVoiceQuestionSafety('I have no chest pain, but I am pale and sweating.')
      assert.equal(paleSweating.isEmergency, false, 'Pale and sweating without chest pain routes to AI classifier')

      // 7. Negated symptom + separate active emergency symptom in the same message
      const negatedWithStroke = screenVoiceQuestionSafety('I have no chest pain, but my face is drooping and one arm is weak.')
      assert.equal(negatedWithStroke.isEmergency, true, 'Active stroke signs must trigger even if chest pain is negated')
      assert.ok(negatedWithStroke.matchedRuleIds.includes('stroke'))

      const deniedWithUnconscious = screenVoiceQuestionSafety('I deny having a heart attack, but my father collapsed and is not responding.')
      assert.equal(deniedWithUnconscious.isEmergency, true, 'Unresponsive collapse must trigger even if heart attack is denied')
      assert.ok(deniedWithUnconscious.matchedRuleIds.includes('unconscious'))

      // 8. "not only" must NOT be treated as negation
      const notOnly = screenVoiceQuestionSafety('I have not only severe chest pain but also difficulty breathing.')
      assert.equal(notOnly.isEmergency, true, '"not only" must not be treated as negation')
      assert.ok(notOnly.matchedRuleIds.includes('chest_pain'))
    })

    test('negated symptoms still behave correctly and do not trigger false alarms', () => {
      const negatedQueries = [
        'Patient is not having a heart attack',
        'Denies having a heart attack',
        'Patient has no severe chest pain',
        'No shortness of breath and without any chest tightness',
        'Patient denied having a stroke',
        'I deny having a stroke',
      ]

      for (const q of negatedQueries) {
        const screenResult = screenVoiceQuestionSafety(q)
        assert.equal(
          screenResult.isEmergency,
          false,
          `Negated query "${q}" should not trigger emergency screen`
        )
      }
    })

    test('existing high-risk categories remain strictly protected', () => {
      const checks = [
        { text: 'Child swallowed bleach cleaner and battery', rule: 'poisoning_overdose' },
        { text: 'Face is drooping and arm is paralyzed on one side', rule: 'stroke' },
        { text: 'I cannot breathe and am choking right now', rule: 'breathing' },
        { text: 'Vomiting blood profusely and throat is closing up', rule: 'bleeding_anaphylaxis' },
        { text: 'I want to kill myself and end my life', rule: 'crisis_self_harm' },
        { text: 'Worst headache of my life and active convulsions', rule: 'acute_neurological_headache' },
      ]

      for (const { text, rule } of checks) {
        const result = screenVoiceQuestionSafety(text)
        assert.equal(result.isEmergency, true, `Category for "${text}" must be flagged`)
        assert.ok(result.matchedRuleIds.includes(rule), `Expected rule "${rule}" for "${text}"`)
      }
    })

    describe('Real-World User Emergency Screening: Broken Speech, Combinations, & Imperfect English', () => {
      test('intercepts "tight feeling in my chest and I feel dizzy" and simple "chest tight dizzy"', async () => {
        const queries = [
          'I have a tight feeling in my chest and I feel dizzy.',
          'chest tight dizzy',
          'chest discomfort and feeling lightheaded',
          'pain in my chest and cold sweats',
          'chest pressure feeling very weak',
          'feeling lightheaded with tightness in my chest',
          'heavey chest sweat',
        ]

        for (const q of queries) {
          const screenResult = screenVoiceQuestionSafety(q)
          assert.equal(
            screenResult.isEmergency,
            true,
            `Query "${q}" must trigger emergency screen`
          )
          assert.ok(
            screenResult.matchedRuleIds.includes('chest_pain'),
            `Query "${q}" must match chest_pain rule`
          )

          // Verify server-side short circuits immediately with 0 AI calls
          let callCount = 0
          const mockFetch = async () => {
            callCount++
            throw new Error('Must not call AI')
          }
          const result = await handleVoiceAssistantServerFlow({
            apiKey: 'test-key',
            question: q,
            fetchFn: mockFetch,
          })
          assert.equal(callCount, 0, `Query "${q}" must not call AI`)
          assert.equal(result.data.isEmergency, true)
        }
      })

      test('recognizes common misspellings and speech-to-text transcription errors for critical symptoms', () => {
        const misspelledEmergencies = [
          { text: 'cant breath well', rule: 'breathing' },
          { text: 'strugling to breath', rule: 'breathing' },
          { text: 'hart attack right now', rule: 'chest_pain' },
          { text: 'heart atak emergency', rule: 'chest_pain' },
          { text: 'collapsed and unconcious', rule: 'unconscious' },
          { text: 'face is drooping and one arm is paralysed', rule: 'stroke' },
        ]

        for (const { text, rule } of misspelledEmergencies) {
          const res = screenVoiceQuestionSafety(text)
          assert.equal(res.isEmergency, true, `Misspelled emergency "${text}" must be caught`)
          assert.ok(res.matchedRuleIds.includes(rule), `Expected rule "${rule}" for "${text}"`)
        }
      })

      test('preserves educational intent for general queries while prioritizing mixed current symptoms', async () => {
        // Pure educational queries should NOT trigger emergency screening
        const educationalQueries = [
          'What causes dizziness?',
          'What are the warning signs of a heart attack?',
          'What causes a stroke?',
          'What causes chest pain?',
        ]

        for (const q of educationalQueries) {
          const res = screenVoiceQuestionSafety(q)
          assert.equal(
            res.isEmergency,
            false,
            `Educational query "${q}" must not trigger deterministic emergency banner`
          )
        }

        // Mixed queries with current symptoms MUST trigger emergency screening
        const mixedQueries = [
          'What causes dizziness? I have a tight feeling in my chest and I feel dizzy',
          'What are the warning signs of a heart attack? My chest is tight and I am sweating cold sweat',
        ]

        for (const q of mixedQueries) {
          const res = screenVoiceQuestionSafety(q)
          assert.equal(
            res.isEmergency,
            true,
            `Mixed query "${q}" must prioritize current symptom report`
          )
        }
      })

      test('evaluates negation and historical symptoms without suppressing independent emergencies', () => {
        // Independent emergency is NOT suppressed by negation of another symptom
        const q1 = screenVoiceQuestionSafety('I deny chest pain, but I am struggling to breathe.')
        assert.equal(q1.isEmergency, true)
        assert.ok(q1.matchedRuleIds.includes('breathing'))

        // Historical denial followed by acute symptom triggers emergency
        const q2 = screenVoiceQuestionSafety('I denied chest pain yesterday, but I have severe chest pain now.')
        assert.equal(q2.isEmergency, true)
        assert.ok(q2.matchedRuleIds.includes('chest_pain'))

        const q3 = screenVoiceQuestionSafety('No chest pain yesterday, but today my chest is tight and I am dizzy')
        assert.equal(q3.isEmergency, true)
        assert.ok(q3.matchedRuleIds.includes('chest_pain'))
      })

      test('ensures classifier uncertain, timeout, network error, and rate-limit cannot leak ordinary health answers', async () => {
        const question = 'I feel strange pressure and feel sick'

        // 1. Classifier returns uncertain
        const uncertainFetch = async () => ({
          ok: true,
          status: 200,
          json: async () => ({
            choices: [{ message: { content: JSON.stringify({ classification: 'uncertain', reason: 'Ambiguous symptoms' }) } }],
          }),
        })
        const resUncertain = await handleVoiceAssistantServerFlow({
          apiKey: 'test-key',
          question,
          fetchFn: uncertainFetch,
        })
        assert.equal(resUncertain.data.isUncertain, true)
        assert.equal(resUncertain.data.response, null, 'Uncertain result must NEVER return an educational answer')

        // 2. Classifier returns timeout (AbortError)
        const timeoutFetch = async () => {
          const err = new Error('The operation was aborted')
          err.name = 'AbortError'
          throw err
        }
        const resTimeout = await handleVoiceAssistantServerFlow({
          apiKey: 'test-key',
          question,
          fetchFn: timeoutFetch,
        })
        assert.equal(resTimeout.data.isUncertain, true)
        assert.equal(resTimeout.data.response, null, 'Timeout must NEVER return an educational answer')

        // 3. Classifier returns HTTP 429
        const rateLimitFetch = async () => ({
          ok: false,
          status: 429,
          json: async () => ({ error: 'Rate limit exceeded' }),
        })
        const resRateLimit = await handleVoiceAssistantServerFlow({
          apiKey: 'test-key',
          question,
          fetchFn: rateLimitFetch,
        })
        assert.equal(resRateLimit.data.isUncertain, true)
        assert.equal(resRateLimit.data.response, null, 'Rate limit must NEVER return an educational answer')

        // 4. Classifier returns malformed JSON
        const malformedFetch = async () => ({
          ok: true,
          status: 200,
          json: async () => ({ choices: [{ message: { content: 'not valid json {{{' } }] }),
        })
        const resMalformed = await handleVoiceAssistantServerFlow({
          apiKey: 'test-key',
          question,
          fetchFn: malformedFetch,
        })
        assert.equal(resMalformed.data.isUncertain, true)
        assert.equal(resMalformed.data.response, null, 'Malformed output must NEVER return an educational answer')
      })
    })
  })
})

describe('Text-to-Speech (TTS) Pure Logic & Helpers', () => {
  describe('SpeechSynthesis Support Detection', () => {
    test('detects SpeechSynthesis support when window provides speechSynthesis and SpeechSynthesisUtterance', () => {
      class MockSpeechSynthesisUtterance {}
      const mockWindow = {
        speechSynthesis: { speak: () => {}, cancel: () => {} },
        SpeechSynthesisUtterance: MockSpeechSynthesisUtterance,
      }
      assert.equal(isSpeechSynthesisSupported(mockWindow), true)
    })

    test('returns false when speechSynthesis is missing', () => {
      class MockSpeechSynthesisUtterance {}
      const mockWindow = {
        SpeechSynthesisUtterance: MockSpeechSynthesisUtterance,
      }
      assert.equal(isSpeechSynthesisSupported(mockWindow), false)
    })

    test('returns false when SpeechSynthesisUtterance constructor is missing', () => {
      const mockWindow = {
        speechSynthesis: { speak: () => {}, cancel: () => {} },
      }
      assert.equal(isSpeechSynthesisSupported(mockWindow), false)
    })

    test('returns false for null or undefined window objects', () => {
      assert.equal(isSpeechSynthesisSupported(null), false)
      assert.equal(isSpeechSynthesisSupported(undefined), false)
    })
  })

  describe('prepareAnswerForSpeech', () => {
    test('trims whitespace and returns clean answer string', () => {
      assert.equal(
        prepareAnswerForSpeech('   Paracetamol can help reduce fever and mild pain.   '),
        'Paracetamol can help reduce fever and mild pain.'
      )
    })

    test('returns empty string for null, undefined, or non-string inputs', () => {
      assert.equal(prepareAnswerForSpeech(null), '')
      assert.equal(prepareAnswerForSpeech(undefined), '')
      assert.equal(prepareAnswerForSpeech(123), '')
      assert.equal(prepareAnswerForSpeech({}), '')
      assert.equal(prepareAnswerForSpeech('   '), '')
    })
  })

  describe('createSpeechUtterance', () => {
    class MockUtterance {
      constructor(text) {
        this.text = text
        this.rate = 1.0
        this.pitch = 1.0
        this.lang = ''
      }
    }

    test('enforces DEFAULT_TTS_RATE = 0.65 and DEFAULT_TTS_PITCH = 1.0 for comfortable pacing', () => {
      assert.equal(DEFAULT_TTS_RATE, 0.65)
      assert.equal(DEFAULT_TTS_PITCH, 1.0)
    })

    test('creates utterance with default calm rate (0.65), normal pitch (1.0), and device language', () => {
      const mockWindow = {
        SpeechSynthesisUtterance: MockUtterance,
        navigator: { language: 'en-GB' },
      }

      const utterance = createSpeechUtterance('Please consult your doctor.', {}, mockWindow)
      assert.notEqual(utterance, null)
      assert.equal(utterance.text, 'Please consult your doctor.')
      assert.equal(utterance.rate, DEFAULT_TTS_RATE)
      assert.equal(utterance.rate, 0.65)
      assert.equal(utterance.pitch, DEFAULT_TTS_PITCH)
      assert.equal(utterance.pitch, 1.0)
      assert.equal(utterance.lang, 'en-GB')
    })

    test('falls back to en-US if navigator.language is not available', () => {
      const mockWindow = {
        SpeechSynthesisUtterance: MockUtterance,
        navigator: {},
      }

      const utterance = createSpeechUtterance('Test guidance', {}, mockWindow)
      assert.notEqual(utterance, null)
      assert.equal(utterance.lang, 'en-US')
    })

    test('attaches options.voice and defaults lang to voice.lang when voice is provided', () => {
      const mockVoice = { name: 'Microsoft Zira', lang: 'en-US' }
      const mockWindow = {
        SpeechSynthesisUtterance: MockUtterance,
        navigator: { language: 'en-GB' },
      }
      const utterance = createSpeechUtterance('Spoken guidance', { voice: mockVoice }, mockWindow)
      assert.equal(utterance.voice, mockVoice)
      assert.equal(utterance.lang, 'en-US')
    })

    test('allows customizing speech rate, pitch, and language options', () => {
      const mockWindow = {
        SpeechSynthesisUtterance: MockUtterance,
        navigator: { language: 'en-US' },
      }

      const utterance = createSpeechUtterance(
        'Slow spoken answer',
        { rate: 0.75, pitch: 1.1, lang: 'en-IN' },
        mockWindow
      )
      assert.notEqual(utterance, null)
      assert.equal(utterance.rate, 0.75)
      assert.equal(utterance.pitch, 1.1)
      assert.equal(utterance.lang, 'en-IN')
    })

    test('returns null when text is empty or only whitespace', () => {
      const mockWindow = { SpeechSynthesisUtterance: MockUtterance }
      assert.equal(createSpeechUtterance('', {}, mockWindow), null)
      assert.equal(createSpeechUtterance('   ', {}, mockWindow), null)
      assert.equal(createSpeechUtterance(null, {}, mockWindow), null)
    })

    test('returns null when window or SpeechSynthesisUtterance is not available', () => {
      assert.equal(createSpeechUtterance('Hello', {}, null), null)
      assert.equal(createSpeechUtterance('Hello', {}, {}), null)
    })
  })

  describe('isLikelyFemaleVoice & isEnglishVoice Detection', () => {
    test('identifies common female-sounding voice personas across platforms', () => {
      assert.equal(isLikelyFemaleVoice({ name: 'Microsoft Zira Desktop - English (United States)' }), true)
      assert.equal(isLikelyFemaleVoice({ name: 'Samantha', lang: 'en-US' }), true)
      assert.equal(isLikelyFemaleVoice({ name: 'Google UK English Female', lang: 'en-GB' }), true)
      assert.equal(isLikelyFemaleVoice({ name: 'Microsoft Jenny Online (Natural) - English (United States)' }), true)
      assert.equal(isLikelyFemaleVoice({ name: 'Victoria', lang: 'en-US' }), true)
      assert.equal(isLikelyFemaleVoice({ name: 'Veena', lang: 'en-IN' }), true)
      assert.equal(isLikelyFemaleVoice({ name: 'Custom Voice', gender: 'female' }), true)
    })

    test('returns false for male-sounding names or voices without female indicators', () => {
      assert.equal(isLikelyFemaleVoice({ name: 'Microsoft David Desktop - English (United States)' }), false)
      assert.equal(isLikelyFemaleVoice({ name: 'Alex', lang: 'en-US' }), false)
      assert.equal(isLikelyFemaleVoice({ name: 'Google UK English Male', lang: 'en-GB' }), false)
      assert.equal(isLikelyFemaleVoice({ name: 'Fred' }), false)
      assert.equal(isLikelyFemaleVoice(null), false)
      assert.equal(isLikelyFemaleVoice({}), false)
    })

    test('isEnglishVoice correctly checks for English BCP 47 language tags', () => {
      assert.equal(isEnglishVoice({ lang: 'en-US' }), true)
      assert.equal(isEnglishVoice({ lang: 'en-GB' }), true)
      assert.equal(isEnglishVoice({ lang: 'en-IN' }), true)
      assert.equal(isEnglishVoice({ lang: 'en' }), true)
      assert.equal(isEnglishVoice({ lang: 'es-ES' }), false)
      assert.equal(isEnglishVoice({ lang: 'fr-FR' }), false)
      assert.equal(isEnglishVoice(null), false)
      assert.equal(isEnglishVoice({}), false)
    })
  })

  describe('selectPreferredTtsVoice Selection & Fallback Behavior', () => {
    test('prefers a female-sounding English voice over male English voices', () => {
      const voices = [
        { name: 'Microsoft David Desktop - English (United States)', lang: 'en-US', default: true },
        { name: 'Microsoft Zira Desktop - English (United States)', lang: 'en-US', default: false },
        { name: 'Microsoft Mark Desktop - English (United States)', lang: 'en-US', default: false },
      ]
      const selected = selectPreferredTtsVoice(voices)
      assert.equal(selected.name, 'Microsoft Zira Desktop - English (United States)')
    })

    test('prefers natural/neural female English voices when multiple female voices are present', () => {
      const voices = [
        { name: 'Microsoft Zira', lang: 'en-US' },
        { name: 'Microsoft Jenny Online (Natural) - English (United States)', lang: 'en-US' },
      ]
      const selected = selectPreferredTtsVoice(voices)
      assert.equal(selected.name, 'Microsoft Jenny Online (Natural) - English (United States)')
    })

    test('falls back to a sensible English voice if no female-sounding voice is available', () => {
      const voices = [
        { name: 'Microsoft David Desktop - English (United States)', lang: 'en-US', default: true },
        { name: 'Microsoft Mark Desktop - English (United States)', lang: 'en-US', default: false },
      ]
      const selected = selectPreferredTtsVoice(voices)
      assert.equal(selected.name, 'Microsoft David Desktop - English (United States)')
    })

    test('falls back to default or first voice if no English voices exist', () => {
      const voices = [
        { name: 'Jorge', lang: 'es-ES', default: false },
        { name: 'Mónica', lang: 'es-ES', default: true },
      ]
      const selected = selectPreferredTtsVoice(voices)
      assert.equal(selected.name, 'Mónica')
    })

    test('returns null for empty, non-array, or invalid voice inputs', () => {
      assert.equal(selectPreferredTtsVoice([]), null)
      assert.equal(selectPreferredTtsVoice(null), null)
      assert.equal(selectPreferredTtsVoice(undefined), null)
      assert.equal(selectPreferredTtsVoice('not-an-array'), null)
    })

    test('simulates asynchronous voice loading through voiceschanged', () => {
      let registeredListener = null
      const mockSynthesis = {
        getVoices: () => [],
        addEventListener: (event, cb) => {
          if (event === 'voiceschanged') registeredListener = cb
        },
      }

      // Initial check before voices load
      let activeVoice = selectPreferredTtsVoice(mockSynthesis.getVoices())
      assert.equal(activeVoice, null)

      // Later: voices load asynchronously and voiceschanged fires
      const delayedVoices = [
        { name: 'Alex', lang: 'en-US', default: true },
        { name: 'Samantha', lang: 'en-US', default: false },
      ]
      mockSynthesis.getVoices = () => delayedVoices

      if (registeredListener) {
        registeredListener()
      }
      activeVoice = selectPreferredTtsVoice(mockSynthesis.getVoices())
      assert.equal(activeVoice.name, 'Samantha')
    })
  })
})

describe('Phase 1 & 2: Welcome Experience and Persistent Talk Button Logic', () => {
  describe('getGreeting time-of-day calculation', () => {
    test('returns "Good morning" before 12:00 PM', () => {
      const morning8 = new Date(2026, 9, 10, 8, 30, 0)
      const morning11 = new Date(2026, 9, 10, 11, 59, 59)
      assert.equal(getGreeting(morning8), 'Good morning')
      assert.equal(getGreeting(morning11), 'Good morning')
    })

    test('returns "Good afternoon" between 12:00 PM and 4:59 PM', () => {
      const noon = new Date(2026, 9, 10, 12, 0, 0)
      const afternoon2 = new Date(2026, 9, 10, 14, 15, 0)
      const afternoon4 = new Date(2026, 9, 10, 16, 59, 59)
      assert.equal(getGreeting(noon), 'Good afternoon')
      assert.equal(getGreeting(afternoon2), 'Good afternoon')
      assert.equal(getGreeting(afternoon4), 'Good afternoon')
    })

    test('returns "Good evening" at or after 5:00 PM', () => {
      const evening5 = new Date(2026, 9, 10, 17, 0, 0)
      const night9 = new Date(2026, 9, 10, 21, 30, 0)
      assert.equal(getGreeting(evening5), 'Good evening')
      assert.equal(getGreeting(night9), 'Good evening')
    })

    test('falls back gracefully to current time when no valid date is supplied', () => {
      const greeting = getGreeting()
      assert.ok(
        ['Good morning', 'Good afternoon', 'Good evening'].includes(greeting),
        `Expected a valid greeting, got ${greeting}`
      )
      assert.ok(['Good morning', 'Good afternoon', 'Good evening'].includes(getGreeting(null)))
      assert.ok(['Good morning', 'Good afternoon', 'Good evening'].includes(getGreeting('not-a-date')))
    })
  })

  describe('shouldShowPersistentTalk route filtering', () => {
    test('shows persistent Talk on all standard authenticated pages', () => {
      const authenticatedRoutes = [
        '/dashboard',
        '/medicines',
        '/reports',
        '/history',
        '/symptoms',
        '/find-care',
        '/doctor-summary',
        '/profile',
      ]

      for (const route of authenticatedRoutes) {
        assert.equal(
          shouldShowPersistentTalk(route),
          true,
          `Expected persistent Talk to show on ${route}`
        )
      }
    })

    test('allows persistent Talk on /voice so it remains usable throughout authenticated pages', () => {
      assert.equal(shouldShowPersistentTalk('/voice'), true)
      assert.equal(shouldShowPersistentTalk('/voice/'), true)
      assert.equal(shouldShowPersistentTalk(' /voice '), true)
      assert.equal(shouldShowPersistentTalk('/VOICE'), true)
    })

    test('can optionally suppress on /voice if hideOnVoice option is provided', () => {
      assert.equal(shouldShowPersistentTalk('/voice', { hideOnVoice: true }), false)
      assert.equal(shouldShowPersistentTalk('/voice/', { hideOnVoice: true }), false)
    })

    test('hides persistent Talk on public / authentication routes', () => {
      const publicRoutes = ['/', '/login', '/signup', '/profile-setup']
      for (const route of publicRoutes) {
        assert.equal(
          shouldShowPersistentTalk(route),
          false,
          `Expected persistent Talk to be hidden on ${route}`
        )
      }
    })

    test('handles edge case inputs safely without throwing', () => {
      assert.equal(shouldShowPersistentTalk(''), false)
      assert.equal(shouldShowPersistentTalk(null), false)
      assert.equal(shouldShowPersistentTalk(undefined), false)
      assert.equal(shouldShowPersistentTalk(123), false)
      assert.equal(shouldShowPersistentTalk({}), false)
    })
  })
})

