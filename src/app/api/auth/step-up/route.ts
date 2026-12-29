import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createStepUpCookie, getCurrentUser, isDevAuthEnabled } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";

const stepUpSchema = z.object({
  confirmEmail: z.string().email(),
  pinOrOtp: z.string().min(4).max(12),
});

/**
 * Step-up re-authentication endpoint for approval signing.
 * Security Rule:
 * - In PRODUCTION, simplified PIN/OTP is strictly disabled; approvers MUST re-authenticate
 *   via Google Workspace OAuth prompt=login (/api/auth/google?stepup=1).
 * - In local development (ENABLE_DEV_AUTH=true & NODE_ENV!==production), allows local testing.
 */
export async function POST(request: NextRequest) {
  if (!isDevAuthEnabled()) {
    return NextResponse.json(
      {
        error:
          "ในโหมด Production ต้องยืนยันตัวตนซ้ำผ่าน Google Workspace (Re-auth ผ่าน Google) เท่านั้น",
      },
      { status: 403 }
    );
  }

  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (user.role !== "APPROVER" && user.role !== "FLEET_CONTROLLER") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body: unknown = await request.json();
  const parsed = stepUpSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "กรุณากรอกอีเมลและรหัสยืนยันตัวตน (อย่างน้อย 4 หลัก)" },
      { status: 400 }
    );
  }

  if (parsed.data.confirmEmail.trim().toLowerCase() !== user.email.toLowerCase()) {
    return NextResponse.json(
      { error: "อีเมลยืนยันตัวตนไม่ตรงกับบัญชีที่เข้าสู่ระบบ" },
      { status: 400 }
    );
  }

  await createStepUpCookie(user.id, "DEV_EMAIL_REAUTH_PIN");
  await writeAuditLog({
    actorId: user.id,
    entityType: "AUTH",
    entityId: user.id,
    action: "STEP_UP_VERIFIED",
    afterJson: { method: "DEV_EMAIL_REAUTH_PIN" },
  });

  return NextResponse.json({ ok: true, expiresInSeconds: 300 });
}
