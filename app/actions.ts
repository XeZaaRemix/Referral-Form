"use server";

import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import { headers } from "next/headers";
import { referralSchema } from "@/lib/referral";
import { submissionClient } from "@/lib/supabase";

type Field = keyof typeof referralSchema.shape;
export type SubmissionState = {
  reference?: string;
  error?: string;
  fields?: Partial<Record<Field, string>>;
  values?: Partial<Record<Field, string>>;
};

export async function submitReferral(_: SubmissionState, form: FormData): Promise<SubmissionState> {
  const values = Object.fromEntries(Object.keys(referralSchema.shape).map((key) => [key, String(form.get(key) ?? "").trim().slice(0, 1501)])) as Record<Field, string>;
  const parsed = referralSchema.safeParse(values);
  if (!parsed.success) {
    const errors = parsed.error.flatten().fieldErrors;
    return { error: "กรุณาตรวจสอบข้อมูลในฟอร์ม", values, fields: Object.fromEntries(Object.entries(errors).map(([key, messages]) => [key, messages[0]])) };
  }

  const client = submissionClient();
  if (!client) return { values, error: "ระบบยังไม่เปิดรับข้อมูล กรุณาติดต่อโรงพยาบาลโดยตรง" };
  const header = process.env.REFERRAL_CLIENT_IP_HEADER;
  const address = header ? (await headers()).get(header)?.trim() : undefined;
  const bucket = address && isIP(address)
    ? createHmac("sha256", process.env.SUPABASE_SECRET_KEY!).update("referral-rate:" + address).digest("hex")
    : "shared";
  const { data, error } = await client.rpc("submit_referral", { p_bucket: bucket, ...Object.fromEntries(Object.entries(parsed.data).map(([key, value]) => ["p_" + key, value])) });
  if (error) return { values, error: "ส่งข้อมูลไม่สำเร็จ กรุณาลองอีกครั้งหรือติดต่อโรงพยาบาลโดยตรง" };
  if (!data) return { values, error: "มีการส่งข้อมูลหลายครั้ง กรุณารอสักครู่แล้วลองอีกครั้ง" };
  return { reference: data };
}
