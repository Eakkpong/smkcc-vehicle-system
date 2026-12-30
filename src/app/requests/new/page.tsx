import { redirect } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { vehicles, routeCatalog, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { NavShell } from "@/components/nav-shell";
import { RequestForm } from "@/features/requests/components/request-form";

export default async function NewRequestPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role === "AUDITOR_EXEC") redirect("/");

  const [fleetVehicles, routes, activeStaff] = await Promise.all([
    db.select().from(vehicles),
    db.select().from(routeCatalog).where(eq(routeCatalog.isActive, true)),
    db
      .select({
        id: users.id,
        fullName: users.fullName,
        department: users.department,
      })
      .from(users)
      .where(eq(users.isActive, true))
      .orderBy(asc(users.fullName)),
  ]);

  return (
    <NavShell user={user}>
      <div className="max-w-3xl mx-auto">
        <h1 className="text-2xl font-bold text-slate-800 mb-5">
          ขอใช้รถราชการ
        </h1>

        <RequestForm
          vehicles={fleetVehicles}
          routes={routes}
          staffOptions={activeStaff}
          currentUserName={user.fullName}
          isController={user.role === "FLEET_CONTROLLER"}
        />
      </div>
    </NavShell>
  );
}
