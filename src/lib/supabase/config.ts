export function getSupabaseConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

  const isPlaceholderUrl =
    !url || url.includes("your-project-id.supabase.co");
  const isPlaceholderKey =
    !anonKey || anonKey.includes("your-supabase-anon-key");

  return {
    url,
    anonKey,
    isConfigured: !isPlaceholderUrl && !isPlaceholderKey,
  };
}
