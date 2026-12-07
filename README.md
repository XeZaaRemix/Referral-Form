# Referral Form

เว็บส่งต่อผู้ป่วยสำหรับโรงพยาบาลเดียว ผู้นำส่งกรอกแบบฟอร์มได้ที่ `/` แล้วได้รับเลขอ้างอิงและไฟล์ PDF ส่วนเจ้าหน้าที่เข้าสู่ระบบที่ `/staff/login` ด้วยรหัสผ่านและแอปยืนยันตัวตน เพื่อรับเคส บันทึกว่าผู้ป่วยมาถึง ปิดเคส ปฏิเสธหรือยกเลิกเคส และค้นย้อนหลังได้จาก `/staff`

## โครงสร้างและความปลอดภัย

```
ผู้ส่ง ── Turnstile ──▶ Edge Function submit-referral ──▶ submit_verified_referral() ──▶ Postgres
เจ้าหน้าที่ (รหัสผ่าน + MFA) ──▶ รายการเคส (เฉพาะคอลัมน์สรุป) / get_referral() / advance_referral() / reject_referral()
```

- **การส่งใบส่งต่อ** ส่งผ่าน Edge Function เท่านั้น ฟังก์ชันจะตรวจ Cloudflare Turnstile ก่อน แล้วจำกัดการส่งตามเครือข่ายของผู้ส่งไว้ที่ 5 ครั้งต่อนาทีและ 50 ครั้งต่อวัน (IPv6 นับรวมทั้ง /64) ตาราง rate limit เก็บเฉพาะค่า HMAC ของที่อยู่ IP ไม่เก็บที่อยู่จริง เบราว์เซอร์เรียกฟังก์ชันในฐานข้อมูลโดยตรงไม่ได้แล้ว
- **กันส่งซ้ำ:** ฟอร์มแต่ละใบมี `client_key` ประจำ หากเน็ตหลุดแล้วผู้ส่งกดส่งอีกครั้ง ระบบจะคืนเลขอ้างอิงเดิมแทนการสร้างใบใหม่
- **เจ้าหน้าที่ต้องใช้ MFA (TOTP):** ทั้ง RLS และฟังก์ชันในฐานข้อมูลตรวจว่า JWT เป็นระดับ `aal2` บัญชีที่ผ่านแค่รหัสผ่านจึงเห็นได้เพียงว่าตนเองเป็นเจ้าหน้าที่หรือไม่ ยังเปิดดูเคสไม่ได้
- **บันทึกการเปิดดู:** หน้ารายการอ่านได้เฉพาะเลขอ้างอิง สถานะ เวลา และชื่อผู้ป่วย ส่วนรายละเอียดทางคลินิกต้องเปิดผ่าน `get_referral()` ซึ่งบันทึกว่าใครเปิดเคสใดลง `referral_events` (นับครั้งเดียวต่อคนต่อเคสในทุก 10 นาที)
- **Audit trail:** การรับเคส ผู้ป่วยมาถึง ปิดเคส และปฏิเสธเคส ถูกบันทึกว่าใครทำเมื่อไร และแสดงเป็นประวัติในรายละเอียดของเคส
- **สถานะ "ปฏิเสธ/ยกเลิก"** ใช้กับเคสที่ยังไม่มาถึง และต้องระบุเหตุผลทุกครั้ง เคสที่ผู้ป่วยมาถึงแล้วให้ปิดเคสแทน
- **แจ้งเตือนเคสใหม่:** หน้าคิวตรวจหาเคสใหม่ทุก 15 วินาที รวมถึงตอนที่แท็บอยู่เบื้องหลัง แสดงจำนวนเคสใหม่บนชื่อแท็บ และเมื่อกด **เปิดเสียงแจ้งเตือนเคสใหม่** จะมีเสียงและการแจ้งเตือนของระบบที่ไม่แสดงชื่อผู้ป่วย หน้าคิวต้องเปิดค้างไว้จึงจะได้รับแจ้งเตือน
- **เว็บ:** ตั้ง Content-Security-Policy ผ่าน `<meta>` ให้ส่งข้อมูลออกได้เฉพาะไปยัง Supabase ของโปรเจกต์และ Turnstile, ไม่ส่ง referrer และหากหน้าเว็บถูกเปิดในกรอบของเว็บอื่นจะถูกปิดบังทั้งหน้า
- **PDF** ใช้ฟอนต์ Noto Sans Thai ที่มาพร้อมเว็บ จึงแสดงภาษาไทยได้ถูกต้องบน Android และ Linux

