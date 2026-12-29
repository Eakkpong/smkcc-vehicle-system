import { NextResponse } from "next/server";
import { pool } from "@/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await pool.query("SELECT 1");
    return NextResponse.json(
      {
        status: "ok",
        service: "smkcc-vehicle-system",
        database: "connected",
        timestamp: new Date().toISOString(),
      },
      { status: 200 }
    );
  } catch (error) {
    return NextResponse.json(
      {
        status: "degraded",
        service: "smkcc-vehicle-system",
        database: "disconnected",
        error: error instanceof Error ? error.message : "Unknown DB error",
        timestamp: new Date().toISOString(),
      },
      { status: 503 }
    );
  }
}
