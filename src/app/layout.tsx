import type { Metadata } from "next";
import { Cairo } from "next/font/google";
import "./globals.css";

const cairo = Cairo({
  subsets: ["arabic", "latin"],
  weight: ["400", "600", "700"],
});

export const metadata: Metadata = {
  title: "مسار طرابلس | التوجيه المروري الذكي والتنسيق الأمني",
  description: "منصة ذكية لإدارة المرور والتوجيه اللحظي في طرابلس - ليبيا",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ar" dir="rtl">
      <body className={`${cairo.className} min-h-screen antialiased`}>{children}</body>
    </html>
  );
}
