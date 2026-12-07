// Public endpoint that accepts a referral after checking Cloudflare Turnstile and a per-sender rate limit.
// Deploy with: supabase functions deploy submit-referral --no-verify-jwt
// Secrets: TURNSTILE_SECRET_KEY (required), ALLOWED_ORIGINS (optional, comma separated, e.g. https://example.github.io)
import { createClient } from "npm:@supabase/supabase-js@2";
import { clientNetwork, corsHeaders, isInvalidDataError, parseSubmission, rateLimitBucket } from "./lib.ts";

const turnstileSecret = Deno.env.get("TURNSTILE_SECRET_KEY");
const supabaseUrl = Deno.env.get("SUPABASE_URL");
const allowedOrigins = (Deno.env.get("ALLOWED_ORIGINS") ?? "").split(",").map((value) => value.trim()).filter(Boolean);

function secretKey(): string | undefined {
  try {
    const keys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
    if (typeof keys.default === "string") return keys.default;
  } catch {
    // fall back to the legacy key below
  }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
}

const adminKey = secretKey();
const admin = supabaseUrl && adminKey
  ? createClient(supabaseUrl, adminKey, { auth: { persistSession: false, autoRefreshToken: false } })
  : null;

Deno.serve(async (request) => {
  const origin = request.headers.get("origin");
  const headers = corsHeaders(origin, allowedOrigins);
  const reply = (body: Record<string, string>, status: number) =>
    new Response(JSON.stringify(body), { status, headers: { ...headers, "Content-Type": "application/json", "Cache-Control": "no-store" } });

  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (request.method !== "POST") return reply({ error: "method_not_allowed" }, 405);
  if (allowedOrigins.length > 0 && (!origin || !allowedOrigins.includes(origin))) return reply({ error: "origin_not_allowed" }, 403);
  if (!turnstileSecret || !admin) {
    console.error("submit-referral is missing TURNSTILE_SECRET_KEY or Supabase keys");
    return reply({ error: "not_configured" }, 503);
  }

  const raw = await request.text();
  if (raw.length > 32_768) return reply({ error: "invalid" }, 413);
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return reply({ error: "invalid" }, 400);
  }
  const submission = parseSubmission(body);
  if (!submission) return reply({ error: "invalid" }, 400);

  const network = clientNetwork(request.headers);
  const verification = new FormData();
  verification.append("secret", turnstileSecret);
  verification.append("response", submission.turnstile_token);
  if (network && !network.endsWith("/64")) verification.append("remoteip", network);
  let verified = false;
  try {
    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: verification });
    const outcome = await response.json();
    verified = outcome.success === true && (outcome.action === undefined || outcome.action === "referral");
  } catch (error) {
    console.error("Turnstile verification failed", error instanceof Error ? error.name : "unknown");
    return reply({ error: "captcha_unavailable" }, 503);
  }
  if (!verified) return reply({ error: "captcha" }, 403);

  const bucket = await rateLimitBucket(network ?? "unknown", turnstileSecret);
  const { data, error } = await admin.rpc("submit_verified_referral", {
    p_bucket: bucket,
    p_client_key: submission.client_key,
    p_patient_name: submission.patient_name,
    p_patient_age: submission.patient_age,
    p_symptoms: submission.symptoms,
    p_incident_at: submission.incident_at,
    p_expected_at: submission.expected_at,
    p_contact_name: submission.contact_name,
    p_contact_phone: submission.contact_phone,
    p_clinical: submission.clinical,
  });
  if (error) {
    // Log the code only: messages can quote submitted patient data.
    console.error("submit_verified_referral failed", error.code);
    return isInvalidDataError(error.code) ? reply({ error: "invalid" }, 400) : reply({ error: "server" }, 500);
  }
  if (!data) return reply({ error: "rate_limited" }, 429);
  return reply({ reference: String(data) }, 200);
});
