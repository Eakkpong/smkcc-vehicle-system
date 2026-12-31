import { redirect } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  delegations,
  users,
  routeCatalog,
  vehicles,
  vehicleOdometerBaselines,
  vehicleAssetRegisters,
} from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { NavShell } from "@/components/nav-shell";
import { DelegationManager } from "@/features/settings/components/delegation-manager";
import { StaffRoleTable } from "@/features/settings/components/staff-role-table";
import { RouteCatalogManager } from "@/features/settings/components/route-catalog-manager";
import {
  SettingsTabs,
  type SettingsTabItem,
} from "@/features/settings/components/settings-tabs";
import { BaselineLockForm } from "@/features/vehicles/components/baseline-lock-form";
import { AssetRegisterForm } from "@/features/phase2/components/asset-register-form";

function fmt(d: Date): string {
  return new Intl.DateTimeFormat("th-TH", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Asia/Bangkok",
  }).format(d);
}

const VEHICLE_STATUS_TH: Record<string, string> = {
  ACTIVE: "พร้อมใช้งาน",
  MAINTENANCE: "ซ่อมบำรุง",
  INACTIVE: "งดใช้งาน",
};

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== "FLEET_CONTROLLER" && user.role !== "SYSTEM_ADMIN") {
    redirect("/");
  }

  const params = await searchParams;

  const [allUsers, allDelegations, allRoutes, fleet] = await Promise.all([
    db.select().from(users),
    db.select().from(delegations).orderBy(desc(delegations.createdAt)),
    db.select().from(routeCatalog).orderBy(desc(routeCatalog.createdAt)),
    db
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
      ),
  ]);

  const userMap = new Map(allUsers.map((u) => [u.id, u.fullName]));

  const formattedDelegations = allDelegations.map((d) => ({
    id: d.id,
    delegatorName: userMap.get(d.delegatorId) ?? "-",
    delegateeName: userMap.get(d.delegateeId) ?? "-",
    approverLevel: d.approverLevel,
    orderReferenceNo: d.orderReferenceNo,
    effectiveFromText: fmt(d.effectiveFrom),
    expiresAtText: fmt(d.expiresAt),
    isActive: d.isActive,
  }));

  const tabs: SettingsTabItem[] = [];

  if (user.role === "SYSTEM_ADMIN") {
    tabs.push({
      id: "staff",
      label: "บุคลากรและสิทธิ์",
      content: <StaffRoleTable staff={allUsers} currentUserId={user.id} />,
    });
  }

  if (user.role === "FLEET_CONTROLLER") {
    tabs.push({
      id: "fleet",
      label: "ทะเบียนรถ",
      content: (
        <div className="space-y-4">
          {fleet.map(({ vehicle, baseline, asset }) => (
            <div
              key={vehicle.id}
              className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs"
            >
              <div className="flex flex-wrap justify-between gap-2">
                <div>
                  <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800">
                    {vehicle.vehicleType === "VAN" ? "รถตู้" : "รถกระบะ"}
                  </span>
                  <h3 className="text-lg font-bold text-slate-800 mt-1.5">
                    {vehicle.plateNumber}
                  </h3>
                  <p className="text-xs text-slate-500">{vehicle.brandModel}</p>
                </div>
                <div className="text-xs text-slate-500 text-right space-y-1.5">
                  <div>
                    {VEHICLE_STATUS_TH[vehicle.status] ?? vehicle.status} •{" "}
                    {vehicle.seatCapacity} ที่นั่ง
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
      ),
    });
  }

  if (user.role === "FLEET_CONTROLLER" || user.role === "SYSTEM_ADMIN") {
    tabs.push({
      id: "routes",
      label: "เส้นทางมาตรฐาน",
      content: <RouteCatalogManager routes={allRoutes} />,
    });
  }

  tabs.push({
    id: "delegations",
    label: "รักษาราชการแทน",
    content: (
      <DelegationManager
        staff={allUsers.map((u) => ({
          id: u.id,
          fullName: u.fullName,
          email: u.email,
          role: u.role,
        }))}
        delegations={formattedDelegations}
      />
    ),
  });

  return (
    <NavShell user={user}>
      <div className="max-w-6xl mx-auto space-y-5">
        <h1 className="text-2xl font-bold text-slate-800">ตั้งค่าระบบ</h1>
        <SettingsTabs tabs={tabs} initialTabId={params.tab} />
      </div>
    </NavShell>
  );
}
