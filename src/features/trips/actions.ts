"use server";

import { revalidatePath } from "next/cache";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  vehicleRequests,
  tripLogs,
  vehicles,
  vehicleOdometerBaselines,
} from "@/db/schema";
import { requireRole } from "@/lib/auth";
import { calculateTripMetrics } from "@/lib/domain-rules";
import { saveCompressedPhoto } from "@/lib/storage";
import { writeAuditLog } from "@/lib/audit";
import { sendFleetGroupTripUpdate } from "@/lib/line-oa";
import { freezeDocumentSnapshot } from "@/features/documents/pdf-generator";
import type { ActionResult } from "@/features/requests/actions";

const checkOutSchema = z.object({
  requestId: z.string().uuid(),
  departureOdometerKm: z.coerce.number().int().min(0, "เลขไมล์ก่อนออกต้องไม่ติดลบ"),
  departureFuelLevel: z.string().min(1, "กรุณาระบุระดับน้ำมันก่อนออก").max(32),
  departureNotes: z.string().max(1000).optional().default(""),
});

const checkInSchema = z.object({
  requestId: z.string().uuid(),
  returnOdometerKm: z.coerce.number().int().min(0, "เลขไมล์ขากลับต้องไม่ติดลบ"),
  returnFuelLevel: z.string().min(1, "กรุณาระบุระดับน้ำมันขากลับ").max(32),
  damageNotes: z.string().max(1000).optional().default(""),
  varianceReason: z.string().max(1000).optional().default(""),
});

/**
 * Step 1 of Driver Mobile Job Flow:
 * Driver opens deep link from Fleet LINE Group and clicks "รับทราบใบงาน".
 */
export async function acknowledgeDriverJobAction(
  requestId: string
): Promise<ActionResult<{ status: string }>> {
  try {
    const user = await requireRole(["DRIVER", "FLEET_CONTROLLER"]);

    const [reqRow] = await db
      .select()
      .from(vehicleRequests)
      .where(eq(vehicleRequests.id, requestId))
      .limit(1);

    if (!reqRow) return { success: false, error: "ไม่พบใบงาน" };
    if (reqRow.status !== "APPROVED") {
      return {
        success: false,
        error: `ใบงานนี้อยู่ในสถานะ ${reqRow.status} ไม่สามารถกดรับทราบซ้ำได้`,
      };
    }

    const now = new Date();
    await db
      .insert(tripLogs)
      .values({
        requestId: reqRow.id,
        vehicleId: reqRow.vehicleId,
        acknowledgedById: user.id,
        acknowledgedAt: now,
      })
      .onConflictDoUpdate({
        target: tripLogs.requestId,
        set: {
          acknowledgedById: user.id,
          acknowledgedAt: now,
          updatedAt: now,
        },
      });

    await db
      .update(vehicleRequests)
      .set({
        status: "DRIVER_ACKNOWLEDGED",
        assignedDriverId: reqRow.assignedDriverId ?? user.id,
        driverName: reqRow.driverName || user.fullName,
        updatedAt: now,
      })
      .where(eq(vehicleRequests.id, reqRow.id));

    const [vehicle] = await db
      .select()
      .from(vehicles)
      .where(eq(vehicles.id, reqRow.vehicleId))
      .limit(1);

    await writeAuditLog({
      actorId: user.id,
      entityType: "TRIP_LOG",
      entityId: reqRow.id,
      action: "DRIVER_ACKNOWLEDGE_JOB",
      afterJson: { acknowledgedAt: now.toISOString(), driver: user.fullName },
    });

    await sendFleetGroupTripUpdate({
      requestId: reqRow.id,
      requestNo: reqRow.requestNo,
      plateNumber: vehicle?.plateNumber ?? "-",
      eventTitle: "✅ พนักงานขับรถรับทราบใบงานแล้ว",
      detail: `พขร.: ${user.fullName}\nปลายทาง: ${reqRow.destination}`,
    });

    revalidatePath("/");
    revalidatePath(`/trips/${reqRow.id}`);
    revalidatePath(`/requests/${reqRow.id}`);
    return { success: true, data: { status: "DRIVER_ACKNOWLEDGED" } };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "ไม่สามารถรับทราบใบงานได้",
    };
  }
}

