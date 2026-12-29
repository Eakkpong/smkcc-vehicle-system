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
  if (!["FLEET_CONTROLLER", "APPROVER", "AUDITOR_EXEC"].includes(user.role)) {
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

  return (
    <NavShell user={user}>
      <div className="max-w-4xl mx-auto">
        <h1 className="text-2xl font-bold text-slate-900">
          ทะเบียนรถราชการ (Strict 2-Vehicle Scope) & Odometer Baselines
        </h1>
        <p className="text-sm text-slate-600 mt-1 mb-6">
          ควบคุมเฉพาะรถราชการของวิทยาลัย 2 คัน (รถตู้ 1 คัน + รถกระบะ 1 คัน) และแยกหมายเหตุข้อมูลเก่าออกจากยอดรวมระยะทางปกติอย่างเด็ดขาด
        </p>

        <div className="space-y-6">
          {fleet.map(({ vehicle, baseline, asset }) => (
            <div
              key={vehicle.id}
              className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs"
            >
              <div className="flex flex-wrap justify-between gap-2">
                <div>
                  <span className="text-xs font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-900">
                    {vehicle.vehicleType === "VAN" ? "รถตู้ราชการ (VAN)" : "รถกระบะราชการ (PICKUP)"}
                  </span>
                  <h2 className="text-xl font-bold text-slate-900 mt-2">
                    {vehicle.plateNumber}
                  </h2>
                  <p className="text-sm text-slate-600">{vehicle.brandModel}</p>
                </div>
                <div className="text-xs text-slate-500 text-right space-y-1">
                  <div>สถานะ: {vehicle.status} • {vehicle.seatCapacity} ที่นั่ง</div>
                  <div className="flex gap-2 justify-end">
                    <a
                      href={`/api/documents/vehicle/${vehicle.id}/pdf?form=ANNEX_1_2`}
                      target="_blank"
                      className="px-2.5 py-1 rounded bg-emerald-700 hover:bg-emerald-800 text-white font-semibold"
                    >
                      PDF แบบ 1/2
                    </a>
                    <a
                      href={`/api/documents/vehicle/${vehicle.id}/pdf?form=ANNEX_6`}
                      target="_blank"
                      className="px-2.5 py-1 rounded bg-indigo-700 hover:bg-indigo-800 text-white font-semibold"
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
                    <div className="text-xs text-emerald-800 font-semibold">
                      🔒 ล็อกเลขไมล์ตั้งต้น (Baseline) แล้ว
                    </div>
                    <div className="text-xl font-mono font-bold text-emerald-950 mt-1">
                      {baseline.initialOdometerKm.toLocaleString()} กม.
                    </div>
                    <a
                      href={`/api/files/${baseline.baselinePhotoPath}`}
                      target="_blank"
                      className="text-xs text-emerald-700 underline mt-1 inline-block"
                    >
                      ดูรูปถ่ายหน้าปัด Baseline
                    </a>
                  </div>

                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                    <div className="text-xs font-semibold text-slate-600">
                      หมายเหตุข้อมูลเก่า/ข้อโต้แย้ง (Isolated — ไม่รวมในยอดระยะทาง)
                    </div>
                    <div className="text-xs text-slate-700 mt-1 whitespace-pre-wrap">
                      {baseline.disputedLegacyNotes || "ไม่มีหมายเหตุข้อมูลเก่า"}
                    </div>
                  </div>
                </div>
              ) : user.role === "FLEET_CONTROLLER" ? (
                <BaselineLockForm vehicleId={vehicle.id} />
              ) : (
                <div className="mt-4 p-3 rounded bg-amber-50 border border-amber-200 text-xs text-amber-800">
                  ยังไม่ได้ล็อกเลขไมล์ตั้งต้น (ต้องดำเนินการโดย FLEET_CONTROLLER)
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </NavShell>
  );
}
