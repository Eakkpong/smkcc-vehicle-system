import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { PDFDocument, StandardFonts, rgb, degrees } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import QRCode from "qrcode";
import { eq, desc } from "drizzle-orm";
import { db } from "@/db";
import {
  vehicleRequests,
  vehicles,
  users,
  tripLogs,
  approvalEvents,
  documentSnapshots,
} from "@/db/schema";
import { savePdfSnapshot } from "@/lib/storage";
import { writeAuditLog } from "@/lib/audit";

function formatDateTimeTh(date: Date | null | undefined): string {
  if (!date) return "-";
  return new Intl.DateTimeFormat("th-TH", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Bangkok",
  }).format(date);
}

function sanitizeForWinAnsi(text: string): string {
  return text.replace(/[^\x20-\x7E]/g, " ");
}

async function loadFont(pdfDoc: PDFDocument) {
  const candidatePaths = [
    path.join(process.cwd(), "public", "fonts", "THSarabunNew.ttf"),
    path.join(process.cwd(), "public", "fonts", "Sarabun-Regular.ttf"),
  ];
  if (process.env.PDF_FONT_PATH) {
    candidatePaths.unshift(process.env.PDF_FONT_PATH);
  }

  for (const fontPath of candidatePaths) {
    try {
      const fontBytes = await fs.readFile(fontPath);
      pdfDoc.registerFontkit(fontkit);
      const customFont = await pdfDoc.embedFont(fontBytes);
      return { font: customFont, supportsThai: true };
    } catch {
      // Try next font path
    }
  }

  const fallback = await pdfDoc.embedFont(StandardFonts.Helvetica);
  return { font: fallback, supportsThai: false };
}

export interface GeneratedPdfResult {
  pdfBytes: Uint8Array;
  sha256Hash: string;
  verificationCode: string;
  watermark: "DRAFT" | "OFFICIAL" | "VOID";
}

