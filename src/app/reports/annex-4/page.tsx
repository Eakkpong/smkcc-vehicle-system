import { redirect } from "next/navigation";
import { and, asc, eq, gte, inArray, lt } from "drizzle-orm";
import { db } from "@/db";
import { vehicleRequests, vehicles, tripLogs, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { NavShell } from "@/components/nav-shell";
import { Annex4Toolbar } from "@/features/documents/components/annex4-toolbar";

function formatThaiDateShort(date: Date | null | undefined): string {
  if (!date) return "";
  return new Intl.DateTimeFormat("th-TH", {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
    timeZone: "Asia/Bangkok",
  }).format(date);
}

function formatThaiTime(date: Date | null | undefined): string {
  if (!date) return "";
  return new Intl.DateTimeFormat("th-TH", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Bangkok",
  }).format(date);
}

const MIN_VISIBLE_ROWS = 15;

export default async function Annex4LogbookReportPage({
  searchParams,
}: {
  searchParams: Promise<{ vehicleId?: string; month?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!["FLEET_CONTROLLER", "APPROVER", "AUDITOR_EXEC"].includes(user.role)) {
    redirect("/");
  }

  const params = await searchParams;
  const fleetVehicles = await db.select().from(vehicles);
  const selectedVehicle =
    fleetVehicles.find((v) => v.id === params.vehicleId) ?? fleetVehicles[0];

  const selectedMonth = params.month ?? "";

  const conditions = [
    inArray(vehicleRequests.status, [
      "APPROVED",
      "DRIVER_ACKNOWLEDGED",
      "IN_USE",
      "COMPLETED",
    ]),
  ];

  if (selectedVehicle) {
    conditions.push(eq(vehicleRequests.vehicleId, selectedVehicle.id));
  }

  if (selectedMonth && /^\d{4}-\d{2}$/.test(selectedMonth)) {
    const [yStr, mStr] = selectedMonth.split("-");
    const year = Number(yStr);
    const month = Number(mStr);
    const start = new Date(Date.UTC(year, month - 1, 1, -7, 0, 0));
    const end = new Date(Date.UTC(year, month, 1, -7, 0, 0));
    conditions.push(gte(vehicleRequests.departureAt, start));
    conditions.push(lt(vehicleRequests.departureAt, end));
  }

  const rows = selectedVehicle
    ? await db
        .select({
          requestNo: vehicleRequests.requestNo,
          status: vehicleRequests.status,
          requesterName: users.fullName,
          destination: vehicleRequests.destination,
          driverName: vehicleRequests.driverName,
          departureAt: vehicleRequests.departureAt,
          returnAt: vehicleRequests.returnAt,
          checkedOutAt: tripLogs.checkedOutAt,
          checkedInAt: tripLogs.checkedInAt,
          departureOdometerKm: tripLogs.departureOdometerKm,
          returnOdometerKm: tripLogs.returnOdometerKm,
          actualDistanceKm: tripLogs.actualDistanceKm,
          damageNotes: tripLogs.damageNotes,
          varianceFlag: tripLogs.varianceFlag,
          variancePct: tripLogs.variancePct,
        })
        .from(vehicleRequests)
        .leftJoin(users, eq(vehicleRequests.requesterId, users.id))
        .leftJoin(tripLogs, eq(vehicleRequests.id, tripLogs.requestId))
        .where(and(...conditions))
        .orderBy(asc(vehicleRequests.departureAt))
    : [];

  const emptyRowCount = Math.max(0, MIN_VISIBLE_ROWS - rows.length);

  return (
    <NavShell user={user}>
      <style>{`
        @media print {
          @page {
            size: A4 landscape;
            margin: 10mm;
          }
          header, footer {
            display: none !important;
          }
          main {
            max-width: 100% !important;
            padding: 0 !important;
            margin: 0 !important;
          }
          body {
            background: #ffffff !important;
          }
        }
      `}</style>

      <div className="print:hidden mb-4">
        <h1 className="text-2xl font-bold text-slate-900">
          สมุดบันทึกการใช้รถส่วนกลาง (แบบ 4 — ญ 11)
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          รูปแบบเอกสารราชการมาตรฐาน (A4 แนวนอน) ดึงข้อมูลตรงจากฐานข้อมูลกลาง แยกเล่มตามทะเบียนรถแต่ละคัน
        </p>
      </div>

      {selectedVehicle && (
        <Annex4Toolbar
          vehicles={fleetVehicles}
          selectedVehicleId={selectedVehicle.id}
          selectedMonth={selectedMonth}
        />
      )}

      {/* Official Form Sheet: ญ 11 / สำนักงานปลัดกระทรวง (แบบ 4) */}
      <div className="bg-white border border-slate-300 print:border-0 p-6 print:p-0 shadow-xs print:shadow-none text-black">
        <div className="text-center font-bold text-base mb-2">บันทึกการใช้รถยนต์</div>

        <div className="flex items-end justify-between text-xs mb-2">
          <div>
            <span className="font-semibold">หมายเลขทะเบียน</span>{" "}
            <span className="inline-block border-b border-black min-w-[180px] px-2 font-semibold text-center">
              {selectedVehicle?.plateNumber ?? ""}
            </span>
          </div>
          <div className="text-right leading-tight">
            <div className="font-semibold">ญ 11</div>
            <div>สำนักงานปลัดกระทรวง (แบบ 4)</div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse border border-black text-[11px]">
            <thead>
              <tr className="bg-[#dbe3f3] print:bg-[#dbe3f3]">
                <th colSpan={2} className="border border-black px-1.5 py-1 text-center font-semibold">
                  ออกเดินทาง
                </th>
                <th rowSpan={2} className="border border-black px-2 py-1 text-center font-semibold w-[14%]">
                  ผู้ใช้รถ
                </th>
                <th rowSpan={2} className="border border-black px-2 py-1 text-center font-semibold w-[19%]">
                  สถานที่ไป
                </th>
                <th rowSpan={2} className="border border-black px-1.5 py-1 text-center font-semibold w-[7%]">
                  เลข กม.
                </th>
                <th colSpan={2} className="border border-black px-1.5 py-1 text-center font-semibold">
                  กลับถึงสำนักงาน
                </th>
                <th rowSpan={2} className="border border-black px-1.5 py-1 text-center font-semibold w-[7%]">
                  เลข กม.
                </th>
                <th rowSpan={2} className="border border-black px-1.5 py-1 text-center font-semibold w-[7%]">
                  ระยะทาง
                  <br />
                  กม.
                </th>
                <th rowSpan={2} className="border border-black px-2 py-1 text-center font-semibold w-[12%]">
                  พนักงานขับรถ
                </th>
                <th rowSpan={2} className="border border-black px-2 py-1 text-center font-semibold w-[12%]">
                  หมายเหตุ
                </th>
              </tr>
              <tr className="bg-[#dbe3f3] print:bg-[#dbe3f3]">
                <th className="border border-black px-1 py-1 text-center font-semibold w-[6%]">
                  วันที่
                </th>
                <th className="border border-black px-1 py-1 text-center font-semibold w-[5%]">
                  เวลา
                </th>
                <th className="border border-black px-1 py-1 text-center font-semibold w-[6%]">
                  วันที่
                </th>
                <th className="border border-black px-1 py-1 text-center font-semibold w-[5%]">
                  เวลา
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const depTime = r.checkedOutAt ?? r.departureAt;
                const retTime = r.checkedInAt ?? (r.status === "COMPLETED" ? r.returnAt : null);
                const remarkParts = [
                  r.requestNo,
                  r.damageNotes ? r.damageNotes : "",
                  r.varianceFlag && r.variancePct ? `ต่าง ${r.variancePct}%` : "",
                ].filter(Boolean);

                return (
                  <tr key={r.requestNo} className="h-7">
                    <td className="border border-black px-1 py-1 text-center whitespace-nowrap">
                      {formatThaiDateShort(depTime)}
                    </td>
                    <td className="border border-black px-1 py-1 text-center whitespace-nowrap">
                      {formatThaiTime(depTime)}
                    </td>
                    <td className="border border-black px-1.5 py-1">
                      {r.requesterName ?? "-"}
                    </td>
                    <td className="border border-black px-1.5 py-1">{r.destination}</td>
                    <td className="border border-black px-1.5 py-1 text-right font-mono">
                      {r.departureOdometerKm != null
                        ? r.departureOdometerKm.toLocaleString()
                        : ""}
                    </td>
                    <td className="border border-black px-1 py-1 text-center whitespace-nowrap">
                      {formatThaiDateShort(retTime)}
                    </td>
                    <td className="border border-black px-1 py-1 text-center whitespace-nowrap">
                      {formatThaiTime(retTime)}
                    </td>
                    <td className="border border-black px-1.5 py-1 text-right font-mono">
                      {r.returnOdometerKm != null ? r.returnOdometerKm.toLocaleString() : ""}
                    </td>
                    <td className="border border-black px-1.5 py-1 text-right font-mono font-semibold">
                      {r.actualDistanceKm != null ? r.actualDistanceKm.toLocaleString() : ""}
                    </td>
                    <td className="border border-black px-1.5 py-1">{r.driverName || "-"}</td>
                    <td className="border border-black px-1.5 py-1 text-[10px]">
                      {remarkParts.join(" | ")}
                    </td>
                  </tr>
                );
              })}

              {Array.from({ length: emptyRowCount }).map((_, idx) => (
                <tr key={`empty-${idx}`} className="h-7">
                  <td className="border border-black px-1 py-1">&nbsp;</td>
                  <td className="border border-black px-1 py-1" />
                  <td className="border border-black px-1 py-1" />
                  <td className="border border-black px-1 py-1" />
                  <td className="border border-black px-1 py-1" />
                  <td className="border border-black px-1 py-1" />
                  <td className="border border-black px-1 py-1" />
                  <td className="border border-black px-1 py-1" />
                  <td className="border border-black px-1 py-1" />
                  <td className="border border-black px-1 py-1" />
                  <td className="border border-black px-1 py-1" />
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Official Sign-off Footer */}
        <div className="mt-6 flex justify-end pr-12 text-xs">
          <div className="text-center">
            <div>
              ผู้บันทึก{" "}
              <span className="inline-block border-b border-black w-56">&nbsp;</span>
            </div>
            <div className="mt-1 text-[11px] text-slate-600 print:text-black">
              ({user.fullName})
            </div>
          </div>
        </div>
      </div>
    </NavShell>
  );
}
