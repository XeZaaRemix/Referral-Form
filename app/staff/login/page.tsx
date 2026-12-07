import { LockKeyhole } from "lucide-react";
import LoginForm from "./login-form";

export default function Login() {
  return <main className="login-shell">
    <section className="card login-card">
      <span className="intro-icon"><LockKeyhole size={27} /></span>
      <h1>เข้าสู่ระบบเจ้าหน้าที่</h1>
      <p>เข้าสู่ระบบเพื่อดูคิวรับผู้ป่วยและค้นประวัติเคส</p>
      <LoginForm />
    </section>
  </main>;
}
