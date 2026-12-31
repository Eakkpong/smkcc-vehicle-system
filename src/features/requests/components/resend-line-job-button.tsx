"use client";

import { useState, useTransition } from "react";
import { resendFleetGroupJobAction } from "@/features/approvals/actions";

export function ResendLineJobButton({ requestId }: { requestId: string }) {
  const [isPending, startTransition] = useTransition();
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  function handleResend() {
    setStatusMsg(null);
    startTransition(async () => {
      const res = await resendFleetGroupJobAction(requestId);
      if (!res.success) {
        setStatusMsg(`❌ ${res.error}`);
        return;
      }
      setStatusMsg("✅ ส่งใบงานซ้ำเข้า LINE กลุ่ม พขร. แล้ว");
    });
  }

  return (
    <div className="inline-flex items-center gap-2">
      <button
        type="button"
        disabled={isPending}
        onClick={handleResend}
        className="px-3 py-2 rounded-lg border border-teal-700 text-teal-700 hover:bg-teal-50 text-xs font-semibold cursor-pointer disabled:opacity-50 transition-colors"
      >
        {isPending ? "กำลังส่ง..." : "ส่งใบงานซ้ำเข้า LINE พขร."}
      </button>
      {statusMsg && <span className="text-xs text-slate-600">{statusMsg}</span>}
    </div>
  );
}
