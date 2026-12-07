"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { advance } from "./actions";
import { nextActions, type Status } from "@/lib/referral";

export function QueueRefresh() {
  const router = useRouter();
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 15000);
    return () => window.clearInterval(timer);
  }, [router]);
  return null;
}

export function AdvanceButton({ id, current }: { id: string; current: Exclude<Status, "closed"> }) {
  const [error, action, pending] = useActionState(advance, "");
  return <form action={action} className="advance-form">
    <input type="hidden" name="id" value={id} />
    <input type="hidden" name="current" value={current} />
    <button className="primary-button" disabled={pending}>{pending ? "กำลังบันทึก…" : nextActions[current]}</button>
    {error && <p role="alert" className="error-box">{error}</p>}
  </form>;
}
