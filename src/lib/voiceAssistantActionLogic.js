/**
 * HealBuddy Voice Assistant Controlled Action Layer & Intent Parsing
 *
 * Provides intent classification, slot extraction, confirmation readbacks,
 * and form validation for patient-guided actions (Navigation, Page Help,
 * Medicine Entry, Symptom Recording).
 */

import { screenVoiceQuestionSafety } from './voiceAssistantLogic.js'
import { matchRouteFromText, getPageGuidance } from './voiceAssistantGuidance.js'
import {
  isSymptomAssessmentIntent,
  isSimpleSymptomRecordIntent,
  matchSymptomFromText,
  parseAssessmentControlIntent,
  matchAnswerToQuestion,
  formatQuestionSpeech,
  formatAssessmentReviewSpeech,
} from './voiceSymptomAssessmentLogic.js'

export const INTENTS = {
  EMERGENCY: 'emergency',
  CONFIRM: 'confirm',
  CANCEL: 'cancel',
  EDIT: 'edit',
  PAGE_HELP: 'page_help',
  NAVIGATE: 'navigate',
  GO_BACK: 'go_back',
  FILTER_DOSES: 'filter_doses',
  UNDERSTAND_REPORT: 'understand_report',
  VIEW_REPORT: 'view_report',
  UPLOAD_REPORT: 'upload_report',
  ADD_MEDICINE: 'add_medicine',
  RECORD_SYMPTOM: 'record_symptom',
  START_SYMPTOM_ASSESSMENT: 'start_symptom_assessment',
  SYMPTOM_ASSESSMENT_STEP: 'symptom_assessment_step',
  UPDATE_PROFILE: 'update_profile',
  ADD_REMINDER: 'add_reminder',
  HEALTH_QUESTION: 'health_question',
}

/**
 * Checks whether an utterance expresses confirmation (e.g. to save a form).
 *
 * @param {string} text
 * @returns {boolean}
 */
export function isConfirmationPhrase(text = '') {
  if (!text || typeof text !== 'string') return false
  const norm = text.trim().toLowerCase()
  return (
    /^(yes|yeah|yep|sure|please do|please save|save it|save|confirm|confirm and save|looks good|that's right|correct|all good|do it|save medicine|save symptom|save assessment|save this|yes to save|yes save|yes please save)\b/i.test(
      norm
    ) || /\b(yes to save|save assessment|save this record|yes save it|save it now)\b/i.test(norm)
  )
}

export const RESERVED_WORDS = new Set([
  // Navigation verbs & controls
  'open', 'show', 'view', 'go', 'navigate', 'see', 'switch', 'return', 'head', 'visit', 'back', 'forward',
  // Page / Route names
  'medicine', 'medicines', 'medication', 'medications', 'pill', 'pills', 'dose', 'doses',
  'schedule', 'schedules', 'reminder', 'reminders', 'today', 'todays',
  'symptom', 'symptoms', 'assessment', 'questionnaire', 'check',
  'report', 'reports', 'history', 'timeline', 'dashboard', 'home',
  'care', 'clinic', 'hospital', 'doctor', 'summary', 'profile', 'voice', 'assistant',
  // Action commands
  'add', 'record', 'enter', 'log', 'track', 'save', 'edit', 'change', 'update', 'cancel',
  'delete', 'remove', 'stop', 'start', 'help', 'explain', 'listen', 'speak', 'read', 'repeat',
  // Interrogatives & auxiliaries
  'what', 'where', 'when', 'why', 'how', 'who', 'which',
  'can', 'could', 'would', 'will', 'do', 'does', 'did', 'is', 'are', 'was', 'were', 'am', 'be', 'been',
  // Fillers & conversational particles
  'hello', 'hi', 'hey', 'please', 'thanks', 'thank', 'you', 'me', 'my', 'your', 'it', 'this', 'that',
  'yes', 'yeah', 'yep', 'no', 'nope', 'nah', 'not', 'none', 'nothing', 'skip', 'okay', 'ok', 'fine', 'good',
  'just', 'actually', 'instead', 'something', 'anything', 'new', 'some', 'all', 'a', 'an', 'the',
  'to', 'of', 'in', 'on', 'at', 'for', 'with', 'from', 'into', 'onto', 'by',
  'called', 'named', 'prescribed', 'take', 'taking', 'prescribe', 'prescriptions'
])

/**
 * Validates that a string can be an explicit medicine name, strictly excluding
 * navigation verbs, page names, question particles, and filler words.
 *
 * @param {string} name
 * @returns {boolean}
 */
export function isValidMedicineName(name = '') {
  if (!name || typeof name !== 'string') return false
  const trimmed = name.trim().toLowerCase()
  if (trimmed.length < 2 || trimmed.length > 50) return false
  if (/^\d+$/.test(trimmed)) return false
  if (/^(milligrams?|mg|tablets?|capsules?|drops?|puffs?|mcg|ml|g|grams?)$/i.test(trimmed)) return false
  if (RESERVED_WORDS.has(trimmed)) return false
  const parts = trimmed.split(/[\s\-]+/)
  if (parts.every((p) => RESERVED_WORDS.has(p))) return false
  return true
}

/**
 * Checks whether an utterance is an explicit cancellation request.
 *
 * @param {string} text
 * @returns {boolean}
 */
export function isExplicitCancellationPhrase(text = '') {
  if (!text || typeof text !== 'string') return false
  const norm = text.trim().toLowerCase()
  return /^(cancel|discard|forget it|abort|cancel that|cancel this|please cancel|don't save|do not save)\b/i.test(
    norm
  )
}

/**
 * Checks whether an utterance expresses cancellation (e.g. to discard a form).
 *
 * @param {string} text
 * @returns {boolean}
 */
export function isCancellationPhrase(text = '') {
  if (!text || typeof text !== 'string') return false
  const norm = text.trim().toLowerCase()
  if (isExplicitCancellationPhrase(norm)) return true
  // Match "no" or "stop" only if not followed by a correction (e.g. "no, change the frequency")
  return /^(cancel|never mind|stop|discard|forget it|don't save|do not save|abort|close)\b/i.test(norm) ||
    (/^(no|nope)\b/i.test(norm) && !/\b(change|instead|actually|update|edit|correct|dosage|frequency|instructions|name)\b/i.test(norm))
}

/**
 * Checks whether an utterance is asking for help or explanation of current page.
 *
 * @param {string} text
 * @returns {boolean}
 */
export function isPageHelpQuery(text = '') {
  if (!text || typeof text !== 'string') return false
  const norm = text.trim().toLowerCase()
  return (
    /\b(what can i do (here|on this page|on this screen))\b/i.test(norm) ||
    /\b(how (do|can) i use this (page|screen|app))\b/i.test(norm) ||
    /\b(explain this (page|screen))\b/i.test(norm) ||
    /\b(what is this (page|screen) for)\b/i.test(norm) ||
    /\b(what are (my )?options (here)?)\b/i.test(norm) ||
    /\b(help me with this (page|screen))\b/i.test(norm) ||
    /\b(where am i)\b/i.test(norm) ||
    /\bhow (do|can) i (add|record|view|see|find)\b/i.test(norm) ||
    /\bwhere (can|do) i (see|find|view)\b/i.test(norm) ||
    /\bwhat does this button do\b/i.test(norm) ||
    /\bcan you help me fill this form\b/i.test(norm)
  )
}

/**
 * Checks whether an utterance expresses a skip/pass or "don't know" response.
 *
 * @param {string} text
 * @returns {boolean}
 */
export function isSkipPhrase(text = '') {
  if (!text || typeof text !== 'string') return false
  const norm = text.trim().toLowerCase()
  return (
    /^(skip|none|no|nope|nothing|not sure|i don't know|idk|leave it blank|blank|ongoing|no end date|n\/a|pass|don't know|no instructions|no notes)\b/i.test(norm) ||
    /^(i do not know|not now|not right now|leave blank|keep it blank)$/i.test(norm)
  )
}

/**
 * Validates that a string is a strict YYYY-MM-DD calendar date.
 *
 * @param {string} str
 * @returns {boolean}
 */
export function isValidIsoDate(str = '') {
  if (!str || typeof str !== 'string') return false
  const match = str.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!match) return false
  const year = parseInt(match[1], 10)
  const month = parseInt(match[2], 10)
  const day = parseInt(match[3], 10)
  if (year < 1900 || year > 2100) return false
  if (month < 1 || month > 12) return false
  if (day < 1 || day > 31) return false
  const date = new Date(year, month - 1, day)
  return (
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
  )
}

/**
 * Parses conversational dates like "today", "yesterday", "tomorrow", or ISO dates.
 * Strictly returns YYYY-MM-DD or null. NEVER returns raw unparsed natural text.
 *
 * @param {string} text
 * @returns {string|null} ISO date string (YYYY-MM-DD) or null
 */
