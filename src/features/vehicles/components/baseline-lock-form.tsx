"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { lockVehicleBaselineAction } from "@/features/vehicles/actions";

export function BaselineLockForm({ vehicleId }: { vehicleId: string }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const fd = new FormData(e.currentTarget);
    fd.set("vehicleId", vehicleId);
    startTransition(async () => {
      const res = await lockVehicleBaselineAction(fd);
      if (!res.success) {
        setError(res.error);
        return;
      }
      router.refresh();
    });
  }

  return (
    <form onSubmit={handleSubmit} className="mt-4 pt-4 border-t border-slate-200 space-y-3">
      <div className="text-xs font-bold text-emerald-900">
        ล็อกเลขไมล์ตั้งต้น (Odometer Baseline ณ วันเริ่มใช้งานระบบ)
      </div>
      {error && (
        <div className="p-2 rounded bg-rose-50 border border-rose-200 text-xs text-rose-800">
          {error}
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs text-slate-600 mb-1">เลขไมล์จริงเริ่มต้น (กม.) *</label>
          <input
            name="initialOdometerKm"
            type="number"
            min={0}
            required
            className="w-full rounded border border-slate-300 px-3 py-1.5 text-sm font-mono"
          />
        </div>
        <div>
          <label className="block text-xs text-slate-600 mb-1">รูปถ่ายหน้าปัดเลขไมล์จริง *</label>
          <input name="baselinePhoto" type="file" accept="image/*" required className="text-xs" />
        </div>
      </div>
      <div>
        <label className="block text-xs text-slate-600 mb-1">
          หมายเหตุข้อมูลเก่า/ข้อโต้แย้ง (Isolated Legacy Notes — ไม่นำไปรวมในยอดระยะทางปกติ)
        </label>
        <textarea
          name="disputedLegacyNotes"
          rows={2}
          placeholder="หากมีข้อสังเกตหรือเอกสารเดิมจากภายนอก บันทึกแยกไว้ที่นี่"
          className="w-full rounded border border-slate-300 px-3 py-1.5 text-xs"
        />
      </div>
      <button
        type="submit"
        disabled={isPending}
        className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
      >
        {isPending ? "กำลังล็อก..." : "ล็อก Baseline ถาวร"}
      </button>
    </form>
  );
}
