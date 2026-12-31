import { NextRequest, NextResponse } from "next/server";
import { and, eq, or } from "drizzle-orm";
import { db } from "@/db";
import {
  vehicleRequests,
  tripLogs,
  fuelExpenseRecords,
  accidentReports,
} from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { readStoredFile } from "@/lib/storage";

/**
 * Authenticated file streamer with strict RBAC / anti-IDOR checks.
 * - FLEET_CONTROLLER, APPROVER, AUDITOR_EXEC can inspect all operational evidence files.
 * - REQUESTER / DRIVER can only inspect files belonging to their own requests/records.
 */
export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { path: segments } = await context.params;
  const relPath = segments.join("/");

  if (relPath.includes("..") || relPath.startsWith("/")) {
    return NextResponse.json({ error: "Invalid path" }, { status: 400 });
  }

  const isPrivileged = [
    "FLEET_CONTROLLER",
    "APPROVER",
    "AUDITOR_EXEC",
    "SYSTEM_ADMIN",
  ].includes(user.role);

  if (!isPrivileged) {
    // Anti-IDOR check: verify the requested file belongs to this user's own records
    const [ownReq] = await db
      .select({ id: vehicleRequests.id })
      .from(vehicleRequests)
      .where(
        and(
          eq(vehicleRequests.requesterId, user.id),
          eq(vehicleRequests.emergencyEvidencePath, relPath)
        )
      )
      .limit(1);

    const [ownTrip] = ownReq
      ? [ownReq]
      : await db
          .select({ id: tripLogs.id })
          .from(tripLogs)
          .innerJoin(vehicleRequests, eq(tripLogs.requestId, vehicleRequests.id))
          .where(
            and(
              or(
                eq(vehicleRequests.requesterId, user.id),
                eq(vehicleRequests.assignedDriverId, user.id)
              ),
              or(
                eq(tripLogs.departurePhotoPath, relPath),
                eq(tripLogs.returnPhotoPath, relPath)
              )
            )
          )
          .limit(1);

    const [ownFuel] = ownTrip
      ? [ownTrip]
      : await db
          .select({ id: fuelExpenseRecords.id })
          .from(fuelExpenseRecords)
          .where(
            and(
              eq(fuelExpenseRecords.recordedById, user.id),
              eq(fuelExpenseRecords.receiptPhotoPath, relPath)
            )
          )
          .limit(1);

    const [ownIncident] = ownFuel
      ? [ownFuel]
      : await db
          .select({ id: accidentReports.id })
          .from(accidentReports)
          .where(
            and(
              eq(accidentReports.reportedById, user.id),
              eq(accidentReports.photoPath, relPath)
            )
          )
          .limit(1);

    if (!ownIncident) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
  }

  try {
    const fileBuf = await readStoredFile(relPath);
    const contentType = relPath.endsWith(".pdf")
      ? "application/pdf"
      : relPath.endsWith(".png")
        ? "image/png"
        : "image/jpeg";

    return new NextResponse(new Uint8Array(fileBuf), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return NextResponse.json({ error: "File not found" }, { status: 404 });
  }
}
