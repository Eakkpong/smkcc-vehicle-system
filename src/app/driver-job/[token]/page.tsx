import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { tripLogs, vehicleRequests, vehicles, users } from "@/db/schema";
import { STATUS_META } from "@/lib/domain-rules";
import { PublicDriverJobConsole } from "@/features/trips/components/public-driver-job-console";
import { SiteFooter } from "@/components/site-footer";

function formatTh(d: Date): string {
  return new Intl.DateTimeFormat("th-TH", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Bangkok",
  }).format(d);
}

/**
 * Zero-login, job-scoped mobile page opened directly from the Fleet LINE Group message.
 * Drivers never need to sign in or access the internal web dashboard.
 */
export default async function PublicDriverJobPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;

  const [trip] = await db
    .select()
    .from(tripLogs)
    .where(eq(tripLogs.driverAccessToken, token))
    .limit(1);

  if (!trip) notFound();

  const [reqRow] = await db
    .select()
    .from(vehicleRequests)
    .where(eq(vehicleRequests.id, trip.requestId))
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

  const meta = STATUS_META[reqRow.status];

  return (
    <div className="min-h-screen bg-slate-100 py-5 px-4">
      <div className="max-w-md mx-auto space-y-4">
        <div className="bg-emerald-900 text-white rounded-xl p-4 shadow-sm">
          <div className="text-xs text-emerald-200">
            ใบงานเดินรถราชการ • วิทยาลัยชุมชนสมุทรสาคร
          </div>
          <div className="flex items-center justify-between gap-2 mt-1">
            <h1 className="font-mono font-bold text-lg">{reqRow.requestNo}</h1>
            <span className={`px-2 py-0.5 text-[11px] font-semibold rounded border ${meta.badgeClass}`}>
              {meta.labelTh}
            </span>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 text-sm space-y-1.5 shadow-xs">
          <div>
            <strong>รถที่ใช้:</strong> {vehicle?.name} ({vehicle?.plateNumber})
          </div>
          <div>
            <strong>ผู้ขอใช้รถ:</strong> {requester?.fullName}
          </div>
          <div>
            <strong>ปลายทาง:</strong> {reqRow.destination}
          </div>
          <div>
            <strong>เวลาเดินทาง:</strong> {formatTh(reqRow.departureAt)} — {formatTh(reqRow.returnAt)}
          </div>
          <div>
            <strong>ระยะทางประเมิน:</strong> {reqRow.estimatedDistanceKm} กม.
          </div>
        </div>

        <PublicDriverJobConsole
          token={token}
          status={reqRow.status}
          initialDriverName={trip.driverDisplayName || reqRow.driverName || ""}
          departureOdometerKm={trip.departureOdometerKm ?? null}
          returnOdometerKm={trip.returnOdometerKm ?? null}
          actualDistanceKm={trip.actualDistanceKm ?? null}
          estimatedDistanceKm={reqRow.estimatedDistanceKm}
          variancePct={trip.variancePct ?? null}
          varianceFlag={trip.varianceFlag}
        />

        <SiteFooter compact />
      </div>
    </div>
  );
}
