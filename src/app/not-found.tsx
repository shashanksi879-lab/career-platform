import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-[var(--bg)] px-4 text-center">
      <h1 className="text-3xl font-bold text-[var(--text)]">Page not found</h1>
      <p className="mt-2 text-sm text-[var(--muted)]">
        The page you&apos;re looking for doesn&apos;t exist or has been moved.
      </p>
      <Link
        href="/"
        className="mt-5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-600"
      >
        Back to job search
      </Link>
    </main>
  );
}
