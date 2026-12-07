"use client";

import { useEffect, useState } from "react";

/**
 * GitHub Pages cannot send X-Frame-Options or frame-ancestors, so a page framed by another site
 * is covered up instead (clickjacking protection).
 */
export function FrameGuard() {
  const [framed, setFramed] = useState(false);
  useEffect(() => {
    try {
      setFramed(window.top !== window.self);
    } catch {
      setFramed(true);
    }
  }, []);
  if (!framed) return null;
  return <div className="frame-guard" role="alert">
    หน้านี้เปิดในกรอบของเว็บอื่นไม่ได้ <a href={window.location.href} target="_top" rel="noopener">เปิดหน้าโดยตรง</a>
  </div>;
}
