import { redirect } from "next/navigation";
import { desc } from "drizzle-orm";
import { db } from "@/db";
import { delegations, users, routeCatalog } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { NavShell } from "@/components/nav-shell";
import { DelegationManager } from "@/features/settings/components/delegation-manager";
import { StaffRoleTable } from "@/features/settings/components/staff-role-table";
import { RouteCatalogManager } from "@/features/settings/components/route-catalog-manager";

function fmt(d: Date): string {
  return new Intl.DateTimeFormat("th-TH", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Asia/Bangkok",
  }).format(d);
}

export default async function SettingsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== "FLEET_CONTROLLER" && user.role !== "APPROVER") {
    redirect("/");
  }

  const allUsers = await db.select().from(users);
  const userMap = new Map(allUsers.map((u) => [u.id, u.fullName]));

  const allDelegations = await db
    .select()
    .from(delegations)
    .orderBy(desc(delegations.createdAt));

  const allRoutes = await db
    .select()
    .from(routeCatalog)
    .orderBy(desc(routeCatalog.createdAt));

  const formattedDelegations = allDelegations.map((d) => ({
    id: d.id,
    delegatorName: userMap.get(d.delegatorId) ?? "-",
    delegateeName: userMap.get(d.delegateeId) ?? "-",
    approverLevel: d.approverLevel,
    orderReferenceNo: d.orderReferenceNo,
    effectiveFromText: fmt(d.effectiveFrom),
    expiresAtText: fmt(d.expiresAt),
    isActive: d.isActive,
  }));

  return (
    <NavShell user={user}>
      <div className="max-w-6xl mx-auto space-y-6">
        <h1 className="text-2xl font-bold text-slate-800">
          ตั้งค่าระบบ
        </h1>

        <DelegationManager
          staff={allUsers.map((u) => ({
            id: u.id,
            fullName: u.fullName,
            email: u.email,
            role: u.role,
          }))}
          delegations={formattedDelegations}
        />

        {user.role === "FLEET_CONTROLLER" && <RouteCatalogManager routes={allRoutes} />}

        {user.role === "FLEET_CONTROLLER" && (
          <StaffRoleTable staff={allUsers} currentUserId={user.id} />
        )}
      </div>
    </NavShell>
  );
}
