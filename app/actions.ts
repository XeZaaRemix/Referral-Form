import { clinicalFields } from "@/lib/clinical-fields";
import { referralSchema } from "@/lib/referral";
import { browserClient } from "@/lib/supabase";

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

  const client = browserClient();
  if (!client) return { values, error: "ระบบยังไม่เปิดรับข้อมูล กรุณาติดต่อโรงพยาบาลโดยตรง" };
  const patient = parsed.data;
  const clinical = Object.fromEntries(clinicalFields.map(({ name }) => [name, patient[name]]));
  const { patient_name, patient_age, symptoms, incident_at, expected_at, contact_name, contact_phone } = patient;
  const { data, error } = await client.rpc("submit_clinical_referral", {
    p_patient_name: patient_name,
    p_patient_age: patient_age,
    p_symptoms: symptoms,
    p_incident_at: incident_at,
    p_expected_at: expected_at,
    p_contact_name: contact_name,
    p_contact_phone: contact_phone,
    p_clinical: clinical,
  });
  if (error) return { values, error: "ส่งข้อมูลไม่สำเร็จ กรุณาลองอีกครั้งหรือติดต่อโรงพยาบาลโดยตรง" };
  if (!data) return { values, error: "มีการส่งข้อมูลหลายครั้ง กรุณารอสักครู่แล้วลองอีกครั้ง" };
  return { reference: data, values };
}
