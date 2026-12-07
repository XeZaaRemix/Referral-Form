import { ArrowUpRight, ClipboardPlus, PhoneCall } from "lucide-react";
import ReferralForm from "./referral-form";

export default function Home() {
  return (
    <main className="form-shell">
      <div className="referral-hero">
        <div className="referral-hero-copy">
          <h1>ใบส่งต่อผู้ป่วย</h1>
          <p>แจ้งข้อมูลให้สถานพยาบาลปลายทางเตรียมรับผู้ป่วยล่วงหน้า</p>
        </div>
        <div className="referral-hero-mark" aria-hidden="true"><ClipboardPlus size={76} strokeWidth={1.2} /></div>
      </div>
      <aside className="referral-emergency">
        <span className="emergency-icon"><PhoneCall size={20} /></span>
        <div>
          <strong>กรณีฉุกเฉิน โทร 1669 ทันที</strong>
          <p>หากต้องการความช่วยเหลือเร่งด่วน ให้โทรโดยไม่ต้องรอการตอบกลับจากฟอร์ม</p>
        </div>
        <a href="tel:1669" className="emergency-call">โทร 1669 <ArrowUpRight size={16} /></a>
      </aside>
      <ReferralForm />
    </main>
  );
}
