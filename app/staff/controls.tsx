"use client";

import { useActionState } from "react";
import { advance, reject } from "./actions";
import { nextActions, type OpenStatus, type Status } from "@/lib/referral";

export function AdvanceButton({ id, current, refresh }: { id: string; current: OpenStatus; refresh: () => void }) {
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

export function RejectForm({ id, current, refresh }: { id: string; current: Status; refresh: () => void }) {
  const [error, action, pending] = useActionState(async (previous: string, form: FormData) => {
    if (!window.confirm("ยืนยันการปฏิเสธหรือยกเลิกเคสนี้? เปลี่ยนกลับไม่ได้")) return previous;
    const result = await reject(previous, form);
    refresh();
    return result;
  }, "");
  return <details className="reject-form">
    <summary>ปฏิเสธหรือยกเลิกเคส</summary>
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="current" value={current} />
      <div className="field">
        <label htmlFor={"reason-" + id}>เหตุผล</label>
        <textarea id={"reason-" + id} name="reason" rows={2} maxLength={500} required placeholder="เช่น ข้อมูลซ้ำ ส่งผิดโรงพยาบาล หรือผู้ส่งยกเลิก" />
      </div>
      <button className="danger-button" disabled={pending}>{pending ? "กำลังบันทึก…" : "ยืนยันปฏิเสธเคส"}</button>
      {error && <p role="alert" className="error-box">{error}</p>}
    </form>
  </details>;
}
