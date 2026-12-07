import { describe, expect, it } from "vitest";
import { clientNetwork, corsHeaders, isInvalidDataError, parseSubmission, rateLimitBucket } from "../supabase/functions/submit-referral/lib";

const body = {
  client_key: "10000000-0000-4000-8000-000000000001",
  turnstile_token: "token",
  patient_name: null,
  patient_age: 40,
  symptoms: "ล้ม",
  incident_at: null,
  expected_at: "2026-12-07T07:30:00.000Z",
  contact_name: null,
  contact_phone: "0812345678",
  clinical: { sender: "x" },
};

describe("parseSubmission", () => {
  it("accepts a well-formed body", () => {
    expect(parseSubmission(body)).toEqual(body);
  });
  it("rejects missing or mistyped fields", () => {
    expect(parseSubmission(null)).toBeNull();
    expect(parseSubmission([])).toBeNull();
    expect(parseSubmission({ ...body, client_key: "nope" })).toBeNull();
    expect(parseSubmission({ ...body, turnstile_token: "" })).toBeNull();
    expect(parseSubmission({ ...body, patient_age: 1.5 })).toBeNull();
    expect(parseSubmission({ ...body, patient_age: "40" })).toBeNull();
    expect(parseSubmission({ ...body, expected_at: "2026-12-07" })).toBeNull();
    expect(parseSubmission({ ...body, symptoms: undefined })).toBeNull();
    expect(parseSubmission({ ...body, clinical: { sender: 1 } })).toBeNull();
    expect(parseSubmission({ ...body, clinical: { sender: "x".repeat(1501) } })).toBeNull();
  });
});

describe("clientNetwork", () => {
  const headers = (value: string) => new Headers({ "x-forwarded-for": value });
  it("uses the first forwarded address", () => {
    expect(clientNetwork(headers("203.0.113.7, 10.0.0.1"))).toBe("203.0.113.7");
  });
  it("groups IPv6 addresses by /64", () => {
    expect(clientNetwork(headers("2001:db8:1:2:aaaa::1"))).toBe("2001:0db8:0001:0002::/64");
    expect(clientNetwork(headers("2001:db8:1:2:bbbb::9"))).toBe("2001:0db8:0001:0002::/64");
  });
  it("ignores values that are not addresses", () => {
    expect(clientNetwork(headers("999.1.1.1"))).toBeNull();
    expect(clientNetwork(headers("hello"))).toBeNull();
    expect(clientNetwork(new Headers())).toBeNull();
  });
});

describe("rateLimitBucket", () => {
  it("is stable, keyed and never contains the address", async () => {
    const first = await rateLimitBucket("203.0.113.7", "secret");
    expect(first).toMatch(/^ip:[0-9a-f]{32}$/);
    expect(await rateLimitBucket("203.0.113.7", "secret")).toBe(first);
    expect(await rateLimitBucket("203.0.113.7", "other")).not.toBe(first);
    expect(first).not.toContain("203");
  });
});

describe("corsHeaders and errors", () => {
  it("only echoes allowed origins", () => {
    expect(corsHeaders("https://evil.example", ["https://good.example"])["Access-Control-Allow-Origin"]).toBe("https://good.example");
    expect(corsHeaders("https://good.example", ["https://good.example"])["Access-Control-Allow-Origin"]).toBe("https://good.example");
    expect(corsHeaders("https://any.example", [])["Access-Control-Allow-Origin"]).toBe("*");
  });
  it("classifies data errors", () => {
    expect(isInvalidDataError("23514")).toBe(true);
    expect(isInvalidDataError("42501")).toBe(false);
    expect(isInvalidDataError(undefined)).toBe(false);
  });
});
