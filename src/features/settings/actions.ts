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
  role: z.enum([
    "REQUESTER",
    "DRIVER",
    "FLEET_CONTROLLER",
    "APPROVER",
    "AUDITOR_EXEC",
    "SYSTEM_ADMIN",
  ]),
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
    const actor = await requireRole(["FLEET_CONTROLLER", "APPROVER", "SYSTEM_ADMIN"]);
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
    const actor = await requireRole(["FLEET_CONTROLLER", "APPROVER", "SYSTEM_ADMIN"]);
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
  role: "REQUESTER" | "DRIVER" | "FLEET_CONTROLLER" | "APPROVER" | "AUDITOR_EXEC" | "SYSTEM_ADMIN";
  approverLevel: "SUPERVISOR_DEPUTY" | "DIRECTOR" | null;
  lineUserId?: string;
}): Promise<ActionResult<{ updated: boolean }>> {
  try {
    const actor = await requireRole(["SYSTEM_ADMIN"]);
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
    const actor = await requireRole(["FLEET_CONTROLLER", "SYSTEM_ADMIN"]);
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
    const actor = await requireRole(["FLEET_CONTROLLER", "SYSTEM_ADMIN"]);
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

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

const DEPT_ID_MAP: Record<string, string> = {
  "1": "สำนักงานผู้อำนวยการ",
  "2": "สำนักงานวิชาการ",
  "3": "ศูนย์วิจัยและนวัตกรรม",
};

function buildFullName(title: string, firstName: string, lastName: string): string {
  const cleanTitle = title.trim();
  let cleanFirst = firstName.trim();
  const cleanLast = lastName.trim();

  if (cleanTitle && cleanFirst.startsWith(cleanTitle)) {
    cleanFirst = cleanFirst.slice(cleanTitle.length).trim();
  }
  return `${cleanTitle}${cleanFirst}${cleanLast ? ` ${cleanLast}` : ""}`.trim();
}

export async function importPersonnelCsvAction(
  formData: FormData
): Promise<ActionResult<{ created: number; updated: number; skipped: number }>> {
  try {
    const actor = await requireRole(["SYSTEM_ADMIN"]);
    const file = formData.get("file");

    if (!(file instanceof File) || file.size === 0) {
      return { success: false, error: "กรุณาเลือกไฟล์ CSV บุคลากร" };
    }
    if (file.size > 2 * 1024 * 1024) {
      return { success: false, error: "ขนาดไฟล์ต้องไม่เกิน 2 MB" };
    }

    const rawText = (await file.text()).replace(/^\uFEFF/, "");
    const lines = rawText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    if (lines.length < 2) {
      return { success: false, error: "ไฟล์ CSV ไม่มีข้อมูลบุคลากร" };
    }

    const headers = parseCsvLine(lines[0] ?? "").map((h) => h.toLowerCase());
    const idx = (name: string) => headers.indexOf(name);

    const emailIdx = idx("email");
    if (emailIdx === -1) {
      return { success: false, error: "ไม่พบคอลัมน์ email ในไฟล์ CSV" };
    }

    const titleIdx = idx("title");
    const firstNameIdx = idx("first_name");
    const lastNameIdx = idx("last_name");
    const fullNameIdx = idx("full_name");
    const positionIdx = idx("position");
    const departmentIdx = idx("department");
    const deptIdIdx = idx("department_id");
    const statusIdx = idx("status");

    let created = 0;
    let updated = 0;
    let skipped = 0;

    for (let r = 1; r < lines.length; r++) {
      const cols = parseCsvLine(lines[r] ?? "");
      const email = (cols[emailIdx] ?? "").trim().toLowerCase();
      if (!email || !email.includes("@")) {
        skipped++;
        continue;
      }

      const fullName =
        fullNameIdx !== -1 && cols[fullNameIdx]
          ? cols[fullNameIdx].trim()
          : buildFullName(
              titleIdx !== -1 ? (cols[titleIdx] ?? "") : "",
              firstNameIdx !== -1 ? (cols[firstNameIdx] ?? "") : "",
              lastNameIdx !== -1 ? (cols[lastNameIdx] ?? "") : ""
            );

      if (!fullName) {
        skipped++;
        continue;
      }

      const position = positionIdx !== -1 ? (cols[positionIdx] ?? "").trim() : "";
      const rawDept = departmentIdx !== -1 ? (cols[departmentIdx] ?? "").trim() : "";
      const rawDeptId = deptIdIdx !== -1 ? (cols[deptIdIdx] ?? "").trim() : "";
      const department = rawDept || DEPT_ID_MAP[rawDeptId] || position;

      const statusRaw = statusIdx !== -1 ? (cols[statusIdx] ?? "").trim() : "";
      const isActive = !statusRaw || statusRaw === "ปฏิบัติงาน";

      const [existing] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, email))
        .limit(1);

      if (existing) {
        await db
          .update(users)
          .set({
            fullName,
            position,
            department,
            isActive,
            updatedAt: new Date(),
          })
          .where(eq(users.id, existing.id));
        updated++;
      } else {
        await db.insert(users).values({
          email,
          fullName,
          position,
          department,
          role: "REQUESTER",
          isActive,
        });
        created++;
      }
    }

    await writeAuditLog({
      actorId: actor.id,
      entityType: "USER_RBAC",
      entityId: actor.id,
      action: "IMPORT_PERSONNEL_CSV",
      afterJson: { fileName: file.name, created, updated, skipped },
    });

    revalidatePath("/settings");
    revalidatePath("/requests/new");
    return { success: true, data: { created, updated, skipped } };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "ไม่สามารถนำเข้าไฟล์ CSV ได้",
    };
  }
}

export async function toggleStaffActiveAction(
  userId: string,
  nextActive: boolean
): Promise<ActionResult<{ isActive: boolean }>> {
  try {
    const actor = await requireRole(["SYSTEM_ADMIN"]);
    if (actor.id === userId && !nextActive) {
      return { success: false, error: "ไม่สามารถปิดใช้งานบัญชีของตัวเองได้" };
    }

    const [before] = await db
      .select()
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (!before) return { success: false, error: "ไม่พบบุคลากรในระบบ" };

    await db
      .update(users)
      .set({ isActive: nextActive, updatedAt: new Date() })
      .where(eq(users.id, userId));

    await writeAuditLog({
      actorId: actor.id,
      entityType: "USER_RBAC",
      entityId: userId,
      action: nextActive ? "ACTIVATE_USER" : "DEACTIVATE_USER",
      beforeJson: { isActive: before.isActive, email: before.email },
      afterJson: { isActive: nextActive, email: before.email },
    });

    revalidatePath("/settings");
    revalidatePath("/requests/new");
    return { success: true, data: { isActive: nextActive } };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "ไม่สามารถเปลี่ยนสถานะบุคลากรได้",
    };
  }
}
