import { redirect } from "next/navigation";
import { getAllowedDomain, getCurrentUser, isDevAuthEnabled } from "@/lib/auth";
import { DevRoleSwitcher } from "@/features/auth/components/dev-role-switcher";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const user = await getCurrentUser();
  if (user) redirect("/");

  const params = await searchParams;
  const domain = getAllowedDomain();
  const devEnabled = isDevAuthEnabled();

  const errorMessages: Record<string, string> = {
    domain_restricted: `ไม่อนุญาตให้เข้าสู่ระบบ กรุณาใช้อีเมลองค์กร @${domain} เท่านั้น`,
    google_oauth_not_configured: "ยังไม่ได้ตั้งค่า GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET",
    email_unverified: "อีเมลนี้ยังไม่ได้รับการยืนยันจาก Google",
    account_inactive: "บัญชีนี้ถูกระงับการใช้งาน",
    domain_role_mismatch: "อีเมลภายนอกได้รับอนุญาตเฉพาะบทบาทพนักงานขับรถ (DRIVER) เท่านั้น",
  };

  const errorText = params.error
    ? (errorMessages[params.error] ?? "เกิดข้อผิดพลาดในการยืนยันตัวตน กรุณาลองใหม่")
    : null;

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-100 px-4 py-10">
      <div className="max-w-lg w-full bg-white rounded-xl shadow-md border border-slate-200 p-8">
        <div className="text-center">
          <div className="inline-flex items-center justify-center px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 text-xs font-semibold mb-3">
            วิทยาลัยชุมชนสมุทรสาคร (SMKCC)
          </div>
          <h1 className="text-2xl font-bold text-slate-900">
            ระบบขอใช้รถราชการและควบคุมยานพาหนะ
          </h1>
          <p className="text-sm text-slate-600 mt-2">
            เข้าสู่ระบบด้วยบัญชี Google Workspace ของวิทยาลัย (@{domain})
          </p>
        </div>

        {errorText && (
          <div className="mt-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-sm text-rose-800">
            {errorText}
          </div>
        )}

        <div className="mt-6">
          <a
            href="/api/auth/google"
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-sm transition-colors"
          >
            เข้าสู่ระบบด้วย Google Workspace (@{domain})
          </a>
        </div>

        <p className="mt-4 text-xs text-slate-500 text-center">
          ทุกคำขอและการอนุมัติถูกบันทึกในระบบ Append-only Audit Log และยืนยันตัวตนซ้ำ (Step-up Re-auth) ทุกครั้งที่อนุมัติ
        </p>

        {devEnabled && <DevRoleSwitcher />}
      </div>
    </div>
  );
}
