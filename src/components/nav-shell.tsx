import Link from "next/link";
import type { User } from "@/db/schema";

const ROLE_LABELS: Record<User["role"], string> = {
  REQUESTER: "ผู้ขอใช้รถ",
  DRIVER: "พนักงานขับรถ",
  FLEET_CONTROLLER: "ผู้ควบคุมยานพาหนะ",
  APPROVER: "ผู้อนุมัติ",
  AUDITOR_EXEC: "ผู้ตรวจสอบ/ผู้บริหาร (Read-only)",
};

export function NavShell({
  user,
  children,
}: {
  user: User;
  children: React.ReactNode;
}) {
  const navItems: { href: string; label: string; show: boolean }[] = [
    { href: "/", label: "ปฏิทินและภาพรวม", show: true },
    {
      href: "/requests/new",
      label: "ขอใช้รถ",
      show: user.role !== "AUDITOR_EXEC",
    },
    {
      href: "/approvals",
      label: "คิวอนุมัติ",
      show: user.role === "FLEET_CONTROLLER" || user.role === "APPROVER",
    },
    {
      href: "/fleet",
      label: "รถ 2 คัน (แบบ 1/2)",
      show:
        user.role === "FLEET_CONTROLLER" ||
        user.role === "APPROVER" ||
        user.role === "AUDITOR_EXEC",
    },
    {
      href: "/incidents",
      label: "อุบัติเหตุ (แบบ 5)",
      show: true,
    },
    {
      href: "/maintenance",
      label: "ซ่อมบำรุง (แบบ 6)",
      show:
        user.role === "FLEET_CONTROLLER" ||
        user.role === "APPROVER" ||
        user.role === "AUDITOR_EXEC",
    },
    {
      href: "/fuel",
      label: "ค่าน้ำมัน (ตรวจสอบ)",
      show: true,
    },
    {
      href: "/reports/annex-4",
      label: "สมุดใช้รถ (แบบ 4)",
      show:
        user.role === "FLEET_CONTROLLER" ||
        user.role === "APPROVER" ||
        user.role === "AUDITOR_EXEC",
    },
    {
      href: "/audit",
      label: "Audit & Export",
      show:
        user.role === "AUDITOR_EXEC" ||
        user.role === "FLEET_CONTROLLER" ||
        user.role === "APPROVER",
    },
    {
      href: "/settings",
      label: "ตั้งค่า / รักษาราชการ",
      show: user.role === "FLEET_CONTROLLER" || user.role === "APPROVER",
    },
  ];

  return (
    <div className="min-h-screen flex flex-col">
      <header className="bg-emerald-900 text-white shadow-sm">
        <div className="max-w-7xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link href="/" className="font-bold text-lg tracking-tight">
              SMKCC Fleet Control
            </Link>
            <span className="hidden sm:inline text-xs bg-emerald-800 px-2 py-0.5 rounded-full text-emerald-100">
              วิทยาลัยชุมชนสมุทรสาคร
            </span>
          </div>

          <nav className="flex flex-wrap items-center gap-2 text-sm">
            {navItems
              .filter((item) => item.show)
              .map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="px-3 py-1.5 rounded-md hover:bg-emerald-800 transition-colors"
                >
                  {item.label}
                </Link>
              ))}
          </nav>

          <div className="flex items-center gap-3 text-xs">
            <div className="text-right">
              <div className="font-medium text-white">{user.fullName}</div>
              <div className="text-emerald-200">
                {ROLE_LABELS[user.role]}
                {user.approverLevel ? ` (${user.approverLevel})` : ""}
              </div>
            </div>
            <form action="/api/auth/logout" method="POST">
              <button
                type="submit"
                className="px-2.5 py-1.5 rounded bg-emerald-950 hover:bg-emerald-800 text-emerald-100 cursor-pointer"
              >
                ออกจากระบบ
              </button>
            </form>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 py-6">{children}</main>

      <footer className="border-t border-slate-200 bg-white text-xs text-slate-500 py-3">
        <div className="max-w-7xl mx-auto px-4 flex flex-wrap justify-between gap-2">
          <span>ระบบขอใช้รถราชการและควบคุมยานพาหนะ — วิทยาลัยชุมชนสมุทรสาคร (Strict 2-Vehicle Fleet)</span>
          <span>Append-only Audit Trail • Single Source of Truth PDF + SHA-256</span>
        </div>
      </footer>
    </div>
  );
}
