"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export function SiteHeader({ userEmail }: { userEmail: string | null }) {
  const router = useRouter();
  const [dark, setDark] = useState(false);

  useEffect(() => {
    const saved = localStorage.getItem("theme");
    const isDark = saved
      ? saved === "dark"
      : window.matchMedia("(prefers-color-scheme: dark)").matches;
    setDark(isDark);
    document.documentElement.classList.toggle("dark", isDark);
  }, []);

  const toggleDark = () => {
    const next = !dark;
    setDark(next);
    localStorage.setItem("theme", next ? "dark" : "light");
    document.documentElement.classList.toggle("dark", next);
  };

  const handleLogout = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.refresh();
  };

  return (
    <header className="border-b border-[var(--border)] bg-[var(--card)]">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-6 lg:px-8">
        <Link href="/" className="text-base font-bold text-[var(--text)]">
          Career Platform
        </Link>
        <div className="flex flex-wrap items-center gap-2 text-xs sm:gap-3 sm:text-sm">
          <button
            type="button"
            onClick={toggleDark}
            aria-label="Toggle dark mode"
            className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs font-medium text-[var(--text)] hover:opacity-80"
          >
            {dark ? "☀️ Light" : "🌙 Dark"}
          </button>
          {userEmail ? (
            <>
              <Link
                href="/dashboard"
                className="rounded-lg bg-slate-100 px-3 py-1.5 font-medium text-slate-800 hover:bg-slate-200"
              >
                Dashboard
              </Link>
              <Link
                href="/resume"
                className="rounded-lg bg-slate-100 px-3 py-1.5 font-medium text-slate-800 hover:bg-slate-200"
              >
                Resume
              </Link>
              <Link
                href="/assistant"
                className="rounded-lg bg-slate-100 px-3 py-1.5 font-medium text-slate-800 hover:bg-slate-200"
              >
                Assistant
              </Link>
              <span className="hidden max-w-44 truncate text-[var(--muted)] sm:inline sm:max-w-none">
                {userEmail}
              </span>
              <button
                type="button"
                onClick={handleLogout}
                className="rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-1.5 font-medium text-[var(--text)] hover:bg-[var(--bg)]"
              >
                Log out
              </button>
            </>
          ) : (
            <Link
              href="/login"
              className="rounded-lg bg-indigo-600 px-3.5 py-1.5 font-semibold text-white hover:bg-indigo-700"
            >
              Log in
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
