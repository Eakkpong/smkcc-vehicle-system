"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { updateStaffRoleAndLineAction } from "@/features/settings/actions";
import type { User } from "@/db/schema";

export function StaffRoleTable({ staff }: { staff: User[] }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);

  function handleSave(e: React.FormEvent<HTMLFormElement>, userId: string) {
    e.preventDefault();
    setMessage(null);
    const fd = new FormData(e.currentTarget);
    const role = String(fd.get("role")) as User["role"];
    const levelRaw = String(fd.get("approverLevel") ?? "");
    const approverLevel =
      role === "APPROVER" && (levelRaw === "SUPERVISOR_DEPUTY" || levelRaw === "DIRECTOR")
        ? levelRaw
        : null;
    const lineUserId = String(fd.get("lineUserId") ?? "");

    startTransition(async () => {
      const res = await updateStaffRoleAndLineAction({
        userId,
        role,
        approverLevel,
        lineUserId,
      });
      if (!res.success) {
        setMessage(`❌ ${res.error}`);
        return;
      }
      setMessage("✅ อัปเดตสิทธิ์และ LINE User ID เรียบร้อย");
      router.refresh();
    });
  }

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4">
      <div>
        <h2 className="text-base font-bold text-slate-900">
          จัดการสิทธิ์บุคลากร (RBAC) และการผูก LINE OA ส่วนตัว
        </h2>
        <p className="text-xs text-slate-600 mt-1">
          บุคลากรสามารถผูก LINE เองได้โดยเพิ่มเพื่อน LINE OA งานยานพาหนะ แล้วพิมพ์{" "}
          <code className="bg-slate-100 px-1.5 py-0.5 rounded font-mono">
            #bind ชื่ออีเมล@smkcc.ac.th
          </code>{" "}
          และในกลุ่มยานพาหนะพิมพ์{" "}
          <code className="bg-slate-100 px-1.5 py-0.5 rounded font-mono">#group_id</code>{" "}
          เพื่อดูรหัสกลุ่ม
        </p>
      </div>

      {message && (
        <div className="p-2.5 rounded bg-slate-50 border border-slate-200 text-xs font-medium">
          {message}
        </div>
      )}

      <div className="space-y-3">
        {staff.map((u) => (
          <form
            key={u.id}
            onSubmit={(e) => handleSave(e, u.id)}
            className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center p-3 rounded-lg border border-slate-200 bg-slate-50/50 text-xs"
          >
            <div className="md:col-span-3">
              <div className="font-semibold text-slate-900">{u.fullName}</div>
              <div className="text-slate-500">{u.email}</div>
            </div>

            <div className="md:col-span-2">
              <select
                name="role"
                defaultValue={u.role}
                className="w-full rounded border border-slate-300 bg-white px-2 py-1.5"
              >
                <option value="REQUESTER">REQUESTER</option>
                <option value="FLEET_CONTROLLER">FLEET_CONTROLLER</option>
                <option value="APPROVER">APPROVER</option>
                <option value="AUDITOR_EXEC">AUDITOR_EXEC</option>
                <option value="DRIVER">DRIVER</option>
              </select>
            </div>

            <div className="md:col-span-3">
              <select
                name="approverLevel"
                defaultValue={u.approverLevel ?? ""}
                className="w-full rounded border border-slate-300 bg-white px-2 py-1.5"
              >
                <option value="">-- ไม่ใช่ระดับอนุมัติ --</option>
                <option value="SUPERVISOR_DEPUTY">SUPERVISOR_DEPUTY (รอง ผอ.)</option>
                <option value="DIRECTOR">DIRECTOR (ผู้อำนวยการ)</option>
              </select>
            </div>

            <div className="md:col-span-3">
              <input
                name="lineUserId"
                defaultValue={u.lineUserId ?? ""}
                placeholder="LINE User ID (Uxxxxxxxx...)"
                className="w-full rounded border border-slate-300 bg-white px-2 py-1.5 font-mono"
              />
            </div>

            <div className="md:col-span-1 text-right">
              <button
                type="submit"
                disabled={isPending}
                className="px-3 py-1.5 rounded bg-emerald-700 hover:bg-emerald-800 text-white font-semibold cursor-pointer disabled:opacity-50"
              >
                บันทึก
              </button>
            </div>
          </form>
        ))}
      </div>
    </div>
  );
}
