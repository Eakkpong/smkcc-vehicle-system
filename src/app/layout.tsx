import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ระบบขอใช้รถราชการ — วิทยาลัยชุมชนสมุทรสาคร (SMKCC)",
  description:
    "Official Vehicle Request, Approval, and Fleet Control System for Samut Sakhon Community College",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="th">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">
        {children}
      </body>
    </html>
  );
}
