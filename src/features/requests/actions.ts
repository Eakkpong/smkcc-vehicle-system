"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  vehicleRequests,
  vehicles,
  routeCatalog,
  documentSnapshots,
  users,
} from "@/db/schema";
import { sendApproverNotification } from "@/lib/line-oa";
import { requireUser } from "@/lib/auth";
import {
  ACTIVE_BOOKING_STATUSES,
  hasTimeOverlap,
  validateBookingTiming,
} from "@/lib/domain-rules";
import { writeApprovalEvent, writeAuditLog } from "@/lib/audit";
import { saveCompressedPhoto } from "@/lib/storage";
import { createVehicleRequestSchema, voidOrCancelSchema } from "./schemas";

export type ActionResult<T = unknown> =
  | { success: true; data: T }
  | { success: false; error: string };

async function generateRequestNo(): Promise<string> {
  const thaiYear = new Date().getFullYear() + 543;
  const prefix = `SMKCC-${thaiYear}-`;
  const countRes = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(vehicleRequests);
  const seq = String((countRes[0]?.count ?? 0) + 1).padStart(4, "0");
  return `${prefix}${seq}`;
}

function parsePassengerNames(raw: FormDataEntryValue | null): string[] {
  if (!raw || typeof raw !== "string") return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is string => typeof item === "string")
      .map((s) => s.trim())
      .filter((s) => s.length > 0)
      .slice(0, 30);
  } catch {
    return [];
  }
}

