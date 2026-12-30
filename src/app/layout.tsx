import type { Metadata } from "next";
import { Noto_Sans_Thai } from "next/font/google";
import "./globals.css";

const notoSansThai = Noto_Sans_Thai({
  subsets: ["thai", "latin"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-noto-sans-thai",
  display: "swap",
});

export const metadata: Metadata = {
  title: "ระบบขอใช้รถราชการ — วิทยาลัยชุมชนสมุทรสาคร",
  description:
    "ระบบขอใช้รถราชการและควบคุมยานพาหนะ วิทยาลัยชุมชนสมุทรสาคร",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="th" className={notoSansThai.variable}>
      <body className="min-h-screen bg-slate-50 text-slate-800 antialiased font-sans leading-relaxed">
        {children}
      </body>
    </html>
  );
}
