import Link from "next/link";
import { redirect } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  vehicleRequests,
  vehicles,
  users,
  tripLogs,
  vehicleAssetRegisters,
} from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { evaluateExpiryStatus, STATUS_META } from "@/lib/domain-rules";
import { NavShell } from "@/components/nav-shell";
import { MonthlyCalendarBoard } from "@/features/requests/components/monthly-calendar-board";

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

  const pendingCount = requests.filter((r) =>
    ["PENDING_CONTROLLER", "PENDING_SUPERVISOR", "PENDING_DIRECTOR"].includes(r.status)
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
          {(user.role === "FLEET_CONTROLLER" || user.role === "APPROVER") && (
            <Link
              href="/approvals"
              className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-sm font-medium transition-colors"
            >
              รออนุมัติ ({pendingCount})
            </Link>
          )}
        </div>
      </div>

      {/* Vehicle Document Expiry Alert Banner */}
      {expiryAlerts.length > 0 && (
        <div className="mb-6 p-4 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-900">
          <div className="font-semibold flex items-center justify-between gap-2">
            <span>แจ้งเตือนเอกสารรถใกล้หมดอายุ / หมดอายุ</span>
            <Link href="/fleet" className="text-xs text-rose-700 hover:underline font-medium">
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

      {/* Booking Schedule List (Cards on Mobile, Table on Desktop) */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70">
          <h2 className="text-sm font-semibold text-slate-800">รายการขอใช้รถล่าสุด</h2>
        </div>

        {/* Mobile Card List (Zero horizontal scroll) */}
        <div className="md:hidden divide-y divide-slate-100">
          {requests.length === 0 ? (
            <div className="px-4 py-8 text-center text-sm text-slate-400">
              ยังไม่มีรายการขอใช้รถ
            </div>
          ) : (
            requests.map((r) => {
              const meta = STATUS_META[r.status];
              return (
                <div key={r.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-mono text-xs font-medium text-slate-500">
                        {r.requestNo}
                      </div>
                      <div className="font-semibold text-sm text-slate-800 mt-0.5">
                        {r.destination}
                      </div>
                    </div>
                    <span
                      className={`shrink-0 px-2 py-0.5 text-[11px] font-medium rounded-md border ${meta.badgeClass}`}
                    >
                      {meta.labelTh}
                    </span>
                  </div>

                  <div className="text-xs text-slate-600 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-700">{r.plateNumber}</span>
                      <span className="text-slate-500 truncate">{r.driverName || "รอจัด พขร."}</span>
                    </div>
                    <div>
                      ไป: {formatShortTh(r.departureAt)} — กลับ: {formatShortTh(r.returnAt)}
                    </div>
                    <div className="text-slate-500">
                      ผู้ขอ: {r.requesterName} • {r.estimatedDistanceKm} กม.
                      {r.actualDistanceKm != null && ` (จริง ${r.actualDistanceKm} กม.)`}
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                    <Link
                      href={`/requests/${r.id}`}
                      className="text-xs font-medium text-emerald-700 hover:underline"
                    >
                      ดูรายละเอียด →
                    </Link>
                    {["APPROVED", "DRIVER_ACKNOWLEDGED", "IN_USE", "COMPLETED"].includes(
                      r.status
                    ) && (
                      <Link
                        href={
                          r.driverAccessToken
                            ? `/driver-job/${r.driverAccessToken}`
                            : `/trips/${r.id}`
                        }
                        target={r.driverAccessToken ? "_blank" : undefined}
                        className="px-2.5 py-1 rounded-md bg-teal-700 hover:bg-teal-800 text-white text-xs font-medium"
                      >
                        ใบงาน พขร.
                      </Link>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-slate-600 text-xs border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 font-medium">เลขที่คำขอ</th>
                <th className="px-4 py-3 font-medium">รถ / พนักงานขับรถ</th>
                <th className="px-4 py-3 font-medium">วันเวลาเดินทาง</th>
                <th className="px-4 py-3 font-medium">ปลายทาง / ผู้ขอ</th>
                <th className="px-4 py-3 font-medium">สถานะ</th>
                <th className="px-4 py-3 font-medium text-right">จัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {requests.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                    ยังไม่มีรายการขอใช้รถ
                  </td>
                </tr>
              ) : (
                requests.map((r) => {
                  const meta = STATUS_META[r.status];
                  return (
                    <tr key={r.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-4 py-3 font-mono text-xs font-medium text-slate-800">
                        {r.requestNo}
                        {r.isEmergencyRetroactive && (
                          <div className="mt-1 inline-block px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 font-sans text-[10px] font-medium">
                            ฉุกเฉินย้อนหลัง
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-800">{r.plateNumber}</div>
                        <div className="text-xs text-slate-500">{r.driverName || "-"}</div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        <div>ไป: {formatShortTh(r.departureAt)}</div>
                        <div>กลับ: {formatShortTh(r.returnAt)}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-800 line-clamp-1">{r.destination}</div>
                        <div className="text-xs text-slate-500">
                          {r.requesterName} • {r.estimatedDistanceKm} กม.
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-block px-2 py-0.5 text-xs font-medium rounded-md border ${meta.badgeClass}`}
                        >
                          {meta.labelTh}
                        </span>
                        {r.actualDistanceKm != null ? (
                          <div className="text-[11px] text-slate-500 mt-1">
                            ระยะจริง {r.actualDistanceKm} กม.
                          </div>
                        ) : r.departureOdometerKm != null ? (
                          <div className="text-[11px] text-blue-700 mt-1">
                            ออกเดินทางแล้ว (ไมล์ {r.departureOdometerKm.toLocaleString()})
                          </div>
                        ) : r.acknowledgedAt ? (
                          <div className="text-[11px] text-teal-700 mt-1">
                            พขร. รับทราบแล้ว
                          </div>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                        <Link
                          href={`/requests/${r.id}`}
                          className="text-xs font-medium text-emerald-700 hover:underline"
                        >
                          ดูรายละเอียด
                        </Link>
                        {["APPROVED", "DRIVER_ACKNOWLEDGED", "IN_USE", "COMPLETED"].includes(
                          r.status
                        ) && (
                          <Link
                            href={
                              r.driverAccessToken
                                ? `/driver-job/${r.driverAccessToken}`
                                : `/trips/${r.id}`
                            }
                            target={r.driverAccessToken ? "_blank" : undefined}
                            className="inline-block px-2.5 py-1 rounded-md bg-teal-700 hover:bg-teal-800 text-white text-xs font-medium transition-colors"
                          >
                            ใบงาน พขร.
                          </Link>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </NavShell>
  );
}
