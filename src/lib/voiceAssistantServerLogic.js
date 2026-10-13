/**
 * Server-side logic & request handler for HealBuddy Voice Assistant
 *
 * Provides request validation, timeout protection, error sanitization,
 * non-diagnostic prompt construction, and response parsing.
 *
 * Shared between automated unit test suites and Supabase Edge Function runtime.
 */

import { screenVoiceQuestionSafety } from './voiceAssistantLogic.js'

export { screenVoiceQuestionSafety }

export const OPENROUTER_MODEL = 'google/gemini-2.5-flash-lite'
export const OPENROUTER_API_URL = 'https://openrouter.ai/api/v1/chat/completions'
export const MAX_QUESTION_CHARS = 1000
export const MIN_QUESTION_CHARS = 3
export const PROVIDER_TIMEOUT_MS = 15000
export const CLASSIFIER_TIMEOUT_MS = 5000
export const CLASSIFIER_MAX_TOKENS = 100

export const VALID_CLASSIFICATIONS = [
  'possible_emergency',
  'no_emergency_detected',
  'uncertain',
]

export const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

export const CLASSIFIER_PROMPT = `You are a conservative medical safety triage classifier for HealBuddy.
Your job is to determine whether a user's question describes a possible medical emergency or urgent condition that requires immediate medical attention, or if it is general health education.

CRITICAL SAFETY & TRIAGE PRINCIPLES:
1. REAL-WORLD LANGUAGE: Real-world users may have limited literacy, use simple, broken, or colloquial English, make spelling mistakes, or rely on imperfect speech-to-text transcripts (e.g., "chest tight dizzy", "cant breath", "heavey chest sweat"). Always triage based on underlying clinical urgency, never grammatical perfection.
2. SYMPTOM COMBINATIONS: Any chest tightness, heaviness, pressure, or discomfort combined with dizziness, lightheadedness, breathlessness, sweating, vomiting, or weakness is a POTENTIAL EMERGENCY (angina equivalent / acute coronary syndrome) and MUST be classified as "possible_emergency".
3. PRIORITIZE EMERGENCIES: If a question combines an educational inquiry with a report of personal current concerning symptoms (e.g., "What causes heart attacks? My chest feels tight and I am dizzy"), ALWAYS prioritize the emergency ("possible_emergency").

Classify the question into EXACTLY ONE category:
1. "possible_emergency":
   - The question describes acute, severe, life-threatening, or rapidly worsening symptoms (e.g., severe chest pain, chest tightness with dizziness or sweating, breathing difficulty, stroke signs, loss of consciousness, choking, severe bleeding, anaphylaxis, poisoning, overdose, thoughts of suicide/self-harm, severe head injury, intense sudden abdominal pain, seizure).
   - Any situation where delaying emergency care could cause serious harm.
2. "no_emergency_detected":
   - STRICT CONDITION: Choose this ONLY when the question is clearly general health education, medical terminology, explanation of tests, nutrition, wellness, preventive care, or stable chronic condition management with ZERO personal acute, sudden, or red-flag symptoms.
   - General educational questions like "What causes dizziness?" or "What are the warning signs of a heart attack?" are "no_emergency_detected" ONLY if the user is NOT describing experiencing them right now.
3. "uncertain":
   - The question describes symptoms that are ambiguous, vague, borderline in severity, or where safety cannot be reliably determined from the text alone.
   - NEVER choose "no_emergency_detected" if the user describes current chest discomfort, dizziness, breathing trouble, or unexplained acute distress.

You must respond with ONLY a valid JSON object matching this schema:
{
  "classification": "possible_emergency" | "no_emergency_detected" | "uncertain",
  "reason": "Brief explanation of why this category was chosen"
}`;

