"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { recordFuelExpenseAction } from "@/features/fuel/actions";
import type { Vehicle } from "@/db/schema";

export function FuelRecordForm({
  vehicles,
  defaultFundingSource = "CENTRAL_BUDGET",
}: {
  vehicles: Vehicle[];
  defaultFundingSource?: "CENTRAL_BUDGET" | "PROJECT_BUDGET";
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [plateMatched, setPlateMatched] = useState(true);
  const [fundingSource, setFundingSource] = useState<"CENTRAL_BUDGET" | "PROJECT_BUDGET">(
    defaultFundingSource
  );

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const fd = new FormData(e.currentTarget);
    fd.set("plateMatched", String(plateMatched));
    startTransition(async () => {
      const res = await recordFuelExpenseAction(fd);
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
      <div className="text-sm font-bold text-slate-900">
        บันทึกข้อมูลค่าน้ำมันเชื้อเพลิง (เพื่อตรวจสอบและเปรียบเทียบเท่านั้น)
      </div>

      {error && (
        <div className="p-2.5 rounded bg-rose-50 border border-rose-200 text-xs text-rose-800">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            แหล่งงบประมาณที่เติมน้ำมัน *
          </label>
          <select
            name="fundingSource"
            value={fundingSource}
            onChange={(e) =>
              setFundingSource(e.target.value as "CENTRAL_BUDGET" | "PROJECT_BUDGET")
            }
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="CENTRAL_BUDGET">งบกลาง / เบิกรายเดือน (เอกสารอยู่ที่งานยานพาหนะ)</option>
            <option value="PROJECT_BUDGET">งบโครงการ (เอกสารตัวจริงเบิกที่โครงการ/การเงิน)</option>
          </select>
        </div>

        {fundingSource === "PROJECT_BUDGET" && (
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              ชื่อ / รหัสโครงการ *
            </label>
            <input
              name="projectName"
              required
              placeholder="เช่น โครงการบริการวิชาการชุมชน ประจำปี 2569"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">รถราชการ *</label>
          <select
            name="vehicleId"
            required
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            {vehicles.map((v) => (
              <option key={v.id} value={v.id}>
                {v.plateNumber} ({v.vehicleType})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            เลขที่ใบกำกับภาษี *
          </label>
          <input
            name="taxInvoiceNo"
            required
            placeholder="เช่น INV-2569-001"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            เลขไมล์ขณะเติมน้ำมัน (กม.) *
          </label>
          <input
            name="odometerAtFillKm"
            type="number"
            min={0}
            required
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">จำนวนลิตร *</label>
          <input
            name="liters"
            type="number"
            step="0.01"
            min="0.1"
            required
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            ยอดเงินตามใบกำกับภาษี (บาท) *
          </label>
          <input
            name="totalBaht"
            type="number"
            step="0.01"
            min="1"
            required
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            แนบภาพใบเสร็จ/ใบกำกับภาษี
          </label>
          <input name="receiptPhoto" type="file" accept="image/*" className="text-xs" />
        </div>
      </div>

      <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
        <input
          type="checkbox"
          checked={plateMatched}
          onChange={(e) => setPlateMatched(e.target.checked)}
        />
        ยืนยันว่าเลขทะเบียนรถบนใบกำกับภาษีตรงกับรถราชการคันที่เลือก
      </label>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={isPending}
          className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
        >
          {isPending ? "กำลังบันทึก..." : "บันทึกข้อมูลเพื่อการตรวจสอบ"}
        </button>
      </div>
    </form>
  );
}
