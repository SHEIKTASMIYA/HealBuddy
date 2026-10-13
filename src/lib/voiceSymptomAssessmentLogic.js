/**
 * HealBuddy Voice Symptom Assessment Logic
 *
 * Provides voice-guided interaction layer for the multi-stage clinical
 * symptom assessment, connecting spoken patient language to real symptom
 * definitions, questions, options, safety evaluations, and persistence.
 */

import {
  SYMPTOM_DEFINITIONS,
  getSymptomDefinition,
} from '../data/symptomDefinitions.js'

/**
 * Checks whether an utterance intends to start or run the clinical symptom assessment.
 *
 * @param {string} text
 * @returns {boolean}
 */
export function isSymptomAssessmentIntent(text = '') {
  if (!text || typeof text !== 'string') return false
  const norm = text.trim().toLowerCase()

  // Guard against purely educational or information queries:
  // e.g. "what are the symptoms of diabetes?", "tell me about covid symptoms", "what causes flu symptoms"
  if (
    /^(?:what\s+(?:are|causes?|is|does)|why\s+|can\s+you\s+(?:explain|tell)|tell\s+me\s+about|explain|describe)\b.*\b(symptoms?|causes?|treatments?)\b/i.test(
      norm
    ) &&
    !/\b(record|log|track|add|enter|write\s+down|note|assess|check)\b/i.test(norm)
  ) {
    return false
  }

  // Explicit assessment requests
  if (
    /\b(symptom\s+assessment|start\s+(a\s+)?(symptom\s+)?assessment|assess\s+my\s+symptoms?|check\s+my\s+symptoms?)\b/i.test(
      norm
    )
  ) {
    return true
  }

  // "Record my symptoms" / "Record symptoms"
  if (
    /\b(record|check|track|log)\s+(my\s+|the\s+)?(symptoms?|health\s+check-?in)\b/i.test(
      norm
    )
  ) {
    // If it explicitly asks for a simple history log
    if (/\b(simple|quick|history\s+only|just\s+a\s+note|basic\s+record)\b/i.test(norm)) {
      return false
    }
    return true
  }

  // Statements of experiencing new symptoms or wanting to record symptoms/feelings
  // e.g. "I think I am getting new symptoms.", "I have a new symptom.", "I want to record what I am feeling.", "Help me record my symptoms."
  if (
    /\b(?:i\s+think\s+)?(?:i\s+am|i'm)\s+(?:getting|developing|having|experiencing)\s+(?:a\s+)?(?:new\s+)?symptoms?\b/i.test(norm) ||
    /\b(?:i\s+have|i've\s+got|i\s+got)\s+(?:a\s+)?new\s+symptoms?\b/i.test(norm) ||
    /\b(?:want|need|like)\s+to\s+(?:record|log|track|note|enter)\s+(?:what\s+i('?m|\s+am)\s+feeling|my\s+symptoms?|how\s+i\s+feel)\b/i.test(norm) ||
    /\bhelp\s+me\s+(?:to\s+)?(?:record|log|track|note|enter)\s+(?:my\s+|the\s+|a\s+)?(?:new\s+)?(?:symptoms?|what\s+i('?m|\s+am)\s+feeling|pain)\b/i.test(norm)
  ) {
    return true
  }

  // Direct statement of feeling pain or symptom to evaluate
  // e.g. "I have pain in my leg", "I have a cough", "I have back pain", "my leg hurts"
  if (
    /\b(i have|i feel|i am having|i'm having|experiencing|suffering from|got|my)\s+[a-z\s]{0,25}\b(pain|ache|hurts|cough|fever|sore throat|diarrhea|constipation|weakness)\b/i.test(
      norm
    )
  ) {
    return true
  }

  return false
}

/**
 * Checks if user explicitly asked for a simple symptom history log entry rather than full assessment.
 *
 * @param {string} text
 * @returns {boolean}
 */
export function isSimpleSymptomRecordIntent(text = '') {
  if (!text || typeof text !== 'string') return false
  const norm = text.trim().toLowerCase()
  return (
    /\b(simple\s+(symptom\s+)?(record|entry|note)|quick\s+(symptom\s+)?(log|record|entry|note)|history\s+entry\s+only|just\s+a\s+(quick\s+)?symptom\s+note)\b/i.test(
      norm
    )
  )
}

/**
 * Matches an utterance to one of the 14 supported clinical symptom definitions.
 *
 * @param {string} text
 * @returns {{ matched: boolean, symptomId: string|null, symptomDef: any|null, isAmbiguous: boolean }}
 */
export function matchSymptomFromText(text = '') {
  if (!text || typeof text !== 'string') {
    return { matched: false, symptomId: null, symptomDef: null, isAmbiguous: false }
  }
  const norm = text.trim().toLowerCase()

  // Mapping of keywords / body areas to symptom definition IDs
  const mapping = [
    {
      id: 'leg_pain',
      patterns: [
        /\b(leg\s+pain|pain\s+in\s+(my\s+)?leg|leg\s+hurts|thigh\s+pain|calf\s+pain|shin\s+pain|ankle\s+pain|foot\s+pain|knee\s+pain)\b/i,
        /\b(left\s+leg|right\s+leg|both\s+legs)\b/i,
      ],
    },
    {
      id: 'arm_hand_pain',
      patterns: [
        /\b(arm\s+pain|hand\s+pain|pain\s+in\s+(my\s+)?(arm|hand)|shoulder\s+pain|wrist\s+pain|elbow\s+pain|finger\s+pain)\b/i,
      ],
    },
    {
      id: 'back_pain',
      patterns: [
        /\b(back\s+pain|pain\s+in\s+(my\s+)?back|lower\s+back|upper\s+back|spine\s+pain|back\s+hurts)\b/i,
      ],
    },
    {
      id: 'neck_pain',
      patterns: [
        /\b(neck\s+pain|pain\s+in\s+(my\s+)?neck|stiff\s+neck|neck\s+hurts)\b/i,
      ],
    },
    {
      id: 'joint_pain',
      patterns: [
        /\b(joint\s+pain|stiff\s+joints|pain\s+in\s+(my\s+)?joints|arthritis\s+pain)\b/i,
      ],
    },
    {
      id: 'body_pain',
      patterns: [
        /\b(body\s+pain|body\s+aches|muscle\s+aches|aching\s+all\s+over|general\s+pain)\b/i,
      ],
    },
    {
      id: 'nerve_like_pain',
      patterns: [
        /\b(nerve\s+pain|nerve-like|pins\s+and\s+needles|tingling\s+pain|burning\s+nerve|shooting\s+nerve|electric\s+shock)\b/i,
      ],
    },
    {
      id: 'weakness',
      patterns: [
        /\b(weakness|feeling\s+weak|loss\s+of\s+strength|muscle\s+weakness|limb\s+weakness)\b/i,
      ],
    },
    {
      id: 'fever',
      patterns: [
        /\b(fever|high\s+temperature|temperature\s+is\s+high|running\s+a\s+fever|chills|feverish)\b/i,
      ],
    },
    {
      id: 'cough',
      patterns: [
        /\b(cough|coughing|dry\s+cough|wet\s+cough|chest\s+cough)\b/i,
      ],
    },
    {
      id: 'cold_flu_like',
      patterns: [
        /\b(cold|flu|cold\s+or\s+flu|runny\s+nose|nasal\s+congestion|stuffy\s+nose|sneezing)\b/i,
      ],
    },
    {
      id: 'sore_throat',
      patterns: [
        /\b(sore\s+throat|throat\s+pain|pain\s+in\s+(my\s+)?throat|hurts\s+to\s+swallow|scratchy\s+throat)\b/i,
      ],
    },
    {
      id: 'diarrhea',
      patterns: [
        /\b(diarrhea|diarrhoea|loose\s+motion|loose\s+stools|watery\s+stools|frequent\s+stools)\b/i,
      ],
    },
    {
      id: 'constipation',
      patterns: [
        /\b(constipation|constipated|cannot\s+pass\s+stool|hard\s+stools|difficulty\s+passing\s+stool)\b/i,
      ],
    },
    {
      id: 'headache',
      name: 'Headache',
      patterns: [
        /\b(headache|migraine|head\s+hurts|pain\s+in\s+(my\s+)?head|throbbing\s+head)\b/i,
      ],
    },
  ]

  // Check direct pattern matches
  for (const item of mapping) {
    for (const pat of item.patterns) {
      if (pat.test(norm)) {
        const def = getSymptomDefinition(item.id) || {
          id: item.id,
          name: item.name || item.id.replace(/_/g, ' '),
          category: 'General',
          description: 'Symptom assessment',
          questions: [
            {
              id: 'started_at',
              type: 'single',
              question: 'When did this symptom start?',
              options: ['Today', '1–3 days ago', '4–7 days ago', '1–4 weeks ago', 'More than 1 month ago', 'Not sure'],
              required: true,
            },
            {
              id: 'severity',
              type: 'scale',
              question: 'How severe does it feel to you on a scale from 1 to 10?',
              min: 1,
              max: 10,
              required: true,
            },
          ],
        }
        return {
          matched: true,
          symptomId: item.id,
          symptomDef: def,
          isAmbiguous: false,
        }
      }
    }
  }

  // If general "pain" or "symptom" is mentioned without body area, it is ambiguous
  if (/\b(pain|hurts|ache|symptom)\b/i.test(norm)) {
    return {
      matched: false,
      symptomId: null,
      symptomDef: null,
      isAmbiguous: true,
    }
  }

  return {
    matched: false,
    symptomId: null,
    symptomDef: null,
    isAmbiguous: false,
  }
}

/**
 * Parses user control commands during an active symptom assessment.
 * (e.g. "repeat the question", "help me understand", "go back", "change my answer", "cancel")
 *
 * @param {string} text
 * @returns {'repeat'|'explain'|'previous'|'change'|'cancel'|null}
 */
export function parseAssessmentControlIntent(text = '') {
  if (!text || typeof text !== 'string') return null
  const norm = text.trim().toLowerCase()

  if (
    /\b(repeat(\s+the\s+question|\s+that)?|say\s+(that\s+)?again|what\s+was\s+the\s+question|pardon|what\s+did\s+you\s+say)\b/i.test(
      norm
    )
  ) {
    return 'repeat'
  }

  if (
    /\b(help\s+me\s+understand|explain(\s+it|\s+this|\s+simply)?|what\s+does\s+(that|this)\s+mean|i\s+don't\s+understand)\b/i.test(
      norm
    )
  ) {
    return 'explain'
  }

  if (
    /\b(go\s+back|previous(\s+question)?|back|return\s+to\s+previous)\b/i.test(
      norm
    )
  ) {
    return 'previous'
  }

  if (
    /\b(change\s+(my\s+)?answer|edit\s+my\s+answer|re-answer|try\s+again|let\s+me\s+change)\b/i.test(
      norm
    )
  ) {
    return 'change'
  }

  if (
    /\b(cancel|discard|abort|stop\s+assessment|exit\s+assessment|never\s+mind)\b/i.test(
      norm
    )
  ) {
    return 'cancel'
  }

  return null
}

/**
 * Matches a spoken answer to the active question's expected answer type and options.
 *
 * @param {string} spokenText
 * @param {any} question
 * @returns {{ matched: boolean, value?: any, error?: string }}
 */
export function matchAnswerToQuestion(spokenText = '', question = {}) {
  if (!spokenText || typeof spokenText !== 'string' || !question) {
    return { matched: false, error: 'Please provide an answer.' }
  }

  const norm = spokenText.trim().toLowerCase()
  const qType = question.type || 'single'

  // 1. Scale question (e.g. severity 1 to 10)
  if (qType === 'scale') {
    const numMatch =
      norm.match(/\b(\d{1,2})\b/) ||
      norm.match(/\b(\d{1,2})\s*(?:\/|\s*out\s+of\s*)\s*10\b/)

    if (numMatch) {
      const val = parseInt(numMatch[1], 10)
      if (val >= 1 && val <= 10) {
        return { matched: true, value: val }
      }
    }

    // Word ratings
    const wordNumbers = {
      one: 1,
      two: 2,
      three: 3,
      four: 4,
      five: 5,
      six: 6,
      seven: 7,
      eight: 8,
      nine: 9,
      ten: 10,
    }
    for (const [word, num] of Object.entries(wordNumbers)) {
      if (new RegExp(`\\b${word}\\b`, 'i').test(norm)) {
        return { matched: true, value: num }
      }
    }

    // Qualitative ratings
    if (/\b(very\s+severe|unbearable|extremely\s+severe|10)\b/i.test(norm)) {
      return { matched: true, value: 9 }
    }
    if (/\b(severe|high|bad)\b/i.test(norm)) {
      return { matched: true, value: 7 }
    }
    if (/\b(moderate|medium|average)\b/i.test(norm)) {
      return { matched: true, value: 5 }
    }
    if (/\b(mild|low|slight|little)\b/i.test(norm)) {
      return { matched: true, value: 3 }
    }

    return {
      matched: false,
      error: 'Please rate how severe it feels from 1 to 10, where 1 is very mild and 10 is severe.',
    }
  }

  // 2. Single selection question
  if (qType === 'single') {
    const options = question.options || []

    // Check specific side mentions for affected_side
    if (question.id === 'affected_side') {
      if (/\b(left|left\s+leg|left\s+side)\b/i.test(norm)) {
        const opt = options.find((o) => /left/i.test(o))
        if (opt) return { matched: true, value: opt }
      }
      if (/\b(right|right\s+leg|right\s+side)\b/i.test(norm)) {
        const opt = options.find((o) => /right/i.test(o))
        if (opt) return { matched: true, value: opt }
      }
      if (/\b(both|both\s+legs|both\s+sides)\b/i.test(norm)) {
        const opt = options.find((o) => /both/i.test(o))
        if (opt) return { matched: true, value: opt }
      }
      if (/\b(not\s+sure|unsure|don't\s+know|cannot\s+tell)\b/i.test(norm)) {
        const opt = options.find((o) => /not\s+sure/i.test(o))
        if (opt) return { matched: true, value: opt }
      }
    }

    // Check progression options
    if (question.id === 'progression') {
      if (/\b(better|improving|less)\b/i.test(norm)) {
        const opt = options.find((o) => /better/i.test(o))
        if (opt) return { matched: true, value: opt }
      }
      if (/\b(worse|worsening|more)\b/i.test(norm)) {
        const opt = options.find((o) => /worse/i.test(o))
        if (opt) return { matched: true, value: opt }
      }
      if (/\b(same|about\s+the\s+same|no\s+change|stable)\b/i.test(norm)) {
        const opt = options.find((o) => /same/i.test(o))
        if (opt) return { matched: true, value: opt }
      }
      if (/\b(not\s+sure|unsure)\b/i.test(norm)) {
        const opt = options.find((o) => /not\s+sure/i.test(o))
        if (opt) return { matched: true, value: opt }
      }
    }

    // Check started_at timing options
    if (question.id === 'started_at') {
      if (/\b(today|this\s+morning|just\s+started|now)\b/i.test(norm)) {
        const opt = options.find((o) => /today/i.test(o))
        if (opt) return { matched: true, value: opt }
      }
      if (/\b(yesterday|1|2|3|couple|few)\s*(days?\s+ago)?\b/i.test(norm)) {
        const opt = options.find((o) => /1[–-]3\s+days/i.test(o))
        if (opt) return { matched: true, value: opt }
      }
      if (/\b(4|5|6|7|week|last\s+week)\b/i.test(norm)) {
        const opt = options.find((o) => /4[–-]7\s+days/i.test(o))
        if (opt) return { matched: true, value: opt }
      }
      if (/\b(weeks|2\s+weeks|3\s+weeks)\b/i.test(norm)) {
        const opt = options.find((o) => /1[–-]4\s+weeks/i.test(o))
        if (opt) return { matched: true, value: opt }
      }
      if (/\b(month|months)\b/i.test(norm)) {
        const opt = options.find((o) => /month/i.test(o))
        if (opt) return { matched: true, value: opt }
      }
      if (/\b(not\s+sure|unsure)\b/i.test(norm)) {
        const opt = options.find((o) => /not\s+sure/i.test(o))
        if (opt) return { matched: true, value: opt }
      }
    }

    // Direct match against option strings
    for (const opt of options) {
      const optNorm = opt.toLowerCase()
      if (norm === optNorm || norm.includes(optNorm) || optNorm.includes(norm)) {
        return { matched: true, value: opt }
      }
    }

    // Word overlap match
    for (const opt of options) {
      const words = opt.toLowerCase().split(/\s+/).filter((w) => w.length > 2)
      if (words.some((w) => norm.includes(w))) {
        return { matched: true, value: opt }
      }
    }

    return {
      matched: false,
      error: `Please choose one of the available options: ${options.slice(0, 4).join(', ')}.`,
    }
  }

  // 3. Multiple selection question
  if (qType === 'multiple') {
    const options = question.options || []
    const exclusive = question.exclusiveOptions || ['None of these', 'None']

    // If patient says none / nothing / no
    if (/\b(none|nothing|no|neither|none\s+of\s+these|no\s+symptoms)\b/i.test(norm)) {
      const noneOpt = options.find((o) => /none/i.test(o)) || exclusive[0]
      return { matched: true, value: [noneOpt] }
    }

    const selected = []
    for (const opt of options) {
      const optNorm = opt.toLowerCase()
      const words = optNorm.split(/\s+/).filter((w) => w.length > 2 && !/^(of|and|the|or)$/i.test(w))

      if (norm.includes(optNorm)) {
        selected.push(opt)
      } else if (words.length > 0 && words.every((w) => norm.includes(w))) {
        selected.push(opt)
      } else if (words.some((w) => new RegExp(`\\b${w}\\b`, 'i').test(norm))) {
        selected.push(opt)
      }
    }

    if (selected.length > 0) {
      return { matched: true, value: selected }
    }

    // If optional and user says "skip" or "next"
    if (!question.required && /\b(skip|next|continue|none)\b/i.test(norm)) {
      return { matched: true, value: [] }
    }

    return {
      matched: false,
      error: `I didn't quite catch that. You can choose from: ${options.slice(0, 4).join(', ')}, or say "None of these".`,
    }
  }

  // 4. Fallback text / temperature / date
  return { matched: true, value: spokenText.trim() }
}

/**
 * Formats a question and its options into natural, spoken English.
 *
 * @param {any} question
 * @param {string} symptomName
 * @returns {string}
 */
export function formatQuestionSpeech(question = {}, symptomName = '') {
  if (!question) return ''

  const qText = question.question || ''
  const qType = question.type || 'single'
  const options = question.options || []

  if (qType === 'scale') {
    return `${qText} On a scale from 1 to 10, where 1 is very mild and 10 is extremely severe, how would you rate it?`
  }

  if (qType === 'single') {
    if (options.length > 0 && options.length <= 5) {
      return `${qText} You can say: ${options.join(', ')}.`
    }
    return qText
  }

  if (qType === 'multiple') {
    if (options.length > 0) {
      const sample = options.slice(0, 5).join(', ')
      return `${qText} You can say options like: ${sample}, or "None of these".`
    }
    return qText
  }

  return qText
}

/**
 * Formats the final assessment review and clinical safety result into spoken English.
 *
 * @param {string} symptomName
 * @param {any} safetyResult
 * @returns {string}
 */
export function formatAssessmentReviewSpeech(symptomName = '', safetyResult = {}) {
  const sym = symptomName || 'your symptom'
  const state = safetyResult?.state || 'Normal'
  const reasons = safetyResult?.reasons || []

  let safetySummary = 'Your answers did not trigger any urgent safety red flags.'
  if (state === 'Urgent Medical Attention Recommended' || state === 'urgent') {
    safetySummary =
      'Safety check notice: Urgent evaluation is recommended based on the reported symptoms. Please consult a doctor promptly.'
  } else if (state === 'Caution Advised' || state === 'caution') {
    safetySummary =
      'Safety check notice: Caution is advised. Please monitor how you feel closely and speak with a healthcare provider if it does not improve.'
  }

  return `Your ${sym} assessment is complete. ${safetySummary} All answers are ready on screen. Should I save this assessment to your records? Say "Yes" to save or "Cancel" to discard.`
}
