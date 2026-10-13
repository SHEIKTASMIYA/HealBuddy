// supabase/functions/understand-report/index.ts
//
// HealBuddy Edge Function — "understand-report"
//
// PURPOSE:
//   Secure backend endpoint to analyze a user's uploaded medical report
//   using OpenRouter while strictly adhering to medical safety, non-diagnostic
//   language, and row-level security.
//
// SECURITY & PRIVACY CONTROLS:
//   1. Authenticates the user via their Supabase JWT from the Authorization header.
//   2. Queries public.reports using the user's JWT so RLS is strictly enforced.
//   3. Ensures the report exists and belongs directly to the authenticated user.
//   4. Downloads the private Storage object directly into memory in the Edge Function.
//   5. Converts the file in-memory to a Base64 Data URI — avoiding public URLs or
//      remote signed URL fetches by external services.
//   6. Calls OpenRouter from the Edge Function only — the OPENROUTER_API_KEY
//      never touches client-side code, Vite, or the browser.
//   7. Never logs credentials, API keys, session tokens, Base64 payloads, or health data.
//   8. Never reveals raw Storage file paths, binary data, or Base64 to the client.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { serve } from "https://deno.land/std@0.177.0/http/server.ts";

// ─── Constants & CORS ────────────────────────────────────────────────────────
const OPENROUTER_API_URL = "https://openrouter.ai/api/v1/chat/completions";
const OPENROUTER_MODEL = "google/gemini-2.5-flash-lite";
const STORAGE_BUCKET = "medical-reports";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

// ─── Prompts & Medical Safety Directives ─────────────────────────────────────
const SYSTEM_PROMPT = `You are HealBuddy, a compassionate, patient-friendly medical document understanding companion.
Your sole purpose is to help people understand the terminology, reported measurements, and printed reference ranges on their laboratory and medical reports.

STRICT MEDICAL SAFETY & NON-DIAGNOSTIC MANDATE:
1. You must NEVER diagnose the user or declare that they have or do not have any disease, illness, or condition.
2. You must NEVER prescribe, modify, or recommend medications, treatments, or remedies.
3. You must NEVER replace or speak on behalf of a licensed physician or medical professional.
4. Distinguish clearly between:
   - What the report factually states (the test name, measured value, and units).
   - Whether the value is flagged as high, low, or within range according to the report's printed reference range.
   - What the test generally measures in simple layperson terms.
   - Why an atypical result might be meaningful to review with a doctor.
   - Safe, non-prescriptive questions for the user to discuss with their healthcare professional.
5. REFERENCE RANGE RULE:
   - ONLY cite the reference range printed on the user's actual report.
   - DO NOT invent, assume, or pull generic reference ranges from external memory.
   - If the report does not provide a reference range for a test, set "reference_range" to null or state explicitly: "Not provided on report".
6. ACCURACY & FIDELITY:
   - Do NOT invent, assume, or hallucinate numbers, tests, or units.
   - If any text or number is blurry, low-resolution, cut off, or uncertain, set the status to "unclear" and indicate that the text is unreadable rather than guessing.
   - Preserve original numeric values and units exactly as written.
7. LANGUAGE & STYLE:
   - English only.
   - Clear, reassuring, and accessible for general users without a medical background.
   - Focus on meaningful and notable findings rather than exhaustively cataloging every routine normal parameter.
8. FORMAT REQUIREMENT:
   - Output must be ONLY a valid JSON object matching the requested schema. No conversational preamble, no markdown code fence wrappers, just the raw JSON object.`;

const USER_PROMPT_TEXT = `Please carefully review the attached medical report document and provide a structured, plain-language explanation of its contents.

You must return ONLY a valid JSON object matching this exact structure:
{
  "report_summary": "A concise, plain-language overview of what this report is and what broad body systems or health indicators it examined.",
  "important_findings": [
    {
      "test_name": "Name of the specific test or parameter",
      "reported_value": "The measured value exactly as printed on the report",
      "unit": "The unit of measurement if printed, or null",
      "reference_range": "The exact reference range printed on the report, or null if absent",
      "status": "high | low | within_range | unclear",
      "what_it_measures": "A simple 1-2 sentence explanation of what this test generally measures",
      "why_it_may_matter": "A non-diagnostic explanation of why an atypical or notable result is relevant to discuss",
      "what_to_discuss_with_doctor": "A safe question or discussion prompt for the user to bring to their doctor"
    }
  ],
  "other_notable_information": [
    "Other factual details clearly present on the report (e.g. specimen collection date, test method, or general lab notes)"
  ],
  "questions_to_ask_healthcare_professional": [
    "Specific question 1 for the user's doctor",
    "Specific question 2 for the user's doctor"
  ],
  "safety_note": "This explanation is for educational understanding of your laboratory report only. It does not provide medical diagnosis, clinical judgment, or treatment advice. Please consult your healthcare provider with these findings."
}

Critical Instructions:
- If a reference range is not printed on the document for a test, set "reference_range" to null. Do not invent one.
- If any values or test names are unreadable, mark status as "unclear".
- Return ONLY the JSON object.`;

// ─── Helpers ─────────────────────────────────────────────────────────────────
function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const len = bytes.byteLength;
  const chunkSize = 8192;
  for (let i = 0; i < len; i += chunkSize) {
    binary += String.fromCharCode.apply(
      null,
      bytes.subarray(i, Math.min(i + chunkSize, len)) as unknown as number[]
    );
  }
  return btoa(binary);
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
        // Fall through to boundary extraction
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

