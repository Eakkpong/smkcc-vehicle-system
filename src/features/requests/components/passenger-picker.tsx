"use client";

import { useState, useRef, useEffect } from "react";

export interface StaffOption {
  id: string;
  fullName: string;
  department: string | null;
}

export function PassengerPicker({
  initialPassengers,
  initialTotalCount,
  staffOptions,
  currentUserName,
  maxSeats,
}: {
  initialPassengers: string[];
  initialTotalCount?: number;
  staffOptions: StaffOption[];
  currentUserName?: string;
  maxSeats?: number;
}) {
  const [passengers, setPassengers] = useState<string[]>(initialPassengers);
  const initialExtra = Math.max(
    0,
    (initialTotalCount ?? initialPassengers.length) - initialPassengers.length
  );
  const [hasExtraUnnamed, setHasExtraUnnamed] = useState(initialExtra > 0);
  const [extraUnnamedCount, setExtraUnnamedCount] = useState(
    initialExtra > 0 ? initialExtra : 1
  );
  const [query, setQuery] = useState("");
  const [showDropdown, setShowDropdown] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setShowDropdown(false);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  const normalizedExisting = new Set(passengers.map((p) => p.trim().toLowerCase()));

  const filteredStaff = staffOptions.filter((s) => {
    if (normalizedExisting.has(s.fullName.trim().toLowerCase())) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      s.fullName.toLowerCase().includes(q) ||
      (s.department ?? "").toLowerCase().includes(q)
    );
  });

  function addPassenger(name: string) {
    const clean = name.trim();
    if (!clean) return;
    if (normalizedExisting.has(clean.toLowerCase())) {
      setQuery("");
      setShowDropdown(false);
      return;
    }
    setPassengers((prev) => [...prev, clean]);
    setQuery("");
    setShowDropdown(false);
  }

  function removePassenger(index: number) {
    setPassengers((prev) => prev.filter((_, i) => i !== index));
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      e.preventDefault();
      if (query.trim()) {
        addPassenger(query);
      }
    }
  }

  const extra = hasExtraUnnamed ? Math.max(1, extraUnnamedCount) : 0;
  const totalCount = passengers.length + extra;
  const exceedsSeats = maxSeats != null && totalCount > maxSeats;

  const canQuickAddSelf =
    Boolean(currentUserName) &&
    !normalizedExisting.has((currentUserName ?? "").trim().toLowerCase());

  return (
    <div
      ref={containerRef}
      className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-3"
    >
      <input
        type="hidden"
        name="passengerNames"
        value={JSON.stringify(passengers)}
      />
      <input type="hidden" name="passengerCount" value={totalCount} />

      {/* Header with auto-calculated badge */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="block text-sm font-medium text-slate-800">
          รายชื่อผู้โดยสาร
        </label>
        <span
          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${
            totalCount === 0
              ? "bg-slate-200 text-slate-700"
              : "bg-emerald-100 text-emerald-800"
          }`}
        >
          {totalCount === 0 ? "ไม่มีผู้โดยสาร (เฉพาะ พขร.)" : `รวม ${totalCount} คน`}
        </span>
      </div>

      {exceedsSeats && (
        <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
          ⚠️ จำนวนผู้โดยสาร ({totalCount} คน) เกินจำนวนที่นั่งของรถที่เลือก ({maxSeats} ที่นั่ง)
        </div>
      )}

      {/* Selected Passenger Chips */}
      {passengers.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {passengers.map((name, idx) => (
            <span
              key={`${name}-${idx}`}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-sm text-emerald-900"
            >
              <span className="text-xs text-emerald-600 font-medium">{idx + 1}.</span>
              <span>{name}</span>
              <button
                type="button"
                onClick={() => removePassenger(idx)}
                aria-label={`ลบ ${name}`}
                className="ml-0.5 text-emerald-600 hover:text-rose-600 font-bold leading-none cursor-pointer"
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Search / Add Input */}
      <div className="relative flex gap-2">
        <div className="relative flex-1">
          <input
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setShowDropdown(true);
            }}
            onFocus={() => setShowDropdown(true)}
            onKeyDown={handleKeyDown}
            placeholder="พิมพ์ชื่อบุคลากรเพื่อเลือก หรือพิมพ์ชื่อคนนอกแล้วกด Enter"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
          />

          {showDropdown && filteredStaff.length > 0 && (
            <div className="absolute z-20 mt-1 w-full max-h-48 overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-md divide-y divide-slate-100">
              {filteredStaff.slice(0, 12).map((staff) => (
                <button
                  key={staff.id}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    addPassenger(staff.fullName);
                  }}
                  className="w-full text-left px-3 py-2 text-sm hover:bg-emerald-50 flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span className="font-medium text-slate-800">{staff.fullName}</span>
                  {staff.department && (
                    <span className="text-xs text-slate-500 truncate">{staff.department}</span>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => addPassenger(query)}
          disabled={!query.trim()}
          className="px-3.5 py-2 rounded-lg border border-emerald-700 bg-white text-emerald-700 hover:bg-emerald-50 text-sm font-medium cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors shrink-0"
        >
          + เพิ่ม
        </button>
      </div>

      {/* Footer row: Quick add self + Optional unnamed passengers checkbox */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
          <input
            type="checkbox"
            checked={hasExtraUnnamed}
            onChange={(e) => setHasExtraUnnamed(e.target.checked)}
          />
          มีผู้ร่วมเดินทางอื่นที่ไม่ได้ระบุชื่อ (เช่น นักศึกษา)
        </label>

        {canQuickAddSelf && currentUserName && (
          <button
            type="button"
            onClick={() => addPassenger(currentUserName)}
            className="text-xs font-medium text-emerald-700 hover:text-emerald-800 hover:underline cursor-pointer"
          >
            + เพิ่มชื่อตัวเอง
          </button>
        )}
      </div>

      {hasExtraUnnamed && (
        <div className="flex items-center gap-2 text-xs text-slate-700 pt-1">
          <span>จำนวนผู้ร่วมเดินทางเพิ่มเติม:</span>
          <input
            type="number"
            min={1}
            max={20}
            value={extraUnnamedCount}
            onChange={(e) =>
              setExtraUnnamedCount(Math.max(1, Math.min(20, Number(e.target.value) || 1)))
            }
            className="w-20 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-sm text-center font-semibold"
          />
          <span>คน</span>
        </div>
      )}
    </div>
  );
}
