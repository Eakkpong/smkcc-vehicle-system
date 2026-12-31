"use server";

import crypto from "crypto";
import { revalidatePath } from "next/cache";
import { and, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import { vehicleRequests, vehicles, users, tripLogs, delegations } from "@/db/schema";
import { requireUser, verifyStepUpForUser } from "@/lib/auth";
import {
  ACTIVE_BOOKING_STATUSES,
  getNextApprovalTransition,
  hasTimeOverlap,
} from "@/lib/domain-rules";
import { writeApprovalEvent, writeAuditLog } from "@/lib/audit";
import { freezeDocumentSnapshot } from "@/features/documents/pdf-generator";
import {
  sendApproverNotification,
  sendFleetGroupJobDispatch,
  sendStatusAlert,
} from "@/lib/line-oa";
import { approvalDecisionSchema } from "@/features/requests/schemas";
import type { ActionResult } from "@/features/requests/actions";

function formatTh(d: Date): string {
  return new Intl.DateTimeFormat("th-TH", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Bangkok",
  }).format(d);
}

export async function processApprovalAction(input: {
  requestId: string;
  decision: "APPROVE" | "REJECT" | "RETURN_FOR_REVISION";
  comment?: string;
  assignedVehicleId?: string;
  assignedDriverId?: string;
  driverName?: string;
}): Promise<ActionResult<{ newStatus: string }>> {
  try {
    const user = await requireUser();
    const parsed = approvalDecisionSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? "ข้อมูลการอนุมัติไม่ถูกต้อง",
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

    // Check active delegation (ผู้รักษาราชการแทน) for this user
    const now = new Date();
    const activeDelegations = await db
      .select()
      .from(delegations)
      .where(
        and(
          eq(delegations.delegateeId, user.id),
          eq(delegations.isActive, true),
          lte(delegations.effectiveFrom, now),
          gte(delegations.expiresAt, now)
        )
      );

    const matchingDelegation = activeDelegations.find(
      (d) =>
        (reqRow.status === "PENDING_SUPERVISOR" && d.approverLevel === "SUPERVISOR_DEPUTY") ||
        (reqRow.status === "PENDING_DIRECTOR" && d.approverLevel === "DIRECTOR")
    );

    const transition = getNextApprovalTransition(
      reqRow.status,
      user.role,
      user.approverLevel,
      matchingDelegation?.approverLevel ?? null
    );

    if (!transition.allowed || !transition.nextStatus || !transition.stepName) {
      return {
        success: false,
        error: transition.error ?? "คุณไม่มีสิทธิ์อนุมัติในขั้นตอนนี้",
      };
    }

    // Security Rule: Require step-up re-authentication (re-auth/OTP/MFA) at approval time
    const stepUp = await verifyStepUpForUser(user.id);
    if (!stepUp.verified) {
      return {
        success: false,
        error:
          "STEP_UP_REQUIRED: กรุณายืนยันตัวตนซ้ำ (Re-auth / OTP) ก่อนกดอนุมัติหรือไม่อนุมัติ",
      };
    }

    const isReturn = parsed.data.decision === "RETURN_FOR_REVISION";
    if (isReturn) {
      if (reqRow.status !== "PENDING_CONTROLLER") {
        return {
          success: false,
          error: "การตีกลับให้แก้ไขสามารถทำได้ในขั้นผู้ควบคุมยานพาหนะ",
        };
      }
      if (!parsed.data.comment || parsed.data.comment.trim().length < 5) {
        return {
          success: false,
          error: "กรุณาระบุหมายเหตุสิ่งที่ต้องแก้ไขอย่างน้อย 5 ตัวอักษร",
        };
      }
    }

    const isApprove = parsed.data.decision === "APPROVE";
    const nextStatus = isReturn
      ? "RETURNED_FOR_REVISION"
      : isApprove
        ? transition.nextStatus
        : "REJECTED";

    const delegationNote = matchingDelegation
      ? `[ผู้รักษาราชการแทน ตามคำสั่งเลขที่ ${matchingDelegation.orderReferenceNo}] `
      : "";
    const finalComment = `${delegationNote}${parsed.data.comment ?? ""}`.trim() || null;

    let resolvedVehicleId = reqRow.vehicleId;
    let vehicleReassignNote = "";
    let oldPlateNumber = "";
    let newPlateNumber = "";

    let resolvedDriverId = reqRow.assignedDriverId;
    let resolvedDriverName = reqRow.driverName;

    if (user.role === "FLEET_CONTROLLER" && isApprove) {
      if (parsed.data.assignedVehicleId && parsed.data.assignedVehicleId !== reqRow.vehicleId) {
        const [oldVehicle] = await db
          .select()
          .from(vehicles)
          .where(eq(vehicles.id, reqRow.vehicleId))
          .limit(1);
        const [newVehicle] = await db
          .select()
          .from(vehicles)
          .where(eq(vehicles.id, parsed.data.assignedVehicleId))
          .limit(1);

        if (!newVehicle) {
          return { success: false, error: "ไม่พบรถราชการที่เลือกเปลี่ยนในระบบ" };
        }

        // Concurrency-safe conflict check on the newly assigned vehicle
        const conflictCheck = await db.transaction(async (tx) => {
          await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${newVehicle.id}))`);
          const activeOnNew = await tx
            .select()
            .from(vehicleRequests)
            .where(
              and(
                eq(vehicleRequests.vehicleId, newVehicle.id),
                inArray(vehicleRequests.status, [...ACTIVE_BOOKING_STATUSES])
              )
            );
          const conflict = activeOnNew.find(
            (item) =>
              item.id !== reqRow.id &&
              hasTimeOverlap(reqRow.departureAt, reqRow.returnAt, item.departureAt, item.returnAt)
          );
          if (conflict) {
            return {
              error: `ไม่สามารถเปลี่ยนเป็นรถ ${newVehicle.plateNumber} ได้ เนื่องจากคิวชนกับคำขอ ${conflict.requestNo}`,
            };
          }
          return { ok: true };
        });

        if ("error" in conflictCheck && conflictCheck.error) {
          return { success: false, error: conflictCheck.error };
        }

        resolvedVehicleId = newVehicle.id;
        oldPlateNumber = oldVehicle?.plateNumber ?? reqRow.vehicleId;
        newPlateNumber = newVehicle.plateNumber;
        vehicleReassignNote = `[ผู้ควบคุมยานพาหนะจัดเปลี่ยนรถจาก ${oldPlateNumber} → ${newPlateNumber}] `;
      }

      if (parsed.data.assignedDriverId) {
        const [driverUser] = await db
          .select()
          .from(users)
          .where(eq(users.id, parsed.data.assignedDriverId))
          .limit(1);
        if (driverUser) {
          resolvedDriverId = driverUser.id;
          resolvedDriverName = driverUser.fullName;
        }
      } else if (parsed.data.driverName?.trim()) {
        resolvedDriverName = parsed.data.driverName.trim();
      }
    }

    const finalCommentWithVehicle =
      `${vehicleReassignNote}${finalComment ?? ""}`.trim() || null;

    const isFinalApproval = isApprove && nextStatus === "APPROVED";

    await db
      .update(vehicleRequests)
      .set({
        vehicleId: resolvedVehicleId,
        status: nextStatus,
        revisionComment: isReturn ? parsed.data.comment?.trim() ?? null : reqRow.revisionComment,
        assignedDriverId: resolvedDriverId,
        driverName: resolvedDriverName,
        estimatedDistanceFrozenAt: isFinalApproval
          ? new Date()
          : reqRow.estimatedDistanceFrozenAt,
        updatedAt: new Date(),
      })
      .where(eq(vehicleRequests.id, reqRow.id));

    await writeApprovalEvent({
      requestId: reqRow.id,
      step: transition.stepName,
      actorId: user.id,
      action: isReturn ? "RETURN_FOR_REVISION" : isApprove ? "APPROVE" : "REJECT",
      comment: finalCommentWithVehicle,
      reauthMethod: stepUp.method ?? "REAUTH",
      reauthVerifiedAt: stepUp.verifiedAt ?? new Date(),
    });

    await writeAuditLog({
      actorId: user.id,
      entityType: "VEHICLE_REQUEST",
      entityId: reqRow.id,
      action: isReturn
        ? "RETURN_FOR_REVISION"
        : isApprove
          ? `APPROVE_${transition.stepName}`
          : `REJECT_${transition.stepName}`,
      beforeJson: {
        status: reqRow.status,
        vehicleId: reqRow.vehicleId,
        ...(oldPlateNumber ? { plateNumber: oldPlateNumber } : {}),
      },
      afterJson: {
        status: nextStatus,
        vehicleId: resolvedVehicleId,
        ...(newPlateNumber ? { plateNumber: newPlateNumber } : {}),
        assignedDriverId: resolvedDriverId,
        driverName: resolvedDriverName,
        delegationOrderNo: matchingDelegation?.orderReferenceNo ?? null,
      },
      reason: finalCommentWithVehicle,
    });

    // Notify requester via LINE OA if Fleet Controller reassigned the vehicle
    if (vehicleReassignNote && isApprove) {
      const [requester] = await db
        .select()
        .from(users)
        .where(eq(users.id, reqRow.requesterId))
        .limit(1);

      await sendStatusAlert({
        lineUserId: requester?.lineUserId,
        title: `คำขอใช้รถ ${reqRow.requestNo} มีการปรับเปลี่ยนรถ`,
        detail: `ผู้ควบคุมยานพาหนะจัดเปลี่ยนรถจาก ${oldPlateNumber} เป็น ${newPlateNumber} และส่งต่อเพื่ออนุมัติแล้ว`,
        deepLinkPath: `/requests/${reqRow.id}`,
      });
    }

    // Notify requester via LINE OA when returned for revision
    if (isReturn) {
      const [requester] = await db
        .select()
        .from(users)
        .where(eq(users.id, reqRow.requesterId))
        .limit(1);

      await sendStatusAlert({
        lineUserId: requester?.lineUserId,
        title: `⚠️ คำขอใช้รถ ${reqRow.requestNo} ถูกตีกลับให้แก้ไข`,
        detail: `หมายเหตุจากผู้ควบคุมรถ: ${parsed.data.comment?.trim() ?? "-"}`,
        deepLinkPath: `/requests/${reqRow.id}/edit`,
      });
    }

    // Notify next approver via personal LINE OA when forwarding to Deputy or Director
    if (isApprove && (nextStatus === "PENDING_SUPERVISOR" || nextStatus === "PENDING_DIRECTOR")) {
      const targetLevel =
        nextStatus === "PENDING_SUPERVISOR" ? "SUPERVISOR_DEPUTY" : "DIRECTOR";
      const recipientRoleLabel =
        nextStatus === "PENDING_SUPERVISOR" ? "รองผู้อำนวยการ" : "ผู้อำนวยการ";

      const [vehicle] = await db
        .select()
        .from(vehicles)
        .where(eq(vehicles.id, resolvedVehicleId))
        .limit(1);

      const [requester] = await db
        .select()
        .from(users)
        .where(eq(users.id, reqRow.requesterId))
        .limit(1);

      const nextApprovers = await db
        .select()
        .from(users)
        .where(
          and(
            eq(users.role, "APPROVER"),
            eq(users.approverLevel, targetLevel),
            eq(users.isActive, true)
          )
        );

      for (const approver of nextApprovers) {
        await sendApproverNotification({
          lineUserId: approver.lineUserId,
          recipientRoleLabel,
          requestNo: reqRow.requestNo,
          plateNumber: vehicle?.plateNumber ?? "-",
          requesterName: requester?.fullName ?? "-",
          destination: reqRow.destination,
          departureAtText: formatTh(reqRow.departureAt),
          estimatedDistanceKm: reqRow.estimatedDistanceKm,
        });
      }
    }

    // Final Director Approval Side-Effects:
    // 1. Initialize Trip Log for Driver Ack + Check-out/Check-in
    // 2. Freeze immutable Annex Form 3 PDF Snapshot + SHA-256 + QR Code
    // 3. Dispatch Official Job Card to Fleet LINE Group (ไลน์กลุ่มยานพาหนะ)
    if (isFinalApproval) {
      const driverAccessToken = crypto.randomBytes(32).toString("hex");
      await db
        .insert(tripLogs)
        .values({
          requestId: reqRow.id,
          vehicleId: reqRow.vehicleId,
          driverAccessToken,
          driverDisplayName: resolvedDriverName || null,
        })
        .onConflictDoUpdate({
          target: tripLogs.requestId,
          set: {
            driverAccessToken,
            driverDisplayName: resolvedDriverName || null,
            updatedAt: new Date(),
          },
        });

      await freezeDocumentSnapshot({
        requestId: reqRow.id,
        formType: "ANNEX_3",
        actorId: user.id,
      });

      const [vehicle] = await db
        .select()
        .from(vehicles)
        .where(eq(vehicles.id, resolvedVehicleId))
        .limit(1);

      const [requester] = await db
        .select()
        .from(users)
        .where(eq(users.id, reqRow.requesterId))
        .limit(1);

      await sendFleetGroupJobDispatch({
        requestId: reqRow.id,
        requestNo: reqRow.requestNo,
        driverAccessToken,
        vehicleName: vehicle?.name ?? "รถราชการ",
        plateNumber: vehicle?.plateNumber ?? "-",
        driverName: resolvedDriverName || "รอระบุ",
        requesterName: requester?.fullName ?? "-",
        destination: reqRow.destination,
        purpose: reqRow.purpose,
        departureAtText: formatTh(reqRow.departureAt),
        returnAtText: formatTh(reqRow.returnAt),
        estimatedDistanceKm: reqRow.estimatedDistanceKm,
      });

      await sendStatusAlert({
        lineUserId: requester?.lineUserId,
        title: `คำขอใช้รถ ${reqRow.requestNo} ได้รับการอนุมัติแล้ว`,
        detail: `ระบบส่งใบงานให้พนักงานขับรถ (${resolvedDriverName || "-"}) ในไลน์กลุ่มยานพาหนะแล้ว`,
        deepLinkPath: `/requests/${reqRow.id}`,
      });
    }

    revalidatePath("/");
    revalidatePath("/requests");
    revalidatePath(`/requests/${reqRow.id}`);
    revalidatePath("/approvals");
    revalidatePath(`/trips/${reqRow.id}`);

    return { success: true, data: { newStatus: nextStatus } };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "เกิดข้อผิดพลาดในการอนุมัติ",
    };
  }
}

export async function resendFleetGroupJobAction(
  requestId: string
): Promise<ActionResult<{ sent: boolean }>> {
  try {
    const user = await requireUser();
    if (user.role !== "FLEET_CONTROLLER") {
      return { success: false, error: "เฉพาะผู้ควบคุมยานพาหนะเท่านั้นที่ส่งใบงานซ้ำได้" };
    }

    const [reqRow] = await db
      .select()
      .from(vehicleRequests)
      .where(eq(vehicleRequests.id, requestId))
      .limit(1);

    if (!reqRow) {
      return { success: false, error: "ไม่พบคำขอใช้รถ" };
    }

    if (!["APPROVED", "DRIVER_ACKNOWLEDGED", "IN_USE"].includes(reqRow.status)) {
      return { success: false, error: "ส่งใบงานซ้ำได้เฉพาะคำขอที่อนุมัติแล้วหรือกำลังเดินทาง" };
    }

    const [trip] = await db
      .select()
      .from(tripLogs)
      .where(eq(tripLogs.requestId, reqRow.id))
      .limit(1);

    if (!trip?.driverAccessToken) {
      return { success: false, error: "ไม่พบลิงก์ใบงานของพนักงานขับรถ" };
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

    await sendFleetGroupJobDispatch({
      requestId: reqRow.id,
      requestNo: reqRow.requestNo,
      driverAccessToken: trip.driverAccessToken,
      vehicleName: vehicle?.name ?? "รถราชการ",
      plateNumber: vehicle?.plateNumber ?? "-",
      driverName: trip.driverDisplayName || reqRow.driverName || "รอระบุ",
      requesterName: requester?.fullName ?? "-",
      destination: reqRow.destination,
      purpose: reqRow.purpose,
      departureAtText: formatTh(reqRow.departureAt),
      returnAtText: formatTh(reqRow.returnAt),
      estimatedDistanceKm: reqRow.estimatedDistanceKm,
    });

    await writeAuditLog({
      actorId: user.id,
      entityType: "VEHICLE_REQUEST",
      entityId: reqRow.id,
      action: "RESEND_LINE_DRIVER_JOB",
      afterJson: { requestNo: reqRow.requestNo },
    });

    return { success: true, data: { sent: true } };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "ไม่สามารถส่งใบงานซ้ำเข้า LINE ได้",
    };
  }
}
