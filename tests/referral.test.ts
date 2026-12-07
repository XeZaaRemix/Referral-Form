import { describe, expect, it } from "vitest";
import { bangkokDate, canReject, isOpen, referralSchema } from "@/lib/referral";

const valid = {
  sender: "รพ.สต. ทดสอบ", referral_date: "2026-12-07", destination: "โรงพยาบาลทดสอบ",
  patient_hn: "", patient_sex: "", reason: "ต้องการแพทย์เฉพาะทาง", findings: "", diagnosis: "", treatment: "",
  drug_allergies: "ไม่มี", doctor_name: "นพ.ทดสอบ", doctor_license: "ว.12345",
  patient_name: "", patient_age: "", symptoms: "ล้ม", incident_at: "", expected_at: "2026-12-07T14:30",
  contact_name: "", contact_phone: "081-234-5678",
};

describe("bangkokDate", () => {
  it("converts Thai local time to UTC", () => {
    expect(bangkokDate("2026-12-07T14:30")).toBe("2026-12-07T07:30:00.000Z");
  });
  it("rejects impossible or malformed dates", () => {
    expect(bangkokDate("2026-02-30T10:00")).toBeNull();
    expect(bangkokDate("2026-12-07 14:30")).toBeNull();
    expect(bangkokDate("")).toBeNull();
  });
});

describe("referralSchema", () => {
  it("accepts a complete referral", () => {
    const parsed = referralSchema.parse(valid);
    expect(parsed.patient_name).toBeNull();
    expect(parsed.patient_age).toBeNull();
    expect(parsed.expected_at).toBe("2026-12-07T07:30:00.000Z");
  });
  it("requires the fields the database requires", () => {
    for (const field of ["sender", "destination", "reason", "drug_allergies", "doctor_name", "doctor_license", "symptoms"] as const) {
      expect(referralSchema.safeParse({ ...valid, [field]: "" }).success, field).toBe(false);
    }
  });
  it("checks age and phone", () => {
    expect(referralSchema.safeParse({ ...valid, patient_age: "131" }).success).toBe(false);
    expect(referralSchema.safeParse({ ...valid, patient_age: "1.5" }).success).toBe(false);
    expect(referralSchema.safeParse({ ...valid, contact_phone: "12345" }).success).toBe(false);
    expect(referralSchema.safeParse({ ...valid, contact_phone: "+66 81 234 5678" }).success).toBe(true);
  });
  it("checks the referral date", () => {
    expect(referralSchema.safeParse({ ...valid, referral_date: "2026-02-30" }).success).toBe(false);
  });
});

describe("status helpers", () => {
  it("knows which cases can still change", () => {
    expect(isOpen("pending")).toBe(true);
    expect(isOpen("closed")).toBe(false);
    expect(isOpen("rejected")).toBe(false);
    expect(canReject("accepted")).toBe(true);
    expect(canReject("arrived")).toBe(false);
  });
});
