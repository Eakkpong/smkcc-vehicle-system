"use client";

import { useState } from "react";

export interface SettingsTabItem {
  id: string;
  label: string;
  content: React.ReactNode;
}

export function SettingsTabs({
  tabs,
  initialTabId,
}: {
  tabs: SettingsTabItem[];
  initialTabId?: string;
}) {
  const validInitial =
    initialTabId && tabs.some((t) => t.id === initialTabId)
      ? initialTabId
      : tabs[0]?.id ?? "";

  const [activeId, setActiveId] = useState<string>(validInitial);
  const current = tabs.find((t) => t.id === activeId) ?? tabs[0];

  if (tabs.length === 0) return null;

  return (
    <div className="space-y-5">
      {/* Sub-menu Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {tabs.map((tab) => {
          const active = tab.id === current?.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveId(tab.id)}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                active
                  ? "bg-emerald-700 text-white shadow-xs"
                  : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Active Tab Content */}
      <div>{current?.content}</div>
    </div>
  );
}
