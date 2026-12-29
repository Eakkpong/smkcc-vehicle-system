"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createVehicleRequestAction } from "@/features/requests/actions";
import type { RouteCatalogItem, Vehicle } from "@/db/schema";

export function RequestForm({
  vehicles,
  routes,
  isController,
}: {
  vehicles: Vehicle[];
  routes: RouteCatalogItem[];
  isController: boolean;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [routeId, setRouteId] = useState("");
  const [destination, setDestination] = useState("");
  const [estimatedKm, setEstimatedKm] = useState("");
  const [overnightParking, setOvernightParking] = useState<"IN_CAMPUS" | "OFF_CAMPUS_APPROVED">(
    "IN_CAMPUS"
  );
  const [isEmergency, setIsEmergency] = useState(false);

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
    <form onSubmit={handleSubmit} className="space-y-5 bg-white p-6 rounded-xl border border-slate-200 shadow-xs">
      {error && (
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-sm text-rose-800">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">
            เลือกรถราชการ (2 คันของวิทยาลัย) *
          </label>
          <select
            name="vehicleId"
            required
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">-- เลือกรถ --</option>
            {vehicles.map((v) => (
              <option key={v.id} value={v.id}>
                {v.vehicleType === "VAN" ? "[รถตู้]" : "[รถกระบะ]"} {v.plateNumber} — {v.brandModel}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">
            เส้นทางมาตรฐาน (Route Catalog — เฟส 1)
          </label>
          <select
            name="routeCatalogId"
            value={routeId}
            onChange={(e) => handleRouteChange(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">-- กำหนดปลายทางและระยะทางประเมินเอง --</option>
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
            สถานที่ปลายทาง *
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
          <p className="text-[11px] text-slate-500 mt-1">
            ค่านี้จะถูกล็อก (Frozen) เมื่อผู้อำนวยการอนุมัติ และแยกจากระยะทางจริง
          </p>
        </div>
      </div>

      <div>
        <label className="block text-sm font-medium text-slate-700 mb-1">
          วัตถุประสงค์ / ภารกิจราชการ *
        </label>
        <textarea
          name="purpose"
          required
          rows={3}
          placeholder="ระบุรายละเอียดภารกิจราชการ เลขที่หนังสือเชิญ (ถ้ามี)"
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">
            วัน-เวลาออกเดินทาง *
          </label>
          <input
            name="departureAt"
            type="datetime-local"
            required
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">
            วัน-เวลากำหนดกลับ *
          </label>
          <input
            name="returnAt"
            type="datetime-local"
            required
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">
            จำนวนผู้โดยสาร *
          </label>
          <input
            name="passengerCount"
            type="number"
            min={1}
            max={15}
            defaultValue={2}
            required
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
      </div>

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
            <option value="IN_CAMPUS">จอดภายในวิทยาลัย (IN_CAMPUS)</option>
            <option value="OFF_CAMPUS_APPROVED">
              จอดนอกวิทยาลัยที่ได้รับอนุญาต (OFF_CAMPUS_APPROVED)
            </option>
          </select>
        </div>

        {overnightParking === "OFF_CAMPUS_APPROVED" && (
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              ระบุสถานที่จอดค้างคืนนอกวิทยาลัย *
            </label>
            <input
              name="overnightLocation"
              required
              placeholder="เช่น โรงแรม/สถานที่ราชการที่ปลอดภัย"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        )}
      </div>

      {/* Emergency Retroactive Section */}
      <div className="border border-rose-200 bg-rose-50/50 rounded-lg p-4">
        <label className="flex items-center gap-2 text-sm font-semibold text-rose-900 cursor-pointer">
          <input
            type="checkbox"
            checked={isEmergency}
            onChange={(e) => setIsEmergency(e.target.checked)}
          />
          กรณีฉุกเฉินย้อนหลัง (EMERGENCY_RETROACTIVE) — ต้องระบุเหตุผลและแนบหลักฐาน
        </label>

        {isEmergency && (
          <div className="mt-3 space-y-3">
            <div>
              <label className="block text-xs font-medium text-rose-900 mb-1">
                เหตุผลความจำเป็นเร่งด่วน (อย่างน้อย 10 ตัวอักษร) *
              </label>
              <textarea
                name="emergencyReason"
                required
                rows={2}
                className="w-full rounded border border-rose-300 bg-white px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-rose-900 mb-1">
                แนบภาพหลักฐานประกอบ (คำสั่งด่วน/ภาพเหตุการณ์) *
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
        <div className="border border-amber-300 bg-amber-50 rounded-lg p-4">
          <label className="block text-xs font-semibold text-amber-900 mb-1">
            เหตุผลการ Override การจองชน (เฉพาะ FLEET_CONTROLLER เมื่อจำเป็นต้องแทรกคิว)
          </label>
          <input
            name="overrideReason"
            placeholder="เว้นว่างหากไม่มีคิวชน (หากชนต้องระบุเหตุผลอย่างน้อย 10 ตัวอักษร)"
            className="w-full rounded border border-amber-300 bg-white px-3 py-2 text-sm"
          />
        </div>
      )}

      <div className="flex justify-end gap-3 pt-2">
        <button
          type="submit"
          disabled={isPending}
          className="px-5 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-sm cursor-pointer disabled:opacity-50"
        >
          {isPending ? "กำลังบันทึกคำขอ..." : "ยื่นคำขอใช้รถราชการ"}
        </button>
      </div>
    </form>
  );
}
