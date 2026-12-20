import {
  detectCountryFromLocation,
  detectExperienceLevel,
  detectVisaSponsorship,
  formatOriginalSalary,
  normalizeJobType,
  stripHtml,
  toIsoDate,
} from "@/lib/jobs/normalize";
import type {
  JobProviderQuery,
  ProviderFetchResult,
  ProviderJobCandidate,
} from "@/types/job";

interface HimalayasRawJob {
  title?: string;
  companyName?: string;
  applicationLink?: string;
  url?: string;
  employmentType?: string;
  minSalary?: number | null;
  maxSalary?: number | null;
  currency?: string | null;
  salaryPeriod?: string | null;
  locationRestrictions?: string[];
  categories?: string[];
  pubDate?: string | number | null;
  expiryDate?: string | number | null;
  excerpt?: string | null;
  description?: string | null;
}

interface HimalayasApiResponse {
  jobs?: HimalayasRawJob[];
}

function normalizeHimalayasCandidate(
  raw: HimalayasRawJob
): ProviderJobCandidate | null {
  const title = raw.title?.trim();
  const applyLink = raw.applicationLink?.trim() || raw.url?.trim();
  if (!title || !applyLink) return null;

  const restrictions = Array.isArray(raw.locationRestrictions)
    ? raw.locationRestrictions.filter(Boolean)
    : [];

  const location =
    restrictions.length > 0
      ? `Remote (${restrictions.join(", ")})`
      : "Remote (Worldwide)";

  const locations =
    restrictions.length > 0 ? restrictions : ["Remote (Worldwide)"];

  const country =
    restrictions.length === 0
      ? "Worldwide"
      : detectCountryFromLocation(restrictions.join(", "));

  const currency = raw.currency?.trim().toUpperCase() || null;
  const salary = formatOriginalSalary(
    raw.minSalary,
    raw.maxSalary,
    currency,
    raw.salaryPeriod
  );

  const plainDescription = stripHtml(`${raw.excerpt ?? ""} ${raw.description ?? ""}`);
  const categories = Array.isArray(raw.categories)
    ? raw.categories.join(" ")
    : "";

  return {
    job: {
      title,
      company: raw.companyName?.trim() || "Not specified",
      country,
      location,
      locations,
      salary,
      currency,
      jobType: normalizeJobType(raw.employmentType, title),
      experienceLevel: detectExperienceLevel(title, plainDescription),
      remoteOrOnsite: "Remote",
      visaSponsorship: detectVisaSponsorship(plainDescription),
      platform: "himalayas",
      applyLink,
      postedDate: toIsoDate(raw.pubDate),
    },
    // Match against title and tags/skills only, not arbitrary description text
    searchText: categories.trim(),
    expiresAt: toIsoDate(raw.expiryDate),
  };
}

/**
 * Fetches remote job listings from the official Himalayas public API:
 * GET https://himalayas.app/jobs/api/search
 * Terms: visible attribution to himalayas.app and unchanged applicationLink.
 */
export async function fetchHimalayasJobs({
  query,
  country,
}: JobProviderQuery): Promise<ProviderFetchResult> {
  try {
    const url = new URL("https://himalayas.app/jobs/api/search");
    if (query.trim()) {
      url.searchParams.set("q", query.trim());
    }

    if (country === "WORLDWIDE") {
      url.searchParams.set("worldwide", "true");
    } else {
      url.searchParams.set("country", country);
    }

    url.searchParams.set("sort", "recent");
    url.searchParams.set("page", "1");

    const headers: Record<string, string> = {
      Accept: "application/json",
    };

    const apiKey = process.env.HIMALAYAS_API_KEY?.trim();
    if (apiKey && !apiKey.startsWith("optional-")) {
      headers.Authorization = `Bearer ${apiKey}`;
    }

    const response = await fetch(url, {
      headers,
      signal: AbortSignal.timeout(15000),
      cache: "no-store",
    });

    if (!response.ok) {
      return {
        platform: "himalayas",
        status: "error",
        candidates: [],
        error: `Himalayas API returned HTTP ${response.status}`,
      };
    }

    const data = (await response.json()) as HimalayasApiResponse;
    const rawJobs = Array.isArray(data.jobs) ? data.jobs : [];

    const candidates = rawJobs
      .map(normalizeHimalayasCandidate)
      .filter((item): item is ProviderJobCandidate => item !== null);

    return {
      platform: "himalayas",
      status: "ok",
      candidates,
    };
  } catch (err) {
    return {
      platform: "himalayas",
      status: "error",
      candidates: [],
      error:
        err instanceof Error ? err.message : "Failed to fetch Himalayas jobs",
    };
  }
}
