"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  acknowledgeByDriverTokenAction,
  checkOutByDriverTokenAction,
  checkInByDriverTokenAction,
} from "@/features/trips/public-actions";

export function PublicDriverJobConsole({
  token,
  status,
  initialDriverName,
  departureOdometerKm,
  returnOdometerKm,
  actualDistanceKm,
  estimatedDistanceKm,
  variancePct,
  varianceFlag,
}: {
  token: string;
  status: string;
  initialDriverName: string;
  departureOdometerKm: number | null;
  returnOdometerKm: number | null;
  actualDistanceKm: number | null;
  estimatedDistanceKm: string;
  variancePct: string | null;
  varianceFlag: boolean;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [driverName, setDriverName] = useState(initialDriverName);
  const [fuelMode, setFuelMode] = useState<"NONE" | "CENTRAL_BUDGET" | "PROJECT_BUDGET">("NONE");
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  function handleAcknowledge() {
    setError(null);
    setSuccessMsg(null);
    startTransition(async () => {
      const res = await acknowledgeByDriverTokenAction({ token, driverName });
      if (!res.success) {
        setError(res.error);
        return;
      }
      setSuccessMsg("✅ รับทราบใบงานเรียบร้อยแล้ว และแจ้งเข้าไลน์กลุ่มยานพาหนะแล้ว");
      router.refresh();
    });
  }

  function handleCheckOut(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    const fd = new FormData(e.currentTarget);
    fd.set("token", token);
    fd.set("driverName", driverName);
    startTransition(async () => {
      const res = await checkOutByDriverTokenAction(fd);
      if (!res.success) {
        setError(res.error);
        return;
      }
      setSuccessMsg("🚐 บันทึกเลขไมล์ก่อนออกเดินทางเรียบร้อยแล้ว");
      router.refresh();
    });
  }

  function handleCheckIn(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    const fd = new FormData(e.currentTarget);
    fd.set("token", token);
    startTransition(async () => {
      const res = await checkInByDriverTokenAction(fd);
      if (!res.success) {
        setError(res.error);
        return;
      }
      setSuccessMsg(
        `🏁 บันทึกเลขไมล์ขากลับเรียบร้อย! ระยะทางจริง ${res.data.actualDistanceKm} กม. (ส่วนต่าง ${res.data.variancePct}%)`
      );
      router.refresh();
    });
  }

  if (status === "VOID" || status === "CANCELLED") {
    return (
      <div className="bg-red-50 border-2 border-red-400 rounded-xl p-5 text-center text-red-900 font-semibold">
        ⛔ ใบงานนี้ถูกยกเลิก/โมฆะแล้ว (ไม่ต้องออกปฏิบัติงาน)
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {error && (
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-sm text-rose-800">
          {error}
        </div>
      )}
      {successMsg && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800">
          {successMsg}
        </div>
      )}

      {/* Step 1: Acknowledge */}
      {status === "APPROVED" && (
        <div className="bg-emerald-50 border-2 border-emerald-500 rounded-xl p-5 space-y-3">
          <div className="text-base font-bold text-emerald-950">
            ขั้นตอนที่ 1: กดรับทราบใบงาน
          </div>
          <div>
            <label className="block text-xs font-medium text-emerald-900 mb-1">
              ชื่อพนักงานขับรถ *
            </label>
            <input
              value={driverName}
              onChange={(e) => setDriverName(e.target.value)}
              required
              placeholder="กรอกชื่อพนักงานขับรถ"
              className="w-full rounded-lg border border-emerald-300 bg-white px-3 py-2.5 text-sm"
            />
          </div>
          <button
            type="button"
            disabled={isPending}
            onClick={handleAcknowledge}
            className="w-full py-3.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-base cursor-pointer disabled:opacity-50"
          >
            {isPending ? "กำลังบันทึก..." : "✅ กดรับทราบใบงาน"}
          </button>
        </div>
      )}

      {/* Step 2: Departure Odometer */}
      {(status === "DRIVER_ACKNOWLEDGED" || status === "APPROVED") && (
        <form
          onSubmit={handleCheckOut}
          className="bg-white border border-blue-300 rounded-xl p-5 space-y-4 shadow-xs"
        >
          <div className="text-base font-bold text-blue-950">
            ขั้นตอนที่ 2: กรอกเลขไมล์ก่อนออกเดินทาง
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              ชื่อพนักงานขับรถ *
            </label>
            <input
              value={driverName}
              onChange={(e) => setDriverName(e.target.value)}
              required
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              เลขไมล์ก่อนออกเดินทาง (กม.) *
            </label>
            <input
              name="departureOdometerKm"
              type="number"
              inputMode="numeric"
              min={0}
              required
              placeholder="กรอกตัวเลขบนหน้าปัดรถ"
              className="w-full rounded-lg border border-slate-300 px-3 py-3 text-lg font-mono"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              ระดับน้ำมันก่อนออก *
            </label>
            <select
              name="departureFuelLevel"
              required
              className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm"
            >
              <option value="FULL">เต็มถัง (FULL)</option>
              <option value="3/4">3/4 ถัง</option>
              <option value="1/2">1/2 ถัง</option>
              <option value="1/4">1/4 ถัง</option>
              <option value="LOW">ใกล้หมด (LOW)</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              ถ่ายรูปหน้าปัดเลขไมล์ก่อนออก
            </label>
            <input
              name="departurePhoto"
              type="file"
              accept="image/*"
              capture="environment"
              className="block w-full text-sm text-slate-600"
            />
          </div>

          <button
            type="submit"
            disabled={isPending}
            className="w-full py-3.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-bold text-base cursor-pointer disabled:opacity-50"
          >
            {isPending ? "กำลังบันทึก..." : "🚐 บันทึกเลขไมล์ขาออก"}
          </button>
        </form>
      )}

      {/* Step 3: Return Odometer */}
      {status === "IN_USE" && (
        <form
          onSubmit={handleCheckIn}
          className="bg-white border-2 border-indigo-400 rounded-xl p-5 space-y-4 shadow-xs"
        >
          <div className="text-base font-bold text-indigo-950">
            ขั้นตอนที่ 3: กรอกเลขไมล์เมื่อกลับมาถึงวิทยาลัย
          </div>
          <div className="text-xs text-slate-600">
            เลขไมล์ก่อนออก:{" "}
            <strong className="font-mono text-slate-900">
              {departureOdometerKm?.toLocaleString() ?? "-"} กม.
            </strong>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              เลขไมล์เมื่อกลับมาถึงวิทยาลัย (กม.) *
            </label>
            <input
              name="returnOdometerKm"
              type="number"
              inputMode="numeric"
              min={departureOdometerKm ?? 0}
              required
              placeholder="กรอกเลขไมล์เมื่อจอดรถที่วิทยาลัย"
              className="w-full rounded-lg border border-slate-300 px-3 py-3 text-lg font-mono"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              ระดับน้ำมันขากลับ *
            </label>
            <select
              name="returnFuelLevel"
              required
              className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm"
            >
              <option value="FULL">เต็มถัง (FULL)</option>
              <option value="3/4">3/4 ถัง</option>
              <option value="1/2">1/2 ถัง</option>
              <option value="1/4">1/4 ถัง</option>
              <option value="LOW">ใกล้หมด (LOW)</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              ถ่ายรูปหน้าปัดเลขไมล์ขากลับ
            </label>
            <input
              name="returnPhoto"
              type="file"
              accept="image/*"
              capture="environment"
              className="block w-full text-sm text-slate-600"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              สภาพรถ/ความเสียหาย (ถ้ามี)
            </label>
            <input
              name="damageNotes"
              placeholder="ปกติ หรือระบุอาการผิดปกติ"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          {/* Optional Fuel Fill Capture (Central or Project Budget) */}
          <div className="border border-purple-200 bg-purple-50/60 rounded-lg p-3 space-y-2.5">
            <label className="block text-xs font-bold text-purple-950">
              ⛽ ระหว่างเดินทางมีการเติมน้ำมันหรือไม่? (ถ่ายรูปใบกำกับภาษีเก็บไว้ตรวจสอบ)
            </label>
            <select
              name="fuelFundingSource"
              value={fuelMode}
              onChange={(e) =>
                setFuelMode(e.target.value as "NONE" | "CENTRAL_BUDGET" | "PROJECT_BUDGET")
              }
              className="w-full rounded border border-purple-300 bg-white px-2.5 py-2 text-xs"
            >
              <option value="NONE">ไม่ได้เติมน้ำมันในทริปนี้</option>
              <option value="CENTRAL_BUDGET">เติมน้ำมัน — งบกลาง (เบิกรายเดือน)</option>
              <option value="PROJECT_BUDGET">
                เติมน้ำมัน — งบโครงการ (ถ่ายรูปเก็บก่อนส่งตัวจริงให้โครงการ)
              </option>
            </select>

            {fuelMode !== "NONE" && (
              <div className="space-y-2 pt-1 text-xs">
                {fuelMode === "PROJECT_BUDGET" && (
                  <input
                    name="fuelProjectName"
                    required
                    placeholder="ระบุชื่อ/รหัสโครงการที่จ่ายค่าน้ำมัน *"
                    className="w-full rounded border border-purple-300 bg-white px-2.5 py-2"
                  />
                )}
                <input
                  name="fuelTaxInvoiceNo"
                  required
                  placeholder="เลขที่ใบกำกับภาษี *"
                  className="w-full rounded border border-purple-300 bg-white px-2.5 py-2"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    name="fuelLiters"
                    type="number"
                    step="0.01"
                    min="0.1"
                    required
                    placeholder="จำนวนลิตร *"
                    className="w-full rounded border border-purple-300 bg-white px-2.5 py-2"
                  />
                  <input
                    name="fuelTotalBaht"
                    type="number"
                    step="0.01"
                    min="1"
                    required
                    placeholder="ยอดเงิน (บาท) *"
                    className="w-full rounded border border-purple-300 bg-white px-2.5 py-2"
                  />
                </div>
                <div>
                  <label className="block text-purple-900 mb-1">
                    ถ่ายรูปใบกำกับภาษีน้ำมัน (เก็บเข้าฐานข้อมูลกลาง)
                  </label>
                  <input
                    name="fuelReceiptPhoto"
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="block w-full text-xs"
                  />
                </div>
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={isPending}
            className="w-full py-3.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white font-bold text-base cursor-pointer disabled:opacity-50"
          >
            {isPending ? "กำลังบันทึก..." : "🏁 บันทึกเลขไมล์ขากลับ & ปิดงาน"}
          </button>
        </form>
      )}

      {/* Completed Read-only Receipt */}
      {status === "COMPLETED" && (
        <div className="bg-white border-2 border-emerald-400 rounded-xl p-5 space-y-3">
          <div className="text-base font-bold text-emerald-900 text-center">
            🏁 บันทึกเลขไมล์ครบถ้วนและปิดใบงานเรียบร้อยแล้ว
          </div>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div className="p-3 rounded bg-slate-50">
              <div className="text-xs text-slate-500">เลขไมล์ก่อนออก</div>
              <div className="font-mono font-bold">
                {departureOdometerKm?.toLocaleString() ?? "-"} กม.
              </div>
            </div>
            <div className="p-3 rounded bg-slate-50">
              <div className="text-xs text-slate-500">เลขไมล์ขากลับ</div>
              <div className="font-mono font-bold">
                {returnOdometerKm?.toLocaleString() ?? "-"} กม.
              </div>
            </div>
            <div className="p-3 rounded bg-blue-50">
              <div className="text-xs text-blue-700">ระยะทางจริง</div>
              <div className="font-mono font-bold text-blue-950">
                {actualDistanceKm ?? "-"} กม.
              </div>
            </div>
            <div className={`p-3 rounded ${varianceFlag ? "bg-amber-50" : "bg-emerald-50"}`}>
              <div className="text-xs text-slate-600">เทียบประเมิน ({estimatedDistanceKm} กม.)</div>
              <div className="font-mono font-bold">
                {variancePct ?? "0"}% {varianceFlag ? "⚠️" : "✅"}
              </div>
            </div>
          </div>
          <p className="text-xs text-slate-500 text-center">
            ข้อมูลถูกบันทึกเข้าสมุดใช้รถ (แบบ 4) และส่งสรุปเข้าไลน์กลุ่มยานพาหนะเรียบร้อยแล้ว คุณสามารถปิดหน้านี้ได้เลย
          </p>
        </div>
      )}
    </div>
  );
}
