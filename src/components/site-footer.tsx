export function SiteFooter({ compact = false }: { compact?: boolean }) {
  const thaiYear = new Date().getFullYear() + 543;

  if (compact) {
    return (
      <footer className="mt-auto py-5 px-4 print:hidden">
        <div className="max-w-md mx-auto flex flex-col items-center text-center gap-1.5">
          <div className="inline-flex items-center gap-2 text-xs font-medium text-slate-600">
            <img
              src="/images/smkcc-logo.jpg"
              alt="วิทยาลัยชุมชนสมุทรสาคร"
              className="w-5 h-5 rounded-full border border-slate-200 bg-white object-contain p-0.5"
            />
            <span>งานเทคโนโลยีสารสนเทศ วิทยาลัยชุมชนสมุทรสาคร</span>
          </div>
          <div className="text-[11px] text-slate-400">
            © {thaiYear} ระบบขอใช้รถราชการ วิทยาลัยชุมชนสมุทรสาคร
          </div>
        </div>
      </footer>
    );
  }

  return (
    <footer className="mt-auto bg-white border-t border-slate-200/80 print:hidden">
      <div className="h-0.5 bg-gradient-to-r from-emerald-800 via-teal-600 to-emerald-800/70" />
      <div className="max-w-7xl mx-auto px-4 py-5 flex flex-col items-center text-center gap-3 sm:flex-row sm:justify-between sm:text-left">
        <div className="flex items-center gap-2.5">
          <img
            src="/images/smkcc-logo.jpg"
            alt="วิทยาลัยชุมชนสมุทรสาคร"
            className="w-8 h-8 rounded-full border border-slate-200 bg-white object-contain p-0.5 shadow-xs shrink-0"
          />
          <div className="leading-tight text-left">
            <div className="text-xs font-semibold text-slate-700">
              ระบบขอใช้รถราชการ
            </div>
            <div className="text-[11px] text-slate-400">
              วิทยาลัยชุมชนสมุทรสาคร
            </div>
          </div>
        </div>

        <div className="flex flex-col items-center sm:items-end leading-tight gap-0.5">
          <div className="text-xs font-medium text-slate-600">
            งานเทคโนโลยีสารสนเทศ วิทยาลัยชุมชนสมุทรสาคร
          </div>
          <div className="text-[11px] text-slate-400">
            © {thaiYear} Samut Sakhon Community College
          </div>
        </div>
      </div>
    </footer>
  );
}
