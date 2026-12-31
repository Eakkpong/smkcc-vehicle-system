import Link from "next/link";
import { redirect } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  accidentReports,
  auditLogs,
  documentSnapshots,
  fuelExpenseRecords,
  maintenanceLogs,
  tripLogs,
  users,
  vehicleAssetRegisters,
  vehicleRequests,
  vehicles,
} from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { evaluateExpiryStatus } from "@/lib/domain-rules";
import { NavShell } from "@/components/nav-shell";
import { DashboardPeriodFilter } from "@/features/reports/components/dashboard-period-filter";

function formatTh(d: Date): string {
  return new Intl.DateTimeFormat("th-TH", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Asia/Bangkok",
  }).format(d);
}

function getMonthKeyBkk(d: Date): string {
  const bkk = new Date(d.getTime() + 7 * 60 * 60 * 1000);
  const y = bkk.getUTCFullYear();
  const m = String(bkk.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

function getMonthLabelTh(monthKey: string): string {
  const [yStr, mStr] = monthKey.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  if (!y || !m) return monthKey;
  return new Intl.DateTimeFormat("th-TH", {
    month: "short",
    year: "2-digit",
  }).format(new Date(y, m - 1, 1));
}

function resolveDateRange(range: string, month: string): {
  start: Date | null;
  end: Date | null;
  label: string;
} {
  const now = new Date();
  const bkk = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  const curY = bkk.getUTCFullYear();
  const curM = bkk.getUTCMonth() + 1; // 1..12

  if (range === "this_month") {
    const start = new Date(Date.UTC(curY, curM - 1, 1, -7, 0, 0));
    const end = new Date(Date.UTC(curY, curM, 1, -7, 0, 0));
    return {
      start,
      end,
      label: getMonthLabelTh(`${curY}-${String(curM).padStart(2, "0")}`),
    };
  }

  if (range === "fy") {
    // Thai Fiscal Year: Oct 1 (prev/cur year) to Sep 30
    const fyStartYear = curM >= 10 ? curY : curY - 1;
    const fyBuddhist = fyStartYear + 1 + 543;
    const start = new Date(Date.UTC(fyStartYear, 9, 1, -7, 0, 0)); // Oct 1
    const end = new Date(Date.UTC(fyStartYear + 1, 9, 1, -7, 0, 0)); // Next Oct 1
    return { start, end, label: `ปีงบประมาณ ${fyBuddhist}` };
  }

  if (range === "month" && /^\d{4}-\d{2}$/.test(month)) {
    const [yStr, mStr] = month.split("-");
    const y = Number(yStr);
    const m = Number(mStr);
    const start = new Date(Date.UTC(y, m - 1, 1, -7, 0, 0));
    const end = new Date(Date.UTC(y, m, 1, -7, 0, 0));
    return { start, end, label: getMonthLabelTh(month) };
  }

  return { start: null, end: null, label: "ทั้งหมด" };
}

function inRange(d: Date, start: Date | null, end: Date | null): boolean {
  if (!start || !end) return true;
  const t = d.getTime();
  return t >= start.getTime() && t < end.getTime();
}

export default async function ReportDashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string; month?: string; vehicleId?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!["AUDITOR_EXEC", "FLEET_CONTROLLER", "APPROVER", "SYSTEM_ADMIN"].includes(user.role)) {
    redirect("/");
  }

  const params = await searchParams;
  const range = params.range ?? "all";
  const month = params.month ?? "";
  const selectedVehicleId = params.vehicleId ?? "";
  const period = resolveDateRange(range, month);

  const [
    fleetVehicles,
    allRequestsRaw,
    allTripsRaw,
    allFuelRaw,
    allMaintenanceRaw,
    allIncidentsRaw,
    logs,
    snapshots,
  ] = await Promise.all([
    db
      .select({
        vehicle: vehicles,
        asset: vehicleAssetRegisters,
      })
      .from(vehicles)
      .leftJoin(
        vehicleAssetRegisters,
        eq(vehicles.id, vehicleAssetRegisters.vehicleId)
      ),
    db
      .select({
        id: vehicleRequests.id,
        requestNo: vehicleRequests.requestNo,
        vehicleId: vehicleRequests.vehicleId,
        destination: vehicleRequests.destination,
        departureAt: vehicleRequests.departureAt,
        status: vehicleRequests.status,
        isEmergencyRetroactive: vehicleRequests.isEmergencyRetroactive,
        overrideReason: vehicleRequests.overrideReason,
      })
      .from(vehicleRequests),
    db
      .select({
        requestId: vehicleRequests.id,
        requestNo: vehicleRequests.requestNo,
        vehicleId: vehicleRequests.vehicleId,
        destination: vehicleRequests.destination,
        departureAt: vehicleRequests.departureAt,
        actualDistanceKm: tripLogs.actualDistanceKm,
        varianceFlag: tripLogs.varianceFlag,
        variancePct: tripLogs.variancePct,
      })
      .from(tripLogs)
      .innerJoin(vehicleRequests, eq(tripLogs.requestId, vehicleRequests.id)),
    db.select().from(fuelExpenseRecords),
    db.select().from(maintenanceLogs),
    db.select().from(accidentReports),
    db
      .select({
        id: auditLogs.id,
        entityType: auditLogs.entityType,
        action: auditLogs.action,
        reason: auditLogs.reason,
        createdAt: auditLogs.createdAt,
        actorName: users.fullName,
      })
      .from(auditLogs)
      .leftJoin(users, eq(auditLogs.actorId, users.id))
      .orderBy(desc(auditLogs.createdAt))
      .limit(50),
    db
      .select()
      .from(documentSnapshots)
      .orderBy(desc(documentSnapshots.generatedAt))
      .limit(30),
  ]);

  const filteredFleet = selectedVehicleId
    ? fleetVehicles.filter((f) => f.vehicle.id === selectedVehicleId)
    : fleetVehicles;

  const matchVehicle = (vId: string) =>
    !selectedVehicleId || vId === selectedVehicleId;

  // Apply vehicle + period filter
  const allRequests = allRequestsRaw.filter(
    (r) => matchVehicle(r.vehicleId) && inRange(r.departureAt, period.start, period.end)
  );
  const allTrips = allTripsRaw.filter(
    (t) => matchVehicle(t.vehicleId) && inRange(t.departureAt, period.start, period.end)
  );
  const allFuel = allFuelRaw.filter(
    (f) => matchVehicle(f.vehicleId) && inRange(f.createdAt, period.start, period.end)
  );
  const allMaintenance = allMaintenanceRaw.filter(
    (m) =>
      matchVehicle(m.vehicleId) &&
      inRange(new Date(`${m.serviceDate}T00:00:00+07:00`), period.start, period.end)
  );
  const allIncidents = allIncidentsRaw.filter(
    (i) => matchVehicle(i.vehicleId) && inRange(i.incidentAt, period.start, period.end)
  );

  // KPIs
  const approvedRequests = allRequests.filter((r) =>
    ["APPROVED", "DRIVER_ACKNOWLEDGED", "IN_USE", "COMPLETED"].includes(r.status)
  ).length;
  const completedRequests = allRequests.filter((r) => r.status === "COMPLETED").length;
  const totalActualKm = allTrips.reduce((sum, t) => sum + (t.actualDistanceKm ?? 0), 0);

  const centralFuel = allFuel
    .filter((f) => f.fundingSource === "CENTRAL_BUDGET")
    .reduce((sum, f) => sum + Number(f.totalBaht), 0);
  const projectFuel = allFuel
    .filter((f) => f.fundingSource === "PROJECT_BUDGET")
    .reduce((sum, f) => sum + Number(f.totalBaht), 0);
  const totalFuelBaht = centralFuel + projectFuel;
  const totalMaintBaht = allMaintenance.reduce((sum, m) => sum + Number(m.costBaht), 0);

  // Per-vehicle summary
  const vehicleStats = filteredFleet.map(({ vehicle: v }) => {
    const trips = allTrips.filter((t) => t.vehicleId === v.id && t.actualDistanceKm != null);
    const km = trips.reduce((sum, t) => sum + (t.actualDistanceKm ?? 0), 0);
    const fuel = allFuel
      .filter((f) => f.vehicleId === v.id)
      .reduce((sum, f) => sum + Number(f.totalBaht), 0);
    const maint = allMaintenance
      .filter((m) => m.vehicleId === v.id)
      .reduce((sum, m) => sum + Number(m.costBaht), 0);
    const incidents = allIncidents.filter((i) => i.vehicleId === v.id).length;
    const bahtPerKm = km > 0 && fuel > 0 ? fuel / km : null;
    return { vehicle: v, tripCount: trips.length, km, fuel, maint, incidents, bahtPerKm };
  });

  // Executive Anomalies / Alerts
  const expiryAlerts: string[] = [];
  for (const { vehicle, asset } of filteredFleet) {
    if (!asset) continue;
    const checks = [
      { label: "ประกันภัย", dateStr: asset.insuranceExpiry },
      { label: "พ.ร.บ.", dateStr: asset.actExpiry },
      { label: "ตรวจสภาพรถ", dateStr: asset.inspectionExpiry },
    ];
    for (const c of checks) {
      const ev = evaluateExpiryStatus(c.dateStr);
      if (
        (ev.status === "EXPIRED" || ev.status === "EXPIRING_SOON") &&
        ev.daysRemaining != null
      ) {
        expiryAlerts.push(
          `${vehicle.plateNumber} — ${c.label} ${
            ev.status === "EXPIRED"
              ? `หมดอายุแล้ว ${Math.abs(ev.daysRemaining)} วัน`
              : `เหลืออีก ${ev.daysRemaining} วัน`
          }`
        );
      }
    }
  }

  const varianceTrips = allTrips.filter((t) => t.varianceFlag);
  const specialRequests = allRequests.filter(
    (r) => r.isEmergencyRetroactive || Boolean(r.overrideReason)
  );
  const totalAlertCount =
    expiryAlerts.length + varianceTrips.length + specialRequests.length;

  // Monthly Trend Chart (Last 6 months from current date)
  const nowBkk = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const last6Months: string[] = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(
      Date.UTC(nowBkk.getUTCFullYear(), nowBkk.getUTCMonth() - i, 1)
    );
    last6Months.push(
      `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`
    );
  }

  const monthlySeries = last6Months.map((mKey) => {
    const km = allTripsRaw
      .filter((t) => matchVehicle(t.vehicleId) && getMonthKeyBkk(t.departureAt) === mKey)
      .reduce((sum, t) => sum + (t.actualDistanceKm ?? 0), 0);
    const fuel = allFuelRaw
      .filter((f) => matchVehicle(f.vehicleId) && getMonthKeyBkk(f.createdAt) === mKey)
      .reduce((sum, f) => sum + Number(f.totalBaht), 0);
    const trips = allRequestsRaw.filter(
      (r) =>
        matchVehicle(r.vehicleId) &&
        getMonthKeyBkk(r.departureAt) === mKey &&
        ["APPROVED", "DRIVER_ACKNOWLEDGED", "IN_USE", "COMPLETED"].includes(r.status)
    ).length;
    return { key: mKey, label: getMonthLabelTh(mKey), km, fuel, trips };
  });

  const maxMonthlyKm = Math.max(1, ...monthlySeries.map((m) => m.km));
  const maxMonthlyFuel = Math.max(1, ...monthlySeries.map((m) => m.fuel));

  // Top 5 Destinations
  const destCountMap = new Map<string, number>();
  for (const r of allRequests) {
    if (!["APPROVED", "DRIVER_ACKNOWLEDGED", "IN_USE", "COMPLETED"].includes(r.status)) {
      continue;
    }
    const key = r.destination.trim();
    if (!key) continue;
    destCountMap.set(key, (destCountMap.get(key) ?? 0) + 1);
  }
  const topDestinations = [...destCountMap.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);
  const maxDestCount = Math.max(1, topDestinations[0]?.[1] ?? 1);

  return (
    <NavShell user={user}>
      <div className="space-y-6">
        {/* Header & Period Filter */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-800">แดชบอร์ดรายงาน</h1>
            <div className="text-xs text-slate-500 mt-0.5">ช่วงข้อมูล: {period.label}</div>
          </div>

          <DashboardPeriodFilter
            range={range}
            month={month}
            vehicleId={selectedVehicleId}
            vehicles={fleetVehicles.map(({ vehicle: v }) => ({
              id: v.id,
              plateNumber: v.plateNumber,
              vehicleType: v.vehicleType,
            }))}
          />
        </div>

        {/* Executive KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-xl border border-emerald-200/80 border-l-4 border-l-emerald-600 bg-gradient-to-br from-white to-emerald-50/40 p-4 shadow-xs">
            <div className="text-xs font-medium text-emerald-800">คำขอที่อนุมัติแล้ว</div>
            <div className="text-2xl font-bold text-emerald-700 mt-1">
              {approvedRequests}
              <span className="text-xs font-normal text-slate-400 ml-1">
                / {allRequests.length}
              </span>
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              เสร็จสิ้น {completedRequests} เที่ยว
            </div>
          </div>

          <div className="rounded-xl border border-sky-200/80 border-l-4 border-l-sky-600 bg-gradient-to-br from-white to-sky-50/40 p-4 shadow-xs">
            <div className="text-xs font-medium text-sky-800">ระยะทางวิ่งจริงรวม</div>
            <div className="text-2xl font-bold text-sky-700 mt-1">
              {totalActualKm.toLocaleString()}
              <span className="text-xs font-normal text-slate-500 ml-1">กม.</span>
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              รถราชการ {filteredFleet.length} คัน
            </div>
          </div>

          <div className="rounded-xl border border-amber-200/80 border-l-4 border-l-amber-500 bg-gradient-to-br from-white to-amber-50/40 p-4 shadow-xs">
            <div className="text-xs font-medium text-amber-800">ค่าน้ำมันรวม</div>
            <div className="text-2xl font-bold text-amber-700 mt-1">
              {totalFuelBaht.toLocaleString("th-TH", { maximumFractionDigits: 0 })}
              <span className="text-xs font-normal text-slate-500 ml-1">฿</span>
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              งบกลาง {centralFuel.toLocaleString("th-TH", { maximumFractionDigits: 0 })} • โครงการ{" "}
              {projectFuel.toLocaleString("th-TH", { maximumFractionDigits: 0 })}
            </div>
          </div>

          <div className="rounded-xl border border-indigo-200/80 border-l-4 border-l-indigo-600 bg-gradient-to-br from-white to-indigo-50/40 p-4 shadow-xs">
            <div className="text-xs font-medium text-indigo-800">ซ่อมบำรุง / อุบัติเหตุ</div>
            <div className="text-2xl font-bold text-indigo-700 mt-1">
              {totalMaintBaht.toLocaleString("th-TH", { maximumFractionDigits: 0 })}
              <span className="text-xs font-normal text-slate-500 ml-1">฿</span>
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              ซ่อม {allMaintenance.length} ครั้ง • อุบัติเหตุ {allIncidents.length} ครั้ง
            </div>
          </div>
        </div>

        {/* Anomaly / Governance Alerts Box */}
        <div
          className={`rounded-xl border p-4 text-xs ${
            totalAlertCount > 0
              ? "bg-amber-50/80 border-amber-200 text-amber-950"
              : "bg-emerald-50/70 border-emerald-200 text-emerald-900"
          }`}
        >
          <div className="font-semibold text-sm flex items-center justify-between gap-2">
            <span>
              {totalAlertCount > 0
                ? `รายการที่ควรตรวจสอบ (${totalAlertCount} รายการ)`
                : "✅ ไม่พบรายการผิดปกติในช่วงเวลานี้"}
            </span>
          </div>

          {totalAlertCount > 0 && (
            <ul className="mt-2 space-y-1.5">
              {expiryAlerts.map((msg, i) => (
                <li key={`exp-${i}`}>• เอกสารรถ: {msg}</li>
              ))}
              {varianceTrips.map((t) => (
                <li key={`var-${t.requestId}`}>
                  • ระยะทางต่างเกินเกณฑ์:{" "}
                  <Link href={`/requests/${t.requestId}`} className="underline font-medium">
                    {t.requestNo}
                  </Link>{" "}
                  ({t.destination} — ต่าง {t.variancePct}%)
                </li>
              ))}
              {specialRequests.map((r) => (
                <li key={`sp-${r.id}`}>
                  • {r.isEmergencyRetroactive ? "ฉุกเฉินย้อนหลัง" : "แทรกคิว"}:{" "}
                  <Link href={`/requests/${r.id}`} className="underline font-medium">
                    {r.requestNo}
                  </Link>{" "}
                  ({r.destination})
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Per-Vehicle Comparison */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {vehicleStats.map((s) => {
            const isVan = s.vehicle.vehicleType === "VAN";
            return (
              <div
                key={s.vehicle.id}
                className={`bg-white rounded-xl border border-t-4 p-5 shadow-xs space-y-3 ${
                  isVan
                    ? "border-emerald-200/80 border-t-emerald-600"
                    : "border-sky-200/80 border-t-sky-600"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span
                      className={`text-xs font-medium px-2.5 py-0.5 rounded-full ${
                        isVan
                          ? "bg-emerald-50 text-emerald-800"
                          : "bg-sky-50 text-sky-800"
                      }`}
                    >
                      {isVan ? "รถตู้" : "รถกระบะ"}
                    </span>
                    <div className="text-lg font-bold text-slate-800 mt-1">
                      {s.vehicle.plateNumber}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-xs text-slate-500">เฉลี่ยค่าน้ำมัน</div>
                    <div
                      className={`text-base font-bold ${
                        isVan ? "text-emerald-700" : "text-sky-700"
                      }`}
                    >
                      {s.bahtPerKm != null ? `${s.bahtPerKm.toFixed(2)} ฿/กม.` : "-"}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-slate-100 text-xs">
                  <div>
                    <div className="text-slate-500">เที่ยววิ่งจริง</div>
                    <div className="font-semibold text-slate-800 mt-0.5">{s.tripCount} เที่ยว</div>
                  </div>
                  <div>
                    <div className="text-slate-500">ระยะทางรวม</div>
                    <div className="font-semibold text-slate-800 mt-0.5">
                      {s.km.toLocaleString()} กม.
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">ค่าน้ำมัน</div>
                    <div className="font-semibold text-amber-700 mt-0.5">
                      {s.fuel.toLocaleString("th-TH", { maximumFractionDigits: 0 })} ฿
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">ซ่อมบำรุง</div>
                    <div className="font-semibold text-slate-800 mt-0.5">
                      {s.maint.toLocaleString("th-TH", { maximumFractionDigits: 0 })} ฿
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Monthly Bar Chart & Top 5 Destinations */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* 6-Month Bar Chart */}
          <div className="bg-white rounded-xl border border-slate-200 border-t-2 border-t-emerald-600 p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-800">
                แนวโน้มรายเดือน (6 เดือนล่าสุด)
              </h2>
              <div className="flex items-center gap-3 text-[11px] text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600" />
                  ระยะทาง (กม.)
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-xs bg-amber-500" />
                  ค่าน้ำมัน (฿)
                </span>
              </div>
            </div>

            <div className="grid grid-cols-6 gap-2 items-end h-40 pt-2">
              {monthlySeries.map((m) => {
                const kmPct = m.km > 0 ? Math.max(8, Math.round((m.km / maxMonthlyKm) * 100)) : 2;
                const fuelPct =
                  m.fuel > 0 ? Math.max(8, Math.round((m.fuel / maxMonthlyFuel) * 100)) : 2;
                return (
                  <div key={m.key} className="flex flex-col items-center h-full justify-end gap-1.5">
                    <div className="w-full flex items-end justify-center gap-1 h-28">
                      <div
                        title={`ระยะทาง: ${m.km.toLocaleString()} กม. (${m.trips} เที่ยว)`}
                        style={{ height: `${kmPct}%` }}
                        className="w-3.5 sm:w-4 rounded-t bg-emerald-600 transition-all"
                      />
                      <div
                        title={`ค่าน้ำมัน: ${m.fuel.toLocaleString("th-TH", { maximumFractionDigits: 0 })} บาท`}
                        style={{ height: `${fuelPct}%` }}
                        className="w-3.5 sm:w-4 rounded-t bg-amber-500 transition-all"
                      />
                    </div>
                    <div className="text-[10px] text-slate-500 text-center truncate w-full">
                      {m.label}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Top 5 Destinations */}
          <div className="bg-white rounded-xl border border-slate-200 border-t-2 border-t-teal-600 p-5 shadow-xs space-y-3">
            <h2 className="text-sm font-semibold text-slate-800">
              ปลายทางที่เดินทางบ่อยที่สุด (5 อันดับ)
            </h2>
            {topDestinations.length === 0 ? (
              <div className="text-xs text-slate-400 py-8 text-center">
                ยังไม่มีข้อมูลการเดินทางในช่วงเวลานี้
              </div>
            ) : (
              <div className="space-y-3">
                {topDestinations.map(([dest, count], idx) => (
                  <div key={dest} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-slate-700 font-medium truncate">
                        {idx + 1}. {dest}
                      </span>
                      <span className="text-slate-500 shrink-0">{count} เที่ยว</span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        style={{ width: `${Math.round((count / maxDestCount) * 100)}%` }}
                        className="h-full rounded-full bg-emerald-600"
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Quick Links & Exports */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
          <Link
            href="/reports/annex-4"
            className="bg-white hover:bg-emerald-50/40 rounded-xl border border-emerald-200/80 border-l-4 border-l-emerald-600 p-4 shadow-xs transition-colors"
          >
            <div className="font-semibold text-emerald-900">สมุดใช้รถ (แบบ 4)</div>
            <div className="text-xs text-slate-500 mt-0.5">เปิดดูและพิมพ์ →</div>
          </Link>
          <Link
            href="/fuel"
            className="bg-white hover:bg-amber-50/40 rounded-xl border border-amber-200/80 border-l-4 border-l-amber-500 p-4 shadow-xs transition-colors"
          >
            <div className="font-semibold text-amber-900">ค่าน้ำมัน</div>
            <div className="text-xs text-slate-500 mt-0.5">ดูรายการทั้งหมด →</div>
          </Link>
          <Link
            href="/maintenance"
            className="bg-white hover:bg-indigo-50/40 rounded-xl border border-indigo-200/80 border-l-4 border-l-indigo-600 p-4 shadow-xs transition-colors"
          >
            <div className="font-semibold text-indigo-900">ซ่อมบำรุง</div>
            <div className="text-xs text-slate-500 mt-0.5">ดูประวัติซ่อม →</div>
          </Link>
          <Link
            href="/incidents"
            className="bg-white hover:bg-rose-50/40 rounded-xl border border-rose-200/80 border-l-4 border-l-rose-500 p-4 shadow-xs transition-colors"
          >
            <div className="font-semibold text-rose-900">อุบัติเหตุ</div>
            <div className="text-xs text-slate-500 mt-0.5">ดูรายงานเหตุการณ์ →</div>
          </Link>
        </div>

        {/* Export Bar */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm font-semibold text-slate-800">ส่งออกข้อมูล (Excel / CSV)</span>
          <div className="flex flex-wrap gap-2 text-xs">
            <a
              href="/api/exports/audit-pack?type=requests"
              className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-medium"
            >
              การใช้รถ
            </a>
            <a
              href="/api/exports/audit-pack?type=fuel"
              className="px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white font-medium"
            >
              ค่าน้ำมัน
            </a>
            <a
              href="/api/exports/audit-pack?type=maintenance"
              className="px-3 py-1.5 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white font-medium"
            >
              ซ่อมบำรุง
            </a>
            <a
              href="/api/exports/audit-pack?type=audit_logs"
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white font-medium"
            >
              ประวัติระบบ
            </a>
          </div>
        </div>

        {/* Collapsible PDF Snapshots & System Audit Log */}
        <div className="space-y-3">
          <details className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
            <summary className="px-4 py-3 bg-slate-50 cursor-pointer font-semibold text-sm text-slate-800 select-none">
              เอกสาร PDF ที่ออกแล้ว ({snapshots.length} รายการ)
            </summary>
            <div className="overflow-x-auto border-t border-slate-200">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">วันเวลา</th>
                    <th className="px-4 py-2.5 font-medium">แบบฟอร์ม</th>
                    <th className="px-4 py-2.5 font-medium">สถานะ</th>
                    <th className="px-4 py-2.5 font-medium">รหัสตรวจสอบ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {snapshots.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-6 text-center text-slate-400">
                        ยังไม่มีเอกสาร
                      </td>
                    </tr>
                  ) : (
                    snapshots.map((s) => (
                      <tr key={s.id}>
                        <td className="px-4 py-2.5 whitespace-nowrap">{formatTh(s.generatedAt)}</td>
                        <td className="px-4 py-2.5 font-medium">
                          {s.formType} v{s.version}
                        </td>
                        <td className="px-4 py-2.5">{s.status}</td>
                        <td className="px-4 py-2.5 font-mono">
                          <Link
                            href={`/verify/${s.verificationCode}`}
                            className="text-emerald-700 hover:underline"
                          >
                            {s.verificationCode}
                          </Link>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </details>

          <details className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
            <summary className="px-4 py-3 bg-slate-50 cursor-pointer font-semibold text-sm text-slate-800 select-none">
              ประวัติการใช้งานระบบ ({logs.length} รายการล่าสุด)
            </summary>
            <div className="overflow-x-auto border-t border-slate-200">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">วันเวลา</th>
                    <th className="px-4 py-2.5 font-medium">ผู้ดำเนินการ</th>
                    <th className="px-4 py-2.5 font-medium">การกระทำ</th>
                    <th className="px-4 py-2.5 font-medium">หมายเหตุ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {logs.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-6 text-center text-slate-400">
                        ยังไม่มีประวัติการใช้งาน
                      </td>
                    </tr>
                  ) : (
                    logs.map((l) => (
                      <tr key={l.id}>
                        <td className="px-4 py-2.5 whitespace-nowrap">{formatTh(l.createdAt)}</td>
                        <td className="px-4 py-2.5 font-medium">{l.actorName ?? "ระบบ"}</td>
                        <td className="px-4 py-2.5 font-medium text-emerald-800">{l.action}</td>
                        <td className="px-4 py-2.5 text-slate-600">{l.reason ?? "-"}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </details>
        </div>
      </div>
    </NavShell>
  );
}
