import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import { createSessionCookie, isDevAuthEnabled } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";

const devLoginSchema = z.object({
  email: z.string().email(),
});

export async function POST(request: NextRequest) {
  if (!isDevAuthEnabled()) {
    return NextResponse.json(
      { error: "Dev Role Switcher is disabled in production." },
      { status: 403 }
    );
  }

  const body: unknown = await request.json();
  const parsed = devLoginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid email" }, { status: 400 });
  }

  const email = parsed.data.email.toLowerCase();
  let [user] = await db
    .select()
    .from(users)
    .where(eq(users.email, email))
    .limit(1);

  if (!user && email === "admin@smkcc.ac.th") {
    const [created] = await db
      .insert(users)
      .values({
        email: "admin@smkcc.ac.th",
        fullName: "แอดมินระบบ (งานเทคโนโลยีสารสนเทศ)",
        position: "นักวิชาการคอมพิวเตอร์",
        department: "งานเทคโนโลยีสารสนเทศ",
        role: "SYSTEM_ADMIN",
        isActive: true,
      })
      .returning();
    user = created;
  }

  if (!user) {
    return NextResponse.json({ error: "Seeded user not found" }, { status: 404 });
  }

  if (!user.isActive) {
    return NextResponse.json(
      { error: "บัญชีนี้ถูกปิดใช้งานอยู่ (สามารถเปิดใช้งานใหม่ได้ในหน้าตั้งค่าด้วยสิทธิ์แอดมินระบบ)" },
      { status: 403 }
    );
  }

  await createSessionCookie(user.id, user.email, user.role);
  await writeAuditLog({
    actorId: user.id,
    entityType: "AUTH",
    entityId: user.id,
    action: "DEV_ROLE_SWITCH",
    afterJson: { email: user.email, role: user.role },
  });

  return NextResponse.json({ ok: true, user: { email: user.email, role: user.role } });
}
