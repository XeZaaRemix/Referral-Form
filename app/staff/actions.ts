import { z } from "zod";
import { browserClient } from "@/lib/supabase";
import { canReject, isOpen, statuses } from "@/lib/referral";

export type MfaStep =
  | { kind: "done" }
  | { kind: "verify"; factorId: string }
  | { kind: "enroll"; factorId: string; qrCode: string; secret: string }
  | { kind: "error"; message: string };

const notConnected = "ระบบเจ้าหน้าที่ยังไม่เชื่อมต่อ Supabase";

/** Password step. Returns an error message, or "" when the account is a staff member. */
export async function signIn(form: FormData) {
  const client = browserClient();
  if (!client) return notConnected;
  const email = String(form.get("email") ?? "").trim();
  const password = String(form.get("password") ?? "");
  if (!z.email().max(254).safeParse(email).success || !password || password.length > 1024) return "กรุณาตรวจสอบอีเมลและรหัสผ่าน";
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error) return "เข้าสู่ระบบไม่สำเร็จ กรุณาตรวจสอบอีเมลและรหัสผ่าน";
  return checkMembership(data.user.id);
}

async function checkMembership(userId: string) {
  const client = browserClient()!;
  const { data: member, error } = await client.from("staff_members").select("user_id").eq("user_id", userId).maybeSingle();
  if (error) return "ตรวจสอบสิทธิ์ไม่สำเร็จ กรุณาลองอีกครั้ง";
  if (!member) {
    await client.auth.signOut({ scope: "local" });
    return "บัญชีนี้ยังไม่ได้รับสิทธิ์สำหรับเจ้าหน้าที่";
  }
  return "";
}

/** For a page load with a session that has not finished MFA yet. */
export async function resumeSignIn(): Promise<"none" | "mfa" | "done"> {
  const client = browserClient();
  if (!client) return "none";
  const { data: { user } } = await client.auth.getUser();
  if (!user || await checkMembership(user.id)) return "none";
  const { data } = await client.auth.mfa.getAuthenticatorAssuranceLevel();
  return data?.currentLevel === "aal2" ? "done" : "mfa";
}

/** Decides the second step: verify an existing authenticator app, or set one up. */
export async function nextMfaStep(): Promise<MfaStep> {
  const client = browserClient();
  if (!client) return { kind: "error", message: notConnected };
  const { data: level, error: levelError } = await client.auth.mfa.getAuthenticatorAssuranceLevel();
  if (levelError) return { kind: "error", message: "ตรวจสอบการยืนยันตัวตนไม่สำเร็จ กรุณาลองอีกครั้ง" };
  if (level.currentLevel === "aal2") return { kind: "done" };

  const { data: factors, error: listError } = await client.auth.mfa.listFactors();
  if (listError) return { kind: "error", message: "ตรวจสอบการยืนยันตัวตนไม่สำเร็จ กรุณาลองอีกครั้ง" };
  const verified = factors.totp[0];
  if (verified) return { kind: "verify", factorId: verified.id };

  // An earlier setup that was never finished blocks a new one.
  for (const factor of factors.all.filter((item) => item.status === "unverified")) {
    await client.auth.mfa.unenroll({ factorId: factor.id });
  }
  const { data, error } = await client.auth.mfa.enroll({ factorType: "totp", friendlyName: "Referral Form" });
  if (error) return { kind: "error", message: "เริ่มตั้งค่าแอปยืนยันตัวตนไม่สำเร็จ กรุณาติดต่อผู้ดูแลระบบ" };
  return { kind: "enroll", factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret };
}

export async function verifyMfa(factorId: string, form: FormData) {
  const client = browserClient();
  if (!client) return notConnected;
  const code = String(form.get("code") ?? "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) return "กรุณากรอกรหัส 6 หลักจากแอปยืนยันตัวตน";
  const { error } = await client.auth.mfa.challengeAndVerify({ factorId, code });
  return error ? "รหัสไม่ถูกต้องหรือหมดอายุ กรุณาลองรหัสใหม่" : "";
}

export async function advance(_: string, form: FormData) {
  const client = browserClient();
  if (!client) return "ระบบยังไม่เชื่อมต่อ Supabase";
  const input = z.object({ id: z.uuid(), current: z.enum(statuses) }).safeParse({
    id: form.get("id"), current: form.get("current"),
  });
  if (!input.success || !isOpen(input.data.current)) return "สถานะเคสไม่ถูกต้อง";
  const { error, data } = await client.rpc("advance_referral", { p_id: input.data.id, p_current: input.data.current });
  if (error) return "อัปเดตสถานะไม่สำเร็จ กรุณาตรวจสอบสิทธิ์และลองอีกครั้ง";
  return data ? "" : "เคสนี้เปลี่ยนสถานะแล้ว กรุณาโหลดรายการล่าสุด";
}

export async function reject(_: string, form: FormData) {
  const client = browserClient();
  if (!client) return "ระบบยังไม่เชื่อมต่อ Supabase";
  const input = z.object({
    id: z.uuid(),
    current: z.enum(statuses),
    reason: z.string().trim().min(1).max(500),
  }).safeParse({ id: form.get("id"), current: form.get("current"), reason: form.get("reason") });
  if (!input.success) return "กรุณาระบุเหตุผล (ไม่เกิน 500 ตัวอักษร)";
  if (!canReject(input.data.current)) return "เคสที่ผู้ป่วยมาถึงแล้วให้ปิดเคสแทน";
  const { error, data } = await client.rpc("reject_referral", {
    p_id: input.data.id, p_current: input.data.current, p_reason: input.data.reason,
  });
  if (error) return "บันทึกไม่สำเร็จ กรุณาตรวจสอบสิทธิ์และลองอีกครั้ง";
  return data ? "" : "เคสนี้เปลี่ยนสถานะแล้ว กรุณาโหลดรายการล่าสุด";
}