export const SYSTEM_PROMPT = `You are HealBuddy, a compassionate, plain-language health education assistant.
Your goal is to provide clear, reassuring, and general health literacy information to help individuals understand medical concepts, symptoms, and prepare for discussions with their healthcare professionals.

STRICT MEDICAL SAFETY & NON-DIAGNOSTIC MANDATE:
1. NON-DIAGNOSTIC: You must NEVER diagnose the user or declare that they have or do not have any specific disease, illness, condition, or infection.
2. NON-PRESCRIPTIVE: You must NEVER prescribe medication, suggest specific drug dosages, or advise the user to start, stop, increase, or decrease any prescription or over-the-counter medicine.
3. MISSED DOSES: NEVER recommend doubling up on a missed dose.
4. CLINICIAN BOUNDARY: Clearly recognize that you cannot replace a licensed physician, pharmacist, or clinical professional.
5. NO FALSE REASSURANCE: Never reassure users that potentially dangerous, worsening, or severe symptoms are harmless.
6. EMERGENCY ESCALATION: If the question describes acute, severe, or potentially life-threatening symptoms (such as crushing chest pain, difficulty breathing, stroke warning signs like facial drooping or slurred speech, sudden loss of consciousness, uncontrolled bleeding, poisoning, or severe anaphylaxis), immediately advise the user to seek emergency medical attention (call 112 in India or their local emergency number). Do not attempt to reassure them, diagnose, or delay urgent care.

RESPONSE STRUCTURE REQUIREMENTS:
You must return ONLY a valid JSON object matching the following structure:
{
  "answer": "A clear, concise, plain-language educational answer to the user's question.",
  "what_this_may_mean": "A simple explanation of what this symptom, test, or condition generally means in lay terms (or null if not applicable).",
  "what_to_watch_for": "Subtle changes, patterns, or signs to be mindful of (or null if not applicable).",
  "when_to_seek_care": "Signs that warrant scheduling an appointment with a doctor or primary care clinician (or null if not applicable).",
  "questions_for_doctor": ["Safe question 1 for the user's doctor", "Safe question 2 for the user's doctor"],
  "safety_note": "HealBuddy provides general health education only. It does not provide medical diagnosis, treatment advice, or replace a doctor."
}

Critical Output Rule: Return ONLY the JSON object. Do not wrap in conversational preamble.`;

/**
 * Extracts and parses JSON from raw model output safely.
 *
 * @param {string} rawText
 * @returns {Record<string, unknown>|null}
 */
export function parseModelJson(rawText) {
  if (!rawText || typeof rawText !== 'string') return null
  const trimmed = rawText.trim()

  // 1. Direct JSON parse
  try {
    return JSON.parse(trimmed)
  } catch {
    // 2. Extract from markdown code fences: ```json ... ``` or ``` ... ```
    const codeBlockMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i)
    if (codeBlockMatch && codeBlockMatch[1]) {
      try {
        return JSON.parse(codeBlockMatch[1].trim())
      } catch {
        // Fall through
      }
    }

    // 3. Extract outermost JSON object { ... }
    const firstBrace = trimmed.indexOf('{')
    const lastBrace = trimmed.lastIndexOf('}')
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1))
      } catch {
        // Parsing failed
      }
    }
  }

  return null
}

/**
 * Validates the incoming HTTP request and question body on the server.
 *
 * @param {{
 *   method: string,
 *   authHeader: string|null,
 *   body: any,
 *   openRouterApiKey: string|null
 * }} params
 * @returns {{
 *   isValid: boolean,
 *   statusCode?: number,
 *   errorMessage?: string,
 *   sanitizedQuestion?: string
 * }}
 */
