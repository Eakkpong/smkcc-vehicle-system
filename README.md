# ระบบขอใช้รถราชการและควบคุมยานพาหนะ — วิทยาลัยชุมชนสมุทรสาคร (SMKCC Vehicle System)

ระบบบริหารจัดการการขอใช้รถราชการ อนุมัติ และควบคุมยานพาหนะ (Phase 1 MVP) พัฒนาด้วย **Next.js (App Router, TypeScript Strict)**, **PostgreSQL + Drizzle ORM**, **Google Workspace OAuth (`@smkcc.ac.th`)**, **LINE OA Fleet Group Dispatch** และ **Docker / Coolify**

## ความสามารถหลักใน Phase 1 (MVP)
- **Strict 2-Vehicle Fleet:** จำกัดเฉพาะรถราชการ 2 คันของวิทยาลัย (รถตู้ 1 คัน + รถกระบะ 1 คัน) ด้วย Unique Constraint ในระดับฐานข้อมูล
- **Append-only & No Hard Deletes:** ป้องกันการแก้ไข/ลบใน `audit_logs` และ `approval_events` ด้วย PostgreSQL Trigger ใช้สถานะ `VOID`, `CANCELLED`, `SUPERSEDED` พร้อมเหตุผล
- **Google Workspace Auth + RBAC + Step-up Re-auth:** จำกัดโดเมน `@smkcc.ac.th` (รองรับ Allowlist อีเมลเฉพาะบทบาท `DRIVER`) และบังคับยืนยันตัวตนซ้ำ (Step-up Re-auth / OTP) ก่อนกดอนุมัติทุกครั้ง
- **Booking & Conflict Blocker:** บล็อกการขอใช้รถย้อนหลัง (ยกเว้น `EMERGENCY_RETROACTIVE` พร้อมเหตุผลและหลักฐาน) และบล็อกช่วงเวลาชนกันอัตโนมัติ (ยกเว้น `FLEET_CONTROLLER` กด `OVERRIDE` พร้อมเหตุผล)
- **LINE Group Job Dispatch + Driver Mobile Flow:**
  1. เมื่อผู้อำนวยการอนุมัติ (`APPROVED`) ระบบส่งการ์ดใบงาน (LINE Flex Message) เข้าไลน์กลุ่มยานพาหนะ (`LINE_FLEET_GROUP_ID`) พร้อมปุ่ม Deep Link เปิดหน้า `/trips/[requestId]`
  2. พนักงานขับรถกด **"รับทราบใบงาน"** (`DRIVER_ACKNOWLEDGED`)
  3. พนักงานขับรถกรอก **เลขไมล์ก่อนออกเดินทาง** + ถ่ายรูปหน้าปัด (`IN_USE`)
  4. เมื่อกลับมาถึงวิทยาลัย กรอก **เลขไมล์ขากลับ** + ถ่ายรูปหน้าปัด (`COMPLETED`) → ระบบคำนวณระยะทางจริง (`actual_distance_km`) และส่วนต่าง (`variance_pct`) อัตโนมัติ
- **Official Annex Forms 3 & 4 (PDF + SHA-256 + QR):** สร้างจากฐานข้อมูลกลางชุดเดียว มีลายน้ำ `DRAFT` ก่อนอนุมัติ, `QR Code + SHA-256` เมื่ออนุมัติ และลายน้ำ `VOID` เมื่อโมฆะ พร้อมหน้าตรวจสอบสาธารณะ `/verify/[code]`
- **Financial Separation:** หน้าบันทึกค่าน้ำมันและอัตราสิ้นเปลือง (`บาท/กม.`) ระบุชัดเจนว่าใช้เพื่อการตรวจสอบและเปรียบเทียบเท่านั้น ไม่มีสิทธิ์อนุมัติเบิกจ่าย

## การเริ่มใช้งานบนเครื่อง (Local Development)

1. คัดลอกไฟล์ตั้งค่าแวดล้อม:
   ```bash
   cp .env.example .env
   ```
2. สตาร์ต PostgreSQL (หรือใช้ Docker):
   ```bash
   docker compose up -d postgres
   ```
3. รัน Migration และ Seed ข้อมูลตั้งต้น (รถ 2 คัน + บัญชีทดสอบ 6 บทบาท + Route Catalog):
   ```bash
   npm run db:migrate
   npm run db:seed
   ```
4. รันระบบพัฒนา:
   ```bash
   npm run dev
   ```
   เปิด `http://localhost:3000/login` เพื่อใช้ตัวสลับบทบาททดสอบ (แสดงเฉพาะโหมด Development) หรือเชื่อมต่อ Google OAuth จริง

## การ Deploy บน `smkcc-server` ผ่าน Coolify / Docker Compose
1. ตั้งค่า Environment Variables ตาม `.env.example` (ตั้ง `NODE_ENV=production`, `ENABLE_DEV_AUTH=false`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `LINE_CHANNEL_ACCESS_TOKEN`, `LINE_FLEET_GROUP_ID`)
2. Deploy ด้วย `docker-compose.yml` ซึ่งรวม:
   - `app` (Next.js standalone + `/api/health`)
   - `postgres` (PostgreSQL 16 + Persistent Volume)
   - `pg-backup` (สำรองฐานข้อมูลอัตโนมัติทุก 24 ชม. เก็บย้อนหลัง 30 วัน)
3. รัน Migration + Seed ครั้งแรกใน Container `app`:
   ```bash
   npm run db:migrate && npm run db:seed
   ```
4. (แนะนำ) วางฟอนต์ `THSarabunNew.ttf` ไว้ที่ `public/fonts/THSarabunNew.ttf` เพื่อให้ PDF แบบ 3 และ แบบ 4 แสดงฟอนต์ราชการไทยบน Linux Container ได้สมบูรณ์
