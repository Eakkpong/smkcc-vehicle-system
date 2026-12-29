"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { delegations, users, routeCatalog } from "@/db/schema";
import { requireRole } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import type { ActionResult } from "@/features/requests/actions";

const createDelegationSchema = z.object({
  delegatorId: z.string().uuid("กรุณาเลือกผู้มอบอำนาจ"),
  delegateeId: z.string().uuid("กรุณาเลือกผู้รักษาราชการแทน"),
  approverLevel: z.enum(["SUPERVISOR_DEPUTY", "DIRECTOR"]),
  orderReferenceNo: z.string().min(3, "กรุณาระบุเลขที่คำสั่งแต่งตั้ง").max(128),
  effectiveFrom: z.string().min(1),
  expiresAt: z.string().min(1),
});

const updateStaffSchema = z.object({
  userId: z.string().uuid(),
  role: z.enum(["REQUESTER", "DRIVER", "FLEET_CONTROLLER", "APPROVER", "AUDITOR_EXEC"]),
  approverLevel: z.enum(["SUPERVISOR_DEPUTY", "DIRECTOR"]).nullable(),
  lineUserId: z.string().max(128).optional().default(""),
});

export async function createDelegationAction(input: {
  delegatorId: string;
  delegateeId: string;
  approverLevel: "SUPERVISOR_DEPUTY" | "DIRECTOR";
  orderReferenceNo: string;
  effectiveFrom: string;
  expiresAt: string;
}): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireRole(["FLEET_CONTROLLER", "APPROVER"]);
    const parsed = createDelegationSchema.safeParse(input);
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" };
    }

    const from = new Date(parsed.data.effectiveFrom);
    const to = new Date(parsed.data.expiresAt);
    if (to.getTime() <= from.getTime()) {
      return { success: false, error: "วันหมดอายุต้องมากกว่าวันเริ่มมีผล" };
    }

    const [created] = await db
      .insert(delegations)
      .values({
        delegatorId: parsed.data.delegatorId,
        delegateeId: parsed.data.delegateeId,
        approverLevel: parsed.data.approverLevel,
        orderReferenceNo: parsed.data.orderReferenceNo.trim(),
        effectiveFrom: from,
        expiresAt: to,
        isActive: true,
        createdById: actor.id,
      })
      .returning();

    await writeAuditLog({
      actorId: actor.id,
      entityType: "DELEGATION",
      entityId: created?.id ?? "",
      action: "CREATE_DELEGATION",
      afterJson: {
        orderReferenceNo: parsed.data.orderReferenceNo.trim(),
        approverLevel: parsed.data.approverLevel,
        delegateeId: parsed.data.delegateeId,
        effectiveFrom: from.toISOString(),
        expiresAt: to.toISOString(),
      },
    });

    revalidatePath("/settings");
    revalidatePath("/approvals");
    return { success: true, data: { id: created?.id ?? "" } };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "ไม่สามารถบันทึกคำสั่งรักษาราชการแทนได้",
    };
  }
}

export async function revokeDelegationAction(
  delegationId: string
): Promise<ActionResult<{ revoked: boolean }>> {
  try {
    const actor = await requireRole(["FLEET_CONTROLLER", "APPROVER"]);
    await db
      .update(delegations)
      .set({ isActive: false })
      .where(eq(delegations.id, delegationId));

    await writeAuditLog({
      actorId: actor.id,
      entityType: "DELEGATION",
      entityId: delegationId,
      action: "REVOKE_DELEGATION",
      afterJson: { isActive: false },
    });

    revalidatePath("/settings");
    revalidatePath("/approvals");
    return { success: true, data: { revoked: true } };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "ไม่สามารถยกเลิกสิทธิ์ได้",
    };
  }
}

