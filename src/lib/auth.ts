import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users, type User } from "@/db/schema";
import { evaluateEmailEligibility, type UserRole } from "./domain-rules";

const SESSION_COOKIE = "smkcc_session";
const STEPUP_COOKIE = "smkcc_stepup";
export const OAUTH_NONCE_COOKIE = "smkcc_oauth_nonce";
const SESSION_TTL_SECONDS = 60 * 60 * 12; // 12 hours
const STEPUP_TTL_SECONDS = 60 * 5; // 5 minutes for step-up approval confirmation

function getSecretKey(): Uint8Array {
  const secret = process.env.AUTH_SECRET;
  if (process.env.NODE_ENV === "production") {
    if (!secret || secret.length < 32) {
      throw new Error("AUTH_SECRET must be set (>= 32 chars) in production");
    }
    return new TextEncoder().encode(secret);
  }
  return new TextEncoder().encode(
    secret ?? "dev-only-insecure-secret-change-me-in-production-32chars"
  );
}

export function getAllowedDomain(): string {
  return (process.env.ALLOWED_EMAIL_DOMAIN ?? "smkcc.ac.th").trim().toLowerCase();
}

export function getDriverAllowlist(): string[] {
  return (process.env.DRIVER_ALLOWED_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export function isDevAuthEnabled(): boolean {
  return process.env.NODE_ENV !== "production" && process.env.ENABLE_DEV_AUTH !== "false";
}

export async function createSessionCookie(userId: string, email: string, role: UserRole) {
  const token = await new SignJWT({ sub: userId, email, role })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .sign(getSecretKey());

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

export async function clearSessionCookies() {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE);
  cookieStore.delete(STEPUP_COOKIE);
}

export async function createStepUpCookie(userId: string, method: string) {
  const token = await new SignJWT({ sub: userId, method, verifiedAt: new Date().toISOString() })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${STEPUP_TTL_SECONDS}s`)
    .sign(getSecretKey());

  const cookieStore = await cookies();
  cookieStore.set(STEPUP_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: STEPUP_TTL_SECONDS,
  });
}

export async function verifyStepUpForUser(
  userId: string
): Promise<{ verified: boolean; method?: string; verifiedAt?: Date }> {
  const cookieStore = await cookies();
  const token = cookieStore.get(STEPUP_COOKIE)?.value;
  if (!token) return { verified: false };

  try {
    const { payload } = await jwtVerify(token, getSecretKey());
    if (payload.sub !== userId) return { verified: false };
    return {
      verified: true,
      method: typeof payload.method === "string" ? payload.method : "REAUTH",
      verifiedAt:
        typeof payload.verifiedAt === "string" ? new Date(payload.verifiedAt) : new Date(),
    };
  } catch {
    return { verified: false };
  }
}

export async function getCurrentUser(): Promise<User | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  try {
    const { payload } = await jwtVerify(token, getSecretKey());
    if (typeof payload.sub !== "string") return null;

    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.id, payload.sub))
      .limit(1);

    if (!user || !user.isActive) return null;

    // Re-validate domain policy on every session resolution
    const eligibility = evaluateEmailEligibility(
      user.email,
      getAllowedDomain(),
      getDriverAllowlist()
    );
    if (!eligibility.allowed) return null;
    if (eligibility.forcedDriverOnly && user.role !== "DRIVER") return null;

    return user;
  } catch {
    return null;
  }
}

export async function requireUser(): Promise<User> {
  const user = await getCurrentUser();
  if (!user) {
    throw new Error("UNAUTHORIZED: กรุณาเข้าสู่ระบบด้วยบัญชี @smkcc.ac.th");
  }
  return user;
}

export async function requireRole(allowedRoles: UserRole[]): Promise<User> {
  const user = await requireUser();
  if (!allowedRoles.includes(user.role)) {
    throw new Error(`FORBIDDEN: บทบาท ${user.role} ไม่มีสิทธิ์ดำเนินการนี้`);
  }
  return user;
}

export function buildGoogleOAuthUrl(options?: {
  stepUp?: boolean;
  returnTo?: string;
  nonce?: string;
}): string {
  const clientId = process.env.GOOGLE_CLIENT_ID ?? "";
  const appUrl = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
  const redirectUri = `${appUrl}/api/auth/google/callback`;

  const statePayload = JSON.stringify({
    stepUp: Boolean(options?.stepUp),
    returnTo: options?.returnTo ?? "/",
    nonce: options?.nonce ?? "",
  });
  const state = Buffer.from(statePayload).toString("base64url");

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid email profile",
    access_type: "online",
    state,
    prompt: options?.stepUp ? "login" : "select_account",
  });

  // Hint college domain when not using external driver allowlist
  if (getDriverAllowlist().length === 0) {
    params.set("hd", getAllowedDomain());
  }

  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}
