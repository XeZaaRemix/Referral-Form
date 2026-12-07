"use client";

import { useActionState } from "react";
import { ArrowRight } from "lucide-react";
import { signIn } from "../actions";

export default function LoginForm() {
  const [message, action, pending] = useActionState(signIn, "");
  return <form className="login-form" action={action}>
    <div className="field"><label htmlFor="email">อีเมลเจ้าหน้าที่</label><input id="email" name="email" type="email" autoComplete="username" required placeholder="staff@hospital.example" /></div>
    <div className="field"><label htmlFor="password">รหัสผ่าน</label><input id="password" name="password" type="password" autoComplete="current-password" required /></div>
    {message && <p role="alert" className="error-box">{message}</p>}
    <button className="primary-button" disabled={pending}>{pending ? "กำลังเข้าสู่ระบบ…" : "เข้าสู่ระบบ"} <ArrowRight size={18} /></button>
  </form>;
}
