import { redirect } from "next/navigation";
import { and, asc, desc, eq, gte, inArray, lte } from "drizzle-orm";
import { db } from "@/db";
import {
  vehicleRequests,
  vehicles,
  users,
  delegations,
  approvalEvents,
} from "@/db/schema";
import { getCurrentUser, isDevAuthEnabled, verifyStepUpForUser } from "@/lib/auth";
import { NavShell } from "@/components/nav-shell";
import { ApprovalCard } from "@/features/approvals/components/approval-card";

function formatTh(d: Date): string {
  return new Intl.DateTimeFormat("th-TH", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Asia/Bangkok",
  }).format(d);
}

export default async function ApprovalsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const now = new Date();
  const activeDelegations = await db
    .select()
    .from(delegations)
    .where(
      and(
        eq(delegations.delegateeId, user.id),
        eq(delegations.isActive, true),
        lte(delegations.effectiveFrom, now),
        gte(delegations.expiresAt, now)
      )
    );

  const targetStatuses: ("PENDING_CONTROLLER" | "PENDING_SUPERVISOR" | "PENDING_DIRECTOR")[] = [];
  if (user.role === "FLEET_CONTROLLER") targetStatuses.push("PENDING_CONTROLLER");
  if (
    (user.role === "APPROVER" && user.approverLevel === "SUPERVISOR_DEPUTY") ||
    activeDelegations.some((d) => d.approverLevel === "SUPERVISOR_DEPUTY")
  ) {
    targetStatuses.push("PENDING_SUPERVISOR");
  }
  if (
    (user.role === "APPROVER" && user.approverLevel === "DIRECTOR") ||
    activeDelegations.some((d) => d.approverLevel === "DIRECTOR")
  ) {
    targetStatuses.push("PENDING_DIRECTOR");
  }

  if (targetStatuses.length === 0) {
    redirect("/");
  }

  const queue = await db
    .select({
      id: vehicleRequests.id,
      requestNo: vehicleRequests.requestNo,
      vehicleId: vehicleRequests.vehicleId,
      plateNumber: vehicles.plateNumber,
      driverName: vehicleRequests.driverName,
      destination: vehicleRequests.destination,
      purpose: vehicleRequests.purpose,
      requesterName: users.fullName,
      departureAt: vehicleRequests.departureAt,
      returnAt: vehicleRequests.returnAt,
      estimatedDistanceKm: vehicleRequests.estimatedDistanceKm,
      passengerCount: vehicleRequests.passengerCount,
      passengerNames: vehicleRequests.passengerNames,
      status: vehicleRequests.status,
    })
    .from(vehicleRequests)
    .leftJoin(vehicles, eq(vehicleRequests.vehicleId, vehicles.id))
    .leftJoin(users, eq(vehicleRequests.requesterId, users.id))
    .where(inArray(vehicleRequests.status, targetStatuses))
    .orderBy(desc(vehicleRequests.createdAt));

  const queueIds = queue.map((q) => q.id);
  const priorEvents =
    queueIds.length > 0
      ? await db
          .select({
            requestId: approvalEvents.requestId,
            step: approvalEvents.step,
            action: approvalEvents.action,
            comment: approvalEvents.comment,
            createdAt: approvalEvents.createdAt,
            actorName: users.fullName,
          })
          .from(approvalEvents)
          .leftJoin(users, eq(approvalEvents.actorId, users.id))
          .where(inArray(approvalEvents.requestId, queueIds))
          .orderBy(asc(approvalEvents.createdAt))
      : [];

  const eventsByRequest = new Map<
    string,
    { step: string; actorName: string; comment: string | null; timeText: string }[]
  >();
  for (const ev of priorEvents) {
    if (ev.action !== "APPROVE") continue;
    const list = eventsByRequest.get(ev.requestId) ?? [];
    list.push({
      step: ev.step,
      actorName: ev.actorName ?? "-",
      comment: ev.comment,
      timeText: formatTh(ev.createdAt),
    });
    eventsByRequest.set(ev.requestId, list);
  }

  const [drivers, fleetVehicles] = await Promise.all([
    db
      .select({ id: users.id, fullName: users.fullName })
      .from(users)
      .where(eq(users.role, "DRIVER")),
    db
      .select({
        id: vehicles.id,
        plateNumber: vehicles.plateNumber,
        vehicleType: vehicles.vehicleType,
        seatCapacity: vehicles.seatCapacity,
      })
      .from(vehicles),
  ]);

  const stepUp = await verifyStepUpForUser(user.id);
  const allowDevPinStepUp = isDevAuthEnabled();

  return (
    <NavShell user={user}>
      <div className="max-w-4xl mx-auto">
        <h1 className="text-2xl font-bold text-slate-800 mb-5">คิวอนุมัติคำขอใช้รถ</h1>
        {activeDelegations.length > 0 && (
          <div className="mb-4 p-3 rounded-lg bg-indigo-50 border border-indigo-200 text-xs text-indigo-900">
            <strong>รักษาราชการแทน:</strong>{" "}
            {activeDelegations
              .map(
                (d) =>
                  `${d.approverLevel === "DIRECTOR" ? "ผู้อำนวยการ" : "รอง ผอ."} (คำสั่ง ${d.orderReferenceNo})`
              )
              .join(", ")}
          </div>
        )}

        {queue.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-slate-500 text-sm">
            ไม่มีคำขอค้างอนุมัติในขั้นตอนของคุณ
          </div>
        ) : (
          <div className="space-y-4">
            {queue.map((item) => (
              <ApprovalCard
                key={item.id}
                requestId={item.id}
                requestNo={item.requestNo}
                vehicleId={item.vehicleId}
                plateNumber={item.plateNumber ?? "-"}
                assignedDriverName={item.driverName || ""}
                priorApprovals={eventsByRequest.get(item.id) ?? []}
                destination={item.destination}
                purpose={item.purpose}
                requesterName={item.requesterName ?? "-"}
                departureText={formatTh(item.departureAt)}
                returnText={formatTh(item.returnAt)}
                estimatedDistanceKm={item.estimatedDistanceKm}
                passengerCount={item.passengerCount}
                passengerNames={Array.isArray(item.passengerNames) ? item.passengerNames : []}
                status={item.status}
                isControllerStep={user.role === "FLEET_CONTROLLER"}
                vehicles={fleetVehicles}
                drivers={drivers}
                currentUserEmail={user.email}
                stepUpVerifiedInitially={stepUp.verified}
                allowDevPinStepUp={allowDevPinStepUp}
              />
            ))}
          </div>
        )}
      </div>
    </NavShell>
  );
}
