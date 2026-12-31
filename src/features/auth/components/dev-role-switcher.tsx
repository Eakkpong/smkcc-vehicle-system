"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

const SEED_ACCOUNTS = [
  { email: "admin@smkcc.ac.th", label: "แอดมินระบบ IT (SYSTEM_ADMIN)" },
  { email: "requester@smkcc.ac.th", label: "ผู้ขอใช้รถ (REQUESTER)" },
  { email: "fleet@smkcc.ac.th", label: "ผู้ควบคุมยานพาหนะ (FLEET_CONTROLLER)" },
  { email: "deputy@smkcc.ac.th", label: "รองผู้อำนวยการ (SUPERVISOR_DEPUTY)" },
  { email: "director@smkcc.ac.th", label: "ผู้อำนวยการ (DIRECTOR)" },
  { email: "auditor@smkcc.ac.th", label: "ผู้ตรวจสอบ/ผู้บริหาร (AUDITOR_EXEC)" },
];

export function DevRoleSwitcher() {
  const router = useRouter();
  const [loadingEmail, setLoadingEmail] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleSwitch(email: string) {
    setLoadingEmail(email);
    setError(null);
    try {
      const res = await fetch("/api/auth/dev-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "ไม่สามารถเข้าสู่ระบบทดสอบได้ (ตรวจสอบว่าได้รัน db:seed แล้ว)");
        return;
      }
      router.push("/");
      router.refresh();
    } catch {
      setError("เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ");
    } finally {
      setLoadingEmail(null);
    }
  }

  return (
    <div className="mt-6 border border-amber-300 bg-amber-50 rounded-lg p-4">
      <div className="text-xs font-semibold text-amber-900 uppercase tracking-wide">
        Development Mode Only — ตัวสลับบทบาททดสอบ
      </div>
      <p className="text-xs text-amber-800 mt-1 mb-3">
        แสดงเฉพาะในโหมดพัฒนา (ปิดอัตโนมัติใน Production) สำหรับทดสอบทุกบทบาทก่อนเชื่อม Google OAuth
      </p>
      {error && (
        <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded p-2 mb-3">
          {error}
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {SEED_ACCOUNTS.map((acc) => (
          <button
            key={acc.email}
            type="button"
            disabled={loadingEmail !== null}
            onClick={() => handleSwitch(acc.email)}
            className="text-left px-3 py-2 rounded border border-amber-200 bg-white hover:bg-amber-100 text-xs transition-colors cursor-pointer disabled:opacity-50"
          >
            <div className="font-semibold text-slate-900">{acc.label}</div>
            <div className="text-slate-500">{acc.email}</div>
          </button>
        ))}
      </div>
    </div>
  );
}
