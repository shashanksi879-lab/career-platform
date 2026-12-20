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
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-dvh bg-[var(--bg)] text-[var(--text)] antialiased">
        {children}
      </body>
    </html>
  );
}
