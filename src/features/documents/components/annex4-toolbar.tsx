"use client";

import { useRouter } from "next/navigation";
import type { Vehicle } from "@/db/schema";

export function Annex4Toolbar({
  vehicles,
  selectedVehicleId,
  selectedMonth,
}: {
  vehicles: Vehicle[];
  selectedVehicleId: string;
  selectedMonth: string;
}) {
  const router = useRouter();

  function updateFilter(vehicleId: string, month: string) {
    const params = new URLSearchParams();
    if (vehicleId) params.set("vehicleId", vehicleId);
    if (month) params.set("month", month);
    router.push(`/reports/annex-4?${params.toString()}`);
  }

  return (
    <div className="print:hidden bg-white border border-slate-200 rounded-xl p-4 mb-6 flex flex-wrap items-end justify-between gap-4 shadow-xs">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">
            เลือกทะเบียนรถ (แยกเล่มตามคัน)
          </label>
          <select
            value={selectedVehicleId}
            onChange={(e) => updateFilter(e.target.value, selectedMonth)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            {vehicles.map((v) => (
              <option key={v.id} value={v.id}>
                {v.vehicleType === "VAN" ? "[รถตู้]" : "[รถกระบะ]"} {v.plateNumber}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">
            กรองตามเดือน (เว้นว่าง = ทั้งหมด)
          </label>
          <input
            type="month"
            value={selectedMonth}
            onChange={(e) => updateFilter(selectedVehicleId, e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        {selectedMonth && (
          <button
            type="button"
            onClick={() => updateFilter(selectedVehicleId, "")}
            className="px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            แสดงทุกเดือน
          </button>
        )}
      </div>

      <button
        type="button"
        onClick={() => window.print()}
        className="px-5 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold cursor-pointer shadow-xs"
      >
        🖨️ พิมพ์ / บันทึก PDF (A4 แนวนอน)
      </button>
    </div>
  );
}
