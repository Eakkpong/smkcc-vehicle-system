"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

export interface NavItem {
  href: string;
  label: string;
}

export function NavHeader({
  navItems,
  userName,
  roleLabel,
}: {
  navItems: NavItem[];
  userName: string;
  roleLabel: string;
}) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);

  const isActive = (href: string) => {
    if (href === "/") return pathname === "/";
    if (href === "/requests") {
      return (
        pathname === "/requests" ||
        (pathname.startsWith("/requests/") && !pathname.startsWith("/requests/new"))
      );
    }
    return pathname.startsWith(href);
  };

  return (
    <header className="sticky top-0 z-30 shadow-xs print:hidden">
      {/* Top Brand & User Bar */}
      <div className="bg-emerald-900 text-white">
        <div className="max-w-7xl mx-auto px-4 h-14 flex items-center justify-between gap-3">
          {/* Brand */}
          <Link
            href="/"
            className="flex items-center gap-2.5 font-semibold text-base tracking-tight shrink-0"
          >
            <img
              src="/images/smkcc-logo.jpg"
              alt="วิทยาลัยชุมชนสมุทรสาคร"
              className="w-8 h-8 rounded-full bg-white object-contain p-0.5 shadow-xs"
            />
            <span className="truncate">ระบบขอใช้รถราชการ</span>
            <span className="hidden sm:inline text-xs font-normal text-emerald-200 border-l border-emerald-700 pl-2.5">
              วิทยาลัยชุมชนสมุทรสาคร
            </span>
          </Link>

          {/* Desktop User & Logout */}
          <div className="hidden lg:flex items-center gap-3 text-xs shrink-0">
            <div className="text-right leading-tight">
              <div className="font-medium text-white">{userName}</div>
              <div className="text-emerald-200">{roleLabel}</div>
            </div>
            <form action="/api/auth/logout" method="POST">
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg bg-emerald-950/70 hover:bg-emerald-800 text-emerald-100 transition-colors cursor-pointer"
              >
                ออกจากระบบ
              </button>
            </form>
          </div>

          {/* Mobile / Tablet Menu Button */}
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-label="เปิดเมนูนำทาง"
            aria-expanded={menuOpen}
            className="lg:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg hover:bg-emerald-800 active:bg-emerald-950 transition-colors cursor-pointer"
          >
            {menuOpen ? (
              <svg className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            ) : (
              <svg className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            )}
          </button>
        </div>
      </div>

      {/* Desktop Sub-Navigation Bar (Full width, zero scrollbar) */}
      <div className="hidden lg:block bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4">
          <nav className="flex flex-wrap items-center gap-1">
            {navItems.map((item) => {
              const active = isActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`px-3.5 py-2.5 text-sm border-b-2 transition-colors whitespace-nowrap ${
                    active
                      ? "border-emerald-700 text-emerald-800 font-semibold"
                      : "border-transparent text-slate-600 hover:text-emerald-700 hover:border-slate-300"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>
      </div>

      {/* Mobile / Tablet Dropdown Menu */}
      {menuOpen && (
        <div className="lg:hidden border-t border-emerald-800 bg-emerald-900 text-white px-4 py-3 space-y-3 shadow-lg">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-emerald-800/80">
            <div className="min-w-0">
              <div className="text-sm font-medium text-white truncate">{userName}</div>
              <div className="text-xs text-emerald-200">{roleLabel}</div>
            </div>
            <form action="/api/auth/logout" method="POST">
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg bg-emerald-950/80 hover:bg-emerald-800 text-xs text-emerald-100 cursor-pointer shrink-0"
              >
                ออกจากระบบ
              </button>
            </form>
          </div>

          <nav className="grid grid-cols-1 gap-1">
            {navItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMenuOpen(false)}
                className={`px-3 py-2.5 rounded-lg text-sm transition-colors ${
                  isActive(item.href)
                    ? "bg-emerald-800 text-white font-medium"
                    : "text-emerald-100 hover:bg-emerald-800/60"
                }`}
              >
                {item.label}
              </Link>
            ))}
          </nav>
        </div>
      )}
    </header>
  );
}
