"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { clinicalFields, type ClinicalDetails } from "@/lib/clinical-fields";
import { BellRing, ClipboardList, LogOut, Search } from "lucide-react";
import { bangkokDate, canReject, displayTime, eventLabels, isOpen, statuses, statusLabels, type Status } from "@/lib/referral";
import { browserClient } from "@/lib/supabase";
import { AdvanceButton, RejectForm } from "./controls";

/** Columns staff may list without opening a case. Everything else comes from get_referral, which logs the view. */
type ReferralSummary = {
  id: string;
  reference: string;
  status: Status;
  created_at: string;
  expected_at: string | null;
  patient_name: string | null;
};
type ReferralDetails = ReferralSummary & {
  clinical_details: ClinicalDetails | null;
  patient_age: number | null;
  symptoms: string;
  incident_at: string | null;
  contact_name: string | null;
  contact_phone: string;
  accepted_at: string | null;
  arrived_at: string | null;
  closed_at: string | null;
  rejected_at: string | null;
  reject_reason: string | null;
  events: { action: string; created_at: string; actor_email: string | null }[];
};

const pageSize = 25;
const pollInterval = 15000;
const pageTitle = "คิวรับผู้ป่วย | Referral Form";

type Filters = { q: string; status?: Status; start: string; end: string; page: number };
type Queue = { referrals: ReferralSummary[]; count: number; error: boolean };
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
      const { data: level } = await client!.auth.mfa.getAuthenticatorAssuranceLevel();
      if (!active) return;
      if (level?.currentLevel !== "aal2") {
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
        .select("id, reference, status, created_at, expected_at, patient_name", { count: "estimated" })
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
        referrals: (data ?? []) as ReferralSummary[],
        count: count ?? 0,
        error: Boolean(error),
      });
    }
    void load();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, pollInterval);
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [access, q, status, start, end, page, revision, refresh]);

  const alerts = useNewReferralAlerts(access === "ready", refresh);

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
      <div className="staff-actions">
        {!alerts.enabled && <button className="secondary-button" onClick={alerts.enable}><BellRing size={17} /> เปิดเสียงแจ้งเตือนเคสใหม่</button>}
        <button className="secondary-button" onClick={signOut}><LogOut size={17} /> ออกจากระบบ</button>
      </div>
    </div>
    {alerts.newCount > 0 && <div className="new-alert" role="alert">
      <BellRing size={20} />
      <strong>มีใบส่งต่อใหม่ {alerts.newCount} เคส</strong>
      <button className="secondary-button" onClick={alerts.acknowledge}>รับทราบ</button>
    </div>}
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
      <h2>ใบส่งต่อ <small>{queue.count > 1000 ? "ประมาณ " : ""}{queue.count.toLocaleString("th-TH")} เคส</small></h2>
      {queue.referrals.length === 0 && <p className="card empty-state">ไม่พบเคสตามเงื่อนไข</p>}
      {queue.referrals.map((referral) => <CaseItem key={referral.id} referral={referral} refresh={refresh} />)}
      {(page > 1 || queue.referrals.length === pageSize) && <nav className="pagination" aria-label="หน้ารายการ">
        {page > 1 && <button className="secondary-button" onClick={() => changePage(page - 1)}>ก่อนหน้า</button>}
        <span>หน้า {page}</span>
        {queue.referrals.length === pageSize && <button className="secondary-button" onClick={() => changePage(page + 1)}>ถัดไป</button>}
      </nav>}
    </section>}
  </main>;
}

function CaseItem({ referral, refresh }: { referral: ReferralSummary; refresh: () => void }) {
  const [open, setOpen] = useState(false);
  return <details className="card case" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary>
      <div><strong>{referral.patient_name || "ไม่ทราบชื่อผู้ป่วย"}</strong><small>{referral.reference}</small></div>
      <div className="queue-time"><small>ส่งเมื่อ</small>{displayTime(referral.created_at)}</div>
      <div className="queue-time"><small>คาดว่าจะถึง</small>{displayTime(referral.expected_at)}</div>
      <span className={"status " + referral.status}>{statusLabels[referral.status]}</span>
    </summary>
    {/* Remounts when the status changes, so the details are fetched again. */}
    {open && <CaseDetails key={referral.status} id={referral.id} refresh={refresh} />}
  </details>;
}

