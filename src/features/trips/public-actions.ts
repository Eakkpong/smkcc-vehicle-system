"use server";

import { revalidatePath } from "next/cache";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  tripLogs,
  vehicleRequests,
  vehicles,
  vehicleOdometerBaselines,
  fuelExpenseRecords,
} from "@/db/schema";
import { calculateFuelBahtPerKm, calculateTripMetrics } from "@/lib/domain-rules";
import { saveCompressedPhoto } from "@/lib/storage";
import { writeAuditLog } from "@/lib/audit";
import { sendFleetGroupTripUpdate } from "@/lib/line-oa";
import { freezeDocumentSnapshot } from "@/features/documents/pdf-generator";
import type { ActionResult } from "@/features/requests/actions";

const ackTokenSchema = z.object({
  token: z.string().min(32).max(128),
  driverName: z.string().min(2, "กรุณาระบุชื่อพนักงานขับรถ").max(255),
});

const checkOutTokenSchema = z.object({
  token: z.string().min(32).max(128),
  driverName: z.string().min(2, "กรุณาระบุชื่อพนักงานขับรถ").max(255),
  departureOdometerKm: z.coerce.number().int().min(0, "เลขไมล์ก่อนออกต้องไม่ติดลบ"),
  departureFuelLevel: z.string().min(1, "กรุณาระบุระดับน้ำมันก่อนออก").max(32),
  departureNotes: z.string().max(1000).optional().default(""),
});

const checkInTokenSchema = z.object({
  token: z.string().min(32).max(128),
  returnOdometerKm: z.coerce.number().int().min(0, "เลขไมล์ขากลับต้องไม่ติดลบ"),
  returnFuelLevel: z.string().min(1, "กรุณาระบุระดับน้ำมันขากลับ").max(32),
  damageNotes: z.string().max(1000).optional().default(""),
  varianceReason: z.string().max(1000).optional().default(""),
});

async function resolveTripByToken(token: string) {
  const [trip] = await db
    .select()
    .from(tripLogs)
    .where(eq(tripLogs.driverAccessToken, token))
    .limit(1);

  if (!trip) return null;

  const [reqRow] = await db
    .select()
    .from(vehicleRequests)
    .where(eq(vehicleRequests.id, trip.requestId))
    .limit(1);

  if (!reqRow) return null;

  const [vehicle] = await db
    .select()
    .from(vehicles)
    .where(eq(vehicles.id, reqRow.vehicleId))
    .limit(1);

  return { trip, reqRow, vehicle };
}

/**
 * Public job-scoped action (no web login required) opened from Fleet LINE Group.
 * Step 1: Driver acknowledges job.
 */
export async function acknowledgeByDriverTokenAction(input: {
  token: string;
  driverName: string;
}): Promise<ActionResult<{ status: string }>> {
  try {
    const parsed = ackTokenSchema.safeParse(input);
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" };
    }

    const found = await resolveTripByToken(parsed.data.token);
    if (!found) return { success: false, error: "ลิงก์ใบงานไม่ถูกต้องหรือหมดอายุ" };

    const { trip, reqRow, vehicle } = found;
    if (reqRow.status !== "APPROVED") {
      return { success: false, error: `ใบงานนี้อยู่ในสถานะ ${reqRow.status} แล้ว` };
    }

    const now = new Date();
    const driverName = parsed.data.driverName.trim();

    await db
      .update(tripLogs)
      .set({
        driverDisplayName: driverName,
        acknowledgedAt: now,
        updatedAt: now,
      })
      .where(eq(tripLogs.id, trip.id));

    await db
      .update(vehicleRequests)
      .set({
        status: "DRIVER_ACKNOWLEDGED",
        driverName,
        updatedAt: now,
      })
      .where(eq(vehicleRequests.id, reqRow.id));

    await writeAuditLog({
      actorId: null,
      entityType: "TRIP_LOG",
      entityId: reqRow.id,
      action: "DRIVER_LINE_ACKNOWLEDGE",
      afterJson: { driverDisplayName: driverName, acknowledgedAt: now.toISOString() },
    });

    await sendFleetGroupTripUpdate({
      requestId: reqRow.id,
      requestNo: reqRow.requestNo,
      plateNumber: vehicle?.plateNumber ?? "-",
      driverAccessToken: trip.driverAccessToken,
      actionLabel: "บันทึกเลขไมล์ก่อนออก",
      eventTitle: "✅ พนักงานขับรถรับทราบใบงานแล้ว",
      detail: `พขร.: ${driverName}\nปลายทาง: ${reqRow.destination}`,
    });

    revalidatePath(`/driver-job/${parsed.data.token}`);
    revalidatePath(`/requests/${reqRow.id}`);
    revalidatePath("/");

    return { success: true, data: { status: "DRIVER_ACKNOWLEDGED" } };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "ไม่สามารถรับทราบใบงานได้",
    };
  }
}

