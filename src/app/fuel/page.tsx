import { redirect } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { fuelExpenseRecords, tripLogs, vehicleRequests, vehicles } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { NavShell } from "@/components/nav-shell";
import { FuelRecordForm } from "@/features/fuel/components/fuel-record-form";

export default async function FuelPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!["FLEET_CONTROLLER", "APPROVER", "AUDITOR_EXEC", "SYSTEM_ADMIN"].includes(user.role)) {
    redirect("/");
  }

  const [fleetVehicles, records, completedTrips] = await Promise.all([
    db.select().from(vehicles),
    db
      .select({
        record: fuelExpenseRecords,
        plateNumber: vehicles.plateNumber,
      })
      .from(fuelExpenseRecords)
      .leftJoin(vehicles, eq(fuelExpenseRecords.vehicleId, vehicles.id))
      .orderBy(desc(fuelExpenseRecords.createdAt))
      .limit(100),
    db
      .select({
        vehicleId: vehicleRequests.vehicleId,
        actualDistanceKm: tripLogs.actualDistanceKm,
      })
      .from(tripLogs)
      .innerJoin(vehicleRequests, eq(tripLogs.requestId, vehicleRequests.id)),
  ]);

  const centralTotal = records
    .filter((r) => r.record.fundingSource === "CENTRAL_BUDGET")
    .reduce((sum, r) => sum + Number(r.record.totalBaht), 0);
  const projectTotal = records
    .filter((r) => r.record.fundingSource === "PROJECT_BUDGET")
    .reduce((sum, r) => sum + Number(r.record.totalBaht), 0);
  const grandTotal = centralTotal + projectTotal;

  const perVehicleStats = fleetVehicles.map((v) => {
    const vFuel = records.filter((r) => r.record.vehicleId === v.id);
    const totalBaht = vFuel.reduce((sum, r) => sum + Number(r.record.totalBaht), 0);
    const totalLiters = vFuel.reduce((sum, r) => sum + Number(r.record.liters), 0);
    const vTrips = completedTrips.filter((t) => t.vehicleId === v.id && t.actualDistanceKm != null);
    const totalKm = vTrips.reduce((sum, t) => sum + (t.actualDistanceKm ?? 0), 0);
    const avgBahtPerKm = totalKm > 0 && totalBaht > 0 ? totalBaht / totalKm : null;
    return {
      vehicle: v,
      tripCount: vTrips.length,
      totalKm,
      totalBaht,
      totalLiters,
      avgBahtPerKm,
    };
  });

  return (
    <NavShell user={user}>
      <div className="max-w-5xl mx-auto">
        <h1 className="text-2xl font-bold text-slate-800">
          บันทึกค่าน้ำมัน
        </h1>

        {/* Mandatory Financial Separation Banner */}
        <div className="mt-3 mb-5 p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
          ใช้เพื่อตรวจสอบและเปรียบเทียบอัตราสิ้นเปลือง (บาท/กม.) เท่านั้น ไม่ใช่การอนุมัติเบิกจ่ายงบประมาณ
        </div>

        {/* Summary Cards by Funding Source */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
            <div className="text-xs text-slate-500">งบกลาง</div>
            <div className="text-xl font-mono font-bold text-slate-800 mt-1">
              {centralTotal.toLocaleString("th-TH", { minimumFractionDigits: 2 })} ฿
            </div>
          </div>
          <div className="bg-white rounded-xl border border-purple-200 p-4 shadow-xs">
            <div className="text-xs text-purple-700">งบโครงการ</div>
            <div className="text-xl font-mono font-bold text-purple-900 mt-1">
              {projectTotal.toLocaleString("th-TH", { minimumFractionDigits: 2 })} ฿
            </div>
          </div>
          <div className="bg-white rounded-xl border border-emerald-200 p-4 shadow-xs">
            <div className="text-xs text-emerald-700">รวมทั้งหมด</div>
            <div className="text-xl font-mono font-bold text-emerald-900 mt-1">
              {grandTotal.toLocaleString("th-TH", { minimumFractionDigits: 2 })} ฿
            </div>
          </div>
        </div>

        {/* Per-Vehicle Summary Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
          {perVehicleStats.map((s) => (
            <div
              key={s.vehicle.id}
              className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs"
            >
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <div className="font-semibold text-sm text-slate-800">
                  {s.vehicle.vehicleType === "VAN" ? "รถตู้" : "รถกระบะ"} • {s.vehicle.plateNumber}
                </div>
                <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 font-medium">
                  {s.avgBahtPerKm != null ? `${s.avgBahtPerKm.toFixed(2)} ฿/กม.` : "รอข้อมูลระยะทาง"}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 text-xs border-t border-slate-100 pt-2.5">
                <div>
                  <div className="text-slate-500">เที่ยววิ่ง</div>
                  <div className="font-semibold text-slate-800 mt-0.5">{s.tripCount} เที่ยว</div>
                </div>
                <div>
                  <div className="text-slate-500">ระยะทางจริง</div>
                  <div className="font-semibold text-slate-800 mt-0.5">
                    {s.totalKm.toLocaleString()} กม.
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">ค่าน้ำมันรวม</div>
                  <div className="font-semibold text-emerald-800 mt-0.5">
                    {s.totalBaht.toLocaleString("th-TH", { minimumFractionDigits: 2 })} ฿
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>

        {user.role === "FLEET_CONTROLLER" && (
          <FuelRecordForm
            vehicles={fleetVehicles}
            defaultFundingSource="CENTRAL_BUDGET"
          />
        )}

        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-100 text-slate-700 text-xs uppercase">
                <tr>
                  <th className="px-4 py-3">ทะเบียนรถ</th>
                  <th className="px-4 py-3">แหล่งเงิน / โครงการ</th>
                  <th className="px-4 py-3">เลขที่ใบกำกับภาษี</th>
                  <th className="px-4 py-3">เลขไมล์ขณะเติม</th>
                  <th className="px-4 py-3">ลิตร / ยอดเงิน</th>
                  <th className="px-4 py-3">บาท/กม.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {records.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                      ยังไม่มีรายการบันทึกค่าน้ำมัน
                    </td>
                  </tr>
                ) : (
                  records.map(({ record, plateNumber }) => (
                    <tr key={record.id}>
                      <td className="px-4 py-3 font-medium">
                        {plateNumber}
                        <div className="text-[11px] text-slate-500">
                          {record.plateMatched ? "✅ ตรงทะเบียน" : "⚠️ ทะเบียนไม่ตรง"}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <span
                          className={`inline-block px-2 py-0.5 rounded font-semibold ${
                            record.fundingSource === "PROJECT_BUDGET"
                              ? "bg-purple-100 text-purple-900"
                              : "bg-slate-200 text-slate-800"
                          }`}
                        >
                          {record.fundingSource === "PROJECT_BUDGET" ? "งบโครงการ" : "งบกลาง"}
                        </span>
                        {record.projectName && (
                          <div className="text-[11px] text-slate-600 mt-0.5">
                            {record.projectName}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">
                        {record.taxInvoiceNo}
                        {record.receiptPhotoPath && (
                          <div>
                            <a
                              href={`/api/files/${record.receiptPhotoPath}`}
                              target="_blank"
                              className="text-blue-700 underline text-[11px]"
                            >
                              ดูภาพใบกำกับภาษี
                            </a>
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">
                        {record.odometerAtFillKm.toLocaleString()} กม.
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {record.liters} ลิตร / {record.totalBaht} บาท
                      </td>
                      <td className="px-4 py-3 font-mono font-semibold text-emerald-800">
                        {record.bahtPerKm ? `${record.bahtPerKm} ฿/กม.` : "-"}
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
