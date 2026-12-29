import crypto from "crypto";
import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import {
  createSessionCookie,
  createStepUpCookie,
  getAllowedDomain,
  getDriverAllowlist,
} from "@/lib/auth";
import { evaluateEmailEligibility } from "@/lib/domain-rules";
import { writeAuditLog } from "@/lib/audit";
import { OAUTH_NONCE_COOKIE } from "../route";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  const stateParam = searchParams.get("state");

  if (!code) {
    return NextResponse.redirect(new URL("/login?error=missing_code", request.url));
  }

  let stepUp = false;
  let returnTo = "/";
  let stateNonce = "";
  if (stateParam) {
    try {
      const parsed = JSON.parse(Buffer.from(stateParam, "base64url").toString("utf8")) as {
        stepUp?: boolean;
        returnTo?: string;
        nonce?: string;
      };
      stepUp = Boolean(parsed.stepUp);
      if (parsed.returnTo && parsed.returnTo.startsWith("/") && !parsed.returnTo.startsWith("//")) {
        returnTo = parsed.returnTo;
      }
      if (typeof parsed.nonce === "string") {
        stateNonce = parsed.nonce;
      }
    } catch {
      return NextResponse.redirect(new URL("/login?error=oauth_csrf_mismatch", request.url));
    }
  }

  // Verify CSRF state nonce against httpOnly cookie
  const cookieStore = await cookies();
  const expectedNonce = cookieStore.get(OAUTH_NONCE_COOKIE)?.value ?? "";
  cookieStore.delete(OAUTH_NONCE_COOKIE);

  if (
    !expectedNonce ||
    !stateNonce ||
    expectedNonce.length !== stateNonce.length ||
    !crypto.timingSafeEqual(Buffer.from(expectedNonce), Buffer.from(stateNonce))
  ) {
    return NextResponse.redirect(new URL("/login?error=oauth_csrf_mismatch", request.url));
  }

  const appUrl = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID ?? "",
      client_secret: process.env.GOOGLE_CLIENT_SECRET ?? "",
      redirect_uri: `${appUrl}/api/auth/google/callback`,
      grant_type: "authorization_code",
    }),
  });

  if (!tokenRes.ok) {
    return NextResponse.redirect(new URL("/login?error=oauth_token_failed", request.url));
  }

  const tokenData = (await tokenRes.json()) as { access_token?: string };
  if (!tokenData.access_token) {
    return NextResponse.redirect(new URL("/login?error=missing_access_token", request.url));
  }

  const userInfoRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  });

  if (!userInfoRes.ok) {
    return NextResponse.redirect(new URL("/login?error=userinfo_failed", request.url));
  }

  const profile = (await userInfoRes.json()) as {
    email?: string;
    email_verified?: boolean;
    name?: string;
  };

  if (!profile.email || !profile.email_verified) {
    return NextResponse.redirect(new URL("/login?error=email_unverified", request.url));
  }

  const eligibility = evaluateEmailEligibility(
    profile.email,
    getAllowedDomain(),
    getDriverAllowlist()
  );

  if (!eligibility.allowed) {
    return NextResponse.redirect(new URL("/login?error=domain_restricted", request.url));
  }

  const normalizedEmail = profile.email.toLowerCase();
  let [user] = await db
    .select()
    .from(users)
    .where(eq(users.email, normalizedEmail))
    .limit(1);

  if (!user) {
    const [created] = await db
      .insert(users)
      .values({
        email: normalizedEmail,
        fullName: profile.name ?? normalizedEmail,
        role: eligibility.forcedDriverOnly ? "DRIVER" : "REQUESTER",
      })
      .returning();
    user = created;
  }

  if (!user || !user.isActive) {
    return NextResponse.redirect(new URL("/login?error=account_inactive", request.url));
  }

  if (eligibility.forcedDriverOnly && user.role !== "DRIVER") {
    return NextResponse.redirect(new URL("/login?error=domain_role_mismatch", request.url));
  }

  await createSessionCookie(user.id, user.email, user.role);

  if (stepUp) {
    await createStepUpCookie(user.id, "GOOGLE_OAUTH_REAUTH");
  }

  await writeAuditLog({
    actorId: user.id,
    entityType: "AUTH",
    entityId: user.id,
    action: stepUp ? "STEP_UP_REAUTH" : "GOOGLE_LOGIN",
    afterJson: { email: user.email, role: user.role },
  });

  return NextResponse.redirect(new URL(returnTo, request.url));
}
