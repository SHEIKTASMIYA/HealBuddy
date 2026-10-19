// supabase/functions/send-medication-reminders/index.ts
//
// HealBuddy Edge Function — "send-medication-reminders"
//
// PURPOSE:
//   Server-side background worker to dispatch Web Push notifications for scheduled
//   medications when the user's browser or app is closed.
//
// AUTHENTICATION & VERIFY_JWT ARCHITECTURE:
//   - By default, Supabase Edge Functions enforce user JWT verification (verify_jwt = true).
//   - Background scheduled tasks (like pg_cron) do NOT run with an active user session or user JWT.
//   - Therefore, this function requires `verify_jwt = false` in `supabase/config.toml` (or `--no-verify-jwt`),
//     allowing direct invocation by scheduled jobs.
//   - The caller MUST provide the server-to-server secret via the `X-Cron-Secret` header.
//   - The secret is verified using a supported constant-time bitwise XOR comparison.
//     (Note: SubtleCrypto/crypto.subtle in Web Standards does not define timingSafeEqual;
//     we use a portable, defensible byte-wise constant-time comparison).
//
// MEDICAL PRIVACY MANDATE:
//   - Web Push notifications MUST ALWAYS use generic non-identifying copy:
//     Title: "HealBuddy Reminder"
//     Body: "It's time to check your medication reminder."
//   - NEVER include medication names, dosages, frequencies, symptoms, or diagnoses.
//   - NEVER log credentials, subscription endpoints, push encryption keys, or private medical data.
//
// DELIVERY ASSURANCES, CONCURRENCY & CRASH RECOVERY:
//   - An HTTP 201/200 acceptance from a Web Push endpoint indicates the intermediate push
//     service (e.g., Apple APNs, Mozilla, Google FCM) accepted the encrypted payload.
//   - It DOES NOT guarantee display on the physical device (e.g. if the device is offline,
//     battery-saver mode throttles background wakes, or permissions are disabled).
//   - Delivery is at-least-once / best-effort and cannot be guaranteed as exactly-once.
//   - DUAL-WRITE CRASH RISK: If a worker crashes after the push gateway accepts the message
//     (HTTP 201) but before the database records status = 'sent', the dispatch row remains in
//     'processing' and will be reclaimed after the 5-minute crash recovery interval by another worker.
//     This can result in a duplicate push. The service worker notification tag ('medication-reminder')
//     mitigates this on the client by replacing duplicate notifications on the device.
//   - Idempotent dispatches: One dispatch per occurrence via unique key `(schedule_id, scheduled_for)`.
//   - Concurrent workers are serialized using PostgreSQL `FOR UPDATE SKIP LOCKED` inside
//     the `claim_reminder_dispatches(batch_size, crash_recovery_interval)` RPC.
//
// RETRY POLICY WITHOUT SCHEMA ALTERATIONS:
//   - The database table does not contain a `next_retry_at` column.
//   - If retryable failures were transitioned to 'pending', the scheduler would immediately
//     re-claim them on the next 1-minute tick (a tight retry loop).
//   - To enforce a safe backoff delay without modifying the database schema, retryable
//     failures remain in `status = 'processing'` with updated `claimed_at = now()`.
//   - `claim_reminder_dispatches` only reclaims processing records older than 5 minutes,
//     providing a natural 5-minute backoff delay between retry attempts.
//   - Retries are strictly capped at 3 attempts; subsequent failures become permanent `failed`.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import webpush from "npm:web-push@3.6.7";

// ─── Security Helpers ────────────────────────────────────────────────────────
/**
 * Constant-time string equality check to prevent timing attacks.
 * Uses a bitwise XOR loop over UTF-8 encoded bytes supported natively in Deno.
 */
function timingSafeEqual(a: string, b: string): boolean {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const encoder = new TextEncoder();
  const aBuf = encoder.encode(a);
  const bBuf = encoder.encode(b);
  if (aBuf.byteLength !== bBuf.byteLength) return false;

  let diff = 0;
  for (let i = 0; i < aBuf.byteLength; i++) {
    diff |= aBuf[i] ^ bBuf[i];
  }
  return diff === 0;
}

