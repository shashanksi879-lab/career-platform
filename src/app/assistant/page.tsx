import { redirect } from "next/navigation";
import { AssistantClient } from "@/components/AssistantClient";
import { SiteHeader } from "@/components/SiteHeader";
import { createClient } from "@/lib/supabase/server";
import type { ResumeRecord } from "@/types/resume";

export const dynamic = "force-dynamic";

export default async function AssistantPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: rows } = await supabase
    .from("resumes")
    .select("*")
    .order("created_at", { ascending: false });

  return (
    <main className="min-h-dvh bg-[var(--bg)]">
      <SiteHeader userEmail={user.email ?? null} />
      <AssistantClient resumes={(rows ?? []) as ResumeRecord[]} />
    </main>
  );
}