function CaseDetails({ id, refresh }: { id: string; refresh: () => void }) {
  const [details, setDetails] = useState<ReferralDetails | null | "error">(null);

  useEffect(() => {
    let active = true;
    browserClient()?.rpc("get_referral", { p_id: id }).then(({ data, error }) => {
      if (active) setDetails(error || !data ? "error" : data as ReferralDetails);
    });
    return () => { active = false; };
  }, [id]);

  if (!details) return <div className="case-body"><p role="status">กำลังโหลดรายละเอียด…</p></div>;
  if (details === "error") return <div className="case-body"><p className="error-box" role="alert">โหลดรายละเอียดไม่สำเร็จ กรุณาปิดแล้วเปิดเคสอีกครั้ง</p></div>;

  const clinical = details.clinical_details;
  return <div className="case-body">
    {details.status === "rejected" && <p className="error-box">ปฏิเสธ/ยกเลิกเมื่อ {displayTime(details.rejected_at)} · เหตุผล: {details.reject_reason}</p>}
    {clinical?.reason && <>
      <h3>เหตุผลที่ส่งต่อ</h3><p className="symptoms">{clinical.reason}</p>
    </>}
    <h3>ประวัติแพ้ยา</h3><p className="symptoms">{clinical?.drug_allergies || "ไม่ได้บันทึก"}</p>
    <h3>อาการสำคัญและประวัติ</h3><p className="symptoms">{details.symptoms}</p>
    <dl className="case-details">
      {clinicalFields.map(({ name, label }) => {
        const value = clinical?.[name];
        if (!value || name === "reason" || name === "drug_allergies") return null;
        return <div key={name}><dt>{label}</dt><dd className="clinical-value">{value}</dd></div>;
      })}
      <div><dt>อายุ</dt><dd>{details.patient_age === null ? "ไม่ระบุ" : details.patient_age + " ปี"}</dd></div>
      <div><dt>เวลาเกิดเหตุ</dt><dd>{displayTime(details.incident_at)}</dd></div>
      <div><dt>ผู้ติดต่อ</dt><dd>{details.contact_name || "ไม่ระบุ"}</dd></div>
      <div><dt>เบอร์ติดต่อ</dt><dd><a href={"tel:" + details.contact_phone.replace(/[^+0-9]/g, "")}>{details.contact_phone}</a></dd></div>
    </dl>
    {details.events.length > 0 && <>
      <h3>ประวัติการดำเนินการ</h3>
      <ol className="case-history">
        {details.events.map((event, index) => <li key={index}>
          <strong>{eventLabels[event.action] ?? event.action}</strong> · {displayTime(event.created_at)}{event.actor_email && <> · {event.actor_email}</>}
        </li>)}
      </ol>
    </>}
    {isOpen(details.status) && <div className="case-actions">
      <AdvanceButton id={details.id} current={details.status} refresh={refresh} />
      {canReject(details.status) && <RejectForm id={details.id} current={details.status} refresh={refresh} />}
    </div>}
  </div>;
}

/**
 * Checks for new pending referrals every 15 seconds, also while the tab is in the background,
 * and alerts with the tab title, a sound and a system notification that names no patient.
 */
function useNewReferralAlerts(ready: boolean, refresh: () => void) {
  const [newCount, setNewCount] = useState(0);
  const [enabled, setEnabled] = useState(false);
  const enabledRef = useRef(false);
  const audio = useRef<AudioContext | null>(null);

  const beep = useCallback(() => {
    const context = audio.current;
    if (!context) return;
    for (const offset of [0, 0.3]) {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.frequency.value = 880;
      gain.gain.setValueAtTime(0.2, context.currentTime + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + offset + 0.25);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(context.currentTime + offset);
      oscillator.stop(context.currentTime + offset + 0.25);
    }
  }, []);

  useEffect(() => {
    const client = browserClient();
    if (!client || !ready) return;
    let active = true;
    let newest: string | null = null;

    async function check() {
      if (newest === null) {
        const { data, error } = await client!.from("referrals").select("created_at").order("created_at", { ascending: false }).limit(1);
        if (!active || error) return;
        newest = data[0]?.created_at ?? "1970-01-01T00:00:00Z";
        return;
      }
      const { data, error } = await client!.from("referrals").select("created_at")
        .eq("status", "pending").gt("created_at", newest).order("created_at", { ascending: false }).limit(50);
      if (!active || error || data.length === 0) return;
      newest = data[0].created_at;
      setNewCount((count) => count + data.length);
      refresh();
      if (enabledRef.current) {
        beep();
        if ("Notification" in window && Notification.permission === "granted" && document.visibilityState !== "visible") {
          new Notification("มีใบส่งต่อใหม่", { body: data.length + " เคสรอรับ", tag: "referral-new" });
        }
      }
    }
    void check();
    const timer = window.setInterval(() => void check(), pollInterval);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [ready, refresh, beep]);

  useEffect(() => {
    document.title = newCount > 0 ? `(${newCount}) ${pageTitle}` : pageTitle;
  }, [newCount]);
  useEffect(() => () => { audio.current?.close(); }, []);

  async function enable() {
    audio.current ??= new AudioContext();
    await audio.current.resume();
    if ("Notification" in window && Notification.permission === "default") await Notification.requestPermission();
    enabledRef.current = true;
    setEnabled(true);
    beep();
  }

  return { newCount, enabled, enable, acknowledge: () => setNewCount(0) };
}
