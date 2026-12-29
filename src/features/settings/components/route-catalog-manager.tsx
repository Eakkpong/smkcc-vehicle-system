"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  createRouteCatalogAction,
  toggleRouteCatalogAction,
} from "@/features/settings/actions";
import type { RouteCatalogItem } from "@/db/schema";

export function RouteCatalogManager({ routes }: { routes: RouteCatalogItem[] }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [isRoundTrip, setIsRoundTrip] = useState(true);

  function handleAdd(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const fd = new FormData(e.currentTarget);
    startTransition(async () => {
      const res = await createRouteCatalogAction({
        name: String(fd.get("name") ?? ""),
        origin: String(fd.get("origin") ?? "วิทยาลัยชุมชนสมุทรสาคร"),
        destination: String(fd.get("destination") ?? ""),
        standardDistanceKm: Number(fd.get("standardDistanceKm") ?? 0),
        isRoundTrip,
        notes: String(fd.get("notes") ?? ""),
      });
      if (!res.success) {
        setError(res.error);
        return;
      }
      e.currentTarget.reset();
      router.refresh();
    });
  }

  function handleToggle(id: string, currentActive: boolean) {
    startTransition(async () => {
      await toggleRouteCatalogAction(id, !currentActive);
      router.refresh();
    });
  }

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4">
      <div>
        <h2 className="text-base font-bold text-slate-900">
          จัดการเส้นทางมาตรฐาน (Route Catalog — แหล่งประเมินระยะทาง)
        </h2>
        <p className="text-xs text-slate-600 mt-0.5">
          เพิ่มหรือเปิด/ปิดเส้นทางมาตรฐานที่ใช้กรอกระยะทางประเมินอัตโนมัติในฟอร์มขอใช้รถ (ไม่ลบประวัติเดิม)
        </p>
      </div>

      {error && (
        <div className="p-2.5 rounded bg-rose-50 border border-rose-200 text-xs text-rose-800">
          {error}
        </div>
      )}

      <form onSubmit={handleAdd} className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
        <div className="md:col-span-2">
          <label className="block text-slate-600 mb-1">ชื่อเส้นทาง *</label>
          <input
            name="name"
            required
            placeholder="เช่น วิทยาลัยชุมชนสมุทรสาคร ↔ โรงพยาบาลสมุทรสาคร"
            className="w-full rounded border border-slate-300 px-2.5 py-2"
          />
        </div>
        <div>
          <label className="block text-slate-600 mb-1">ต้นทาง *</label>
          <input
            name="origin"
            defaultValue="วิทยาลัยชุมชนสมุทรสาคร"
            required
            className="w-full rounded border border-slate-300 px-2.5 py-2"
          />
        </div>
        <div>
          <label className="block text-slate-600 mb-1">ปลายทาง *</label>
          <input
            name="destination"
            required
            placeholder="เช่น โรงพยาบาลสมุทรสาคร"
            className="w-full rounded border border-slate-300 px-2.5 py-2"
          />
        </div>

        <div>
          <label className="block text-slate-600 mb-1">ระยะทางมาตรฐาน (กม.) *</label>
          <input
            name="standardDistanceKm"
            type="number"
            step="0.01"
            min="1"
            required
            placeholder="เช่น 18.5"
            className="w-full rounded border border-slate-300 px-2.5 py-2 font-mono"
          />
        </div>

        <div className="md:col-span-2">
          <label className="block text-slate-600 mb-1">หมายเหตุ (ถ้ามี)</label>
          <input
            name="notes"
            placeholder="เช่น ไป-กลับ ทางหลวงหมายเลข 35"
            className="w-full rounded border border-slate-300 px-2.5 py-2"
          />
        </div>

        <div className="flex items-end justify-between gap-2">
          <label className="flex items-center gap-1.5 text-slate-700 cursor-pointer pb-2">
            <input
              type="checkbox"
              checked={isRoundTrip}
              onChange={(e) => setIsRoundTrip(e.target.checked)}
            />
            ไป-กลับ
          </label>
          <button
            type="submit"
            disabled={isPending}
            className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold cursor-pointer disabled:opacity-50"
          >
            + เพิ่มเส้นทาง
          </button>
        </div>
      </form>

      <div className="overflow-x-auto border-t pt-3">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              <th className="px-3 py-2">ชื่อเส้นทาง</th>
              <th className="px-3 py-2">ปลายทาง</th>
              <th className="px-3 py-2 text-right">ระยะทาง (กม.)</th>
              <th className="px-3 py-2">สถานะ</th>
              <th className="px-3 py-2 text-right">จัดการ</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {routes.map((r) => (
              <tr key={r.id} className={!r.isActive ? "opacity-55" : ""}>
                <td className="px-3 py-2 font-medium text-slate-900">{r.name}</td>
                <td className="px-3 py-2 text-slate-600">{r.destination}</td>
                <td className="px-3 py-2 text-right font-mono font-semibold">
                  {r.standardDistanceKm}
                </td>
                <td className="px-3 py-2">
                  <span
                    className={`px-1.5 py-0.5 rounded font-semibold ${
                      r.isActive
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-slate-200 text-slate-600"
                    }`}
                  >
                    {r.isActive ? "เปิดใช้" : "ปิดชั่วคราว"}
                  </span>
                </td>
                <td className="px-3 py-2 text-right">
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => handleToggle(r.id, r.isActive)}
                    className="text-blue-700 hover:underline font-semibold cursor-pointer"
                  >
                    {r.isActive ? "ปิดใช้งาน" : "เปิดใช้งาน"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
