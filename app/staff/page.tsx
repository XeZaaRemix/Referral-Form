"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { clinicalFields, type ClinicalDetails } from "@/lib/clinical-fields";
import { ClipboardList, LogOut, Search } from "lucide-react";
import { bangkokDate, displayTime, statuses, statusLabels, type Status } from "@/lib/referral";
import { browserClient } from "@/lib/supabase";
import { AdvanceButton } from "./controls";

type Referral = {
  id: string;
  clinical_details: ClinicalDetails | null;
  reference: string;
  status: Status;
  created_at: string;
  patient_name: string | null;
  patient_age: number | null;
  symptoms: string;
  incident_at: string | null;
  expected_at: string | null;
  contact_name: string | null;
  contact_phone: string;
  accepted_at: string | null;
  arrived_at: string | null;
  closed_at: string | null;
};
const pageSize = 25;

type Filters = { q: string; status?: Status; start: string; end: string; page: number };
type Queue = { referrals: Referral[]; count: number; error: boolean };
const emptyFilters: Filters = { q: "", start: "", end: "", page: 1 };

export default function Staff() {
  const router = useRouter();
  const [access, setAccess] = useState<"checking" | "ready" | "denied" | "error">("checking");
  const [filters, setFilters] = useState(emptyFilters);
  const [queue, setQueue] = useState<Queue | null>(null);
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision((value) => value + 1), []);
  const { q, status, start, end, page } = filters;

  useEffect(() => {
    const client = browserClient();
    if (!client) {
      router.replace("/staff/login/");
      return;
    }

    let active = true;
    async function checkAccess() {
      const { data: { user } } = await client!.auth.getUser();
      if (!active) return;
      if (!user) {
        router.replace("/staff/login/");
        return;
      }
      const { data, error } = await client!.from("staff_members").select("user_id").eq("user_id", user.id).maybeSingle();
      if (active) setAccess(error ? "error" : data ? "ready" : "denied");
    }
    void checkAccess();
    return () => { active = false; };
  }, [router]);

  useEffect(() => {
    const client = browserClient();
    if (!client || access !== "ready") return;

    const controller = new AbortController();
    async function load() {
      const startTime = bangkokDate(start + "T00:00");
      const endTime = bangkokDate(end + "T23:59");
      let query = client!.from("referrals")
        .select("id, reference, status, clinical_details, created_at, patient_name, patient_age, symptoms, incident_at, expected_at, contact_name, contact_phone, accepted_at, arrived_at, closed_at", { count: "exact" })
        .order("created_at", { ascending: false }).order("id", { ascending: false })
        .range((page - 1) * pageSize, page * pageSize - 1);
      if (q) {
        const literal = q.replace(/[\\%_*]/g, "\\$&");
        query = query.ilike(/^RF-[0-9a-f]+$/i.test(q) ? "reference" : "patient_name", "%" + literal + "%");
      }
      if (status) query = query.eq("status", status);
      if (startTime) query = query.gte("created_at", startTime);
      if (endTime) query = query.lt("created_at", new Date(Date.parse(endTime) + 60000).toISOString());
      const { data, error, count } = await query.abortSignal(controller.signal);
      if (!controller.signal.aborted) setQueue({
        referrals: (data ?? []) as Referral[],
        count: count ?? 0,
        error: Boolean(error),
      });
    }
    void load();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, 15000);
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [access, q, status, start, end, page, revision, refresh]);

  async function signOut() {
    setAccess("checking");
    setQueue(null);
    await browserClient()?.auth.signOut({ scope: "local" });
    router.replace("/staff/login/");
  }

  function filterReferrals(form: FormData) {
    setQueue(null);
    setFilters({
      q: String(form.get("q") ?? "").trim().slice(0, 120),
      status: statuses.find((value) => value === form.get("status")),
      start: String(form.get("from") ?? ""),
      end: String(form.get("to") ?? ""),
      page: 1,
    });
    refresh();
  }

  function changePage(target: number) {
    setQueue(null);
    setFilters((current) => ({ ...current, page: target }));
  }

  if (access === "checking") return <main className="login-shell"><p role="status">กำลังตรวจสอบสิทธิ์…</p></main>;
  if (access !== "ready") return <main className="login-shell"><section className="card login-card">
    <h1>{access === "error" ? "ตรวจสอบสิทธิ์ไม่สำเร็จ" : "บัญชียังไม่ได้รับสิทธิ์"}</h1>
    <p>กรุณาติดต่อผู้ดูแลระบบโรงพยาบาล</p>
    <button className="secondary-button" onClick={signOut}>ออกจากระบบ</button>
  </section></main>;

  return <main className="staff-shell">
    <div className="staff-heading">
      <div>
        <span className="intro-icon"><ClipboardList size={26} /></span>
        <h1>คิวรับผู้ป่วย</h1>
        <p>ดูใบส่งต่อใหม่ อัปเดตสถานะ และค้นเคสย้อนหลัง</p>
      </div>
      <button className="secondary-button" onClick={signOut}><LogOut size={17} /> ออกจากระบบ</button>
    </div>
    <form className="card filter-bar" onSubmit={(event) => {
      event.preventDefault();
      filterReferrals(new FormData(event.currentTarget));
    }}>
      <div className="field"><label htmlFor="q">ค้นหาเคส</label><input id="q" name="q" defaultValue={q} maxLength={120} placeholder="เลขอ้างอิงหรือชื่อผู้ป่วย" /></div>
      <div className="field"><label htmlFor="status">สถานะ</label><select id="status" name="status" defaultValue={status ?? ""}><option value="">ทุกสถานะ</option>{statuses.map((value) => <option key={value} value={value}>{statusLabels[value]}</option>)}</select></div>
      <div className="field"><label htmlFor="from">ตั้งแต่วันที่</label><input id="from" name="from" type="date" defaultValue={start} /></div>
      <div className="field"><label htmlFor="to">ถึงวันที่</label><input id="to" name="to" type="date" defaultValue={end} /></div>
      <button className="primary-button"><Search size={17} /> ค้นหา</button>
    </form>
    {!queue ? <p role="status">กำลังโหลดรายการเคส…</p> : queue.error ? <p className="error-box" role="alert">โหลดรายการเคสไม่สำเร็จ กรุณาลองอีกครั้ง</p> :
    <section className="queue">
      <h2>ใบส่งต่อ <small>{queue.count} เคส</small></h2>
      {queue.referrals.length === 0 && <p className="card empty-state">ไม่พบเคสตามเงื่อนไข</p>}
      {queue.referrals.map((referral) => <details className="card case" key={referral.id}>
        <summary>
          <div><strong>{referral.patient_name || "ไม่ทราบชื่อผู้ป่วย"}</strong><small>{referral.reference}</small></div>
          <div className="queue-time"><small>ส่งเมื่อ</small>{displayTime(referral.created_at)}</div>
          <div className="queue-time"><small>คาดว่าจะถึง</small>{displayTime(referral.expected_at)}</div>
          <span className={"status " + referral.status}>{statusLabels[referral.status]}</span>
        </summary>
        <div className="case-body">
          {referral.clinical_details?.reason && <>
            <h3>เหตุผลที่ส่งต่อ</h3><p className="symptoms">{referral.clinical_details.reason}</p>
          </>}
          <h3>ประวัติแพ้ยา</h3><p className="symptoms">{referral.clinical_details?.drug_allergies || "ไม่ได้บันทึก"}</p>
          <h3>อาการสำคัญและประวัติ</h3><p className="symptoms">{referral.symptoms}</p>
          <dl className="case-details">
            {clinicalFields.map(({ name, label }) => {
              const value = referral.clinical_details?.[name];
              if (!value || name === "reason" || name === "drug_allergies") return null;
              return <div key={name}><dt>{label}</dt><dd className="clinical-value">{value}</dd></div>;
            })}
            <div><dt>อายุ</dt><dd>{referral.patient_age === null ? "ไม่ระบุ" : referral.patient_age + " ปี"}</dd></div>
            <div><dt>เวลาเกิดเหตุ</dt><dd>{displayTime(referral.incident_at)}</dd></div>
            <div><dt>ผู้ติดต่อ</dt><dd>{referral.contact_name || "ไม่ระบุ"}</dd></div>
            <div><dt>เบอร์ติดต่อ</dt><dd><a href={"tel:" + referral.contact_phone.replace(/[^+0-9]/g, "")}>{referral.contact_phone}</a></dd></div>
            {referral.accepted_at && <div><dt>รับเคสเมื่อ</dt><dd>{displayTime(referral.accepted_at)}</dd></div>}
            {referral.arrived_at && <div><dt>มาถึงเมื่อ</dt><dd>{displayTime(referral.arrived_at)}</dd></div>}
            {referral.closed_at && <div><dt>ปิดเคสเมื่อ</dt><dd>{displayTime(referral.closed_at)}</dd></div>}
          </dl>
          {referral.status !== "closed" && <AdvanceButton id={referral.id} current={referral.status} refresh={refresh} />}
        </div>
      </details>)}
      {(page > 1 || queue.count > page * pageSize) && <nav className="pagination" aria-label="หน้ารายการ">
        {page > 1 && <button className="secondary-button" onClick={() => changePage(page - 1)}>ก่อนหน้า</button>}
        <span>หน้า {page}</span>
        {queue.count > page * pageSize && <button className="secondary-button" onClick={() => changePage(page + 1)}>ถัดไป</button>}
      </nav>}
    </section>}
  </main>;
}
