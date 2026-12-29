import { redirect } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { accidentReports, vehicles } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { NavShell } from "@/components/nav-shell";
import { IncidentForm } from "@/features/phase2/components/incident-form";

function fmt(d: Date): string {
  return new Intl.DateTimeFormat("th-TH", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Bangkok",
  }).format(d);
}

export default async function IncidentsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const fleetVehicles = await db.select().from(vehicles);
  const reports = await db
    .select({
      report: accidentReports,
      plateNumber: vehicles.plateNumber,
    })
    .from(accidentReports)
    .leftJoin(vehicles, eq(accidentReports.vehicleId, vehicles.id))
    .orderBy(desc(accidentReports.incidentAt))
    .limit(50);

  return (
    <NavShell user={user}>
      <div className="max-w-5xl mx-auto">
        <h1 className="text-2xl font-bold text-slate-900 mb-1">
          รายงานอุบัติเหตุ / ความเสียหาย (แบบ 5)
        </h1>
        <p className="text-sm text-slate-600 mb-6">
          ช่องทางแจ้งเหตุฉุกเฉินระหว่างหรือหลังการเดินทาง พร้อมหลักฐานภาพถ่ายและออก PDF แบบ 5 (ห้ามลบประวัติ)
        </p>

        {user.role !== "AUDITOR_EXEC" && <IncidentForm vehicles={fleetVehicles} />}

        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-100 text-slate-700 uppercase">
                <tr>
                  <th className="px-4 py-3">เลขที่รายงาน</th>
                  <th className="px-4 py-3">ทะเบียน / พขร.</th>
                  <th className="px-4 py-3">วันเวลา & สถานที่</th>
                  <th className="px-4 py-3">ความรุนแรง / ความเสียหาย</th>
                  <th className="px-4 py-3 text-right">เอกสาร</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {reports.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                      ยังไม่มีรายงานอุบัติเหตุ
                    </td>
                  </tr>
                ) : (
                  reports.map(({ report, plateNumber }) => (
                    <tr key={report.id}>
                      <td className="px-4 py-3 font-mono font-semibold">{report.reportNo}</td>
                      <td className="px-4 py-3">
                        <div className="font-semibold">{plateNumber}</div>
                        <div className="text-slate-500">{report.driverName}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div>{fmt(report.incidentAt)}</div>
                        <div className="text-slate-600">{report.location}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-900 font-semibold">
                          {report.severity}
                        </span>
                        <div className="mt-1 text-slate-700">{report.damageSummary}</div>
                      </td>
                      <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                        <a
                          href={`/api/documents/incident/${report.id}/pdf`}
                          target="_blank"
                          className="text-rose-700 font-semibold hover:underline"
                        >
                          PDF แบบ 5
                        </a>
                        {report.photoPath && (
                          <a
                            href={`/api/files/${report.photoPath}`}
                            target="_blank"
                            className="text-blue-700 hover:underline"
                          >
                            ดูรูป
                          </a>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </NavShell>
  );
}
