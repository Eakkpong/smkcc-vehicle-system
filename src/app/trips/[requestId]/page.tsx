import { notFound, redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { vehicleRequests, vehicles, users, tripLogs } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { STATUS_META } from "@/lib/domain-rules";
import { NavShell } from "@/components/nav-shell";
import { DriverTripConsole } from "@/features/trips/components/driver-trip-console";

function formatTh(d: Date): string {
  return new Intl.DateTimeFormat("th-TH", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Bangkok",
  }).format(d);
}

export default async function DriverTripPage({
  params,
}: {
  params: Promise<{ requestId: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const { requestId } = await params;

  const [reqRow] = await db
    .select()
    .from(vehicleRequests)
    .where(eq(vehicleRequests.id, requestId))
    .limit(1);

  if (!reqRow) notFound();

  const [vehicle] = await db
    .select()
    .from(vehicles)
    .where(eq(vehicles.id, reqRow.vehicleId))
    .limit(1);

  const [requester] = await db
    .select()
    .from(users)
    .where(eq(users.id, reqRow.requesterId))
    .limit(1);

  const [trip] = await db
    .select()
    .from(tripLogs)
    .where(eq(tripLogs.requestId, reqRow.id))
    .limit(1);

  const meta = STATUS_META[reqRow.status];
  const canOperateTrip = user.role === "DRIVER" || user.role === "FLEET_CONTROLLER";

  return (
    <NavShell user={user}>
      <div className="max-w-xl mx-auto">
        <div className="bg-white rounded-xl border border-slate-200 p-5 mb-5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono font-bold text-lg text-slate-900">
              ใบงาน {reqRow.requestNo}
            </span>
            <span className={`px-2 py-0.5 text-xs font-semibold rounded border ${meta.badgeClass}`}>
              {meta.labelTh}
            </span>
          </div>

          <div className="mt-3 space-y-1.5 text-sm text-slate-700">
            <div>
              <strong>รถที่ใช้:</strong> {vehicle?.name} ({vehicle?.plateNumber})
            </div>
            <div>
              <strong>พนักงานขับรถ:</strong> {reqRow.driverName || "-"}
            </div>
            <div>
              <strong>ผู้ขอใช้รถ:</strong> {requester?.fullName}
            </div>
            <div>
              <strong>ปลายทาง:</strong> {reqRow.destination}
            </div>
            <div>
              <strong>กำหนดเดินทาง:</strong> {formatTh(reqRow.departureAt)} — {formatTh(reqRow.returnAt)}
            </div>
            <div>
              <strong>ระยะทางประเมิน:</strong> {reqRow.estimatedDistanceKm} กม.
            </div>
          </div>
        </div>

        <DriverTripConsole
          requestId={reqRow.id}
          status={reqRow.status}
          canOperateTrip={canOperateTrip}
          isController={user.role === "FLEET_CONTROLLER"}
          departureOdometerKm={trip?.departureOdometerKm ?? null}
          returnOdometerKm={trip?.returnOdometerKm ?? null}
          actualDistanceKm={trip?.actualDistanceKm ?? null}
          estimatedDistanceKm={reqRow.estimatedDistanceKm}
          variancePct={trip?.variancePct ?? null}
          varianceFlag={trip?.varianceFlag ?? false}
          isVerified={Boolean(trip?.verifiedAt)}
        />
      </div>
    </NavShell>
  );
}
