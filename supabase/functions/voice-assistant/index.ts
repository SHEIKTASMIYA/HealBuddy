// supabase/functions/voice-assistant/index.ts
//
// HealBuddy Edge Function — "voice-assistant"
//
// PURPOSE:
//   Secure backend endpoint to provide general, plain-language health
//   education using OpenRouter and Google Gemini 2.5 Flash Lite while strictly
//   adhering to non-diagnostic, non-prescriptive clinical safety boundaries.
//
// SECURITY & PRIVACY CONTROLS:
//   1. Authenticates the user via their Supabase JWT from the Authorization header.
//   2. Calls OpenRouter from this Edge Function only — the OPENROUTER_API_KEY
//      never touches client-side code, Vite, or the browser.
//   3. Independently enforces a 1,000-character upper limit and 3-character minimum.
//   4. Enforces an explicit 15-second request timeout on provider network calls.
//   5. Never logs questions, transcripts, medical details, authorization headers, or keys.
//   6. Does not persist transcripts or conversational history to database tables.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { serve } from "https://deno.land/std@0.177.0/http/server.ts";

// ─── Constants & CORS ────────────────────────────────────────────────────────
const OPENROUTER_API_URL = "https://openrouter.ai/api/v1/chat/completions";
const OPENROUTER_MODEL = "google/gemini-2.5-flash-lite";
const MAX_QUESTION_CHARS = 1000;
const MIN_QUESTION_CHARS = 3;
const PROVIDER_TIMEOUT_MS = 15000;
const CLASSIFIER_TIMEOUT_MS = 5000;
const CLASSIFIER_MAX_TOKENS = 100;

const VALID_CLASSIFICATIONS = [
  "possible_emergency",
  "no_emergency_detected",
  "uncertain",
] as const;

type ClassificationType = (typeof VALID_CLASSIFICATIONS)[number];

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

// ─── Prompts & Medical Safety Directives ─────────────────────────────────────
const CLASSIFIER_PROMPT = `You are a conservative medical safety triage classifier for HealBuddy.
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

const SYSTEM_PROMPT = `You are HealBuddy, a compassionate, plain-language health education assistant.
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

