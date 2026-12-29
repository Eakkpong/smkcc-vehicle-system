import { redirect } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { fuelExpenseRecords, vehicles } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { NavShell } from "@/components/nav-shell";
import { FuelRecordForm } from "@/features/fuel/components/fuel-record-form";

export default async function FuelPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const fleetVehicles = await db.select().from(vehicles);
  const records = await db
    .select({
      record: fuelExpenseRecords,
      plateNumber: vehicles.plateNumber,
    })
    .from(fuelExpenseRecords)
    .leftJoin(vehicles, eq(fuelExpenseRecords.vehicleId, vehicles.id))
    .orderBy(desc(fuelExpenseRecords.createdAt))
    .limit(100);

  const centralTotal = records
    .filter((r) => r.record.fundingSource === "CENTRAL_BUDGET")
    .reduce((sum, r) => sum + Number(r.record.totalBaht), 0);
  const projectTotal = records
    .filter((r) => r.record.fundingSource === "PROJECT_BUDGET")
    .reduce((sum, r) => sum + Number(r.record.totalBaht), 0);
  const grandTotal = centralTotal + projectTotal;

  return (
    <NavShell user={user}>
      <div className="max-w-5xl mx-auto">
        <h1 className="text-2xl font-bold text-slate-900">
          บันทึกค่าน้ำมันและอัตราสิ้นเปลือง (บาท/กม.)
        </h1>

        {/* Mandatory Financial Separation Banner */}
        <div className="mt-3 mb-6 p-4 rounded-xl bg-amber-50 border-2 border-amber-400 text-sm text-amber-950">
          <strong>⚠️ ขอบเขตการแยกอำนาจทางการเงิน (Financial Separation Notice):</strong>{" "}
          ข้อมูลค่าน้ำมันและใบกำกับภาษีในหน้านี้ใช้เพื่อ{" "}
          <strong>การตรวจสอบและเปรียบเทียบอัตราสิ้นเปลือง (บาท/กม.) เท่านั้น</strong>{" "}
          ระบบนี้ไม่มีสิทธิ์และไม่ทำการอนุมัติจ่ายเงินหรือเบิกจ่ายงบประมาณแต่อย่างใด
        </div>

        {/* Summary Cards by Funding Source */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
            <div className="text-xs text-slate-500">ยอดค่าน้ำมัน — งบกลาง (รายเดือน)</div>
            <div className="text-xl font-mono font-bold text-slate-900 mt-1">
              {centralTotal.toLocaleString("th-TH", { minimumFractionDigits: 2 })} ฿
            </div>
          </div>
          <div className="bg-white rounded-xl border border-purple-200 p-4 shadow-xs">
            <div className="text-xs text-purple-700">ยอดค่าน้ำมัน — งบโครงการ (สำเนาภาพ)</div>
            <div className="text-xl font-mono font-bold text-purple-900 mt-1">
              {projectTotal.toLocaleString("th-TH", { minimumFractionDigits: 2 })} ฿
            </div>
          </div>
          <div className="bg-white rounded-xl border border-emerald-200 p-4 shadow-xs">
            <div className="text-xs text-emerald-700">รวมทุกแหล่งเงิน (เทียบอัตราสิ้นเปลืองจริง)</div>
            <div className="text-xl font-mono font-bold text-emerald-900 mt-1">
              {grandTotal.toLocaleString("th-TH", { minimumFractionDigits: 2 })} ฿
            </div>
          </div>
        </div>

        {(user.role === "FLEET_CONTROLLER" ||
          user.role === "DRIVER" ||
          user.role === "REQUESTER") && (
          <FuelRecordForm
            vehicles={fleetVehicles}
            defaultFundingSource={
              user.role === "REQUESTER" ? "PROJECT_BUDGET" : "CENTRAL_BUDGET"
            }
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
