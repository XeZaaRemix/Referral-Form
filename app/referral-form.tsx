"use client";

import { useActionState, useRef, useState } from "react";
import { ArrowRight, CircleCheck, ClipboardPlus, Download, HeartPulse, ListChecks, LockKeyhole, Stethoscope, UserRound } from "lucide-react";
import { clinicalFields, type ClinicalField } from "@/lib/clinical-fields";
import { submitReferral, type SubmissionState } from "./actions";
import { Turnstile, turnstileSiteKey } from "./turnstile";

const privacyNoticeUrl = process.env.NEXT_PUBLIC_PRIVACY_NOTICE_URL ?? "";

const sections = [
  { id: "transfer", label: "ข้อมูลการส่งต่อ", icon: ClipboardPlus },
  { id: "patient", label: "ข้อมูลผู้ป่วย", icon: UserRound },
  { id: "clinical", label: "ข้อมูลทางคลินิก", icon: HeartPulse },
  { id: "doctor", label: "แพทย์ผู้ส่ง", icon: Stethoscope },
];

type FieldName = keyof NonNullable<SubmissionState["values"]>;

function Field({ name, label, state, type = "text", placeholder, required, area, hint, maxLength }: {
  name: FieldName;
  label: string;
  state: SubmissionState;
  type?: string;
  placeholder?: string;
  required?: boolean;
  area?: boolean;
  hint?: string;
  maxLength?: number;
}) {
  const error = state.fields?.[name];
  const details = error || hint ? name + "-details" : undefined;
  const props = { id: name, name, required, placeholder, maxLength, "aria-invalid": Boolean(error), "aria-describedby": details, defaultValue: state.values?.[name] };
  return <div className={name === "drug_allergies" ? "field allergy-field" : "field"}>
    <label htmlFor={name}>{label}{required && <span className="required"> *</span>}</label>
    {area ? <textarea {...props} rows={4} /> : <input {...props} type={type} min={type === "number" ? 0 : undefined} max={type === "number" ? 130 : undefined} />}
    {(error || hint) && <small id={details} className={error ? "field-error" : undefined}>{error || hint}</small>}
  </div>;
}

