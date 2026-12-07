"use client";

import { useActionState, useState } from "react";
import { ArrowRight, CircleCheck, Download, HeartPulse, UserRound, ContactRound } from "lucide-react";
import { clinicalFields, type ClinicalField } from "@/lib/clinical-fields";
import { submitReferral, type SubmissionState } from "./actions";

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
  return <div className="field">
    <label htmlFor={name}>{label}{required && <span className="required"> *</span>}</label>
    {area ? <textarea {...props} rows={4} /> : <input {...props} type={type} min={type === "number" ? 0 : undefined} max={type === "number" ? 130 : undefined} />}
    {(error || hint) && <small id={details} className={error ? "field-error" : undefined}>{error || hint}</small>}
  </div>;
}

export default function ReferralForm() {
  const [pdfStatus, setPdfStatus] = useState<"ready" | "busy" | "error">("ready");
  const [state, action, pending] = useActionState(submitReferral, {});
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
    <button className="primary-button" disabled={pdfStatus === "busy"} onClick={downloadPdf}>
      <Download size={18} /> {pdfStatus === "busy" ? "กำลังสร้าง PDF…" : "ดาวน์โหลดใบส่งต่อ PDF"}
    </button>
    {pdfStatus === "error" && <p className="error-box" role="alert">สร้าง PDF ไม่สำเร็จ กรุณาลองอีกครั้ง</p>}
    <button className="secondary-button" onClick={() => window.location.reload()}>กรอกใบส่งต่อใหม่</button>
  </section>;

  return <form className="card referral-card" action={action}>
    <section className="form-section">
      <div className="section-heading"><span><HeartPulse size={20} /></span><h2>เหตุผลที่ส่งต่อ</h2></div>
      {clinicalField("reason")}
      <div className="field-grid">
        {clinicalField("sender")}
        {clinicalField("referral_date")}
      </div>
      {clinicalField("destination")}
    </section>
    <section className="form-section">
      <div className="section-heading"><span><UserRound size={20} /></span><h2>ข้อมูลผู้ป่วย</h2></div>
      <div className="field-grid">
        <Field name="patient_name" label="ชื่อ–นามสกุลผู้ป่วย" state={state} placeholder="กรอกถ้าทราบ" maxLength={120} />
        <Field name="patient_age" label="อายุโดยประมาณ (ปี)" state={state} type="number" placeholder="กรอกถ้าทราบ" />
        {clinicalField("patient_hn")}
        {clinicalField("patient_sex")}
        <Field name="contact_phone" label="เบอร์โทรติดต่อ" state={state} type="tel" required maxLength={24} />
        <Field name="contact_name" label="ชื่อผู้ติดต่อ" state={state} maxLength={120} />
      </div>
    </section>
    <section className="form-section">
      <div className="section-heading"><span><HeartPulse size={20} /></span><h2>อาการและการนำส่ง</h2></div>
      <Field name="symptoms" label="อาการสำคัญและประวัติ" state={state} area required placeholder="เช่น ล้ม ปวดสะโพกขวา และลุกเดินไม่ได้" maxLength={1500} />
      {clinicalField("drug_allergies")}
      {clinicalField("findings")}
      {clinicalField("diagnosis")}
      {clinicalField("treatment")}
      <div className="field-grid">
        <Field name="incident_at" label="วันและเวลาเกิดเหตุ" state={state} type="datetime-local" hint="เวลาไทย · กรอกถ้าทราบ" />
        <Field name="expected_at" label="วันและเวลาที่คาดว่าจะถึง" state={state} type="datetime-local" hint="เวลาไทย · กรอกถ้าทราบ" />
      </div>
    </section>
    <section className="form-section">
      <div className="section-heading"><span><ContactRound size={20} /></span><h2>แพทย์ผู้ส่ง</h2></div>
      <div className="field-grid">
        {clinicalField("doctor_name")}
        {clinicalField("doctor_license")}
      </div>
    </section>
    <div className="form-bottom">
      {state.error && <p className="error-box" role="alert">{state.error}</p>}
      <small>ข้อมูลนี้ใช้เพื่อประสานงานการรับผู้ป่วย</small>
      <button className="primary-button" disabled={pending}>{pending ? "กำลังส่งข้อมูล…" : "ส่งข้อมูลให้โรงพยาบาล"} <ArrowRight size={18} /></button>
    </div>
  </form>;
}
