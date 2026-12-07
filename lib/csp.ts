/**
 * Content Security Policy for the static site. GitHub Pages cannot send headers, so it goes in a
 * <meta> tag. Next.js inlines bootstrap scripts in static pages and nonces need a server,
 * so script-src keeps 'unsafe-inline'; the other directives still limit where data can be sent.
 */
export function contentSecurityPolicy(supabaseUrl: string | undefined) {
  let supabaseOrigin = "";
  try {
    supabaseOrigin = supabaseUrl ? new URL(supabaseUrl).origin : "";
  } catch {
    supabaseOrigin = "";
  }
  const turnstile = "https://challenges.cloudflare.com";
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline' ${turnstile}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self' ${supabaseOrigin} ${turnstile}`.replace(/\s+/g, " ").trim(),
    `frame-src ${turnstile}`,
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}
