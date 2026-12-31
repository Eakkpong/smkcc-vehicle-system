import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  vehicleRequests,
  vehicles,
  users,
  approvalEvents,
  tripLogs,
  documentSnapshots,
} from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { STATUS_META } from "@/lib/domain-rules";
import { NavShell } from "@/components/nav-shell";
import { VoidCancelBox } from "@/features/requests/components/void-cancel-box";
import { ResendLineJobButton } from "@/features/requests/components/resend-line-job-button";

function formatTh(d: Date | null | undefined): string {
  if (!d) return "-";
  return new Intl.DateTimeFormat("th-TH", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Bangkok",
  }).format(d);
}

export default async function RequestDetailPage({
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

  const [vehicle] = await db
    .select()
    .from(vehicles)
    .where(eq(vehicles.id, reqRow.vehicleId))
    .limit(1);

  const [requester] = await db
    .select()
    .from(users)
    .where(eq(users.id, reqRow.requesterId))
    .limit(1);

  const [trip] = await db
    .select()
    .from(tripLogs)
    .where(eq(tripLogs.requestId, reqRow.id))
    .limit(1);

  const events = await db
    .select({
      id: approvalEvents.id,
      step: approvalEvents.step,
      action: approvalEvents.action,
      comment: approvalEvents.comment,
      reauthMethod: approvalEvents.reauthMethod,
      createdAt: approvalEvents.createdAt,
      actorName: users.fullName,
    })
    .from(approvalEvents)
    .leftJoin(users, eq(approvalEvents.actorId, users.id))
    .where(eq(approvalEvents.requestId, reqRow.id))
    .orderBy(approvalEvents.createdAt);

  const snapshots = await db
    .select()
    .from(documentSnapshots)
    .where(eq(documentSnapshots.requestId, reqRow.id))
    .orderBy(desc(documentSnapshots.generatedAt));

  const meta = STATUS_META[reqRow.status];
  const isTerminal = ["VOID", "CANCELLED", "REJECTED", "COMPLETED"].includes(reqRow.status);
  const canSeeAnnex4 = user.role !== "REQUESTER";

  return (
    <NavShell user={user}>
      <div className="max-w-4xl mx-auto">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold font-mono text-slate-900">
                {reqRow.requestNo}
              </h1>
              <span className={`px-2.5 py-0.5 text-xs font-semibold rounded border ${meta.badgeClass}`}>
                {meta.labelTh}
              </span>
            </div>
            <p className="text-sm text-slate-600 mt-1">
              {vehicle?.name} ({vehicle?.plateNumber}) • ผู้ขอ: {requester?.fullName}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {user.role !== "AUDITOR_EXEC" && (
              <Link
                href={`/requests/new?copyFrom=${reqRow.id}`}
                className="px-3 py-2 rounded-lg border border-emerald-700 text-emerald-700 hover:bg-emerald-50 text-xs font-semibold transition-colors"
              >
                จองซ้ำจากใบนี้
              </Link>
            )}
            <a
              href={`/api/documents/${reqRow.id}/pdf?form=ANNEX_3`}
              target="_blank"
              className="px-3 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
            >
              เปิด PDF แบบ 3
            </a>
            {canSeeAnnex4 && (
              <a
                href={`/api/documents/${reqRow.id}/pdf?form=ANNEX_4`}
                target="_blank"
                className="px-3 py-2 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-semibold"
              >
                เปิด PDF แบบ 4
              </a>
            )}
            {user.role === "FLEET_CONTROLLER" &&
              trip?.driverAccessToken &&
              ["APPROVED", "DRIVER_ACKNOWLEDGED", "IN_USE", "COMPLETED"].includes(
                reqRow.status
              ) && (
                <Link
                  href={`/driver-job/${trip.driverAccessToken}`}
                  target="_blank"
                  className="px-3 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold"
                >
                  ใบงาน พขร.
                </Link>
              )}
            {user.role === "FLEET_CONTROLLER" &&
              trip?.driverAccessToken &&
              ["APPROVED", "DRIVER_ACKNOWLEDGED", "IN_USE"].includes(reqRow.status) && (
                <ResendLineJobButton requestId={reqRow.id} />
              )}
          </div>
        </div>

        {reqRow.status === "RETURNED_FOR_REVISION" && (
          <div className="mb-4 p-4 rounded-xl bg-orange-50 border-2 border-orange-300 flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm text-orange-950">
              <strong>⚠️ คำขอถูกตีกลับให้แก้ไข:</strong>{" "}
              {reqRow.revisionComment ?? "กรุณาตรวจสอบและแก้ไขข้อมูลตามหมายเหตุ"}
            </div>
            {(reqRow.requesterId === user.id || user.role === "FLEET_CONTROLLER") && (
              <Link
                href={`/requests/${reqRow.id}/edit`}
                className="px-4 py-2 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold"
              >
                แก้ไขและส่งตรวจสอบใหม่
              </Link>
            )}
          </div>
        )}

        <div className="bg-white rounded-xl border border-slate-200 p-6 grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
          <div>
            <div className="text-xs text-slate-500">ปลายทาง</div>
            <div className="font-semibold text-slate-900">{reqRow.destination}</div>
          </div>
          <div>
            <div className="text-xs text-slate-500">พนักงานขับรถ</div>
            <div className="font-semibold text-slate-900">{reqRow.driverName || "รอผู้ควบคุมรถมอบหมาย"}</div>
          </div>
          <div className="md:col-span-2">
            <div className="text-xs text-slate-500">วัตถุประสงค์</div>
            <div className="text-slate-800">{reqRow.purpose}</div>
          </div>
          <div className="md:col-span-2">
            <div className="text-xs text-slate-500">
              ผู้โดยสาร ({reqRow.passengerCount === 0 ? "เฉพาะ พขร." : `${reqRow.passengerCount} คน`})
            </div>
            {reqRow.passengerCount === 0 ? (
              <div className="text-slate-600 text-xs mt-0.5">
                ไม่มีผู้โดยสาร (เฉพาะพนักงานขับรถ)
              </div>
            ) : Array.isArray(reqRow.passengerNames) && reqRow.passengerNames.length > 0 ? (
              <div className="flex flex-wrap gap-1.5 mt-1">
                {reqRow.passengerNames.map((name, i) => (
                  <span
                    key={`${name}-${i}`}
                    className="inline-block px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 text-xs"
                  >
                    {i + 1}. {name}
                  </span>
                ))}
              </div>
            ) : (
              <div className="text-slate-600 text-xs mt-0.5">ไม่ได้ระบุรายชื่อ</div>
            )}
          </div>
          <div>
            <div className="text-xs text-slate-500">กำหนดออกเดินทาง</div>
            <div className="font-medium">{formatTh(reqRow.departureAt)}</div>
          </div>
          <div>
            <div className="text-xs text-slate-500">กำหนดกลับ</div>
            <div className="font-medium">{formatTh(reqRow.returnAt)}</div>
          </div>
          <div>
            <div className="text-xs text-slate-500">ระยะทางประเมิน (Frozen เมื่ออนุมัติ)</div>
            <div className="font-semibold text-emerald-800">{reqRow.estimatedDistanceKm} กม.</div>
          </div>
          <div>
            <div className="text-xs text-slate-500">ระยะทางจริง / ส่วนต่าง</div>
            <div className="font-semibold text-blue-800">
              {trip?.actualDistanceKm != null
                ? `${trip.actualDistanceKm} กม. (ส่วนต่าง ${trip.variancePct}%)`
                : "รอบันทึกเลขไมล์ไป-กลับ"}
            </div>
          </div>
        </div>

        {/* Driver LINE Job Progress Card */}
        {trip && (
          <div className="mt-6 bg-white rounded-xl border-2 border-teal-200 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="font-bold text-sm text-teal-950">
                  ติดตามการทำงานของพนักงานขับรถ (ผ่าน LINE กลุ่มยานพาหนะ — ไม่ต้องล็อกอิน)
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  พขร.: {trip.driverDisplayName || reqRow.driverName || "-"}
                </p>
              </div>
              {trip.driverAccessToken && (
                <Link
                  href={`/driver-job/${trip.driverAccessToken}`}
                  target="_blank"
                  className="px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold"
                >
                  เปิดหน้าใบงาน พขร. (จำลองเปิดจาก LINE)
                </Link>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div
                className={`p-3 rounded-lg border ${
                  trip.acknowledgedAt
                    ? "bg-emerald-50 border-emerald-200"
                    : "bg-slate-50 border-slate-200"
                }`}
              >
                <div className="font-bold text-slate-900">
                  {trip.acknowledgedAt ? "✅" : "⏳"} 1. รับทราบใบงาน
                </div>
                <div className="text-slate-600 mt-1">
                  {trip.acknowledgedAt
                    ? `รับทราบเมื่อ ${formatTh(trip.acknowledgedAt)}`
                    : "รอ พขร. กดรับทราบจากไลน์กลุ่ม"}
                </div>
              </div>

              <div
                className={`p-3 rounded-lg border ${
                  trip.departureOdometerKm != null
                    ? "bg-blue-50 border-blue-200"
                    : "bg-slate-50 border-slate-200"
                }`}
              >
                <div className="font-bold text-slate-900">
                  {trip.departureOdometerKm != null ? "✅" : "⏳"} 2. เลขไมล์ก่อนออก
                </div>
                <div className="text-slate-700 mt-1 font-mono">
                  {trip.departureOdometerKm != null
                    ? `${trip.departureOdometerKm.toLocaleString()} กม. (น้ำมัน: ${trip.departureFuelLevel ?? "-"})`
                    : "รอบันทึกเลขไมล์ขาออก"}
                </div>
                {trip.departurePhotoPath && (
                  <a
                    href={`/api/files/${trip.departurePhotoPath}`}
                    target="_blank"
                    className="text-blue-700 underline mt-1 inline-block"
                  >
                    ดูรูปหน้าปัดขาออก
                  </a>
                )}
              </div>

              <div
                className={`p-3 rounded-lg border ${
                  trip.returnOdometerKm != null
                    ? "bg-indigo-50 border-indigo-200"
                    : "bg-slate-50 border-slate-200"
                }`}
              >
                <div className="font-bold text-slate-900">
                  {trip.returnOdometerKm != null ? "✅" : "⏳"} 3. เลขไมล์ขากลับ
                </div>
                <div className="text-slate-700 mt-1 font-mono">
                  {trip.returnOdometerKm != null
                    ? `${trip.returnOdometerKm.toLocaleString()} กม. (วิ่งจริง ${trip.actualDistanceKm} กม.)`
                    : "รอบันทึกเมื่อกลับถึงวิทยาลัย"}
                </div>
                {trip.returnPhotoPath && (
                  <a
                    href={`/api/files/${trip.returnPhotoPath}`}
                    target="_blank"
                    className="text-indigo-700 underline mt-1 inline-block"
                  >
                    ดูรูปหน้าปัดขากลับ
                  </a>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Immutable Document Snapshots */}
        {snapshots.length > 0 && (
          <div className="mt-6 bg-white rounded-xl border border-slate-200 p-5">
            <h2 className="font-bold text-sm text-slate-900 mb-3">
              Document Snapshots (Immutable PDF + SHA-256 + QR)
            </h2>
            <div className="space-y-2 text-xs">
              {snapshots.map((s) => (
                <div
                  key={s.id}
                  className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2"
                >
                  <div>
                    <span className="font-semibold">{s.formType} v{s.version}</span>{" "}
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                        s.status === "ACTIVE"
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-red-100 text-red-800"
                      }`}
                    >
                      {s.status}
                    </span>
                    <div className="font-mono text-[11px] text-slate-600 mt-1 break-all">
                      SHA-256: {s.sha256Hash}
                    </div>
                  </div>
                  <Link
                    href={`/verify/${s.verificationCode}`}
                    className="text-emerald-700 font-semibold hover:underline"
                  >
                    หน้าตรวจ QR ({s.verificationCode})
                  </Link>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Append-only Approval Events */}
        <div className="mt-6 bg-white rounded-xl border border-slate-200 p-5">
          <h2 className="font-bold text-sm text-slate-900 mb-3">
            ประวัติการตรวจสอบและอนุมัติ (Append-only Approval Events)
          </h2>
          <div className="space-y-2 text-xs">
            {events.map((ev) => (
              <div
                key={ev.id}
                className="p-3 rounded-lg border border-slate-200 flex flex-wrap justify-between gap-2"
              >
                <div>
                  <span className="font-bold text-slate-900">{ev.step}</span> —{" "}
                  <span className="font-semibold text-emerald-800">{ev.action}</span>
                  <div className="text-slate-600 mt-0.5">
                    โดย: {ev.actorName ?? "-"}
                    {ev.reauthMethod ? ` • Step-up: ${ev.reauthMethod}` : ""}
                  </div>
                  {ev.comment && <div className="text-slate-700 mt-1">หมายเหตุ: {ev.comment}</div>}
                </div>
                <div className="text-slate-500">{formatTh(ev.createdAt)}</div>
              </div>
            ))}
          </div>
        </div>

        <VoidCancelBox
          requestId={reqRow.id}
          canVoid={!isTerminal && user.role === "FLEET_CONTROLLER"}
          canCancel={
            !isTerminal &&
            reqRow.requesterId === user.id &&
            reqRow.status.startsWith("PENDING")
          }
        />
      </div>
    </NavShell>
  );
}
