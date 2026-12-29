"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { vehicles, vehicleOdometerBaselines } from "@/db/schema";
import { requireRole } from "@/lib/auth";
import { saveCompressedPhoto } from "@/lib/storage";
import { writeAuditLog } from "@/lib/audit";
import type { ActionResult } from "@/features/requests/actions";

const lockBaselineSchema = z.object({
  vehicleId: z.string().uuid(),
  initialOdometerKm: z.coerce.number().int().min(0, "เลขไมล์เริ่มต้นต้องไม่ติดลบ"),
  disputedLegacyNotes: z.string().max(2000).optional().default(""),
});

const updateVehicleSchema = z.object({
  vehicleId: z.string().uuid(),
  plateNumber: z.string().min(2).max(64),
  brandModel: z.string().min(2).max(255),
  vin: z.string().max(128).optional().default(""),
  engineNumber: z.string().max(128).optional().default(""),
});

export async function lockVehicleBaselineAction(
  formData: FormData
): Promise<ActionResult<{ baselineId: string }>> {
  try {
    const user = await requireRole(["FLEET_CONTROLLER"]);
    const parsed = lockBaselineSchema.safeParse({
      vehicleId: String(formData.get("vehicleId") ?? ""),
      initialOdometerKm: formData.get("initialOdometerKm"),
      disputedLegacyNotes: String(formData.get("disputedLegacyNotes") ?? ""),
    });

    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? "ข้อมูล Baseline ไม่ถูกต้อง",
      };
    }

    const existing = await db
      .select()
      .from(vehicleOdometerBaselines)
      .where(eq(vehicleOdometerBaselines.vehicleId, parsed.data.vehicleId))
      .limit(1);

    if (existing.length > 0) {
      return {
        success: false,
        error: "เลขไมล์ Baseline ของรถคันนี้ถูกล็อกแล้ว ไม่สามารถแก้ไขทับได้เพื่อความโปร่งใสในการตรวจสอบ",
      };
    }

    const photo = formData.get("baselinePhoto");
    if (!(photo instanceof File) || photo.size === 0) {
      return {
        success: false,
        error: "กรุณาแนบรูปถ่ายหน้าปัดเลขไมล์จริง ณ วันเริ่มใช้งานระบบ",
      };
    }

    const saved = await saveCompressedPhoto(
      Buffer.from(await photo.arrayBuffer()),
      "baseline",
      parsed.data.vehicleId
    );

    const [created] = await db
      .insert(vehicleOdometerBaselines)
      .values({
        vehicleId: parsed.data.vehicleId,
        initialOdometerKm: parsed.data.initialOdometerKm,
        baselinePhotoPath: saved.relativePath,
        lockedById: user.id,
        disputedLegacyNotes: parsed.data.disputedLegacyNotes.trim() || null,
      })
      .returning();

    await writeAuditLog({
      actorId: user.id,
      entityType: "VEHICLE_ODOMETER_BASELINE",
      entityId: created?.id ?? parsed.data.vehicleId,
      action: "LOCK_BASELINE",
      afterJson: {
        vehicleId: parsed.data.vehicleId,
        initialOdometerKm: parsed.data.initialOdometerKm,
        baselinePhotoPath: saved.relativePath,
        hasIsolatedLegacyNotes: Boolean(parsed.data.disputedLegacyNotes.trim()),
      },
    });

    revalidatePath("/fleet");
    return { success: true, data: { baselineId: created?.id ?? "" } };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "ไม่สามารถล็อกเลขไมล์ Baseline ได้",
    };
  }
}

export async function updateVehicleMetadataAction(input: {
  vehicleId: string;
  plateNumber: string;
  brandModel: string;
  vin?: string;
  engineNumber?: string;
}): Promise<ActionResult<{ updated: boolean }>> {
  try {
    const user = await requireRole(["FLEET_CONTROLLER"]);
    const parsed = updateVehicleSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? "ข้อมูลรถไม่ถูกต้อง",
      };
    }

    const [before] = await db
      .select()
      .from(vehicles)
      .where(eq(vehicles.id, parsed.data.vehicleId))
      .limit(1);

    if (!before) {
      return { success: false, error: "ไม่พบรถราชการในระบบ" };
    }

    await db
      .update(vehicles)
      .set({
        plateNumber: parsed.data.plateNumber.trim(),
        brandModel: parsed.data.brandModel.trim(),
        vin: parsed.data.vin.trim(),
        engineNumber: parsed.data.engineNumber.trim(),
        updatedAt: new Date(),
      })
      .where(eq(vehicles.id, parsed.data.vehicleId));

    await writeAuditLog({
      actorId: user.id,
      entityType: "VEHICLE",
      entityId: parsed.data.vehicleId,
      action: "UPDATE_VEHICLE_METADATA",
      beforeJson: { plateNumber: before.plateNumber, brandModel: before.brandModel },
      afterJson: {
        plateNumber: parsed.data.plateNumber.trim(),
        brandModel: parsed.data.brandModel.trim(),
      },
    });

    revalidatePath("/fleet");
    revalidatePath("/");
    return { success: true, data: { updated: true } };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "ไม่สามารถอัปเดตข้อมูลรถได้",
    };
  }
}
