import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { vehicles, routeCatalog } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { NavShell } from "@/components/nav-shell";
import { RequestForm } from "@/features/requests/components/request-form";

export default async function NewRequestPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role === "AUDITOR_EXEC") redirect("/");

  const fleetVehicles = await db.select().from(vehicles);
  const routes = await db
    .select()
    .from(routeCatalog)
    .where(eq(routeCatalog.isActive, true));

  return (
    <NavShell user={user}>
      <div className="max-w-3xl mx-auto">
        <h1 className="text-2xl font-bold text-slate-900 mb-1">
          ยื่นคำขอใช้รถราชการ (แบบ 3)
        </h1>
        <p className="text-sm text-slate-600 mb-6">
          คำขอจะเข้าสู่ลำดับการตรวจสอบ: ผู้ควบคุมยานพาหนะ → หัวหน้างาน/รอง ผอ. → ผู้อำนวยการ ก่อนออกเดินทาง
        </p>

        <RequestForm
          vehicles={fleetVehicles}
          routes={routes}
          isController={user.role === "FLEET_CONTROLLER"}
        />
      </div>
    </NavShell>
  );
}
