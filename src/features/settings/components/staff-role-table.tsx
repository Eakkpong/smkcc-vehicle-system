"use client";

import { useState, useTransition, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  importPersonnelCsvAction,
  toggleStaffActiveAction,
  updateStaffRoleAndLineAction,
} from "@/features/settings/actions";
import type { User } from "@/db/schema";

export function StaffRoleTable({
  staff,
  currentUserId,
}: {
  staff: User[];
  currentUserId: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [isImporting, startImport] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [showInactive, setShowInactive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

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
      setMessage("✅ อัปเดตสิทธิ์เรียบร้อย");
      router.refresh();
    });
  }

  function handleToggleActive(user: User) {
    const nextActive = !user.isActive;
    const confirmMsg = nextActive
      ? `ต้องการเปิดใช้งาน "${user.fullName}" อีกครั้งหรือไม่?`
      : `ต้องการปิดใช้งาน "${user.fullName}" ใช่หรือไม่? (จะไม่สามารถล็อกอินและถูกซ่อนจากรายชื่อผู้โดยสาร แต่ประวัติการจองเดิมยังคงอยู่)`;
    if (!window.confirm(confirmMsg)) return;

    setMessage(null);
    startTransition(async () => {
      const res = await toggleStaffActiveAction(user.id, nextActive);
      if (!res.success) {
        setMessage(`❌ ${res.error}`);
        return;
      }
      setMessage(
        nextActive
          ? `✅ เปิดใช้งาน ${user.fullName} เรียบร้อย`
          : `✅ ปิดใช้งาน ${user.fullName} เรียบร้อย`
      );
      router.refresh();
    });
  }

  function handleCsvUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setMessage(null);

    const fd = new FormData();
    fd.set("file", file);

    startImport(async () => {
      const res = await importPersonnelCsvAction(fd);
      if (fileInputRef.current) fileInputRef.current.value = "";
      if (!res.success) {
        setMessage(`❌ ${res.error}`);
        return;
      }
      const { created, updated, skipped } = res.data;
      setMessage(
        `✅ นำเข้าบุคลากรสำเร็จ: เพิ่มใหม่ ${created} คน, อัปเดต ${updated} คน${skipped > 0 ? `, ข้าม ${skipped} แถว` : ""}`
      );
      router.refresh();
    });
  }

  const activeCount = staff.filter((u) => u.isActive).length;
  const inactiveCount = staff.length - activeCount;

  const q = search.trim().toLowerCase();
  const filteredStaff = staff.filter((u) => {
    if (!showInactive && !u.isActive) return false;
    if (!q) return true;
    return (
      u.fullName.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      u.position.toLowerCase().includes(q) ||
      u.department.toLowerCase().includes(q)
    );
  });

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-800">
            บุคลากรและสิทธิ์การใช้งาน ({activeCount} คน)
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            ผูก LINE ส่วนตัวด้วยการพิมพ์{" "}
            <code className="bg-slate-100 px-1.5 py-0.5 rounded font-mono text-slate-700">
              #bind อีเมล@smkcc.ac.th
            </code>{" "}
            ในแชท LINE OA
          </p>
        </div>

        {/* CSV Import Button */}
        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            onChange={handleCsvUpload}
            className="hidden"
          />
          <button
            type="button"
            disabled={isImporting}
            onClick={() => fileInputRef.current?.click()}
            className="px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium cursor-pointer disabled:opacity-50 transition-colors"
          >
            {isImporting ? "กำลังนำเข้า..." : "+ นำเข้าบุคลากร (CSV)"}
          </button>
        </div>
      </div>

      {/* Search & Show Inactive Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="ค้นหาชื่อ, อีเมล หรือตำแหน่ง..."
          className="w-full sm:w-80 rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-emerald-600 focus:outline-none"
        />

        {inactiveCount > 0 && (
          <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              checked={showInactive}
              onChange={(e) => setShowInactive(e.target.checked)}
            />
            แสดงผู้ที่ปิดใช้งาน ({inactiveCount} คน)
          </label>
        )}
      </div>

      {message && (
        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs font-medium text-slate-700">
          {message}
        </div>
      )}

      <div className="space-y-2.5">
        {filteredStaff.map((u) => (
          <form
            key={u.id}
            onSubmit={(e) => handleSave(e, u.id)}
            className={`grid grid-cols-1 md:grid-cols-12 gap-2 items-center p-3 rounded-lg border text-xs ${
              u.isActive
                ? "border-slate-200 bg-slate-50/50"
                : "border-slate-200 bg-slate-100/70 opacity-75"
            }`}
          >
            <div className="md:col-span-3 min-w-0">
              <div className="font-semibold text-slate-800 flex items-center gap-1.5">
                <span className="truncate">{u.fullName}</span>
                {!u.isActive && (
                  <span className="shrink-0 px-1.5 py-0.5 rounded bg-slate-200 text-slate-600 text-[10px]">
                    ปิดใช้งาน
                  </span>
                )}
              </div>
              <div className="text-slate-500 truncate">{u.email}</div>
              {u.position && (
                <div className="text-[11px] text-slate-400 truncate">{u.position}</div>
              )}
            </div>

            <div className="md:col-span-2">
              <select
                name="role"
                defaultValue={u.role}
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5"
              >
                <option value="REQUESTER">ผู้ขอใช้รถ</option>
                <option value="FLEET_CONTROLLER">ผู้ควบคุมยานพาหนะ</option>
                <option value="APPROVER">ผู้อนุมัติ</option>
                <option value="AUDITOR_EXEC">ผู้ตรวจสอบ/ผู้บริหาร</option>
                <option value="DRIVER">พนักงานขับรถ</option>
                <option value="SYSTEM_ADMIN">แอดมินระบบ (IT)</option>
              </select>
            </div>

            <div className="md:col-span-2">
              <select
                name="approverLevel"
                defaultValue={u.approverLevel ?? ""}
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5"
              >
                <option value="">-- ไม่ใช่ผู้อนุมัติ --</option>
                <option value="SUPERVISOR_DEPUTY">รองผู้อำนวยการ</option>
                <option value="DIRECTOR">ผู้อำนวยการ</option>
              </select>
            </div>

            <div className="md:col-span-3">
              <input
                name="lineUserId"
                defaultValue={u.lineUserId ?? ""}
                placeholder="LINE User ID"
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 font-mono"
              />
            </div>

            <div className="md:col-span-2 flex items-center justify-end gap-1.5">
              <button
                type="submit"
                disabled={isPending}
                className="px-2.5 py-1.5 rounded-md bg-emerald-700 hover:bg-emerald-800 text-white font-medium cursor-pointer disabled:opacity-50"
              >
                บันทึก
              </button>
              {u.id !== currentUserId && (
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => handleToggleActive(u)}
                  className={`px-2.5 py-1.5 rounded-md border font-medium cursor-pointer disabled:opacity-50 ${
                    u.isActive
                      ? "border-rose-200 text-rose-700 hover:bg-rose-50"
                      : "border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                  }`}
                >
                  {u.isActive ? "ปิดใช้งาน" : "เปิดใช้"}
                </button>
              )}
            </div>
          </form>
        ))}
      </div>
    </div>
  );
}