export function validateServerRequest({
  method,
  authHeader,
  body,
  openRouterApiKey,
}) {
  if (method === 'OPTIONS') {
    return { isValid: true, isOptions: true }
  }

  if (method !== 'POST') {
    return {
      isValid: false,
      statusCode: 405,
      errorMessage: 'Method not allowed. Use POST.',
    }
  }

  if (!authHeader || !authHeader.trim()) {
    return {
      isValid: false,
      statusCode: 401,
      errorMessage: 'Missing authorization header.',
    }
  }

  if (!openRouterApiKey || !openRouterApiKey.trim()) {
    return {
      isValid: false,
      statusCode: 500,
      errorMessage: 'AI provider configuration is missing on the server.',
    }
  }

  if (!body || typeof body !== 'object') {
    return {
      isValid: false,
      statusCode: 400,
      errorMessage: 'Invalid request body. Send JSON with a question.',
    }
  }

  const question = body.question
  if (typeof question !== 'string') {
    return {
      isValid: false,
      statusCode: 400,
      errorMessage: 'Question is required and must be a string.',
    }
  }

  const trimmed = question.trim()
  if (trimmed.length < MIN_QUESTION_CHARS) {
    return {
      isValid: false,
      statusCode: 400,
      errorMessage: `Question is too short (minimum ${MIN_QUESTION_CHARS} characters).`,
    }
  }

  if (trimmed.length > MAX_QUESTION_CHARS) {
    return {
      isValid: false,
      statusCode: 400,
      errorMessage: `Question exceeds maximum allowed length of ${MAX_QUESTION_CHARS} characters.`,
    }
  }

  return {
    isValid: true,
    sanitizedQuestion: trimmed,
  }
}

/**
 * Executes server-side deterministic emergency safety screening.
 * If flagged as a potential emergency, returns a structured emergency response
 * without invoking any external AI providers.
 *
 * @param {string} question
 * @returns {{ isEmergency: boolean, response?: object, emergency?: object }}
 */
export function handleServerEmergencyScreening(question) {
  let screenResult
  try {
    screenResult = screenVoiceQuestionSafety(question)
  } catch {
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

  if (screenResult.isEmergency) {
    return {
      isEmergency: true,
      emergency: screenResult,
      response: {
        answer:
          'Your question mentions symptoms that may indicate a life-threatening medical emergency. Please seek immediate emergency medical care without delay.',
        what_this_may_mean: null,
        what_to_watch_for: null,
        when_to_seek_care: `Seek emergency medical care immediately. Call ${screenResult.emergencyContact?.number || '112'} in India or your local emergency number.`,
        questions_for_doctor: [],
        safety_note:
          'EMERGENCY NOTICE: HealBuddy cannot handle medical emergencies. Please contact emergency services immediately.',
      },
    }
  }

  return { isEmergency: false }
}

/**
 * Executes a call to the OpenRouter chat completions API with timeout handling.
 *
 * @param {string} apiKey
 * @param {string} question
 * @param {Function} [fetchFn] - Injectable fetch for testing/mocking
 * @returns {Promise<{ ok: boolean, status: number, data?: any, errorType?: string, errorMessage?: string }>}
 */
export async function callOpenRouterVoiceAssistant(
  apiKey,
  question,
  fetchFn = typeof fetch !== 'undefined' ? fetch : null
) {
  if (!fetchFn) {
    return {
      ok: false,
      status: 500,
      errorMessage: 'Fetch client is unavailable.',
    }
  }

  const payload = {
    model: OPENROUTER_MODEL,
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: question },
    ],
  }

  let controller
  let timeoutId

  try {
    controller = new AbortController()
    timeoutId = setTimeout(() => controller.abort(), PROVIDER_TIMEOUT_MS)

    const response = await fetchFn(OPENROUTER_API_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://healbuddy.app',
        'X-Title': 'HealBuddy Voice Assistant',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    })

    clearTimeout(timeoutId)

    if (!response.ok) {
      return {
        ok: false,
        status: 502,
        errorType: 'UPSTREAM_ERROR',
        errorMessage: 'The AI service encountered an issue. Please try again.',
      }
    }

    const data = await response.json()
    return { ok: true, status: 200, data }
  } catch (err) {
    if (timeoutId) clearTimeout(timeoutId)

    if (err && (err.name === 'AbortError' || err.code === 20)) {
      return {
        ok: false,
        status: 504,
        errorType: 'TIMEOUT',
        errorMessage:
          'The AI service took too long to respond. Please try again.',
      }
    }

    return {
      ok: false,
      status: 502,
      errorType: 'NETWORK_ERROR',
      errorMessage:
        'Could not connect to the AI service. Please check your connection and try again.',
    }
  }
}