ข้อจำกัดที่ยังมี: GitHub Pages ตั้ง HTTP headers ไม่ได้ CSP จึงยังต้องอนุญาต inline script ของ Next.js, ชื่อผู้ป่วยในหน้ารายการเปิดดูได้โดยไม่ถูกบันทึกเป็นการเปิดเคส และ PDF สร้างเป็นภาพ จึงค้นหาข้อความในไฟล์ไม่ได้

## ติดตั้งใหม่

1. **Turnstile:** ใน Cloudflare Dashboard → Turnstile สร้าง widget แล้วใส่ hostname ของเว็บ (เช่น `<user>.github.io` และ `localhost` สำหรับทดสอบ) คัดลอก Site key และ Secret key ไว้
2. **ฐานข้อมูล:** เปิด **SQL Editor** ของ Supabase แล้วรันไฟล์ใน `supabase/migrations` ตามลำดับชื่อไฟล์ ทีละไฟล์
3. **Edge Function:** ใช้ [Supabase CLI](https://supabase.com/docs/guides/cli) ที่ link กับโปรเจกต์แล้ว

   ```sh
   supabase secrets set TURNSTILE_SECRET_KEY=<Secret key> ALLOWED_ORIGINS=https://<user>.github.io
   supabase functions deploy submit-referral --no-verify-jwt
   ```

   `ALLOWED_ORIGINS` คือ origin ของเว็บที่อนุญาตให้ส่งข้อมูล (ไม่ต้องใส่ path) ถ้ามีหลายค่าให้คั่นด้วยจุลภาค ต้องใช้ `--no-verify-jwt` เพราะผู้ส่งไม่ได้ล็อกอิน การป้องกันจึงใช้ Turnstile แทน
4. **บัญชีเจ้าหน้าที่:** ใน **Authentication** ปิดการสมัครบัญชีเอง และตรวจว่าเปิด MFA แบบ TOTP อยู่ (ค่าเริ่มต้นเปิดไว้แล้ว) สร้างบัญชีจากหน้า **Users** โดยใช้บัญชีที่ยืนยันอีเมลแล้ว แล้วให้สิทธิ์ด้วยคำสั่งนี้

   ```sql
   insert into public.staff_members (user_id) values ('<UUID จาก Authentication>');
   ```

   ครั้งแรกที่เข้าสู่ระบบ เจ้าหน้าที่จะต้องสแกน QR code ด้วยแอปยืนยันตัวตน เช่น Google Authenticator หรือ Microsoft Authenticator หากถอนสิทธิ์ ให้ลบแถวของบัญชีออกจาก `staff_members` หากเจ้าหน้าที่ทำโทรศัพท์หาย ให้ลบแอปยืนยันตัวตนเดิมด้วยคำสั่งด้านล่าง แล้วให้ตั้งค่าใหม่ในการเข้าสู่ระบบครั้งถัดไป

   ```sql
   delete from auth.mfa_factors where user_id = '<UUID>';
   ```

5. **ทดสอบในเครื่อง:** คัดลอก `.env.example` เป็น `.env.local` แล้วใส่ Project URL, Publishable key และ Site key ของ Turnstile ถ้าจะทดสอบโดยไม่ใช้ widget จริง ให้ใช้ test key ของ Cloudflare คือ Site key `1x00000000000000000000AA` และ Secret `1x0000000000000000000000000000000AA` (ใช้กับ Edge Function ของโปรเจกต์ทดสอบเท่านั้น)

## อัปเกรดจากรุ่นก่อน

ลำดับสำคัญ เพราะ migration `20261207030100_security_hardening.sql` จะลบช่องทางส่งข้อมูลแบบเดิม

1. ทำข้อ 1 และข้อ 3 ของการติดตั้งใหม่ (Turnstile และ Edge Function)
2. ตั้ง `NEXT_PUBLIC_TURNSTILE_SITE_KEY` ใน GitHub (ดูหัวข้อด้านล่าง)
3. รัน `20261207030000_rejected_status.sql` แล้วตามด้วย `20261207030100_security_hardening.sql` ใน SQL Editor โดยรันแยกกันทีละไฟล์
4. push ขึ้น `main` ทันทีเพื่อเผยแพร่เว็บรุ่นใหม่ ระหว่างข้อ 3 กับข้อ 4 เว็บรุ่นเดิมจะส่งข้อมูลไม่ได้
5. แจ้งเจ้าหน้าที่ว่าการเข้าสู่ระบบครั้งถัดไปจะต้องตั้งค่าแอปยืนยันตัวตน

## เปิดเว็บผ่าน GitHub Pages

ใน GitHub ตั้ง **Settings → Pages → Source** เป็น **GitHub Actions** แล้วเพิ่มค่าเหล่านี้ใน **Settings → Secrets and variables → Actions → Variables**

| ตัวแปร | ค่า |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable key หรือ anon key (ห้ามใช้ secret key) |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Site key ของ Turnstile |
| `NEXT_PUBLIC_PRIVACY_NOTICE_URL` | ลิงก์ประกาศความเป็นส่วนตัวของโรงพยาบาล (ไม่บังคับ) |

เมื่อ push ไปที่ `main` หรือรัน workflow **Deploy GitHub Pages** เอง ระบบจะทดสอบ สร้าง และเผยแพร่ไฟล์ static ให้

## ระยะเวลาเก็บข้อมูลและการตรวจสอบย้อนหลัง

ก่อนใช้กับข้อมูลผู้ป่วยจริง โรงพยาบาลต้องกำหนดประกาศความเป็นส่วนตัว ผู้รับผิดชอบข้อมูล ระยะเวลาเก็บข้อมูล และตรวจข้อกำหนดของผู้ให้บริการกับที่ตั้งของข้อมูลให้เรียบร้อย ในช่วงพัฒนาให้ใช้ข้อมูลสมมติเท่านั้น

ฟังก์ชัน `private.purge_referrals(<ระยะเวลา>)` ลบเคสที่ปิดหรือปฏิเสธแล้วซึ่งเก่ากว่าระยะเวลาที่กำหนด (ต่ำสุด 30 วัน) ส่วนบันทึกใน `referral_events` จะยังอยู่โดยเหลือเพียงเลขอ้างอิง ระบบไม่ได้ตั้งระยะเวลาไว้ให้ เพราะโรงพยาบาลต้องเป็นผู้กำหนดเอง เมื่อกำหนดแล้วตั้งให้ทำงานอัตโนมัติได้ด้วย pg_cron (เปิดใช้ใน **Database → Extensions**) เช่น

```sql
select cron.schedule('purge-referrals', '30 3 * * *', $$select private.purge_referrals(interval '<จำนวน> days')$$);
```

ดูว่าใครทำอะไรกับเคสไหนได้จาก SQL Editor

```sql
select e.created_at, e.action, e.reference, u.email
from public.referral_events e left join auth.users u on u.id = e.actor
order by e.created_at desc limit 200;
```

## พัฒนาและทดสอบ

ใช้ Node.js 20.9 ขึ้นไป (ทดสอบด้วย Node.js 24)

```sh
npm ci
npm run dev
npm test
npm run typecheck
npm run build
```

ทดสอบ migration และสิทธิ์ในฐานข้อมูลกับ Postgres ว่าง ๆ ที่ใช้ทดสอบเท่านั้น สคริปต์จะติดตั้ง schema `auth` จำลองและใส่ข้อมูลทดสอบ จึงห้ามชี้ไปที่โปรเจกต์ Supabase

```sh
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/postgres supabase/tests/run.sh
```

CI รันทั้งสองชุดทดสอบทุกครั้งที่ push และเมื่อมี pull request
