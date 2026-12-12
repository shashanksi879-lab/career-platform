import { getSupabaseConfig } from "@/lib/supabase/config";

export const dynamic = "force-dynamic";

export default function HomePage() {
  const { isConfigured } = getSupabaseConfig();

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-4 text-center">
      <h1 className="text-4xl font-bold tracking-tight text-slate-900">
        Career Platform
      </h1>
      <p className="mt-3 text-sm text-slate-600">
        Supabase client:{" "}
        <span
          className={
            isConfigured
              ? "font-medium text-emerald-700"
              : "font-medium text-amber-700"
          }
        >
          {isConfigured
            ? "Configured"
            : "Waiting for real keys in .env.local"}
        </span>
      </p>
    </main>
  );
}