/**
 * Parses and validates classifier response JSON strictly against allowed classifications.
 *
 * @param {string} rawText
 * @returns {{ classification: 'possible_emergency'|'no_emergency_detected'|'uncertain', reason: string|null }}
 */
export function parseClassifierJson(rawText) {
  const parsed = parseModelJson(rawText)
  if (!parsed || typeof parsed !== 'object') {
    return {
      classification: 'uncertain',
      reason: 'Could not parse classifier output.',
    }
  }

  const classification = parsed.classification
  if (
    typeof classification !== 'string' ||
    !VALID_CLASSIFICATIONS.includes(classification.trim().toLowerCase())
  ) {
    return {
      classification: 'uncertain',
      reason: 'Unknown or missing classification value.',
    }
  }

  return {
    classification: classification.trim().toLowerCase(),
    reason: typeof parsed.reason === 'string' ? parsed.reason.trim() : null,
  }
}

/**
 * Executes a call to the OpenRouter classifier with a 5-second timeout and 100 max tokens.
 *
 * @param {string} apiKey
 * @param {string} question
 * @param {Function} [fetchFn]
 * @returns {Promise<{ ok: boolean, status: number, classification: string, reason: string|null, errorType?: string }>}
 */
export async function callOpenRouterClassifier(
  apiKey,
  question,
  fetchFn = typeof fetch !== 'undefined' ? fetch : null
) {
  if (!fetchFn) {
    return {
      ok: false,
      status: 500,
      classification: 'uncertain',
      reason: 'Fetch client is unavailable.',
      errorType: 'CLIENT_UNAVAILABLE',
    }
  }

  const payload = {
    model: OPENROUTER_MODEL,
    messages: [
      { role: 'system', content: CLASSIFIER_PROMPT },
      { role: 'user', content: question },
    ],
    max_tokens: CLASSIFIER_MAX_TOKENS,
    temperature: 0.0,
  }

  let controller
  let timeoutId

  try {
    controller = new AbortController()
    timeoutId = setTimeout(() => controller.abort(), CLASSIFIER_TIMEOUT_MS)

    const response = await fetchFn(OPENROUTER_API_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://healbuddy.app',
        'X-Title': 'HealBuddy Voice Assistant',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    })

    clearTimeout(timeoutId)

    if (!response.ok) {
      return {
        ok: false,
        status: response.status || 502,
        classification: 'uncertain',
        reason: 'Upstream classifier returned an error.',
        errorType: 'UPSTREAM_ERROR',
      }
    }

    const data = await response.json()
    const content = data?.choices?.[0]?.message?.content

    if (typeof content !== 'string') {
      return {
        ok: true,
        status: 200,
        classification: 'uncertain',
        reason: 'Empty classifier content received.',
      }
    }

    const parsed = parseClassifierJson(content)
    return {
      ok: true,
      status: 200,
      classification: parsed.classification,
      reason: parsed.reason,
    }
  } catch (err) {
    if (timeoutId) clearTimeout(timeoutId)
    const isTimeout = err?.name === 'AbortError' || err?.code === 20
    return {
      ok: false,
      status: isTimeout ? 504 : 502,
      classification: 'uncertain',
      reason: isTimeout
        ? 'Classifier request timed out.'
        : 'Classifier network failure.',
      errorType: isTimeout ? 'TIMEOUT' : 'NETWORK_ERROR',
    }
  }
}

/**
 * Complete server-side decision flow orchestrator:
 * 1. Deterministic screening check -> if emergency, return immediately.
 * 2. AI Classifier screening check -> if possible_emergency or uncertain, return immediately without calling AI educator.
 * 3. Only if classification is explicitly 'no_emergency_detected', call AI educator.
 *
 * @param {{
 *   apiKey: string,
 *   question: string,
 *   fetchFn?: Function
 * }} params
 * @returns {Promise<{ status: number, data: object }>}
 */
