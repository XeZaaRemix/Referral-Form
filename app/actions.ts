import { FunctionsFetchError, FunctionsHttpError } from "@supabase/supabase-js";
import { clinicalFields } from "@/lib/clinical-fields";
import { referralSchema } from "@/lib/referral";
import { browserClient } from "@/lib/supabase";

type Field = keyof typeof referralSchema.shape;
export type SubmissionState = {
  reference?: string;
  error?: string;
  fields?: Partial<Record<Field, string>>;
  values?: Partial<Record<Field, string>>;
  /** Increases after every attempt that reached the server, so the form can reset its one-time CAPTCHA. */
  attempt?: number;
};

const errorMessages: Record<string, string> = {
  rate_limited: "มีการส่งข้อมูลหลายครั้งในเวลาสั้น ๆ กรุณารอสักครู่แล้วลองอีกครั้ง",
  captcha: "ยืนยันว่าไม่ใช่โปรแกรมอัตโนมัติไม่สำเร็จ กรุณาทำเครื่องหมายยืนยันอีกครั้ง",
  invalid: "ข้อมูลบางช่องไม่ถูกต้อง กรุณาตรวจสอบแล้วลองอีกครั้ง",
};
const genericError = "ส่งข้อมูลไม่สำเร็จ กรุณาลองอีกครั้งหรือติดต่อโรงพยาบาลโดยตรง";

/**
 * Sends the form through the submit-referral Edge Function.
 * `clientKey` stays the same across retries of one form, so a retry after a lost response
 * returns the original reference instead of creating a second referral.
 */
export async function submitReferral(previous: SubmissionState, form: FormData, clientKey: string): Promise<SubmissionState> {
  const attempt = (previous.attempt ?? 0) + 1;
  const values = Object.fromEntries(Object.keys(referralSchema.shape).map((key) => [key, String(form.get(key) ?? "").trim().slice(0, 1501)])) as Record<Field, string>;
  const parsed = referralSchema.safeParse(values);
  if (!parsed.success) {
    const errors = parsed.error.flatten().fieldErrors;
    return { error: "กรุณาตรวจสอบข้อมูลในฟอร์ม", values, attempt: previous.attempt, fields: Object.fromEntries(Object.entries(errors).map(([key, messages]) => [key, messages[0]])) };
  }

  const token = String(form.get("turnstile_token") ?? "");
  if (!token) return { values, attempt: previous.attempt, error: "กรุณารอให้ระบบยืนยันว่าไม่ใช่โปรแกรมอัตโนมัติเสร็จก่อนกดส่ง" };

  const client = browserClient();
  if (!client) return { values, error: "ระบบยังไม่เปิดรับข้อมูล กรุณาติดต่อโรงพยาบาลโดยตรง" };
  const patient = parsed.data;
  const { data, error } = await client.functions.invoke<{ reference?: string }>("submit-referral", {
    body: {
      client_key: clientKey,
      turnstile_token: token,
      patient_name: patient.patient_name,
      patient_age: patient.patient_age,
      symptoms: patient.symptoms,
      incident_at: patient.incident_at,
      expected_at: patient.expected_at,
      contact_name: patient.contact_name,
      contact_phone: patient.contact_phone,
      clinical: Object.fromEntries(clinicalFields.map(({ name }) => [name, patient[name]])),
    },
  });

  if (error) {
    if (error instanceof FunctionsHttpError) {
      let code = "";
      try {
        code = String((await error.context.json())?.error ?? "");
      } catch {
        // not JSON: use the generic message
      }
      return { values, attempt, error: errorMessages[code] ?? genericError };
    }
    if (error instanceof FunctionsFetchError) {
      return { values, attempt, error: "เชื่อมต่อระบบไม่ได้ กรุณาตรวจสอบอินเทอร์เน็ตแล้วกดส่งอีกครั้ง หากข้อมูลถูกส่งไปแล้ว ระบบจะไม่สร้างใบส่งต่อซ้ำ" };
    }
    return { values, attempt, error: genericError };
  }
  if (!data?.reference) return { values, attempt, error: genericError };
  return { reference: data.reference, values, attempt };
}
