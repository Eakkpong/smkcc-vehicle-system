/**
 * LINE OA Messaging API dispatcher for SMKCC Vehicle System.
 *
 * Security Rule:
 * - LINE OA is strictly for notifications and deep links back to authenticated web views.
 * - Never treat a raw LINE button click as final legal approval.
 */

const LINE_PUSH_ENDPOINT = "https://api.line.me/v2/bot/message/push";

function getAppUrl(): string {
  return (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
}

async function pushLineMessages(to: string, messages: unknown[]): Promise<boolean> {
  const token = process.env.LINE_CHANNEL_ACCESS_TOKEN;
  if (!token || !to) {
    console.info("[LINE OA - DRY RUN]", { to, messages });
    return false;
  }

  try {
    const res = await fetch(LINE_PUSH_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ to, messages }),
    });

    if (!res.ok) {
      const body = await res.text();
      console.error("[LINE OA ERROR]", res.status, body);
      return false;
    }

    return true;
  } catch (err) {
    console.error("[LINE OA FETCH ERROR]", err);
    return false;
  }
}

export interface FleetJobDispatchPayload {
  requestId: string;
  requestNo: string;
  driverAccessToken: string;
  vehicleName: string;
  plateNumber: string;
  driverName: string;
  requesterName: string;
  destination: string;
  purpose: string;
  departureAtText: string;
  returnAtText: string;
  estimatedDistanceKm: string;
}

/**
 * Dispatches an official Job Card (Flex Message) to the Fleet LINE Group (ไลน์กลุ่มยานพาหนะ)
 * upon final Director approval:
 * - Button 1 (Postback): กดรับทราบใบงานได้ทันทีในไลน์กลุ่ม (ไม่ต้องล็อกอินเว็บ)
 * - Button 2 (URI): เปิดหน้ากรอกเลขไมล์ก่อนออก/ขากลับผ่านลิงก์เฉพาะใบงาน (ไม่ต้องล็อกอินเว็บ)
 */
export async function sendFleetGroupJobDispatch(
  payload: FleetJobDispatchPayload
): Promise<boolean> {
  const groupId = process.env.LINE_FLEET_GROUP_ID ?? "";
  const driverJobLink = `${getAppUrl()}/driver-job/${payload.driverAccessToken}`;

  const flexMessage = {
    type: "flex",
    altText: `[ใบงานรถราชการ ${payload.requestNo}] ${payload.plateNumber} -> ${payload.destination}`,
    contents: {
      type: "bubble",
      header: {
        type: "box",
        layout: "vertical",
        backgroundColor: "#047857",
        contents: [
          {
            type: "text",
            text: "ใบงานเดินรถราชการ (อนุมัติแล้ว)",
            color: "#FFFFFF",
            weight: "bold",
            size: "md",
          },
          {
            type: "text",
            text: `เลขที่ ${payload.requestNo}`,
            color: "#D1FAE5",
            size: "xs",
            margin: "xs",
          },
        ],
      },
      body: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        contents: [
          {
            type: "text",
            text: `${payload.vehicleName} (${payload.plateNumber})`,
            weight: "bold",
            size: "sm",
            wrap: true,
          },
          {
            type: "text",
            text: `พขร.: ${payload.driverName || "รอระบุ"}`,
            size: "sm",
            color: "#0F172A",
            wrap: true,
          },
          {
            type: "text",
            text: `ผู้ขอใช้รถ: ${payload.requesterName}`,
            size: "xs",
            color: "#475569",
            wrap: true,
          },
          {
            type: "text",
            text: `ปลายทาง: ${payload.destination}`,
            size: "xs",
            color: "#334155",
            wrap: true,
          },
          {
            type: "text",
            text: `ออกเดินทาง: ${payload.departureAtText}`,
            size: "xs",
            color: "#334155",
            wrap: true,
          },
          {
            type: "text",
            text: `กำหนดกลับ: ${payload.returnAtText}`,
            size: "xs",
            color: "#334155",
            wrap: true,
          },
          {
            type: "text",
            text: `ระยะทางประเมิน: ${payload.estimatedDistanceKm} กม.`,
            size: "xs",
            color: "#0369A1",
            wrap: true,
          },
          {
            type: "text",
            text: "พนักงานขับรถกดรับทราบงาน และกรอกเลขไมล์ก่อนออก/ขากลับผ่านปุ่มด้านล่างได้เลย (ไม่ต้องเข้าสู่ระบบ)",
            size: "xxs",
            color: "#B45309",
            margin: "md",
            wrap: true,
          },
        ],
      },
      footer: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        contents: [
          {
            type: "button",
            style: "primary",
            color: "#047857",
            action: {
              type: "postback",
              label: "✅ กดรับทราบใบงาน",
              data: `action=ack&token=${payload.driverAccessToken}`,
              displayText: `รับทราบใบงาน ${payload.requestNo} แล้ว`,
            },
          },
          {
            type: "button",
            style: "primary",
            color: "#0369A1",
            action: {
              type: "uri",
              label: "📝 กรอกเลขไมล์ก่อนออก / ขากลับ",
              uri: driverJobLink,
            },
          },
        ],
      },
    },
  };

  return pushLineMessages(groupId, [flexMessage]);
}

