"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { browserClient } from "@/lib/supabase";
import { nextMfaStep, resumeSignIn, signIn, verifyMfa, type MfaStep } from "../actions";

type Step = { kind: "password" } | MfaStep;

export default function LoginForm() {
  const router = useRouter();
  const [step, setStep] = useState<Step>({ kind: "password" });

  // A session that signed in with a password but has not finished MFA continues at the MFA step.
  useEffect(() => {
    let active = true;
    resumeSignIn().then(async (state) => {
      if (!active) return;
      if (state === "done") router.replace("/staff/");
      else if (state === "mfa") setStep(await nextMfaStep());
    });
    return () => { active = false; };
  }, [router]);

  useEffect(() => {
    if (step.kind === "done") router.replace("/staff/");
  }, [step, router]);

  const [message, passwordAction, pending] = useActionState(async (_: string, form: FormData) => {
    const error = await signIn(form);
    if (!error) setStep(await nextMfaStep());
    return error;
  }, "");

  async function cancel() {
    await browserClient()?.auth.signOut({ scope: "local" });
    setStep({ kind: "password" });
  }

  if (step.kind === "verify" || step.kind === "enroll") return <MfaForm step={step} onDone={() => setStep({ kind: "done" })} onCancel={cancel} />;
  if (step.kind === "error") return <div className="login-form">
    <p role="alert" className="error-box">{step.message}</p>
    <button className="secondary-button" onClick={cancel}>กลับไปหน้าเข้าสู่ระบบ</button>
  </div>;
  if (step.kind === "done") return <p role="status">กำลังเข้าสู่ระบบ…</p>;

  return <form className="login-form" action={passwordAction}>
    <div className="field"><label htmlFor="email">อีเมลเจ้าหน้าที่</label><input id="email" name="email" type="email" autoComplete="username" required placeholder="staff@hospital.example" /></div>
    <div className="field"><label htmlFor="password">รหัสผ่าน</label><input id="password" name="password" type="password" autoComplete="current-password" required /></div>
    {message && <p role="alert" className="error-box">{message}</p>}
    <button className="primary-button" disabled={pending}>{pending ? "กำลังเข้าสู่ระบบ…" : "เข้าสู่ระบบ"} <ArrowRight size={18} /></button>
  </form>;
}

function MfaForm({ step, onDone, onCancel }: {
  step: Extract<MfaStep, { kind: "verify" | "enroll" }>;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [message, action, pending] = useActionState(async (_: string, form: FormData) => {
    const error = await verifyMfa(step.factorId, form);
    if (!error) onDone();
    return error;
  }, "");

  return <form className="login-form" action={action}>
    <h2 className="mfa-heading"><ShieldCheck size={20} /> ยืนยันตัวตนขั้นที่สอง</h2>
    {step.kind === "enroll" ? <>
      <p>บัญชีนี้ต้องใช้แอปยืนยันตัวตน (เช่น Google Authenticator หรือ Microsoft Authenticator) สแกน QR code ด้านล่าง แล้วกรอกรหัส 6 หลักที่แอปแสดง</p>
      {/* eslint-disable-next-line @next/next/no-img-element -- QR code is an SVG data URL from Supabase Auth */}
      <img className="mfa-qr" src={step.qrCode} alt="QR code สำหรับตั้งค่าแอปยืนยันตัวตน" width={180} height={180} />
      <details className="mfa-secret"><summary>สแกนไม่ได้? กรอกรหัสตั้งค่าเอง</summary><code>{step.secret}</code></details>
    </> : <p>กรอกรหัส 6 หลักจากแอปยืนยันตัวตนของคุณ</p>}
    <div className="field">
      <label htmlFor="code">รหัสยืนยัน</label>
      <input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} required autoFocus />
    </div>
    {message && <p role="alert" className="error-box">{message}</p>}
    <button className="primary-button" disabled={pending}>{pending ? "กำลังตรวจสอบ…" : "ยืนยัน"} <ArrowRight size={18} /></button>
    <button type="button" className="secondary-button" onClick={onCancel}>ยกเลิกและออกจากระบบ</button>
  </form>;
}