/**
 * Step 2 of Driver Mobile Job Flow:
 * Record departure odometer + photo before leaving campus (status -> IN_USE).
 */
export async function checkOutTripAction(
  formData: FormData
): Promise<ActionResult<{ status: string }>> {
  try {
    const user = await requireRole(["DRIVER", "FLEET_CONTROLLER"]);
    const parsed = checkOutSchema.safeParse({
      requestId: String(formData.get("requestId") ?? ""),
      departureOdometerKm: formData.get("departureOdometerKm"),
      departureFuelLevel: String(formData.get("departureFuelLevel") ?? ""),
      departureNotes: String(formData.get("departureNotes") ?? ""),
    });

    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? "ข้อมูลเลขไมล์ขาออกไม่ถูกต้อง",
      };
    }

    const [reqRow] = await db
      .select()
      .from(vehicleRequests)
      .where(eq(vehicleRequests.id, parsed.data.requestId))
      .limit(1);

    if (!reqRow) return { success: false, error: "ไม่พบใบงาน" };
    if (reqRow.status !== "DRIVER_ACKNOWLEDGED" && reqRow.status !== "APPROVED") {
      return {
        success: false,
        error: "ต้องกดรับทราบใบงานก่อนบันทึกเลขไมล์ขาออก",
      };
    }

    const [baseline] = await db
      .select()
      .from(vehicleOdometerBaselines)
      .where(eq(vehicleOdometerBaselines.vehicleId, reqRow.vehicleId))
      .limit(1);

    if (baseline && parsed.data.departureOdometerKm < baseline.initialOdometerKm) {
      return {
        success: false,
        error: `เลขไมล์ขาออก (${parsed.data.departureOdometerKm}) น้อยกว่าเลขไมล์ตั้งต้น Baseline (${baseline.initialOdometerKm})`,
      };
    }

    let departurePhotoPath: string | null = null;
    const photo = formData.get("departurePhoto");
    if (photo instanceof File && photo.size > 0) {
      const saved = await saveCompressedPhoto(
        Buffer.from(await photo.arrayBuffer()),
        "departure",
        reqRow.id
      );
      departurePhotoPath = saved.relativePath;
    }

    const now = new Date();
    await db
      .insert(tripLogs)
      .values({
        requestId: reqRow.id,
        vehicleId: reqRow.vehicleId,
        acknowledgedById: user.id,
        acknowledgedAt: now,
        departureOdometerKm: parsed.data.departureOdometerKm,
        departurePhotoPath,
        departureFuelLevel: parsed.data.departureFuelLevel,
        departureNotes: parsed.data.departureNotes || null,
        checkedOutById: user.id,
        checkedOutAt: now,
      })
      .onConflictDoUpdate({
        target: tripLogs.requestId,
        set: {
          departureOdometerKm: parsed.data.departureOdometerKm,
          departurePhotoPath,
          departureFuelLevel: parsed.data.departureFuelLevel,
          departureNotes: parsed.data.departureNotes || null,
          checkedOutById: user.id,
          checkedOutAt: now,
          updatedAt: now,
        },
      });

    await db
      .update(vehicleRequests)
      .set({ status: "IN_USE", updatedAt: now })
      .where(eq(vehicleRequests.id, reqRow.id));

    const [vehicle] = await db
      .select()
      .from(vehicles)
      .where(eq(vehicles.id, reqRow.vehicleId))
      .limit(1);

    await writeAuditLog({
      actorId: user.id,
      entityType: "TRIP_LOG",
      entityId: reqRow.id,
      action: "TRIP_CHECK_OUT",
      afterJson: {
        departureOdometerKm: parsed.data.departureOdometerKm,
        departureFuelLevel: parsed.data.departureFuelLevel,
        departurePhotoPath,
      },
    });

    await sendFleetGroupTripUpdate({
      requestId: reqRow.id,
      requestNo: reqRow.requestNo,
      plateNumber: vehicle?.plateNumber ?? "-",
      eventTitle: "🚐 รถออกเดินทางจากวิทยาลัยแล้ว (IN_USE)",
      detail: `เลขไมล์ก่อนออก: ${parsed.data.departureOdometerKm.toLocaleString()} กม.\nระดับน้ำมัน: ${parsed.data.departureFuelLevel}\nพขร.: ${user.fullName}`,
    });

    revalidatePath("/");
    revalidatePath(`/trips/${reqRow.id}`);
    revalidatePath(`/requests/${reqRow.id}`);
    return { success: true, data: { status: "IN_USE" } };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "ไม่สามารถบันทึกเลขไมล์ขาออกได้",
    };
  }
}

