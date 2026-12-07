import { describe, expect, it } from "vitest";
import { contentSecurityPolicy } from "@/lib/csp";

describe("contentSecurityPolicy", () => {
  it("allows only the Supabase project and Turnstile to receive data", () => {
    const policy = contentSecurityPolicy("https://abc.supabase.co/");
    expect(policy).toContain("connect-src 'self' https://abc.supabase.co https://challenges.cloudflare.com");
    expect(policy).toContain("object-src 'none'");
  });
  it("survives a missing or broken URL", () => {
    expect(contentSecurityPolicy(undefined)).toContain("connect-src 'self' https://challenges.cloudflare.com");
    expect(contentSecurityPolicy("not a url")).toContain("connect-src 'self' https://challenges.cloudflare.com");
  });
});
