import { ClipboardPlus, PhoneCall } from "lucide-react";
import ReferralForm from "./referral-form";

export default function Home() {
  return (
    <main className="form-shell">
      <div className="intro">
        <span className="intro-icon"><ClipboardPlus size={28} /></span>
        <h1>ใบส่งต่อผู้ป่วย</h1>
        <p>สำหรับญาติหรือผู้นำส่ง กรอกข้อมูลให้เจ้าหน้าที่โรงพยาบาลเตรียมรับผู้ป่วยล่วงหน้า</p>
      </div>
      <aside className="emergency">
        <PhoneCall size={21} />
        <div><strong>หากเป็นเหตุฉุกเฉิน โทร <a href="tel:1669">1669</a> ทันที</strong>
        <p>หากต้องการความช่วยเหลือเร่งด่วน ให้โทรทันทีโดยไม่ต้องรอการตอบกลับจากฟอร์ม</p></div>
      </aside>
      <ReferralForm />
    </main>
  );
}
