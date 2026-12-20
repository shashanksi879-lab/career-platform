import { JobSearchClient } from "@/components/JobSearchClient";
import { SiteHeader } from "@/components/SiteHeader";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  let userEmail: string | null = null;
  let userId: string | null = null;

  if (getSupabaseConfig().isConfigured) {
    try {
      const supabase = await createClient();
      const { data } = await supabase.auth.getUser();
      userEmail = data.user?.email ?? null;
      userId = data.user?.id ?? null;
    } catch {
      userEmail = null;
      userId = null;
    }
  }

  return (
    <main className="min-h-dvh bg-[var(--bg)]">
      <SiteHeader userEmail={userEmail} />
      <JobSearchClient userId={userId} />
    </main>
  );
}
