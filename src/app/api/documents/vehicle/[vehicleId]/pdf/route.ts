import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { buildAnnex12Pdf, buildAnnex6Pdf } from "@/features/documents/phase2-pdf";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ vehicleId: string }> }
) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!["FLEET_CONTROLLER", "APPROVER", "AUDITOR_EXEC", "SYSTEM_ADMIN"].includes(user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { vehicleId } = await context.params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(vehicleId)) {
    return NextResponse.json({ error: "Invalid vehicle ID" }, { status: 400 });
  }
  const { searchParams } = new URL(request.url);
  const form = searchParams.get("form") === "ANNEX_6" ? "ANNEX_6" : "ANNEX_1_2";

  try {
    const res =
      form === "ANNEX_6" ? await buildAnnex6Pdf(vehicleId) : await buildAnnex12Pdf(vehicleId);
    return new NextResponse(new Uint8Array(res.pdfBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${form}_${vehicleId}.pdf"`,
        "X-SMKCC-SHA256": res.sha256,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to generate PDF" },
      { status: 404 }
    );
  }
}