function verifyCronSecret(req: Request, expectedSecret: string | undefined): boolean {
  if (!expectedSecret || typeof expectedSecret !== "string" || expectedSecret.trim().length === 0) {
    return false;
  }

  const headerSecret = req.headers.get("x-cron-secret") || req.headers.get("X-Cron-Secret");
  if (headerSecret) {
    return timingSafeEqual(headerSecret.trim(), expectedSecret.trim());
  }

  // Fallback check for standard Authorization: Bearer <secret>
  const authHeader = req.headers.get("authorization") || req.headers.get("Authorization");
  if (authHeader && authHeader.startsWith("Bearer ")) {
    return timingSafeEqual(authHeader.slice(7).trim(), expectedSecret.trim());
  }

  return false;
}

function bufferToHex(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = new Uint8Array(buffer);
  let hex = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return hex;
}

async function computeHmacSha256(secret: string, message: string): Promise<string> {
  if (!secret || typeof secret !== "string") throw new Error("Secret is required for HMAC");
  if (typeof message !== "string") throw new Error("Message must be a string");

  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(message));
  return bufferToHex(signature);
}

function base64UrlEncode(obj: unknown): string {
  const json = JSON.stringify(obj);
  const bytes = new TextEncoder().encode(json);
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const base64 = btoa(binary);
  return base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlDecode(str: string): any {
  if (typeof str !== "string") return null;
  let base64 = str.replace(/-/g, "+").replace(/_/g, "/");
  while (base64.length % 4) {
    base64 += "=";
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const json = new TextDecoder().decode(bytes);
  return JSON.parse(json);
}

async function createDoseActionToken({
  userId,
  scheduleId,
  medicationId,
  scheduledForIso,
  secret,
  expiresInSeconds = 86400,
}: {
  userId: string;
  scheduleId: string;
  medicationId: string;
  scheduledForIso: string;
  secret: string;
  expiresInSeconds?: number;
}): Promise<string> {
  if (!userId || !scheduleId || !medicationId || !scheduledForIso || !secret) {
    throw new Error("Missing required parameters to create dose action token");
  }

  const exp = Math.floor(Date.now() / 1000) + expiresInSeconds;
  const payload = {
    uid: userId,
    sid: scheduleId,
    mid: medicationId,
    s_for: scheduledForIso,
    exp,
  };

  const payloadEncoded = base64UrlEncode(payload);
  const message = `${payload.uid}:${payload.sid}:${payload.mid}:${payload.s_for}:${payload.exp}`;
  const signatureHex = await computeHmacSha256(secret, message);

  return `${payloadEncoded}.${signatureHex}`;
}

async function verifyDoseActionToken({
  token,
  secret,
  expectedScheduleId,
  expectedScheduledForIso,
}: {
  token: string;
  secret: string;
  expectedScheduleId?: string;
  expectedScheduledForIso?: string;
}): Promise<{ valid: boolean; error?: string; payload?: any }> {
  if (!secret || typeof secret !== "string") {
    return { valid: false, error: "secret_not_configured" };
  }
  if (!token || typeof token !== "string") {
    return { valid: false, error: "missing_token" };
  }

  const parts = token.split(".");
  if (parts.length !== 2) {
    return { valid: false, error: "malformed_token" };
  }

  const [payloadEncoded, signatureHex] = parts;
  let payload: any;
  try {
    payload = base64UrlDecode(payloadEncoded);
  } catch {
    return { valid: false, error: "invalid_token_payload" };
  }

  if (!payload || !payload.uid || !payload.sid || !payload.mid || !payload.s_for || !payload.exp) {
    return { valid: false, error: "invalid_token_claims" };
  }

  const currentUnix = Math.floor(Date.now() / 1000);
  if (payload.exp < currentUnix) {
    return { valid: false, error: "token_expired" };
  }

  const message = `${payload.uid}:${payload.sid}:${payload.mid}:${payload.s_for}:${payload.exp}`;
  const expectedSigHex = await computeHmacSha256(secret, message);

  if (!timingSafeEqual(signatureHex, expectedSigHex)) {
    return { valid: false, error: "invalid_token_signature" };
  }

  if (expectedScheduleId && payload.sid !== expectedScheduleId) {
    return { valid: false, error: "schedule_mismatch" };
  }
  if (expectedScheduledForIso && payload.s_for !== expectedScheduledForIso) {
    return { valid: false, error: "scheduled_time_mismatch" };
  }

  return { valid: true, payload };
}

// ─── Timezone & Date Helpers ─────────────────────────────────────────────────
function getLocalDateString(date: Date, timeZone: string): string {
  try {
    const formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: timeZone || "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    return formatter.format(date);
  } catch {
    return date.toISOString().split("T")[0];
  }
}

function getLocalTimeString(date: Date, timeZone: string): string {
  try {
    const formatter = new Intl.DateTimeFormat("en-GB", {
      timeZone: timeZone || "Asia/Kolkata",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
    return formatter.format(date);
  } catch {
    return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
  }
}

function getDayOfWeekForDate(dateString: string, timeZone: string): number {
  try {
    const [year, month, day] = dateString.split("-").map(Number);
    const utcDate = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
    const formatter = new Intl.DateTimeFormat("en-US", {
      timeZone: timeZone || "Asia/Kolkata",
      weekday: "short",
    });
    const weekday = formatter.format(utcDate);
    const map: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
    return map[weekday] ?? 0;
  } catch {
    return new Date(dateString).getDay();
  }
}

function buildScheduledForIso(dateString: string, timeString: string, timeZone: string): string {
  try {
    const [year, month, day] = dateString.split("-").map(Number);
    const [hours, minutes] = timeString.split(":").map(Number);

    const guessUtc = new Date(Date.UTC(year, month - 1, day, hours, minutes, 0));
    const tzFormatter = new Intl.DateTimeFormat("en-US", {
      timeZone: timeZone || "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    });

    const parts = tzFormatter.formatToParts(guessUtc);
    const getPart = (type: string) => parseInt(parts.find((p) => p.type === type)?.value || "0", 10);

    const tzYear = getPart("year");
    const tzMonth = getPart("month");
    const tzDay = getPart("day");
    let tzHour = getPart("hour");
    if (tzHour === 24) tzHour = 0;
    const tzMin = getPart("minute");

    const tzAsUtc = Date.UTC(tzYear, tzMonth - 1, tzDay, tzHour, tzMin, 0);
    const offsetMs = tzAsUtc - guessUtc.getTime();

    const actualUtcTime = guessUtc.getTime() - offsetMs;
    return new Date(actualUtcTime).toISOString();
  } catch {
    return `${dateString}T${timeString}:00Z`;
  }
}

// ─── Dose Recording Action Handler ──────────────────────────────────────────
async function handleRecordDoseAction(req: Request, body: any): Promise<Response> {
  const cronSecret = Deno.env.get("CRON_SECRET");
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseServiceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "x-cron-secret, authorization, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Content-Type": "application/json",
  };

  if (!cronSecret || !supabaseUrl || !supabaseServiceRoleKey) {
    return new Response(
      JSON.stringify({ ok: false, error: "server_configuration_error" }),
      { status: 500, headers: corsHeaders }
    );
  }

  const { status, schedule_id, scheduled_for, token } = body || {};

  // 1. Validate status
  if (status !== "taken" && status !== "not_taken") {
    return new Response(
      JSON.stringify({ ok: false, error: "invalid_status", message: "Status must be 'taken' or 'not_taken'" }),
      { status: 400, headers: corsHeaders }
    );
  }

  // 2. Validate token (HMAC signature, expiration, bound schedule & occurrence)
  const tokenVerification = await verifyDoseActionToken({
    token,
    secret: cronSecret,
    expectedScheduleId: schedule_id,
    expectedScheduledForIso: scheduled_for,
  });

  if (!tokenVerification.valid || !tokenVerification.payload) {
    return new Response(
      JSON.stringify({ ok: false, error: tokenVerification.error || "unauthorized" }),
      { status: 401, headers: corsHeaders }
    );
  }

  const tokenPayload = tokenVerification.payload;
  const supabase = createClient(supabaseUrl, supabaseServiceRoleKey, {
    auth: { persistSession: false },
  });

  // 3. Verify schedule ownership and medication consistency
  const { data: schedule, error: schedErr } = await supabase
    .from("medication_schedules")
    .select("id, user_id, medication_id")
    .eq("id", schedule_id)
    .maybeSingle();

  if (schedErr || !schedule) {
    return new Response(
      JSON.stringify({ ok: false, error: "schedule_not_found" }),
      { status: 404, headers: corsHeaders }
    );
  }

  // Prevent cross-user access: schedule user must match token's signed user
  if (schedule.user_id !== tokenPayload.uid || schedule.medication_id !== tokenPayload.mid) {
    return new Response(
      JSON.stringify({ ok: false, error: "forbidden" }),
      { status: 403, headers: corsHeaders }
    );
  }

  // 4. Query existing dose logs to ensure idempotency and prevent duplicate records
  const { data: existingLogs, error: logFetchErr } = await supabase
    .from("medication_dose_logs")
    .select("id, status")
    .eq("schedule_id", schedule_id)
    .eq("scheduled_for", scheduled_for);

  if (logFetchErr) {
    return new Response(
      JSON.stringify({ ok: false, error: "database_error" }),
      { status: 500, headers: corsHeaders }
    );
  }

  const nowIso = new Date().toISOString();

  if (existingLogs && existingLogs.length > 0) {
    const existingLog = existingLogs[0];
    if (existingLog.status === status) {
      // Idempotent: already has this status
      return new Response(
        JSON.stringify({ ok: true, status, already_recorded: true }),
        { status: 200, headers: corsHeaders }
      );
    }

    // Conflicting status: update existing row
    const { error: updateErr } = await supabase
      .from("medication_dose_logs")
      .update({
        status,
        taken_at: status === "taken" ? nowIso : null,
        responded_at: nowIso,
        updated_at: nowIso,
      })
      .eq("id", existingLog.id)
      .eq("user_id", tokenPayload.uid);

    if (updateErr) {
      return new Response(
        JSON.stringify({ ok: false, error: "update_failed" }),
        { status: 500, headers: corsHeaders }
      );
    }

    return new Response(
      JSON.stringify({ ok: true, status, updated: true }),
      { status: 200, headers: corsHeaders }
    );
  }

  // 5. Insert new dose log
  const { error: insertErr } = await supabase
    .from("medication_dose_logs")
    .insert([
      {
        user_id: tokenPayload.uid,
        schedule_id: schedule_id,
        medication_id: schedule.medication_id,
        status,
        scheduled_for,
        taken_at: status === "taken" ? nowIso : null,
        responded_at: nowIso,
        updated_at: nowIso,
      },
    ]);

  if (insertErr) {
    return new Response(
      JSON.stringify({ ok: false, error: "insert_failed" }),
      { status: 500, headers: corsHeaders }
    );
  }

  return new Response(
    JSON.stringify({ ok: true, status, inserted: true }),
    { status: 200, headers: corsHeaders }
  );
}

// ─── Main Request Handler ────────────────────────────────────────────────────
serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "x-cron-secret, authorization, content-type",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
      },
    });
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "method_not_allowed" }), {
      status: 405,
      headers: { "Content-Type": "application/json" },
    });
  }

  // Parse body if JSON
  let body: any = null;
  const contentType = req.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    try {
      body = await req.json();
    } catch {
      // Empty or invalid body
    }
  }

  // If this is a notification action to record a dose from PWA Service Worker
  if (body && body.action === "record_dose") {
    return await handleRecordDoseAction(req, body);
  }

  // 1. Authenticate caller via CRON_SECRET using constant-time comparison
  // Rejects invalid/missing secrets BEFORE any privileged database operations
  const cronSecret = Deno.env.get("CRON_SECRET");
  if (!verifyCronSecret(req, cronSecret)) {
    return new Response(
      JSON.stringify({
        error: "unauthorized",
        message: "Invalid or missing X-Cron-Secret header",
      }),
      {
        status: 401,
        headers: { "Content-Type": "application/json" },
      }
    );
  }

  // 2. Load server-side privileged environment variables
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseServiceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!supabaseUrl || !supabaseServiceRoleKey) {
    return new Response(
      JSON.stringify({
        error: "server_configuration_error",
        message: "Missing Supabase service-role credentials",
      }),
      {
        status: 500,
        headers: { "Content-Type": "application/json" },
      }
    );
  }

  const vapidPublicKey = Deno.env.get("VAPID_PUBLIC_KEY");
  const vapidPrivateKey = Deno.env.get("VAPID_PRIVATE_KEY");
  const vapidSubject = Deno.env.get("VAPID_SUBJECT") || "mailto:reminders@healbuddy.app";

  const isVapidConfigured = Boolean(vapidPublicKey && vapidPrivateKey);

  // Initialize privileged Supabase client
  const supabase = createClient(supabaseUrl, supabaseServiceRoleKey, {
    auth: { persistSession: false },
  });

  const now = new Date();
  const summary = {
    evaluated_at: now.toISOString(),
    schedules_checked: 0,
    dispatches_created: 0,
    dispatches_claimed: 0,
    notifications_sent: 0,
    dead_endpoints_pruned: 0,
    failures: 0,
    vapid_configured: isVapidConfigured,
  };

  try {
    // 3. Query all enabled schedules
    const { data: schedules, error: schedError } = await supabase
      .from("medication_schedules")
      .select("id, user_id, medication_id, reminder_time, days_of_week, timezone, enabled")
      .eq("enabled", true);

    if (schedError) throw schedError;

    const scheduleMedMap = new Map();
    if (schedules && schedules.length > 0) {
      summary.schedules_checked = schedules.length;
      for (const s of schedules) {
        scheduleMedMap.set(s.id, s.medication_id);
      }

      // Fetch corresponding medications for ownership and active status verification
      const medIds = [...new Set(schedules.map((s) => s.medication_id))];
      const { data: medications, error: medError } = await supabase
        .from("medications")
        .select("id, user_id, is_current, start_date, end_date")
        .in("id", medIds)
        .eq("is_current", true);

      if (medError) throw medError;

      const medMap = new Map((medications || []).map((m) => [m.id, m]));

      // Evaluate each schedule against current wall-clock time in its specific timezone
      for (const schedule of schedules) {
        const med = medMap.get(schedule.medication_id);
        if (!med) continue;

        // Verify ownership integrity
        if (med.user_id !== schedule.user_id) continue;

        const tz = schedule.timezone || "Asia/Kolkata";
        const localDate = getLocalDateString(now, tz);
        const localTimeHm = getLocalTimeString(now, tz);
        const dayOfWeek = getDayOfWeekForDate(localDate, tz);

        // Check medication start/end bounds
        if (med.start_date && med.start_date > localDate) continue;
        if (med.end_date && med.end_date < localDate) continue;

        // Check selected weekdays
        const days = Array.isArray(schedule.days_of_week) ? schedule.days_of_week : [];
        if (!days.includes(dayOfWeek)) continue;

        // Check exact scheduled reminder minute
        const scheduleHm = (schedule.reminder_time || "").slice(0, 5);
        if (scheduleHm !== localTimeHm) continue;

        const scheduledForIso = buildScheduledForIso(localDate, scheduleHm, tz);

        // Insert pending dispatch using unique constraint (schedule_id, scheduled_for) to handle duplicates
        const { error: insertError } = await supabase
          .from("medication_reminder_dispatches")
          .upsert(
            {
              user_id: schedule.user_id,
              schedule_id: schedule.id,
              scheduled_for: scheduledForIso,
              status: "pending",
              attempt_count: 0,
            },
            {
              onConflict: "schedule_id,scheduled_for",
              ignoreDuplicates: true,
            }
          );

        if (!insertError) {
          summary.dispatches_created++;
        }
      }
    }

    // 4. Claim dispatches using the claim_reminder_dispatches RPC
    // Automatically claims 'pending' dispatches and recovers crashed 'processing' claims older than 5m
    const { data: claimedDispatches, error: claimError } = await supabase.rpc(
      "claim_reminder_dispatches",
      {
        batch_size: 50,
        crash_recovery_interval: "5 minutes",
      }
    );

    if (claimError) throw claimError;

    if (!claimedDispatches || claimedDispatches.length === 0) {
      return new Response(JSON.stringify({ status: "ok", summary }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    summary.dispatches_claimed = claimedDispatches.length;

    // 5. Process claimed dispatches with strict per-dispatch error isolation
    for (const dispatch of claimedDispatches) {
      try {
        // Step A: Check if user already took or explicitly acknowledged this dose
        // NOTE: Push notifications NEVER create or update medication_dose_logs rows.
        const { data: existingLogs, error: logError } = await supabase
          .from("medication_dose_logs")
          .select("id, status")
          .eq("schedule_id", dispatch.schedule_id)
          .eq("scheduled_for", dispatch.scheduled_for)
          .in("status", ["taken", "not_taken"])
          .limit(1);

        if (logError) throw logError;

        if (existingLogs && existingLogs.length > 0) {
          // User already logged this dose; skip push and mark resolved
          await supabase
            .from("medication_reminder_dispatches")
            .update({
              status: "sent",
              sent_at: new Date().toISOString(),
              last_error: "already_acknowledged_by_user",
              updated_at: new Date().toISOString(),
            })
            .eq("id", dispatch.id);
          continue;
        }

        // Step B: Query user's registered push subscriptions
        const { data: subscriptions, error: subError } = await supabase
          .from("push_subscriptions")
          .select("id, endpoint, p256dh, auth")
          .eq("user_id", dispatch.user_id);

        if (subError) throw subError;

        if (!subscriptions || subscriptions.length === 0) {
          await supabase
            .from("medication_reminder_dispatches")
            .update({
              status: "failed",
              last_error: "no_push_subscription",
              updated_at: new Date().toISOString(),
            })
            .eq("id", dispatch.id);
          summary.failures++;
          continue;
        }

        if (!isVapidConfigured) {
          await supabase
            .from("medication_reminder_dispatches")
            .update({
              status: "failed",
              last_error: "vapid_keys_not_configured",
              updated_at: new Date().toISOString(),
            })
            .eq("id", dispatch.id);
          summary.failures++;
          continue;
        }

        // Step C: Prepare generic, privacy-conscious notification payload with Taken / Not Taken actions
        // NEVER include medicine names, doses, symptoms, or diagnoses
        let medId = scheduleMedMap.get(dispatch.schedule_id);
        if (!medId) {
          const { data: schedRow } = await supabase
            .from("medication_schedules")
            .select("medication_id")
            .eq("id", dispatch.schedule_id)
            .maybeSingle();
          medId = schedRow?.medication_id;
        }

        let pushPayload = JSON.stringify({
          title: "HealBuddy Reminder",
          body: "It's time to check your medication reminder.",
          url: "/medicines?tab=doses",
          tag: "medication-reminder",
          actions: [
            { action: "taken", title: "Taken" },
            { action: "not_taken", title: "Not Taken" },
          ],
        });

        if (medId && cronSecret) {
          try {
            const actionToken = await createDoseActionToken({
              userId: dispatch.user_id,
              scheduleId: dispatch.schedule_id,
              medicationId: medId,
              scheduledForIso: dispatch.scheduled_for,
              secret: cronSecret,
              expiresInSeconds: 86400,
            });
            const actionEndpoint = `${supabaseUrl}/functions/v1/send-medication-reminders`;
            pushPayload = JSON.stringify({
              title: "HealBuddy Reminder",
              body: "It's time to check your medication reminder.",
              url: "/medicines?tab=doses",
              tag: "medication-reminder",
              actions: [
                { action: "taken", title: "Taken" },
                { action: "not_taken", title: "Not Taken" },
              ],
              dose: {
                schedule_id: dispatch.schedule_id,
                scheduled_for: dispatch.scheduled_for,
                token: actionToken,
                endpoint: actionEndpoint,
              },
            });
          } catch {
            // Keep generic action payload on token generation error
          }
        }

        let sentCount = 0;
        let deadCount = 0;
        let failCount = 0;

        for (const sub of subscriptions) {
          try {
            await webpush.sendNotification(
              {
                endpoint: sub.endpoint,
                keys: {
                  p256dh: sub.p256dh,
                  auth: sub.auth,
                },
              },
              pushPayload,
              {
                vapidDetails: {
                  subject: vapidSubject,
                  publicKey: vapidPublicKey!,
                  privateKey: vapidPrivateKey!,
                },
                TTL: 1800, // 30 minutes TTL
              }
            );
            sentCount++;
            summary.notifications_sent++;
          } catch (pushErr: any) {
            const statusCode = pushErr?.statusCode;
            if (statusCode === 404 || statusCode === 410) {
              // Dead endpoint — subscription was revoked or expired on device
              deadCount++;
              summary.dead_endpoints_pruned++;
              try {
                await supabase
                  .from("push_subscriptions")
                  .delete()
                  .eq("id", sub.id);
              } catch {
                // Non-fatal if delete fails temporarily
              }
            } else {
              failCount++;
            }
          }
        }

        // Step D: Update dispatch state with sanitized errors
        if (sentCount > 0) {
          // At least one notification was accepted by the push gateway
          await supabase
            .from("medication_reminder_dispatches")
            .update({
              status: "sent",
              sent_at: new Date().toISOString(),
              last_error: null,
              updated_at: new Date().toISOString(),
            })
            .eq("id", dispatch.id);
        } else if (deadCount > 0 && failCount === 0) {
          // All subscriptions were dead endpoints
          await supabase
            .from("medication_reminder_dispatches")
            .update({
              status: "failed",
              last_error: "endpoints_unregistered",
              updated_at: new Date().toISOString(),
            })
            .eq("id", dispatch.id);
          summary.failures++;
        } else {
          // Temporary push service failure: implement bounded backoff retry policy
          const attempt = (dispatch.attempt_count || 1);
          if (attempt < 3) {
            // Leave in status = 'processing' with updated claimed_at to enforce
            // a 5-minute backoff delay before reclaim, avoiding tight 1-minute retry loops.
            await supabase
              .from("medication_reminder_dispatches")
              .update({
                status: "processing",
                claimed_at: new Date().toISOString(),
                last_error: "push_service_temporary_error",
                updated_at: new Date().toISOString(),
              })
              .eq("id", dispatch.id);
          } else {
            // Reached maximum attempts: permanently fail
            await supabase
              .from("medication_reminder_dispatches")
              .update({
                status: "failed",
                last_error: "max_attempts_exceeded",
                updated_at: new Date().toISOString(),
              })
              .eq("id", dispatch.id);
            summary.failures++;
          }
        }
      } catch (dispatchErr: any) {
        // Error isolation: an exception on one dispatch must NOT abort the rest of the batch
        summary.failures++;
        try {
          await supabase
            .from("medication_reminder_dispatches")
            .update({
              status: (dispatch.attempt_count || 1) < 3 ? "processing" : "failed",
              claimed_at: new Date().toISOString(),
              last_error: "dispatch_processing_error",
              updated_at: new Date().toISOString(),
            })
            .eq("id", dispatch.id);
        } catch {
          // If updating the row fails, the 5m crash recovery interval will reclaim it
        }
      }
    }

    return new Response(JSON.stringify({ status: "ok", summary }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (err: any) {
    return new Response(
      JSON.stringify({
        error: "internal_error",
        message: "An error occurred while executing the medication reminder worker",
      }),
      {
        status: 500,
        headers: { "Content-Type": "application/json" },
      }
    );
  }
});
