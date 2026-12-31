import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { tripLogs, vehicleRequests, users } from "@/db/schema";
import { writeAuditLog } from "@/lib/audit";
import { replyLineMessage } from "@/lib/line-oa";
import { getAllowedDomain } from "@/lib/auth";

interface LineWebhookEvent {
  type: string;
  replyToken?: string;
  source?: {
    type?: string;
    userId?: string;
    groupId?: string;
  };
  message?: {
    type?: string;
    text?: string;
  };
  postback?: {
    data?: string;
  };
}

function verifyLineSignature(rawBody: string, signature: string | null): boolean {
  const secret = process.env.LINE_CHANNEL_SECRET;
  if (!secret || !signature) return false;
  const expected = crypto
    .createHmac("sha256", secret)
    .update(rawBody)
    .digest("base64");
  const expectedBuf = Buffer.from(expected);
  const sigBuf = Buffer.from(signature);
  if (expectedBuf.length !== sigBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, sigBuf);
}

async function fetchGroupMemberName(groupId?: string, userId?: string): Promise<string | null> {
  const token = process.env.LINE_CHANNEL_ACCESS_TOKEN;
  if (!token || !groupId || !userId) return null;
  try {
    const res = await fetch(
      `https://api.line.me/v2/bot/group/${groupId}/member/${userId}`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { displayName?: string };
    return data.displayName ?? null;
  } catch {
    return null;
  }
}

/**
 * LINE OA Webhook endpoint for Fleet Group postback interactions:
 * - Handles "✅ กดรับทราบใบงาน" postback directly inside LINE Group (no web login required).
 * - Never processes legal request approvals from LINE (approvals remain web + Step-up Re-auth only).
 */
export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  const signature = request.headers.get("x-line-signature");

  const requireSig =
    process.env.NODE_ENV === "production" || Boolean(process.env.LINE_CHANNEL_SECRET);
  if (requireSig && !verifyLineSignature(rawBody, signature)) {
    return NextResponse.json({ error: "Invalid LINE signature" }, { status: 401 });
  }

  let payload: { events?: LineWebhookEvent[] };
  try {
    payload = JSON.parse(rawBody) as { events?: LineWebhookEvent[] };
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const appUrl = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");

  for (const event of payload.events ?? []) {
    // Handle text utility commands: #group_id (in group) and #bind email@smkcc.ac.th (in 1-on-1 chat)
    if (event.type === "message" && event.message?.type === "text" && event.message.text) {
      const text = event.message.text.trim();

      if (text.toLowerCase() === "#group_id" && event.source?.groupId && event.replyToken) {
        await replyLineMessage(
          event.replyToken,
          `รหัสกลุ่มไลน์ยานพาหนะ (LINE_FLEET_GROUP_ID):\n${event.source.groupId}\n\nนำรหัสนี้ไปใส่ใน Environment Variable LINE_FLEET_GROUP_ID ได้เลยครับ`
        );
        continue;
      }

      const lower = text.toLowerCase();
      const domain = getAllowedDomain().toLowerCase();
      const isDirectChat = event.source?.type === "user" || !event.source?.groupId;

      // 1-tap Rich Menu button: "ผูก LINE แจ้งเตือน" or bare "#bind"
      if (
        isDirectChat &&
        event.source?.userId &&
        event.replyToken &&
        (lower === "#bind" ||
          lower === "ผูก line แจ้งเตือน" ||
          lower === "ผูกไลน์แจ้งเตือน" ||
          lower === "ผูก line")
      ) {
        const [alreadyBound] = await db
          .select()
          .from(users)
          .where(eq(users.lineUserId, event.source.userId))
          .limit(1);

        if (alreadyBound) {
          await replyLineMessage(
            event.replyToken,
            `✅ บัญชี LINE นี้ผูกรับแจ้งเตือนไว้เรียบร้อยแล้ว\nชื่อ: ${alreadyBound.fullName}\nอีเมล: ${alreadyBound.email}\n\nหากต้องการเปลี่ยนบัญชี ให้พิมพ์อีเมล @${domain} ใหม่ส่งมาได้เลยครับ`
          );
        } else {
          await replyLineMessage(
            event.replyToken,
            `🔔 ผูก LINE รับแจ้งเตือน (ทำครั้งเดียว)\n\nกรุณาพิมพ์อีเมลวิทยาลัยของคุณส่งกลับมาในแชทนี้ได้เลยครับ\nตัวอย่าง: somchai@${domain}`
          );
        }
        continue;
      }

      // Accept either "#bind user@smkcc.ac.th" or bare "user@smkcc.ac.th" in 1-on-1 chat
      const isBareEmail =
        isDirectChat &&
        /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(text);

      if (
        (lower.startsWith("#bind ") || isBareEmail) &&
        event.source?.userId &&
        event.replyToken
      ) {
        const email = (lower.startsWith("#bind ") ? text.slice(6) : text)
          .trim()
          .toLowerCase();
        if (!email.endsWith(`@${domain}`)) {
          await replyLineMessage(
            event.replyToken,
            `❌ อนุญาตให้ผูกเฉพาะอีเมลวิทยาลัย @${domain} เท่านั้นครับ`
          );
          continue;
        }

        const [foundUser] = await db
          .select()
          .from(users)
          .where(eq(users.email, email))
          .limit(1);

        if (!foundUser) {
          await replyLineMessage(
            event.replyToken,
            `❌ ไม่พบอีเมล ${email} ในระบบ\nกรุณาเข้าสู่ระบบหน้าเว็บด้วย Google อย่างน้อย 1 ครั้ง หรือติดต่อ IT เพื่อเพิ่มรายชื่อครับ`
          );
          continue;
        }

        await db
          .update(users)
          .set({ lineUserId: event.source.userId, updatedAt: new Date() })
          .where(eq(users.id, foundUser.id));

        await writeAuditLog({
          actorId: foundUser.id,
          entityType: "USER_LINE_BINDING",
          entityId: foundUser.id,
          action: "LINE_SELF_BIND",
          afterJson: { email: foundUser.email, lineUserId: event.source.userId },
        });

        await replyLineMessage(
          event.replyToken,
          `✅ ผูก LINE แจ้งเตือนเรียบร้อยแล้ว!\nชื่อ: ${foundUser.fullName}\nอีเมล: ${foundUser.email}\n\nระบบจะแจ้งเตือนสถานะคำขอและการอนุมัติเข้าแชทนี้ให้อัตโนมัติครับ`
        );
        continue;
      }
    }

    if (event.type !== "postback" || !event.postback?.data) continue;

    const params = new URLSearchParams(event.postback.data);
    const action = params.get("action");
    const token = params.get("token");

    if (action !== "ack" || !token) continue;

    const [trip] = await db
      .select()
      .from(tripLogs)
      .where(eq(tripLogs.driverAccessToken, token))
      .limit(1);

    if (!trip) continue;

    const [reqRow] = await db
      .select()
      .from(vehicleRequests)
      .where(eq(vehicleRequests.id, trip.requestId))
      .limit(1);

    if (!reqRow) continue;

    const lineName =
      (await fetchGroupMemberName(event.source?.groupId, event.source?.userId)) ??
      trip.driverDisplayName ??
      reqRow.driverName ??
      "พนักงานขับรถ";

    if (reqRow.status === "APPROVED") {
      const now = new Date();
      await db
        .update(tripLogs)
        .set({
          driverLineUserId: event.source?.userId ?? null,
          driverDisplayName: lineName,
          acknowledgedAt: now,
          updatedAt: now,
        })
        .where(eq(tripLogs.id, trip.id));

      await db
        .update(vehicleRequests)
        .set({
          status: "DRIVER_ACKNOWLEDGED",
          driverName: reqRow.driverName || lineName,
          updatedAt: now,
        })
        .where(eq(vehicleRequests.id, reqRow.id));

      await writeAuditLog({
        actorId: null,
        entityType: "TRIP_LOG",
        entityId: reqRow.id,
        action: "DRIVER_LINE_POSTBACK_ACK",
        afterJson: {
          driverLineUserId: event.source?.userId ?? null,
          driverDisplayName: lineName,
          acknowledgedAt: now.toISOString(),
        },
      });
    }

    if (event.replyToken) {
      await replyLineMessage(
        event.replyToken,
        `✅ บันทึกการรับทราบใบงาน ${reqRow.requestNo} โดย ${lineName} เรียบร้อยแล้ว\n\nกรอกเลขไมล์ก่อนออกและเมื่อกลับถึงวิทยาลัยได้ที่ลิงก์นี้ (ไม่ต้องเข้าสู่ระบบ):\n${appUrl}/driver-job/${token}`
      );
    }
  }

  return NextResponse.json({ ok: true });
}
