import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { documentSnapshots, vehicleRequests } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { readStoredFile } from "@/lib/storage";
import { buildOfficialFormPdf } from "@/features/documents/pdf-generator";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return NextResponse.json({ error: "Invalid request ID" }, { status: 400 });
  }
  const { searchParams } = new URL(request.url);
  const formType = searchParams.get("form") === "ANNEX_4" ? "ANNEX_4" : "ANNEX_3";

  const [reqRow] = await db
    .select()
    .from(vehicleRequests)
    .where(eq(vehicleRequests.id, id))
    .limit(1);

  if (!reqRow) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  // RBAC: REQUESTER can only access their own Annex Form 3 PDF
  if (user.role === "REQUESTER") {
    if (reqRow.requesterId !== user.id || formType !== "ANNEX_3") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
  }

  // Prefer frozen immutable ACTIVE snapshot when available
  const [snapshot] = await db
    .select()
    .from(documentSnapshots)
    .where(
      and(
        eq(documentSnapshots.requestId, id),
        eq(documentSnapshots.formType, formType),
        eq(documentSnapshots.status, "ACTIVE")
      )
    )
    .orderBy(desc(documentSnapshots.version))
    .limit(1);

  if (snapshot) {
    try {
      const pdfBuf = await readStoredFile(snapshot.pdfStoragePath);
      return new NextResponse(new Uint8Array(pdfBuf), {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `inline; filename="${formType}_${reqRow.requestNo}.pdf"`,
          "X-SMKCC-SHA256": snapshot.sha256Hash,
          "X-SMKCC-Verification-Code": snapshot.verificationCode,
        },
      });
    } catch {
      // Fall through to live generation if file missing on local dev
    }
  }

  const generated = await buildOfficialFormPdf({ requestId: id, formType });
  return new NextResponse(new Uint8Array(generated.pdfBytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${formType}_${reqRow.requestNo}_${generated.watermark}.pdf"`,
      "X-SMKCC-SHA256": generated.sha256Hash,
      "X-SMKCC-Watermark": generated.watermark,
    },
  });
}
