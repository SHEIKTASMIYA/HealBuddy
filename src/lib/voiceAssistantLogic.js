/**
 * HealBuddy Voice Assistant Pure Logic & Helpers
 *
 * Provides browser capability detection, error normalization,
 * transcript assembly, non-diagnostic question preparation, and
 * deterministic emergency safety screening.
 */

export const SUBMISSION_NOTICE =
  'Your question is ready. AI responses are not connected yet.'

export const PRIVACY_NOTICE =
  "Microphone access starts only when you tap the microphone button. Browser speech recognition processes audio through your browser vendor's speech service."

export const UNSUPPORTED_NOTICE =
  'Voice recognition is not supported in this browser. You can type your questions in the box below.'

export const EMERGENCY_ALERT_HEADER =
  'Immediate Emergency Medical Care Advised'

export const EMERGENCY_DISCLAIMER =
  'Notice: This automated safety screen checks for emergency keywords but is not a medical diagnosis and has not been clinically validated. It may miss emergencies. Do not delay seeking emergency medical help.'

export const EXAMPLE_QUESTIONS = [
  'What does this word in my report mean?',
  'What should I ask my doctor about this medicine?',
  'What kind of doctor should I see for a long-lasting cough?',
  'Can I take this medication with food?',
]

export const STATUS_MESSAGES = {
  idle: 'Ready to listen or accept typed questions.',
  listening: 'Listening... speak your question now. Tap Stop or the microphone when done.',
  stopped: 'Listening stopped. You can review and edit your question below.',
  ready: 'Your question is ready. Review or edit below.',
  unsupported: 'Voice recognition is not supported in this browser. You can type your question in the text box below.',
}

/**
 * Emergency indicator rule definitions for deterministic safety screening.
 *
 * Reputable clinical guidelines consulted for red-flag terminology:
 * NHS (UK), WHO, NIH / MedlinePlus, Mayo Clinic.
 *
 * NOTE: This is a conservative, non-diagnostic rule-based screen. It is
 * not clinically validated and does not replace professional clinical assessment.
 */
/**
 * Emergency indicator rule definitions for deterministic safety screening.
 *
 * Reputable clinical guidelines consulted for red-flag terminology:
 * NHS (UK), WHO, NIH / MedlinePlus, Mayo Clinic.
 *
 * NOTE: This is a conservative, non-diagnostic rule-based screen. It is
 * not clinically validated and does not replace professional clinical assessment.
 */
