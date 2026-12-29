"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  acknowledgeDriverJobAction,
  checkOutTripAction,
  checkInTripAction,
  verifyTripOdometerAction,
} from "@/features/trips/actions";

export function DriverTripConsole({
  requestId,
  status,
  canOperateTrip,
  isController,
  departureOdometerKm,
  returnOdometerKm,
  actualDistanceKm,
  estimatedDistanceKm,
  variancePct,
  varianceFlag,
  isVerified,
}: {
  requestId: string;
  status: string;
  canOperateTrip: boolean;
  isController: boolean;
  departureOdometerKm: number | null;
  returnOdometerKm: number | null;
  actualDistanceKm: number | null;
  estimatedDistanceKm: string;
  variancePct: string | null;
  varianceFlag: boolean;
  isVerified: boolean;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  function handleAcknowledge() {
    setError(null);
    setSuccessMsg(null);
    startTransition(async () => {
      const res = await acknowledgeDriverJobAction(requestId);
      if (!res.success) {
        setError(res.error);
        return;
      }
      setSuccessMsg("บันทึกการรับทราบใบงานและแจ้งเข้าไลน์กลุ่มยานพาหนะแล้ว");
      router.refresh();
    });
  }

  function handleCheckOut(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    const fd = new FormData(e.currentTarget);
    fd.set("requestId", requestId);
    startTransition(async () => {
      const res = await checkOutTripAction(fd);
      if (!res.success) {
        setError(res.error);
        return;
      }
      setSuccessMsg("บันทึกเลขไมล์ก่อนออกเดินทางเรียบร้อย (สถานะรถ: IN_USE)");
      router.refresh();
    });
  }

  function handleCheckIn(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    const fd = new FormData(e.currentTarget);
    fd.set("requestId", requestId);
    startTransition(async () => {
      const res = await checkInTripAction(fd);
      if (!res.success) {
        setError(res.error);
        return;
      }
      setSuccessMsg(
        `บันทึกเลขไมล์ขากลับเรียบร้อย! ระยะทางจริง ${res.data.actualDistanceKm} กม. (ส่วนต่าง ${res.data.variancePct}%)`
      );
      router.refresh();
    });
  }

  function handleVerify() {
    setError(null);
    startTransition(async () => {
      const res = await verifyTripOdometerAction(requestId);
      if (!res.success) {
        setError(res.error);
        return;
      }
      setSuccessMsg("ผู้ควบคุมยานพาหนะยืนยันตรวจสอบเลขไมล์เรียบร้อย");
      router.refresh();
    });
  }

  return (
    <div className="space-y-5">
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

      {/* Step 1: Driver Acknowledge */}
      {status === "APPROVED" && canOperateTrip && (
        <div className="bg-emerald-50 border-2 border-emerald-500 rounded-xl p-5">
          <div className="text-sm font-bold text-emerald-950">
            ขั้นตอนที่ 1: พนักงานขับรถกดรับทราบใบงาน
          </div>
          <p className="text-xs text-emerald-800 mt-1 mb-4">
            กดปุ่มด้านล่างเพื่อยืนยันรับทราบภารกิจเดินรถ ระบบจะบันทึกเวลาและแจ้งกลับในไลน์กลุ่มยานพาหนะ
          </p>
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
      {(status === "DRIVER_ACKNOWLEDGED" || status === "APPROVED") && canOperateTrip && (
        <form
          onSubmit={handleCheckOut}
          className="bg-white border border-blue-300 rounded-xl p-5 space-y-4 shadow-xs"
        >
          <div className="text-sm font-bold text-blue-950">
            ขั้นตอนที่ 2: กรอกเลขไมล์ก่อนออกเดินทาง (Check-out)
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

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              หมายเหตุสภาพรถก่อนออก (ถ้ามี)
            </label>
            <input
              name="departureNotes"
              placeholder="เช่น สภาพรถปกติ"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={isPending}
            className="w-full py-3.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-bold text-base cursor-pointer disabled:opacity-50"
          >
            {isPending ? "กำลังบันทึก..." : "🚐 บันทึกเลขไมล์ขาออก & ออกเดินทาง"}
          </button>
        </form>
      )}

      {/* Step 3: Return Odometer */}
      {status === "IN_USE" && canOperateTrip && (
        <form
          onSubmit={handleCheckIn}
          className="bg-white border-2 border-indigo-400 rounded-xl p-5 space-y-4 shadow-xs"
        >
          <div className="text-sm font-bold text-indigo-950">
            ขั้นตอนที่ 3: กรอกเลขไมล์เมื่อกลับมาถึงวิทยาลัย (Check-in)
          </div>
          <div className="text-xs text-slate-600">
            เลขไมล์ก่อนออกที่บันทึกไว้:{" "}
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
              บันทึกความเสียหาย / สภาพรถหลังกลับ (ถ้ามี)
            </label>
            <textarea
              name="damageNotes"
              rows={2}
              placeholder="ปกติ หรือระบุรอยขีดข่วน/อาการผิดปกติ"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              คำชี้แจงกรณีระยะทางต่างจากที่ประเมิน (ถ้ามี)
            </label>
            <input
              name="varianceReason"
              placeholder="เช่น เลี่ยงเส้นทางรถติด/น้ำท่วม"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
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

      {/* Completed Summary */}
      {status === "COMPLETED" && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="text-sm font-bold text-emerald-900">
            🏁 บันทึกการเดินทางเสร็จสิ้นแล้ว (อัปเดตเข้าแบบฟอร์ม 4 อัตโนมัติ)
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
              <div className="text-xs text-blue-700">ระยะทางจริง (Actual)</div>
              <div className="font-mono font-bold text-blue-950">
                {actualDistanceKm ?? "-"} กม.
              </div>
            </div>
            <div className={`p-3 rounded ${varianceFlag ? "bg-amber-50" : "bg-emerald-50"}`}>
              <div className="text-xs text-slate-600">
                เทียบประเมิน ({estimatedDistanceKm} กม.)
              </div>
              <div className="font-mono font-bold">
                ส่วนต่าง {variancePct ?? "0"}% {varianceFlag ? "⚠️" : "✅"}
              </div>
            </div>
          </div>

          {isController && !isVerified && (
            <button
              type="button"
              disabled={isPending}
              onClick={handleVerify}
              className="w-full py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-sm cursor-pointer"
            >
              ผู้ควบคุมยานพาหนะยืนยันความถูกต้องของเลขไมล์
            </button>
          )}
          {isVerified && (
            <div className="text-xs text-emerald-700 font-semibold">
              ✅ ผู้ควบคุมยานพาหนะตรวจสอบและรับรองเลขไมล์แล้ว
            </div>
          )}
        </div>
      )}
    </div>
  );
}
