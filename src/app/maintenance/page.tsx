import { redirect } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { maintenanceLogs, vehicles } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { NavShell } from "@/components/nav-shell";
import { MaintenanceForm } from "@/features/phase2/components/maintenance-form";

export default async function MaintenancePage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!["FLEET_CONTROLLER", "APPROVER", "AUDITOR_EXEC"].includes(user.role)) {
    redirect("/");
  }

  const fleetVehicles = await db.select().from(vehicles);
  const logs = await db
    .select({
      log: maintenanceLogs,
      plateNumber: vehicles.plateNumber,
    })
    .from(maintenanceLogs)
    .leftJoin(vehicles, eq(maintenanceLogs.vehicleId, vehicles.id))
    .orderBy(desc(maintenanceLogs.serviceDate))
    .limit(50);

  return (
    <NavShell user={user}>
      <div className="max-w-5xl mx-auto">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h1 className="text-2xl font-bold text-slate-900">
            สมุดประวัติการซ่อมบำรุง (แบบ 6)
          </h1>
          <div className="flex gap-2">
            {fleetVehicles.map((v) => (
              <a
                key={v.id}
                href={`/api/documents/vehicle/${v.id}/pdf?form=ANNEX_6`}
                target="_blank"
                className="px-3 py-1.5 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-semibold"
              >
                PDF แบบ 6 ({v.plateNumber})
              </a>
            ))}
          </div>
        </div>

        <div className="mb-6 p-3 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-950">
          <strong>หมายเหตุ:</strong> ข้อมูลประวัติการซ่อมบำรุงแยกขาดจากบันทึกค่าน้ำมันและไม่ใช่การอนุมัติเบิกจ่ายงบประมาณ
        </div>

        {user.role === "FLEET_CONTROLLER" && <MaintenanceForm vehicles={fleetVehicles} />}

        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-100 text-slate-700 uppercase">
                <tr>
                  <th className="px-4 py-3">วันที่ซ่อม</th>
                  <th className="px-4 py-3">ทะเบียน / ไมล์</th>
                  <th className="px-4 py-3">ประเภท & อะไหล่</th>
                  <th className="px-4 py-3">ผู้ตรวจรับ</th>
                  <th className="px-4 py-3 text-right">ค่าใช้จ่ายอ้างอิง</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {logs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                      ยังไม่มีประวัติการซ่อมบำรุง
                    </td>
                  </tr>
                ) : (
                  logs.map(({ log, plateNumber }) => (
                    <tr key={log.id}>
                      <td className="px-4 py-3 whitespace-nowrap">{log.serviceDate}</td>
                      <td className="px-4 py-3">
                        <div className="font-semibold">{plateNumber}</div>
                        <div className="font-mono text-slate-500">
                          {log.odometerKm.toLocaleString()} กม.
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold">{log.serviceType}</div>
                        <div className="text-slate-600">{log.partsReplaced}</div>
                      </td>
                      <td className="px-4 py-3">{log.inspectorSignOffName}</td>
                      <td className="px-4 py-3 text-right font-mono font-semibold">
                        {log.costBaht} ฿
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
