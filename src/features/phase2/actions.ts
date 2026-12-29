"use server";

import { revalidatePath } from "next/cache";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  vehicleAssetRegisters,
  accidentReports,
  maintenanceLogs,
} from "@/db/schema";
import { requireRole, requireUser } from "@/lib/auth";
import { saveCompressedPhoto } from "@/lib/storage";
import { writeAuditLog } from "@/lib/audit";
import type { ActionResult } from "@/features/requests/actions";

const assetRegisterSchema = z.object({
  vehicleId: z.string().uuid(),
  acquisitionDate: z.string().optional().default(""),
  acquisitionCostBaht: z.string().optional().default(""),
  budgetSource: z.string().max(255).optional().default(""),
  insuranceExpiry: z.string().optional().default(""),
  actExpiry: z.string().optional().default(""),
  inspectionExpiry: z.string().optional().default(""),
  annualFuelBenchmarkKmPerLiter: z.string().optional().default(""),
  transferDisposalNotes: z.string().max(2000).optional().default(""),
});

const accidentSchema = z.object({
  vehicleId: z.string().uuid("กรุณาเลือกรถราชการ"),
  requestId: z.string().uuid().optional().or(z.literal("")),
  incidentAt: z.string().min(1, "กรุณาระบุวันเวลาเกิดเหตุ"),
  location: z.string().min(3, "กรุณาระบุสถานที่เกิดเหตุ").max(500),
  driverName: z.string().min(2, "กรุณาระบุชื่อพนักงานขับรถ").max(255),
  severity: z.enum(["MINOR", "MODERATE", "MAJOR"]).default("MINOR"),
  description: z.string().min(5, "กรุณาอธิบายรายละเอียดเหตุการณ์"),
  damageSummary: z.string().min(3, "กรุณาระบุสรุปความเสียหาย"),
  policeReportNo: z.string().max(128).optional().default(""),
  insuranceClaimNo: z.string().max(128).optional().default(""),
});

const maintenanceSchema = z.object({
  vehicleId: z.string().uuid("กรุณาเลือกรถราชการ"),
  serviceDate: z.string().min(1, "กรุณาระบุวันที่เข้าซ่อมบำรุง"),
  odometerKm: z.coerce.number().int().min(0),
  serviceType: z.string().min(2, "กรุณาระบุประเภทการซ่อมบำรุง").max(128),
  partsReplaced: z.string().min(2, "กรุณาระบุรายการอะไหล่/งานซ่อม"),
  vendorName: z.string().max(255).optional().default(""),
  costBaht: z.coerce.number().min(0),
  inspectorSignOffName: z.string().min(2, "กรุณาระบุชื่อผู้ตรวจรับงานซ่อม").max(255),
  nextServiceOdometerKm: z.string().optional().default(""),
  notes: z.string().max(1000).optional().default(""),
});

/**
 * Annex Form 1 / 2: Upsert Vehicle Asset Register (acquisition, insurance/Act/inspection expiry, fuel benchmark).
 */
