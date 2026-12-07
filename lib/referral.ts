import { z } from "zod";
import { clinicalFields, type ClinicalField } from "./clinical-fields";

export const statuses = ["pending", "accepted", "arrived", "closed", "rejected"] as const;
export type Status = (typeof statuses)[number];
export type OpenStatus = "pending" | "accepted" | "arrived";
export const statusLabels: Record<Status, string> = {
  pending: "รอรับเคส", accepted: "รับเคสแล้ว", arrived: "ผู้ป่วยมาถึง", closed: "ปิดเคส", rejected: "ปฏิเสธ/ยกเลิก",
};
export const nextActions: Record<OpenStatus, string> = { pending: "รับเคส", accepted: "บันทึกผู้ป่วยมาถึง", arrived: "ปิดเคส" };
export const eventLabels: Record<string, string> = {
  accepted: "รับเคส", arrived: "ผู้ป่วยมาถึง", closed: "ปิดเคส", rejected: "ปฏิเสธ/ยกเลิก",
};

export function isOpen(status: Status): status is OpenStatus {
  return status === "pending" || status === "accepted" || status === "arrived";
}

export function canReject(status: Status) {
  return status === "pending" || status === "accepted";
}

export function bangkokDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const date = new Date(value + ":00+07:00");
  if (Number.isNaN(date.getTime())) return null;
  const local = new Date(date.getTime() + 7 * 3600000);
  return local.toISOString().slice(0, 16) === value ? date.toISOString() : null;
}

const optionalDate = z.string().refine((v) => !v || bangkokDate(v) !== null, "กรุณาระบุวันและเวลาให้ถูกต้อง").transform((v) => v ? bangkokDate(v) : null);
const optionalName = z.string().max(120, "กรอกได้สูงสุด 120 ตัวอักษร").transform((v) => v || null);

const clinicalShape = Object.fromEntries(clinicalFields.map((field) => [
  field.name,
  z.string()
    .min("required" in field ? 1 : 0, "กรุณากรอกข้อมูล")
    .max(field.maxLength, "ข้อมูลยาวเกินกำหนด"),
])) as Record<ClinicalField, z.ZodString>;
clinicalShape.referral_date = clinicalShape.referral_date.refine(
  (value) => bangkokDate(value + "T00:00") !== null,
  "กรุณาระบุวันที่ให้ถูกต้อง",
);

export const referralSchema = z.object({
  ...clinicalShape,
  patient_name: optionalName,
  patient_age: z.string().refine((v) => !v || (/^\d{1,3}$/.test(v) && Number(v) <= 130), "กรุณากรอกอายุระหว่าง 0 ถึง 130 ปี").transform((v) => v ? Number(v) : null),
  symptoms: z.string().min(1, "กรุณาระบุอาการหรือเหตุที่เกิด").max(1500, "กรอกได้สูงสุด 1,500 ตัวอักษร"),
  incident_at: optionalDate,
  expected_at: optionalDate,
  contact_name: optionalName,
  contact_phone: z.string().regex(/^[+0-9(). -]{7,24}$/, "กรุณากรอกเบอร์ติดต่อให้ถูกต้อง").refine((v) => /^\d{7,15}$/.test(v.replace(/\D/g, "")), "กรุณากรอกเบอร์ติดต่อให้ถูกต้อง"),
});

export function displayTime(value: string | null) {
  return value ? new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" }).format(new Date(value)) : "ไม่ระบุ";
}
