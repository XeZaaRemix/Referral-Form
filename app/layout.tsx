import type { Metadata } from "next";
import { Activity, LockKeyhole } from "lucide-react";
import Link from "next/link";
import "@fontsource-variable/noto-sans-thai";
import "./globals.css";
import { contentSecurityPolicy } from "@/lib/csp";
import { FrameGuard } from "./frame-guard";

export const metadata: Metadata = {
  title: "Referral Form | ระบบส่งต่อผู้ป่วย",
  description: "ส่งข้อมูลผู้ป่วยล่วงหน้าให้เจ้าหน้าที่โรงพยาบาล",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="th">
      <head>
        {process.env.NODE_ENV === "production" && <meta httpEquiv="Content-Security-Policy" content={contentSecurityPolicy(process.env.NEXT_PUBLIC_SUPABASE_URL)} />}
        <meta name="referrer" content="no-referrer" />
      </head>
      <body>
        <FrameGuard />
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
