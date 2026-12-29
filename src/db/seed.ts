try {
  process.loadEnvFile();
} catch {
  // .env optional in container environments
}

import { db, pool } from "./index";
import { users, vehicles, routeCatalog } from "./schema";

async function seed() {
  console.log("Seeding SMKCC Vehicle System initial data...");

  // 1. Seed default staff accounts across all roles (@smkcc.ac.th)
  const seedUsers = [
    {
      email: "requester@smkcc.ac.th",
      fullName: "นายสมชาย ใจดี (ผู้ขอใช้รถ)",
      position: "นักวิชาการศึกษา",
      department: "งานวิชาการ",
      role: "REQUESTER" as const,
      approverLevel: null,
    },
    {
      email: "driver@smkcc.ac.th",
      fullName: "นายวิชัย ขับปลอดภัย (พนักงานขับรถ)",
      position: "พนักงานขับรถยนต์",
      department: "งานอาคารสถานที่และยานพาหนะ",
      role: "DRIVER" as const,
      approverLevel: null,
    },
    {
      email: "fleet@smkcc.ac.th",
      fullName: "นางสาวสุภาพร คุมรถ (ผู้ควบคุมยานพาหนะ)",
      position: "เจ้าหน้าที่บริหารงานทั่วไป",
      department: "งานบริหารทั่วไปและยานพาหนะ",
      role: "FLEET_CONTROLLER" as const,
      approverLevel: null,
    },
    {
      email: "deputy@smkcc.ac.th",
      fullName: "นายประเสริฐ รองผู้อำนวยการ",
      position: "รองผู้อำนวยการวิทยาลัยชุมชนสมุทรสาคร",
      department: "ฝ่ายบริหาร",
      role: "APPROVER" as const,
      approverLevel: "SUPERVISOR_DEPUTY" as const,
    },
    {
      email: "director@smkcc.ac.th",
      fullName: "ดร.สมศักดิ์ ผู้อำนวยการ",
      position: "ผู้อำนวยการวิทยาลัยชุมชนสมุทรสาคร",
      department: "ผู้บริหาร",
      role: "APPROVER" as const,
      approverLevel: "DIRECTOR" as const,
    },
    {
      email: "auditor@smkcc.ac.th",
      fullName: "นางสาวตรวจสอบ โปร่งใส (ผู้ตรวจสอบ)",
      position: "ผู้ตรวจสอบภายใน",
      department: "งานตรวจสอบภายใน",
      role: "AUDITOR_EXEC" as const,
      approverLevel: null,
    },
  ];

  for (const u of seedUsers) {
    await db
      .insert(users)
      .values(u)
      .onConflictDoNothing({ target: users.email });
  }

  // 2. Seed strictly 2 college-owned vehicles (1 Van + 1 Pickup Truck)
  const seedVehicles = [
    {
      vehicleType: "VAN" as const,
      name: "รถตู้ราชการ (วิทยาลัยชุมชนสมุทรสาคร)",
      plateNumber: "นข-0001 สมุทรสาคร",
      brandModel: "Toyota Commuter (แก้ไขทะเบียนจริงได้ในหน้าตั้งค่า)",
      seatCapacity: 13,
      status: "ACTIVE" as const,
    },
    {
      vehicleType: "PICKUP" as const,
      name: "รถกระบะราชการ (วิทยาลัยชุมชนสมุทรสาคร)",
      plateNumber: "กข-0002 สมุทรสาคร",
      brandModel: "Isuzu D-Max 4 ประตู (แก้ไขทะเบียนจริงได้ในหน้าตั้งค่า)",
      seatCapacity: 5,
      status: "ACTIVE" as const,
    },
  ];

  for (const v of seedVehicles) {
    await db
      .insert(vehicles)
      .values(v)
      .onConflictDoNothing({ target: vehicles.vehicleType });
  }

  // 3. Seed Phase 1 Route Catalog (Samut Sakhon Community College common official routes)
  const existingRoutes = await db.select().from(routeCatalog);
  if (existingRoutes.length === 0) {
    await db.insert(routeCatalog).values([
      {
        name: "วิทยาลัยชุมชนสมุทรสาคร ↔ ศาลากลางจังหวัดสมุทรสาคร",
        origin: "วิทยาลัยชุมชนสมุทรสาคร",
        destination: "ศาลากลางจังหวัดสมุทรสาคร",
        standardDistanceKm: "24.00",
        isRoundTrip: true,
        notes: "เส้นทางติดต่อราชการภายในจังหวัด (ไป-กลับ)",
      },
      {
        name: "วิทยาลัยชุมชนสมุทรสาคร ↔ สถาบันวิทยาลัยชุมชน (กรุงเทพฯ)",
        origin: "วิทยาลัยชุมชนสมุทรสาคร",
        destination: "สถาบันวิทยาลัยชุมชน กรุงเทพมหานคร",
        standardDistanceKm: "96.00",
        isRoundTrip: true,
        notes: "เส้นทางประชุม/ส่งเอกสารส่วนกลาง (ไป-กลับ)",
      },
      {
        name: "วิทยาลัยชุมชนสมุทรสาคร ↔ อำเภอบ้านแพ้ว",
        origin: "วิทยาลัยชุมชนสมุทรสาคร",
        destination: "อำเภอบ้านแพ้ว จังหวัดสมุทรสาคร",
        standardDistanceKm: "58.00",
        isRoundTrip: true,
        notes: "นิเทศนักศึกษา/หน่วยจัดการศึกษาบ้านแพ้ว (ไป-กลับ)",
      },
      {
        name: "วิทยาลัยชุมชนสมุทรสาคร ↔ อำเภอกระทุ่มแบน",
        origin: "วิทยาลัยชุมชนสมุทรสาคร",
        destination: "อำเภอกระทุ่มแบน จังหวัดสมุทรสาคร",
        standardDistanceKm: "42.00",
        isRoundTrip: true,
        notes: "นิเทศนักศึกษา/ติดต่อหน่วยงานพื้นที่กระทุ่มแบน (ไป-กลับ)",
      },
      {
        name: "วิทยาลัยชุมชนสมุทรสาคร ↔ กระทรวง อว. (ถนนศรีอยุธยา)",
        origin: "วิทยาลัยชุมชนสมุทรสาคร",
        destination: "กระทรวงการอุดมศึกษา วิทยาศาสตร์ วิจัยและนวัตกรรม",
        standardDistanceKm: "104.00",
        isRoundTrip: true,
        notes: "ราชการกระทรวง อว. (ไป-กลับ)",
      },
    ]);
  }

  console.log("Seed completed: 6 default users, 2 strict vehicles (VAN + PICKUP), 5 official routes.");
  await pool.end();
}

seed().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