export function parseSpokenDate(text = '') {
  if (!text || typeof text !== 'string') return null
  const norm = text.trim().toLowerCase()

  // Explicitly reject non-calendar relative/ambiguous natural phrases and skip tokens
  if (
    /\b(next month|next week|next year|last month|last week|in a week|in a month|in two weeks|sometime|later|soon|ongoing|skip|not sure)\b/i.test(
      norm
    )
  ) {
    return null
  }

  const formatLocal = (d) => {
    const y = d.getFullYear()
    const m = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    return `${y}-${m}-${day}`
  }

  const now = new Date()
  if (norm === 'today') {
    return formatLocal(now)
  }
  if (norm === 'yesterday') {
    const d = new Date()
    d.setDate(d.getDate() - 1)
    return formatLocal(d)
  }
  if (norm === 'tomorrow') {
    const d = new Date()
    d.setDate(d.getDate() + 1)
    return formatLocal(d)
  }

  const isoMatch = norm.match(/\b(\d{4}-\d{2}-\d{2})\b/)
  if (isoMatch && isValidIsoDate(isoMatch[1])) {
    return isoMatch[1]
  }

  // Handle spoken calendar formats like "October 15, 2026", "15th of October 2026", "15 Oct 2026"
  const cleaned = norm
    .replace(/\b(\d{1,2})(?:st|nd|rd|th)\b/gi, '$1')
    .replace(/\bof\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  if (/\d/.test(cleaned)) {
    const parsed = Date.parse(cleaned)
    if (!isNaN(parsed)) {
      const d = new Date(parsed)
      const year = d.getFullYear()
      if (year >= 1900 && year <= 2100) {
        const iso = formatLocal(d)
        if (isValidIsoDate(iso)) {
          return iso
        }
      }
    }
  }

  return null
}

export const MEDICINE_FIELD_SEQUENCE = [
  'name',
  'dosage',
  'frequency',
  'instructions',
  'start_date',
  'end_date',
  'notes',
]

export function getNextMedicineField(slots = {}, currentField = null) {
  const fields = MEDICINE_FIELD_SEQUENCE
  const startIndex = currentField ? fields.indexOf(currentField) + 1 : 0
  for (let i = startIndex; i < fields.length; i++) {
    const f = fields[i]
    if (slots[f] === undefined || slots[f] === null) {
      return f
    }
  }
  return null
}

export function getMedicineFieldPrompt(field, slots = {}) {
  const name = slots.name || 'this medicine'
  switch (field) {
    case 'name':
      return 'What is the name of the medicine you want to add? For example, paracetamol or metformin.'
    case 'dosage':
      return `I've entered ${name}. What is the dose or frequency, such as 500mg or once daily? You can also say skip.`
    case 'frequency':
      return `How often do you take ${name}, such as once daily or twice a day? You can say skip if you are not sure.`
    case 'instructions':
      return `Are there any special instructions, such as with food or after meals? You can say skip.`
    case 'start_date':
      return `When did you or will you start taking ${name}? For example today, or say skip.`
    case 'end_date':
      return `Is there an end date for ${name}? You can say a date, or say ongoing or skip.`
    case 'notes':
      return `Would you like to add any personal notes for ${name}? You can say skip.`
    default:
      return null
  }
}

export function isDoseFilterIntent(text = '') {
  if (!text || typeof text !== 'string') return null
  const norm = text.trim().toLowerCase()

  // 1. Not taken doses / medicines (priority: "Show me the medicines I have not taken", "Show medicines that were not taken", "Show missed doses")
  if (
    /\b(?:medicines?|medications?|pills?|doses?)\s+(?:that\s+were\s+|that\s+are\s+|which\s+were\s+|which\s+are\s+|i\s+)?(?:not\s+taken|haven'?t\s+taken|have\s+not\s+taken|missed)\b/i.test(norm) ||
    /\b(?:not\s+taken|missed|un-taken)\s+(?:medicines?|medications?|pills?|doses?)\b/i.test(norm) ||
    /\b(?:show|list|display)\b.*\b(?:not\s+taken|haven'?t\s+taken|have\s+not\s+taken|missed)\b/i.test(norm)
  ) {
    return 'not_taken'
  }

  // 2. Taken doses / medicines ("Show the doses I have taken", "Show medicines taken", "Show taken doses")
  if (
    /\b(?:medicines?|medications?|pills?|doses?)\s+(?:that\s+were\s+|that\s+are\s+|which\s+were\s+|which\s+are\s+|i('?ve|\s+have)?\s+)?taken\b/i.test(norm) ||
    /\btaken\s+(?:medicines?|medications?|pills?|doses?)\b/i.test(norm) ||
    /\b(?:show|list|display)\b.*\b(?:medicines?|medications?|pills?|doses?)\b.*\b(?:i('?ve|\s+have)?\s+taken)\b/i.test(norm)
  ) {
    return 'taken'
  }

  // 3. Unconfirmed doses ("Show unconfirmed doses", "Show unconfirmed medicines", "Unconfirmed doses")
  if (
    /\bunconfirmed\s+(?:medicines?|medications?|pills?|doses?)\b/i.test(norm) ||
    /\b(?:medicines?|medications?|pills?|doses?)\s+unconfirmed\b/i.test(norm) ||
    /\b(?:show|list|display)\b.*\bunconfirmed\b/i.test(norm)
  ) {
    return 'unconfirmed'
  }

  // 4. All doses status filter / reset dose filter (e.g. "show all doses", "reset dose filter", "show all")
  // Note: "show today's doses", "today's scheduled doses", "scheduled doses today" are NAVIGATION intents to /medicines?tab=doses
  if (
    /\b(show\s+all\s+(?:doses?|medicines?|medications?|pills?)|show\s+all(?:\s+doses)?|all\s+doses|reset\s+(?:dose|medicine)\s+filter)\b/i.test(norm) &&
    !/\b(today|scheduled)\b/i.test(norm)
  ) {
    return 'all'
  }

  return null
}

/**
 * Checks whether an utterance expresses an intent to record a custom symptom
 * (e.g. "record a new symptom: throbbing toe pain", "add a symptom that isn't listed", "something else", "enter a custom symptom").
 *
 * @param {string} text
 * @returns {boolean}
 */
export function cleanCustomSymptomText(raw = '') {
  if (!raw || typeof raw !== 'string') return ''
  let cleaned = raw
    .trim()
    .replace(/^[:\-–.,\s]+/, '')
    .replace(/[.!?,;:\s]+$/, '')
    .replace(/\s+/g, ' ')
  // Strip conversational lead-ins if present
  cleaned = cleaned
    .replace(
      /^(?:i\s+have|i['’]m\s+having|i\s+am\s+having|i['’]ve\s+got|i\s+feel|i\s+am\s+experiencing|i['’]m\s+experiencing|experiencing|suffering\s+from|got|it['’]s|that\s+is)\s+/i,
      ''
    )
    .trim()
  cleaned = cleaned.replace(/^[:\-–.,\s]+/, '').replace(/[.!?,;:\s]+$/, '').trim()
  return cleaned
}

/**
 * Checks if user is asking to enter/select an unlisted custom symptom ("Something else").
 * e.g. "something else", "custom symptom", "record a new symptom: throbbing toe pain", "add a symptom that isn't listed"
 *
 * @param {string} text
 * @returns {boolean}
 */
export function isCustomSymptomIntent(text = '') {
  if (!text || typeof text !== 'string') return false
  const norm = text.trim().toLowerCase()
  return (
    /\b(something\s+else|custom\s+symptoms?|(?:enter|record|add|log)\s+(?:a\s+)?custom\s+symptoms?|symptoms?\s+(?:that\s+)?(?:isn[’']?t|is\s+not)\s+listed|(?:not\s+listed|unlisted)\s+symptoms?)\b/i.test(
      norm
    ) ||
    // "record a new symptom" with explicit symptom description or delimiter
    (/(?:record|add|enter|log)\s+(?:a\s+)?new\s+symptom[:\-.]?\s*(.+)/i.test(norm) &&
      Boolean(extractCustomSymptomText(text)))
  )
}

/**
 * Extracts custom symptom text if explicitly provided in a custom symptom command.
 * e.g. "record a new symptom: throbbing toe pain" -> "throbbing toe pain"
 *      "Record a new symptom. I have throbbing pain in my left toe." -> "throbbing pain in my left toe"
 *
 * @param {string} text
 * @returns {string}
 */
export function extractCustomSymptomText(text = '') {
  if (!text || typeof text !== 'string') return ''
  const trimmed = text.trim()

  // 1. Colon or dash delimiter format: "something else: ...", "new symptom - ...", "record a new symptom: ..."
  const colonMatch = trimmed.match(
    /(?:something\s+else|custom\s+symptoms?|new\s+symptoms?|(?:not\s+listed|unlisted)|(?:isn[’']?t|is\s+not)\s+listed)[:\-]\s*(.+)$/i
  )
  if (colonMatch && colonMatch[1]?.trim()) {
    return cleanCustomSymptomText(colonMatch[1])
  }

  // 2. Trailing clause: "record a new symptom. I have throbbing pain in my left toe."
  const trailMatch = trimmed.match(
    /(?:record\s+(?:a\s+)?new\s+symptom|enter\s+(?:a\s+)?custom\s+symptom|record\s+(?:a\s+)?custom\s+symptom|record\s+custom\s+symptom|record\s+(?:an?\s+)?unlisted\s+symptom|add\s+(?:a\s+)?symptom\s+that\s+(?:isn[’']?t|is\s+not)\s+listed|something\s+else)[.:;\-]?\s*(?:called\s+|named\s+|is\s+|for\s+|with\s+|:\s*)*(?:i\s+have|i['’]m\s+having|i\s+am\s+having|i['’]ve\s+got|i\s+feel|i\s+am\s+experiencing|i['’]m\s+experiencing|experiencing|suffering\s+from|got|it['’]s|that\s+is)?\s*(.+)$/i
  )
  if (trailMatch && trailMatch[1]?.trim()) {
    const candidate = cleanCustomSymptomText(trailMatch[1])
    if (candidate && !/^(please|now|here|today)$/i.test(candidate)) {
      return candidate
    }
  }

  return ''
}

export function parseReportTarget(text = '') {
  if (!text || typeof text !== 'string') return null
  const norm = text.trim().toLowerCase()

  if (/\b(just\s+uploaded|latest|most\s+recent|newest|last\s+uploaded)\b/i.test(norm)) {
    return { type: 'latest' }
  }

  const ordMatch =
    norm.match(/\b(first|1st|second|2nd|third|3rd|fourth|4th|fifth|5th|last)\s+report\b/i) ||
    norm.match(/\breport\s+(?:number\s+)?(1|2|3|4|5|one|two|three|four|five)\b/i)
  if (ordMatch) {
    const raw = ordMatch[1].toLowerCase()
    const map = {
      first: 0, '1st': 0, '1': 0, one: 0,
      second: 1, '2nd': 1, '2': 1, two: 1,
      third: 2, '3rd': 2, '3': 2, three: 2,
      fourth: 3, '4th': 3, '4': 3, four: 3,
      fifth: 4, '5th': 4, '5': 4, five: 4,
    }
    if (raw === 'last') return { type: 'last' }
    if (map[raw] !== undefined) {
      return { type: 'index', index: map[raw] }
    }
  }

  const cleaned = norm
    .replace(/\b(please|click|understand|explain|analyze|view|open|show|display|for|the|my|this|a|report|reports|button)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (cleaned.length >= 2) {
    return { type: 'query', query: cleaned }
  }

  return null
}

export function isUnderstandReportIntent(text = '') {
  if (!text || typeof text !== 'string') return false
  const norm = text.trim().toLowerCase()
  return (
    /\b(understand|analyze|explain)\b.*\breports?\b/i.test(norm) ||
    /\b(click|press|tap)\s+understand\b/i.test(norm) ||
    /\bwhat does (this|the|my)\s+.*report mean\b/i.test(norm) ||
    /\bunderstand(\s+this)?\s+report\b/i.test(norm) ||
    /\bunderstand\s+(?:the\s+)?(?:report\s+i\s+just\s+uploaded|first\s+report|second\s+report|latest\s+report|newest\s+report)\b/i.test(norm)
  )
}

export function isViewReportIntent(text = '') {
  if (!text || typeof text !== 'string') return false
  const norm = text.trim().toLowerCase()
  return (
    /\b(view|see|display|download)\b.*\breports?\b/i.test(norm) ||
    /\b(click|press|tap)\s+view\b/i.test(norm) ||
    /\bview\s+(?:the\s+)?(?:latest\s+report|first\s+report|second\s+report|newest\s+report|report\s+i\s+just\s+uploaded)\b/i.test(norm)
  )
}

export function isUploadReportIntent(text = '') {
  if (!text || typeof text !== 'string') return false
  const norm = text.trim().toLowerCase()
  return (
    /\b(upload|add)\b.*\b(report|reports)\b/i.test(norm) ||
    /\b(click|press|tap|open)\b.*\bupload\b.*\b(report|button|dialog|file)\b/i.test(norm) ||
    /\b(help\s+me\s+upload|can\s+you\s+help\s+me\s+upload)\b/i.test(norm) ||
    /\bupload\s+(?:a\s+|my\s+)?(?:blood|lab|medical|doctor|test|health|hospital|prescription)?\s*reports?\b/i.test(norm)
  )
}

export function isGoBackIntent(text = '') {
  if (!text || typeof text !== 'string') return false
  const norm = text.trim().toLowerCase()
  if (matchRouteFromText(norm)) return false

  return (
    /^(go\s+back|back|previous\s+page|return|take\s+me\s+back)\b/i.test(norm) ||
    /\b(go\s+back\s+to\s+the\s+previous\s+page|go\s+back)\b/i.test(norm)
  )
}

/**
 * Checks whether an utterance is asking to add or record a medicine.
 *
 * @param {string} text
 * @returns {boolean}
 */
export function isAddMedicineIntent(text = '') {
  if (!text || typeof text !== 'string') return false
  const norm = text.trim().toLowerCase()

  // Explicit add medicine keywords
  if (
    /\b(add|record|enter|log|new|save|want\s+to\s+add|need\s+to\s+add)\s+(a\s+)?(new\s+)?(medicine|medication|pill|prescription|dose)\b/i.test(
      norm
    )
  ) {
    return true
  }

  // "Help me add my medicine"
  if (/\bhelp\s+me\s+(add|record|enter)\s+(my\s+)?(medicine|pill|medication)/i.test(norm)) {
    return true
  }

  // "I want to add [medicine]" or "Add [medicine]"
  if (/\b(?:i\s+want\s+to\s+add|help\s+me\s+add|add)\s+([a-zA-Z0-9\-]+)/i.test(norm)) {
    const m = norm.match(/\b(?:i\s+want\s+to\s+add|help\s+me\s+add|add)\s+([a-zA-Z0-9\-]+)/i)
    if (m && m[1] && isValidMedicineName(m[1])) {
      return true
    }
  }

  // Prescription / dosage pattern: e.g. "I take metformin 500mg" or "add paracetamol 650mg"
  if (
    /\b(add|take|prescribed)\s+[a-z0-9\-]+\s+\d+\s*(mg|mcg|g|ml|tablet|tablets|puff|puffs)\b/i.test(
      norm
    )
  ) {
    return true
  }

  return false
}

/**
 * Checks whether an utterance is asking to record a symptom.
 *
 * @param {string} text
 * @returns {boolean}
 */
export function isRecordSymptomIntent(text = '') {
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

  // Explicit record symptom phrases (e.g. "record my symptoms", "log a symptom", "track symptoms", "record a new symptom")
  if (
    /\b(record|log|track|add|enter|write\s+down|note)\s+(?:a\s+|new\s+|my\s+|the\s+)*(symptoms?|how\s+i\s+feel|what\s+i('?m|\s+am)\s+feeling|health\s+problem)\b/i.test(
      norm
    )
  ) {
    return true
  }

  // "I want to record what I am feeling", "I need to record my symptoms"
  if (
    /\b(?:want|need|like)\s+to\s+(?:record|log|track|note|enter|write\s+down)\s+(?:a\s+|new\s+|my\s+|the\s+)*(?:symptoms?|what\s+i('?m|\s+am)\s+feeling|how\s+i\s+feel|health\s+problem)\b/i.test(
      norm
    )
  ) {
    return true
  }

  if (/\bhelp\s+me\s+(?:to\s+)?(record|log|track|write\s+down|enter|note)\s+(?:my\s+|the\s+|a\s+)?(?:new\s+)?(symptoms?|pain|what\s+i('?m|\s+am)\s+feeling|how\s+i\s+feel)\b/i.test(norm)) {
    return true
  }

  // Statements of getting or having new symptoms:
  // e.g. "I think I am getting new symptoms", "I have a new symptom"
  if (
    /\b(?:i\s+think\s+)?(?:i\s+am|i'm)\s+(?:getting|developing|having|experiencing)\s+(?:a\s+)?(?:new\s+)?symptoms?\b/i.test(norm) ||
    /\b(?:i\s+have|i've\s+got|i\s+got)\s+(?:a\s+)?new\s+symptoms?\b/i.test(norm)
  ) {
    return true
  }

  // Direct statement of feeling pain or symptom to record:
  // e.g., "I have a headache since yesterday", "my knee hurts", "record that I have stomach pain"
  if (
    /\b(i have|experiencing|suffering from|feeling|got a|my)\s+[a-z\s]{2,20}\s*(pain|ache|headache|nausea|cough|fever|swelling|cramps|rash)\b/i.test(
      norm
    )
  ) {
    return true
  }

  return false
}

/**
 * Extracts structured medicine details from natural language speech.
 * Does NOT guess missing values — fields are only populated if explicitly stated.
 *
 * @param {string} text
 * @returns {{ name: string|null, dosage: string|null, frequency: string|null, instructions: string|null }}
 */
export function extractMedicineSlots(text = '') {
  const result = {
    name: null,
    dosage: null,
    frequency: null,
    instructions: null,
  }

  if (!text || typeof text !== 'string') return result
  const cleaned = text.trim()

  // If text is a navigation command, page help query, or explicit cancellation, do not extract a medicine name!
  if (matchRouteFromText(cleaned) || isPageHelpQuery(cleaned) || isExplicitCancellationPhrase(cleaned)) {
    return result
  }

  // 1. Extract dosage: e.g., "500 mg", "500mg", "10ml", "1 tablet", "2 puffs", "25 mcg"
  const dosageMatch = cleaned.match(
    /\b(\d+(?:\.\d+)?\s*(?:mg|mcg|micrograms?|milligrams?|g|grams?|ml|milliliters?|tablets?|capsules?|pills?|puffs?|drops?))\b/i
  )
  if (dosageMatch) {
    result.dosage = dosageMatch[1].trim()
  }

  // 2. Extract frequency: e.g. "once daily", "twice a day", "three times a day", "every morning", "at bedtime", "every 8 hours"
  const freqMatch = cleaned.match(
    /\b((?:once|twice|three\s+times|four\s+times|1\s+time|2\s+times|3\s+times)\s+(?:a\s+day|daily|per\s+day|every\s+day)|every\s+(?:morning|evening|night|\d+\s+hours)|at\s+bedtime|as\s+needed|with\s+meals)\b/i
  )
  if (freqMatch) {
    result.frequency = freqMatch[1].trim()
  }

  // 3. Extract instructions: e.g. "with food", "before breakfast", "after meals", "with water", "with breakfast"
  const instMatch = cleaned.match(
    /\b((?:with|without)\s+(?:food|meals|water|breakfast|lunch|dinner)|before\s+(?:breakfast|lunch|dinner|meals|bed)|after\s+(?:breakfast|lunch|dinner|meals))\b/i
  )
  if (instMatch) {
    result.instructions = instMatch[1].trim()
  }

  // 4. Extract medicine name:
  // Patterns like: "add [name]", "take [name] 500mg", "new medicine [name]", "medicine named [name]", or directly "[name] 500mg"
  const namePatterns = [
    /\b(?:named|called)\s+([a-zA-Z0-9\-]+)/i,
    /\b(?:i\s+want\s+to\s+add|help\s+me\s+add|want\s+to\s+add|add|record|enter|save|prescribed|take)\s+(?:a\s+)?(?:new\s+)?(?:medicine\s+)?([a-zA-Z0-9\-]+)/i,
    /\b(?:medicine|medication|pill)\s+is\s+([a-zA-Z0-9\-]+)/i,
    /\b(?:medicine|medication|pill):\s*([a-zA-Z0-9\-]+)/i,
    /^([a-zA-Z0-9\-]+)(?=[,\s]+(?:\d+|once|twice|every|with|before|after|$)|$)/i,
    /^([a-zA-Z0-9\-]{2,30})$/i,
  ]

  for (const pat of namePatterns) {
    const match = cleaned.match(pat)
    if (match && match[1]) {
      const candidate = match[1].trim()
      if (isValidMedicineName(candidate)) {
        result.name = candidate.charAt(0).toUpperCase() + candidate.slice(1)
        break
      }
    }
  }

  return result
}

/**
 * Extracts structured symptom details from natural language speech.
 * Does NOT guess missing values — fields are only populated if explicitly stated.
 *
 * @param {string} text
 * @returns {{ symptom_name: string|null, severity: number|null, started_at: string|null, notes: string|null }}
 */
export function extractSymptomSlots(text = '') {
  const result = {
    symptom_name: null,
    severity: null,
    started_at: null,
    notes: null,
  }

  if (!text || typeof text !== 'string') return result
  const cleaned = text.trim()

  // 1. Extract severity (1-10 with explicit keyword or /10 ratio)
  const numSevMatch =
    cleaned.match(
      /\b(?:severity(?:\s+is)?|rate(?:\s+it)?|rating(?:\s+is)?|pain(?:\s+is|\s+level)?|level(?:\s+is)?)\s+(\d{1,2})\b/i
    ) || cleaned.match(/\b(\d{1,2})\s*(?:\/|\s*out\s+of\s*)\s*10\b/i)

  if (numSevMatch) {
    const val = parseInt(numSevMatch[1], 10)
    if (val >= 1 && val <= 10) {
      result.severity = val
    }
  }

  if (result.severity === null) {
    const standaloneNum = cleaned.match(/^(?:about\s+|around\s+|it(?:'?s|\s+is)\s+|level\s+|rating\s+)?(\d{1,2})$/i)
    if (standaloneNum) {
      const val = parseInt(standaloneNum[1], 10)
      if (val >= 1 && val <= 10) {
        result.severity = val
      }
    }
  }

  if (result.severity === null) {
    const wordNums = {
      one: 1, two: 2, three: 3, four: 4, five: 5,
      six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
    }
    const cleanLower = cleaned.toLowerCase()
    for (const [w, n] of Object.entries(wordNums)) {
      if (new RegExp(`^(?:about\\s+|around\\s+|it(?:'?s|\\s+is)\\s+)?${w}$`, 'i').test(cleanLower)) {
        result.severity = n
        break
      }
    }
  }

  if (result.severity === null) {
    if (/\b(very\s+severe|extremely\s+painful|unbearable)\b/i.test(cleaned)) {
      result.severity = 9
    } else if (/\b(severe|bad|high)\b/i.test(cleaned)) {
      result.severity = 7
    } else if (/\b(moderate|medium|average)\b/i.test(cleaned)) {
      result.severity = 5
    } else if (/\b(mild|slight|minor|little)\b/i.test(cleaned)) {
      result.severity = 3
    }
  }

  // 2. Extract start timing: e.g. "today", "yesterday", "2 days ago", "since monday", "last week"
  const startMatch = cleaned.match(
    /\b(?:since\s+)?(today|yesterday|\d+\s+days\s+ago|\d+\s+weeks\s+ago|last\s+night|this\s+morning|[a-zA-Z]+\s+ago)\b/i
  )
  if (startMatch) {
    result.started_at = startMatch[1].trim()
  }

  // 3. Extract common symptom names
  const symptomKeywords = [
    'headache',
    'fever',
    'cough',
    'sore throat',
    'back pain',
    'knee pain',
    'joint pain',
    'stomach pain',
    'abdominal pain',
    'nausea',
    'vomiting',
    'dizziness',
    'fatigue',
    'tiredness',
    'shortness of breath',
    'skin rash',
    'earache',
    'leg pain',
    'muscle ache',
  ]

  for (const sym of symptomKeywords) {
    const reg = new RegExp(`\\b${sym}\\b`, 'i')
    if (reg.test(cleaned)) {
      result.symptom_name = sym.charAt(0).toUpperCase() + sym.slice(1)
      break
    }
  }

  // If no common keyword matched, check patterns like "symptom is [name]" or "feeling [name]"
  if (!result.symptom_name) {
    const phraseMatch = cleaned.match(
      /\b(?:symptom\s+(?:is|of)|feeling|experiencing)\s+([a-zA-Z\s]{3,25})(?=\s+(?:since|severity|started|with|and|$))/i
    )
    if (phraseMatch && phraseMatch[1]) {
      const cand = phraseMatch[1].trim()
      if (cand.length > 2) {
        result.symptom_name = cand.charAt(0).toUpperCase() + cand.slice(1)
      }
    }
  }

  // Store original patient utterance as contextual notes
  result.notes = cleaned

  return result
}

/**
 * Builds conversational read-back text for a proposed medicine record.
 *
 * @param {{ name?: string, dosage?: string, frequency?: string, instructions?: string }} med
 * @returns {string}
 */
export function formatMedicineReadback(med = {}) {
  const parts = []
  parts.push(`Medicine: ${med.name || 'Not provided'}`)
  if (med.dosage) parts.push(`Dosage: ${med.dosage}`)
  if (med.frequency) parts.push(`Frequency: ${med.frequency}`)
  if (med.instructions) parts.push(`Instructions: ${med.instructions}`)
  if (med.start_date) parts.push(`Start date: ${med.start_date}`)
  if (med.end_date) parts.push(`End date: ${med.end_date}`)
  if (med.is_current !== undefined) parts.push(`Currently taking: ${med.is_current ? 'Yes' : 'No'}`)
  if (med.notes) parts.push(`Notes: ${med.notes}`)

  return `Here is what I have recorded for your medicine: ${parts.join(', ')}. Should I save this to your account? Say "Yes" to save or "Cancel" to discard.`
}

/**
 * Builds conversational read-back text for a proposed symptom record.
 *
 * @param {{ symptom_name?: string, severity?: number, started_at?: string, notes?: string }} sym
 * @returns {string}
 */
export function formatSymptomReadback(sym = {}) {
  const parts = []
  parts.push(`Symptom: ${sym.symptom_name || 'Not provided'}`)
  if (sym.severity) parts.push(`Severity: ${sym.severity}/10`)
  if (sym.started_at) parts.push(`Started: ${sym.started_at}`)

  return `Here is what I have recorded: ${parts.join(', ')}. Should I save this symptom to your account? Say "Yes" to save or "Cancel" to discard.`
}

/**
 * Validates collected medicine details before database persistence.
 *
 * @param {{ name?: string, start_date?: string, end_date?: string }} med
 * @returns {{ isValid: boolean, error?: string }}
 */
export function validateMedicineData(med = {}) {
  if (!med.name || !med.name.trim()) {
    return {
      isValid: false,
      error: 'Medicine name is required. Please provide a medicine name.',
    }
  }

  if (med.start_date && typeof med.start_date === 'string' && med.start_date.trim()) {
    const s = med.start_date.trim()
    if (!isValidIsoDate(s)) {
      return {
        isValid: false,
        error: `Invalid start date "${s}". Please provide a calendar date in YYYY-MM-DD format or say skip.`,
      }
    }
  }

  if (med.end_date && typeof med.end_date === 'string' && med.end_date.trim()) {
    const e = med.end_date.trim()
    if (!isValidIsoDate(e)) {
      return {
        isValid: false,
        error: `Invalid end date "${e}". Please provide a calendar date in YYYY-MM-DD format or say skip.`,
      }
    }

    if (med.start_date && typeof med.start_date === 'string' && med.start_date.trim()) {
      if (e < med.start_date.trim()) {
        return {
          isValid: false,
          error: 'End date cannot be earlier than start date.',
        }
      }
    }
  }

  return { isValid: true }
}

/**
 * Validates collected symptom details before database persistence.
 *
 * @param {{ symptom_name?: string, severity?: number }} sym
 * @returns {{ isValid: boolean, error?: string }}
 */
export function validateSymptomData(sym = {}) {
  if (!sym.symptom_name || !sym.symptom_name.trim()) {
    return {
      isValid: false,
      error: 'Symptom name is required. Please describe the symptom you are experiencing.',
    }
  }
  if (typeof sym.severity === 'number' && (sym.severity < 1 || sym.severity > 10)) {
    return {
      isValid: false,
      error: 'Severity must be a number between 1 and 10.',
    }
  }
  return { isValid: true }
}

/**
 * Checks whether an utterance expresses an intent to update user profile fields.
 *
 * @param {string} text
 * @returns {boolean}
 */
export function isProfileUpdateIntent(text = '') {
  if (!text || typeof text !== 'string') return false
  const norm = text.trim().toLowerCase()
  return (
    /\b(change|update|set|edit)\s+(my\s+)?(name|full\s+name|phone|phone\s+number|language|preferred\s+language|emergency\s+contact|profile)\b/i.test(norm) ||
    /\b(my\s+name\s+is)\b/i.test(norm) ||
    /\b(edit\s+my\s+profile|update\s+my\s+profile|change\s+my\s+profile)\b/i.test(norm)
  )
}

/**
 * Extracts profile field slots from an utterance.
 *
 * @param {string} text
 * @returns {Record<string, string>}
 */
export function extractProfileSlots(text = '') {
  const slots = {}
  if (!text || typeof text !== 'string') return slots
  const norm = text.trim()

  // Full Name
  const nameMatch =
    norm.match(/\b(?:change|update|set|make)\s+(?:my\s+)?(?:name|full\s+name)\s+(?:to|is|as)\s+([a-zA-Z\s]+)/i) ||
    norm.match(/\b(?:my\s+name\s+is)\s+([a-zA-Z\s]+)/i)

  if (nameMatch && nameMatch[1]) {
    const rawName = nameMatch[1].trim().replace(/[.,!?;]+$/, '').trim()
    const cleanName = rawName.split(/\s+/).filter(w => !/^(please|thanks|thank\s+you|and|save|update)$/i.test(w)).join(' ')
    if (cleanName && cleanName.length >= 2) {
      slots.full_name = cleanName.charAt(0).toUpperCase() + cleanName.slice(1)
    }
  }

  // Phone
  const phoneMatch =
    norm.match(/\b(?:change|update|set)\s+(?:my\s+)?(?:phone|mobile|cell)(?:\s+number)?\s+(?:to|is)\s+([0-9\+\-\s]{8,15})/i) ||
    norm.match(/\b(?:phone|mobile)\s+(?:number\s+)?(?:is\s+)?([0-9\+\-\s]{8,15})/i)

  if (phoneMatch && phoneMatch[1]) {
    slots.phone = phoneMatch[1].trim().replace(/[\s\-]+/g, '')
  }

  // Emergency Contact Name
  const ecMatch = norm.match(/\b(?:change|update|set)\s+(?:my\s+)?emergency\s+contact(?:\s+name)?\s+(?:to|is)\s+([a-zA-Z\s]+)/i)
  if (ecMatch && ecMatch[1]) {
    const cleanEc = ecMatch[1].trim().replace(/[.,!?;]+$/, '').trim()
    if (cleanEc) {
      slots.emergency_contact_name = cleanEc.charAt(0).toUpperCase() + cleanEc.slice(1)
    }
  }

  // Emergency Contact Phone
  const ecPhoneMatch = norm.match(/\b(?:change|update|set)\s+(?:my\s+)?emergency(?:\s+contact)?\s+phone\s+(?:to|is)\s+([0-9\+\-\s]{8,15})/i)
  if (ecPhoneMatch && ecPhoneMatch[1]) {
    slots.emergency_contact_phone = ecPhoneMatch[1].trim().replace(/[\s\-]+/g, '')
  }

  // Preferred Language
  const langMatch = norm.match(/\b(?:change|update|set)\s+(?:my\s+)?(?:preferred\s+)?language\s+(?:to|is)\s+(english|hindi|tamil|telugu|bengali|marathi|kannada|malayalam|gujarati|punjabi)/i)
  if (langMatch && langMatch[1]) {
    const l = langMatch[1].toLowerCase()
    slots.preferred_language = l.charAt(0).toUpperCase() + l.slice(1)
  }

  return slots
}

/**
 * Formats a patient-friendly readback for profile updates.
 *
 * @param {Record<string, string>} slots
 * @returns {string}
 */
export function formatProfileReadback(slots = {}) {
  const parts = []
  if (slots.full_name) parts.push(`name to ${slots.full_name}`)
  if (slots.phone) parts.push(`phone number to ${slots.phone}`)
  if (slots.emergency_contact_name) parts.push(`emergency contact to ${slots.emergency_contact_name}`)
  if (slots.emergency_contact_phone) parts.push(`emergency contact phone to ${slots.emergency_contact_phone}`)
  if (slots.preferred_language) parts.push(`language to ${slots.preferred_language}`)

  if (parts.length === 0) {
    return "I've opened your profile editing form. What would you like to update?"
  }
  return `I have updated your ${parts.join(', and ')}. Would you like me to save these changes to your profile?`
}

/**
 * Checks whether an utterance expresses an intent to set or schedule a medication reminder.
 *
 * @param {string} text
 * @returns {boolean}
 */
export function isReminderIntent(text = '') {
  if (!text || typeof text !== 'string') return false
  const norm = text.trim().toLowerCase()
  return (
    /\b(remind\s+me|set\s+(a\s+)?reminder|add\s+(a\s+)?reminder|schedule\s+(a\s+)?reminder|create\s+(a\s+)?reminder)\b/i.test(norm)
  )
}

/**
 * Extracts reminder slots (time, medication) from an utterance.
 *
 * @param {string} text
 * @returns {Record<string, string>}
 */
export function extractReminderSlots(text = '') {
  const slots = {}
  if (!text || typeof text !== 'string') return slots
  const norm = text.trim().toLowerCase()

  // Time extraction
  const timeMatch = norm.match(/\b(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm|in\s+the\s+morning|in\s+the\s+evening|in\s+the\s+afternoon|at\s+night|o'clock)?\b/i)
  if (timeMatch) {
    let hour = parseInt(timeMatch[1], 10)
    const minute = timeMatch[2] ? parseInt(timeMatch[2], 10) : 0
    const period = (timeMatch[3] || '').toLowerCase()

    if (hour >= 1 && hour <= 24) {
      if (/pm|evening|night/i.test(period) && hour < 12) {
        hour += 12
      } else if (/am|morning/i.test(period) && hour === 12) {
        hour = 0
      } else if (!period && hour <= 7) {
        hour += 12
      }
      const padHour = String(hour).padStart(2, '0')
      const padMin = String(minute).padStart(2, '0')
      slots.reminder_time = `${padHour}:${padMin}`
    }
  }

  // Medication extraction
  const medMatch =
    norm.match(/\b(?:for|to\s+take)\s+([a-z0-9\s\-]+?)(?:\s+at|\s+every|\s+in|$)/i) ||
    norm.match(/\b(?:remind\s+me\s+about)\s+([a-z0-9\s\-]+?)(?:\s+at|\s+every|$)/i)

  if (medMatch && medMatch[1]) {
    const candidate = medMatch[1].trim()
    if (isValidMedicineName(candidate)) {
      slots.medication_name = candidate.charAt(0).toUpperCase() + candidate.slice(1)
    }
  }

  return slots
}

/**
 * Formats a patient-friendly readback for reminder creation.
 *
 * @param {Record<string, string>} slots
 * @returns {string}
 */
export function formatReminderReadback(slots = {}) {
  const med = slots.medication_name ? `for ${slots.medication_name}` : 'for your medicine'
  const time = slots.reminder_time || '8:00 AM'
  return `I have prepared a daily reminder ${med} at ${time}. Would you like me to save this reminder schedule?`
}

/**
 * Primary intent analyzer: evaluates emergency safety first, then checks
 * active flow confirmation/cancellation, navigation, page guidance,
 * and form entry before falling back to general health queries.
 *
 * @param {string} text
 * @param {{ currentPage?: string, activeFlow?: { type: string, stage: string, data: any }|null }} context
 * @returns {{
 *   intent: string,
 *   targetRoute?: string,
 *   pageGuidance?: any,
 *   slots?: any,
 *   readback?: string,
 *   safetyScreen?: any,
 *   requiresClarification?: boolean,
 *   clarificationPrompt?: string,
 * }}
 */
export function parseVoiceIntent(text = '', context = {}) {
  if (!text || typeof text !== 'string') {
    return { intent: INTENTS.HEALTH_QUESTION }
  }

  const trimmed = text.trim()
  const { currentPage = '/dashboard', activeFlow = null } = context

  // 1. Mandatory Step: Deterministic Emergency Screening
  // Emergency indicators ALWAYS take precedence over any form or navigation request
  const safety = screenVoiceQuestionSafety(trimmed)
  if (safety.isEmergency) {
    return {
      intent: INTENTS.EMERGENCY,
      safetyScreen: safety,
    }
  }

  // 2. Active Flow Handling (Confirm / Cancel / Edit / Collecting / Symptom Assessment)
  if (activeFlow && activeFlow.type === 'symptom_assessment') {
    if (activeFlow.stage === 'confirming') {
      if (isConfirmationPhrase(trimmed)) {
        return {
          intent: INTENTS.CONFIRM,
          activeFlow,
        }
      }
      if (isCancellationPhrase(trimmed)) {
        return {
          intent: INTENTS.CANCEL,
          activeFlow,
        }
      }
    }

    const control = parseAssessmentControlIntent(trimmed)
    if (control === 'cancel') {
      return {
        intent: INTENTS.CANCEL,
        activeFlow,
      }
    }
    if (control) {
      return {
        intent: INTENTS.SYMPTOM_ASSESSMENT_STEP,
        controlAction: control,
        activeFlow,
      }
    }

    if (activeFlow.stage === 'select_symptom') {
      if (isCustomSymptomIntent(trimmed)) {
        const customText = extractCustomSymptomText(trimmed)
        if (customText) {
          const symMatch = matchSymptomFromText(customText)
          if (symMatch.matched) {
            return {
              intent: INTENTS.START_SYMPTOM_ASSESSMENT,
              symptomId: symMatch.symptomId,
              symptomDef: symMatch.symptomDef,
              activeFlow,
            }
          }
        }
        return {
          intent: INTENTS.START_SYMPTOM_ASSESSMENT,
          symptomId: 'something_else',
          customSymptom: customText,
          customSymptomText: customText,
          isCustom: true,
          activeFlow,
        }
      }
      const match = matchSymptomFromText(trimmed)
      if (match.matched) {
        return {
          intent: INTENTS.START_SYMPTOM_ASSESSMENT,
          symptomId: match.symptomId,
          symptomDef: match.symptomDef,
          activeFlow,
        }
      }
      // If patient describes an unlisted symptom in response to "What symptom are you experiencing?"
      const cleaned = cleanCustomSymptomText(trimmed)
      if (
        cleaned &&
        cleaned.length >= 2 &&
        !/^(no|none|cancel|stop|skip|help|what|hello|hi|yes|not\s+sure)\b/i.test(cleaned)
      ) {
        const cleanedMatch = matchSymptomFromText(cleaned)
        if (cleanedMatch.matched) {
          return {
            intent: INTENTS.START_SYMPTOM_ASSESSMENT,
            symptomId: cleanedMatch.symptomId,
            symptomDef: cleanedMatch.symptomDef,
            activeFlow,
          }
        }
        return {
          intent: INTENTS.START_SYMPTOM_ASSESSMENT,
          symptomId: 'something_else',
          customSymptom: cleaned,
          customSymptomText: cleaned,
          isCustom: true,
          activeFlow,
        }
      }
      return {
        intent: INTENTS.START_SYMPTOM_ASSESSMENT,
        symptomId: null,
        isAmbiguous: true,
        clarificationPrompt:
          "I didn't quite catch which symptom or body area. You can say leg pain, back pain, cough, or fever.",
        activeFlow,
      }
    }

    if (activeFlow.stage === 'answering_question') {
      const match = matchAnswerToQuestion(trimmed, activeFlow.currentQuestion)
      if (match.matched) {
        return {
          intent: INTENTS.SYMPTOM_ASSESSMENT_STEP,
          answerValue: match.value,
          activeFlow,
        }
      }
      return {
        intent: INTENTS.SYMPTOM_ASSESSMENT_STEP,
        error: match.error,
        activeFlow,
      }
    }
  }

  if (activeFlow && activeFlow.stage === 'confirming') {
    if (isConfirmationPhrase(trimmed)) {
      return {
        intent: INTENTS.CONFIRM,
        activeFlow,
      }
    }

    // Check if user is trying to correct a field during confirmation (e.g. "No, change the frequency" or "Change dosage to 500mg")
    if (activeFlow.type === 'medicine') {
      if (/^(no(\s*,)?\s*(that is the\s+)?wrong medicine|wrong medicine)\b/i.test(trimmed)) {
        const resetSlots = { ...(activeFlow.data || {}) }
        delete resetSlots.name
        return {
          intent: INTENTS.ADD_MEDICINE,
          slots: resetSlots,
          currentField: 'name',
          requiresClarification: true,
          clarificationPrompt: 'My apologies. What is the correct name of the medicine?',
        }
      }
      const isCorrection = /\b(change|correct|edit|update|no not|instead of|make it|actually)\b/i.test(trimmed)
      if (isCorrection || extractMedicineSlots(trimmed).name || extractMedicineSlots(trimmed).dosage || extractMedicineSlots(trimmed).frequency) {
        const edits = extractMedicineSlots(trimmed)
        const updated = {
          ...(activeFlow.data || {}),
        }
        if (edits.name && isValidMedicineName(edits.name)) updated.name = edits.name
        if (edits.dosage) updated.dosage = edits.dosage
        if (edits.frequency) updated.frequency = edits.frequency
        if (edits.instructions) updated.instructions = edits.instructions
        if (/\b(change|set|make)\s+(the\s+)?(start\s+date)\s+(to\s+)?(.*)/i.test(trimmed)) {
          const m = trimmed.match(/\b(change|set|make)\s+(the\s+)?(start\s+date)\s+(to\s+)?(.*)/i)
          if (m && m[5]) {
            const raw = m[5].trim()
            if (isSkipPhrase(raw)) {
              updated.start_date = ''
            } else {
              const parsed = parseSpokenDate(raw)
              if (parsed) {
                updated.start_date = parsed
              } else {
                return {
                  intent: INTENTS.ADD_MEDICINE,
                  slots: updated,
                  currentField: 'start_date',
                  requiresClarification: true,
                  clarificationPrompt: `I couldn't identify a specific calendar date from "${raw}". Please specify a date like today or 2026-10-15, or say skip.`,
                }
              }
            }
          }
        }
        if (/\b(change|set|make)\s+(the\s+)?(end\s+date)\s+(to\s+)?(.*)/i.test(trimmed)) {
          const m = trimmed.match(/\b(change|set|make)\s+(the\s+)?(end\s+date)\s+(to\s+)?(.*)/i)
          if (m && m[5]) {
            const raw = m[5].trim()
            if (isSkipPhrase(raw) || /^(ongoing|no end date|none|blank)$/i.test(raw)) {
              updated.end_date = ''
            } else {
              const parsed = parseSpokenDate(raw)
              if (parsed) {
                if (updated.start_date && parsed < updated.start_date) {
                  return {
                    intent: INTENTS.ADD_MEDICINE,
                    slots: updated,
                    currentField: 'end_date',
                    requiresClarification: true,
                    clarificationPrompt: `The end date cannot be earlier than the start date (${updated.start_date}). Please specify a later end date, or say ongoing or skip.`,
                  }
                }
                updated.end_date = parsed
              } else {
                return {
                  intent: INTENTS.ADD_MEDICINE,
                  slots: updated,
                  currentField: 'end_date',
                  requiresClarification: true,
                  clarificationPrompt: `I couldn't identify a specific calendar date from "${raw}". Please specify a date like 2026-11-15, or say ongoing or skip.`,
                }
              }
            }
          }
        }

        return {
          intent: INTENTS.ADD_MEDICINE,
          slots: updated,
          readback: formatMedicineReadback(updated),
        }
      }
    } else if (activeFlow.type === 'symptom') {
      const isCorrection = /\b(change|correct|edit|update|no not|instead of|make it|actually)\b/i.test(trimmed)
      if (isCorrection || extractSymptomSlots(trimmed).symptom_name || extractSymptomSlots(trimmed).severity !== null) {
        const edits = extractSymptomSlots(trimmed)
        const updated = {
          ...(activeFlow.data || {}),
        }
        if (edits.symptom_name) updated.symptom_name = edits.symptom_name
        if (edits.severity !== null) updated.severity = edits.severity
        if (edits.started_at) updated.started_at = edits.started_at

        return {
          intent: INTENTS.RECORD_SYMPTOM,
          slots: updated,
          readback: formatSymptomReadback(updated),
        }
      }
    } else if (activeFlow.type === 'profile') {
      const edits = extractProfileSlots(trimmed)
      const updated = {
        ...(activeFlow.data || {}),
        ...edits,
      }
      return {
        intent: INTENTS.UPDATE_PROFILE,
        slots: updated,
        readback: formatProfileReadback(updated),
      }
    } else if (activeFlow.type === 'reminder') {
      const edits = extractReminderSlots(trimmed)
      const updated = {
        ...(activeFlow.data || {}),
        ...edits,
      }
      return {
        intent: INTENTS.ADD_REMINDER,
        slots: updated,
        readback: formatReminderReadback(updated),
      }
    }

    if (isCancellationPhrase(trimmed)) {
      return {
        intent: INTENTS.CANCEL,
        activeFlow,
      }
    }
  }

  // 3. Multi-turn collecting stage (filling missing fields through speech)
  if (activeFlow && activeFlow.stage === 'collecting') {
    if (isExplicitCancellationPhrase(trimmed)) {
      return {
        intent: INTENTS.CANCEL,
        activeFlow,
      }
    }

    // Preempt with route match or page help if the patient explicitly gave a navigation command or help request
    const matchedRoute = matchRouteFromText(trimmed)
    if (matchedRoute) {
      return {
        intent: INTENTS.NAVIGATE,
        targetRoute: matchedRoute,
      }
    }

    if (isPageHelpQuery(trimmed)) {
      return {
        intent: INTENTS.PAGE_HELP,
        pageGuidance: getPageGuidance(currentPage),
      }
    }

    if (activeFlow.type === 'medicine') {
      const currentSlots = {
        ...(activeFlow.data || {}),
      }
      const currentField = activeFlow.currentField || (currentSlots.name ? 'dosage' : 'name')

      // Check for early save: "Save it", "Save", "That's all, save it", "Done", "Save medicine"
      if (
        /^(save it|save|save medicine|done|that's all|finish)\b/i.test(trimmed) ||
        (/\b(save it|save this|save medicine)\b/i.test(trimmed))
      ) {
        if (currentSlots.name) {
          return {
            intent: INTENTS.ADD_MEDICINE,
            slots: currentSlots,
            readback: formatMedicineReadback(currentSlots),
          }
        }
      }

      // Check for wrong medicine: "No, that is the wrong medicine", "Wrong medicine"
      if (/^(no(\s*,)?\s*(that is the\s+)?wrong medicine|wrong medicine)\b/i.test(trimmed)) {
        delete currentSlots.name
        return {
          intent: INTENTS.ADD_MEDICINE,
          slots: currentSlots,
          currentField: 'name',
          requiresClarification: true,
          clarificationPrompt: 'My apologies. What is the correct name of the medicine?',
        }
      }

      // Check for explicit field change: e.g. "Change the frequency to twice daily"
      if (/\b(change|set|make|update)\s+(the\s+)?(frequency|dosage|dose|instructions?|name|start\s+date|end\s+date)\b/i.test(trimmed)) {
        const edits = extractMedicineSlots(trimmed)
        if (edits.name && isValidMedicineName(edits.name)) currentSlots.name = edits.name
        if (edits.dosage) currentSlots.dosage = edits.dosage
        if (edits.frequency) currentSlots.frequency = edits.frequency
        if (edits.instructions) currentSlots.instructions = edits.instructions
        const nextField = getNextMedicineField(currentSlots, currentField)
        if (!nextField) {
          return {
            intent: INTENTS.ADD_MEDICINE,
            slots: currentSlots,
            readback: formatMedicineReadback(currentSlots),
          }
        }
        return {
          intent: INTENTS.ADD_MEDICINE,
          slots: currentSlots,
          currentField: nextField,
          requiresClarification: true,
          clarificationPrompt: getMedicineFieldPrompt(nextField, currentSlots),
        }
      }

      // Process answer for currentField
      if (currentField === 'name') {
        const ext = extractMedicineSlots(trimmed)
        if (ext.name && isValidMedicineName(ext.name)) {
          currentSlots.name = ext.name
          if (ext.dosage) currentSlots.dosage = ext.dosage
          if (ext.frequency) currentSlots.frequency = ext.frequency
          if (ext.instructions) currentSlots.instructions = ext.instructions
        } else if (isValidMedicineName(trimmed)) {
          currentSlots.name = trimmed.charAt(0).toUpperCase() + trimmed.slice(1)
        } else {
          const candidateWords = trimmed.split(/\s+/).filter((w) => isValidMedicineName(w))
          if (candidateWords.length > 0) {
            currentSlots.name = candidateWords[0].charAt(0).toUpperCase() + candidateWords[0].slice(1)
          }
        }

        if (!currentSlots.name) {
          return {
            intent: INTENTS.ADD_MEDICINE,
            slots: currentSlots,
            currentField: 'name',
            requiresClarification: true,
            clarificationPrompt:
              'What is the name of the medicine you want to add? For example, you can say paracetamol or metformin.',
          }
        }

        // If patient provided both dosage and frequency together with the name:
        if (currentSlots.dosage && currentSlots.frequency) {
          return {
            intent: INTENTS.ADD_MEDICINE,
            slots: currentSlots,
            readback: formatMedicineReadback(currentSlots),
          }
        }

        // If neither dosage nor frequency is provided, ask for dosage/frequency
        if (!currentSlots.dosage && !currentSlots.frequency) {
          return {
            intent: INTENTS.ADD_MEDICINE,
            slots: currentSlots,
            currentField: 'dosage',
            askedDetails: true,
            requiresClarification: true,
            clarificationPrompt: `I've entered ${currentSlots.name}. What is the dose or frequency, such as 500mg or once daily? You can also say skip.`,
          }
        }

        // If one was provided, continue to next field
        const nextField = getNextMedicineField(currentSlots, 'dosage')
        if (nextField) {
          return {
            intent: INTENTS.ADD_MEDICINE,
            slots: currentSlots,
            currentField: nextField,
            requiresClarification: true,
            clarificationPrompt: getMedicineFieldPrompt(nextField, currentSlots),
          }
        }

        return {
          intent: INTENTS.ADD_MEDICINE,
          slots: currentSlots,
          readback: formatMedicineReadback(currentSlots),
        }
      }

      if (currentField === 'dosage' || activeFlow.askedDetails) {
        if (isSkipPhrase(trimmed)) {
          currentSlots.dosage = ''
        } else {
          const ext = extractMedicineSlots(trimmed)
          if (ext.dosage) currentSlots.dosage = ext.dosage
          if (ext.frequency && !currentSlots.frequency) currentSlots.frequency = ext.frequency
          if (!currentSlots.dosage && !currentSlots.frequency) {
            currentSlots.dosage = trimmed
          }
        }

        // If user answered with both dosage and frequency when asked details:
        if (activeFlow.askedDetails && currentSlots.dosage && currentSlots.frequency) {
          return {
            intent: INTENTS.ADD_MEDICINE,
            slots: currentSlots,
            readback: formatMedicineReadback(currentSlots),
          }
        }

        const nextField = getNextMedicineField(currentSlots, 'dosage')
        if (!nextField) {
          return {
            intent: INTENTS.ADD_MEDICINE,
            slots: currentSlots,
            readback: formatMedicineReadback(currentSlots),
          }
        }
        return {
          intent: INTENTS.ADD_MEDICINE,
          slots: currentSlots,
          currentField: nextField,
          requiresClarification: true,
          clarificationPrompt: getMedicineFieldPrompt(nextField, currentSlots),
        }
      }

      if (currentField === 'frequency') {
        if (isSkipPhrase(trimmed)) {
          currentSlots.frequency = ''
        } else {
          const ext = extractMedicineSlots(trimmed)
          currentSlots.frequency = ext.frequency || trimmed
        }
        const nextField = getNextMedicineField(currentSlots, 'frequency')
        if (!nextField) {
          return {
            intent: INTENTS.ADD_MEDICINE,
            slots: currentSlots,
            readback: formatMedicineReadback(currentSlots),
          }
        }
        return {
          intent: INTENTS.ADD_MEDICINE,
          slots: currentSlots,
          currentField: nextField,
          requiresClarification: true,
          clarificationPrompt: getMedicineFieldPrompt(nextField, currentSlots),
        }
      }

      if (currentField === 'instructions') {
        if (isSkipPhrase(trimmed)) {
          currentSlots.instructions = ''
        } else {
          const ext = extractMedicineSlots(trimmed)
          currentSlots.instructions = ext.instructions || trimmed
        }
        const nextField = getNextMedicineField(currentSlots, 'instructions')
        if (!nextField) {
          return {
            intent: INTENTS.ADD_MEDICINE,
            slots: currentSlots,
            readback: formatMedicineReadback(currentSlots),
          }
        }
        return {
          intent: INTENTS.ADD_MEDICINE,
          slots: currentSlots,
          currentField: nextField,
          requiresClarification: true,
          clarificationPrompt: getMedicineFieldPrompt(nextField, currentSlots),
        }
      }

      if (currentField === 'start_date') {
        if (isSkipPhrase(trimmed)) {
          currentSlots.start_date = ''
        } else {
          const parsed = parseSpokenDate(trimmed)
          if (parsed) {
            currentSlots.start_date = parsed
          } else {
            return {
              intent: INTENTS.ADD_MEDICINE,
              slots: currentSlots,
              currentField: 'start_date',
              requiresClarification: true,
              clarificationPrompt: `I couldn't identify a specific calendar date from "${trimmed}". When did you or will you start taking ${currentSlots.name || 'this medicine'}, such as today or a date like 2026-10-15? You can also say skip.`,
            }
          }
        }
        const nextField = getNextMedicineField(currentSlots, 'start_date')
        if (!nextField) {
          return {
            intent: INTENTS.ADD_MEDICINE,
            slots: currentSlots,
            readback: formatMedicineReadback(currentSlots),
          }
        }
        return {
          intent: INTENTS.ADD_MEDICINE,
          slots: currentSlots,
          currentField: nextField,
          requiresClarification: true,
          clarificationPrompt: getMedicineFieldPrompt(nextField, currentSlots),
        }
      }

      if (currentField === 'end_date') {
        if (isSkipPhrase(trimmed) || /^(ongoing|no end date|none|blank)$/i.test(trimmed)) {
          currentSlots.end_date = ''
        } else {
          const parsed = parseSpokenDate(trimmed)
          if (parsed) {
            if (currentSlots.start_date && parsed < currentSlots.start_date) {
              return {
                intent: INTENTS.ADD_MEDICINE,
                slots: currentSlots,
                currentField: 'end_date',
                requiresClarification: true,
                clarificationPrompt: `The end date cannot be earlier than the start date (${currentSlots.start_date}). Please specify a later end date, or say ongoing or skip.`,
              }
            }
            currentSlots.end_date = parsed
          } else {
            return {
              intent: INTENTS.ADD_MEDICINE,
              slots: currentSlots,
              currentField: 'end_date',
              requiresClarification: true,
              clarificationPrompt: `I couldn't identify a specific calendar date from "${trimmed}". What is the end date for ${currentSlots.name || 'this medicine'}, such as a date like 2026-11-15? You can also say ongoing or skip.`,
            }
          }
        }
        const nextField = getNextMedicineField(currentSlots, 'end_date')
        if (!nextField) {
          return {
            intent: INTENTS.ADD_MEDICINE,
            slots: currentSlots,
            readback: formatMedicineReadback(currentSlots),
          }
        }
        return {
          intent: INTENTS.ADD_MEDICINE,
          slots: currentSlots,
          currentField: nextField,
          requiresClarification: true,
          clarificationPrompt: getMedicineFieldPrompt(nextField, currentSlots),
        }
      }

      if (currentField === 'is_current') {
        if (/^(yes|yeah|yep|currently|taking it|active|still taking|true)\b/i.test(trimmed)) {
          currentSlots.is_current = true
        } else if (/^(no|nope|stopped|not taking|finished|false)\b/i.test(trimmed)) {
          currentSlots.is_current = false
        } else if (isSkipPhrase(trimmed)) {
          currentSlots.is_current = true
        } else {
          currentSlots.is_current = true
        }
        const nextField = getNextMedicineField(currentSlots, 'is_current')
        if (!nextField) {
          return {
            intent: INTENTS.ADD_MEDICINE,
            slots: currentSlots,
            readback: formatMedicineReadback(currentSlots),
          }
        }
        return {
          intent: INTENTS.ADD_MEDICINE,
          slots: currentSlots,
          currentField: nextField,
          requiresClarification: true,
          clarificationPrompt: getMedicineFieldPrompt(nextField, currentSlots),
        }
      }

      if (currentField === 'notes') {
        if (isSkipPhrase(trimmed)) {
          currentSlots.notes = ''
        } else {
          currentSlots.notes = trimmed
        }
        return {
          intent: INTENTS.ADD_MEDICINE,
          slots: currentSlots,
          readback: formatMedicineReadback(currentSlots),
        }
      }
    }

    if (activeFlow.type === 'symptom') {
      const extracted = extractSymptomSlots(trimmed)
      const mergedSlots = {
        ...(activeFlow.data || {}),
      }
      if (extracted.symptom_name) mergedSlots.symptom_name = extracted.symptom_name
      if (extracted.severity !== null) mergedSlots.severity = extracted.severity
      if (extracted.started_at) mergedSlots.started_at = extracted.started_at
      if (extracted.notes) mergedSlots.notes = extracted.notes

      if (!mergedSlots.symptom_name) {
        const candidateWords = trimmed.split(/\s+/).filter((w) => w.length > 2 && !RESERVED_WORDS.has(w.toLowerCase()) && !/^\d+$/.test(w))
        if (candidateWords.length > 0) {
          mergedSlots.symptom_name = candidateWords[0].charAt(0).toUpperCase() + candidateWords[0].slice(1)
        }
      }

      if (mergedSlots.symptom_name) {
        return {
          intent: INTENTS.RECORD_SYMPTOM,
          slots: mergedSlots,
          readback: formatSymptomReadback(mergedSlots),
        }
      }

      return {
        intent: INTENTS.RECORD_SYMPTOM,
        slots: mergedSlots,
        requiresClarification: true,
        clarificationPrompt:
          "Of course. I've opened the symptom recorder. What symptom are you experiencing?",
      }
    }

    if (activeFlow.type === 'profile') {
      const extracted = extractProfileSlots(trimmed)
      const mergedSlots = {
        ...(activeFlow.data || {}),
        ...extracted,
      }
      return {
        intent: INTENTS.UPDATE_PROFILE,
        slots: mergedSlots,
        readback: formatProfileReadback(mergedSlots),
      }
    }

    if (activeFlow.type === 'reminder') {
      const extracted = extractReminderSlots(trimmed)
      const mergedSlots = {
        ...(activeFlow.data || {}),
        ...extracted,
      }
      if (!mergedSlots.reminder_time) {
        return {
          intent: INTENTS.ADD_REMINDER,
          slots: mergedSlots,
          requiresClarification: true,
          clarificationPrompt:
            "What time should I set the reminder for? For example, 8 AM or 8 in the morning.",
        }
      }
      return {
        intent: INTENTS.ADD_REMINDER,
        slots: mergedSlots,
        readback: formatReminderReadback(mergedSlots),
      }
    }
  }

  // 4. Cancellation request at any time during an active flow
  if (activeFlow && isCancellationPhrase(trimmed)) {
    return {
      intent: INTENTS.CANCEL,
      activeFlow,
    }
  }

  // 4. Page Guidance ("What can I do here?", "Explain this page")
  if (isPageHelpQuery(trimmed)) {
    const guidance = getPageGuidance(currentPage)
    return {
      intent: INTENTS.PAGE_HELP,
      pageGuidance: guidance,
    }
  }

  // 5. Voice-Assisted Medicine Entry ("Add a medicine", "Record my prescription")
  if (isAddMedicineIntent(trimmed)) {
    const slots = extractMedicineSlots(trimmed)
    if (!slots.name) {
      return {
        intent: INTENTS.ADD_MEDICINE,
        slots,
        currentField: 'name',
        requiresClarification: true,
        clarificationPrompt:
          "Of course. I've opened your medicine form. What is the name of the medicine?",
      }
    }
    if (!slots.dosage && !slots.frequency) {
      return {
        intent: INTENTS.ADD_MEDICINE,
        slots,
        currentField: 'dosage',
        requiresClarification: true,
        clarificationPrompt: `I've entered ${slots.name}. What is the dose or frequency, such as 500mg or once daily? You can also say skip.`,
      }
    }
    return {
      intent: INTENTS.ADD_MEDICINE,
      slots,
      readback: formatMedicineReadback(slots),
    }
  }

  // 6. Voice-Assisted Symptom Assessment vs Simple Record Entry
  if (isSimpleSymptomRecordIntent(trimmed)) {
    const slots = extractSymptomSlots(trimmed)
    if (!slots.symptom_name) {
      return {
        intent: INTENTS.RECORD_SYMPTOM,
        slots,
        requiresClarification: true,
        clarificationPrompt:
          "Of course. I've opened the symptom recorder. What symptom are you experiencing?",
      }
    }
    return {
      intent: INTENTS.RECORD_SYMPTOM,
      slots,
      readback: formatSymptomReadback(slots),
    }
  }

  // 6A. Custom Symptom Intent (e.g. "record a new symptom", "something else", "add a symptom that isn't listed")
  if (isCustomSymptomIntent(trimmed)) {
    const customText = extractCustomSymptomText(trimmed)
    return {
      intent: INTENTS.START_SYMPTOM_ASSESSMENT,
      symptomId: 'something_else',
      customSymptom: customText,
      customSymptomText: customText,
      isCustom: true,
      spokenMessage: customText
        ? `I've opened the symptom recorder with Something else set to ${customText}.`
        : "I've opened Something else so you can describe your symptom.",
    }
  }

  if (isSymptomAssessmentIntent(trimmed) || isRecordSymptomIntent(trimmed)) {
    const symMatch = matchSymptomFromText(trimmed)
    if (symMatch.matched) {
      return {
        intent: INTENTS.START_SYMPTOM_ASSESSMENT,
        symptomId: symMatch.symptomId,
        symptomDef: symMatch.symptomDef,
      }
    }
    return {
      intent: INTENTS.START_SYMPTOM_ASSESSMENT,
      symptomId: null,
      isAmbiguous: true,
      clarificationPrompt:
        "I've opened the symptom assessment. Which symptom or body area are you experiencing? For example, leg pain, back pain, fever, or cough.",
    }
  }

  // 7. Profile Update Intent ("Change my name to Ravi", "Update my phone")
  if (isProfileUpdateIntent(trimmed)) {
    const slots = extractProfileSlots(trimmed)
    return {
      intent: INTENTS.UPDATE_PROFILE,
      slots,
      readback: formatProfileReadback(slots),
    }
  }

  // 8. Reminder / Schedule Intent ("Remind me at 8 in the morning", "Set a reminder for paracetamol")
  if (isReminderIntent(trimmed)) {
    const slots = extractReminderSlots(trimmed)
    if (!slots.reminder_time) {
      return {
        intent: INTENTS.ADD_REMINDER,
        slots,
        requiresClarification: true,
        clarificationPrompt:
          "What time would you like to set the reminder for? For example, 8 in the morning or 8 PM.",
      }
    }
    return {
      intent: INTENTS.ADD_REMINDER,
      slots,
      readback: formatReminderReadback(slots),
    }
  }

  // 9. Dose Status Filter ("Show the doses I have taken", "Show not taken doses", "Show unconfirmed doses", "Show today's doses")
  const doseFilter = isDoseFilterIntent(trimmed)
  if (doseFilter) {
    return {
      intent: INTENTS.FILTER_DOSES,
      filter: doseFilter,
      targetRoute: '/medicines?tab=doses',
    }
  }

  // 10. Go Back Navigation ("Go back", "Back")
  if (isGoBackIntent(trimmed)) {
    return {
      intent: INTENTS.GO_BACK,
    }
  }

  // 11. Report Help & Upload Guidance ("I have my reports, but I don't know what to do")
  if (
    /\b(have\s+(my\s+)?reports?|got\s+(my\s+)?reports?).*don't\s+know\s+what\s+to\s+do\b/i.test(trimmed) ||
    /\b(help\s+me\s+with\s+(my\s+)?reports?|what\s+(can|should)\s+i\s+do\s+with\s+(my\s+)?reports?)\b/i.test(trimmed)
  ) {
    return {
      intent: INTENTS.NAVIGATE,
      targetRoute: '/reports',
      spokenMessage:
        "I've opened your medical reports page. You can tap 'Upload a report' to add your lab results or prescriptions, or tap 'Understand' next to any report to get an easy explanation in simple words. What would you like to do?",
    }
  }

  // 12. Report Actions ("Understand this report", "Please understand the second report", "Click Understand for the report I just uploaded")
  if (isUnderstandReportIntent(trimmed)) {
    const target = parseReportTarget(trimmed)
    return {
      intent: INTENTS.UNDERSTAND_REPORT,
      target,
      query: target?.query || null,
      targetRoute: '/reports',
    }
  }

  if (isViewReportIntent(trimmed)) {
    const target = parseReportTarget(trimmed)
    return {
      intent: INTENTS.VIEW_REPORT,
      target,
      query: target?.query || null,
      targetRoute: '/reports',
    }
  }

  // 13. Upload Report Action ("Can you help me upload my blood report?", "Upload a report")
  if (isUploadReportIntent(trimmed)) {
    return {
      intent: INTENTS.UPLOAD_REPORT,
      targetRoute: '/reports',
    }
  }

  // 14. Navigation Request ("Open my medicines", "Go to reports", "Find nearby care")
  const targetRoute = matchRouteFromText(trimmed)
  if (targetRoute) {
    const guidance = getPageGuidance(targetRoute)
    return {
      intent: INTENTS.NAVIGATE,
      targetRoute,
      pageGuidance: guidance,
    }
  }

  // 8. General Health / Educational Question (delegated to AI / assistant)
  return {
    intent: INTENTS.HEALTH_QUESTION,
  }
}
