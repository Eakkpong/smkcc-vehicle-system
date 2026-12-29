"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createAccidentReportAction } from "@/features/phase2/actions";
import type { Vehicle } from "@/db/schema";

export function IncidentForm({ vehicles }: { vehicles: Vehicle[] }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const fd = new FormData(e.currentTarget);
    startTransition(async () => {
      const res = await createAccidentReportAction(fd);
      if (!res.success) {
        setError(res.error);
        return;
      }
      e.currentTarget.reset();
      router.refresh();
    });
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-white rounded-xl border border-rose-200 p-5 shadow-xs space-y-4 mb-6"
    >
      <div className="text-sm font-bold text-rose-900">
        แจ้งอุบัติเหตุ / ความเสียหายของรถราชการทันที (แบบ 5)
      </div>

      {error && (
        <div className="p-2.5 rounded bg-rose-50 border border-rose-200 text-xs text-rose-800">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-sm">
        <div>
          <label className="block text-xs text-slate-700 mb-1">รถราชการ *</label>
          <select name="vehicleId" required className="w-full rounded border border-slate-300 px-3 py-2 text-xs">
            {vehicles.map((v) => (
              <option key={v.id} value={v.id}>
                {v.plateNumber} ({v.vehicleType})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs text-slate-700 mb-1">วัน-เวลาเกิดเหตุ *</label>
          <input name="incidentAt" type="datetime-local" required className="w-full rounded border border-slate-300 px-3 py-2 text-xs" />
        </div>
        <div>
          <label className="block text-xs text-slate-700 mb-1">ระดับความรุนแรง *</label>
          <select name="severity" className="w-full rounded border border-slate-300 px-3 py-2 text-xs">
            <option value="MINOR">เล็กน้อย (MINOR)</option>
            <option value="MODERATE">ปานกลาง (MODERATE)</option>
            <option value="MAJOR">รุนแรง (MAJOR)</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
        <div>
          <label className="block text-xs text-slate-700 mb-1">สถานที่เกิดเหตุ *</label>
          <input name="location" required className="w-full rounded border border-slate-300 px-3 py-2 text-xs" />
        </div>
        <div>
          <label className="block text-xs text-slate-700 mb-1">พนักงานขับรถขณะเกิดเหตุ *</label>
          <input name="driverName" required className="w-full rounded border border-slate-300 px-3 py-2 text-xs" />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
        <div>
          <label className="block text-xs text-slate-700 mb-1">รายละเอียดเหตุการณ์ *</label>
          <textarea name="description" required rows={2} className="w-full rounded border border-slate-300 px-3 py-2 text-xs" />
        </div>
        <div>
          <label className="block text-xs text-slate-700 mb-1">สรุปความเสียหาย *</label>
          <textarea name="damageSummary" required rows={2} className="w-full rounded border border-slate-300 px-3 py-2 text-xs" />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
        <div>
          <label className="block text-slate-700 mb-1">เลขที่บันทึกประจำวันตำรวจ (ถ้ามี)</label>
          <input name="policeReportNo" className="w-full rounded border border-slate-300 px-3 py-2" />
        </div>
        <div>
          <label className="block text-slate-700 mb-1">เลขที่เคลมประกันภัย (ถ้ามี)</label>
          <input name="insuranceClaimNo" className="w-full rounded border border-slate-300 px-3 py-2" />
        </div>
        <div>
          <label className="block text-slate-700 mb-1">ภาพถ่ายความเสียหาย</label>
          <input name="incidentPhoto" type="file" accept="image/*" />
        </div>
      </div>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={isPending}
          className="px-4 py-2 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
        >
          {isPending ? "กำลังบันทึก..." : "บันทึกรายงานอุบัติเหตุ (แบบ 5)"}
        </button>
      </div>
    </form>
  );
}
