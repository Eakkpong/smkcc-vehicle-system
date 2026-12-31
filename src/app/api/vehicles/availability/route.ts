import { NextRequest, NextResponse } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { vehicleRequests } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { ACTIVE_BOOKING_STATUSES, hasTimeOverlap } from "@/lib/domain-rules";

function formatShortTime(d: Date): string {
  return new Intl.DateTimeFormat("th-TH", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Bangkok",
  }).format(d);
}

export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const vehicleId = searchParams.get("vehicleId") ?? "";
  const departureStr = searchParams.get("departureAt") ?? "";
  const returnStr = searchParams.get("returnAt") ?? "";

  if (!vehicleId || !departureStr || !returnStr) {
    return NextResponse.json({ error: "Missing parameters" }, { status: 400 });
  }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(vehicleId)) {
    return NextResponse.json({ error: "Invalid vehicle ID" }, { status: 400 });
  }

  const departureAt = new Date(departureStr);
  const returnAt = new Date(returnStr);

  if (
    Number.isNaN(departureAt.getTime()) ||
    Number.isNaN(returnAt.getTime()) ||
    returnAt.getTime() <= departureAt.getTime()
  ) {
    return NextResponse.json({
      available: false,
      invalidRange: true,
      conflicts: [],
    });
  }

  const existing = await db
    .select({
      requestNo: vehicleRequests.requestNo,
      destination: vehicleRequests.destination,
      departureAt: vehicleRequests.departureAt,
      returnAt: vehicleRequests.returnAt,
    })
    .from(vehicleRequests)
    .where(
      and(
        eq(vehicleRequests.vehicleId, vehicleId),
        inArray(vehicleRequests.status, [...ACTIVE_BOOKING_STATUSES])
      )
    );

  const conflicts = existing
    .filter((item) =>
      hasTimeOverlap(departureAt, returnAt, item.departureAt, item.returnAt)
    )
    .map((item) => ({
      requestNo: item.requestNo,
      destination: item.destination,
      departureText: formatShortTime(item.departureAt),
      returnText: formatShortTime(item.returnAt),
    }));

  return NextResponse.json({
    available: conflicts.length === 0,
    invalidRange: false,
    conflicts,
  });
}