export async function buildOfficialFormPdf(input: {
  requestId: string;
  formType: "ANNEX_3" | "ANNEX_4";
  verificationCode?: string;
}): Promise<GeneratedPdfResult> {
  const [reqRow] = await db
    .select()
    .from(vehicleRequests)
    .where(eq(vehicleRequests.id, input.requestId))
    .limit(1);

  if (!reqRow) {
    throw new Error("ไม่พบคำขอใช้รถในระบบ");
  }

  const [vehicle] = await db
    .select()
    .from(vehicles)
    .where(eq(vehicles.id, reqRow.vehicleId))
    .limit(1);

  const [requester] = await db
    .select()
    .from(users)
    .where(eq(users.id, reqRow.requesterId))
    .limit(1);

  const [trip] = await db
    .select()
    .from(tripLogs)
    .where(eq(tripLogs.requestId, reqRow.id))
    .limit(1);

  const events = await db
    .select({
      step: approvalEvents.step,
      action: approvalEvents.action,
      createdAt: approvalEvents.createdAt,
      reauthMethod: approvalEvents.reauthMethod,
      actorName: users.fullName,
    })
    .from(approvalEvents)
    .leftJoin(users, eq(approvalEvents.actorId, users.id))
    .where(eq(approvalEvents.requestId, reqRow.id))
    .orderBy(approvalEvents.createdAt);

  const isVoid = reqRow.status === "VOID" || reqRow.status === "CANCELLED";
  const isOfficial = [
    "APPROVED",
    "DRIVER_ACKNOWLEDGED",
    "IN_USE",
    "COMPLETED",
  ].includes(reqRow.status);
  const watermark: "DRAFT" | "OFFICIAL" | "VOID" = isVoid
    ? "VOID"
    : isOfficial
      ? "OFFICIAL"
      : "DRAFT";

  const verificationCode =
    input.verificationCode ??
    `SMKCC-${input.formType}-${reqRow.requestNo}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;

  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([595.28, 841.89]); // A4 portrait
  const { font, supportsThai } = await loadFont(pdfDoc);
  const text = (s: string) => (supportsThai ? s : sanitizeForWinAnsi(s));

  let y = 790;
  const drawLine = (label: string, value: string, size = 13) => {
    page.drawText(text(`${label}: ${value}`), {
      x: 50,
      y,
      size,
      font,
      color: rgb(0.08, 0.12, 0.18),
    });
    y -= size + 9;
  };

  // Header
  const title =
    input.formType === "ANNEX_3"
      ? "แบบ 3 — ใบขออนุญาตใช้รถส่วนกลาง (วิทยาลัยชุมชนสมุทรสาคร)"
      : "แบบ 4 — สมุดบันทึกการใช้รถราชการ (วิทยาลัยชุมชนสมุทรสาคร)";

  page.drawText(text(title), {
    x: 50,
    y,
    size: 16,
    font,
    color: rgb(0.05, 0.25, 0.2),
  });
  y -= 28;

  drawLine("เลขที่คำขอ (Request No.)", reqRow.requestNo);
  drawLine("สถานะเอกสาร (Status)", reqRow.status);
  drawLine(
    "ยานพาหนะ (Vehicle)",
    vehicle ? `${vehicle.name} | ทะเบียน ${vehicle.plateNumber}` : reqRow.vehicleId
  );
  drawLine("ผู้ขอใช้รถ (Requester)", requester ? `${requester.fullName} (${requester.email})` : "-");
  drawLine(
    "ผู้โดยสาร (Passengers)",
    reqRow.passengerCount === 0
      ? "ไม่มีผู้โดยสาร (เฉพาะพนักงานขับรถ)"
      : Array.isArray(reqRow.passengerNames) && reqRow.passengerNames.length > 0
        ? `${reqRow.passengerCount} คน (${reqRow.passengerNames.join(", ")})`
        : `${reqRow.passengerCount} คน`
  );
  drawLine("พนักงานขับรถ (Driver)", reqRow.driverName || "-");
  drawLine("ปลายทาง (Destination)", reqRow.destination);
  drawLine("วัตถุประสงค์ (Purpose)", reqRow.purpose);
  drawLine("กำหนดออกเดินทาง (Departure)", formatDateTimeTh(reqRow.departureAt));
  drawLine("กำหนดกลับ (Return)", formatDateTimeTh(reqRow.returnAt));
  drawLine(
    "สถานที่จอดค้างคืน (Overnight Parking)",
    reqRow.overnightParking === "IN_CAMPUS"
      ? "จอดภายในวิทยาลัย (IN_CAMPUS)"
      : `นอกวิทยาลัยที่ได้รับอนุญาต: ${reqRow.overnightLocation ?? "-"}`
  );
  drawLine("ระยะทางประเมิน (Estimated Distance)", `${reqRow.estimatedDistanceKm} km`);

  if (reqRow.isEmergencyRetroactive) {
    drawLine("หมายเหตุฉุกเฉิน (EMERGENCY_RETROACTIVE)", reqRow.emergencyReason ?? "-");
  }

  if (input.formType === "ANNEX_4" && trip) {
    y -= 10;
    page.drawText(text("--- บันทึกการเดินทางและเลขไมล์ (Trip Logbook) ---"), {
      x: 50,
      y,
      size: 14,
      font,
      color: rgb(0.05, 0.25, 0.45),
    });
    y -= 22;
    drawLine("เวลารับทราบใบงาน (Driver Ack)", formatDateTimeTh(trip.acknowledgedAt));
    drawLine(
      "เลขไมล์ก่อนออก (Departure Odometer)",
      trip.departureOdometerKm != null ? `${trip.departureOdometerKm} km` : "-"
    );
    drawLine(
      "เลขไมล์ขากลับ (Return Odometer)",
      trip.returnOdometerKm != null ? `${trip.returnOdometerKm} km` : "-"
    );
    drawLine(
      "ระยะทางจริง (Actual Distance)",
      trip.actualDistanceKm != null ? `${trip.actualDistanceKm} km` : "-"
    );
    drawLine(
      "ส่วนต่างระยะทาง (Variance %)",
      trip.variancePct != null ? `${trip.variancePct}%` : "-"
    );
    drawLine("บันทึกความเสียหาย/หมายเหตุ", trip.damageNotes || "ปกติ");
  }

  // Approval Trail
  y -= 10;
  page.drawText(text("--- ประวัติการตรวจสอบและอนุมัติ (Append-Only Approval Trail) ---"), {
    x: 50,
    y,
    size: 13,
    font,
    color: rgb(0.15, 0.2, 0.3),
  });
  y -= 20;

  for (const ev of events.slice(0, 8)) {
    const line = `${formatDateTimeTh(ev.createdAt)} | ${ev.step} | ${ev.action} | ${ev.actorName ?? "-"}`;
    page.drawText(text(line), { x: 50, y, size: 10, font, color: rgb(0.2, 0.25, 0.32) });
    y -= 15;
  }

  // Watermark for DRAFT or VOID
  if (watermark === "DRAFT" || watermark === "VOID") {
    page.drawText(watermark === "VOID" ? "VOID / โมฆะ" : "DRAFT", {
      x: 150,
      y: 380,
      size: 64,
      font,
      color: watermark === "VOID" ? rgb(0.85, 0.1, 0.1) : rgb(0.6, 0.65, 0.7),
      opacity: 0.25,
      rotate: degrees(35),
    });
  }

  // QR Code verification box in footer
  const appUrl = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
  const verifyUrl = `${appUrl}/verify/${verificationCode}`;
  const qrDataUrl = await QRCode.toDataURL(verifyUrl, { width: 120, margin: 1 });
  const qrBase64 = qrDataUrl.split(",")[1] ?? "";
  const qrImage = await pdfDoc.embedPng(Buffer.from(qrBase64, "base64"));

  page.drawImage(qrImage, { x: 470, y: 40, width: 80, height: 80 });
  page.drawText(text(`Verification Code: ${verificationCode}`), {
    x: 50,
    y: 95,
    size: 9,
    font,
    color: rgb(0.3, 0.35, 0.4),
  });
  page.drawText(text(`Verify URL: ${verifyUrl}`), {
    x: 50,
    y: 80,
    size: 9,
    font,
    color: rgb(0.3, 0.35, 0.4),
  });
  page.drawText(text("Single Source of Truth — SMKCC Official Vehicle System"), {
    x: 50,
    y: 62,
    size: 9,
    font,
    color: rgb(0.35, 0.4, 0.45),
  });

  const pdfBytes = await pdfDoc.save();
  const sha256Hash = crypto.createHash("sha256").update(Buffer.from(pdfBytes)).digest("hex");

  return {
    pdfBytes,
    sha256Hash,
    verificationCode,
    watermark,
  };
}

/**
 * Freezes an immutable PDF snapshot (Annex Form 3 or 4) with SHA-256 and QR code.
 */
export async function freezeDocumentSnapshot(input: {
  requestId: string;
  formType: "ANNEX_3" | "ANNEX_4";
  actorId: string;
}) {
  const existing = await db
    .select()
    .from(documentSnapshots)
    .where(eq(documentSnapshots.requestId, input.requestId))
    .orderBy(desc(documentSnapshots.version));

  const nextVersion = (existing[0]?.version ?? 0) + 1;
  const generated = await buildOfficialFormPdf({
    requestId: input.requestId,
    formType: input.formType,
  });

  const saved = await savePdfSnapshot(
    generated.pdfBytes,
    `${input.formType}_${input.requestId}_v${nextVersion}`
  );

  const [snapshot] = await db
    .insert(documentSnapshots)
    .values({
      requestId: input.requestId,
      formType: input.formType,
      version: nextVersion,
      status: generated.watermark === "VOID" ? "VOID" : "ACTIVE",
      pdfStoragePath: saved.relativePath,
      sha256Hash: saved.sha256,
      verificationCode: generated.verificationCode,
      generatedById: input.actorId,
    })
    .returning();

  await writeAuditLog({
    actorId: input.actorId,
    entityType: "DOCUMENT_SNAPSHOT",
    entityId: snapshot?.id ?? input.requestId,
    action: "FREEZE_SNAPSHOT",
    afterJson: {
      formType: input.formType,
      version: nextVersion,
      sha256Hash: saved.sha256,
      verificationCode: generated.verificationCode,
    },
  });

  return snapshot;
}
