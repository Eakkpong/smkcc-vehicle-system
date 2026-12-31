"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createMaintenanceLogAction } from "@/features/phase2/actions";
import type { Vehicle } from "@/db/schema";

export function MaintenanceForm({ vehicles }: { vehicles: Vehicle[] }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const fd = new FormData(e.currentTarget);
    startTransition(async () => {
      const res = await createMaintenanceLogAction(fd);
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
      className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4 mb-6"
    >
      <div className="text-sm font-semibold text-slate-800">
        เพิ่มประวัติการซ่อมบำรุง
      </div>

      {error && (
        <div className="p-2.5 rounded bg-rose-50 border border-rose-200 text-xs text-rose-800">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
        <div>
          <label className="block text-slate-700 mb-1">รถราชการ *</label>
          <select name="vehicleId" required className="w-full rounded border border-slate-300 px-2.5 py-2">
            {vehicles.map((v) => (
              <option key={v.id} value={v.id}>
                {v.vehicleType === "VAN" ? "รถตู้" : "รถกระบะ"} {v.plateNumber}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-slate-700 mb-1">วันที่เข้าซ่อม *</label>
          <input name="serviceDate" type="date" required className="w-full rounded border border-slate-300 px-2.5 py-2" />
        </div>
        <div>
          <label className="block text-slate-700 mb-1">เลขไมล์ขณะซ่อม (กม.) *</label>
          <input name="odometerKm" type="number" min={0} required className="w-full rounded border border-slate-300 px-2.5 py-2 font-mono" />
        </div>
        <div>
          <label className="block text-slate-700 mb-1">ประเภทการซ่อม *</label>
          <input name="serviceType" required placeholder="เช็กระยะ / เปลี่ยนยาง / ซ่อมแอร์" className="w-full rounded border border-slate-300 px-2.5 py-2" />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
        <div className="md:col-span-2">
          <label className="block text-slate-700 mb-1">รายการอะไหล่และงานซ่อม *</label>
          <input name="partsReplaced" required placeholder="เปลี่ยนถ่ายน้ำมันเครื่อง ไส้กรอง ตรวจเบรก" className="w-full rounded border border-slate-300 px-2.5 py-2" />
        </div>
        <div>
          <label className="block text-slate-700 mb-1">อู่/ศูนย์บริการ</label>
          <input name="vendorName" className="w-full rounded border border-slate-300 px-2.5 py-2" />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
        <div>
          <label className="block text-slate-700 mb-1">ค่าใช้จ่ายอ้างอิง (บาท) *</label>
          <input name="costBaht" type="number" step="0.01" min={0} required className="w-full rounded border border-slate-300 px-2.5 py-2" />
        </div>
        <div>
          <label className="block text-slate-700 mb-1">ผู้ตรวจรับงานซ่อม *</label>
          <input name="inspectorSignOffName" required className="w-full rounded border border-slate-300 px-2.5 py-2" />
        </div>
        <div>
          <label className="block text-slate-700 mb-1">เลขไมล์รอบเช็กระยะถัดไป</label>
          <input name="nextServiceOdometerKm" type="number" min={0} className="w-full rounded border border-slate-300 px-2.5 py-2 font-mono" />
        </div>
        <div>
          <label className="block text-slate-700 mb-1">แนบภาพใบส่งมอบ/ใบเสร็จ</label>
          <input name="receiptPhoto" type="file" accept="image/*" />
        </div>
      </div>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={isPending}
          className="px-4 py-2 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
        >
          {isPending ? "กำลังบันทึก..." : "บันทึกประวัติซ่อมบำรุง (แบบ 6)"}
        </button>
      </div>
    </form>
  );
}
