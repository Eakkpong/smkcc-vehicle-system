import type { User } from "@/db/schema";
import { NavHeader } from "@/components/nav-header";
import { SiteFooter } from "@/components/site-footer";

const ROLE_LABELS: Record<User["role"], string> = {
  REQUESTER: "ผู้ขอใช้รถ",
  DRIVER: "พนักงานขับรถ",
  FLEET_CONTROLLER: "ผู้ควบคุมยานพาหนะ",
  APPROVER: "ผู้อนุมัติ",
  AUDITOR_EXEC: "ผู้ตรวจสอบ / ผู้บริหาร",
};

const APPROVER_LEVEL_LABELS: Record<string, string> = {
  SUPERVISOR_DEPUTY: "รอง ผอ.",
  DIRECTOR: "ผู้อำนวยการ",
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
      label: "ทะเบียนรถ",
      show:
        user.role === "FLEET_CONTROLLER" ||
        user.role === "APPROVER" ||
        user.role === "AUDITOR_EXEC",
    },
    {
      href: "/incidents",
      label: "อุบัติเหตุ",
      show:
        user.role === "FLEET_CONTROLLER" ||
        user.role === "APPROVER" ||
        user.role === "AUDITOR_EXEC",
    },
    {
      href: "/maintenance",
      label: "ซ่อมบำรุง",
      show:
        user.role === "FLEET_CONTROLLER" ||
        user.role === "APPROVER" ||
        user.role === "AUDITOR_EXEC",
    },
    {
      href: "/fuel",
      label: "ค่าน้ำมัน",
      show:
        user.role === "FLEET_CONTROLLER" ||
        user.role === "APPROVER" ||
        user.role === "AUDITOR_EXEC",
    },
    {
      href: "/reports/annex-4",
      label: "สมุดใช้รถ",
      show:
        user.role === "FLEET_CONTROLLER" ||
        user.role === "APPROVER" ||
        user.role === "AUDITOR_EXEC",
    },
    {
      href: "/audit",
      label: "ประวัติและส่งออก",
      show:
        user.role === "AUDITOR_EXEC" ||
        user.role === "FLEET_CONTROLLER" ||
        user.role === "APPROVER",
    },
    {
      href: "/settings",
      label: "ตั้งค่า",
      show: user.role === "FLEET_CONTROLLER" || user.role === "APPROVER",
    },
  ];

  const visibleNavItems = navItems
    .filter((item) => item.show)
    .map(({ href, label }) => ({ href, label }));

  const roleLabel = `${ROLE_LABELS[user.role]}${
    user.approverLevel
      ? ` (${APPROVER_LEVEL_LABELS[user.approverLevel] ?? user.approverLevel})`
      : ""
  }`;

  return (
    <div className="min-h-screen flex flex-col">
      <NavHeader
        navItems={visibleNavItems}
        userName={user.fullName}
        roleLabel={roleLabel}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 py-5 sm:py-6">
        {children}
      </main>

      <SiteFooter />
    </div>
  );
}