export async function upsertAssetRegisterAction(
  formData: FormData
): Promise<ActionResult<{ updated: boolean }>> {
  try {
    const user = await requireRole(["FLEET_CONTROLLER"]);
    const parsed = assetRegisterSchema.safeParse({
      vehicleId: String(formData.get("vehicleId") ?? ""),
      acquisitionDate: String(formData.get("acquisitionDate") ?? ""),
      acquisitionCostBaht: String(formData.get("acquisitionCostBaht") ?? ""),
      budgetSource: String(formData.get("budgetSource") ?? ""),
      insuranceExpiry: String(formData.get("insuranceExpiry") ?? ""),
      actExpiry: String(formData.get("actExpiry") ?? ""),
      inspectionExpiry: String(formData.get("inspectionExpiry") ?? ""),
      annualFuelBenchmarkKmPerLiter: String(formData.get("annualFuelBenchmarkKmPerLiter") ?? ""),
      transferDisposalNotes: String(formData.get("transferDisposalNotes") ?? ""),
    });

    if (!parsed.success) {
      return { success: false, error: parsed.error.issues[0]?.message ?? "ข้อมูลทะเบียนรถไม่ถูกต้อง" };
    }

    const d = parsed.data;
    const payload = {
      vehicleId: d.vehicleId,
      acquisitionDate: d.acquisitionDate || null,
      acquisitionCostBaht: d.acquisitionCostBaht ? Number(d.acquisitionCostBaht).toFixed(2) : null,
      budgetSource: d.budgetSource.trim(),
      insuranceExpiry: d.insuranceExpiry || null,
      actExpiry: d.actExpiry || null,
      inspectionExpiry: d.inspectionExpiry || null,
      annualFuelBenchmarkKmPerLiter: d.annualFuelBenchmarkKmPerLiter
        ? Number(d.annualFuelBenchmarkKmPerLiter).toFixed(2)
        : null,
      transferDisposalNotes: d.transferDisposalNotes.trim() || null,
      updatedById: user.id,
      updatedAt: new Date(),
    };

    await db
      .insert(vehicleAssetRegisters)
      .values(payload)
      .onConflictDoUpdate({
        target: vehicleAssetRegisters.vehicleId,
        set: payload,
      });

    await writeAuditLog({
      actorId: user.id,
      entityType: "VEHICLE_ASSET_REGISTER",
      entityId: d.vehicleId,
      action: "UPSERT_ANNEX_1_2",
      afterJson: payload,
    });

    revalidatePath("/fleet");
    return { success: true, data: { updated: true } };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "ไม่สามารถบันทึกทะเบียนประวัติรถได้",
    };
  }
}

/**
 * Annex Form 5: Dedicated immediate Accident / Damage Report flow.
 */
export async function createAccidentReportAction(
  formData: FormData
): Promise<ActionResult<{ id: string; reportNo: string }>> {
  try {
    const user = await requireUser();
    if (user.role === "AUDITOR_EXEC") {
      return { success: false, error: "ผู้ตรวจสอบมีสิทธิ์อ่านอย่างเดียว (Read-only)" };
    }

    const parsed = accidentSchema.safeParse({
      vehicleId: String(formData.get("vehicleId") ?? ""),
      requestId: String(formData.get("requestId") ?? ""),
      incidentAt: String(formData.get("incidentAt") ?? ""),
      location: String(formData.get("location") ?? ""),
      driverName: String(formData.get("driverName") ?? ""),
      severity: String(formData.get("severity") ?? "MINOR"),
      description: String(formData.get("description") ?? ""),
      damageSummary: String(formData.get("damageSummary") ?? ""),
      policeReportNo: String(formData.get("policeReportNo") ?? ""),
      insuranceClaimNo: String(formData.get("insuranceClaimNo") ?? ""),
    });

    if (!parsed.success) {
      return { success: false, error: parsed.error.issues[0]?.message ?? "ข้อมูลรายงานอุบัติเหตุไม่ถูกต้อง" };
    }

    const d = parsed.data;
    const countRes = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(accidentReports);
    const thaiYear = new Date().getFullYear() + 543;
    const reportNo = `INC-${thaiYear}-${String((countRes[0]?.count ?? 0) + 1).padStart(4, "0")}`;

    let photoPath: string | null = null;
    const file = formData.get("incidentPhoto");
    if (file instanceof File && file.size > 0) {
      const saved = await saveCompressedPhoto(
        Buffer.from(await file.arrayBuffer()),
        "emergency",
        reportNo
      );
      photoPath = saved.relativePath;
    }

    const [created] = await db
      .insert(accidentReports)
      .values({
        reportNo,
        vehicleId: d.vehicleId,
        requestId: d.requestId || null,
        incidentAt: new Date(d.incidentAt),
        location: d.location.trim(),
        driverName: d.driverName.trim(),
        severity: d.severity,
        description: d.description.trim(),
        damageSummary: d.damageSummary.trim(),
        policeReportNo: d.policeReportNo.trim() || null,
        insuranceClaimNo: d.insuranceClaimNo.trim() || null,
        photoPath,
        reportedById: user.id,
      })
      .returning();

    await writeAuditLog({
      actorId: user.id,
      entityType: "ACCIDENT_REPORT",
      entityId: created?.id ?? reportNo,
      action: "CREATE_ANNEX_5",
      afterJson: {
        reportNo,
        vehicleId: d.vehicleId,
        severity: d.severity,
        location: d.location.trim(),
      },
    });

    revalidatePath("/incidents");
    return { success: true, data: { id: created?.id ?? "", reportNo } };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "ไม่สามารถบันทึกรายงานอุบัติเหตุได้",
    };
  }
}

