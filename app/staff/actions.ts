import { z } from "zod";
import { browserClient } from "@/lib/supabase";
import { statuses } from "@/lib/referral";

export async function signIn(_: string, form: FormData) {
  const client = browserClient();
  if (!client) return "ระบบเจ้าหน้าที่ยังไม่เชื่อมต่อ Supabase";
  const email = String(form.get("email") ?? "").trim();
  const password = String(form.get("password") ?? "");
  if (!z.email().max(254).safeParse(email).success || !password || password.length > 1024) return "กรุณาตรวจสอบอีเมลและรหัสผ่าน";
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error) return "เข้าสู่ระบบไม่สำเร็จ กรุณาตรวจสอบอีเมลและรหัสผ่าน";
  const { data: member } = await client.from("staff_members").select("user_id").eq("user_id", data.user.id).maybeSingle();
  if (!member) {
    await client.auth.signOut({ scope: "local" });
    return "บัญชีนี้ยังไม่ได้รับสิทธิ์สำหรับเจ้าหน้าที่";
  }
  return "";
}

export async function advance(_: string, form: FormData) {
  const client = browserClient();
  if (!client) return "ระบบยังไม่เชื่อมต่อ Supabase";
  const input = z.object({ id: z.uuid(), current: z.enum(statuses) }).safeParse({
    id: form.get("id"), current: form.get("current"),
  });
  if (!input.success || input.data.current === "closed") return "สถานะเคสไม่ถูกต้อง";
  const { error, data } = await client.rpc("advance_referral", { p_id: input.data.id, p_current: input.data.current });
  if (error) return "อัปเดตสถานะไม่สำเร็จ กรุณาตรวจสอบสิทธิ์และลองอีกครั้ง";
  return data ? "" : "เคสนี้เปลี่ยนสถานะแล้ว กรุณาโหลดรายการล่าสุด";
}