/**
 * Step 2: Driver enters departure odometer before leaving campus (no web login required).
 */
export async function checkOutByDriverTokenAction(
  formData: FormData
): Promise<ActionResult<{ status: string }>> {
  try {
    const parsed = checkOutTokenSchema.safeParse({
      token: String(formData.get("token") ?? ""),
      driverName: String(formData.get("driverName") ?? ""),
      departureOdometerKm: formData.get("departureOdometerKm"),
      departureFuelLevel: String(formData.get("departureFuelLevel") ?? ""),
      departureNotes: String(formData.get("departureNotes") ?? ""),
    });

    if (!parsed.success) {
      return { success: false, error: parsed.error.issues[0]?.message ?? "ข้อมูลเลขไมล์ขาออกไม่ถูกต้อง" };
    }

    const found = await resolveTripByToken(parsed.data.token);
    if (!found) return { success: false, error: "ลิงก์ใบงานไม่ถูกต้องหรือหมดอายุ" };

    const { trip, reqRow, vehicle } = found;
    if (reqRow.status !== "DRIVER_ACKNOWLEDGED" && reqRow.status !== "APPROVED") {
      return { success: false, error: "ไม่สามารถบันทึกเลขไมล์ขาออกในสถานะนี้ได้" };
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
    const driverName = parsed.data.driverName.trim();

    await db
      .update(tripLogs)
      .set({
        driverDisplayName: driverName,
        acknowledgedAt: trip.acknowledgedAt ?? now,
        departureOdometerKm: parsed.data.departureOdometerKm,
        departurePhotoPath,
        departureFuelLevel: parsed.data.departureFuelLevel,
        departureNotes: parsed.data.departureNotes || null,
        checkedOutAt: now,
        updatedAt: now,
      })
      .where(eq(tripLogs.id, trip.id));

    await db
      .update(vehicleRequests)
      .set({
        status: "IN_USE",
        driverName,
        updatedAt: now,
      })
      .where(eq(vehicleRequests.id, reqRow.id));

    await writeAuditLog({
      actorId: null,
      entityType: "TRIP_LOG",
      entityId: reqRow.id,
      action: "DRIVER_LINE_CHECK_OUT",
      afterJson: {
        driverDisplayName: driverName,
        departureOdometerKm: parsed.data.departureOdometerKm,
        departureFuelLevel: parsed.data.departureFuelLevel,
        departurePhotoPath,
      },
    });

    await sendFleetGroupTripUpdate({
      requestId: reqRow.id,
      requestNo: reqRow.requestNo,
      plateNumber: vehicle?.plateNumber ?? "-",
      driverAccessToken: trip.driverAccessToken,
      actionLabel: "🏁 กดเพื่อบันทึกเลขไมล์เมื่อกลับมาถึงวิทยาลัย",
      eventTitle: "🚐 รถออกเดินทางจากวิทยาลัยแล้ว (IN_USE)",
      detail: `พขร.: ${driverName}\nเลขไมล์ก่อนออก: ${parsed.data.departureOdometerKm.toLocaleString()} กม.\nระดับน้ำมัน: ${parsed.data.departureFuelLevel}`,
    });

    revalidatePath(`/driver-job/${parsed.data.token}`);
    revalidatePath(`/requests/${reqRow.id}`);
    revalidatePath("/");

    return { success: true, data: { status: "IN_USE" } };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "ไม่สามารถบันทึกเลขไมล์ขาออกได้",
    };
  }
}

/**
 * Step 3: Driver enters return odometer upon returning to campus (no web login required).
 * Locks the trip COMPLETED, calculates actualDistanceKm & variancePct, and freezes Annex Form 4 PDF.
 */