/**
 * Annex Form 6: Maintenance Logbook (strictly separated from fuel & disbursement approval).
 */
export async function createMaintenanceLogAction(
  formData: FormData
): Promise<ActionResult<{ id: string }>> {
  try {
    const user = await requireRole(["FLEET_CONTROLLER"]);
    const parsed = maintenanceSchema.safeParse({
      vehicleId: String(formData.get("vehicleId") ?? ""),
      serviceDate: String(formData.get("serviceDate") ?? ""),
      odometerKm: formData.get("odometerKm"),
      serviceType: String(formData.get("serviceType") ?? ""),
      partsReplaced: String(formData.get("partsReplaced") ?? ""),
      vendorName: String(formData.get("vendorName") ?? ""),
      costBaht: formData.get("costBaht"),
      inspectorSignOffName: String(formData.get("inspectorSignOffName") ?? ""),
      nextServiceOdometerKm: String(formData.get("nextServiceOdometerKm") ?? ""),
      notes: String(formData.get("notes") ?? ""),
    });

    if (!parsed.success) {
      return { success: false, error: parsed.error.issues[0]?.message ?? "ข้อมูลซ่อมบำรุงไม่ถูกต้อง" };
    }

    const d = parsed.data;
    let receiptPhotoPath: string | null = null;
    const file = formData.get("receiptPhoto");
    if (file instanceof File && file.size > 0) {
      const saved = await saveCompressedPhoto(
        Buffer.from(await file.arrayBuffer()),
        "fuel",
        `maint_${d.vehicleId}`
      );
      receiptPhotoPath = saved.relativePath;
    }

    const [created] = await db
      .insert(maintenanceLogs)
      .values({
        vehicleId: d.vehicleId,
        serviceDate: d.serviceDate,
        odometerKm: d.odometerKm,
        serviceType: d.serviceType.trim(),
        partsReplaced: d.partsReplaced.trim(),
        vendorName: d.vendorName.trim(),
        costBaht: d.costBaht.toFixed(2),
        inspectorSignOffName: d.inspectorSignOffName.trim(),
        nextServiceOdometerKm: d.nextServiceOdometerKm ? Number(d.nextServiceOdometerKm) : null,
        receiptPhotoPath,
        notes: d.notes.trim() || null,
        recordedById: user.id,
      })
      .returning();

    await writeAuditLog({
      actorId: user.id,
      entityType: "MAINTENANCE_LOG",
      entityId: created?.id ?? d.vehicleId,
      action: "CREATE_ANNEX_6",
      afterJson: {
        vehicleId: d.vehicleId,
        serviceDate: d.serviceDate,
        odometerKm: d.odometerKm,
        serviceType: d.serviceType.trim(),
        costBaht: d.costBaht,
        disbursementAuthority: false,
      },
    });

    revalidatePath("/maintenance");
    return { success: true, data: { id: created?.id ?? "" } };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "ไม่สามารถบันทึกประวัติซ่อมบำรุงได้",
    };
  }
}
