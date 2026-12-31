"use client";

import { useState } from "react";
import Link from "next/link";
import { STATUS_META, type RequestStatus } from "@/lib/domain-rules";

export interface CalendarBookingItem {
  id: string;
  requestNo: string;
  plateNumber: string;
  vehicleType: string;
  destination: string;
  requesterName: string;
  departureAtIso: string;
  returnAtIso: string;
  status: RequestStatus;
  isEmergencyRetroactive: boolean;
}

const WEEKDAYS_TH = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."];

function toBangkokDateKey(iso: string): string {
  const d = new Date(iso);
  const bkk = new Date(d.getTime() + 7 * 60 * 60 * 1000);
  const y = bkk.getUTCFullYear();
  const m = String(bkk.getUTCMonth() + 1).padStart(2, "0");
  const day = String(bkk.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function formatTimeBkk(iso: string): string {
  return new Intl.DateTimeFormat("th-TH", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Bangkok",
  }).format(new Date(iso));
}

function formatThaiDateKey(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  if (!y || !m || !d) return dateKey;
  return new Intl.DateTimeFormat("th-TH", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(y, m - 1, d));
}

function getDotColor(item: CalendarBookingItem): string {
  if (item.isEmergencyRetroactive) return "bg-rose-500";
  switch (item.status) {
    case "PENDING_CONTROLLER":
    case "PENDING_SUPERVISOR":
    case "PENDING_DIRECTOR":
    case "RETURNED_FOR_REVISION":
      return "bg-amber-400";
    case "APPROVED":
    case "DRIVER_ACKNOWLEDGED":
      return "bg-emerald-500";
    case "IN_USE":
      return "bg-blue-500";
    case "COMPLETED":
      return "bg-indigo-400";
    default:
      return "bg-slate-300";
  }
}

export function MonthlyCalendarBoard({
  bookings,
  canCreateRequest = true,
}: {
  bookings: CalendarBookingItem[];
  canCreateRequest?: boolean;
}) {
  const now = new Date();
  const todayKey = toBangkokDateKey(now.toISOString());
  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth()); // 0-indexed
  const [selectedDateKey, setSelectedDateKey] = useState<string>(todayKey);
  const [open, setOpen] = useState(true);

  const firstDayOfMonth = new Date(viewYear, viewMonth, 1);
  const startWeekday = firstDayOfMonth.getDay(); // 0=Sun
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

  const thaiMonthLabel = new Intl.DateTimeFormat("th-TH", {
    month: "long",
    year: "numeric",
  }).format(firstDayOfMonth);

  function prevMonth() {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  }

  function nextMonth() {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  }

  function goToday() {
    const today = new Date();
    setViewYear(today.getFullYear());
    setViewMonth(today.getMonth());
    setSelectedDateKey(toBangkokDateKey(today.toISOString()));
  }

  // Map bookings onto every day they span
  const byDay = new Map<string, CalendarBookingItem[]>();
  for (const item of bookings) {
    const startKey = toBangkokDateKey(item.departureAtIso);
    const endKey = toBangkokDateKey(item.returnAtIso);
    const cur = new Date(`${startKey}T00:00:00Z`);
    const end = new Date(`${endKey}T00:00:00Z`);

    let guard = 0;
    while (cur <= end && guard < 31) {
      const k = cur.toISOString().slice(0, 10);
      const list = byDay.get(k) ?? [];
      list.push(item);
      byDay.set(k, list);
      cur.setUTCDate(cur.getUTCDate() + 1);
      guard++;
    }
  }

  const cells: (number | null)[] = [
    ...Array.from({ length: startWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  while (cells.length % 7 !== 0) {
    cells.push(null);
  }

  const selectedItems = byDay.get(selectedDateKey) ?? [];

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-xs mb-6 overflow-hidden">
      <div className="px-4 py-3 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <h2 className="font-semibold text-sm text-slate-800">
            {thaiMonthLabel}
          </h2>
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            className="text-xs text-slate-500 hover:text-emerald-700 cursor-pointer"
          >
            {open ? "ซ่อน" : "แสดงปฏิทิน"}
          </button>
        </div>

        {open && (
          <div className="flex items-center gap-1.5 text-xs">
            <button
              type="button"
              onClick={prevMonth}
              className="px-2.5 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 cursor-pointer"
            >
              ‹ ก่อนหน้า
            </button>
            <button
              type="button"
              onClick={goToday}
              className="px-2.5 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 cursor-pointer"
            >
              วันนี้
            </button>
            <button
              type="button"
              onClick={nextMonth}
              className="px-2.5 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 cursor-pointer"
            >
              ถัดไป ›
            </button>
          </div>
        )}
      </div>

      {open && (
        <>
          {/* Mobile Compact Calendar (Fits 100% width, zero horizontal scroll) */}
          <div className="md:hidden">
            <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-500">
              {WEEKDAYS_TH.map((day) => (
                <div key={day} className="py-2 text-center">
                  {day}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 p-1.5 gap-y-1">
              {cells.map((dayNum, idx) => {
                if (dayNum == null) {
                  return <div key={idx} className="h-11" />;
                }
                const dateKey = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}-${String(dayNum).padStart(2, "0")}`;
                const items = byDay.get(dateKey) ?? [];
                const isToday = dateKey === todayKey;
                const isSelected = dateKey === selectedDateKey;

                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setSelectedDateKey(dateKey)}
                    className={`h-11 flex flex-col items-center justify-center rounded-lg transition-colors cursor-pointer ${
                      isSelected
                        ? "bg-emerald-50 ring-1 ring-emerald-600"
                        : "hover:bg-slate-50"
                    }`}
                  >
                    <span
                      className={`w-6 h-6 flex items-center justify-center rounded-full text-xs font-medium ${
                        isToday
                          ? "bg-emerald-700 text-white"
                          : isSelected
                            ? "text-emerald-800 font-semibold"
                            : "text-slate-700"
                      }`}
                    >
                      {dayNum}
                    </span>
                    <div className="flex items-center justify-center gap-0.5 mt-0.5 h-2">
                      {items.slice(0, 3).map((b) => (
                        <span
                          key={b.id}
                          className={`w-1.5 h-1.5 rounded-full ${getDotColor(b)}`}
                        />
                      ))}
                      {items.length > 3 && (
                        <span className="text-[9px] text-slate-400 leading-none">+</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Selected Day Details Panel on Mobile */}
            <div className="border-t border-slate-200 bg-slate-50/60 px-3.5 py-3">
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="text-xs font-semibold text-slate-600">
                  คิวรถวันที่ {formatThaiDateKey(selectedDateKey)}
                </div>
                {canCreateRequest && (
                  <Link
                    href={`/requests/new?date=${selectedDateKey}`}
                    className="px-2.5 py-1 rounded-md bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-medium shrink-0"
                  >
                    + ขอใช้รถวันนี้
                  </Link>
                )}
              </div>
              {selectedItems.length === 0 ? (
                <div className="text-xs text-slate-400 py-1">ไม่มีรายการจองรถในวันนี้</div>
              ) : (
                <div className="space-y-2">
                  {selectedItems.map((b) => {
                    const meta = STATUS_META[b.status];
                    return (
                      <Link
                        key={b.id}
                        href={`/requests/${b.id}`}
                        className="block rounded-lg border border-slate-200 bg-white p-2.5 hover:border-emerald-300 transition-colors"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-800">
                            {b.vehicleType === "VAN" ? "รถตู้" : "รถกระบะ"} • {formatTimeBkk(b.departureAtIso)} น.
                          </span>
                          <span
                            className={`px-2 py-0.5 text-[10px] font-medium rounded border ${meta.badgeClass}`}
                          >
                            {meta.labelTh}
                          </span>
                        </div>
                        <div className="text-sm font-medium text-slate-800 mt-1 line-clamp-1">
                          {b.destination}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {b.plateNumber} • {b.requesterName}
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Desktop Full 7-Column Calendar Grid */}
          <div className="hidden md:block">
            <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
              {WEEKDAYS_TH.map((day) => (
                <div
                  key={day}
                  className="px-2 py-2 text-center border-r last:border-r-0 border-slate-200"
                >
                  {day}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7">
              {cells.map((dayNum, idx) => {
                const dateKey =
                  dayNum != null
                    ? `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}-${String(dayNum).padStart(2, "0")}`
                    : null;
                const items = dateKey ? (byDay.get(dateKey) ?? []) : [];
                const isToday = dateKey === todayKey;

                return (
                  <div
                    key={idx}
                    className={`min-h-[96px] p-1.5 border-r border-b border-slate-100 last:border-r-0 ${
                      dayNum == null ? "bg-slate-50/50" : "bg-white"
                    }`}
                  >
                    {dayNum != null && (
                      <>
                        <div className="flex justify-between items-center mb-1 group">
                          <span
                            className={`text-xs font-medium px-1.5 py-0.5 rounded-full ${
                              isToday
                                ? "bg-emerald-700 text-white"
                                : "text-slate-600"
                            }`}
                          >
                            {dayNum}
                          </span>
                          {canCreateRequest && dateKey && (
                            <Link
                              href={`/requests/new?date=${dateKey}`}
                              title="ขอใช้รถวันที่นี้"
                              className="w-5 h-5 flex items-center justify-center rounded text-slate-400 hover:bg-emerald-50 hover:text-emerald-700 text-xs font-bold transition-colors"
                            >
                              +
                            </Link>
                          )}
                        </div>
                        <div className="space-y-1">
                          {items.map((b) => {
                            const meta = STATUS_META[b.status];
                            const pillStyle = b.isEmergencyRetroactive
                              ? "bg-rose-100 text-rose-900 border-l-4 border-rose-600"
                              : meta.calendarClass;
                            return (
                              <Link
                                key={`${dateKey}-${b.id}`}
                                href={`/requests/${b.id}`}
                                title={`${b.requestNo} | ${b.plateNumber} | ${b.destination}`}
                                className={`block px-1.5 py-1 rounded text-[11px] leading-snug hover:opacity-85 transition-opacity ${pillStyle}`}
                              >
                                <div className="font-medium truncate">
                                  {b.vehicleType === "VAN" ? "ตู้" : "กระบะ"}{" "}
                                  {formatTimeBkk(b.departureAtIso)} {b.destination}
                                </div>
                              </Link>
                            );
                          })}
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
