"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { processApprovalAction } from "@/features/approvals/actions";
import { STATUS_META, type RequestStatus } from "@/lib/domain-rules";

interface DriverOption {
  id: string;
  fullName: string;
}

interface VehicleOption {
  id: string;
  plateNumber: string;
  vehicleType: string;
  seatCapacity: number;
}

interface PriorApprovalNote {
  step: string;
  actorName: string;
  comment: string | null;
  timeText: string;
}

const STEP_LABEL_TH: Record<string, string> = {
  FLEET_CONTROLLER: "ผู้ควบคุมยานพาหนะ",
  SUPERVISOR_DEPUTY: "รองผู้อำนวยการ",
  DIRECTOR: "ผู้อำนวยการ",
};

export function ApprovalCard({
  requestId,
  requestNo,
  vehicleId,
  plateNumber,
  assignedDriverName,
  priorApprovals,
  destination,
  purpose,
  requesterName,
  departureText,
  returnText,
  estimatedDistanceKm,
  passengerCount,
  passengerNames,
  status,
  isControllerStep,
  vehicles,
  drivers,
  currentUserEmail,
  stepUpVerifiedInitially,
  allowDevPinStepUp,
}: {
  requestId: string;
  requestNo: string;
  vehicleId: string;
  plateNumber: string;
  assignedDriverName: string;
  priorApprovals: PriorApprovalNote[];
  destination: string;
  purpose: string;
  requesterName: string;
  departureText: string;
  returnText: string;
  estimatedDistanceKm: string;
  passengerCount: number;
  passengerNames: string[];
  status: RequestStatus;
  isControllerStep: boolean;
  vehicles: VehicleOption[];
  drivers: DriverOption[];
  currentUserEmail: string;
  stepUpVerifiedInitially: boolean;
  allowDevPinStepUp: boolean;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [stepUpReady, setStepUpReady] = useState(stepUpVerifiedInitially);
  const [pinOrOtp, setPinOrOtp] = useState("");
  const [comment, setComment] = useState("");
  const [assignedVehicleId, setAssignedVehicleId] = useState(vehicleId);
  const [assignedDriverId, setAssignedDriverId] = useState(drivers[0]?.id ?? "");
  const [error, setError] = useState<string | null>(null);

  const meta = STATUS_META[status];
  const selectedVehicle = vehicles.find((v) => v.id === assignedVehicleId);
  const isVehicleChanged = isControllerStep && assignedVehicleId !== vehicleId;
  const exceedsSeats =
    selectedVehicle != null && passengerCount > selectedVehicle.seatCapacity;

  async function handleStepUp() {
    setError(null);
    const res = await fetch("/api/auth/step-up", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confirmEmail: currentUserEmail, pinOrOtp }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(data.error ?? "ยืนยันตัวตนซ้ำไม่สำเร็จ");
      return;
    }
    setStepUpReady(true);
    setPinOrOtp("");
  }

  function handleDecision(decision: "APPROVE" | "REJECT" | "RETURN_FOR_REVISION") {
    setError(null);
    startTransition(async () => {
      const res = await processApprovalAction({
        requestId,
        decision,
        comment,
        assignedVehicleId: isControllerStep ? assignedVehicleId : undefined,
        assignedDriverId: isControllerStep ? assignedDriverId : undefined,
      });
      if (!res.success) {
        setError(res.error);
        if (res.error.includes("STEP_UP_REQUIRED")) {
          setStepUpReady(false);
        }
        return;
      }
      router.refresh();
    });
  }

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4">
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="font-mono font-bold text-slate-800">{requestNo}</span>
            <Link
              href={`/requests/${requestId}`}
              className="text-xs font-medium text-emerald-700 hover:underline"
            >
              ดูรายละเอียด →
            </Link>
          </div>
          <span
            className={`text-xs px-2.5 py-0.5 rounded-md border font-medium ${meta.badgeClass}`}
          >
            {meta.labelTh}
          </span>
        </div>

        <div className="text-base font-semibold text-slate-800">
          {plateNumber} → {destination}
        </div>
        <div className="text-xs text-slate-600">
          ผู้ขอ: <strong>{requesterName}</strong> • ไป: {departureText} • กลับ: {returnText} • ระยะทางประเมิน {estimatedDistanceKm} กม.
        </div>
        <div className="text-xs text-slate-700">
          <span className="text-slate-500">วัตถุประสงค์:</span> {purpose}
        </div>

        {/* Passenger summary */}
        <div className="pt-1 text-xs">
          <span className="text-slate-500">ผู้โดยสาร: </span>
          {passengerCount === 0 ? (
            <span className="font-medium text-slate-700">ไม่มีผู้โดยสาร (เฉพาะ พขร.)</span>
          ) : (
            <span className="font-medium text-slate-800">
              {passengerCount} คน
              {passengerNames.length > 0 && ` (${passengerNames.join(", ")})`}
            </span>
          )}
        </div>

        {/* Assigned Driver & Prior Review Notes (for Deputy / Director) */}
        {!isControllerStep && (assignedDriverName || priorApprovals.length > 0) && (
          <div className="mt-2 rounded-lg bg-slate-50 border border-slate-200 p-3 space-y-1.5 text-xs">
            {assignedDriverName && (
              <div>
                <span className="text-slate-500">พนักงานขับรถที่จัดให้: </span>
                <strong className="text-slate-800">{assignedDriverName}</strong>
              </div>
            )}
            {priorApprovals.map((note, idx) => (
              <div key={idx} className="text-slate-700">
                <span className="font-medium text-emerald-800">
                  ✓ {STEP_LABEL_TH[note.step] ?? note.step}
                </span>{" "}
                ({note.actorName} • {note.timeText})
                {note.comment && (
                  <div className="text-slate-600 pl-3 mt-0.5">“{note.comment}”</div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {error && (
        <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
          {error}
        </div>
      )}

      {isControllerStep && (
        <div className="space-y-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                จัดรถที่ใช้งาน (เปลี่ยนรถได้)
              </label>
              <select
                value={assignedVehicleId}
                onChange={(e) => setAssignedVehicleId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.vehicleType === "VAN" ? "รถตู้" : "รถกระบะ"} {v.plateNumber} ({v.seatCapacity} ที่นั่ง)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                มอบหมายพนักงานขับรถ
              </label>
              <select
                value={assignedDriverId}
                onChange={(e) => setAssignedDriverId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {drivers.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.fullName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {isVehicleChanged && selectedVehicle && (
            <div className="p-2.5 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-900">
              ℹ️ จะเปลี่ยนรถจาก <strong>{plateNumber}</strong> เป็น{" "}
              <strong>{selectedVehicle.plateNumber}</strong> (ระบบจะเช็กคิวชนและแจ้งเตือนผู้ขอผ่าน LINE อัตโนมัติ)
            </div>
          )}

          {exceedsSeats && selectedVehicle && (
            <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
              ⚠️ จำนวนผู้โดยสาร ({passengerCount} คน) เกินความจุของรถ{" "}
              {selectedVehicle.plateNumber} ({selectedVehicle.seatCapacity} ที่นั่ง)
            </div>
          )}
        </div>
      )}

      {!stepUpReady ? (
        <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 space-y-2">
          <div className="text-xs font-medium text-amber-900">
            กรุณายืนยันตัวตนก่อนลงนามอนุมัติ
          </div>
          <div className="flex flex-wrap gap-2">
            <a
              href="/api/auth/google?stepup=1&returnTo=/approvals"
              className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium"
            >
              ยืนยันตัวตนผ่าน Google
            </a>
            {allowDevPinStepUp && (
              <>
                <input
                  type="password"
                  value={pinOrOtp}
                  onChange={(e) => setPinOrOtp(e.target.value)}
                  placeholder="รหัสทดสอบ 4 หลัก"
                  className="flex-1 min-w-[140px] rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-sm"
                />
                <button
                  type="button"
                  onClick={handleStepUp}
                  className="px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium cursor-pointer"
                >
                  ยืนยัน (ทดสอบ)
                </button>
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="text-xs text-emerald-700 font-medium">
          ✅ ยืนยันตัวตนเรียบร้อย พร้อมลงนาม
        </div>
      )}

      <div className="flex flex-col sm:flex-row gap-2">
        <input
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          placeholder="ความเห็น / หมายเหตุ (จำเป็นหากตีกลับให้แก้ไข)"
          className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
        <button
          type="button"
          disabled={isPending || !stepUpReady}
          onClick={() => handleDecision("APPROVE")}
          className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium cursor-pointer disabled:opacity-40"
        >
          {status === "PENDING_DIRECTOR" ? "อนุมัติและส่งใบงาน" : "เห็นชอบ / ส่งต่อ"}
        </button>
        {isControllerStep && (
          <button
            type="button"
            disabled={isPending || !stepUpReady}
            onClick={() => handleDecision("RETURN_FOR_REVISION")}
            className="px-4 py-2 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-medium cursor-pointer disabled:opacity-40"
          >
            ตีกลับให้แก้ไข
          </button>
        )}
        <button
          type="button"
          disabled={isPending || !stepUpReady}
          onClick={() => handleDecision("REJECT")}
          className="px-4 py-2 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-xs font-medium cursor-pointer disabled:opacity-40"
        >
          ไม่อนุมัติ
        </button>
      </div>
    </div>
  );
}
