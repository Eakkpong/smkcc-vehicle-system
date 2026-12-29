import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  vehicles,
  vehicleAssetRegisters,
  vehicleOdometerBaselines,
  accidentReports,
  maintenanceLogs,
} from "@/db/schema";

function sanitizeWinAnsi(text: string): string {
  return text.replace(/[^\x20-\x7E]/g, " ");
}

async function loadPdfFont(pdfDoc: PDFDocument) {
  const candidates = [
    path.join(process.cwd(), "public", "fonts", "THSarabunNew.ttf"),
    path.join(process.cwd(), "public", "fonts", "Sarabun-Regular.ttf"),
  ];
  if (process.env.PDF_FONT_PATH) candidates.unshift(process.env.PDF_FONT_PATH);

  for (const p of candidates) {
    try {
      const bytes = await fs.readFile(p);
      pdfDoc.registerFontkit(fontkit);
      const custom = await pdfDoc.embedFont(bytes);
      return { font: custom, supportsThai: true };
    } catch {
      // Try next
    }
  }
  const fallback = await pdfDoc.embedFont(StandardFonts.Helvetica);
  return { font: fallback, supportsThai: false };
}

export async function buildAnnex12Pdf(vehicleId: string): Promise<{ pdfBytes: Uint8Array; sha256: string }> {
  const [vehicle] = await db.select().from(vehicles).where(eq(vehicles.id, vehicleId)).limit(1);
  if (!vehicle) throw new Error("ไม่พบรถราชการ");

  const [asset] = await db
    .select()
    .from(vehicleAssetRegisters)
    .where(eq(vehicleAssetRegisters.vehicleId, vehicleId))
    .limit(1);

  const [baseline] = await db
    .select()
    .from(vehicleOdometerBaselines)
    .where(eq(vehicleOdometerBaselines.vehicleId, vehicleId))
    .limit(1);

  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([595.28, 841.89]);
  const { font, supportsThai } = await loadPdfFont(pdfDoc);
  const t = (s: string) => (supportsThai ? s : sanitizeWinAnsi(s));

  let y = 790;
  const line = (label: string, val: string, size = 13) => {
    page.drawText(t(`${label}: ${val}`), { x: 50, y, size, font, color: rgb(0.1, 0.14, 0.2) });
    y -= size + 10;
  };

  page.drawText(t("แบบ 1 / แบบ 2 — ทะเบียนประวัติยานพาหนะ (วิทยาลัยชุมชนสมุทรสาคร)"), {
    x: 50,
    y,
    size: 16,
    font,
    color: rgb(0.05, 0.25, 0.2),
  });
  y -= 30;

  line("ประเภทรถ (Vehicle Type)", vehicle.vehicleType);
  line("ชื่อรถ / ทะเบียน", `${vehicle.name} | ${vehicle.plateNumber}`);
  line("ยี่ห้อ / รุ่น", vehicle.brandModel);
  line("เลขตัวถัง (VIN)", vehicle.vin || "-");
  line("เลขเครื่องยนต์ (Engine No.)", vehicle.engineNumber || "-");
  line("จำนวนที่นั่ง", `${vehicle.seatCapacity}`);
  line("เลขไมล์ตั้งต้น (Locked Baseline)", baseline ? `${baseline.initialOdometerKm} km` : "-");
  y -= 8;
  line("วันที่ได้มา (Acquisition Date)", asset?.acquisitionDate ?? "-");
  line("ราคาได้มา (Baht)", asset?.acquisitionCostBaht ?? "-");
  line("แหล่งงบประมาณ", asset?.budgetSource || "-");
  line("วันหมดอายุประกันภัย (Insurance Expiry)", asset?.insuranceExpiry ?? "-");
  line("วันหมดอายุ พ.ร.บ. (Act Expiry)", asset?.actExpiry ?? "-");
  line("วันหมดอายุตรวจสภาพ (Inspection Expiry)", asset?.inspectionExpiry ?? "-");
  line(
    "เกณฑ์สิ้นเปลืองน้ำมันรายปี (km/L)",
    asset?.annualFuelBenchmarkKmPerLiter ?? "-"
  );
  line("บันทึกการโอน/จำหน่าย", asset?.transferDisposalNotes || "-");

  const pdfBytes = await pdfDoc.save();
  const sha256 = crypto.createHash("sha256").update(Buffer.from(pdfBytes)).digest("hex");
  return { pdfBytes, sha256 };
}