Critical Output Rule: Return ONLY the JSON object. Do not wrap in markdown code fences or conversational preamble.`;

// ─── Deterministic Emergency Safety Screening ──────────────────────────────
interface EmergencyRule {
  id: string;
  label: string;
  pattern: RegExp;
  reason: string;
  guidance?: string;
  emergencyContact?: {
    number: string;
    description: string;
    helpline?: string;
  };
}

const EMERGENCY_SCREEN_RULES: EmergencyRule[] = [
  {
    id: "breathing",
    label: "Severe breathing difficulty",
    pattern:
      /\b((can['’]?t|cannot|cant|cnt|unable\s+to|struggling\s+to|strugling\s+to|having\s+trouble\s+(with|to)|hard\s+to)\s+(to\s+)?(breathe?|breth|breathing)|(struggling|strugling|fighting|gasping)\s+for\s+(air|breath|breth)|(can['’]?t|cannot|cant|cnt|unable\s+to)\s+(catch\s+(my\s+)?breath|get\s+enough\s+air)|(severe|acute)\s+(shortness\s+of\s+breath|difficulty\s+breathing|breathlessness)|((i\s+(am|have|feel|got)|i['’]?m|feeling)\s+(shortness\s+of\s+breath|breathlessness))|(i\s+am|i['’]?m|feeling)\s+short\s+of\s+(breath|breth)|short\s+of\s+(breath|breth)\s+(right\s+now|now|badly|severely|sudden(ly)?)|suffocating|choking)\b/i,
    reason: "Severe difficulty breathing or acute shortness of breath reported.",
  },
  {
    id: "unconscious",
    label: "Loss of consciousness or unresponsiveness",
    pattern:
      /\b(unconscious|unconcious|unresponsive|passed\s+out|blacked\s+out|(unable\s+to|won['’]?t|cannot|cant|cnt|can['’]?t)\s+wake(\s+up)?|not\s+waking\s+up|loss\s+of\s+consciousness|collapsed\s+and\s+(is\s+|was\s+|are\s+)?(not\s+responding|unresponsive|unconscious|unconcious|not\s+breathing)|collapsed?\s+(and\s+)?(not\s+breathing|unresponsive))\b/i,
    reason: "Loss of consciousness, fainting, or inability to wake up reported.",
  },
  {
    id: "stroke",
    label: "Stroke warning signs (FAST)",
    pattern:
      /\b((face|facial|mouth)\s+(is\s+|was\s+)?drooping|(droop|drooping)\s+(face|facial|mouth|smile)|(drooping|droop)\s+(on|of)\s+one\s+side|speech\s+(is\s+|was\s+)?(slurred|slurring)|(slurred|slurring)\s+speech|(sudden(ly)?\s+)?(can['’]?t|cannot|cant|unable\s+to|trouble|difficulty)\s+(speak(ing)?(\s+clearly)?|talk(ing)?)|(cannot|can['’]?t|cant|unable\s+to)\s+form\s+words|(sudden(ly)?\s+)?(weakness|numbness|paralysis|paralyzed|paralysed)\s+(in|on)\s+one\s+side|(can['’]?t|cannot|cant|unable\s+to)\s+(move|lift|raise)\s+(my|one|their|the)\s+arm|(one\s+)?arm\s+(is\s+|feels\s+)?(weak|numb|paralyzed|paralysed)|sudden\s+(loss\s+of\s+vision|blindness)\s+in\s+one\s+eye|((having|got|suffering(\s+from)?|in|went\s+into)\s+(a\s+)?(stroke|mini[- ]?stroke|tia)|(think|believes?|suspect(ed|ing)?|fear(ed|ing)?|worried\s+about)\s+(i\s+am|i['’]?m|he\s+is|he['’]?s|she\s+is|she['’]?s|my\s+[a-z]+|someone\s+is|i\s+might\s+be|it['’]?s|this\s+is)?\s*(having|getting)?\s*(a\s+)?(stroke|mini[- ]?stroke|tia)|(could\s+(this|it)\s+be|might\s+be|is\s+(this|it|he|she|my\s+[a-z]+|someone))\s+(having\s+)?(a\s+)?(stroke|mini[- ]?stroke|tia)|(stroke|mini[- ]?stroke|tia)\s+(right\s+now|now|just\s+now|happening|emergency)))\b/i,
    reason: "Stroke warning signs reported (such as facial drooping, one-sided weakness, or slurred speech).",
  },
  {
    id: "chest_pain",
    label: "Severe chest pain or suspected heart attack",
    pattern:
      /\b((crushing|severe|sharp|heavy|tight|intense|unbearable|terrible|excruciating|worsening|really\s+bad)\s+chest\s+(pain|pressure|presure|tightness|tite|heaviness|discomfort|ache)|(crushing|severe|sharp|heavy|tight|intense|unbearable|terrible|excruciating|worsening)\s+(pain|pressure|presure|tightness|tite|heaviness|discomfort|ache)\s+in\s+((the\s+)?(center|middle)\s+of\s+)?(my|the|his|her)?\s*chest|pain\s+in\s+((the\s+)?(center|middle)\s+of\s+)?(my|the|his|her)?\s*chest\s+(radiating|spreading)\s+to\s+(left\s+)?(arm|jaw|neck|back)|chest\s+pain\s+(radiating|spreading)\s+to\s+(left\s+)?(arm|jaw|neck|back)|(elephant\s+sitting\s+on\s+(my|the)?\s*chest|chest\s+feels\s+(crushed|squeezed))|chest\s+(is\s+)?(hurting|hurts)\s+(really\s+|very\s+)?(bad|badly|terribly|severely)|((having|get|getting|got|suffering(\s+from)?|in|went\s+into)\s+(a\s+)?(he?art\s+att?a[ck]{1,2}|myocardial\s+infarction|cardiac\s+arrest)|(think|believes?|suspect(ed|ing)?|fear(ed|ing)?|worried\s+about)\s+(i\s+am|i['’]?m|he\s+is|he['’]?s|she\s+is|she['’]?s|my\s+[a-z]+|someone\s+is|i\s+might\s+be|it['’]?s|this\s+is)?\s*(having|getting)?\s*(a\s+)?(he?art\s+att?a[ck]{1,2}|myocardial\s+infarction|cardiac\s+arrest)|(could\s+(this|it)\s+be|might\s+be|is\s+(this|it|he|she|my\s+[a-z]+|someone))\s+(having\s+)?(a\s+)?(he?art\s+att?a[ck]{1,2}|myocardial\s+infarction|cardiac\s+arrest)|(he?art\s+att?a[ck]{1,2}|cardiac\s+arrest)\s+(right\s+now|now|just\s+now|happening|emergency))|(((chest\s+(is\s+|feels\s+)?(tight|heavy|crushed|squeezed|painful|hurting|burning|bad)|(tight|heavy|heavey|crushing|squeezing|severe)\s+chest|chest\s+(pain|tight(ness)?|tite|pressure|presure|heav(y|iness)|heavey|discomfort|ache|hurts?|hurting)|(tight(ness)?|tite|heav(y|iness)|heavey|pressure|presure|pain|discomfort|ache|squeezing|crushing|burning)\s+(feeling\s+|sensation\s+)?in\s+((the|my|his|her)\s+)?chest)[\s\w,.-]{0,40}?\b((dizz(y|iness)|dizy|diziness|lightheaded(ness)?|feeling\s+faint|faint(ing|ed)?|passed\s+out|blacking\s+out)|(sweat(ing|y)?|cold\s+sweat(s)?|perspiring)|(short(ness)?\s+of\s+breath|breathless(ness)?|struggling\s+to\s+breathe?|strugling\s+to\s+breathe?|can['’]?t\s+breathe?|cant\s+breathe?|cnt\s+breathe?|cannot\s+breathe?|difficulty\s+breathing|trouble\s+breathing|hard\s+to\s+breathe?)|(nausea|nauseous|vomit(ing)?)|((sudden\s+|severe\s+)?weakness|feeling\s+(very\s+)?weak)))|(((dizz(y|iness)|dizy|diziness|lightheaded(ness)?|feeling\s+faint|faint(ing|ed)?|passed\s+out|blacking\s+out)|(sweat(ing|y)?|cold\s+sweat(s)?|perspiring)|(short(ness)?\s+of\s+breath|breathless(ness)?|struggling\s+to\s+breathe?|strugling\s+to\s+breathe?|can['’]?t\s+breathe?|cant\s+breathe?|cnt\s+breathe?|cannot\s+breathe?|difficulty\s+breathing|trouble\s+breathing|hard\s+to\s+breathe?)|(nausea|nauseous|vomit(ing)?)|((sudden\s+|severe\s+)?weakness|feeling\s+(very\s+)?weak))[\s\w,.-]{0,40}?\b(chest\s+(is\s+|feels\s+)?(tight|heavy|crushed|squeezed|painful|hurting|burning|bad)|(tight|heavy|heavey|crushing|squeezing|severe)\s+chest|chest\s+(pain|tight(ness)?|tite|pressure|presure|heav(y|iness)|heavey|discomfort|ache|hurts?|hurting)|(tight(ness)?|tite|heav(y|iness)|heavey|pressure|presure|pain|discomfort|ache|squeezing|crushing|burning)\s+(feeling\s+|sensation\s+)?in\s+((the|my|his|her)\s+)?chest))))\b/i,
    reason: "Severe chest pain, crushing chest pressure, or suspected heart attack signs reported.",
  },
  {
    id: "bleeding_anaphylaxis",
    label: "Acute severe bleeding or anaphylaxis",
    pattern:
      /\b((coughing|cough|vomiting|vomit)\s+(up\s+)?blood|uncontrolled\s+bleeding|bleeding\s+(profusely|won['’]?t\s+stop)|cannot\s+stop\s+(the\s+)?bleeding|(throat|tongue)\s+(is\s+|was\s+)?swelling|swelling\s+(in|of)\s+(the\s+)?(throat|tongue)|throat\s+closing(\s+up)?|anaphylax(is|ic)|severe\s+allergic\s+reaction)\b/i,
    reason: "Signs of severe acute bleeding, rapid throat swelling, or anaphylaxis reported.",
  },
  {
    id: "poisoning_overdose",
    label: "Suspected poisoning or overdose",
    pattern:
      /\b((swallowed|drank|ingested|consumed|took)\s+(poison|bleach|cleaner|chemical|battery|acid|pesticide|antifreeze|toxic\s+substance)|(drug\s+overdose|overdosed|overdose\s+on\s+pills|took\s+(an\s+overdose|all\s+(my|the)\s+pills|too\s+many\s+pills)|accidental\s+poisoning|poison\s+control))\b/i,
    reason: "Suspected poisoning, toxic substance ingestion, or medication overdose reported.",
    emergencyContact: {
      number: "112",
      description: "Emergency Response Support System (112 in India) / National Poisons Information Centre",
    },
  },
  {
    id: "crisis_self_harm",
    label: "Self-harm or suicide crisis",
    pattern:
      /\b(suicid(e|al)|kill(ing)?\s+myself|end(ing)?\s+my\s+life|want\s+to\s+die|harm(ing)?\s+myself|take\s+my\s+own\s+life|slit(ting)?\s+(my\s+)?wrists?)\b/i,
    reason: "Self-harm, suicidal thoughts, or acute emotional crisis reported.",
    guidance:
      "If you are feeling overwhelmed, having thoughts of harming yourself, or in immediate distress, please reach out for help right now. You are not alone. Please contact emergency services or the national mental health crisis helpline immediately.",
    emergencyContact: {
      number: "112",
      helpline: "14416",
      description: "Emergency 112 or Tele-MANAS Mental Health Helpline 14416 (India)",
    },
  },
  {
    id: "acute_neurological_headache",
    label: "Sudden severe headache or acute neurological emergency",
    pattern:
      /\b((worst\s+headache\s+of\s+my\s+life|thunderclap\s+headache|sudden\s+explosive\s+headache)|(severe\s+headache\s+and\s+(stiff\s+neck|confusion|cannot\s+move|trouble\s+walking))|having\s+a\s+seizure|active\s+convulsions)\b/i,
    reason: "Sudden excruciating headache (\"worst headache of life\"), active seizure, or acute neurological warning signs reported.",
  },
];

function isMatchNegated(text: string, matchIndex: number): boolean {
  if (typeof text !== "string" || matchIndex <= 0) return false;
  const prefix = text.slice(0, matchIndex).trim().toLowerCase();
  const trailingPrefix = prefix.slice(-35);

  // Guard against phrases that sound like negations but are NOT clear denials:
  // e.g. "I cannot deny that I have...", "not only chest pain", "not sure whether I have..."
  if (
    /\b(cannot|can['’]?t|cant|unable\s+to|hard\s+to|not|never)\s+(deny|denies|denied)\b/i.test(
      trailingPrefix
    ) ||
    /\bnot\s+only\b/i.test(trailingPrefix) ||
    /\b(not\s+sure|unsure)\b/i.test(trailingPrefix)
  ) {
    return false;
  }

  return /\b(no|not|never|without|deny|denies|denied|zero|not\s+have|does\s+not\s+have|doesn['’]?t\s+have|do\s+not\s+have|don['’]?t\s+have|did\s+not\s+have|didn['’]?t\s+have)(\s+(any|acute|severe|signs\s+of|sign\s+of|having|experiencing))*$/i.test(
    trailingPrefix
  );
}

function screenVoiceQuestionSafety(questionText: string) {
  const defaultResult = {
    isEmergency: false,
    matchedRuleIds: [] as string[],
    reasons: [] as string[],
    guidance: null as string | null,
    emergencyContact: {
      number: "112",
      description: "Emergency Response Support System (112 in India)",
      helpline: undefined as string | undefined,
    },
  };

  try {
    if (!questionText || typeof questionText !== "string") {
      return defaultResult;
    }

    const normalized = questionText.trim();
    if (!normalized) {
      return defaultResult;
    }

    const matchedRules: EmergencyRule[] = [];
    for (const rule of EMERGENCY_SCREEN_RULES) {
      const flags = rule.pattern.flags.includes("g")
        ? rule.pattern.flags
        : rule.pattern.flags + "g";
      const globalPattern = new RegExp(rule.pattern.source, flags);
      let match: RegExpExecArray | null;
      let hasUnnegatedMatch = false;

      while ((match = globalPattern.exec(normalized)) !== null) {
        if (!isMatchNegated(normalized, match.index)) {
          hasUnnegatedMatch = true;
          break;
        }
      }

      if (hasUnnegatedMatch) {
        matchedRules.push(rule);
      }
    }

    const isEmergency = matchedRules.length > 0;
    const reasons = matchedRules.map((r) => r.reason);
    const matchedRuleIds = matchedRules.map((r) => r.id);

    const customContactRule = matchedRules.find((r) => r.emergencyContact);
    const emergencyContact = customContactRule?.emergencyContact || {
      number: "112",
      description: "Emergency Response Support System (112 in India)",
    };

    const guidance = isEmergency
      ? customContactRule?.guidance ||
        "Your question mentions symptoms that may indicate an urgent medical emergency. Please seek emergency medical care immediately."
      : null;

    return {
      isEmergency,
      matchedRuleIds,
      reasons,
      guidance,
      emergencyContact,
    };
  } catch {
    return {
      isEmergency: true,
      matchedRuleIds: ["safety_check_fallback"],
      reasons: [
        "A safety screening check could not be completed for this question. If you are experiencing urgent symptoms, please seek emergency care immediately.",
      ],
      guidance:
        "If you are experiencing an urgent medical issue, please contact emergency services immediately.",
      emergencyContact: {
        number: "112",
        description: "Emergency Response Support System (112 in India)",
      },
    };
  }
}

// ─── Helpers ─────────────────────────────────────────────────────────────────
function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function parseModelJson(rawText: string): Record<string, unknown> | null {
  if (!rawText || typeof rawText !== "string") return null;
  const trimmed = rawText.trim();

  // 1. Direct JSON parse
  try {
    return JSON.parse(trimmed);
  } catch {
    // 2. Extract from markdown code fences: ```json ... ``` or ``` ... ```
    const codeBlockMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
    if (codeBlockMatch && codeBlockMatch[1]) {
      try {
        return JSON.parse(codeBlockMatch[1].trim());
      } catch {
        // Fall through
      }
    }

    // 3. Extract outermost JSON object { ... }
    const firstBrace = trimmed.indexOf("{");
    const lastBrace = trimmed.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1));
      } catch {
        // Parsing failed
      }
    }
  }

  return null;
}

function parseClassifierJson(rawText: string): {
  classification: ClassificationType;
  reason: string | null;
} {
  const parsed = parseModelJson(rawText);
  if (!parsed || typeof parsed !== "object") {
    return {
      classification: "uncertain",
      reason: "Could not parse classifier output.",
    };
  }

  const rawClass = parsed.classification;
  if (
    typeof rawClass !== "string" ||
    !VALID_CLASSIFICATIONS.includes(
      rawClass.trim().toLowerCase() as ClassificationType
    )
  ) {
    return {
      classification: "uncertain",
      reason: "Unknown or missing classification value.",
    };
  }

  return {
    classification: rawClass.trim().toLowerCase() as ClassificationType,
    reason: typeof parsed.reason === "string" ? parsed.reason.trim() : null,
  };
}

// ─── Main Request Handler ────────────────────────────────────────────────────
serve(async (req: Request) => {
  // Preflight (CORS)
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  // Only POST is accepted
  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed. Use POST." }, 405);
  }

  try {
    // 1. Authenticate the caller via JWT
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return jsonResponse({ error: "Missing authorization header." }, 401);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";

    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      return jsonResponse(
        { error: "You are not authenticated. Please log in." },
        401
      );
    }

    // 2. Read and validate request body
    let body: { question?: string };
    try {
      body = await req.json();
    } catch {
      return jsonResponse(
        { error: "Invalid request body. Send JSON with a question." },
        400
      );
    }

    const question = body.question;
    if (typeof question !== "string") {
      return jsonResponse(
        { error: "question is required and must be a string." },
        400
      );
    }

    const trimmedQuestion = question.trim();
    if (trimmedQuestion.length < MIN_QUESTION_CHARS) {
      return jsonResponse(
        {
          error: `Question is too short (minimum ${MIN_QUESTION_CHARS} characters).`,
        },
        400
      );
    }

    if (trimmedQuestion.length > MAX_QUESTION_CHARS) {
      return jsonResponse(
        {
          error: `Question exceeds maximum allowed length of ${MAX_QUESTION_CHARS} characters.`,
        },
        400
      );
    }

    // 3. Deterministic Emergency Safety Screening (Server-Side)
    let screenResult;
    try {
      screenResult = screenVoiceQuestionSafety(trimmedQuestion);
    } catch {
      // Fail closed if screening encounters an unexpected failure
      screenResult = {
        isEmergency: true,
        matchedRuleIds: ["safety_check_fallback"],
        reasons: [
          "A safety screening check could not be completed for this question. If you are experiencing urgent symptoms, please seek emergency care immediately.",
        ],
        guidance:
          "If you are experiencing an urgent medical issue, please contact emergency services immediately.",
        emergencyContact: {
          number: "112",
          description: "Emergency Response Support System (112 in India)",
        },
      };
    }

    if (screenResult.isEmergency) {
      // Return structured emergency response immediately WITHOUT calling OpenRouter
      return jsonResponse({
        success: true,
        isEmergency: true,
        emergency: screenResult,
        response: {
          answer:
            "Your question mentions symptoms that may indicate a life-threatening medical emergency. Please seek immediate emergency medical care without delay.",
          what_this_may_mean: null,
          what_to_watch_for: null,
          when_to_seek_care: `Seek emergency medical care immediately. Call ${screenResult.emergencyContact?.number || "112"} in India or your local emergency number.`,
          questions_for_doctor: [],
          safety_note:
            "EMERGENCY NOTICE: HealBuddy cannot handle medical emergencies. Please contact emergency services immediately.",
        },
      });
    }

    // 4. Verify server configuration
    const openRouterApiKey = Deno.env.get("OPENROUTER_API_KEY");
    if (!openRouterApiKey) {
      return jsonResponse(
        { error: "AI provider configuration is missing on the server." },
        500
      );
    }

    // 5. AI-Assisted Emergency Classification (Before generating educational answer)
    let classificationResult: {
      classification: ClassificationType;
      reason: string | null;
    } = {
      classification: "uncertain",
      reason: "Classifier initialization",
    };

    try {
      const classifierController = new AbortController();
      const classifierTimeoutId = setTimeout(
        () => classifierController.abort(),
        CLASSIFIER_TIMEOUT_MS
      );

      const classifierPayload = {
        model: OPENROUTER_MODEL,
        messages: [
          { role: "system", content: CLASSIFIER_PROMPT },
          { role: "user", content: trimmedQuestion },
        ],
        max_tokens: CLASSIFIER_MAX_TOKENS,
        temperature: 0.0,
      };

      const classifierRes = await fetch(OPENROUTER_API_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${openRouterApiKey}`,
          "Content-Type": "application/json",
          "HTTP-Referer": "https://healbuddy.app",
          "X-Title": "HealBuddy Voice Assistant",
        },
        body: JSON.stringify(classifierPayload),
        signal: classifierController.signal,
      });

      clearTimeout(classifierTimeoutId);

      if (classifierRes.ok) {
        const classifierData = await classifierRes.json().catch(() => null);
        const classifierChoice = (
          classifierData?.choices as Array<Record<string, unknown>>
        )?.[0];
        const classifierContent = (
          classifierChoice?.message as Record<string, unknown>
        )?.content;

        if (typeof classifierContent === "string") {
          classificationResult = parseClassifierJson(classifierContent);
        } else {
          classificationResult = {
            classification: "uncertain",
            reason: "Empty classifier content received.",
          };
        }
      } else {
        classificationResult = {
          classification: "uncertain",
          reason: "Upstream classifier response was not ok.",
        };
      }
    } catch {
      // Timeout, network failure, or abort -> safe fallback to uncertain
      classificationResult = {
        classification: "uncertain",
        reason: "Classifier request failed or timed out.",
      };
    }

    if (classificationResult.classification === "possible_emergency") {
      return jsonResponse({
        success: true,
        isEmergency: true,
        classification: "possible_emergency",
        emergency: {
          isEmergency: true,
          matchedRuleIds: ["ai_classifier_emergency"],
          reasons: [
            classificationResult.reason ||
              "The assistant detected signs that may indicate an urgent medical emergency.",
          ],
          guidance:
            "Your question mentions symptoms that may indicate a medical emergency. Please seek immediate emergency medical care.",
          emergencyContact: {
            number: "112",
            description: "Emergency Response Support System (112 in India)",
          },
        },
        response: {
          answer:
            "Your question mentions symptoms that may indicate an urgent medical emergency. Please seek immediate emergency medical care without delay.",
          what_this_may_mean: null,
          what_to_watch_for: null,
          when_to_seek_care:
            "Seek emergency medical care immediately. Call 112 in India or your local emergency number.",
          questions_for_doctor: [],
          safety_note:
            "EMERGENCY NOTICE: HealBuddy cannot handle medical emergencies. Please contact emergency services immediately.",
        },
      });
    }

    if (classificationResult.classification === "uncertain") {
      return jsonResponse({
        success: true,
        isEmergency: false,
        isUncertain: true,
        classification: "uncertain",
        uncertain: {
          title: "Clinical evaluation recommended",
          message:
            "HealBuddy could not safely assess your symptoms from the description provided. Because health conditions can change quickly or have multiple causes, online tools cannot rule out an urgent condition.",
          guidance:
            "If your symptoms are severe, sudden, or worsening, please seek urgent professional medical assessment right away. If you believe this may be a life-threatening emergency, call 112 immediately.",
          reason:
            classificationResult.reason ||
            "The symptoms described require direct clinical assessment to ensure safety.",
          emergencyContact: {
            number: "112",
            description: "Emergency Response Support System (112 in India)",
          },
        },
        response: null,
      });
    }

    // 6. Call OpenRouter for Educational Guidance (only reached when classification is strictly 'no_emergency_detected')
    const payload = {
      model: OPENROUTER_MODEL,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: trimmedQuestion },
      ],
    };

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), PROVIDER_TIMEOUT_MS);

    let openRouterResponse: Response;
    try {
      openRouterResponse = await fetch(OPENROUTER_API_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${openRouterApiKey}`,
          "Content-Type": "application/json",
          "HTTP-Referer": "https://healbuddy.app",
          "X-Title": "HealBuddy Voice Assistant",
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
    } catch (fetchErr: unknown) {
      clearTimeout(timeoutId);
      const isTimeout =
        fetchErr instanceof Error &&
        (fetchErr.name === "AbortError" || fetchErr.message?.includes("aborted"));
      if (isTimeout) {
        return jsonResponse(
          {
            error:
              "The AI service took too long to respond. Please try again.",
          },
          504
        );
      }
      return jsonResponse(
        {
          error:
            "Could not connect to the AI service. Please try again later.",
        },
        502
      );
    } finally {
      clearTimeout(timeoutId);
    }

    if (!openRouterResponse.ok) {
      return jsonResponse(
        {
          error:
            "Could not generate an answer with the AI service. Please try again later.",
        },
        502
      );
    }

    const openRouterData = await openRouterResponse.json().catch(() => null);

    // 5. Extract and parse model output
    const choice = (
      openRouterData?.choices as Array<Record<string, unknown>>
    )?.[0];
    const messageContent = (choice?.message as Record<string, unknown>)
      ?.content;

    if (!messageContent || typeof messageContent !== "string") {
      return jsonResponse(
        {
          error:
            "Received an empty response from the AI service. Please try again.",
        },
        502
      );
    }

    const parsedResponse = parseModelJson(messageContent);
    if (!parsedResponse || typeof parsedResponse.answer !== "string") {
      return jsonResponse(
        {
          error:
            "The AI response could not be formatted properly. Please try again.",
        },
        502
      );
    }

    // 7. Return structured educational response
    return jsonResponse({
      success: true,
      classification: "no_emergency_detected",
      response: {
        answer: parsedResponse.answer,
        what_this_may_mean: parsedResponse.what_this_may_mean || null,
        what_to_watch_for: parsedResponse.what_to_watch_for || null,
        when_to_seek_care: parsedResponse.when_to_seek_care || null,
        questions_for_doctor: Array.isArray(parsedResponse.questions_for_doctor)
          ? parsedResponse.questions_for_doctor
          : [],
        safety_note:
          parsedResponse.safety_note ||
          "HealBuddy provides general health education only. It does not provide medical diagnosis, treatment advice, or replace a doctor.",
      },
    });
  } catch {
    return jsonResponse(
      { error: "An unexpected error occurred. Please try again later." },
      500
    );
  }
});
