import { eq } from "drizzle-orm";
import { db } from "@/db";
import { documentSnapshots, vehicleRequests, vehicles } from "@/db/schema";
import { SiteFooter } from "@/components/site-footer";

export default async function VerifyDocumentPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;

  const [snapshot] = await db
    .select({
      id: documentSnapshots.id,
      formType: documentSnapshots.formType,
      version: documentSnapshots.version,
      status: documentSnapshots.status,
      sha256Hash: documentSnapshots.sha256Hash,
      verificationCode: documentSnapshots.verificationCode,
      generatedAt: documentSnapshots.generatedAt,
      requestNo: vehicleRequests.requestNo,
      requestStatus: vehicleRequests.status,
      destination: vehicleRequests.destination,
      plateNumber: vehicles.plateNumber,
    })
    .from(documentSnapshots)
    .leftJoin(vehicleRequests, eq(documentSnapshots.requestId, vehicleRequests.id))
    .leftJoin(vehicles, eq(vehicleRequests.vehicleId, vehicles.id))
    .where(eq(documentSnapshots.verificationCode, code))
    .limit(1);

  return (
    <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
      <div className="max-w-lg w-full bg-white rounded-xl border border-slate-200 shadow-sm p-6">
        <div className="text-xs font-semibold text-emerald-700 uppercase">
          SMKCC Official Document Verification
        </div>
        <h1 className="text-xl font-bold text-slate-900 mt-1">
          ตรวจสอบความถูกต้องของเอกสารราชการ
        </h1>

        {!snapshot ? (
          <div className="mt-4 p-4 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-sm">
            ไม่พบรหัสเอกสาร <span className="font-mono font-bold">{code}</span> ในระบบ
          </div>
        ) : (
          <div className="mt-4 space-y-3 text-sm">
            <div
              className={`p-3 rounded-lg border font-semibold ${
                snapshot.status === "ACTIVE" && snapshot.requestStatus !== "VOID"
                  ? "bg-emerald-50 border-emerald-300 text-emerald-900"
                  : "bg-red-50 border-red-300 text-red-900"
              }`}
            >
              {snapshot.status === "ACTIVE" && snapshot.requestStatus !== "VOID"
                ? "✅ เอกสารฉบับจริง ถูกต้องตามฐานข้อมูล (ACTIVE)"
                : "⛔ เอกสารฉบับนี้ถูกยกเลิก/โมฆะแล้ว (VOID)"}
            </div>

            <div className="grid grid-cols-3 gap-2 border-t pt-3">
              <span className="text-slate-500">ประเภทแบบฟอร์ม</span>
              <span className="col-span-2 font-medium">
                {snapshot.formType === "ANNEX_3"
                  ? "แบบ 3 (ใบขออนุญาตใช้รถส่วนกลาง)"
                  : "แบบ 4 (สมุดบันทึกการใช้รถ)"}
              </span>

              <span className="text-slate-500">เลขที่คำขอ</span>
              <span className="col-span-2 font-mono font-semibold">{snapshot.requestNo}</span>

              <span className="text-slate-500">ทะเบียนรถ</span>
              <span className="col-span-2">{snapshot.plateNumber}</span>

              <span className="text-slate-500">ปลายทาง</span>
              <span className="col-span-2">{snapshot.destination}</span>

              <span className="text-slate-500">รหัสตรวจสอบ</span>
              <span className="col-span-2 font-mono text-xs">{snapshot.verificationCode}</span>

              <span className="text-slate-500">SHA-256</span>
              <span className="col-span-2 font-mono text-[11px] break-all text-slate-700">
                {snapshot.sha256Hash}
              </span>
            </div>
          </div>
        )}

        <SiteFooter compact />
      </div>
    </div>
  );
}
