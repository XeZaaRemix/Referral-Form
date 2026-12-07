# Referral Form

เว็บส่งต่อผู้ป่วยสำหรับโรงพยาบาลเดียว ผู้นำส่งกรอกแบบฟอร์มได้ที่ `/` และรับเลขอ้างอิง เจ้าหน้าที่เข้าสู่ระบบที่ `/staff/login` เพื่อรับเคส บันทึกการมาถึง ปิดเคส และค้นย้อนหลังจาก `/staff` หน้าคิวรีเฟรชทุก 15 วินาทีเมื่อเปิดอยู่

## ตั้งค่าด้วย Supabase

1. สร้าง Supabase project สำหรับพัฒนา เปิด **SQL Editor** และรันไฟล์ migration ใน `supabase/migrations` บนฐานข้อมูลใหม่
2. ใน **Authentication** ปิดการสมัครบัญชีเอง แล้วสร้างบัญชีทดสอบจากหน้า **Users** โดยใช้บัญชีที่ยืนยันอีเมลแล้ว คัดลอก UUID ของบัญชี
3. ให้สิทธิ์บัญชีผ่าน SQL Editor โดยแทนค่า UUID ในตัวอย่าง

   ```sql
   insert into public.staff_members (user_id) values ('<UUID จาก Authentication>');
   ```

   หากต้องถอนสิทธิ์ ให้ลบแถวของบัญชีนั้นออกจาก `staff_members` การรับเคสบันทึก UUID ของเจ้าหน้าที่และเวลาที่รับไว้ใน `referrals`
4. คัดลอก `.env.example` เป็น `.env.local` แล้วใส่ Project URL, Publishable key และ Secret key จากการตั้งค่า API Keys ของโปรเจกต์ เก็บ Secret key ในตัวแปรฝั่งเซิร์ฟเวอร์เท่านั้น สำหรับ Supabase แบบ local ใช้ anon key เป็น Publishable key และ service_role key เป็น Secret key ได้

## รันแอป

ใช้ Node.js 20.9 ขึ้นไป (ทดสอบด้วย Node.js 24)

```sh
npm ci
npm run dev
```

เปิดพอร์ต 3000 เมื่อรันอยู่ในเครื่อง ทดสอบโดยส่งเคสสมมติที่หน้าหลัก แล้วเข้าสู่ระบบเจ้าหน้าที่เพื่อรับเคส บันทึกว่าผู้ป่วยมาถึง ปิดเคส และค้นด้วยเลขอ้างอิงหรือชื่อผู้ป่วย

```sh
npm run build
npm run typecheck
```

## เปิดเว็บให้คนอื่นเข้าใช้

นำเข้า GitHub repository นี้ใน Vercel เลือก Next.js และใช้ Node.js 24 ตั้ง `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` และ `SUPABASE_SECRET_KEY` ใน Environment Variables ของ Vercel ตามค่าโปรเจกต์ Supabase ที่ตั้งไว้ข้างต้น แล้วกด Deploy

ส่งลิงก์ HTTPS ที่ Vercel ให้มาเพื่อเปิดแบบฟอร์มที่ `/` ส่วนเจ้าหน้าที่เข้า `/staff/login` ด้วยบัญชีที่ได้รับสิทธิ์ หลังเชื่อม repository แล้ว การ push ไปที่ `main` จะสั่ง deploy อัตโนมัติผ่าน Vercel และ GitHub Actions จะตรวจ build กับ TypeScript โดยไม่ต้องใช้คีย์ Supabase

## การรับข้อมูลสาธารณะ

การบันทึกเคสทำผ่าน Next.js ฝั่งเซิร์ฟเวอร์ ฐานข้อมูลจำกัดจำนวนการส่งไว้ที่ 30 ครั้งต่อนาทีร่วมกันโดยค่าเริ่มต้น หากโฮสต์มี reverse proxy ที่เขียนทับ header ด้วย IP ที่ตรวจสอบแล้ว ให้ระบุชื่อ header ใน `REFERRAL_CLIENT_IP_HEADER` เพื่อใช้เพดาน 5 ครั้งต่อนาทีต่อ IP เปิดใช้เฉพาะเมื่อผู้ส่งภายนอกปลอม header นั้นไม่ได้

ก่อนใช้ข้อมูลผู้ป่วยจริง ให้โรงพยาบาลกำหนดข้อความแจ้งความเป็นส่วนตัว ผู้รับผิดชอบ ระยะเวลาเก็บและลบข้อมูล รวมถึงข้อกำหนดของผู้ให้บริการและที่ตั้งข้อมูล ใช้ HTTPS และหลีกเลี่ยงการบันทึก cookies และ request bodies เพราะอาจมีข้อมูลผู้ป่วย ในช่วงพัฒนาให้ใช้ข้อมูลสมมติเท่านั้น
