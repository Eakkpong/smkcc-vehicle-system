import Link from "next/link";
import { redirect } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { vehicleRequests, vehicles, users, tripLogs } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { NavShell } from "@/components/nav-shell";
import { RecentBookingsList } from "@/features/requests/components/recent-bookings-list";

function formatShortTh(d: Date): string {
  return new Intl.DateTimeFormat("th-TH", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Bangkok",
  }).format(d);
}

export default async function RequestsHistoryPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const requests = await db
    .select({
      id: vehicleRequests.id,
      requestNo: vehicleRequests.requestNo,
      requesterId: vehicleRequests.requesterId,
      plateNumber: vehicles.plateNumber,
      requesterName: users.fullName,
      driverName: vehicleRequests.driverName,
      destination: vehicleRequests.destination,
      departureAt: vehicleRequests.departureAt,
      returnAt: vehicleRequests.returnAt,
      estimatedDistanceKm: vehicleRequests.estimatedDistanceKm,
      status: vehicleRequests.status,
      isEmergencyRetroactive: vehicleRequests.isEmergencyRetroactive,
      driverAccessToken: tripLogs.driverAccessToken,
      acknowledgedAt: tripLogs.acknowledgedAt,
      departureOdometerKm: tripLogs.departureOdometerKm,
      actualDistanceKm: tripLogs.actualDistanceKm,
    })
    .from(vehicleRequests)
    .leftJoin(vehicles, eq(vehicleRequests.vehicleId, vehicles.id))
    .leftJoin(users, eq(vehicleRequests.requesterId, users.id))
    .leftJoin(tripLogs, eq(vehicleRequests.id, tripLogs.requestId))
    .orderBy(desc(vehicleRequests.createdAt))
    .limit(100);

  return (
    <NavShell user={user}>
      <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
        <h1 className="text-2xl font-bold text-slate-800">ประวัติการขอใช้รถ</h1>
        {user.role !== "AUDITOR_EXEC" && (
          <Link
            href="/requests/new"
            className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-medium transition-colors"
          >
            + ขอใช้รถ
          </Link>
        )}
      </div>

      <RecentBookingsList
        currentUserId={user.id}
        canCreateRequest={user.role !== "AUDITOR_EXEC"}
        defaultScope={user.role === "REQUESTER" ? "MINE" : "ALL"}
        bookings={requests.map((r) => ({
          id: r.id,
          requestNo: r.requestNo,
          requesterId: r.requesterId,
          plateNumber: r.plateNumber ?? "-",
          driverName: r.driverName,
          destination: r.destination,
          requesterName: r.requesterName ?? "-",
          departureText: formatShortTh(r.departureAt),
          returnText: formatShortTh(r.returnAt),
          estimatedDistanceKm: r.estimatedDistanceKm,
          status: r.status,
          isEmergencyRetroactive: r.isEmergencyRetroactive,
          driverAccessToken:
            user.role === "FLEET_CONTROLLER" ? (r.driverAccessToken ?? null) : null,
          acknowledgedAt: Boolean(r.acknowledgedAt),
          departureOdometerKm: r.departureOdometerKm ?? null,
          actualDistanceKm: r.actualDistanceKm ?? null,
        }))}
      />
    </NavShell>
  );
}
