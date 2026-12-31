"use client";

import { useRouter } from "next/navigation";

interface VehicleFilterOption {
  id: string;
  plateNumber: string;
  vehicleType: string;
}

export function DashboardPeriodFilter({
  range,
  month,
  vehicleId,
  vehicles,
}: {
  range: string;
  month: string;
  vehicleId: string;
  vehicles: VehicleFilterOption[];
}) {
  const router = useRouter();

  function navigate(next: { range?: string; month?: string; vehicleId?: string }) {
    const r = next.range ?? range;
    const m = next.month !== undefined ? next.month : month;
    const v = next.vehicleId !== undefined ? next.vehicleId : vehicleId;

    const params = new URLSearchParams();
    if (r && r !== "all") params.set("range", r);
    if (r === "month" && m) params.set("month", m);
    if (v) params.set("vehicleId", v);

    const qs = params.toString();
    router.push(`/audit${qs ? `?${qs}` : ""}`);
  }

  const pills = [
    { id: "all", label: "ทั้งหมด" },
    { id: "this_month", label: "เดือนนี้" },
    { id: "fy", label: "ปีงบประมาณนี้" },
  ];

  return (
    <div className="flex flex-wrap items-center gap-2">
      {/* Vehicle Pill Buttons */}
      <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-xs">
        <button
          type="button"
          onClick={() => navigate({ vehicleId: "" })}
          className={`px-3 py-1.5 rounded-md font-medium transition-colors cursor-pointer ${
            vehicleId === ""
              ? "bg-emerald-700 text-white"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          รถทั้งหมด
        </button>
        {vehicles.map((v) => {
          const active = vehicleId === v.id;
          return (
            <button
              key={v.id}
              type="button"
              onClick={() => navigate({ vehicleId: v.id })}
              title={v.plateNumber}
              className={`px-3 py-1.5 rounded-md font-medium transition-colors cursor-pointer ${
                active
                  ? "bg-emerald-700 text-white"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {v.vehicleType === "VAN" ? "รถตู้" : "รถกระบะ"}
            </button>
          );
        })}
      </div>

      {/* Period Pills */}
      <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-xs">
        {pills.map((p) => {
          const active = range === p.id;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => navigate({ range: p.id, month: "" })}
              className={`px-3 py-1.5 rounded-md font-medium transition-colors cursor-pointer ${
                active
                  ? "bg-emerald-700 text-white"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {p.label}
            </button>
          );
        })}
      </div>

      <input
        type="month"
        value={range === "month" ? month : ""}
        onChange={(e) =>
          navigate({
            range: e.target.value ? "month" : "all",
            month: e.target.value,
          })
        }
        aria-label="เลือกเดือน"
        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
      />
    </div>
  );
}
