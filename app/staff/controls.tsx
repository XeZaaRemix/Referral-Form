"use client";

import { useActionState } from "react";
import { advance } from "./actions";
import { nextActions, type Status } from "@/lib/referral";

export function AdvanceButton({ id, current, refresh }: { id: string; current: Exclude<Status, "closed">; refresh: () => void }) {
  const [error, action, pending] = useActionState(async (previous: string, form: FormData) => {
    const result = await advance(previous, form);
    refresh();
    return result;
  }, "");
  return <form action={action} className="advance-form">
    <input type="hidden" name="id" value={id} />
    <input type="hidden" name="current" value={current} />
    <button className="primary-button" disabled={pending}>{pending ? "กำลังบันทึก…" : nextActions[current]}</button>
    {error && <p role="alert" className="error-box">{error}</p>}
  </form>;
}
