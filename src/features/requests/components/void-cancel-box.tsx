"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { voidOrCancelRequestAction } from "@/features/requests/actions";

export function VoidCancelBox({
  requestId,
  canVoid,
  canCancel,
}: {
  requestId: string;
  canVoid: boolean;
  canCancel: boolean;
}) {
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  if (!canVoid && !canCancel) return null;

  function trigger(targetStatus: "VOID" | "CANCELLED") {
    setError(null);
    startTransition(async () => {
      const res = await voidOrCancelRequestAction({
        requestId,
        targetStatus,
        reason,
      });
      if (!res.success) {
        setError(res.error);
        return;
      }
      setReason("");
      router.refresh();
    });
  }

  return (
    <div className="bg-white rounded-xl border border-red-200 p-4 mt-6">
      <div className="text-sm font-semibold text-red-900">
        การยกเลิกหรือทำโมฆะเอกสาร (ห้ามลบข้อมูลจริง — บันทึกสถานะพร้อมเหตุผลเท่านั้น)
      </div>
      {error && (
        <div className="mt-2 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded p-2">
          {error}
        </div>
      )}
      <div className="mt-3 flex flex-col sm:flex-row gap-2">
        <input
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="ระบุเหตุผลการยกเลิก/โมฆะ (อย่างน้อย 5 ตัวอักษร)"
          className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
        {canCancel && (
          <button
            type="button"
            disabled={isPending}
            onClick={() => trigger("CANCELLED")}
            className="px-4 py-2 rounded-lg bg-zinc-700 hover:bg-zinc-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            ยกเลิกคำขอ (CANCELLED)
          </button>
        )}
        {canVoid && (
          <button
            type="button"
            disabled={isPending}
            onClick={() => trigger("VOID")}
            className="px-4 py-2 rounded-lg bg-red-700 hover:bg-red-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            สั่งโมฆะ (VOID)
          </button>
        )}
      </div>
    </div>
  );
}
