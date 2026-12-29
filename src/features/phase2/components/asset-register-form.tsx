"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { upsertAssetRegisterAction } from "@/features/phase2/actions";
import { updateVehicleMetadataAction } from "@/features/vehicles/actions";
import type { Vehicle, VehicleAssetRegister } from "@/db/schema";

export function AssetRegisterForm({
  vehicle,
  asset,
}: {
  vehicle: Vehicle;
  asset: VehicleAssetRegister | null;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);

  function handleMetaSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setMsg(null);
    const fd = new FormData(e.currentTarget);
    startTransition(async () => {
      const res = await updateVehicleMetadataAction({
        vehicleId: vehicle.id,
        plateNumber: String(fd.get("plateNumber") ?? ""),
        brandModel: String(fd.get("brandModel") ?? ""),
        vin: String(fd.get("vin") ?? ""),
        engineNumber: String(fd.get("engineNumber") ?? ""),
      });
      setMsg(res.success ? "✅ อัปเดตทะเบียนรถ/เลขตัวถังแล้ว" : `❌ ${res.error}`);
      router.refresh();
    });
  }

  function handleAssetSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setMsg(null);
    const fd = new FormData(e.currentTarget);
    fd.set("vehicleId", vehicle.id);
    startTransition(async () => {
      const res = await upsertAssetRegisterAction(fd);
      setMsg(res.success ? "✅ บันทึกแบบ 1/2 (ทะเบียนประวัติรถ) เรียบร้อย" : `❌ ${res.error}`);
      router.refresh();
    });
  }

  return (
    <div className="mt-4 pt-4 border-t border-slate-200 space-y-4">
      {msg && (
        <div className="p-2 rounded bg-slate-50 border border-slate-200 text-xs font-medium">
          {msg}
        </div>
      )}

      <form onSubmit={handleMetaSubmit} className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
        <input
          name="plateNumber"
          defaultValue={vehicle.plateNumber}
          placeholder="เลขทะเบียนจริง"
          required
          className="rounded border border-slate-300 px-2.5 py-1.5"
        />
        <input
          name="brandModel"
          defaultValue={vehicle.brandModel}
          placeholder="ยี่ห้อ/รุ่น"
          required
          className="rounded border border-slate-300 px-2.5 py-1.5"
        />
        <input
          name="vin"
          defaultValue={vehicle.vin}
          placeholder="เลขตัวถัง (VIN)"
          className="rounded border border-slate-300 px-2.5 py-1.5"
        />
        <div className="flex gap-2">
          <input
            name="engineNumber"
            defaultValue={vehicle.engineNumber}
            placeholder="เลขเครื่องยนต์"
            className="flex-1 rounded border border-slate-300 px-2.5 py-1.5"
          />
          <button
            type="submit"
            disabled={isPending}
            className="px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-900 text-white font-semibold cursor-pointer"
          >
            บันทึก
          </button>
        </div>
      </form>

      <form onSubmit={handleAssetSubmit} className="space-y-3 text-xs bg-slate-50 p-3 rounded-lg border border-slate-200">
        <div className="font-bold text-slate-800">
          แบบ 1 / แบบ 2 — ข้อมูลทะเบียนประวัติรถ, พ.ร.บ., ประกันภัย และเกณฑ์น้ำมันรายปี
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div>
            <label className="block text-slate-600 mb-0.5">วันที่ได้มา</label>
            <input
              name="acquisitionDate"
              type="date"
              defaultValue={asset?.acquisitionDate ?? ""}
              className="w-full rounded border border-slate-300 bg-white px-2 py-1.5"
            />
          </div>
          <div>
            <label className="block text-slate-600 mb-0.5">ราคาได้มา (บาท)</label>
            <input
              name="acquisitionCostBaht"
              type="number"
              step="0.01"
              defaultValue={asset?.acquisitionCostBaht ?? ""}
              className="w-full rounded border border-slate-300 bg-white px-2 py-1.5"
            />
          </div>
          <div>
            <label className="block text-slate-600 mb-0.5">แหล่งงบประมาณ</label>
            <input
              name="budgetSource"
              defaultValue={asset?.budgetSource ?? ""}
              placeholder="เช่น งบประมาณแผ่นดิน"
              className="w-full rounded border border-slate-300 bg-white px-2 py-1.5"
            />
          </div>
          <div>
            <label className="block text-slate-600 mb-0.5">วันหมดอายุประกันภัย</label>
            <input
              name="insuranceExpiry"
              type="date"
              defaultValue={asset?.insuranceExpiry ?? ""}
              className="w-full rounded border border-slate-300 bg-white px-2 py-1.5"
            />
          </div>
          <div>
            <label className="block text-slate-600 mb-0.5">วันหมดอายุ พ.ร.บ.</label>
            <input
              name="actExpiry"
              type="date"
              defaultValue={asset?.actExpiry ?? ""}
              className="w-full rounded border border-slate-300 bg-white px-2 py-1.5"
            />
          </div>
          <div>
            <label className="block text-slate-600 mb-0.5">วันหมดอายุตรวจสภาพ</label>
            <input
              name="inspectionExpiry"
              type="date"
              defaultValue={asset?.inspectionExpiry ?? ""}
              className="w-full rounded border border-slate-300 bg-white px-2 py-1.5"
            />
          </div>
          <div>
            <label className="block text-slate-600 mb-0.5">เกณฑ์น้ำมันรายปี (กม./ลิตร)</label>
            <input
              name="annualFuelBenchmarkKmPerLiter"
              type="number"
              step="0.01"
              defaultValue={asset?.annualFuelBenchmarkKmPerLiter ?? ""}
              placeholder="เช่น 10.50"
              className="w-full rounded border border-slate-300 bg-white px-2 py-1.5"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-slate-600 mb-0.5">หมายเหตุการโอน/จำหน่าย</label>
            <input
              name="transferDisposalNotes"
              defaultValue={asset?.transferDisposalNotes ?? ""}
              className="w-full rounded border border-slate-300 bg-white px-2 py-1.5"
            />
          </div>
        </div>
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={isPending}
            className="px-3 py-1.5 rounded bg-emerald-700 hover:bg-emerald-800 text-white font-semibold cursor-pointer"
          >
            บันทึกแบบ 1 / แบบ 2
          </button>
        </div>
      </form>
    </div>
  );
}