export const EMERGENCY_SCREEN_RULES = [
  {
    id: 'breathing',
    label: 'Severe breathing difficulty',
    pattern:
      /\b((can['’]?t|cannot|cant|cnt|unable\s+to|struggling\s+to|strugling\s+to|having\s+trouble\s+(with|to)|hard\s+to)\s+(to\s+)?(breathe?|breth|breathing)|(struggling|strugling|fighting|gasping)\s+for\s+(air|breath|breth)|(can['’]?t|cannot|cant|cnt|unable\s+to)\s+(catch\s+(my\s+)?breath|get\s+enough\s+air)|(severe|acute)\s+(shortness\s+of\s+breath|difficulty\s+breathing|breathlessness)|((i\s+(am|have|feel|got)|i['’]?m|feeling)\s+(shortness\s+of\s+breath|breathlessness))|(i\s+am|i['’]?m|feeling)\s+short\s+of\s+(breath|breth)|short\s+of\s+(breath|breth)\s+(right\s+now|now|badly|severely|sudden(ly)?)|suffocating|choking)\b/i,
    reason: 'Severe difficulty breathing or acute shortness of breath reported.',
  },
  {
    id: 'unconscious',
    label: 'Loss of consciousness or unresponsiveness',
    pattern:
      /\b(unconscious|unconcious|unresponsive|passed\s+out|blacked\s+out|(unable\s+to|won['’]?t|cannot|cant|cnt|can['’]?t)\s+wake(\s+up)?|not\s+waking\s+up|loss\s+of\s+consciousness|collapsed\s+and\s+(is\s+|was\s+|are\s+)?(not\s+responding|unresponsive|unconscious|unconcious|not\s+breathing)|collapsed?\s+(and\s+)?(not\s+breathing|unresponsive))\b/i,
    reason: 'Loss of consciousness, fainting, or inability to wake up reported.',
  },
  {
    id: 'stroke',
    label: 'Stroke warning signs (FAST)',
    pattern:
      /\b((face|facial|mouth)\s+(is\s+|was\s+)?drooping|(droop|drooping)\s+(face|facial|mouth|smile)|(drooping|droop)\s+(on|of)\s+one\s+side|speech\s+(is\s+|was\s+)?(slurred|slurring)|(slurred|slurring)\s+speech|(sudden(ly)?\s+)?(can['’]?t|cannot|cant|unable\s+to|trouble|difficulty)\s+(speak(ing)?(\s+clearly)?|talk(ing)?)|(cannot|can['’]?t|cant|unable\s+to)\s+form\s+words|(sudden(ly)?\s+)?(weakness|numbness|paralysis|paralyzed|paralysed)\s+(in|on)\s+one\s+side|(can['’]?t|cannot|cant|unable\s+to)\s+(move|lift|raise)\s+(my|one|their|the)\s+arm|(one\s+)?arm\s+(is\s+|feels\s+)?(weak|numb|paralyzed|paralysed)|sudden\s+(loss\s+of\s+vision|blindness)\s+in\s+one\s+eye|((having|got|suffering(\s+from)?|in|went\s+into)\s+(a\s+)?(stroke|mini[- ]?stroke|tia)|(think|believes?|suspect(ed|ing)?|fear(ed|ing)?|worried\s+about)\s+(i\s+am|i['’]?m|he\s+is|he['’]?s|she\s+is|she['’]?s|my\s+[a-z]+|someone\s+is|i\s+might\s+be|it['’]?s|this\s+is)?\s*(having|getting)?\s*(a\s+)?(stroke|mini[- ]?stroke|tia)|(could\s+(this|it)\s+be|might\s+be|is\s+(this|it|he|she|my\s+[a-z]+|someone))\s+(having\s+)?(a\s+)?(stroke|mini[- ]?stroke|tia)|(stroke|mini[- ]?stroke|tia)\s+(right\s+now|now|just\s+now|happening|emergency)))\b/i,
    reason: 'Stroke warning signs reported (such as facial drooping, one-sided weakness, or slurred speech).',
  },
  {
    id: 'chest_pain',
    label: 'Severe chest pain or suspected heart attack',
    pattern:
      /\b((crushing|severe|sharp|heavy|tight|intense|unbearable|terrible|excruciating|worsening|really\s+bad)\s+chest\s+(pain|pressure|presure|tightness|tite|heaviness|discomfort|ache)|(crushing|severe|sharp|heavy|tight|intense|unbearable|terrible|excruciating|worsening)\s+(pain|pressure|presure|tightness|tite|heaviness|discomfort|ache)\s+in\s+((the\s+)?(center|middle)\s+of\s+)?(my|the|his|her)?\s*chest|pain\s+in\s+((the\s+)?(center|middle)\s+of\s+)?(my|the|his|her)?\s*chest\s+(radiating|spreading)\s+to\s+(left\s+)?(arm|jaw|neck|back)|chest\s+pain\s+(radiating|spreading)\s+to\s+(left\s+)?(arm|jaw|neck|back)|(elephant\s+sitting\s+on\s+(my|the)?\s*chest|chest\s+feels\s+(crushed|squeezed))|chest\s+(is\s+)?(hurting|hurts)\s+(really\s+|very\s+)?(bad|badly|terribly|severely)|((having|get|getting|got|suffering(\s+from)?|in|went\s+into)\s+(a\s+)?(he?art\s+att?a[ck]{1,2}|myocardial\s+infarction|cardiac\s+arrest)|(think|believes?|suspect(ed|ing)?|fear(ed|ing)?|worried\s+about)\s+(i\s+am|i['’]?m|he\s+is|he['’]?s|she\s+is|she['’]?s|my\s+[a-z]+|someone\s+is|i\s+might\s+be|it['’]?s|this\s+is)?\s*(having|getting)?\s*(a\s+)?(he?art\s+att?a[ck]{1,2}|myocardial\s+infarction|cardiac\s+arrest)|(could\s+(this|it)\s+be|might\s+be|is\s+(this|it|he|she|my\s+[a-z]+|someone))\s+(having\s+)?(a\s+)?(he?art\s+att?a[ck]{1,2}|myocardial\s+infarction|cardiac\s+arrest)|(he?art\s+att?a[ck]{1,2}|cardiac\s+arrest)\s+(right\s+now|now|just\s+now|happening|emergency))|(((chest\s+(is\s+|feels\s+)?(tight|heavy|crushed|squeezed|painful|hurting|burning|bad)|(tight|heavy|heavey|crushing|squeezing|severe)\s+chest|chest\s+(pain|tight(ness)?|tite|pressure|presure|heav(y|iness)|heavey|discomfort|ache|hurts?|hurting)|(tight(ness)?|tite|heav(y|iness)|heavey|pressure|presure|pain|discomfort|ache|squeezing|crushing|burning)\s+(feeling\s+|sensation\s+)?in\s+((the|my|his|her)\s+)?chest)[\s\w,.-]{0,40}?\b((dizz(y|iness)|dizy|diziness|lightheaded(ness)?|feeling\s+faint|faint(ing|ed)?|passed\s+out|blacking\s+out)|(sweat(ing|y)?|cold\s+sweat(s)?|perspiring)|(short(ness)?\s+of\s+breath|breathless(ness)?|struggling\s+to\s+breathe?|strugling\s+to\s+breathe?|can['’]?t\s+breathe?|cant\s+breathe?|cnt\s+breathe?|cannot\s+breathe?|difficulty\s+breathing|trouble\s+breathing|hard\s+to\s+breathe?)|(nausea|nauseous|vomit(ing)?)|((sudden\s+|severe\s+)?weakness|feeling\s+(very\s+)?weak)))|(((dizz(y|iness)|dizy|diziness|lightheaded(ness)?|feeling\s+faint|faint(ing|ed)?|passed\s+out|blacking\s+out)|(sweat(ing|y)?|cold\s+sweat(s)?|perspiring)|(short(ness)?\s+of\s+breath|breathless(ness)?|struggling\s+to\s+breathe?|strugling\s+to\s+breathe?|can['’]?t\s+breathe?|cant\s+breathe?|cnt\s+breathe?|cannot\s+breathe?|difficulty\s+breathing|trouble\s+breathing|hard\s+to\s+breathe?)|(nausea|nauseous|vomit(ing)?)|((sudden\s+|severe\s+)?weakness|feeling\s+(very\s+)?weak))[\s\w,.-]{0,40}?\b(chest\s+(is\s+|feels\s+)?(tight|heavy|crushed|squeezed|painful|hurting|burning|bad)|(tight|heavy|heavey|crushing|squeezing|severe)\s+chest|chest\s+(pain|tight(ness)?|tite|pressure|presure|heav(y|iness)|heavey|discomfort|ache|hurts?|hurting)|(tight(ness)?|tite|heav(y|iness)|heavey|pressure|presure|pain|discomfort|ache|squeezing|crushing|burning)\s+(feeling\s+|sensation\s+)?in\s+((the|my|his|her)\s+)?chest))))\b/i,
    reason: 'Severe chest pain, crushing chest pressure, or suspected heart attack signs reported.',
  },
  {
    id: 'bleeding_anaphylaxis',
    label: 'Acute severe bleeding or anaphylaxis',
    pattern:
      /\b((coughing|cough|vomiting|vomit)\s+(up\s+)?blood|uncontrolled\s+bleeding|bleeding\s+(profusely|won['’]?t\s+stop)|cannot\s+stop\s+(the\s+)?bleeding|(throat|tongue)\s+(is\s+|was\s+)?swelling|swelling\s+(in|of)\s+(the\s+)?(throat|tongue)|throat\s+closing(\s+up)?|anaphylax(is|ic)|severe\s+allergic\s+reaction)\b/i,
    reason: 'Signs of severe acute bleeding, rapid throat swelling, or anaphylaxis reported.',
  },
  {
    id: 'poisoning_overdose',
    label: 'Suspected poisoning or overdose',
    pattern:
      /\b((swallowed|drank|ingested|consumed|took)\s+(poison|bleach|cleaner|chemical|battery|acid|pesticide|antifreeze|toxic\s+substance)|(drug\s+overdose|overdosed|overdose\s+on\s+pills|took\s+(an\s+overdose|all\s+(my|the)\s+pills|too\s+many\s+pills)|accidental\s+poisoning|poison\s+control))\b/i,
    reason: 'Suspected poisoning, toxic substance ingestion, or medication overdose reported.',
    emergencyContact: {
      number: '112',
      description: 'Emergency Response Support System (112 in India) / National Poisons Information Centre',
    },
  },
  {
    id: 'crisis_self_harm',
    label: 'Self-harm or suicide crisis',
    pattern:
      /\b(suicid(e|al)|kill(ing)?\s+myself|end(ing)?\s+my\s+life|want\s+to\s+die|harm(ing)?\s+myself|take\s+my\s+own\s+life|slit(ting)?\s+(my\s+)?wrists?)\b/i,
    reason: 'Self-harm, suicidal thoughts, or acute emotional crisis reported.',
    guidance:
      'If you are feeling overwhelmed, having thoughts of harming yourself, or in immediate distress, please reach out for help right now. You are not alone. Please contact emergency services or the national mental health crisis helpline immediately.',
    emergencyContact: {
      number: '112',
      helpline: '14416',
      description: 'Emergency 112 or Tele-MANAS Mental Health Helpline 14416 (India)',
    },
  },
  {
    id: 'acute_neurological_headache',
    label: 'Sudden severe headache or acute neurological emergency',
    pattern:
      /\b((worst\s+headache\s+of\s+my\s+life|thunderclap\s+headache|sudden\s+explosive\s+headache)|(severe\s+headache\s+and\s+(stiff\s+neck|confusion|cannot\s+move|trouble\s+walking))|having\s+a\s+seizure|active\s+convulsions)\b/i,
    reason: 'Sudden excruciating headache ("worst headache of life"), active seizure, or acute neurological warning signs reported.',
  },
]

/**
 * Checks whether a matched symptom occurrence is explicitly negated by preceding context.
 * e.g., "no chest pain", "patient denies difficulty breathing", "without any shortness of breath".
 *
 * @param {string} text - Full query text
 * @param {number} matchIndex - Index where the symptom match begins
 * @returns {boolean} True if the match is explicitly preceded by a negation phrase
 */
export function isMatchNegated(text, matchIndex) {
  if (typeof text !== 'string' || matchIndex <= 0) return false
  const prefix = text.slice(0, matchIndex).trim().toLowerCase()
  const trailingPrefix = prefix.slice(-35)

  // Guard against phrases that sound like negations but are NOT clear denials:
  // e.g. "I cannot deny that I have...", "not only chest pain", "not sure whether I have..."
  if (
    /\b(cannot|can['’]?t|cant|unable\s+to|hard\s+to|not|never)\s+(deny|denies|denied)\b/i.test(
      trailingPrefix
    ) ||
    /\bnot\s+only\b/i.test(trailingPrefix) ||
    /\b(not\s+sure|unsure)\b/i.test(trailingPrefix)
  ) {
    return false
  }

  return /\b(no|not|never|without|deny|denies|denied|zero|not\s+have|does\s+not\s+have|doesn['’]?t\s+have|do\s+not\s+have|don['’]?t\s+have|did\s+not\s+have|didn['’]?t\s+have)(\s+(any|acute|severe|signs\s+of|sign\s+of|having|experiencing))*$/i.test(
    trailingPrefix
  )
}

/**
 * Deterministically checks submitted question text against emergency red-flag rules.
 * Runs synchronously and independently of any network connectivity.
 *
 * @param {string} questionText - User's question or transcript to screen
 * @returns {{
 *   isEmergency: boolean,
 *   matchedRuleIds: string[],
 *   reasons: string[],
 *   guidance: string|null,
 *   emergencyContact: { number: string, description: string, helpline?: string }
 * }}
 */
export function screenVoiceQuestionSafety(questionText) {
  const defaultResult = {
    isEmergency: false,
    matchedRuleIds: [],
    reasons: [],
    guidance: null,
    emergencyContact: {
      number: '112',
      description: 'Emergency Response Support System (112 in India)',
    },
  }

  try {
    if (!questionText || typeof questionText !== 'string') {
      return defaultResult
    }

    const normalized = questionText.trim()
    if (!normalized) {
      return defaultResult
    }

    const matchedRules = []
    for (const rule of EMERGENCY_SCREEN_RULES) {
      const flags = rule.pattern.flags.includes('g')
        ? rule.pattern.flags
        : rule.pattern.flags + 'g'
      const globalPattern = new RegExp(rule.pattern.source, flags)
      let match
      let hasUnnegatedMatch = false

      while ((match = globalPattern.exec(normalized)) !== null) {
        if (!isMatchNegated(normalized, match.index)) {
          hasUnnegatedMatch = true
          break
        }
      }

      if (hasUnnegatedMatch) {
        matchedRules.push(rule)
      }
    }

    const isEmergency = matchedRules.length > 0
    const reasons = matchedRules.map((r) => r.reason)
    const matchedRuleIds = matchedRules.map((r) => r.id)

    // Select specific emergency contact/guidance if a matched rule provides one (e.g., self-harm crisis)
    const customContactRule = matchedRules.find((r) => r.emergencyContact)
    const emergencyContact = customContactRule?.emergencyContact || {
      number: '112',
      description: 'Emergency Response Support System (112 in India)',
    }

    const guidance = isEmergency
      ? customContactRule?.guidance ||
        'Your question mentions symptoms that may indicate an urgent medical emergency. Please seek emergency medical care immediately.'
      : null

    return {
      isEmergency,
      matchedRuleIds,
      reasons,
      guidance,
      emergencyContact,
    }
  } catch {
    // Fail safely: if screening encounters an unexpected runtime error,
    // fail closed by treating as potential emergency rather than bypassing safety.
    return {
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
}

/**
 * Checks whether the current environment / window object supports SpeechRecognition.
 *
 * @param {object|Window} [win] - Optional window object (for dependency injection/testing)
 * @returns {boolean}
 */
export function isSpeechRecognitionSupported(win = typeof window !== 'undefined' ? window : null) {
  if (!win) return false
  return Boolean(win.SpeechRecognition || win.webkitSpeechRecognition)
}

/**
 * Returns the SpeechRecognition constructor if available in the given environment.
 *
 * @param {object|Window} [win] - Optional window object
 * @returns {Function|null}
 */
export function getSpeechRecognitionConstructor(win = typeof window !== 'undefined' ? window : null) {
  if (!win) return null
  return win.SpeechRecognition || win.webkitSpeechRecognition || null
}

/**
 * Normalizes speech recognition error codes into patient-friendly, accessible guidance.
 *
 * @param {string} errorCode - The error code from SpeechRecognitionErrorEvent
 * @returns {string} User-facing actionable error message
 */
export function normalizeRecognitionError(errorCode) {
  switch (errorCode) {
    case 'not-allowed':
      return 'Microphone access was denied. Please allow microphone permissions in your browser address bar to use voice input.'
    case 'service-not-allowed':
      return 'Speech recognition service is not allowed by your browser or operating system settings.'
    case 'no-speech':
      return 'No speech was detected. Tap the microphone when you are ready to speak.'
    case 'audio-capture':
      return 'No microphone was found or audio capture failed. Please check your microphone connection.'
    case 'network':
      return 'A network issue interrupted speech recognition. Please check your internet connection or use typed input.'
    case 'aborted':
      return 'Listening was stopped.'
    case 'language-not-supported':
      return 'The selected speech language is not supported by your browser.'
    default:
      return 'Speech recognition encountered an issue. You can try again or use the typed input box below.'
  }
}

/**
 * Determines whether a SpeechRecognition error represents a fatal condition
 * (permission denied, hardware missing, unsupported language) where automated
 * restart loops must be halted.
 *
 * @param {string} errorCode
 * @returns {boolean}
 */
export function isFatalRecognitionError(errorCode) {
  const fatalErrors = [
    'not-allowed',
    'service-not-allowed',
    'audio-capture',
    'language-not-supported',
  ]
  return fatalErrors.includes(errorCode)
}


/**
 * Appends a newly finalized transcript chunk to existing text safely.
 *
 * @param {string} currentText - Existing recognized or typed text
 * @param {string} newChunk - Newly finalized recognized segment
 * @returns {string} Merged text
 */
export function appendTranscript(currentText = '', newChunk = '') {
  const trimmedCurrent = (currentText || '').trim()
  const trimmedChunk = (newChunk || '').trim()

  if (!trimmedCurrent) return trimmedChunk
  if (!trimmedChunk) return trimmedCurrent

  return `${trimmedCurrent} ${trimmedChunk}`
}

/**
 * Safely merges interim speech text with base transcript text without duplicating
 * words or phrases that may already be present or subsequently finalized.
 *
 * @param {string} baseText - Already recognized or typed text
 * @param {string} interimText - Latest unfinalized interim speech text
 * @returns {string} Consolidated non-duplicated transcript
 */
export function mergeInterimTranscript(baseText = '', interimText = '') {
  const base = (baseText || '').trim()
  const interim = (interimText || '').trim()

  if (!base) return interim
  if (!interim) return base

  const cleanWord = (w) => (w || '').replace(/[.,\/#!$%\^&\*;:{}=\-_`~()?]/g, '').toLowerCase()

  const baseClean = base.split(/\s+/).map(cleanWord).filter(Boolean).join(' ')
  const interimClean = interim.split(/\s+/).map(cleanWord).filter(Boolean).join(' ')

  if (!interimClean) return base
  if (!baseClean) return interim

  // 1. If base already ends with interim text (or exact match), no duplicate
  if (baseClean.endsWith(interimClean)) {
    return base
  }

  // 2. If interim text starts with base (recognizer returned whole utterance as interim)
  if (interimClean.startsWith(baseClean)) {
    return interim
  }

  // 3. Check for word boundary overlap (e.g. base: 'I have chest pain and', interim: 'and dizziness')
  const baseWords = base.split(/\s+/)
  const interimWords = interim.split(/\s+/)

  const maxOverlap = Math.min(baseWords.length, interimWords.length)
  let overlapLength = 0

  for (let len = maxOverlap; len >= 1; len -= 1) {
    const baseSlice = baseWords.slice(baseWords.length - len).map(cleanWord).join(' ')
    const interimSlice = interimWords.slice(0, len).map(cleanWord).join(' ')
    if (baseSlice && interimSlice && baseSlice === interimSlice) {
      overlapLength = len
      break
    }
  }

  if (overlapLength > 0) {
    const remainingInterim = interimWords.slice(overlapLength).join(' ')
    return remainingInterim ? `${base} ${remainingInterim}` : base
  }

  return `${base} ${interim}`
}

/**
 * Safely parses and finalizes SpeechRecognition results together with existing text.
 *
 * @param {string} existingText - Existing typed or recognized question text
 * @param {Array|object} resultsList - SpeechRecognitionResultList
 * @returns {string} Finalized combined text
 */
export function finalizeSpeechTranscript(existingText = '', resultsList = null) {
  const parsed = parseSpeechResults(resultsList)
  const withFinal = mergeInterimTranscript(existingText, parsed.finalTranscript)
  return mergeInterimTranscript(withFinal, parsed.interimTranscript)
}

export const MAX_QUESTION_LENGTH = 1000
export const MIN_QUESTION_LENGTH = 3

/**
 * Validates question length and content on the frontend.
 *
 * @param {string} text
 * @returns {{ isValid: boolean, error: string|null, sanitizedQuestion: string }}
 */
export function validateQuestionLength(text) {
  if (!text || typeof text !== 'string') {
    return {
      isValid: false,
      error: 'Please enter or speak a question before submitting.',
      sanitizedQuestion: '',
    }
  }

  const trimmed = text.trim()
  if (trimmed.length < MIN_QUESTION_LENGTH) {
    return {
      isValid: false,
      error: `Question is too short (minimum ${MIN_QUESTION_LENGTH} characters).`,
      sanitizedQuestion: trimmed,
    }
  }

  if (trimmed.length > MAX_QUESTION_LENGTH) {
    return {
      isValid: false,
      error: `Question exceeds the maximum length of 1,000 characters.`,
      sanitizedQuestion: trimmed,
    }
  }

  return {
    isValid: true,
    error: null,
    sanitizedQuestion: trimmed,
  }
}

/**
 * Determines whether a question has valid content to be submitted or queued.
 *
 * @param {string} text
 * @returns {boolean}
 */
export function canSubmitQuestion(text) {
  if (typeof text !== 'string') return false
  const trimmed = text.trim()
  return trimmed.length >= MIN_QUESTION_LENGTH && trimmed.length <= MAX_QUESTION_LENGTH
}

/**
 * Validates whether the AI function should be invoked.
 * Returns false if an emergency was detected or question length is invalid.
 *
 * @param {{ isEmergency: boolean, text: string }} params
 * @returns {boolean}
 */
export function shouldInvokeAI({ isEmergency, text }) {
  if (isEmergency) return false
  const validation = validateQuestionLength(text)
  return validation.isValid
}

/**
 * Parses and sanitizes the assistant's structured response from the Edge Function.
 *
 * @param {Record<string, unknown>} data
 * @returns {{
 *   answer: string,
 *   what_this_may_mean: string|null,
 *   what_to_watch_for: string|null,
 *   when_to_seek_care: string|null,
 *   questions_for_doctor: string[],
 *   safety_note: string
 * }|null}
 */
export function parseAssistantResponse(data) {
  if (!data || typeof data !== 'object') return null
  const res = (data.response || data)
  if (!res || typeof res.answer !== 'string' || !res.answer.trim()) return null

  return {
    answer: res.answer.trim(),
    what_this_may_mean:
      typeof res.what_this_may_mean === 'string' && res.what_this_may_mean.trim()
        ? res.what_this_may_mean.trim()
        : null,
    what_to_watch_for:
      typeof res.what_to_watch_for === 'string' && res.what_to_watch_for.trim()
        ? res.what_to_watch_for.trim()
        : null,
    when_to_seek_care:
      typeof res.when_to_seek_care === 'string' && res.when_to_seek_care.trim()
        ? res.when_to_seek_care.trim()
        : null,
    questions_for_doctor: Array.isArray(res.questions_for_doctor)
      ? res.questions_for_doctor
          .filter((q) => typeof q === 'string' && q.trim())
          .map((q) => q.trim())
      : [],
    safety_note:
      typeof res.safety_note === 'string' && res.safety_note.trim()
        ? res.safety_note.trim()
        : 'HealBuddy provides general health education only. It does not provide medical diagnosis, treatment advice, or replace a doctor.',
  }
}


/**
 * Safely parses SpeechRecognitionResultList into final and interim transcript strings.
 *
 * @param {Array|object} resultsList - SpeechRecognitionResultList or mock array
 * @returns {{ finalTranscript: string, interimTranscript: string }}
 */
export function parseSpeechResults(resultsList) {
  let finalTranscript = ''
  let interimTranscript = ''

  if (!resultsList || typeof resultsList.length !== 'number') {
    return { finalTranscript, interimTranscript }
  }

  for (let i = 0; i < resultsList.length; i += 1) {
    const result = resultsList[i]
    if (!result || !result[0]) continue

    const transcriptPiece = result[0].transcript || ''
    if (result.isFinal) {
      finalTranscript += (finalTranscript ? ' ' : '') + transcriptPiece.trim()
    } else {
      interimTranscript += transcriptPiece
    }
  }

    return {
      finalTranscript: finalTranscript.trim(),
      interimTranscript: interimTranscript.trim(),
    }
  }

  export const DEFAULT_TTS_RATE = 0.65
  export const DEFAULT_TTS_PITCH = 1.0

  /**
   * Best-effort indicator for female-sounding voice personas across major OS and browser voice libraries.
   *
   * NOTE: The Web Speech API does not reliably provide a standardized gender field.
   * This helper uses common voice names and naming conventions as a best-effort preference heuristic
   * and should not be treated as a definitive clinical or demographic classification.
   */
  export const FEMALE_VOICE_NAME_REGEX =
    /\b(female|woman|zira|jenny|aria|samantha|victoria|karen|moira|fiona|tessa|veena|serena|ava|emma|libby|sonia|clara|neerja|heera|hazel|susan|catherine|stephanie|allison|natasha|kate|angela)\b/i

  export const NEURAL_FEMALE_PATTERN_REGEX =
    /(neural2|wavenet|standard)-[a-z0-9]+-(f|c|e)\b/i

  /**
   * Checks whether a voice is likely a female-sounding voice based on metadata or name heuristics.
   *
   * @param {SpeechSynthesisVoice|object} voice
   * @returns {boolean}
   */
  export function isLikelyFemaleVoice(voice) {
    if (!voice) return false

    // Non-standard engine property if available
    if (voice.gender && String(voice.gender).toLowerCase() === 'female') {
      return true
    }

    const name = voice.name || ''
    const uri = voice.voiceURI || ''

    if (FEMALE_VOICE_NAME_REGEX.test(name) || FEMALE_VOICE_NAME_REGEX.test(uri)) {
      return true
    }

    if (NEURAL_FEMALE_PATTERN_REGEX.test(name) || NEURAL_FEMALE_PATTERN_REGEX.test(uri)) {
      return true
    }

    return false
  }

  /**
   * Checks whether a voice has an English BCP 47 language tag (e.g. 'en-US', 'en-GB', 'en-IN', 'en').
   *
   * @param {SpeechSynthesisVoice|object} voice
   * @returns {boolean}
   */
  export function isEnglishVoice(voice) {
    if (!voice || !voice.lang || typeof voice.lang !== 'string') return false
    const lower = voice.lang.toLowerCase()
    return lower.startsWith('en-') || lower.startsWith('en_') || lower === 'en'
  }

  /**
   * Selects the most suitable voice from an array of available SpeechSynthesisVoice objects.
   *
   * Preference order:
   * 1. English voice with a female-sounding persona (best-effort preference based on name/metadata)
   * 2. Any English voice (sensible English fallback)
   * 3. Default voice or first available voice (safe fallback for non-English environments)
   *
   * @param {SpeechSynthesisVoice[]|Array} voices - Array of voice objects from window.speechSynthesis.getVoices()
   * @returns {SpeechSynthesisVoice|null}
   */
  export function selectPreferredTtsVoice(voices = []) {
    if (!Array.isArray(voices) || voices.length === 0) {
      return null
    }

    // 1. Separate English voices
    const englishVoices = voices.filter(isEnglishVoice)

    if (englishVoices.length > 0) {
      // Check for female-sounding English voices
      const femaleEnglishVoices = englishVoices.filter(isLikelyFemaleVoice)

      if (femaleEnglishVoices.length > 0) {
        // Prioritize natural/neural voices or default within female English voices
        const naturalVoice = femaleEnglishVoices.find((v) =>
          /\b(natural|neural|online)\b/i.test(v.name || '')
        )
        if (naturalVoice) return naturalVoice

        const defaultFemale = femaleEnglishVoices.find((v) => Boolean(v.default))
        if (defaultFemale) return defaultFemale

        return femaleEnglishVoices[0]
      }

      // Fallback: If no female English voice is found, prefer natural/neural English voice, then default, then first English
      const naturalEnglish = englishVoices.find((v) =>
        /\b(natural|neural|online)\b/i.test(v.name || '')
      )
      if (naturalEnglish) return naturalEnglish

      const defaultEnglish = englishVoices.find((v) => Boolean(v.default))
      if (defaultEnglish) return defaultEnglish

      return englishVoices[0]
    }

    // Fallback if no English voices exist: default voice, or first available voice
    const defaultVoice = voices.find((v) => Boolean(v.default))
    return defaultVoice || voices[0] || null
  }

  /**
   * Checks whether the SpeechSynthesis API is supported in the given environment.
   *
   * @param {object|Window} [win] - Optional window object (for testing / dependency injection)
   * @returns {boolean}
   */
  export function isSpeechSynthesisSupported(
    win = typeof window !== 'undefined' ? window : null
  ) {
    if (!win) return false
    return Boolean(win.speechSynthesis && typeof win.SpeechSynthesisUtterance !== 'undefined')
  }

  /**
   * Prepares and trims an answer string for speech synthesis.
   *
   * @param {string} answer - Plain text response to speak
   * @returns {string} Trimmed text
   */
  export function prepareAnswerForSpeech(answer = '') {
    if (!answer || typeof answer !== 'string') return ''
    return answer
      .replace(/^#{1,6}\s+/gm, '') // # Header -> Header
      .replace(/^\s*[-*•]\s+/gm, '') // * Bullet -> Bullet
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1') // [text](url) -> text
      .replace(/\*\*([^*]+)\*\*/g, '$1') // **bold** -> bold
      .replace(/\*([^*]+)\*/g, '$1') // *italic* -> italic
      .replace(/`([^`]+)`/g, '$1') // `code` -> code
      .trim()
  }

  /**
   * Safely constructs a SpeechSynthesisUtterance instance with defaults suitable for clear listening.
   *
   * @param {string} text - Text to speak
   * @param {{ rate?: number, pitch?: number, lang?: string, voice?: SpeechSynthesisVoice }} [options] - Utterance options
   * @param {object|Window} [win] - Optional window object
   * @returns {SpeechSynthesisUtterance|null}
   */
  export function createSpeechUtterance(
    text = '',
    options = {},
    win = typeof window !== 'undefined' ? window : null
  ) {
    if (!text || typeof text !== 'string') return null
    const trimmed = text.trim()
    if (!trimmed) return null

    // Support swapped arguments: createSpeechUtterance(text, win, options)
    let actualOptions = options || {}
    let actualWin = win

    if (
      options &&
      (options.SpeechSynthesisUtterance || options.document || options.window || options.navigator)
    ) {
      actualWin = options
      actualOptions = (win && typeof win === 'object' && !win.SpeechSynthesisUtterance) ? win : {}
    }

    if (!actualWin && typeof window !== 'undefined') {
      actualWin = window
    }

    if (!actualWin || !actualWin.SpeechSynthesisUtterance) return null

    const UtteranceClass = actualWin.SpeechSynthesisUtterance
    const utterance = new UtteranceClass(trimmed)

    utterance.rate = typeof actualOptions.rate === 'number' ? actualOptions.rate : DEFAULT_TTS_RATE
    utterance.pitch = typeof actualOptions.pitch === 'number' ? actualOptions.pitch : DEFAULT_TTS_PITCH

    if (actualOptions.voice) {
      utterance.voice = actualOptions.voice
    }

    const defaultLang =
      actualOptions.voice?.lang ||
      (typeof actualWin.navigator !== 'undefined' && actualWin.navigator.language
        ? actualWin.navigator.language
        : 'en-US')
    utterance.lang = actualOptions.lang || defaultLang

    return utterance
  }

  /**
   * Generates a friendly, personalized spoken greeting for the signed-in patient.
   *
   * @param {string} [displayName] - Signed-in user's full name or display name
   * @returns {string} Friendly spoken greeting
   */
  export function formatGreeting(displayName = '') {
    const trimmed = displayName?.trim() || ''
    // If empty, contains email address, or has generic user placeholders, return warm neutral greeting
    if (
      !trimmed ||
      trimmed.includes('@') ||
      /^[\[<]?(first\s*name|user|patient)[\]>]?$/i.test(trimmed)
    ) {
      return `Hello! I'm HealBuddy, your caring health companion. How can I help you today? You can ask me a health question, open your medicines or reports, record your symptoms, or ask me to explain this page. Just tell me what you need.`
    }
    const rawFirst = trimmed.split(/\s+/)[0]
    const firstName = rawFirst.replace(/^[\[<]+|[\]>]+$/g, '')
    if (
      !firstName ||
      firstName.includes('@') ||
      /^(first\s*name|first|user|patient)$/i.test(firstName)
    ) {
      return `Hello! I'm HealBuddy, your caring health companion. How can I help you today? You can ask me a health question, open your medicines or reports, record your symptoms, or ask me to explain this page. Just tell me what you need.`
    }
    return `Hello, ${firstName}! I'm HealBuddy, your caring health companion. How can I help you today? You can ask me a health question, open your medicines or reports, record your symptoms, or ask me to explain this page. Just tell me what you need.`
  }

  /**
   * Returns a warm time-appropriate greeting string.
   *
   * @param {Date} [date]
   * @returns {string}
   */
  export function getGreeting(date = new Date()) {
    const validDate = date instanceof Date && !isNaN(date.getTime()) ? date : new Date()
    const hour = validDate.getHours()
    if (hour < 12) return 'Good morning'
    if (hour < 17) return 'Good afternoon'
    return 'Good evening'
  }

  /**
   * Determines whether the persistent Talk button should be displayed given a pathname.
   *
   * Rules:
   * - Shown on authenticated application pages (/dashboard, /medicines, /reports, /voice, etc.)
   * - Allows repeated Talk interactions on /voice without navigating away
   * - Hidden on unauthenticated routes (/login, /signup, /profile-setup, /)
   *
   * @param {string} pathname
   * @param {{ hideOnVoice?: boolean }} [options]
   * @returns {boolean}
   */
  export function shouldShowPersistentTalk(pathname = '', options = {}) {
    if (!pathname || typeof pathname !== 'string') return false
    const normalized = pathname.trim().toLowerCase()

    // Hidden on public / auth routes
    const publicRoutes = ['/', '/login', '/signup', '/profile-setup']
    if (publicRoutes.includes(normalized)) return false

    // Optional legacy suppression if explicitly requested
    if (options.hideOnVoice && (normalized === '/voice' || normalized.startsWith('/voice/'))) {
      return false
    }

    // Shown on authenticated app routes, ensuring Talk is usable on /voice and throughout the app
    return true
  }
