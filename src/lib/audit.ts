import { db } from "@/db";
import { auditLogs, approvalEvents } from "@/db/schema";

export async function writeAuditLog(input: {
  actorId?: string | null;
  entityType: string;
  entityId: string;
  action: string;
  beforeJson?: unknown;
  afterJson?: unknown;
  reason?: string | null;
  ipAddress?: string | null;
}) {
  await db.insert(auditLogs).values({
    actorId: input.actorId ?? null,
    entityType: input.entityType,
    entityId: input.entityId,
    action: input.action,
    beforeJson: input.beforeJson ?? null,
    afterJson: input.afterJson ?? null,
    reason: input.reason ?? null,
    ipAddress: input.ipAddress ?? null,
  });
}

export async function writeApprovalEvent(input: {
  requestId: string;
  step: string;
  actorId: string;
  action:
    | "SUBMIT"
    | "APPROVE"
    | "REJECT"
    | "RETURN_FOR_REVISION"
    | "OVERRIDE"
    | "VOID"
    | "CANCEL"
    | "SUPERSEDE";
  comment?: string | null;
  reauthMethod?: string | null;
  reauthVerifiedAt?: Date | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}) {
  await db.insert(approvalEvents).values({
    requestId: input.requestId,
    step: input.step,
    actorId: input.actorId,
    action: input.action,
    comment: input.comment ?? null,
    reauthMethod: input.reauthMethod ?? null,
    reauthVerifiedAt: input.reauthVerifiedAt ?? null,
    ipAddress: input.ipAddress ?? null,
    userAgent: input.userAgent ?? null,
  });
}
