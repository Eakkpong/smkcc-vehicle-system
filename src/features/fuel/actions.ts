"use server";

import { revalidatePath } from "next/cache";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { fuelExpenseRecords, vehicleOdometerBaselines } from "@/db/schema";
import { requireRole } from "@/lib/auth";
import { calculateFuelBahtPerKm } from "@/lib/domain-rules";
import { saveCompressedPhoto } from "@/lib/storage";
import { writeAuditLog } from "@/lib/audit";
import type { ActionResult } from "@/features/requests/actions";

const fuelRecordSchema = z.object({
  vehicleId: z.string().uuid("กรุณาเลือกรถราชการ"),
  requestId: z.string().uuid().optional().or(z.literal("")),
  fundingSource: z.enum(["CENTRAL_BUDGET", "PROJECT_BUDGET"]).default("CENTRAL_BUDGET"),
  projectName: z.string().max(255).optional().default(""),
  taxInvoiceNo: z.string().min(3, "กรุณาระบุเลขที่ใบกำกับภาษี").max(128),
  plateMatched: z.boolean(),
  odometerAtFillKm: z.coerce.number().int().min(0),
  liters: z.coerce.number().positive("จำนวนลิตรต้องมากกว่า 0"),
  totalBaht: z.coerce.number().positive("ยอดเงินต้องมากกว่า 0"),
  notes: z.string().max(1000).optional().default(""),
});

/**
 * Records fuel/expense data strictly for AUDIT & COMPARISON ONLY.
 * Financial Separation Rule: This system NEVER approves payments or disbursements.
 */
export async function recordFuelExpenseAction(
  formData: FormData
): Promise<ActionResult<{ id: string; bahtPerKm: number | null }>> {
  try {
    const user = await requireRole(["FLEET_CONTROLLER", "DRIVER", "REQUESTER"]);

    const parsed = fuelRecordSchema.safeParse({
      vehicleId: String(formData.get("vehicleId") ?? ""),
      requestId: String(formData.get("requestId") ?? ""),
      fundingSource: String(
        formData.get("fundingSource") ??
          (user.role === "REQUESTER" ? "PROJECT_BUDGET" : "CENTRAL_BUDGET")
      ),
      projectName: String(formData.get("projectName") ?? ""),
      taxInvoiceNo: String(formData.get("taxInvoiceNo") ?? ""),
      plateMatched: formData.get("plateMatched") === "true",
      odometerAtFillKm: formData.get("odometerAtFillKm"),
      liters: formData.get("liters"),
      totalBaht: formData.get("totalBaht"),
      notes: String(formData.get("notes") ?? ""),
    });

    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? "ข้อมูลค่าน้ำมันไม่ถูกต้อง",
      };
    }

    if (
      parsed.data.fundingSource === "PROJECT_BUDGET" &&
      parsed.data.projectName.trim().length < 3
    ) {
      return {
        success: false,
        error: "กรณีเติมน้ำมันด้วยงบโครงการ กรุณาระบุชื่อ/รหัสโครงการอย่างน้อย 3 ตัวอักษร",
      };
    }

    // Compute baht/km against previous fuel fill or locked baseline (never legacy disputed notes)
    const [prevFill] = await db
      .select()
      .from(fuelExpenseRecords)
      .where(eq(fuelExpenseRecords.vehicleId, parsed.data.vehicleId))
      .orderBy(desc(fuelExpenseRecords.odometerAtFillKm))
      .limit(1);

    const [baseline] = await db
      .select()
      .from(vehicleOdometerBaselines)
      .where(eq(vehicleOdometerBaselines.vehicleId, parsed.data.vehicleId))
      .limit(1);

    const refOdometer = prevFill?.odometerAtFillKm ?? baseline?.initialOdometerKm ?? null;
    const distanceSinceLast =
      refOdometer != null && parsed.data.odometerAtFillKm > refOdometer
        ? parsed.data.odometerAtFillKm - refOdometer
        : 0;

    const bahtPerKm = calculateFuelBahtPerKm(parsed.data.totalBaht, distanceSinceLast);

    let receiptPhotoPath: string | null = null;
    const photo = formData.get("receiptPhoto");
    if (photo instanceof File && photo.size > 0) {
      const saved = await saveCompressedPhoto(
        Buffer.from(await photo.arrayBuffer()),
        "fuel",
        parsed.data.vehicleId
      );
      receiptPhotoPath = saved.relativePath;
    }

    const [created] = await db
      .insert(fuelExpenseRecords)
      .values({
        vehicleId: parsed.data.vehicleId,
        requestId: parsed.data.requestId || null,
        fundingSource: parsed.data.fundingSource,
        projectName:
          parsed.data.fundingSource === "PROJECT_BUDGET"
            ? parsed.data.projectName.trim()
            : null,
        taxInvoiceNo: parsed.data.taxInvoiceNo.trim(),
        plateMatched: parsed.data.plateMatched,
        odometerAtFillKm: parsed.data.odometerAtFillKm,
        liters: parsed.data.liters.toFixed(2),
        totalBaht: parsed.data.totalBaht.toFixed(2),
        bahtPerKm: bahtPerKm != null ? bahtPerKm.toFixed(2) : null,
        receiptPhotoPath,
        notes: parsed.data.notes.trim() || null,
        auditOnlyConfirmed: true,
        recordedById: user.id,
      })
      .returning();

    await writeAuditLog({
      actorId: user.id,
      entityType: "FUEL_EXPENSE_AUDIT_RECORD",
      entityId: created?.id ?? parsed.data.vehicleId,
      action: "RECORD_FUEL_AUDIT_ONLY",
      afterJson: {
        fundingSource: parsed.data.fundingSource,
        projectName: parsed.data.projectName.trim() || null,
        taxInvoiceNo: parsed.data.taxInvoiceNo,
        plateMatched: parsed.data.plateMatched,
        odometerAtFillKm: parsed.data.odometerAtFillKm,
        totalBaht: parsed.data.totalBaht,
        bahtPerKm,
        disbursementAuthority: false,
      },
    });

    revalidatePath("/fuel");
    return { success: true, data: { id: created?.id ?? "", bahtPerKm } };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "ไม่สามารถบันทึกข้อมูลค่าน้ำมันได้",
    };
  }
}
