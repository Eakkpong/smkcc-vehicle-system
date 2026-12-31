import { NextRequest, NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  vehicleRequests,
  vehicles,
  users,
  tripLogs,
  approvalEvents,
  documentSnapshots,
  fuelExpenseRecords,
  maintenanceLogs,
  auditLogs,
} from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";

function formatThCsv(date: Date | null | undefined): string {
  if (!date) return "";
  return new Intl.DateTimeFormat("th-TH", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
    timeZone: "Asia/Bangkok",
  }).format(date);
}

function csvCell(val: unknown): string {
  let s = val == null ? "" : String(val);
  // Neutralize Excel/CSV Formula Injection (OWASP CSV Injection defense)
  if (/^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function toCsvWithBom(headers: string[], rows: unknown[][]): string {
  const lines = [
    headers.map(csvCell).join(","),
    ...rows.map((r) => r.map(csvCell).join(",")),
  ];
  return `\uFEFF${lines.join("\r\n")}`;
}

export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!["AUDITOR_EXEC", "FLEET_CONTROLLER", "APPROVER", "SYSTEM_ADMIN"].includes(user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const type = searchParams.get("type") ?? "requests";
  const dateTag = new Date().toISOString().slice(0, 10);

  if (type === "fuel") {
    const rows = await db
      .select({
        createdAt: fuelExpenseRecords.createdAt,
        plateNumber: vehicles.plateNumber,
        fundingSource: fuelExpenseRecords.fundingSource,
        projectName: fuelExpenseRecords.projectName,
        taxInvoiceNo: fuelExpenseRecords.taxInvoiceNo,
        plateMatched: fuelExpenseRecords.plateMatched,
        odometerAtFillKm: fuelExpenseRecords.odometerAtFillKm,
        liters: fuelExpenseRecords.liters,
        totalBaht: fuelExpenseRecords.totalBaht,
        bahtPerKm: fuelExpenseRecords.bahtPerKm,
        notes: fuelExpenseRecords.notes,
      })
      .from(fuelExpenseRecords)
      .leftJoin(vehicles, eq(fuelExpenseRecords.vehicleId, vehicles.id))
      .orderBy(desc(fuelExpenseRecords.createdAt));

    const csv = toCsvWithBom(
      [
        "วันที่บันทึก(เวลาไทย)",
        "ทะเบียนรถ",
        "แหล่งเงิน",
        "ชื่อ/รหัสโครงการ",
        "เลขที่ใบกำกับภาษี",
        "ทะเบียนตรง",
        "เลขไมล์ขณะเติม",
        "จำนวนลิตร",
        "ยอดเงิน(บาท)",
        "บาท/กม.",
        "หมายเหตุ(เพื่อตรวจสอบเท่านั้น)",
      ],
      rows.map((r) => [
        formatThCsv(r.createdAt),
        r.plateNumber,
        r.fundingSource === "PROJECT_BUDGET" ? "งบโครงการ" : "งบกลาง",
        r.projectName ?? "",
        r.taxInvoiceNo,
        r.plateMatched ? "TRUE" : "FALSE",
        r.odometerAtFillKm,
        r.liters,
        r.totalBaht,
        r.bahtPerKm ?? "",
        r.notes ?? "",
      ])
    );

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="smkcc_fuel_audit_${dateTag}.csv"`,
      },
    });
  }

  if (type === "maintenance") {
    const rows = await db
      .select({
        serviceDate: maintenanceLogs.serviceDate,
        plateNumber: vehicles.plateNumber,
        odometerKm: maintenanceLogs.odometerKm,
        serviceType: maintenanceLogs.serviceType,
        partsReplaced: maintenanceLogs.partsReplaced,
        vendorName: maintenanceLogs.vendorName,
        costBaht: maintenanceLogs.costBaht,
        inspectorSignOffName: maintenanceLogs.inspectorSignOffName,
      })
      .from(maintenanceLogs)
      .leftJoin(vehicles, eq(maintenanceLogs.vehicleId, vehicles.id))
      .orderBy(desc(maintenanceLogs.serviceDate));

    const csv = toCsvWithBom(
      [
        "วันที่ซ่อม",
        "ทะเบียนรถ",
        "เลขไมล์",
        "ประเภทการซ่อม",
        "รายการอะไหล่/งานซ่อม",
        "อู่/ศูนย์บริการ",
        "ค่าใช้จ่ายอ้างอิง(บาท)",
        "ผู้ตรวจรับ",
      ],
      rows.map((r) => [
        r.serviceDate,
        r.plateNumber,
        r.odometerKm,
        r.serviceType,
        r.partsReplaced,
        r.vendorName,
        r.costBaht,
        r.inspectorSignOffName,
      ])
    );

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="smkcc_maintenance_${dateTag}.csv"`,
      },
    });
  }

  if (type === "audit_logs") {
    const rows = await db
      .select({
        createdAt: auditLogs.createdAt,
        actorEmail: users.email,
        entityType: auditLogs.entityType,
        entityId: auditLogs.entityId,
        action: auditLogs.action,
        reason: auditLogs.reason,
      })
      .from(auditLogs)
      .leftJoin(users, eq(auditLogs.actorId, users.id))
      .orderBy(desc(auditLogs.createdAt))
      .limit(1000);

    const csv = toCsvWithBom(
      ["วันเวลา", "ผู้ดำเนินการ", "Entity", "Entity ID", "Action", "เหตุผล/หมายเหตุ"],
      rows.map((r) => [
        r.createdAt.toISOString(),
        r.actorEmail ?? "SYSTEM/LINE",
        r.entityType,
        r.entityId,
        r.action,
        r.reason ?? "",
      ])
    );

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="smkcc_audit_logs_${dateTag}.csv"`,
      },
    });
  }

  // Default: requests + trip distance + FULL APPROVAL EVIDENCE (who/when/re-auth/SHA-256/QR URL)
  const appUrl = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");

  const rows = await db
    .select({
      id: vehicleRequests.id,
      requestNo: vehicleRequests.requestNo,
      status: vehicleRequests.status,
      plateNumber: vehicles.plateNumber,
      requesterName: users.fullName,
      driverName: vehicleRequests.driverName,
      destination: vehicleRequests.destination,
      departureAt: vehicleRequests.departureAt,
      returnAt: vehicleRequests.returnAt,
      estimatedDistanceKm: vehicleRequests.estimatedDistanceKm,
      departureOdometerKm: tripLogs.departureOdometerKm,
      returnOdometerKm: tripLogs.returnOdometerKm,
      actualDistanceKm: tripLogs.actualDistanceKm,
      variancePct: tripLogs.variancePct,
      isEmergencyRetroactive: vehicleRequests.isEmergencyRetroactive,
    })
    .from(vehicleRequests)
    .leftJoin(vehicles, eq(vehicleRequests.vehicleId, vehicles.id))
    .leftJoin(users, eq(vehicleRequests.requesterId, users.id))
    .leftJoin(tripLogs, eq(vehicleRequests.id, tripLogs.requestId))
    .orderBy(desc(vehicleRequests.departureAt));

  const allApprovalEvents = await db
    .select({
      requestId: approvalEvents.requestId,
      step: approvalEvents.step,
      action: approvalEvents.action,
      reauthMethod: approvalEvents.reauthMethod,
      reauthVerifiedAt: approvalEvents.reauthVerifiedAt,
      comment: approvalEvents.comment,
      createdAt: approvalEvents.createdAt,
      actorName: users.fullName,
      actorEmail: users.email,
    })
    .from(approvalEvents)
    .leftJoin(users, eq(approvalEvents.actorId, users.id))
    .orderBy(approvalEvents.createdAt);

  const allSnapshots = await db
    .select()
    .from(documentSnapshots)
    .orderBy(desc(documentSnapshots.version));

  const eventsByReq = new Map<string, typeof allApprovalEvents>();
  for (const ev of allApprovalEvents) {
    const list = eventsByReq.get(ev.requestId) ?? [];
    list.push(ev);
    eventsByReq.set(ev.requestId, list);
  }

  const snapByReqForm = new Map<string, (typeof allSnapshots)[number]>();
  for (const s of allSnapshots) {
    const key = `${s.requestId}:${s.formType}`;
    if (!snapByReqForm.has(key)) {
      snapByReqForm.set(key, s);
    }
  }

  const formatApprovalCell = (
    events: typeof allApprovalEvents,
    stepName: string
  ): string => {
    const ev = [...events]
      .reverse()
      .find((e) => e.step === stepName && e.action === "APPROVE");
    if (!ev) return "";
    const parts = [
      ev.actorName ?? ev.actorEmail ?? "-",
      formatThCsv(ev.createdAt),
      ev.reauthMethod ? `Re-auth:${ev.reauthMethod}` : "",
      ev.comment ? `(${ev.comment})` : "",
    ].filter(Boolean);
    return parts.join(" | ");
  };

  const csv = toCsvWithBom(
    [
      "เลขที่คำขอ",
      "สถานะ",
      "ทะเบียนรถ",
      "ผู้ขอใช้รถ",
      "พนักงานขับรถ",
      "ปลายทาง",
      "ออกเดินทาง(เวลาไทย)",
      "กำหนดกลับ(เวลาไทย)",
      "ระยะทางประเมิน(กม.)",
      "ไมล์ขาออก",
      "ไมล์ขากลับ",
      "ระยะทางจริง(กม.)",
      "ส่วนต่าง(%)",
      "ฉุกเฉินย้อนหลัง",
      "หลักฐานขั้น 1: ผู้ควบคุมรถตรวจสอบ",
      "หลักฐานขั้น 2: รอง ผอ. เห็นชอบ",
      "หลักฐานขั้น 3: ผอ. อนุมัติขั้นสุดท้าย",
      "รหัสตรวจเอกสาร แบบ 3 (Verification Code)",
      "SHA-256 แบบ 3",
      "ลิงก์ตรวจสอบ QR แบบ 3",
      "รหัสตรวจเอกสาร แบบ 4",
      "SHA-256 แบบ 4",
    ],
    rows.map((r) => {
      const evs = eventsByReq.get(r.id) ?? [];
      const snap3 = snapByReqForm.get(`${r.id}:ANNEX_3`);
      const snap4 = snapByReqForm.get(`${r.id}:ANNEX_4`);
      return [
        r.requestNo,
        r.status,
        r.plateNumber,
        r.requesterName,
        r.driverName,
        r.destination,
        formatThCsv(r.departureAt),
        formatThCsv(r.returnAt),
        r.estimatedDistanceKm,
        r.departureOdometerKm ?? "",
        r.returnOdometerKm ?? "",
        r.actualDistanceKm ?? "",
        r.variancePct ?? "",
        r.isEmergencyRetroactive ? "YES" : "NO",
        formatApprovalCell(evs, "FLEET_CONTROLLER_REVIEW"),
        formatApprovalCell(evs, "SUPERVISOR_DEPUTY_APPROVAL"),
        formatApprovalCell(evs, "DIRECTOR_FINAL_APPROVAL"),
        snap3?.verificationCode ?? "",
        snap3?.sha256Hash ?? "",
        snap3 ? `${appUrl}/verify/${snap3.verificationCode}` : "",
        snap4?.verificationCode ?? "",
        snap4?.sha256Hash ?? "",
      ];
    })
  );

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="smkcc_vehicle_requests_${dateTag}.csv"`,
    },
  });
}
