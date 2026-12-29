"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { processApprovalAction } from "@/features/approvals/actions";

interface DriverOption {
  id: string;
  fullName: string;
}

export function ApprovalCard({
  requestId,
  requestNo,
  plateNumber,
  destination,
  purpose,
  requesterName,
  departureText,
  returnText,
  estimatedDistanceKm,
  status,
  isControllerStep,
  drivers,
  currentUserEmail,
  stepUpVerifiedInitially,
  allowDevPinStepUp,
}: {
  requestId: string;
  requestNo: string;
  plateNumber: string;
  destination: string;
  purpose: string;
  requesterName: string;
  departureText: string;
  returnText: string;
  estimatedDistanceKm: string;
  status: string;
  isControllerStep: boolean;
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
  const [assignedDriverId, setAssignedDriverId] = useState(drivers[0]?.id ?? "");
  const [error, setError] = useState<string | null>(null);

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
      <div className="flex flex-wrap justify-between gap-2">
        <div>
          <span className="font-mono font-bold text-slate-900">{requestNo}</span>{" "}
          <span className="text-xs px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-semibold">
            {status}
          </span>
          <div className="text-sm font-semibold text-slate-800 mt-1">
            {plateNumber} → {destination}
          </div>
          <div className="text-xs text-slate-600 mt-0.5">
            ผู้ขอ: {requesterName} • ออก: {departureText} • กลับ: {returnText} • ประเมิน {estimatedDistanceKm} กม.
          </div>
          <div className="text-xs text-slate-700 mt-1">วัตถุประสงค์: {purpose}</div>
        </div>
      </div>

      {error && (
        <div className="p-2.5 rounded bg-rose-50 border border-rose-200 text-xs text-rose-800">
          {error}
        </div>
      )}

      {isControllerStep && (
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            มอบหมายพนักงานขับรถ (จะถูกระบุในใบงานที่ส่งเข้าไลน์กลุ่มยานพาหนะ)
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
      )}

      {!stepUpReady ? (
        <div className="p-3 rounded-lg bg-amber-50 border border-amber-300 space-y-2">
          <div className="text-xs font-semibold text-amber-900">
            ต้องยืนยันตัวตนซ้ำ (Step-up Re-authentication) ก่อนอนุมัติ
          </div>
          <div className="flex flex-wrap gap-2">
            <a
              href="/api/auth/google?stepup=1&returnTo=/approvals"
              className="px-3 py-1.5 rounded bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
            >
              ยืนยันตัวตนซ้ำผ่าน Google Workspace (แนะนำ)
            </a>
            {allowDevPinStepUp && (
              <>
                <input
                  type="password"
                  value={pinOrOtp}
                  onChange={(e) => setPinOrOtp(e.target.value)}
                  placeholder="Dev PIN ทดสอบ (4 หลัก)"
                  className="flex-1 rounded border border-amber-300 bg-white px-3 py-1.5 text-sm"
                />
                <button
                  type="button"
                  onClick={handleStepUp}
                  className="px-3 py-1.5 rounded bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold cursor-pointer"
                >
                  ยืนยันตัวตน (Dev Only)
                </button>
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="text-xs text-emerald-700 font-medium">
          ✅ ยืนยันตัวตนซ้ำ (Step-up Re-auth) เรียบร้อยแล้ว พร้อมลงนามอนุมัติ
        </div>
      )}

      <div className="flex flex-col sm:flex-row gap-2">
        <input
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          placeholder="ความเห็น/หมายเหตุ (จำเป็นต้องกรอกหากตีกลับให้แก้ไข)"
          className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
        <button
          type="button"
          disabled={isPending || !stepUpReady}
          onClick={() => handleDecision("APPROVE")}
          className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-40"
        >
          {status === "PENDING_DIRECTOR" ? "อนุมัติขั้นสุดท้าย & ส่งใบงานเข้าไลน์กลุ่ม" : "เห็นชอบ / ส่งต่อ"}
        </button>
        {isControllerStep && (
          <button
            type="button"
            disabled={isPending || !stepUpReady}
            onClick={() => handleDecision("RETURN_FOR_REVISION")}
            className="px-4 py-2 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-40"
          >
            ตีกลับให้แก้ไข
          </button>
        )}
        <button
          type="button"
          disabled={isPending || !stepUpReady}
          onClick={() => handleDecision("REJECT")}
          className="px-4 py-2 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-40"
        >
          ไม่อนุมัติ
        </button>
      </div>
    </div>
  );
}
