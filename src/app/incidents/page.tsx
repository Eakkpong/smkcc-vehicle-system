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
  if (!["FLEET_CONTROLLER", "APPROVER", "AUDITOR_EXEC", "SYSTEM_ADMIN"].includes(user.role)) {
    redirect("/");
  }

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

  const SEVERITY_TH: Record<string, string> = {
    MINOR: "เล็กน้อย",
    MODERATE: "ปานกลาง",
    SEVERE: "รุนแรง",
  };

  return (
    <NavShell user={user}>
      <div className="max-w-5xl mx-auto">
        <h1 className="text-2xl font-bold text-slate-800 mb-5">
          รายงานอุบัติเหตุ
        </h1>

        {user.role === "FLEET_CONTROLLER" && <IncidentForm vehicles={fleetVehicles} />}

        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 font-medium">เลขที่รายงาน</th>
                  <th className="px-4 py-3 font-medium">ทะเบียน / พขร.</th>
                  <th className="px-4 py-3 font-medium">วันเวลาและสถานที่</th>
                  <th className="px-4 py-3 font-medium">ความเสียหาย</th>
                  <th className="px-4 py-3 font-medium text-right">เอกสาร</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {reports.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                      ยังไม่มีรายงานอุบัติเหตุ
                    </td>
                  </tr>
                ) : (
                  reports.map(({ report, plateNumber }) => (
                    <tr key={report.id}>
                      <td className="px-4 py-3 font-mono font-medium">{report.reportNo}</td>
                      <td className="px-4 py-3">
                        <div className="font-medium">{plateNumber}</div>
                        <div className="text-slate-500">{report.driverName}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div>{fmt(report.incidentAt)}</div>
                        <div className="text-slate-500">{report.location}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-800 font-medium">
                          {SEVERITY_TH[report.severity] ?? report.severity}
                        </span>
                        <div className="mt-1 text-slate-700">{report.damageSummary}</div>
                      </td>
                      <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                        <a
                          href={`/api/documents/incident/${report.id}/pdf`}
                          target="_blank"
                          className="text-rose-700 font-medium hover:underline"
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
