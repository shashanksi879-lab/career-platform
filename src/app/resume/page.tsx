import { redirect } from "next/navigation";
import { ResumeClient } from "@/components/ResumeClient";
import { SiteHeader } from "@/components/SiteHeader";
import { createClient } from "@/lib/supabase/server";
import type { ResumeRecord } from "@/types/resume";

export const dynamic = "force-dynamic";

export default async function ResumePage() {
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
      <ResumeClient userId={user.id} initialResumes={(rows ?? []) as ResumeRecord[]} />
    </main>
  );
}