export default function ReferralForm() {
  const [pdfStatus, setPdfStatus] = useState<"ready" | "busy" | "error">("ready");
  const clientKey = useRef<string | null>(null);
  const [state, action, pending] = useActionState((previous: SubmissionState, form: FormData) => {
    clientKey.current ??= crypto.randomUUID();
    return submitReferral(previous, form, clientKey.current);
  }, {});
  async function downloadPdf() {
    if (!state.reference || !state.values) return;
    setPdfStatus("busy");
    try {
      const { saveReferralPdf } = await import("./referral-pdf");
      await saveReferralPdf(state.reference, state.values);
      setPdfStatus("ready");
    } catch {
      setPdfStatus("error");
    }
  }

  function clinicalField(name: ClinicalField) {
    const field = clinicalFields.find((item) => item.name === name)!;
    return <Field key={name} {...field} state={state} />;
  }

  if (state.reference) return <section className="card confirmation" role="status">
    <span className="intro-icon"><CircleCheck size={29} /></span>
    <h2>ส่งข้อมูลแล้ว</h2>
    <p>ระบบได้รับข้อมูลแล้วและกำลังรอเจ้าหน้าที่รับเคส</p>
    <div className="reference"><small>เลขอ้างอิงสำหรับติดต่อโรงพยาบาล</small><strong>{state.reference}</strong></div>
    <div className="confirmation-actions">
      <button className="primary-button" disabled={pdfStatus === "busy"} onClick={downloadPdf}>
        <Download size={18} /> {pdfStatus === "busy" ? "กำลังสร้าง PDF…" : "ดาวน์โหลดใบส่งต่อ PDF"}
      </button>
      <button className="secondary-button" onClick={() => window.location.reload()}>กรอกใบส่งต่อใหม่</button>
    </div>
    {pdfStatus === "error" && <p className="error-box" role="alert">สร้าง PDF ไม่สำเร็จ กรุณาลองอีกครั้ง</p>}
  </section>;

  return <div className="referral-layout">
    <nav className="referral-nav card" aria-label="ไปยังส่วนต่าง ๆ ของแบบฟอร์ม">
      <h2><ListChecks size={19} /> ส่วนต่าง ๆ ของใบส่งต่อ</h2>
      <ul>
        {sections.map(({ id, label, icon: Icon }) => (
          <li key={id}><a href={"#" + id}><Icon size={17} /> {label}</a></li>
        ))}
      </ul>
      <p><span className="required" aria-hidden="true">*</span> ช่องที่ต้องกรอก</p>
    </nav>
    <form className="referral-card" action={action}>
      <section className="card form-section" id="transfer" aria-labelledby="transfer-heading">
        <div className="section-heading"><span><ClipboardPlus size={22} /></span><h2 id="transfer-heading">ข้อมูลการส่งต่อ</h2></div>
        {clinicalField("reason")}
        <div className="field-grid">
          {clinicalField("sender")}
          {clinicalField("referral_date")}
        </div>
        {clinicalField("destination")}
      </section>
      <section className="card form-section" id="patient" aria-labelledby="patient-heading">
        <div className="section-heading"><span><UserRound size={22} /></span><h2 id="patient-heading">ข้อมูลผู้ป่วย</h2></div>
        <div className="field-grid">
          <Field name="patient_name" label="ชื่อ–นามสกุลผู้ป่วย" state={state} placeholder="กรอกถ้าทราบ" maxLength={120} />
          <Field name="patient_age" label="อายุโดยประมาณ (ปี)" state={state} type="number" placeholder="กรอกถ้าทราบ" />
          {clinicalField("patient_hn")}
          {clinicalField("patient_sex")}
          <Field name="contact_phone" label="เบอร์โทรติดต่อ" state={state} type="tel" required maxLength={24} />
          <Field name="contact_name" label="ชื่อผู้ติดต่อ" state={state} maxLength={120} />
        </div>
      </section>
      <section className="card form-section" id="clinical" aria-labelledby="clinical-heading">
        <div className="section-heading"><span><HeartPulse size={22} /></span><h2 id="clinical-heading">ข้อมูลทางคลินิก</h2></div>
        <Field name="symptoms" label="อาการสำคัญและประวัติ" state={state} area required placeholder="เช่น ล้ม ปวดสะโพกขวา และลุกเดินไม่ได้" maxLength={1500} />
        {clinicalField("drug_allergies")}
        <div className="field-grid">
          {clinicalField("findings")}
          {clinicalField("diagnosis")}
        </div>
        {clinicalField("treatment")}
        <div className="field-grid">
          <Field name="incident_at" label="วันและเวลาเกิดเหตุ" state={state} type="datetime-local" hint="เวลาไทย · กรอกถ้าทราบ" />
          <Field name="expected_at" label="วันและเวลาที่คาดว่าจะถึง" state={state} type="datetime-local" hint="เวลาไทย · กรอกถ้าทราบ" />
        </div>
      </section>
      <section className="card form-section" id="doctor" aria-labelledby="doctor-heading">
        <div className="section-heading"><span><Stethoscope size={22} /></span><h2 id="doctor-heading">แพทย์ผู้ส่ง</h2></div>
        <div className="field-grid">
          {clinicalField("doctor_name")}
          {clinicalField("doctor_license")}
        </div>
      </section>
      <div className="card form-bottom">
        <p className="form-privacy">
          <LockKeyhole size={16} />
          <span>
            โรงพยาบาลปลายทางใช้ข้อมูลนี้เพื่อเตรียมรับและดูแลผู้ป่วยเท่านั้น เฉพาะเจ้าหน้าที่ที่ได้รับสิทธิ์จึงเปิดดูได้ และทุกการเปิดดูมีการบันทึกไว้
            {privacyNoticeUrl && <> <a href={privacyNoticeUrl} target="_blank" rel="noopener noreferrer">อ่านประกาศความเป็นส่วนตัว</a></>}
          </span>
        </p>
        {turnstileSiteKey ? <Turnstile resetKey={state.attempt ?? 0} /> : <p className="error-box" role="alert">ระบบยังไม่เปิดรับข้อมูล กรุณาติดต่อโรงพยาบาลโดยตรง</p>}
        {state.error && <p className="error-box" role="alert">{state.error}</p>}
        <button className="primary-button" disabled={pending || !turnstileSiteKey}>{pending ? "กำลังส่งข้อมูล…" : "ส่งข้อมูลให้โรงพยาบาล"} <ArrowRight size={18} /></button>
      </div>
    </form>
  </div>;
}