export async function updateStaffRoleAndLineAction(input: {
  userId: string;
  role: "REQUESTER" | "DRIVER" | "FLEET_CONTROLLER" | "APPROVER" | "AUDITOR_EXEC";
  approverLevel: "SUPERVISOR_DEPUTY" | "DIRECTOR" | null;
  lineUserId?: string;
}): Promise<ActionResult<{ updated: boolean }>> {
  try {
    const actor = await requireRole(["FLEET_CONTROLLER"]);
    const parsed = updateStaffSchema.safeParse(input);
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" };
    }

    const [before] = await db
      .select()
      .from(users)
      .where(eq(users.id, parsed.data.userId))
      .limit(1);

    if (!before) return { success: false, error: "ไม่พบบุคลากรในระบบ" };

    const normalizedApproverLevel =
      parsed.data.role === "APPROVER" ? parsed.data.approverLevel : null;

    await db
      .update(users)
      .set({
        role: parsed.data.role,
        approverLevel: normalizedApproverLevel,
        lineUserId: parsed.data.lineUserId.trim() || null,
        updatedAt: new Date(),
      })
      .where(eq(users.id, parsed.data.userId));

    await writeAuditLog({
      actorId: actor.id,
      entityType: "USER_RBAC",
      entityId: parsed.data.userId,
      action: "UPDATE_ROLE_AND_LINE",
      beforeJson: {
        role: before.role,
        approverLevel: before.approverLevel,
        lineUserId: before.lineUserId,
      },
      afterJson: {
        role: parsed.data.role,
        approverLevel: normalizedApproverLevel,
        lineUserId: parsed.data.lineUserId.trim() || null,
      },
    });

    revalidatePath("/settings");
    return { success: true, data: { updated: true } };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "ไม่สามารถอัปเดตสิทธิ์บุคลากรได้",
    };
  }
}

const routeCatalogSchema = z.object({
  name: z.string().min(3, "กรุณาระบุชื่อเส้นทาง").max(255),
  origin: z.string().min(2).max(255),
  destination: z.string().min(2).max(255),
  standardDistanceKm: z.coerce.number().positive("ระยะทางมาตรฐานต้องมากกว่า 0"),
  isRoundTrip: z.boolean().default(true),
  notes: z.string().max(1000).optional().default(""),
});

export async function createRouteCatalogAction(input: {
  name: string;
  origin: string;
  destination: string;
  standardDistanceKm: number;
  isRoundTrip: boolean;
  notes?: string;
}): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireRole(["FLEET_CONTROLLER"]);
    const parsed = routeCatalogSchema.safeParse(input);
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues[0]?.message ?? "ข้อมูลเส้นทางไม่ถูกต้อง" };
    }

    const [created] = await db
      .insert(routeCatalog)
      .values({
        name: parsed.data.name.trim(),
        origin: parsed.data.origin.trim(),
        destination: parsed.data.destination.trim(),
        standardDistanceKm: parsed.data.standardDistanceKm.toFixed(2),
        isRoundTrip: parsed.data.isRoundTrip,
        notes: parsed.data.notes.trim() || null,
        isActive: true,
      })
      .returning();

    await writeAuditLog({
      actorId: actor.id,
      entityType: "ROUTE_CATALOG",
      entityId: created?.id ?? "",
      action: "CREATE_ROUTE",
      afterJson: {
        name: parsed.data.name.trim(),
        standardDistanceKm: parsed.data.standardDistanceKm,
      },
    });

    revalidatePath("/settings");
    revalidatePath("/requests/new");
    return { success: true, data: { id: created?.id ?? "" } };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "ไม่สามารถเพิ่มเส้นทางมาตรฐานได้",
    };
  }
}

export async function toggleRouteCatalogAction(
  routeId: string,
  nextActive: boolean
): Promise<ActionResult<{ isActive: boolean }>> {
  try {
    const actor = await requireRole(["FLEET_CONTROLLER"]);
    await db
      .update(routeCatalog)
      .set({ isActive: nextActive })
      .where(eq(routeCatalog.id, routeId));

    await writeAuditLog({
      actorId: actor.id,
      entityType: "ROUTE_CATALOG",
      entityId: routeId,
      action: nextActive ? "ENABLE_ROUTE" : "DISABLE_ROUTE",
      afterJson: { isActive: nextActive },
    });

    revalidatePath("/settings");
    revalidatePath("/requests/new");
    return { success: true, data: { isActive: nextActive } };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "ไม่สามารถเปลี่ยนสถานะเส้นทางได้",
    };
  }
}
