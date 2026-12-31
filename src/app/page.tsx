import Link from "next/link";
import { redirect } from "next/navigation";
import { and, desc, eq, gte, lte } from "drizzle-orm";
import { db } from "@/db";
import {
  vehicleRequests,
  vehicles,
  users,
  tripLogs,
  vehicleAssetRegisters,
  delegations,
} from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { evaluateExpiryStatus } from "@/lib/domain-rules";
import { NavShell } from "@/components/nav-shell";
import { MonthlyCalendarBoard } from "@/features/requests/components/monthly-calendar-board";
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

const VEHICLE_STATUS_LABEL: Record<string, { label: string; className: string }> = {
  ACTIVE: { label: "พร้อมใช้งาน", className: "text-emerald-700 bg-emerald-50" },
  MAINTENANCE: { label: "ซ่อมบำรุง", className: "text-amber-700 bg-amber-50" },
  INACTIVE: { label: "งดใช้งาน", className: "text-slate-600 bg-slate-100" },
};

export default async function DashboardPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const fleetVehicles = await db
    .select({
      vehicle: vehicles,
      asset: vehicleAssetRegisters,
    })
    .from(vehicles)
    .leftJoin(
      vehicleAssetRegisters,
      eq(vehicles.id, vehicleAssetRegisters.vehicleId)
    );

  // Check insurance / Act (พ.ร.บ.) / inspection expiry alerts (<= 30 days or expired)
  const expiryAlerts: {
    plateNumber: string;
    itemLabel: string;
    dateStr: string;
    status: "EXPIRED" | "EXPIRING_SOON";
    daysRemaining: number;
  }[] = [];

  for (const { vehicle, asset } of fleetVehicles) {
    if (!asset) continue;
    const checks: { label: string; dateStr: string | null }[] = [
      { label: "ประกันภัย", dateStr: asset.insuranceExpiry },
      { label: "พ.ร.บ.", dateStr: asset.actExpiry },
      { label: "ตรวจสภาพรถ", dateStr: asset.inspectionExpiry },
    ];
    for (const c of checks) {
      const evalRes = evaluateExpiryStatus(c.dateStr);
      if (
        (evalRes.status === "EXPIRED" || evalRes.status === "EXPIRING_SOON") &&
        c.dateStr &&
        evalRes.daysRemaining != null
      ) {
        expiryAlerts.push({
          plateNumber: vehicle.plateNumber,
          itemLabel: c.label,
          dateStr: c.dateStr,
          status: evalRes.status,
          daysRemaining: evalRes.daysRemaining,
        });
      }
    }
  }

  const requests = await db
    .select({
      id: vehicleRequests.id,
      requestNo: vehicleRequests.requestNo,
      requesterId: vehicleRequests.requesterId,
      vehicleId: vehicleRequests.vehicleId,
      vehicleName: vehicles.name,
      vehicleType: vehicles.vehicleType,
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
      returnOdometerKm: tripLogs.returnOdometerKm,
      actualDistanceKm: tripLogs.actualDistanceKm,
    })
    .from(vehicleRequests)
    .leftJoin(vehicles, eq(vehicleRequests.vehicleId, vehicles.id))
    .leftJoin(users, eq(vehicleRequests.requesterId, users.id))
    .leftJoin(tripLogs, eq(vehicleRequests.id, tripLogs.requestId))
    .orderBy(desc(vehicleRequests.departureAt))
    .limit(50);

  const now = new Date();
  const activeDelegations = await db
    .select()
    .from(delegations)
    .where(
      and(
        eq(delegations.delegateeId, user.id),
        eq(delegations.isActive, true),
        lte(delegations.effectiveFrom, now),
        gte(delegations.expiresAt, now)
      )
    );

  const myApprovalStatuses: string[] = [];
  if (user.role === "FLEET_CONTROLLER") myApprovalStatuses.push("PENDING_CONTROLLER");
  if (
    (user.role === "APPROVER" && user.approverLevel === "SUPERVISOR_DEPUTY") ||
    activeDelegations.some((d) => d.approverLevel === "SUPERVISOR_DEPUTY")
  ) {
    myApprovalStatuses.push("PENDING_SUPERVISOR");
  }
  if (
    (user.role === "APPROVER" && user.approverLevel === "DIRECTOR") ||
    activeDelegations.some((d) => d.approverLevel === "DIRECTOR")
  ) {
    myApprovalStatuses.push("PENDING_DIRECTOR");
  }

  const pendingCount = requests.filter((r) =>
    ["PENDING_CONTROLLER", "PENDING_SUPERVISOR", "PENDING_DIRECTOR"].includes(r.status)
  ).length;
  const myPendingCount = requests.filter((r) =>
    myApprovalStatuses.includes(r.status)
  ).length;
  const activeTripCount = requests.filter((r) =>
    ["APPROVED", "DRIVER_ACKNOWLEDGED", "IN_USE"].includes(r.status)
  ).length;

  return (
    <NavShell user={user}>
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <h1 className="text-2xl font-bold text-slate-800">
          ปฏิทินและภาพรวมการใช้รถ
        </h1>

        <div className="flex flex-wrap gap-2">
          {user.role !== "AUDITOR_EXEC" && (
            <Link
              href="/requests/new"
              className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-medium transition-colors"
            >
              + ขอใช้รถ
            </Link>
          )}
          {myApprovalStatuses.length > 0 && (
            <Link
              href="/approvals"
              className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-sm font-medium transition-colors"
            >
              คิวรออนุมัติของฉัน ({myPendingCount})
            </Link>
          )}
        </div>
      </div>

      {/* Vehicle Document Expiry Alert Banner */}
      {expiryAlerts.length > 0 && (
        <div className="mb-6 p-4 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-900">
          <div className="font-semibold flex items-center justify-between gap-2">
            <span>แจ้งเตือนเอกสารรถใกล้หมดอายุ / หมดอายุ</span>
            <Link
              href={
                user.role === "FLEET_CONTROLLER" || user.role === "SYSTEM_ADMIN"
                  ? "/settings?tab=fleet"
                  : "/fleet"
              }
              className="text-xs text-rose-700 hover:underline font-medium"
            >
              จัดการทะเบียนรถ →
            </Link>
          </div>
          <ul className="mt-2 space-y-1 text-xs">
            {expiryAlerts.map((a, idx) => (
              <li key={idx}>
                • <strong>{a.plateNumber}</strong> — {a.itemLabel} ({a.dateStr}){" "}
                <span className="font-semibold">
                  {a.status === "EXPIRED"
                    ? `หมดอายุแล้ว ${Math.abs(a.daysRemaining)} วัน`
                    : `เหลืออีก ${a.daysRemaining} วัน`}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Fleet Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
        {fleetVehicles.map(({ vehicle: v }) => {
          const vehicleTrips = requests.filter(
            (r) =>
              r.vehicleId === v.id &&
              ["APPROVED", "DRIVER_ACKNOWLEDGED", "IN_USE"].includes(r.status)
          );
          const statusInfo = VEHICLE_STATUS_LABEL[v.status] ?? {
            label: v.status,
            className: "text-slate-600 bg-slate-100",
          };
          return (
            <div
              key={v.id}
              className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800">
                  {v.vehicleType === "VAN" ? "รถตู้" : "รถกระบะ"}
                </span>
                <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${statusInfo.className}`}>
                  {statusInfo.label}
                </span>
              </div>
              <div className="font-bold text-lg text-slate-800 mt-2.5">{v.plateNumber}</div>
              <div className="text-xs text-slate-500">{v.brandModel}</div>
              <div className="mt-3 pt-2.5 border-t border-slate-100 text-xs text-slate-500 flex justify-between">
                <span>คิวที่อนุมัติ / กำลังใช้งาน</span>
                <strong className="text-slate-800">{vehicleTrips.length} รายการ</strong>
              </div>
            </div>
          );
        })}

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs flex flex-col justify-between">
          <div className="text-xs font-semibold text-slate-500">ภาพรวมคำขอ</div>
          <div className="mt-3 space-y-2.5 text-sm">
            <div className="flex justify-between items-center">
              <span className="text-slate-600">รออนุมัติ</span>
              <span className="font-bold text-amber-600">{pendingCount}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-slate-600">อนุมัติแล้ว / กำลังใช้งาน</span>
              <span className="font-bold text-emerald-700">{activeTripCount}</span>
            </div>
            <div className="flex justify-between items-center pt-2 border-t border-slate-100">
              <span className="text-slate-500 text-xs">รายการทั้งหมด</span>
              <span className="font-semibold text-slate-800">{requests.length}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Status Color Legend */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600 mb-3 px-1">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
          รออนุมัติ
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
          อนุมัติแล้ว
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-blue-500" />
          กำลังใช้งาน
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
          ฉุกเฉินย้อนหลัง
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-slate-300" />
          ยกเลิก / โมฆะ
        </span>
      </div>

      {/* Monthly Calendar Grid */}
      <MonthlyCalendarBoard
        canCreateRequest={user.role !== "AUDITOR_EXEC"}
        bookings={requests.map((r) => ({
          id: r.id,
          requestNo: r.requestNo,
          plateNumber: r.plateNumber ?? "-",
          vehicleType: r.vehicleType ?? "VAN",
          destination: r.destination,
          requesterName: r.requesterName ?? "-",
          departureAtIso: r.departureAt.toISOString(),
          returnAtIso: r.returnAt.toISOString(),
          status: r.status,
          isEmergencyRetroactive: r.isEmergencyRetroactive,
        }))}
      />

      {/* Booking Schedule List (Separated to /requests for REQUESTER to keep calendar clean) */}
      {user.role === "REQUESTER" ? (
        <div className="flex justify-end">
          <Link
            href="/requests"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-sm font-medium text-emerald-700 shadow-xs transition-colors"
          >
            ดูประวัติการขอใช้รถทั้งหมด →
          </Link>
        </div>
      ) : (
        <RecentBookingsList
          currentUserId={user.id}
          canCreateRequest={user.role !== "AUDITOR_EXEC"}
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
      )}
    </NavShell>
  );
}
