"use client";

import { useState } from "react";
import Link from "next/link";
import { STATUS_META, type RequestStatus } from "@/lib/domain-rules";

export interface RecentBookingItem {
  id: string;
  requestNo: string;
  requesterId: string;
  plateNumber: string;
  driverName: string;
  destination: string;
  requesterName: string;
  departureText: string;
  returnText: string;
  estimatedDistanceKm: string;
  status: RequestStatus;
  isEmergencyRetroactive: boolean;
  driverAccessToken: string | null;
  acknowledgedAt: boolean;
  departureOdometerKm: number | null;
  actualDistanceKm: number | null;
}

export function RecentBookingsList({
  bookings,
  currentUserId,
  canCreateRequest = true,
  defaultScope = "ALL",
}: {
  bookings: RecentBookingItem[];
  currentUserId: string;
  canCreateRequest?: boolean;
  defaultScope?: "ALL" | "MINE";
}) {
  const [scope, setScope] = useState<"ALL" | "MINE">(defaultScope);
  const [query, setQuery] = useState("");

  const myCount = bookings.filter((b) => b.requesterId === currentUserId).length;
  const q = query.trim().toLowerCase();

  const filtered = bookings.filter((b) => {
    if (scope === "MINE" && b.requesterId !== currentUserId) return false;
    if (!q) return true;
    return (
      b.requestNo.toLowerCase().includes(q) ||
      b.destination.toLowerCase().includes(q) ||
      b.plateNumber.toLowerCase().includes(q) ||
      b.requesterName.toLowerCase().includes(q) ||
      b.driverName.toLowerCase().includes(q)
    );
  });

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
      {/* Header + Filter Controls */}
      <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-sm font-semibold text-slate-800">รายการขอใช้รถล่าสุด</h2>
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setScope("ALL")}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                scope === "ALL"
                  ? "bg-emerald-700 text-white"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              ทั้งหมด ({bookings.length})
            </button>
            <button
              type="button"
              onClick={() => setScope("MINE")}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                scope === "MINE"
                  ? "bg-emerald-700 text-white"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              คำขอของฉัน ({myCount})
            </button>
          </div>
        </div>

        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="ค้นหาเลขที่, ปลายทาง, ทะเบียน..."
          className="w-full sm:w-64 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs focus:border-emerald-600 focus:outline-none"
        />
      </div>

      {/* Mobile Card List (Zero horizontal scroll) */}
      <div className="md:hidden divide-y divide-slate-100">
        {filtered.length === 0 ? (
          <div className="px-4 py-8 text-center text-sm text-slate-400">
            {scope === "MINE" ? "ยังไม่มีคำขอใช้รถของคุณ" : "ไม่พบรายการที่ค้นหา"}
          </div>
        ) : (
          filtered.map((r) => {
            const meta = STATUS_META[r.status];
            return (
              <div key={r.id} className="p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-mono text-xs font-medium text-slate-500">
                      {r.requestNo}
                    </div>
                    <div className="font-semibold text-sm text-slate-800 mt-0.5">
                      {r.destination}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 px-2 py-0.5 text-[11px] font-medium rounded-md border ${meta.badgeClass}`}
                  >
                    {meta.labelTh}
                  </span>
                </div>

                <div className="text-xs text-slate-600 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-slate-700">{r.plateNumber}</span>
                    <span className="text-slate-500 truncate">{r.driverName || "รอจัด พขร."}</span>
                  </div>
                  <div>
                    ไป: {r.departureText} — กลับ: {r.returnText}
                  </div>
                  <div className="text-slate-500">
                    ผู้ขอ: {r.requesterName} • {r.estimatedDistanceKm} กม.
                    {r.actualDistanceKm != null && ` (จริง ${r.actualDistanceKm} กม.)`}
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <Link
                      href={`/requests/${r.id}`}
                      className="text-xs font-medium text-emerald-700 hover:underline"
                    >
                      ดูรายละเอียด
                    </Link>
                    {canCreateRequest && (
                      <Link
                        href={`/requests/new?copyFrom=${r.id}`}
                        className="text-xs font-medium text-slate-600 hover:text-emerald-700 hover:underline"
                      >
                        จองซ้ำ
                      </Link>
                    )}
                  </div>
                  {r.driverAccessToken &&
                    ["APPROVED", "DRIVER_ACKNOWLEDGED", "IN_USE", "COMPLETED"].includes(
                      r.status
                    ) && (
                      <Link
                        href={`/driver-job/${r.driverAccessToken}`}
                        target="_blank"
                        className="px-2.5 py-1 rounded-md bg-teal-700 hover:bg-teal-800 text-white text-xs font-medium"
                      >
                        ใบงาน พขร.
                      </Link>
                    )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Desktop Table */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-slate-600 text-xs border-b border-slate-200">
            <tr>
              <th className="px-4 py-3 font-medium">เลขที่คำขอ</th>
              <th className="px-4 py-3 font-medium">รถ / พนักงานขับรถ</th>
              <th className="px-4 py-3 font-medium">วันเวลาเดินทาง</th>
              <th className="px-4 py-3 font-medium">ปลายทาง / ผู้ขอ</th>
              <th className="px-4 py-3 font-medium">สถานะ</th>
              <th className="px-4 py-3 font-medium text-right">จัดการ</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                  {scope === "MINE" ? "ยังไม่มีคำขอใช้รถของคุณ" : "ไม่พบรายการที่ค้นหา"}
                </td>
              </tr>
            ) : (
              filtered.map((r) => {
                const meta = STATUS_META[r.status];
                return (
                  <tr key={r.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-4 py-3 font-mono text-xs font-medium text-slate-800">
                      {r.requestNo}
                      {r.isEmergencyRetroactive && (
                        <div className="mt-1 inline-block px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 font-sans text-[10px] font-medium">
                          ฉุกเฉินย้อนหลัง
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-800">{r.plateNumber}</div>
                      <div className="text-xs text-slate-500">{r.driverName || "-"}</div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      <div>ไป: {r.departureText}</div>
                      <div>กลับ: {r.returnText}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-800 line-clamp-1">{r.destination}</div>
                      <div className="text-xs text-slate-500">
                        {r.requesterName} • {r.estimatedDistanceKm} กม.
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-block px-2 py-0.5 text-xs font-medium rounded-md border ${meta.badgeClass}`}
                      >
                        {meta.labelTh}
                      </span>
                      {r.actualDistanceKm != null ? (
                        <div className="text-[11px] text-slate-500 mt-1">
                          ระยะจริง {r.actualDistanceKm} กม.
                        </div>
                      ) : r.departureOdometerKm != null ? (
                        <div className="text-[11px] text-blue-700 mt-1">
                          ออกเดินทางแล้ว (ไมล์ {r.departureOdometerKm.toLocaleString()})
                        </div>
                      ) : r.acknowledgedAt ? (
                        <div className="text-[11px] text-teal-700 mt-1">
                          พขร. รับทราบแล้ว
                        </div>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                      <Link
                        href={`/requests/${r.id}`}
                        className="text-xs font-medium text-emerald-700 hover:underline"
                      >
                        ดูรายละเอียด
                      </Link>
                      {canCreateRequest && (
                        <Link
                          href={`/requests/new?copyFrom=${r.id}`}
                          className="text-xs font-medium text-slate-600 hover:text-emerald-700 hover:underline"
                        >
                          จองซ้ำ
                        </Link>
                      )}
                      {r.driverAccessToken &&
                        ["APPROVED", "DRIVER_ACKNOWLEDGED", "IN_USE", "COMPLETED"].includes(
                          r.status
                        ) && (
                          <Link
                            href={`/driver-job/${r.driverAccessToken}`}
                            target="_blank"
                            className="inline-block px-2.5 py-1 rounded-md bg-teal-700 hover:bg-teal-800 text-white text-xs font-medium transition-colors"
                          >
                            ใบงาน พขร.
                          </Link>
                        )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
