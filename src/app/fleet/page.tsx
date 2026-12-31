import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import {
  vehicles,
  vehicleOdometerBaselines,
  vehicleAssetRegisters,
} from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { NavShell } from "@/components/nav-shell";
import { BaselineLockForm } from "@/features/vehicles/components/baseline-lock-form";
import { AssetRegisterForm } from "@/features/phase2/components/asset-register-form";

export default async function FleetPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!["FLEET_CONTROLLER", "APPROVER", "AUDITOR_EXEC", "SYSTEM_ADMIN"].includes(user.role)) {
    redirect("/");
  }

  const fleet = await db
    .select({
      vehicle: vehicles,
      baseline: vehicleOdometerBaselines,
      asset: vehicleAssetRegisters,
    })
    .from(vehicles)
    .leftJoin(
      vehicleOdometerBaselines,
      eq(vehicles.id, vehicleOdometerBaselines.vehicleId)
    )
    .leftJoin(
      vehicleAssetRegisters,
      eq(vehicles.id, vehicleAssetRegisters.vehicleId)
    );

  const STATUS_TH: Record<string, string> = {
    ACTIVE: "พร้อมใช้งาน",
    MAINTENANCE: "ซ่อมบำรุง",
    INACTIVE: "งดใช้งาน",
  };

  return (
    <NavShell user={user}>
      <div className="max-w-4xl mx-auto">
        <h1 className="text-2xl font-bold text-slate-800 mb-5">
          ทะเบียนรถราชการ
        </h1>

        <div className="space-y-6">
          {fleet.map(({ vehicle, baseline, asset }) => (
            <div
              key={vehicle.id}
              className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6 shadow-xs"
            >
              <div className="flex flex-wrap justify-between gap-2">
                <div>
                  <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800">
                    {vehicle.vehicleType === "VAN" ? "รถตู้" : "รถกระบะ"}
                  </span>
                  <h2 className="text-xl font-bold text-slate-800 mt-2">
                    {vehicle.plateNumber}
                  </h2>
                  <p className="text-sm text-slate-500">{vehicle.brandModel}</p>
                </div>
                <div className="text-xs text-slate-500 text-right space-y-1.5">
                  <div>
                    {STATUS_TH[vehicle.status] ?? vehicle.status} • {vehicle.seatCapacity} ที่นั่ง
                  </div>
                  <div className="flex gap-2 justify-end">
                    <a
                      href={`/api/documents/vehicle/${vehicle.id}/pdf?form=ANNEX_1_2`}
                      target="_blank"
                      className="px-2.5 py-1 rounded-md bg-emerald-700 hover:bg-emerald-800 text-white font-medium"
                    >
                      PDF แบบ 1/2
                    </a>
                    <a
                      href={`/api/documents/vehicle/${vehicle.id}/pdf?form=ANNEX_6`}
                      target="_blank"
                      className="px-2.5 py-1 rounded-md bg-indigo-700 hover:bg-indigo-800 text-white font-medium"
                    >
                      PDF แบบ 6
                    </a>
                  </div>
                </div>
              </div>

              {asset && (
                <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs bg-slate-50 p-3 rounded-lg border border-slate-200">
                  <div>
                    <span className="text-slate-500 block">หมดอายุประกันภัย</span>
                    <strong>{asset.insuranceExpiry ?? "-"}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">หมดอายุ พ.ร.บ.</span>
                    <strong>{asset.actExpiry ?? "-"}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">หมดอายุตรวจสภาพ</span>
                    <strong>{asset.inspectionExpiry ?? "-"}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">เกณฑ์น้ำมันรายปี</span>
                    <strong>
                      {asset.annualFuelBenchmarkKmPerLiter
                        ? `${asset.annualFuelBenchmarkKmPerLiter} กม./ลิตร`
                        : "-"}
                    </strong>
                  </div>
                </div>
              )}

              {user.role === "FLEET_CONTROLLER" && (
                <AssetRegisterForm vehicle={vehicle} asset={asset} />
              )}

              {baseline ? (
                <div className="mt-4 pt-4 border-t border-slate-200 grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                  <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200">
                    <div className="text-xs text-emerald-800 font-medium">
                      เลขไมล์ตั้งต้น (ล็อกแล้ว)
                    </div>
                    <div className="text-xl font-mono font-bold text-emerald-950 mt-1">
                      {baseline.initialOdometerKm.toLocaleString()} กม.
                    </div>
                    <a
                      href={`/api/files/${baseline.baselinePhotoPath}`}
                      target="_blank"
                      className="text-xs text-emerald-700 hover:underline mt-1 inline-block"
                    >
                      ดูรูปหน้าปัด
                    </a>
                  </div>

                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                    <div className="text-xs font-medium text-slate-600">
                      หมายเหตุข้อมูลเดิม
                    </div>
                    <div className="text-xs text-slate-700 mt-1 whitespace-pre-wrap">
                      {baseline.disputedLegacyNotes || "-"}
                    </div>
                  </div>
                </div>
              ) : user.role === "FLEET_CONTROLLER" ? (
                <BaselineLockForm vehicleId={vehicle.id} />
              ) : (
                <div className="mt-4 p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800">
                  ยังไม่ได้บันทึกเลขไมล์ตั้งต้น
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </NavShell>
  );
}
