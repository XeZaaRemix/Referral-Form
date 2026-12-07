"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { isConfigured, staffClient } from "@/lib/supabase";
import { statuses } from "@/lib/referral";

export async function signIn(_: string, form: FormData) {
  if (!isConfigured()) return "ระบบเจ้าหน้าที่ยังไม่เชื่อมต่อ Supabase";
  const email = String(form.get("email") ?? "").trim();
  const password = String(form.get("password") ?? "");
  if (!z.email().max(254).safeParse(email).success || !password || password.length > 1024) return "กรุณาตรวจสอบอีเมลและรหัสผ่าน";
  const client = await staffClient(true);
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error) return "เข้าสู่ระบบไม่สำเร็จ กรุณาตรวจสอบอีเมลและรหัสผ่าน";
  const { data: member } = await client.from("staff_members").select("user_id").eq("user_id", data.user.id).maybeSingle();
  if (!member) {
    await client.auth.signOut({ scope: "local" });
    return "บัญชีนี้ยังไม่ได้รับสิทธิ์สำหรับเจ้าหน้าที่";
  }
  redirect("/staff");
}

const searchCookie = "referral_staff_search";

export async function filterReferrals(form: FormData) {
  if (!isConfigured()) redirect("/staff/login");
  const client = await staffClient(true);
  const { data: { user } } = await client.auth.getUser();
  if (!user) redirect("/staff/login");

  const q = String(form.get("q") ?? "").trim().slice(0, 120);
  const jar = await cookies();
  jar.set(searchCookie, q ? encodeURIComponent(q) : "", {
    httpOnly: true, sameSite: "strict", path: "/staff", maxAge: q ? 900 : 0,
  });

  const filters = new URLSearchParams();
  const status = String(form.get("status") ?? "");
  if (statuses.some((value) => value === status)) filters.set("status", status);
  for (const key of ["from", "to"]) {
    const date = String(form.get(key) ?? "");
    if (/^\d{4}-\d{2}-\d{2}$/.test(date)) filters.set(key, date);
  }
  redirect(filters.size ? "/staff?" + filters : "/staff");
}

export async function signOut() {
  (await cookies()).set(searchCookie, "", { path: "/staff", maxAge: 0 });
  if (isConfigured()) await (await staffClient(true)).auth.signOut({ scope: "local" });
  redirect("/staff/login");
}

export async function advance(_: string, form: FormData) {
  if (!isConfigured()) return "ระบบยังไม่เชื่อมต่อ Supabase";
  const input = z.object({ id: z.uuid(), current: z.enum(statuses) }).safeParse({
    id: form.get("id"), current: form.get("current"),
  });
  if (!input.success || input.data.current === "closed") return "สถานะเคสไม่ถูกต้อง";
  const client = await staffClient(true);
  const { error, data } = await client.rpc("advance_referral", { p_id: input.data.id, p_current: input.data.current });
  if (error) return "อัปเดตสถานะไม่สำเร็จ กรุณาตรวจสอบสิทธิ์และลองอีกครั้ง";
  revalidatePath("/staff");
  return data ? "" : "เคสนี้เปลี่ยนสถานะแล้ว กรุณาโหลดรายการล่าสุด";
}
