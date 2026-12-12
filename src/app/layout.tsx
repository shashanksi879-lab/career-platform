import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Career Platform",
  description: "AI-Powered Career Management Platform",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-dvh bg-slate-50 text-slate-900 antialiased">
        {children}
      </body>
    </html>
  );
}
