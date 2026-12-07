import { ClipboardList, LogOut, Search } from "lucide-react";
import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { bangkokDate, displayTime, statuses, statusLabels, type Status } from "@/lib/referral";
import { isConfigured, staffClient } from "@/lib/supabase";
import { filterReferrals, signOut } from "./actions";
import { AdvanceButton, QueueRefresh } from "./controls";

export const dynamic = "force-dynamic";

type Params = Record<string, string | string[] | undefined>;
type Referral = {
  id: string;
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

export default async function Staff({ searchParams }: { searchParams: Promise<Params> }) {
  if (!isConfigured()) redirect("/staff/login");
  const client = await staffClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user) redirect("/staff/login");
  const { data: member, error: membershipError } = await client.from("staff_members").select("user_id").eq("user_id", user.id).maybeSingle();
  if (!member) return <main className="login-shell"><section className="card login-card">
    <h1>{membershipError ? "ตรวจสอบสิทธิ์ไม่สำเร็จ" : "บัญชียังไม่ได้รับสิทธิ์"}</h1>
    <p>กรุณาติดต่อผู้ดูแลระบบโรงพยาบาล</p>
    <form action={signOut}><button className="secondary-button">ออกจากระบบ</button></form>
  </section></main>;

  const params = await searchParams;
  const read = (key: string) => typeof params[key] === "string" ? params[key] : "";
  let q = "";
  try {
    q = decodeURIComponent((await cookies()).get("referral_staff_search")?.value ?? "").slice(0, 120);
  } catch {
    // An invalid cookie is equivalent to an empty search.
  }
  const status = statuses.find((value) => value === read("status"));
  const start = read("from");
  const end = read("to");
  const startTime = bangkokDate(start + "T00:00");
  const endTime = bangkokDate(end + "T23:59");
  const rawPage = Number(read("page"));
  const page = Number.isInteger(rawPage) && rawPage >= 1 && rawPage <= 10000 ? rawPage : 1;
  let query = client.from("referrals")
    .select("id, reference, status, created_at, patient_name, patient_age, symptoms, incident_at, expected_at, contact_name, contact_phone, accepted_at, arrived_at, closed_at", { count: "exact" })
    .order("created_at", { ascending: false }).order("id", { ascending: false })
    .range((page - 1) * pageSize, page * pageSize - 1);
  if (q) {
    const literal = q.replace(/[\\%_*]/g, "\\$&");
    query = query.ilike(/^RF-[0-9a-f]+$/i.test(q) ? "reference" : "patient_name", "%" + literal + "%");
  }
  if (status) query = query.eq("status", status);
  if (startTime) query = query.gte("created_at", startTime);
  if (endTime) query = query.lt("created_at", new Date(Date.parse(endTime) + 60000).toISOString());
  const { data, error, count } = await query;
  const referrals = (data ?? []) as Referral[];

  function pageLink(target: number) {
    const filters = new URLSearchParams();
    for (const key of ["status", "from", "to"]) {
      if (read(key)) filters.set(key, read(key));
    }
    filters.set("page", String(target));
    return "/staff?" + filters;
  }

  return <main className="staff-shell">
    <QueueRefresh />
    <div className="staff-heading">
      <div>
        <span className="intro-icon"><ClipboardList size={26} /></span>
        <h1>คิวรับผู้ป่วย</h1>
        <p>ดูใบส่งต่อใหม่ อัปเดตสถานะ และค้นเคสย้อนหลัง</p>
      </div>
      <form action={signOut}><button className="secondary-button"><LogOut size={17} /> ออกจากระบบ</button></form>
    </div>
    <form className="card filter-bar" action={filterReferrals}>
      <div className="field"><label htmlFor="q">ค้นหาเคส</label><input id="q" name="q" defaultValue={q} maxLength={120} placeholder="เลขอ้างอิงหรือชื่อผู้ป่วย" /></div>
      <div className="field"><label htmlFor="status">สถานะ</label><select id="status" name="status" defaultValue={status ?? ""}><option value="">ทุกสถานะ</option>{statuses.map((value) => <option key={value} value={value}>{statusLabels[value]}</option>)}</select></div>
      <div className="field"><label htmlFor="from">ตั้งแต่วันที่</label><input id="from" name="from" type="date" defaultValue={start} /></div>
      <div className="field"><label htmlFor="to">ถึงวันที่</label><input id="to" name="to" type="date" defaultValue={end} /></div>
      <button className="primary-button"><Search size={17} /> ค้นหา</button>
    </form>
    {error ? <p className="error-box" role="alert">โหลดรายการเคสไม่สำเร็จ กรุณาลองอีกครั้ง</p> :
    <section className="queue">
      <h2>ใบส่งต่อ <small>{count ?? 0} เคส</small></h2>
      {referrals.length === 0 && <p className="card empty-state">ไม่พบเคสตามเงื่อนไข</p>}
      {referrals.map((referral) => <details className="card case" key={referral.id}>
        <summary>
          <div><strong>{referral.patient_name || "ไม่ทราบชื่อผู้ป่วย"}</strong><small>{referral.reference}</small></div>
          <div className="queue-time"><small>ส่งเมื่อ</small>{displayTime(referral.created_at)}</div>
          <div className="queue-time"><small>คาดว่าจะถึง</small>{displayTime(referral.expected_at)}</div>
          <span className={"status " + referral.status}>{statusLabels[referral.status]}</span>
        </summary>
        <div className="case-body">
          <h3>อาการหรือเหตุที่เกิด</h3><p className="symptoms">{referral.symptoms}</p>
          <dl className="case-details">
            <div><dt>อายุ</dt><dd>{referral.patient_age === null ? "ไม่ระบุ" : referral.patient_age + " ปี"}</dd></div>
            <div><dt>เวลาเกิดเหตุ</dt><dd>{displayTime(referral.incident_at)}</dd></div>
            <div><dt>ผู้ติดต่อ</dt><dd>{referral.contact_name || "ไม่ระบุ"}</dd></div>
            <div><dt>เบอร์ติดต่อ</dt><dd><a href={"tel:" + referral.contact_phone.replace(/[^+0-9]/g, "")}>{referral.contact_phone}</a></dd></div>
            {referral.accepted_at && <div><dt>รับเคสเมื่อ</dt><dd>{displayTime(referral.accepted_at)}</dd></div>}
            {referral.arrived_at && <div><dt>มาถึงเมื่อ</dt><dd>{displayTime(referral.arrived_at)}</dd></div>}
            {referral.closed_at && <div><dt>ปิดเคสเมื่อ</dt><dd>{displayTime(referral.closed_at)}</dd></div>}
          </dl>
          {referral.status !== "closed" && <AdvanceButton id={referral.id} current={referral.status} />}
        </div>
      </details>)}
      {(page > 1 || (count ?? 0) > page * pageSize) && <nav className="pagination" aria-label="หน้ารายการ">
        {page > 1 && <Link className="secondary-button" href={pageLink(page - 1)}>ก่อนหน้า</Link>}
        <span>หน้า {page}</span>
        {(count ?? 0) > page * pageSize && <Link className="secondary-button" href={pageLink(page + 1)}>ถัดไป</Link>}
      </nav>}
    </section>}
  </main>;
}
