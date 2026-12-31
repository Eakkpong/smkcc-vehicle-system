import { redirect } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { vehicles, routeCatalog, users, vehicleRequests } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { NavShell } from "@/components/nav-shell";
import {
  RequestForm,
  type RequestFormInitialValues,
} from "@/features/requests/components/request-form";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function NewRequestPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string; copyFrom?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role === "AUDITOR_EXEC") redirect("/");

  const params = await searchParams;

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

  const initialValues: RequestFormInitialValues = {};

  if (params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date)) {
    initialValues.departureAt = `${params.date}T08:30`;
    initialValues.returnAt = `${params.date}T16:30`;
  }

  if (params.copyFrom && UUID_REGEX.test(params.copyFrom)) {
    const [source] = await db
      .select()
      .from(vehicleRequests)
      .where(eq(vehicleRequests.id, params.copyFrom))
      .limit(1);

    if (source) {
      initialValues.vehicleId = source.vehicleId;
      initialValues.routeCatalogId = source.routeCatalogId ?? "";
      initialValues.destination = source.destination;
      initialValues.estimatedDistanceKm = source.estimatedDistanceKm;
      initialValues.purpose = source.purpose;
      initialValues.passengerCount = source.passengerCount;
      initialValues.passengerNames = Array.isArray(source.passengerNames)
        ? source.passengerNames
        : [];
      initialValues.overnightParking = source.overnightParking;
      initialValues.overnightLocation = source.overnightLocation ?? "";
      initialValues.copiedFromNo = source.requestNo;
    }
  }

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
          initialValues={initialValues}
        />
      </div>
    </NavShell>
  );
}
