import type { Metadata } from "next";
import { Activity, LockKeyhole } from "lucide-react";
import Link from "next/link";
import "@fontsource-variable/noto-sans-thai";
import "./globals.css";

export const metadata: Metadata = {
  title: "Referral Form | ระบบส่งต่อผู้ป่วย",
  description: "ส่งข้อมูลผู้ป่วยล่วงหน้าให้เจ้าหน้าที่โรงพยาบาล",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="th">
      <body>
        <header className="site-header">
          <div className="header-inner">
            <Link href="/" className="brand">
              <span className="brand-icon"><Activity size={23} /></span>
              <span><strong>Referral Form</strong><small>ระบบส่งต่อผู้ป่วย</small></span>
            </Link>
            <Link href="/staff" className="staff-link"><LockKeyhole size={16} /> สำหรับเจ้าหน้าที่</Link>
          </div>
        </header>
        {children}
        <footer className="site-footer"><Activity size={16} /> Referral Form <span>·</span> ระบบส่งต่อผู้ป่วย</footer>
      </body>
    </html>
  );
}
