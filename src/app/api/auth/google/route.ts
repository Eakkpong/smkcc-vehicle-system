import crypto from "crypto";
import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { buildGoogleOAuthUrl } from "@/lib/auth";

export const OAUTH_NONCE_COOKIE = "smkcc_oauth_nonce";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const stepUp = searchParams.get("stepup") === "1";
  const rawReturnTo = searchParams.get("returnTo") ?? "/";
  // Prevent open redirect: only allow relative internal paths
  const returnTo =
    rawReturnTo.startsWith("/") && !rawReturnTo.startsWith("//") ? rawReturnTo : "/";

  if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
    return NextResponse.redirect(
      new URL("/login?error=google_oauth_not_configured", request.url)
    );
  }

  const nonce = crypto.randomBytes(24).toString("hex");
  const cookieStore = await cookies();
  cookieStore.set(OAUTH_NONCE_COOKIE, nonce, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 600,
  });

  const url = buildGoogleOAuthUrl({ stepUp, returnTo, nonce });
  return NextResponse.redirect(url);
}