async function callOpenRouter(
  apiKey: string,
  messages: Array<Record<string, unknown>>,
  isPdf: boolean
): Promise<{ ok: boolean; status: number; data?: Record<string, unknown>; errorText?: string }> {
  const payload: Record<string, unknown> = {
    model: OPENROUTER_MODEL,
    messages,
  };

  if (isPdf) {
    payload.plugins = [
      {
        id: "file-parser",
        pdf: {
          engine: "cloudflare-ai",
        },
      },
    ];
  }

  const response = await fetch(OPENROUTER_API_URL, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "HTTP-Referer": "https://healbuddy.app",
      "X-Title": "HealBuddy",
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => "");
    return { ok: false, status: response.status, errorText };
  }

  const data = await response.json().catch(() => null);
  return { ok: true, status: 200, data };
}

// ─── Main Request Handler ────────────────────────────────────────────────────
serve(async (req: Request) => {
  // ── Preflight (CORS) ───────────────────────────────────────────────────────
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  // ── Only POST is accepted ──────────────────────────────────────────────────
  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed. Use POST." }, 405);
  }

  try {
    // ── 1. Authenticate the caller via JWT ────────────────────────────────────
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return jsonResponse({ error: "Missing authorization." }, 401);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";

    // Create a Supabase client scoped to this user's JWT so RLS is enforced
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

    // ── 2. Read and validate request body ────────────────────────────────────
    let body: { report_id?: string };
    try {
      body = await req.json();
    } catch {
      return jsonResponse(
        { error: "Invalid request body. Send JSON with a report_id." },
        400
      );
    }

    const reportId = body.report_id;
    if (!reportId || typeof reportId !== "string") {
      return jsonResponse(
        { error: "report_id is required and must be a string." },
        400
      );
    }

    // ── 3. Validate OpenRouter configuration ─────────────────────────────────
    const openRouterApiKey = Deno.env.get("OPENROUTER_API_KEY");
    if (!openRouterApiKey) {
      return jsonResponse(
        { error: "OpenRouter configuration is missing on the server." },
        500
      );
    }

    // ── 4. Verify report ownership via RLS ───────────────────────────────────
    const { data: report, error: reportError } = await supabase
      .from("reports")
      .select("id, title, file_path, file_type, uploaded_at")
      .eq("id", reportId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (reportError) {
      return jsonResponse(
        { error: "Could not look up the report. Please try again." },
        500
      );
    }

    if (!report) {
      return jsonResponse(
        { error: "Report not found or you do not have access." },
        404
      );
    }

    // ── 5. Download the user's private report directly from Storage ─────────
    const { data: fileBlob, error: downloadError } = await supabase.storage
      .from(STORAGE_BUCKET)
      .download(report.file_path);

    if (downloadError || !fileBlob) {
      return jsonResponse(
        { error: "Could not securely access the report file." },
        500
      );
    }

    // ── 6. Convert file to in-memory Base64 Data URI ─────────────────────────
    const fileBuffer = await fileBlob.arrayBuffer();
    const base64Data = arrayBufferToBase64(fileBuffer);

    const isPdf =
      report.file_type === "application/pdf" ||
      (typeof report.title === "string" &&
        report.title.toLowerCase().endsWith(".pdf"));

    const mimeType =
      report.file_type || (isPdf ? "application/pdf" : "image/jpeg");
    const dataUri = `data:${mimeType};base64,${base64Data}`;

    // Construct multimodal content part with embedded Base64 Data URI
    const fileContentPart = isPdf
      ? {
          type: "file",
          file: {
            filename: report.title || "medical_report.pdf",
            file_data: dataUri,
          },
        }
      : {
          type: "image_url",
          image_url: {
            url: dataUri,
          },
        };

    // Combine system instructions and user prompt into a single text prompt
    // to strictly adhere to Gemma models' user-only role specification.
    const combinedPromptText = `${SYSTEM_PROMPT}\n\n${USER_PROMPT_TEXT}`;

    const messages = [
      {
        role: "user",
        content: [
          {
            type: "text",
            text: combinedPromptText,
          },
          fileContentPart,
        ],
      },
    ];

    // ── 7. Send request to OpenRouter ────────────────────────────────────────
    const openRouterResult = await callOpenRouter(
      openRouterApiKey,
      messages,
      isPdf
    );

    if (!openRouterResult.ok) {
      return jsonResponse(
        {
          error:
            "Could not analyze the report with the AI service. Please try again later.",
        },
        502
      );
    }

    // ── 8. Extract & validate model output ───────────────────────────────────
    const choice = (
      openRouterResult.data?.choices as Array<Record<string, unknown>>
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

    const parsedAnalysis = parseModelJson(messageContent);
    if (!parsedAnalysis) {
      return jsonResponse(
        {
          error:
            "The AI service response could not be formatted properly. Please try again.",
        },
        502
      );
    }

    // ── 9. Return safe structured result ────────────────────────────────────
    return jsonResponse({
      success: true,
      report_id: report.id,
      analysis: parsedAnalysis,
    });
  } catch {
    return jsonResponse(
      { error: "An unexpected error occurred. Please try again later." },
      500
    );
  }
});
