"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { resubmitRevisedRequestAction } from "@/features/requests/actions";
import {
  PassengerPicker,
  type StaffOption,
} from "@/features/requests/components/passenger-picker";
import type { Vehicle } from "@/db/schema";

function toLocalDatetimeValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const local = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  return `${local.getUTCFullYear()}-${pad(local.getUTCMonth() + 1)}-${pad(local.getUTCDate())}T${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}`;
}

export function EditRequestForm({
  requestId,
  vehicles,
  staffOptions,
  currentUserName,
  initial,
}: {
  requestId: string;
  vehicles: Vehicle[];
  staffOptions: StaffOption[];
  currentUserName: string;
  initial: {
    vehicleId: string;
    destination: string;
    purpose: string;
    passengerCount: number;
    passengerNames: string[];
    estimatedDistanceKm: string;
    departureAt: Date;
    returnAt: Date;
    overnightParking: "IN_CAMPUS" | "OFF_CAMPUS_APPROVED";
    overnightLocation: string;
  };
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [overnightParking, setOvernightParking] = useState(initial.overnightParking);
  const [passengerCount, setPassengerCount] = useState(initial.passengerCount);

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const fd = new FormData(e.currentTarget);
    startTransition(async () => {
      const res = await resubmitRevisedRequestAction(requestId, fd);
      if (!res.success) {
        setError(res.error);
        return;
      }
      router.push(`/requests/${requestId}`);
      router.refresh();
    });
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-4 bg-white p-6 rounded-xl border border-slate-200 shadow-xs"
    >
      {error && (
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-sm text-rose-800">
          {error}
        </div>
      )}

      <div>
        <label className="block text-sm font-medium text-slate-700 mb-1">รถราชการ *</label>
        <select
          name="vehicleId"
          defaultValue={initial.vehicleId}
          required
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          {vehicles.map((v) => (
            <option key={v.id} value={v.id}>
              {v.vehicleType === "VAN" ? "[รถตู้]" : "[รถกระบะ]"} {v.plateNumber} — {v.brandModel}
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="md:col-span-2">
          <label className="block text-sm font-medium text-slate-700 mb-1">ปลายทาง *</label>
          <input
            name="destination"
            defaultValue={initial.destination}
            required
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
            defaultValue={initial.estimatedDistanceKm}
            required
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
      </div>

      <div>
        <label className="block text-sm font-medium text-slate-700 mb-1">วัตถุประสงค์ *</label>
        <textarea
          name="purpose"
          defaultValue={initial.purpose}
          required
          rows={3}
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">ออกเดินทาง *</label>
          <input
            name="departureAt"
            type="datetime-local"
            defaultValue={toLocalDatetimeValue(initial.departureAt)}
            required
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">กำหนดกลับ *</label>
          <input
            name="returnAt"
            type="datetime-local"
            defaultValue={toLocalDatetimeValue(initial.returnAt)}
            required
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">จำนวนผู้โดยสาร *</label>
          <input
            name="passengerCount"
            type="number"
            min={1}
            max={20}
            value={passengerCount}
            onChange={(e) => setPassengerCount(Math.max(1, Number(e.target.value) || 1))}
            required
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
      </div>

      <PassengerPicker
        initialPassengers={initial.passengerNames}
        staffOptions={staffOptions}
        currentUserName={currentUserName}
        onCountSync={(count) => setPassengerCount(count)}
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">การจอดค้างคืน</label>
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
              สถานที่จอดนอกวิทยาลัย *
            </label>
            <input
              name="overnightLocation"
              defaultValue={initial.overnightLocation}
              required
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        )}
      </div>

      <div className="flex justify-end pt-2">
        <button
          type="submit"
          disabled={isPending}
          className="px-5 py-2.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white font-semibold text-sm cursor-pointer disabled:opacity-50"
        >
          {isPending ? "กำลังส่งตรวจสอบใหม่..." : "บันทึกการแก้ไขและส่งตรวจสอบอีกครั้ง"}
        </button>
      </div>
    </form>
  );
}