export async function createVehicleRequestAction(
  formData: FormData
): Promise<ActionResult<{ id: string; requestNo: string }>> {
  try {
    const user = await requireUser();
    if (user.role === "AUDITOR_EXEC") {
      return { success: false, error: "ผู้ตรวจสอบมีสิทธิ์อ่านอย่างเดียว (Read-only)" };
    }

    const raw = {
      vehicleId: String(formData.get("vehicleId") ?? ""),
      routeCatalogId: String(formData.get("routeCatalogId") ?? ""),
      destination: String(formData.get("destination") ?? ""),
      purpose: String(formData.get("purpose") ?? ""),
      passengerCount: formData.get("passengerCount"),
      passengerNames: parsePassengerNames(formData.get("passengerNames")),
      driverName: String(formData.get("driverName") ?? ""),
      estimatedDistanceKm: formData.get("estimatedDistanceKm"),
      departureAt: String(formData.get("departureAt") ?? ""),
      returnAt: String(formData.get("returnAt") ?? ""),
      overnightParking: String(formData.get("overnightParking") ?? "IN_CAMPUS"),
      overnightLocation: String(formData.get("overnightLocation") ?? ""),
      isEmergencyRetroactive: formData.get("isEmergencyRetroactive") === "true",
      emergencyReason: String(formData.get("emergencyReason") ?? ""),
      overrideReason: String(formData.get("overrideReason") ?? ""),
    };

    const parsed = createVehicleRequestSchema.safeParse(raw);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? "ข้อมูลคำขอไม่ถูกต้อง",
      };
    }

    const data = parsed.data;
    const departureAt = new Date(data.departureAt);
    const returnAt = new Date(data.returnAt);

    if (
      data.overnightParking === "OFF_CAMPUS_APPROVED" &&
      data.overnightLocation.trim().length < 3
    ) {
      return {
        success: false,
        error: "กรุณาระบุสถานที่จอดค้างคืนนอกวิทยาลัยให้ชัดเจน",
      };
    }

    // Handle optional emergency evidence file upload
    let emergencyEvidencePath: string | null = null;
    const evidenceFile = formData.get("emergencyEvidence");
    if (evidenceFile instanceof File && evidenceFile.size > 0) {
      const buf = Buffer.from(await evidenceFile.arrayBuffer());
      const saved = await saveCompressedPhoto(buf, "emergency", user.id);
      emergencyEvidencePath = saved.relativePath;
    }

    // Rule: Block backdated standard permits unless EMERGENCY_RETROACTIVE + reason + evidence
    const timingCheck = validateBookingTiming({
      departureAt,
      returnAt,
      isEmergencyRetroactive: data.isEmergencyRetroactive,
      emergencyReason: data.emergencyReason,
      emergencyEvidencePath,
    });

    if (!timingCheck.valid) {
      return { success: false, error: timingCheck.error ?? "วันเวลาเดินทางไม่ถูกต้อง" };
    }

    // Confirm selected vehicle exists among the 2 strict vehicles
    const [vehicle] = await db
      .select()
      .from(vehicles)
      .where(eq(vehicles.id, data.vehicleId))
      .limit(1);

    if (!vehicle) {
      return { success: false, error: "ไม่พบรถราชการที่เลือกในระบบ" };
    }

    // Resolve estimated distance from Route Catalog if selected
    let finalEstimatedKm = data.estimatedDistanceKm;
    if (data.routeCatalogId) {
      const [route] = await db
        .select()
        .from(routeCatalog)
        .where(eq(routeCatalog.id, data.routeCatalogId))
        .limit(1);
      if (route) {
        finalEstimatedKm = Number(route.standardDistanceKm);
      }
    }

    // Conflict Prevention with PostgreSQL Transaction + Advisory Lock per vehicle
    // Eliminates race conditions if 2 users submit bookings for the same vehicle simultaneously.
    const txResult = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${vehicle.id}))`);

      const existingActive = await tx
        .select()
        .from(vehicleRequests)
        .where(
          and(
            eq(vehicleRequests.vehicleId, vehicle.id),
            inArray(vehicleRequests.status, [...ACTIVE_BOOKING_STATUSES])
          )
        );

      const conflicting = existingActive.find((item) =>
        hasTimeOverlap(departureAt, returnAt, item.departureAt, item.returnAt)
      );

      let overriddenById: string | null = null;
      let overrideReason: string | null = null;

      if (conflicting) {
        if (
          user.role === "FLEET_CONTROLLER" &&
          data.overrideReason.trim().length >= 10
        ) {
          overriddenById = user.id;
          overrideReason = data.overrideReason.trim();
        } else {
          return {
            conflictError: `ช่วงเวลาชนกับคำขอ ${conflicting.requestNo} (${vehicle.plateNumber}) — ระบบบล็อกการจองซ้อนอัตโนมัติ (เฉพาะผู้ควบคุมยานพาหนะเท่านั้นที่สั่ง OVERRIDE พร้อมเหตุผลได้)`,
          };
        }
      }

      const thaiYear = new Date().getFullYear() + 543;
      const countRes = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(vehicleRequests);
      const requestNo = `SMKCC-${thaiYear}-${String((countRes[0]?.count ?? 0) + 1).padStart(4, "0")}`;

      const [created] = await tx
        .insert(vehicleRequests)
        .values({
          requestNo,
          vehicleId: vehicle.id,
          requesterId: user.id,
          driverName: data.driverName,
          passengerCount: data.passengerCount,
          passengerNames: data.passengerNames,
          purpose: data.purpose,
          destination: data.destination,
          routeCatalogId: data.routeCatalogId || null,
          estimatedDistanceKm: finalEstimatedKm.toFixed(2),
          departureAt,
          returnAt,
          overnightParking: data.overnightParking,
          overnightLocation:
            data.overnightParking === "OFF_CAMPUS_APPROVED"
              ? data.overnightLocation.trim()
              : null,
          isEmergencyRetroactive: data.isEmergencyRetroactive,
          emergencyReason: data.isEmergencyRetroactive ? data.emergencyReason.trim() : null,
          emergencyEvidencePath,
          status: "PENDING_CONTROLLER",
          overrideReason,
          overriddenById,
        })
        .returning();

      return { created, conflicting, overriddenById, overrideReason };
    });

    if ("conflictError" in txResult && txResult.conflictError) {
      return { success: false, error: txResult.conflictError };
    }

    const { created, conflicting, overriddenById, overrideReason } = txResult;

    if (!created) {
      return { success: false, error: "ไม่สามารถบันทึกคำขอใช้รถได้" };
    }

    await writeApprovalEvent({
      requestId: created.id,
      step: "REQUESTER_SUBMIT",
      actorId: user.id,
      action: overriddenById ? "OVERRIDE" : "SUBMIT",
      comment: overriddenById
        ? `Controller OVERRIDE conflict with ${conflicting?.requestNo}: ${overrideReason}`
        : data.isEmergencyRetroactive
          ? `EMERGENCY_RETROACTIVE: ${data.emergencyReason}`
          : "ยื่นคำขอใช้รถราชการ",
    });

    await writeAuditLog({
      actorId: user.id,
      entityType: "VEHICLE_REQUEST",
      entityId: created.id,
      action: overriddenById ? "CREATE_WITH_OVERRIDE" : "CREATE_REQUEST",
      afterJson: {
        requestNo: created.requestNo,
        vehicleId: created.vehicleId,
        estimatedDistanceKm: created.estimatedDistanceKm,
        isEmergencyRetroactive: created.isEmergencyRetroactive,
        status: created.status,
      },
      reason: overrideReason ?? (data.isEmergencyRetroactive ? data.emergencyReason : null),
    });

    // Notify Fleet Controllers via personal LINE OA
    const controllers = await db
      .select()
      .from(users)
      .where(and(eq(users.role, "FLEET_CONTROLLER"), eq(users.isActive, true)));

    const depText = new Intl.DateTimeFormat("th-TH", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Asia/Bangkok",
    }).format(departureAt);

    for (const ctrl of controllers) {
      await sendApproverNotification({
        lineUserId: ctrl.lineUserId,
        recipientRoleLabel: "ผู้ควบคุมยานพาหนะ",
        requestNo: created.requestNo,
        plateNumber: vehicle.plateNumber,
        requesterName: user.fullName,
        destination: created.destination,
        departureAtText: depText,
        estimatedDistanceKm: created.estimatedDistanceKm,
      });
    }

    revalidatePath("/");
    revalidatePath("/requests");

    return { success: true, data: { id: created.id, requestNo: created.requestNo } };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "เกิดข้อผิดพลาดในการยื่นคำขอ",
    };
  }
}

/**
 * Prohibits hard deletes: transitions a request to VOID (controller only) or CANCELLED (requester)
 * with mandatory reason and marks active PDF snapshots VOID.
 */
export async function voidOrCancelRequestAction(input: {
  requestId: string;
  targetStatus: "VOID" | "CANCELLED";
  reason: string;
}): Promise<ActionResult<{ status: string }>> {
  try {
    const user = await requireUser();
    const parsed = voidOrCancelSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง",
      };
    }

    const [reqRow] = await db
      .select()
      .from(vehicleRequests)
      .where(eq(vehicleRequests.id, parsed.data.requestId))
      .limit(1);

    if (!reqRow) {
      return { success: false, error: "ไม่พบคำขอใช้รถ" };
    }

    if (parsed.data.targetStatus === "VOID" && user.role !== "FLEET_CONTROLLER") {
      return {
        success: false,
        error: "เฉพาะผู้ควบคุมยานพาหนะเท่านั้นที่สามารถสั่งโมฆะ (VOID) ได้",
      };
    }

    if (
      parsed.data.targetStatus === "CANCELLED" &&
      reqRow.requesterId !== user.id &&
      user.role !== "FLEET_CONTROLLER"
    ) {
      return { success: false, error: "คุณไม่มีสิทธิ์ยกเลิกคำขอนี้" };
    }

    const previousStatus = reqRow.status;

    await db
      .update(vehicleRequests)
      .set({
        status: parsed.data.targetStatus,
        voidReason: parsed.data.reason,
        voidedById: user.id,
        voidedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(vehicleRequests.id, reqRow.id));

    // Mark any existing snapshots VOID (never hard-delete)
    await db
      .update(documentSnapshots)
      .set({ status: "VOID" })
      .where(eq(documentSnapshots.requestId, reqRow.id));

    await writeApprovalEvent({
      requestId: reqRow.id,
      step: parsed.data.targetStatus === "VOID" ? "CONTROLLER_VOID" : "REQUESTER_CANCEL",
      actorId: user.id,
      action: parsed.data.targetStatus === "VOID" ? "VOID" : "CANCEL",
      comment: parsed.data.reason,
    });

    await writeAuditLog({
      actorId: user.id,
      entityType: "VEHICLE_REQUEST",
      entityId: reqRow.id,
      action: parsed.data.targetStatus,
      beforeJson: { status: previousStatus },
      afterJson: { status: parsed.data.targetStatus },
      reason: parsed.data.reason,
    });

    revalidatePath("/");
    revalidatePath("/requests");
    revalidatePath(`/requests/${reqRow.id}`);

    return { success: true, data: { status: parsed.data.targetStatus } };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "ไม่สามารถเปลี่ยนสถานะคำขอได้",
    };
  }
}

/**
 * Allows the original requester to revise a RETURNED_FOR_REVISION request and resubmit it.
 * Re-validates timing & vehicle overlap conflicts and logs before/after diff in audit_logs.
 */
export async function resubmitRevisedRequestAction(
  requestId: string,
  formData: FormData
): Promise<ActionResult<{ id: string }>> {
  try {
    const user = await requireUser();
    const [existing] = await db
      .select()
      .from(vehicleRequests)
      .where(eq(vehicleRequests.id, requestId))
      .limit(1);

    if (!existing) return { success: false, error: "ไม่พบคำขอใช้รถ" };
    if (existing.status !== "RETURNED_FOR_REVISION") {
      return { success: false, error: "คำขอนี้ไม่ได้อยู่ในสถานะตีกลับให้แก้ไข" };
    }
    if (existing.requesterId !== user.id && user.role !== "FLEET_CONTROLLER") {
      return { success: false, error: "คุณไม่มีสิทธิ์แก้ไขคำขอนี้" };
    }

    const parsed = createVehicleRequestSchema.safeParse({
      vehicleId: String(formData.get("vehicleId") ?? existing.vehicleId),
      routeCatalogId: String(formData.get("routeCatalogId") ?? ""),
      destination: String(formData.get("destination") ?? ""),
      purpose: String(formData.get("purpose") ?? ""),
      passengerCount: formData.get("passengerCount"),
      passengerNames: parsePassengerNames(formData.get("passengerNames")),
      driverName: String(formData.get("driverName") ?? existing.driverName),
      estimatedDistanceKm: formData.get("estimatedDistanceKm"),
      departureAt: String(formData.get("departureAt") ?? ""),
      returnAt: String(formData.get("returnAt") ?? ""),
      overnightParking: String(formData.get("overnightParking") ?? "IN_CAMPUS"),
      overnightLocation: String(formData.get("overnightLocation") ?? ""),
      isEmergencyRetroactive: existing.isEmergencyRetroactive,
      emergencyReason: existing.emergencyReason ?? "",
      overrideReason: "",
    });

    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? "ข้อมูลที่แก้ไขไม่ถูกต้อง",
      };
    }

    const data = parsed.data;
    const departureAt = new Date(data.departureAt);
    const returnAt = new Date(data.returnAt);

    const timingCheck = validateBookingTiming({
      departureAt,
      returnAt,
      isEmergencyRetroactive: existing.isEmergencyRetroactive,
      emergencyReason: existing.emergencyReason,
      emergencyEvidencePath: existing.emergencyEvidencePath,
    });
    if (!timingCheck.valid) {
      return { success: false, error: timingCheck.error ?? "วันเวลาเดินทางไม่ถูกต้อง" };
    }

    // Re-check overlap & update atomically with PostgreSQL Advisory Lock
    const resubmitLockResult = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${data.vehicleId}))`);

      const activeOthers = await tx
        .select()
        .from(vehicleRequests)
        .where(
          and(
            eq(vehicleRequests.vehicleId, data.vehicleId),
            inArray(vehicleRequests.status, [...ACTIVE_BOOKING_STATUSES])
          )
        );

      const conflict = activeOthers.find(
        (item) =>
          item.id !== existing.id &&
          hasTimeOverlap(departureAt, returnAt, item.departureAt, item.returnAt)
      );
      if (conflict) {
        return {
          conflictError: `วันเวลาที่แก้ไขใหม่ชนกับคำขอ ${conflict.requestNo} กรุณาเลือกเวลาใหม่`,
        };
      }

      await tx
        .update(vehicleRequests)
        .set({
          vehicleId: data.vehicleId,
          destination: data.destination.trim(),
          purpose: data.purpose.trim(),
          passengerCount: data.passengerCount,
          passengerNames: data.passengerNames,
          estimatedDistanceKm: data.estimatedDistanceKm.toFixed(2),
          departureAt,
          returnAt,
          overnightParking: data.overnightParking,
          overnightLocation:
            data.overnightParking === "OFF_CAMPUS_APPROVED"
              ? data.overnightLocation.trim()
              : null,
          status: "PENDING_CONTROLLER",
          updatedAt: new Date(),
        })
        .where(eq(vehicleRequests.id, existing.id));

      return { ok: true };
    });

    if ("conflictError" in resubmitLockResult && resubmitLockResult.conflictError) {
      return { success: false, error: resubmitLockResult.conflictError };
    }

    await writeApprovalEvent({
      requestId: existing.id,
      step: "REQUESTER_RESUBMIT",
      actorId: user.id,
      action: "SUBMIT",
      comment: "ผู้ขอใช้รถแก้ไขข้อมูลตามหมายเหตุและส่งตรวจสอบใหม่",
    });

    await writeAuditLog({
      actorId: user.id,
      entityType: "VEHICLE_REQUEST",
      entityId: existing.id,
      action: "RESUBMIT_AFTER_REVISION",
      beforeJson: {
        destination: existing.destination,
        purpose: existing.purpose,
        estimatedDistanceKm: existing.estimatedDistanceKm,
        departureAt: existing.departureAt,
        returnAt: existing.returnAt,
      },
      afterJson: {
        destination: data.destination.trim(),
        purpose: data.purpose.trim(),
        estimatedDistanceKm: data.estimatedDistanceKm.toFixed(2),
        departureAt,
        returnAt,
      },
    });

    const [vehicle] = await db
      .select()
      .from(vehicles)
      .where(eq(vehicles.id, data.vehicleId))
      .limit(1);

    const controllers = await db
      .select()
      .from(users)
      .where(and(eq(users.role, "FLEET_CONTROLLER"), eq(users.isActive, true)));

    const depText = new Intl.DateTimeFormat("th-TH", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Asia/Bangkok",
    }).format(departureAt);

    for (const ctrl of controllers) {
      await sendApproverNotification({
        lineUserId: ctrl.lineUserId,
        recipientRoleLabel: "ผู้ควบคุมยานพาหนะ (ส่งแก้ไขใหม่)",
        requestNo: existing.requestNo,
        plateNumber: vehicle?.plateNumber ?? "-",
        requesterName: user.fullName,
        destination: data.destination.trim(),
        departureAtText: depText,
        estimatedDistanceKm: data.estimatedDistanceKm.toFixed(2),
      });
    }

    revalidatePath("/");
    revalidatePath("/approvals");
    revalidatePath(`/requests/${existing.id}`);
    return { success: true, data: { id: existing.id } };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "ไม่สามารถส่งแก้ไขคำขอได้",
    };
  }
}
