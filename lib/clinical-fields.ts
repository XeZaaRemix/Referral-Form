export const clinicalFields = [
  { name: "sender", label: "ผู้ส่ง / หน่วยงานต้นทาง", maxLength: 180, required: true },
  { name: "referral_date", label: "วันที่ส่งต่อ", type: "date", maxLength: 10, required: true },
  { name: "destination", label: "สถานพยาบาลหรือแพทย์ปลายทาง", maxLength: 180, required: true },
  { name: "patient_hn", label: "HN", maxLength: 60 },
  { name: "patient_sex", label: "เพศ", maxLength: 60 },
  { name: "reason", label: "เหตุผลที่ส่งต่อ", maxLength: 1500, area: true, required: true },
  { name: "findings", label: "ผลตรวจร่างกายและผลตรวจที่มี", maxLength: 1500, area: true },
  { name: "diagnosis", label: "การวินิจฉัยเบื้องต้น", maxLength: 1500, area: true },
  { name: "treatment", label: "การรักษาที่ให้ไปแล้ว", maxLength: 1500, area: true },
  { name: "drug_allergies", label: "ประวัติแพ้ยา", maxLength: 1500, area: true, required: true,
    hint: "ระบุชื่อยาและอาการที่แพ้ หากไม่แพ้ให้เขียน “ไม่มี” หรือ “ปฏิเสธการแพ้” หากยังไม่ได้สอบถามให้ระบุ “ยังไม่ได้สอบถาม”" },
  { name: "doctor_name", label: "ลงชื่อแพทย์ผู้ส่ง", maxLength: 120, required: true },
  { name: "doctor_license", label: "เลขที่ใบประกอบวิชาชีพเวชกรรม", maxLength: 60, required: true },
] as const;

export type ClinicalField = (typeof clinicalFields)[number]["name"];
export type ClinicalDetails = Partial<Record<ClinicalField, string>>;