export async function checkInByDriverTokenAction(
  formData: FormData
): Promise<ActionResult<{ actualDistanceKm: number; variancePct: number }>> {
  try {
    const parsed = checkInTokenSchema.safeParse({
      token: String(formData.get("token") ?? ""),
      returnOdometerKm: formData.get("returnOdometerKm"),
      returnFuelLevel: String(formData.get("returnFuelLevel") ?? ""),
      damageNotes: String(formData.get("damageNotes") ?? ""),
      varianceReason: String(formData.get("varianceReason") ?? ""),
    });

    if (!parsed.success) {
      return { success: false, error: parsed.error.issues[0]?.message ?? "ข้อมูลเลขไมล์ขากลับไม่ถูกต้อง" };
    }

    const found = await resolveTripByToken(parsed.data.token);
    if (!found) return { success: false, error: "ลิงก์ใบงานไม่ถูกต้องหรือหมดอายุ" };

    const { trip, reqRow, vehicle } = found;
    if (reqRow.status !== "IN_USE" || trip.departureOdometerKm == null) {
      return { success: false, error: "ต้องบันทึกเลขไมล์ก่อนออกเดินทาง (IN_USE) ก่อน" };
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

    // Optional: Capture fuel receipt directly from driver LINE check-in (Central or Project budget)
    const fuelSource = String(formData.get("fuelFundingSource") ?? "NONE");
    if (fuelSource === "CENTRAL_BUDGET" || fuelSource === "PROJECT_BUDGET") {
      const litersNum = Number(formData.get("fuelLiters") ?? 0);
      const totalBahtNum = Number(formData.get("fuelTotalBaht") ?? 0);
      const taxInvoiceNo = String(formData.get("fuelTaxInvoiceNo") ?? "").trim();
      const projectName = String(formData.get("fuelProjectName") ?? "").trim();

      if (litersNum > 0 && totalBahtNum > 0 && taxInvoiceNo.length >= 2) {
        let receiptPhotoPath: string | null = null;
        const receiptFile = formData.get("fuelReceiptPhoto");
        if (receiptFile instanceof File && receiptFile.size > 0) {
          const savedReceipt = await saveCompressedPhoto(
            Buffer.from(await receiptFile.arrayBuffer()),
            "fuel",
            reqRow.id
          );
          receiptPhotoPath = savedReceipt.relativePath;
        }

        const bahtPerKm = calculateFuelBahtPerKm(totalBahtNum, metrics.actualDistanceKm);

        await db.insert(fuelExpenseRecords).values({
          requestId: reqRow.id,
          vehicleId: reqRow.vehicleId,
          fundingSource: fuelSource,
          projectName: fuelSource === "PROJECT_BUDGET" ? projectName || "งบโครงการ" : null,
          taxInvoiceNo,
          plateMatched: true,
          odometerAtFillKm: parsed.data.returnOdometerKm,
          liters: litersNum.toFixed(2),
          totalBaht: totalBahtNum.toFixed(2),
          bahtPerKm: bahtPerKm != null ? bahtPerKm.toFixed(2) : null,
          receiptPhotoPath,
          notes: "บันทึกภาพใบกำกับภาษีโดย พขร. ผ่านใบงาน LINE (เพื่อตรวจสอบเท่านั้น)",
          auditOnlyConfirmed: true,
          recordedById: null,
        });

        await writeAuditLog({
          actorId: null,
          entityType: "FUEL_EXPENSE_AUDIT_RECORD",
          entityId: reqRow.id,
          action: "DRIVER_LINE_FUEL_CAPTURE",
          afterJson: {
            fundingSource: fuelSource,
            projectName: projectName || null,
            taxInvoiceNo,
            totalBaht: totalBahtNum,
            disbursementAuthority: false,
          },
        });
      }
    }

    await freezeDocumentSnapshot({
      requestId: reqRow.id,
      formType: "ANNEX_4",
      actorId: reqRow.requesterId,
    });

    await writeAuditLog({
      actorId: null,
      entityType: "TRIP_LOG",
      entityId: reqRow.id,
      action: "DRIVER_LINE_CHECK_IN",
      afterJson: {
        driverDisplayName: trip.driverDisplayName ?? reqRow.driverName,
        returnOdometerKm: parsed.data.returnOdometerKm,
        actualDistanceKm: metrics.actualDistanceKm,
        variancePct: metrics.variancePct,
        varianceFlag: metrics.varianceFlag,
      },
    });

    await sendFleetGroupTripUpdate({
      requestId: reqRow.id,
      requestNo: reqRow.requestNo,
      plateNumber: vehicle?.plateNumber ?? "-",
      driverAccessToken: trip.driverAccessToken,
      actionLabel: "ดูสรุปใบงานที่ปิดแล้ว",
      eventTitle: "🏁 รถกลับถึงวิทยาลัยเรียบร้อยแล้ว (COMPLETED)",
      detail: `พขร.: ${trip.driverDisplayName ?? reqRow.driverName}\nเลขไมล์กลับ: ${parsed.data.returnOdometerKm.toLocaleString()} กม.\nระยะทางจริง: ${metrics.actualDistanceKm} กม. (ประเมิน ${reqRow.estimatedDistanceKm} กม. | ส่วนต่าง ${metrics.variancePct}%)`,
    });

    revalidatePath(`/driver-job/${parsed.data.token}`);
    revalidatePath(`/requests/${reqRow.id}`);
    revalidatePath("/");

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
