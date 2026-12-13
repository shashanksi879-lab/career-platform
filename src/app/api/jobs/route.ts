import { NextRequest, NextResponse } from "next/server";
import { fetchAshbyJobs } from "@/lib/providers/ashby";
import { fetchGreenhouseJobs } from "@/lib/providers/greenhouse";
import { fetchHimalayasJobs } from "@/lib/providers/himalayas";
import { fetchJoobleJobs } from "@/lib/providers/jooble";
import { fetchLeverJobs } from "@/lib/providers/lever";
import type { JobPlatform, ProviderFetchResult } from "@/types/job";

const COUNTRY_ALIAS_MAP: Record<string, string> = {
  INDIA: "IN",
  IN: "IN",
  "UNITED STATES": "US",
  USA: "US",
  US: "US",
  "UNITED KINGDOM": "GB",
  UK: "GB",
  GB: "GB",
  CANADA: "CA",
  CA: "CA",
  GERMANY: "DE",
  DE: "DE",
  SINGAPORE: "SG",
  SG: "SG",
  AUSTRALIA: "AU",
  AU: "AU",
  WORLDWIDE: "WORLDWIDE",
  REMOTE: "WORLDWIDE",
};

function normalizeCountryCode(rawCountry: string | null): string {
  if (!rawCountry || !rawCountry.trim()) return "IN";
  const upper = rawCountry.trim().toUpperCase();
  return COUNTRY_ALIAS_MAP[upper] ?? upper;
}

const PROVIDERS: Array<{
  platform: JobPlatform;
  fetch: (args: { query: string; country: string }) => Promise<ProviderFetchResult>;
}> = [
  { platform: "himalayas", fetch: fetchHimalayasJobs },
  { platform: "jooble", fetch: fetchJoobleJobs },
  { platform: "greenhouse", fetch: fetchGreenhouseJobs },
  { platform: "lever", fetch: fetchLeverJobs },
  { platform: "ashby", fetch: fetchAshbyJobs },
];

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const query = searchParams.get("q") ?? searchParams.get("query") ?? "";
  const country = normalizeCountryCode(searchParams.get("country"));

  const results = await Promise.allSettled(
    PROVIDERS.map((p) => p.fetch({ query, country }))
  );

  const providers = results.map((result, index) => {
    if (result.status === "fulfilled") {
      return result.value;
    }
    return {
      platform: PROVIDERS[index].platform,
      status: "error" as const,
      jobs: [],
      error:
        result.reason instanceof Error
          ? result.reason.message
          : "Unexpected provider error",
    };
  });

  const jobs = providers.flatMap((p) => p.jobs);

  return NextResponse.json({
    query: query.trim(),
    country,
    total: jobs.length,
    jobs,
    providers: providers.map((p) => ({
      platform: p.platform,
      status: p.status,
      count: p.jobs.length,
      ...(p.error ? { error: p.error } : {}),
    })),
  });
}
