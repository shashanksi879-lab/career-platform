import { NextRequest, NextResponse } from "next/server";
import { providerCache } from "@/lib/jobs/cache";
import {
  deduplicateAndSortJobs,
  isExpiredOrClosedJob,
  scoreJobRelevance,
  type ScoredJobItem,
} from "@/lib/jobs/pipeline";
import { JOB_AGGREGATOR_SETTINGS } from "@/lib/jobs/settings";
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
  const companyFilter = (searchParams.get("company") ?? "").trim().toLowerCase();
  const locationFilter = (searchParams.get("location") ?? "").trim().toLowerCase();
  const experienceFilter = (searchParams.get("experienceLevel") ?? "").trim();
  const nowMs = Date.now();
  const maxAgeDays = JOB_AGGREGATOR_SETTINGS.maxJobAgeDays;

  const results = await Promise.allSettled(
    PROVIDERS.map(async (provider): Promise<ProviderFetchResult> => {
      const cacheKey = providerCache.buildKey(provider.platform, query, country);
      const cached = providerCache.get(cacheKey, nowMs);
      if (cached) {
        return cached;
      }

      const fresh = await provider.fetch({ query, country });
      providerCache.set(cacheKey, fresh);
      return fresh;
    })
  );

  const scoredItems: ScoredJobItem[] = [];
  let expiredOrClosedRemoved = 0;
  let irrelevantRemoved = 0;

  const providerStatuses = results.map((result, index) => {
    const fallbackPlatform = PROVIDERS[index].platform;

    if (result.status !== "fulfilled") {
      return {
        platform: fallbackPlatform,
        status: "error" as const,
        count: 0,
        cached: false,
        error:
          result.reason instanceof Error
            ? result.reason.message
            : "Unexpected provider error",
      };
    }

    const providerResult = result.value;
    if (providerResult.status === "error") {
      console.error(
        `[jobs] provider=${providerResult.platform} error=${providerResult.error ?? "unknown"}`
      );
    }
    let validCount = 0;

    for (const candidate of providerResult.candidates) {
      if (isExpiredOrClosedJob(candidate, maxAgeDays, nowMs)) {
        expiredOrClosedRemoved += 1;
        continue;
      }

      const relevance = scoreJobRelevance(candidate, query);
      if (relevance === 0) {
        irrelevantRemoved += 1;
        continue;
      }

      validCount += 1;
      scoredItems.push({ job: candidate.job, relevance });
    }

    return {
      platform: providerResult.platform,
      status: providerResult.status,
      count: validCount,
      cached: Boolean(providerResult.cached),
      ...(providerResult.error ? { error: providerResult.error } : {}),
    };
  });

  const jobs = deduplicateAndSortJobs(scoredItems).filter((job) => {
    if (companyFilter && !job.company.toLowerCase().includes(companyFilter)) {
      return false;
    }
    if (locationFilter) {
      const locHaystack = `${job.location} ${job.locationSummary ?? ""} ${job.locations.join(" ")}`.toLowerCase();
      if (!locHaystack.includes(locationFilter)) return false;
    }
    if (
      experienceFilter &&
      experienceFilter !== "all" &&
      job.experienceLevel !== experienceFilter
    ) {
      return false;
    }
    return true;
  });

  return NextResponse.json({
    query: query.trim(),
    country,
    total: jobs.length,
    rawValidCount: scoredItems.length,
    duplicatesMerged: scoredItems.length - jobs.length,
    expiredOrClosedRemoved,
    irrelevantRemoved,
    settings: {
      maxJobAgeDays: maxAgeDays,
      providerCacheTtlMinutes: JOB_AGGREGATOR_SETTINGS.providerCacheTtlMinutes,
    },
    jobs,
    providers: providerStatuses,
  });
}
