import { redirect } from "next/navigation";
import { getAllowedDomain, getCurrentUser, isDevAuthEnabled } from "@/lib/auth";
import { DevRoleSwitcher } from "@/features/auth/components/dev-role-switcher";
import { SiteFooter } from "@/components/site-footer";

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
    domain_restricted: `กรุณาเข้าสู่ระบบด้วยอีเมลวิทยาลัย (@${domain}) เท่านั้น`,
    google_oauth_not_configured: "ยังไม่ได้ตั้งค่าการเชื่อมต่อ Google Workspace",
    email_unverified: "อีเมลนี้ยังไม่ได้รับการยืนยันตัวตน",
    account_inactive: "บัญชีนี้ถูกระงับการใช้งาน",
    domain_role_mismatch: "อีเมลนี้ไม่ได้รับสิทธิ์เข้าใช้งานระบบ",
    oauth_csrf_mismatch: "เซสชันการเข้าสู่ระบบหมดอายุ กรุณาลองใหม่อีกครั้ง",
  };

  const errorText = params.error
    ? (errorMessages[params.error] ?? "ไม่สามารถเข้าสู่ระบบได้ กรุณาลองใหม่อีกครั้ง")
    : null;

  return (
    <div className="min-h-screen flex flex-col bg-gradient-to-br from-slate-50 via-emerald-50/40 to-amber-50/40">
      <div className="flex-1 flex items-center justify-center px-4 py-10">
        <div className="max-w-md w-full bg-white rounded-2xl shadow-lg shadow-slate-200/70 border border-slate-200/80 overflow-hidden">
        {/* Top institutional accent bar */}
        <div className="h-1.5 bg-gradient-to-r from-emerald-700 via-amber-500 to-emerald-700" />

        <div className="p-8 sm:p-10">
          {/* Official College Logo */}
          <div className="flex flex-col items-center text-center">
            <img
              src="/images/smkcc-logo.jpg"
              alt="ตราวิทยาลัยชุมชนสมุทรสาคร"
              className="w-36 h-auto object-contain mb-4"
            />
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
              ระบบขอใช้รถราชการ
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              งานยานพาหนะ วิทยาลัยชุมชนสมุทรสาคร
            </p>
          </div>

          {errorText && (
            <div className="mt-5 p-3 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-800 text-center">
              {errorText}
            </div>
          )}

          {/* Google Workspace Login Button */}
          <div className="mt-7">
            <a
              href="/api/auth/google"
              className="w-full inline-flex items-center justify-center gap-3 px-4 py-3.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 active:bg-emerald-900 text-white font-semibold text-sm shadow-sm transition-colors"
            >
              <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-white">
                <svg viewBox="0 0 24 24" className="w-4 h-4" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47a5.53 5.53 0 0 1-2.4 3.63v3.02h3.88c2.27-2.09 3.54-5.17 3.54-8.89Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.88-3.02c-1.07.72-2.45 1.15-4.05 1.15-3.12 0-5.76-2.1-6.7-4.93H1.3v3.11A12 12 0 0 0 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.3 14.29A7.18 7.18 0 0 1 4.92 12c0-.8.14-1.57.38-2.29V6.6H1.3a12 12 0 0 0 0 10.8l4-3.11Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.77c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.3 6.6l4 3.11c.94-2.83 3.58-4.94 6.7-4.94Z"
                  />
                </svg>
              </span>
              เข้าสู่ระบบด้วยอีเมลวิทยาลัย (@{domain})
            </a>
          </div>

          <p className="mt-4 text-xs text-slate-400 text-center">
            สำหรับบุคลากรวิทยาลัยชุมชนสมุทรสาครเท่านั้น
          </p>

          {devEnabled && <DevRoleSwitcher />}
        </div>
      </div>
      </div>
      <SiteFooter compact />
    </div>
  );
}
