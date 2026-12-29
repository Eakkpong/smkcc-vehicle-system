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

export function MonthlyCalendarBoard({
  bookings,
}: {
  bookings: CalendarBookingItem[];
}) {
  const now = new Date();
  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth()); // 0-indexed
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

  const todayKey = toBangkokDateKey(now.toISOString());

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-xs mb-6 overflow-hidden">
      <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="font-bold text-sm text-slate-900">
            📅 ปฏิทินการใช้รถรายเดือน — {thaiMonthLabel}
          </h2>
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            className="text-xs text-emerald-700 hover:underline font-semibold cursor-pointer"
          >
            {open ? "ซ่อนปฏิทิน" : "แสดงปฏิทิน"}
          </button>
        </div>

        {open && (
          <div className="flex items-center gap-1.5 text-xs">
            <button
              type="button"
              onClick={prevMonth}
              className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 cursor-pointer"
            >
              ◀ เดือนก่อน
            </button>
            <button
              type="button"
              onClick={goToday}
              className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 cursor-pointer"
            >
              วันนี้
            </button>
            <button
              type="button"
              onClick={nextMonth}
              className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 cursor-pointer"
            >
              เดือนถัดไป ▶
            </button>
          </div>
        )}
      </div>

      {open && (
        <div className="overflow-x-auto">
          <div className="min-w-[720px] grid grid-cols-7 border-b border-slate-200 bg-slate-100 text-xs font-semibold text-slate-700">
            {WEEKDAYS_TH.map((day) => (
              <div key={day} className="px-2 py-2 text-center border-r last:border-r-0 border-slate-200">
                {day}
              </div>
            ))}
          </div>

          <div className="min-w-[720px] grid grid-cols-7">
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
                  className={`min-h-[96px] p-1.5 border-r border-b border-slate-200 last:border-r-0 ${
                    dayNum == null ? "bg-slate-50/70" : "bg-white"
                  }`}
                >
                  {dayNum != null && (
                    <>
                      <div className="flex justify-between items-center mb-1">
                        <span
                          className={`text-xs font-semibold px-1.5 py-0.5 rounded-full ${
                            isToday
                              ? "bg-emerald-700 text-white"
                              : "text-slate-600"
                          }`}
                        >
                          {dayNum}
                        </span>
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
                              className={`block px-1.5 py-1 rounded text-[10px] leading-tight hover:opacity-85 transition-opacity ${pillStyle}`}
                            >
                              <div className="font-bold truncate">
                                {b.vehicleType === "VAN" ? "[ตู้]" : "[กระบะ]"}{" "}
                                {formatTimeBkk(b.departureAtIso)} {b.destination}
                              </div>
                              <div className="truncate opacity-80">{b.requestNo}</div>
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
      )}
    </div>
  );
}