export async function replyLineMessage(replyToken: string, text: string): Promise<boolean> {
  const token = process.env.LINE_CHANNEL_ACCESS_TOKEN;
  if (!token || !replyToken) {
    console.info("[LINE REPLY - DRY RUN]", { replyToken, text });
    return false;
  }

  try {
    const res = await fetch("https://api.line.me/v2/bot/message/reply", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        replyToken,
        messages: [{ type: "text", text }],
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function sendFleetGroupTripUpdate(input: {
  requestNo: string;
  plateNumber: string;
  eventTitle: string;
  detail: string;
  requestId: string;
  driverAccessToken?: string | null;
  actionLabel?: string;
}): Promise<boolean> {
  const groupId = process.env.LINE_FLEET_GROUP_ID ?? "";
  const deepLink = input.driverAccessToken
    ? `${getAppUrl()}/driver-job/${input.driverAccessToken}`
    : `${getAppUrl()}/trips/${input.requestId}`;

  const label = input.actionLabel ?? "เปิดใบงาน / บันทึกเลขไมล์";

  return pushLineMessages(groupId, [
    {
      type: "text",
      text: `${input.eventTitle}\nเลขที่: ${input.requestNo} (${input.plateNumber})\n${input.detail}\n${label}: ${deepLink}`,
    },
  ]);
}

export async function sendStatusAlert(input: {
  lineUserId?: string | null;
  title: string;
  detail: string;
  deepLinkPath: string;
}): Promise<boolean> {
  if (!input.lineUserId) return false;
  const deepLink = `${getAppUrl()}${input.deepLinkPath}`;
  return pushLineMessages(input.lineUserId, [
    {
      type: "text",
      text: `${input.title}\n${input.detail}\nดำเนินการต่อบนเว็บ: ${deepLink}`,
    },
  ]);
}

export interface ApproverAlertPayload {
  lineUserId?: string | null;
  recipientRoleLabel: string;
  requestNo: string;
  plateNumber: string;
  requesterName: string;
  destination: string;
  departureAtText: string;
  estimatedDistanceKm: string;
}

/**
 * Sends a personal LINE OA Flex Message notification to the next approver
 * (Fleet Controller -> Deputy Director -> Director) with a direct link to /approvals.
 * Security Rule: Opens authenticated web page for Step-up Re-auth; never approves directly from LINE.
 */
export async function sendApproverNotification(
  payload: ApproverAlertPayload
): Promise<boolean> {
  const approvalUrl = `${getAppUrl()}/approvals`;

  const flexMessage = {
    type: "flex",
    altText: `[รออนุมัติ ${payload.requestNo}] ถึง ${payload.recipientRoleLabel}`,
    contents: {
      type: "bubble",
      header: {
        type: "box",
        layout: "vertical",
        backgroundColor: "#B45309",
        contents: [
          {
            type: "text",
            text: `มีคำขอใช้รถรอพิจารณา (${payload.recipientRoleLabel})`,
            color: "#FFFFFF",
            weight: "bold",
            size: "sm",
            wrap: true,
          },
          {
            type: "text",
            text: `เลขที่ ${payload.requestNo}`,
            color: "#FEF3C7",
            size: "xs",
            margin: "xs",
          },
        ],
      },
      body: {
        type: "box",
        layout: "vertical",
        spacing: "xs",
        contents: [
          {
            type: "text",
            text: `รถ: ${payload.plateNumber}`,
            weight: "bold",
            size: "sm",
            wrap: true,
          },
          {
            type: "text",
            text: `ผู้ขอ: ${payload.requesterName}`,
            size: "xs",
            color: "#475569",
            wrap: true,
          },
          {
            type: "text",
            text: `ปลายทาง: ${payload.destination}`,
            size: "xs",
            color: "#334155",
            wrap: true,
          },
          {
            type: "text",
            text: `กำหนดออก: ${payload.departureAtText}`,
            size: "xs",
            color: "#334155",
            wrap: true,
          },
          {
            type: "text",
            text: `ระยะทางประเมิน: ${payload.estimatedDistanceKm} กม.`,
            size: "xs",
            color: "#0369A1",
            wrap: true,
          },
        ],
      },
      footer: {
        type: "box",
        layout: "vertical",
        contents: [
          {
            type: "button",
            style: "primary",
            color: "#047857",
            action: {
              type: "uri",
              label: "เปิดหน้าคิวอนุมัติบนเว็บ",
              uri: approvalUrl,
            },
          },
        ],
      },
    },
  };

  if (!payload.lineUserId) {
    console.info("[LINE OA APPROVER ALERT - DRY RUN (no line_user_id bound yet)]", {
      recipientRoleLabel: payload.recipientRoleLabel,
      requestNo: payload.requestNo,
      approvalUrl,
    });
    return false;
  }

  return pushLineMessages(payload.lineUserId, [flexMessage]);
}