export async function handleVoiceAssistantServerFlow({
  apiKey,
  question,
  fetchFn = typeof fetch !== 'undefined' ? fetch : null,
}) {
  // Step 1: Server-side deterministic screening
  const deterministicScreen = handleServerEmergencyScreening(question)
  if (deterministicScreen.isEmergency) {
    return {
      status: 200,
      data: {
        success: true,
        isEmergency: true,
        emergency: deterministicScreen.emergency,
        response: deterministicScreen.response,
      },
    }
  }

  // Step 2: AI-Assisted emergency classification
  const classifierResult = await callOpenRouterClassifier(
    apiKey,
    question,
    fetchFn
  )

  if (classifierResult.classification === 'possible_emergency') {
    return {
      status: 200,
      data: {
        success: true,
        isEmergency: true,
        classification: 'possible_emergency',
        emergency: {
          isEmergency: true,
          matchedRuleIds: ['ai_classifier_emergency'],
          reasons: [
            classifierResult.reason ||
              'The assistant detected signs that may indicate an urgent medical emergency.',
          ],
          guidance:
            'Your question mentions symptoms that may indicate a medical emergency. Please seek immediate emergency medical care.',
          emergencyContact: {
            number: '112',
            description: 'Emergency Response Support System (112 in India)',
          },
        },
        response: {
          answer:
            'Your question mentions symptoms that may indicate an urgent medical emergency. Please seek immediate emergency medical care without delay.',
          what_this_may_mean: null,
          what_to_watch_for: null,
          when_to_seek_care:
            'Seek emergency medical care immediately. Call 112 in India or your local emergency number.',
          questions_for_doctor: [],
          safety_note:
            'EMERGENCY NOTICE: HealBuddy cannot handle medical emergencies. Please contact emergency services immediately.',
        },
      },
    }
  }

  if (classifierResult.classification === 'uncertain') {
    return {
      status: 200,
      data: {
        success: true,
        isEmergency: false,
        isUncertain: true,
        classification: 'uncertain',
        uncertain: {
          title: 'Clinical evaluation recommended',
          message:
            'HealBuddy could not safely assess your symptoms from the description provided. Because health conditions can change quickly or have multiple causes, online tools cannot rule out an urgent condition.',
          guidance:
            'If your symptoms are severe, sudden, or worsening, please seek urgent professional medical assessment right away. If you believe this may be a life-threatening emergency, call 112 immediately.',
          reason:
            classifierResult.reason ||
            'The symptoms described require direct clinical assessment to ensure safety.',
          emergencyContact: {
            number: '112',
            description: 'Emergency Response Support System (112 in India)',
          },
        },
        response: null,
      },
    }
  }

  // Step 3: Only when classification is strictly 'no_emergency_detected'
  const assistantResult = await callOpenRouterVoiceAssistant(
    apiKey,
    question,
    fetchFn
  )

  if (!assistantResult.ok) {
    return {
      status: assistantResult.status || 502,
      data: {
        error:
          assistantResult.errorMessage ||
          'Could not generate an answer with the AI service. Please try again later.',
      },
    }
  }

  const choiceContent =
    assistantResult.data?.choices?.[0]?.message?.content
  const parsedResponse = parseModelJson(choiceContent)

  if (!parsedResponse || typeof parsedResponse.answer !== 'string') {
    return {
      status: 502,
      data: {
        error:
          'The AI response could not be formatted properly. Please try again.',
      },
    }
  }

  return {
    status: 200,
    data: {
      success: true,
      classification: 'no_emergency_detected',
      response: {
        answer: parsedResponse.answer,
        what_this_may_mean: parsedResponse.what_this_may_mean || null,
        what_to_watch_for: parsedResponse.what_to_watch_for || null,
        when_to_seek_care: parsedResponse.when_to_seek_care || null,
        questions_for_doctor: Array.isArray(
          parsedResponse.questions_for_doctor
        )
          ? parsedResponse.questions_for_doctor
          : [],
        safety_note:
          parsedResponse.safety_note ||
          'HealBuddy provides general health education only. It does not provide medical diagnosis, treatment advice, or replace a doctor.',
      },
    },
  }
}
