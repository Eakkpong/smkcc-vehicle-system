import { notFound, redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { vehicleRequests, vehicles } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { NavShell } from "@/components/nav-shell";
import { EditRequestForm } from "@/features/requests/components/edit-request-form";

export default async function EditRequestPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const { id } = await params;
  const [reqRow] = await db
    .select()
    .from(vehicleRequests)
    .where(eq(vehicleRequests.id, id))
    .limit(1);

  if (!reqRow) notFound();
  if (
    reqRow.status !== "RETURNED_FOR_REVISION" ||
    (reqRow.requesterId !== user.id && user.role !== "FLEET_CONTROLLER")
  ) {
    redirect(`/requests/${id}`);
  }

  const fleetVehicles = await db.select().from(vehicles);

  return (
    <NavShell user={user}>
      <div className="max-w-3xl mx-auto">
        <h1 className="text-2xl font-bold text-slate-900">
          แก้ไขคำขอใช้รถตามหมายเหตุ ({reqRow.requestNo})
        </h1>
        {reqRow.revisionComment && (
          <div className="mt-3 mb-5 p-4 rounded-xl bg-orange-50 border-2 border-orange-300 text-sm text-orange-950">
            <strong>หมายเหตุจากผู้ควบคุมยานพาหนะ:</strong> {reqRow.revisionComment}
          </div>
        )}

        <EditRequestForm
          requestId={reqRow.id}
          vehicles={fleetVehicles}
          initial={{
            vehicleId: reqRow.vehicleId,
            destination: reqRow.destination,
            purpose: reqRow.purpose,
            passengerCount: reqRow.passengerCount,
            estimatedDistanceKm: reqRow.estimatedDistanceKm,
            departureAt: reqRow.departureAt,
            returnAt: reqRow.returnAt,
            overnightParking: reqRow.overnightParking,
            overnightLocation: reqRow.overnightLocation ?? "",
          }}
        />
      </div>
    </NavShell>
  );
}
