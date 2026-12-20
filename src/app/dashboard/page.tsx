import { redirect } from "next/navigation";
import { DashboardClient } from "@/components/DashboardClient";
import { SiteHeader } from "@/components/SiteHeader";
import { createClient } from "@/lib/supabase/server";
import type { ApplicationRecord } from "@/types/application";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: rows } = await supabase
    .from("applications")
    .select("*")
    .order("created_at", { ascending: false });

  return (
    <main className="min-h-dvh bg-[var(--bg)]">
      <SiteHeader userEmail={user.email ?? null} />
      <DashboardClient
        userId={user.id}
        initialApplications={(rows ?? []) as ApplicationRecord[]}
      />
    </main>
  );
}