/**
 * Step 3 of Driver Mobile Job Flow:
 * Record return odometer + photo upon returning to campus (status -> COMPLETED).
 * Calculates actual_distance_km & variance_pct and freezes Annex Form 4 PDF snapshot.
 */
export async function checkInTripAction(
  formData: FormData
): Promise<ActionResult<{ actualDistanceKm: number; variancePct: number }>> {
  try {
    const user = await requireRole(["DRIVER", "FLEET_CONTROLLER"]);
    const parsed = checkInSchema.safeParse({
      requestId: String(formData.get("requestId") ?? ""),
      returnOdometerKm: formData.get("returnOdometerKm"),
      returnFuelLevel: String(formData.get("returnFuelLevel") ?? ""),
      damageNotes: String(formData.get("damageNotes") ?? ""),
      varianceReason: String(formData.get("varianceReason") ?? ""),
    });

    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? "ข้อมูลเลขไมล์ขากลับไม่ถูกต้อง",
      };
    }

    const [reqRow] = await db
      .select()
      .from(vehicleRequests)
      .where(eq(vehicleRequests.id, parsed.data.requestId))
      .limit(1);

    if (!reqRow) return { success: false, error: "ไม่พบใบงาน" };
    if (reqRow.status !== "IN_USE") {
      return {
        success: false,
        error: "ต้องบันทึกเลขไมล์ขาออก (IN_USE) ก่อนบันทึกเลขไมล์ขากลับ",
      };
    }

    const [trip] = await db
      .select()
      .from(tripLogs)
      .where(eq(tripLogs.requestId, reqRow.id))
      .limit(1);

    if (!trip || trip.departureOdometerKm == null) {
      return { success: false, error: "ไม่พบข้อมูลเลขไมล์ขาออก" };
    }

    const [baseline] = await db
      .select()
      .from(vehicleOdometerBaselines)
      .where(eq(vehicleOdometerBaselines.vehicleId, reqRow.vehicleId))
      .limit(1);

    const [prevTrip] = await db
      .select()
      .from(tripLogs)
      .where(
        and(
          eq(tripLogs.vehicleId, reqRow.vehicleId),
          isNotNull(tripLogs.returnOdometerKm)
        )
      )
      .orderBy(desc(tripLogs.checkedInAt))
      .limit(1);

    const metrics = calculateTripMetrics({
      departureOdometerKm: trip.departureOdometerKm,
      returnOdometerKm: parsed.data.returnOdometerKm,
      estimatedDistanceKm: Number(reqRow.estimatedDistanceKm),
      baselineOdometerKm: baseline?.initialOdometerKm ?? null,
      previousTripReturnOdometerKm: prevTrip?.returnOdometerKm ?? null,
    });

    if (!metrics.valid || metrics.actualDistanceKm == null || metrics.variancePct == null) {
      return { success: false, error: metrics.error ?? "เลขไมล์ไม่ถูกต้อง" };
    }

    let returnPhotoPath: string | null = null;
    const photo = formData.get("returnPhoto");
    if (photo instanceof File && photo.size > 0) {
      const saved = await saveCompressedPhoto(
        Buffer.from(await photo.arrayBuffer()),
        "return",
        reqRow.id
      );
      returnPhotoPath = saved.relativePath;
    }

    const now = new Date();
    await db
      .update(tripLogs)
      .set({
        returnOdometerKm: parsed.data.returnOdometerKm,
        returnPhotoPath,
        returnFuelLevel: parsed.data.returnFuelLevel,
        damageNotes: parsed.data.damageNotes || null,
        checkedInById: user.id,
        checkedInAt: now,
        actualDistanceKm: metrics.actualDistanceKm,
        variancePct: metrics.variancePct.toFixed(2),
        varianceFlag: Boolean(metrics.varianceFlag),
        varianceReason: parsed.data.varianceReason || metrics.warnings.join("; ") || null,
        updatedAt: now,
      })
      .where(eq(tripLogs.id, trip.id));

    await db
      .update(vehicleRequests)
      .set({ status: "COMPLETED", updatedAt: now })
      .where(eq(vehicleRequests.id, reqRow.id));

    // Freeze Annex Form 4 (Trip Logbook) PDF Snapshot + SHA-256 + QR Code
    await freezeDocumentSnapshot({
      requestId: reqRow.id,
      formType: "ANNEX_4",
      actorId: user.id,
    });

    const [vehicle] = await db
      .select()
      .from(vehicles)
      .where(eq(vehicles.id, reqRow.vehicleId))
      .limit(1);

    await writeAuditLog({
      actorId: user.id,
      entityType: "TRIP_LOG",
      entityId: reqRow.id,
      action: "TRIP_CHECK_IN",
      afterJson: {
        returnOdometerKm: parsed.data.returnOdometerKm,
        actualDistanceKm: metrics.actualDistanceKm,
        estimatedDistanceKm: Number(reqRow.estimatedDistanceKm),
        variancePct: metrics.variancePct,
        varianceFlag: metrics.varianceFlag,
      },
    });

    await sendFleetGroupTripUpdate({
      requestId: reqRow.id,
      requestNo: reqRow.requestNo,
      plateNumber: vehicle?.plateNumber ?? "-",
      eventTitle: "🏁 รถกลับถึงวิทยาลัยเรียบร้อยแล้ว (COMPLETED)",
      detail: `เลขไมล์กลับ: ${parsed.data.returnOdometerKm.toLocaleString()} กม.\nระยะทางจริง: ${metrics.actualDistanceKm} กม. (ประเมิน ${reqRow.estimatedDistanceKm} กม. | ส่วนต่าง ${metrics.variancePct}%)${metrics.varianceFlag ? "\n⚠️ พบส่วนต่างเกินเกณฑ์ โปรดตรวจสอบ" : ""}`,
    });

    revalidatePath("/");
    revalidatePath(`/trips/${reqRow.id}`);
    revalidatePath(`/requests/${reqRow.id}`);

    return {
      success: true,
      data: {
        actualDistanceKm: metrics.actualDistanceKm,
        variancePct: metrics.variancePct,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "ไม่สามารถบันทึกเลขไมล์ขากลับได้",
    };
  }
}

export async function verifyTripOdometerAction(
  requestId: string
): Promise<ActionResult<{ verified: boolean }>> {
  try {
    const user = await requireRole(["FLEET_CONTROLLER"]);
    const now = new Date();
    await db
      .update(tripLogs)
      .set({
        verifiedById: user.id,
        verifiedAt: now,
        updatedAt: now,
      })
      .where(eq(tripLogs.requestId, requestId));

    await writeAuditLog({
      actorId: user.id,
      entityType: "TRIP_LOG",
      entityId: requestId,
      action: "CONTROLLER_VERIFY_ODOMETER",
      afterJson: { verifiedAt: now.toISOString() },
    });

    revalidatePath(`/trips/${requestId}`);
    revalidatePath(`/requests/${requestId}`);
    return { success: true, data: { verified: true } };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "ไม่สามารถยืนยันเลขไมล์ได้",
    };
  }
}
