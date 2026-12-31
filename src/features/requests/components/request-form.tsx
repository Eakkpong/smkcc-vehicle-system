"use client";

import { useState, useTransition, useEffect } from "react";
import { useRouter } from "next/navigation";
import { createVehicleRequestAction } from "@/features/requests/actions";
import {
  PassengerPicker,
  type StaffOption,
} from "@/features/requests/components/passenger-picker";
import type { RouteCatalogItem, Vehicle } from "@/db/schema";

export interface RequestFormInitialValues {
  vehicleId?: string;
  routeCatalogId?: string;
  destination?: string;
  estimatedDistanceKm?: string;
  purpose?: string;
  departureAt?: string;
  returnAt?: string;
  passengerCount?: number;
  passengerNames?: string[];
  overnightParking?: "IN_CAMPUS" | "OFF_CAMPUS_APPROVED";
  overnightLocation?: string;
  copiedFromNo?: string;
}

interface AvailabilityResult {
  available: boolean;
  invalidRange?: boolean;
  conflicts: {
    requestNo: string;
    destination: string;
    departureText: string;
    returnText: string;
  }[];
}

export function RequestForm({
  vehicles,
  routes,
  staffOptions,
  currentUserName,
  isController,
  initialValues,
}: {
  vehicles: Vehicle[];
  routes: RouteCatalogItem[];
  staffOptions: StaffOption[];
  currentUserName: string;
  isController: boolean;
  initialValues?: RequestFormInitialValues;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const [vehicleId, setVehicleId] = useState(initialValues?.vehicleId ?? "");
  const [routeId, setRouteId] = useState(initialValues?.routeCatalogId ?? "");
  const [destination, setDestination] = useState(initialValues?.destination ?? "");
  const [estimatedKm, setEstimatedKm] = useState(initialValues?.estimatedDistanceKm ?? "");
  const [purpose, setPurpose] = useState(initialValues?.purpose ?? "");
  const [departureAt, setDepartureAt] = useState(initialValues?.departureAt ?? "");
  const [returnAt, setReturnAt] = useState(initialValues?.returnAt ?? "");

  const defaultPassengers =
    initialValues?.passengerNames && initialValues.passengerNames.length > 0
      ? initialValues.passengerNames
      : currentUserName
        ? [currentUserName]
        : [];

  const [overnightParking, setOvernightParking] = useState<
    "IN_CAMPUS" | "OFF_CAMPUS_APPROVED"
  >(initialValues?.overnightParking ?? "IN_CAMPUS");
  const [overnightLocation, setOvernightLocation] = useState(
    initialValues?.overnightLocation ?? ""
  );
  const [isEmergency, setIsEmergency] = useState(false);

  // Real-time vehicle availability check
  const [checkingAvail, setCheckingAvail] = useState(false);
  const [availResult, setAvailResult] = useState<AvailabilityResult | null>(null);

  useEffect(() => {
    if (!vehicleId || !departureAt || !returnAt) {
      setAvailResult(null);
      setCheckingAvail(false);
      return;
    }

    const dep = new Date(departureAt);
    const ret = new Date(returnAt);
    if (Number.isNaN(dep.getTime()) || Number.isNaN(ret.getTime())) {
      setAvailResult(null);
      return;
    }
    if (ret.getTime() <= dep.getTime()) {
      setAvailResult({ available: false, invalidRange: true, conflicts: [] });
      setCheckingAvail(false);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setCheckingAvail(true);
      try {
        const params = new URLSearchParams({
          vehicleId,
          departureAt,
          returnAt,
        });
        const res = await fetch(`/api/vehicles/availability?${params.toString()}`, {
          signal: controller.signal,
        });
        if (res.ok) {
          const data = (await res.json()) as AvailabilityResult;
          setAvailResult(data);
        }
      } catch {
        // Ignore aborted requests
      } finally {
        setCheckingAvail(false);
      }
    }, 300);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [vehicleId, departureAt, returnAt]);

  function handleRouteChange(selectedId: string) {
    setRouteId(selectedId);
    const found = routes.find((r) => r.id === selectedId);
    if (found) {
      setDestination(found.destination);
      setEstimatedKm(String(found.standardDistanceKm));
    }
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const formData = new FormData(e.currentTarget);
    formData.set("isEmergencyRetroactive", String(isEmergency));

    startTransition(async () => {
      const res = await createVehicleRequestAction(formData);
      if (!res.success) {
        setError(res.error);
        return;
      }
      router.push(`/requests/${res.data.id}`);
      router.refresh();
    });
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-5 bg-white p-5 sm:p-6 rounded-xl border border-slate-200 shadow-xs"
    >
      {initialValues?.copiedFromNo && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
          คัดลอกข้อมูลจากคำขอ <strong>{initialValues.copiedFromNo}</strong> แล้ว — กรุณาระบุวันเวลาเดินทางใหม่
        </div>
      )}

      {error && (
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-sm text-rose-800">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">
            เลือกรถ *
          </label>
          <select
            name="vehicleId"
            value={vehicleId}
            onChange={(e) => setVehicleId(e.target.value)}
            required
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">-- เลือกรถ --</option>
            {vehicles.map((v) => (
              <option key={v.id} value={v.id}>
                {v.vehicleType === "VAN" ? "รถตู้" : "รถกระบะ"} {v.plateNumber} ({v.brandModel})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">
            เส้นทางมาตรฐาน
          </label>
          <select
            name="routeCatalogId"
            value={routeId}
            onChange={(e) => handleRouteChange(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">-- กำหนดเอง --</option>
            {routes.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name} ({r.standardDistanceKm} กม.)
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="md:col-span-2">
          <label className="block text-sm font-medium text-slate-700 mb-1">
            ปลายทาง *
          </label>
          <input
            name="destination"
            value={destination}
            onChange={(e) => setDestination(e.target.value)}
            required
            placeholder="เช่น ศาลากลางจังหวัดสมุทรสาคร"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">
            ระยะทางประเมิน (กม.) *
          </label>
          <input
            name="estimatedDistanceKm"
            type="number"
            step="0.01"
            min="1"
            required
            value={estimatedKm}
            onChange={(e) => setEstimatedKm(e.target.value)}
            placeholder="เช่น 42"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
      </div>

      <div>
        <label className="block text-sm font-medium text-slate-700 mb-1">
          วัตถุประสงค์ *
        </label>
        <textarea
          name="purpose"
          value={purpose}
          onChange={(e) => setPurpose(e.target.value)}
          required
          rows={3}
          placeholder="ระบุรายละเอียดภารกิจ หรือเลขที่หนังสือเชิญ (ถ้ามี)"
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">
            วันเวลาออกเดินทาง *
          </label>
          <input
            name="departureAt"
            type="datetime-local"
            value={departureAt}
            onChange={(e) => setDepartureAt(e.target.value)}
            required
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">
            วันเวลากลับ *
          </label>
          <input
            name="returnAt"
            type="datetime-local"
            value={returnAt}
            onChange={(e) => setReturnAt(e.target.value)}
            required
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
      </div>

      {/* Real-time Availability Feedback */}
      {checkingAvail && (
        <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600">
          กำลังตรวจสอบคิวรถ...
        </div>
      )}
      {!checkingAvail && availResult && (
        availResult.invalidRange ? (
          <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
            วันเวลากลับต้องมากกว่าวันเวลาออกเดินทาง
          </div>
        ) : availResult.available ? (
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-medium">
            ✅ รถคันนี้ว่างในช่วงเวลาดังกล่าว พร้อมยื่นคำขอได้ทันที
          </div>
        ) : (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-900 space-y-1">
            <div className="font-semibold">
              ❌ รถไม่ว่างในช่วงเวลาที่เลือก (คิวชน {availResult.conflicts.length} รายการ)
            </div>
            {availResult.conflicts.map((c) => (
              <div key={c.requestNo}>
                • {c.requestNo} — {c.destination} ({c.departureText} ถึง {c.returnText})
              </div>
            ))}
            {isController && (
              <div className="text-amber-800 pt-1">
                * ผู้ควบคุมยานพาหนะสามารถระบุเหตุผลแทรกคิวด้านล่างได้หากจำเป็น
              </div>
            )}
          </div>
        )
      )}

      <PassengerPicker
        initialPassengers={defaultPassengers}
        initialTotalCount={initialValues?.passengerCount}
        staffOptions={staffOptions}
        currentUserName={currentUserName}
        maxSeats={vehicles.find((v) => v.id === vehicleId)?.seatCapacity}
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">
            การจอดรถค้างคืน
          </label>
          <select
            name="overnightParking"
            value={overnightParking}
            onChange={(e) =>
              setOvernightParking(e.target.value as "IN_CAMPUS" | "OFF_CAMPUS_APPROVED")
            }
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="IN_CAMPUS">จอดภายในวิทยาลัย</option>
            <option value="OFF_CAMPUS_APPROVED">จอดค้างคืนนอกวิทยาลัย</option>
          </select>
        </div>

        {overnightParking === "OFF_CAMPUS_APPROVED" && (
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              สถานที่จอดค้างคืน *
            </label>
            <input
              name="overnightLocation"
              value={overnightLocation}
              onChange={(e) => setOvernightLocation(e.target.value)}
              required
              placeholder="เช่น โรงแรม หรือสถานที่ราชการ"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        )}
      </div>

      {/* Emergency Retroactive Section */}
      <div className="border border-rose-200 bg-rose-50/40 rounded-lg p-4">
        <label className="flex items-center gap-2 text-sm font-medium text-rose-900 cursor-pointer">
          <input
            type="checkbox"
            checked={isEmergency}
            onChange={(e) => setIsEmergency(e.target.checked)}
          />
          ขอใช้รถฉุกเฉินย้อนหลัง
        </label>

        {isEmergency && (
          <div className="mt-3 space-y-3">
            <div>
              <label className="block text-xs font-medium text-rose-900 mb-1">
                เหตุผลความจำเป็น *
              </label>
              <textarea
                name="emergencyReason"
                required
                rows={2}
                placeholder="ระบุเหตุผลอย่างน้อย 10 ตัวอักษร"
                className="w-full rounded-lg border border-rose-300 bg-white px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-rose-900 mb-1">
                แนบภาพหลักฐาน *
              </label>
              <input
                name="emergencyEvidence"
                type="file"
                accept="image/*"
                required
                className="text-xs"
              />
            </div>
          </div>
        )}
      </div>

      {/* Controller Override Section */}
      {isController && (
        <div className="border border-amber-200 bg-amber-50/60 rounded-lg p-4">
          <label className="block text-xs font-medium text-amber-900 mb-1">
            เหตุผลกรณีแทรกคิวชน (เฉพาะผู้ควบคุมยานพาหนะ)
          </label>
          <input
            name="overrideReason"
            placeholder="เว้นว่างหากไม่มีคิวชน"
            className="w-full rounded-lg border border-amber-300 bg-white px-3 py-2 text-sm"
          />
        </div>
      )}

      <div className="flex justify-end gap-3 pt-2">
        <button
          type="submit"
          disabled={isPending}
          className="px-5 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-medium text-sm cursor-pointer disabled:opacity-50 transition-colors"
        >
          {isPending ? "กำลังบันทึก..." : "ส่งคำขอใช้รถ"}
        </button>
      </div>
    </form>
  );
}
