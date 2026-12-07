// Runtime-neutral helpers for the submit-referral Edge Function (also run by the unit tests).

export type Submission = {
  client_key: string;
  turnstile_token: string;
  patient_name: string | null;
  patient_age: number | null;
  symptoms: string;
  incident_at: string | null;
  expected_at: string | null;
  contact_name: string | null;
  contact_phone: string;
  clinical: Record<string, string>;
};

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isoTime = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?Z$/;

function text(value: unknown, max: number): string | undefined {
  return typeof value === "string" && value.length <= max ? value : undefined;
}

function optionalText(value: unknown, max: number): string | null | undefined {
  return value === null ? null : text(value, max);
}

function optionalTime(value: unknown): string | null | undefined {
  if (value === null) return null;
  return typeof value === "string" && isoTime.test(value) && !Number.isNaN(Date.parse(value)) ? value : undefined;
}

/** Checks shape and size only; the database checks the content rules. */
export function parseSubmission(body: unknown): Submission | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const input = body as Record<string, unknown>;
  const clinicalInput = input.clinical;
  if (!clinicalInput || typeof clinicalInput !== "object" || Array.isArray(clinicalInput)) return null;
  const clinicalEntries = Object.entries(clinicalInput as Record<string, unknown>);
  if (clinicalEntries.length > 20 || clinicalEntries.some(([key, value]) => key.length > 40 || text(value, 1500) === undefined)) return null;

  const age = input.patient_age;
  const submission = {
    client_key: typeof input.client_key === "string" && uuid.test(input.client_key) ? input.client_key : undefined,
    turnstile_token: text(input.turnstile_token, 2048),
    patient_name: optionalText(input.patient_name, 120),
    patient_age: age === null ? null : Number.isInteger(age) && (age as number) >= 0 && (age as number) <= 130 ? age as number : undefined,
    symptoms: text(input.symptoms, 1500),
    incident_at: optionalTime(input.incident_at),
    expected_at: optionalTime(input.expected_at),
    contact_name: optionalText(input.contact_name, 120),
    contact_phone: text(input.contact_phone, 24),
    clinical: Object.fromEntries(clinicalEntries) as Record<string, string>,
  };
  if (Object.values(submission).some((value) => value === undefined) || !submission.turnstile_token) return null;
  return submission as Submission;
}

function expandIpv6(address: string): string[] | null {
  const halves = address.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = 8 - head.length - tail.length;
  if (halves.length === 1 ? missing !== 0 : missing < 1) return null;
  const groups = [...head, ...Array(halves.length === 2 ? missing : 0).fill("0"), ...tail];
  return groups.every((group) => /^[0-9a-f]{1,4}$/i.test(group)) ? groups.map((group) => group.toLowerCase().padStart(4, "0")) : null;
}

/**
 * The client address used for rate limiting: the first x-forwarded-for entry.
 * IPv6 addresses are reduced to their /64 network, since one subscriber usually holds a whole /64.
 */
export function clientNetwork(headers: Headers): string | null {
  const first = headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "";
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(first) && first.split(".").every((part) => Number(part) <= 255)) return first;
  if (first.includes(":")) {
    const groups = expandIpv6(first.replace(/^\[|\]$/g, "").split("%")[0]);
    if (groups) return groups.slice(0, 4).join(":") + "::/64";
  }
  return null;
}

/** A keyed hash, so the rate-limit table never holds a plain IP address. */
export async function rateLimitBucket(network: string, key: string): Promise<string> {
  const encoder = new TextEncoder();
  const hmacKey = await crypto.subtle.importKey("raw", encoder.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", hmacKey, encoder.encode(network)));
  return "ip:" + Array.from(signature.slice(0, 16), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function corsHeaders(origin: string | null, allowed: string[]): Record<string, string> {
  const allowOrigin = allowed.length === 0 ? "*" : origin && allowed.includes(origin) ? origin : allowed[0];
  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

/** Postgres error codes that mean the submitted data broke a rule, not that the server failed. */
export function isInvalidDataError(code: string | undefined): boolean {
  return ["22023", "23514", "22P02", "22007", "22008", "22001", "22003"].includes(code ?? "");
}