export async function buildAnnex5Pdf(reportId: string): Promise<{ pdfBytes: Uint8Array; sha256: string }> {
  const [report] = await db
    .select()
    .from(accidentReports)
    .where(eq(accidentReports.id, reportId))
    .limit(1);
  if (!report) throw new Error("ไม่พบรายงานอุบัติเหตุ");

  const [vehicle] = await db
    .select()
    .from(vehicles)
    .where(eq(vehicles.id, report.vehicleId))
    .limit(1);

  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([595.28, 841.89]);
  const { font, supportsThai } = await loadPdfFont(pdfDoc);
  const t = (s: string) => (supportsThai ? s : sanitizeWinAnsi(s));

  let y = 790;
  const line = (label: string, val: string, size = 13) => {
    page.drawText(t(`${label}: ${val}`), { x: 50, y, size, font, color: rgb(0.1, 0.14, 0.2) });
    y -= size + 10;
  };

  page.drawText(t("แบบ 5 — รายงานอุบัติเหตุ / ความเสียหายของรถราชการ (SMKCC)"), {
    x: 50,
    y,
    size: 16,
    font,
    color: rgb(0.6, 0.1, 0.1),
  });
  y -= 30;

  line("เลขที่รายงาน (Report No.)", report.reportNo);
  line("รถราชการ / ทะเบียน", vehicle ? `${vehicle.name} (${vehicle.plateNumber})` : "-");
  line("วันเวลาเกิดเหตุ", report.incidentAt.toISOString());
  line("สถานที่เกิดเหตุ", report.location);
  line("พนักงานขับรถ", report.driverName);
  line("ระดับความรุนแรง (Severity)", report.severity);
  line("รายละเอียดเหตุการณ์", report.description);
  line("สรุปความเสียหาย", report.damageSummary);
  line("เลขที่บันทึกประจำวันตำรวจ", report.policeReportNo || "-");
  line("เลขที่เคลมประกันภัย", report.insuranceClaimNo || "-");

  const pdfBytes = await pdfDoc.save();
  const sha256 = crypto.createHash("sha256").update(Buffer.from(pdfBytes)).digest("hex");
  return { pdfBytes, sha256 };
}

export async function buildAnnex6Pdf(vehicleId: string): Promise<{ pdfBytes: Uint8Array; sha256: string }> {
  const [vehicle] = await db.select().from(vehicles).where(eq(vehicles.id, vehicleId)).limit(1);
  if (!vehicle) throw new Error("ไม่พบรถราชการ");

  const logs = await db
    .select()
    .from(maintenanceLogs)
    .where(eq(maintenanceLogs.vehicleId, vehicleId))
    .orderBy(desc(maintenanceLogs.serviceDate))
    .limit(30);

  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([595.28, 841.89]);
  const { font, supportsThai } = await loadPdfFont(pdfDoc);
  const t = (s: string) => (supportsThai ? s : sanitizeWinAnsi(s));

  let y = 790;
  page.drawText(t("แบบ 6 — สมุดประวัติการซ่อมบำรุงรถราชการ (SMKCC)"), {
    x: 50,
    y,
    size: 16,
    font,
    color: rgb(0.05, 0.25, 0.35),
  });
  y -= 26;

  page.drawText(t(`Vehicle: ${vehicle.name} (${vehicle.plateNumber})`), {
    x: 50,
    y,
    size: 12,
    font,
    color: rgb(0.15, 0.2, 0.25),
  });
  y -= 24;

  for (const log of logs) {
    if (y < 70) break;
    const row = `${log.serviceDate} | ${log.odometerKm} km | ${log.serviceType} | ${log.partsReplaced} | ${log.costBaht} THB | Sign: ${log.inspectorSignOffName}`;
    page.drawText(t(row), { x: 50, y, size: 10, font, color: rgb(0.15, 0.2, 0.25) });
    y -= 18;
  }

  page.drawText(t("Note: Maintenance logbook for audit reference only (separate from disbursement approval)."), {
    x: 50,
    y: 45,
    size: 9,
    font,
    color: rgb(0.4, 0.45, 0.5),
  });

  const pdfBytes = await pdfDoc.save();
  const sha256 = crypto.createHash("sha256").update(Buffer.from(pdfBytes)).digest("hex");
  return { pdfBytes, sha256 };
}
