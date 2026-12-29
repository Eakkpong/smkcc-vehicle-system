"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  createDelegationAction,
  revokeDelegationAction,
} from "@/features/settings/actions";

interface StaffOption {
  id: string;
  fullName: string;
  email: string;
  role: string;
}

interface DelegationRow {
  id: string;
  delegatorName: string;
  delegateeName: string;
  approverLevel: string;
  orderReferenceNo: string;
  effectiveFromText: string;
  expiresAtText: string;
  isActive: boolean;
}

export function DelegationManager({
  staff,
  delegations,
}: {
  staff: StaffOption[];
  delegations: DelegationRow[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function handleCreate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const fd = new FormData(e.currentTarget);
    startTransition(async () => {
      const res = await createDelegationAction({
        delegatorId: String(fd.get("delegatorId") ?? ""),
        delegateeId: String(fd.get("delegateeId") ?? ""),
        approverLevel: String(fd.get("approverLevel") ?? "DIRECTOR") as
          | "SUPERVISOR_DEPUTY"
          | "DIRECTOR",
        orderReferenceNo: String(fd.get("orderReferenceNo") ?? ""),
        effectiveFrom: String(fd.get("effectiveFrom") ?? ""),
        expiresAt: String(fd.get("expiresAt") ?? ""),
      });
      if (!res.success) {
        setError(res.error);
        return;
      }
      e.currentTarget.reset();
      router.refresh();
    });
  }

  function handleRevoke(id: string) {
    startTransition(async () => {
      await revokeDelegationAction(id);
      router.refresh();
    });
  }

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4">
      <div>
        <h2 className="text-base font-bold text-slate-900">
          คำสั่งผู้รักษาราชการแทน (Delegation Workflow)
        </h2>
        <p className="text-xs text-slate-600 mt-0.5">
          ระบุเลขที่คำสั่งและวันหมดอายุ ผู้รักษาราชการแทนจะเห็นคิวอนุมัติและลงนามแทนได้ในช่วงเวลาที่กำหนด (บันทึกเลขที่คำสั่งลง Audit Log ทุกครั้ง)
        </p>
      </div>

      {error && (
        <div className="p-2.5 rounded bg-rose-50 border border-rose-200 text-xs text-rose-800">
          {error}
        </div>
      )}

      <form onSubmit={handleCreate} className="grid grid-cols-1 md:grid-cols-3 gap-3 text-sm">
        <div>
          <label className="block text-xs text-slate-600 mb-1">ผู้มอบอำนาจ (เจ้าของตำแหน่ง)</label>
          <select
            name="delegatorId"
            required
            className="w-full rounded border border-slate-300 px-2.5 py-2 text-xs"
          >
            {staff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.fullName}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs text-slate-600 mb-1">ผู้รักษาราชการแทน</label>
          <select
            name="delegateeId"
            required
            className="w-full rounded border border-slate-300 px-2.5 py-2 text-xs"
          >
            {staff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.fullName}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs text-slate-600 mb-1">ระดับอำนาจที่รักษาราชการแทน</label>
          <select
            name="approverLevel"
            required
            className="w-full rounded border border-slate-300 px-2.5 py-2 text-xs"
          >
            <option value="DIRECTOR">ผู้อำนวยการ (DIRECTOR)</option>
            <option value="SUPERVISOR_DEPUTY">รองผู้อำนวยการ/หัวหน้างาน (SUPERVISOR_DEPUTY)</option>
          </select>
        </div>

        <div>
          <label className="block text-xs text-slate-600 mb-1">เลขที่คำสั่งแต่งตั้ง *</label>
          <input
            name="orderReferenceNo"
            required
            placeholder="เช่น คำสั่ง วชช.สค. ที่ 125/2569"
            className="w-full rounded border border-slate-300 px-2.5 py-2 text-xs"
          />
        </div>

        <div>
          <label className="block text-xs text-slate-600 mb-1">มีผลตั้งแต่ *</label>
          <input
            name="effectiveFrom"
            type="datetime-local"
            required
            className="w-full rounded border border-slate-300 px-2.5 py-2 text-xs"
          />
        </div>

        <div>
          <label className="block text-xs text-slate-600 mb-1">วันหมดอายุคำสั่ง *</label>
          <input
            name="expiresAt"
            type="datetime-local"
            required
            className="w-full rounded border border-slate-300 px-2.5 py-2 text-xs"
          />
        </div>

        <div className="md:col-span-3 flex justify-end">
          <button
            type="submit"
            disabled={isPending}
            className="px-4 py-2 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            {isPending ? "กำลังบันทึก..." : "+ เพิ่มคำสั่งผู้รักษาราชการแทน"}
          </button>
        </div>
      </form>

      <div className="overflow-x-auto border-t pt-3">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              <th className="px-3 py-2">เลขที่คำสั่ง</th>
              <th className="px-3 py-2">ผู้รักษาราชการแทน</th>
              <th className="px-3 py-2">ระดับสิทธิ์</th>
              <th className="px-3 py-2">ช่วงเวลามีผล</th>
              <th className="px-3 py-2">สถานะ</th>
              <th className="px-3 py-2 text-right">จัดการ</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {delegations.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-3 py-4 text-center text-slate-500">
                  ยังไม่มีคำสั่งผู้รักษาราชการแทน
                </td>
              </tr>
            ) : (
              delegations.map((d) => (
                <tr key={d.id}>
                  <td className="px-3 py-2 font-mono font-semibold">{d.orderReferenceNo}</td>
                  <td className="px-3 py-2">
                    {d.delegateeName}{" "}
                    <span className="text-slate-500">(แทน {d.delegatorName})</span>
                  </td>
                  <td className="px-3 py-2">{d.approverLevel}</td>
                  <td className="px-3 py-2">
                    {d.effectiveFromText} – {d.expiresAtText}
                  </td>
                  <td className="px-3 py-2">
                    <span
                      className={`px-1.5 py-0.5 rounded font-semibold ${
                        d.isActive
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-slate-200 text-slate-600"
                      }`}
                    >
                      {d.isActive ? "ACTIVE" : "REVOKED"}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-right">
                    {d.isActive && (
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleRevoke(d.id)}
                        className="text-rose-700 hover:underline font-semibold cursor-pointer"
                      >
                        ปิดสิทธิ์
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
