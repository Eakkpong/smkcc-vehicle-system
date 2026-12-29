import Link from "next/link";
import { redirect } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { auditLogs, documentSnapshots, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { NavShell } from "@/components/nav-shell";

function formatTh(d: Date): string {
  return new Intl.DateTimeFormat("th-TH", {
    dateStyle: "short",
    timeStyle: "medium",
    timeZone: "Asia/Bangkok",
  }).format(d);
}

export default async function AuditPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!["AUDITOR_EXEC", "FLEET_CONTROLLER", "APPROVER"].includes(user.role)) {
    redirect("/");
  }

  const logs = await db
    .select({
      id: auditLogs.id,
      entityType: auditLogs.entityType,
      entityId: auditLogs.entityId,
      action: auditLogs.action,
      reason: auditLogs.reason,
      createdAt: auditLogs.createdAt,
      actorName: users.fullName,
      actorEmail: users.email,
    })
    .from(auditLogs)
    .leftJoin(users, eq(auditLogs.actorId, users.id))
    .orderBy(desc(auditLogs.createdAt))
    .limit(100);

  const snapshots = await db
    .select()
    .from(documentSnapshots)
    .orderBy(desc(documentSnapshots.generatedAt))
    .limit(50);

  return (
    <NavShell user={user}>
      <div className="space-y-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              Audit Logs, Immutable Snapshots & Excel/CSV Export Packs
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              ตารางบันทึกแบบ Append-only ป้องกันการแก้ไขและลบในระดับ PostgreSQL Trigger (รองรับเปิดด้วย Microsoft Excel ภาษาไทย)
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <Link
              href="/reports/annex-4"
              className="px-3 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-semibold"
            >
              พิมพ์สมุดใช้รถ (แบบ 4 — ญ 11)
            </Link>
            <a
              href="/api/exports/audit-pack?type=requests"
              className="px-3 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold"
            >
              Export การใช้รถ (CSV/Excel)
            </a>
            <a
              href="/api/exports/audit-pack?type=fuel"
              className="px-3 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 text-white font-semibold"
            >
              Export ค่าน้ำมัน (CSV/Excel)
            </a>
            <a
              href="/api/exports/audit-pack?type=maintenance"
              className="px-3 py-2 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white font-semibold"
            >
              Export ซ่อมบำรุง (CSV/Excel)
            </a>
            <a
              href="/api/exports/audit-pack?type=audit_logs"
              className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-900 text-white font-semibold"
            >
              Export Audit Logs (CSV/Excel)
            </a>
          </div>
        </div>

        {/* Document Snapshots */}
        <section className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
          <div className="px-4 py-3 bg-slate-100 font-bold text-sm text-slate-800">
            Immutable PDF Snapshots (SHA-256 + QR)
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 uppercase">
                <tr>
                  <th className="px-4 py-2.5">เวลาสร้าง</th>
                  <th className="px-4 py-2.5">แบบฟอร์ม</th>
                  <th className="px-4 py-2.5">สถานะ</th>
                  <th className="px-4 py-2.5">Verification Code</th>
                  <th className="px-4 py-2.5">SHA-256</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {snapshots.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                      ยังไม่มี Snapshot เอกสาร
                    </td>
                  </tr>
                ) : (
                  snapshots.map((s) => (
                    <tr key={s.id}>
                      <td className="px-4 py-2.5 whitespace-nowrap">{formatTh(s.generatedAt)}</td>
                      <td className="px-4 py-2.5 font-semibold">
                        {s.formType} v{s.version}
                      </td>
                      <td className="px-4 py-2.5">{s.status}</td>
                      <td className="px-4 py-2.5 font-mono">
                        <Link
                          href={`/verify/${s.verificationCode}`}
                          className="text-emerald-700 underline"
                        >
                          {s.verificationCode}
                        </Link>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-slate-600">
                        {s.sha256Hash.slice(0, 24)}...
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Append-only Audit Trail */}
        <section className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
          <div className="px-4 py-3 bg-slate-100 font-bold text-sm text-slate-800">
            Append-Only Audit Trail (100 รายการล่าสุด)
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 uppercase">
                <tr>
                  <th className="px-4 py-2.5">วันเวลา</th>
                  <th className="px-4 py-2.5">ผู้ดำเนินการ</th>
                  <th className="px-4 py-2.5">Entity</th>
                  <th className="px-4 py-2.5">Action</th>
                  <th className="px-4 py-2.5">เหตุผล/หมายเหตุ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {logs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                      ยังไม่มีรายการ Audit Log
                    </td>
                  </tr>
                ) : (
                  logs.map((l) => (
                    <tr key={l.id}>
                      <td className="px-4 py-2.5 whitespace-nowrap">{formatTh(l.createdAt)}</td>
                      <td className="px-4 py-2.5">
                        <div className="font-medium">{l.actorName ?? "SYSTEM"}</div>
                        <div className="text-slate-500">{l.actorEmail ?? ""}</div>
                      </td>
                      <td className="px-4 py-2.5 font-mono">{l.entityType}</td>
                      <td className="px-4 py-2.5 font-semibold text-emerald-800">{l.action}</td>
                      <td className="px-4 py-2.5 text-slate-700">{l.reason ?? "-"}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </NavShell>
  );
}
