import type {
  JobListing,
  JobProviderQuery,
  ProviderFetchResult,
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
  pubDate?: string | number | null;
  expiryDate?: string | number | null;
  excerpt?: string | null;
  description?: string | null;
}

interface HimalayasApiResponse {
  jobs?: HimalayasRawJob[];
}

const COUNTRY_NAMES: Record<string, string> = {
  IN: "India",
  US: "United States",
  GB: "United Kingdom",
  CA: "Canada",
  DE: "Germany",
  SG: "Singapore",
  AU: "Australia",
  WORLDWIDE: "Worldwide",
};

function formatOriginalSalary(
  min?: number | null,
  max?: number | null,
  currency?: string | null,
  period?: string | null
): string | null {
  const hasMin = typeof min === "number" && Number.isFinite(min) && min > 0;
  const hasMax = typeof max === "number" && Number.isFinite(max) && max > 0;
  if (!hasMin && !hasMax) return null;

  const code = currency?.trim().toUpperCase() || null;
  const locale = code === "INR" ? "en-IN" : "en-US";

  const formatNum = (value: number) => {
    if (!code) return value.toLocaleString(locale);
    try {
      return new Intl.NumberFormat(locale, {
        style: "currency",
        currency: code,
        maximumFractionDigits: 0,
      }).format(value);
    } catch {
      return `${code} ${value.toLocaleString(locale)}`;
    }
  };

  const range =
    hasMin && hasMax && min !== max
      ? `${formatNum(Math.min(min!, max!))} - ${formatNum(Math.max(min!, max!))}`
      : formatNum((hasMin ? min : max)!);

  return period ? `${range} / ${period}` : range;
}

function parseHimalayasDate(value?: string | number | null): string | null {
  if (value === null || value === undefined || value === "") return null;
  const date =
    typeof value === "number" && value < 1e12
      ? new Date(value * 1000)
      : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function detectVisaSponsorship(text: string): boolean | null {
  if (!text) return null;
  const lower = text.toLowerCase();
  if (/\b(no visa sponsorship|unable to sponsor|cannot sponsor|without sponsorship)\b/.test(lower)) {
    return false;
  }
  if (/\b(visa sponsorship|will sponsor|sponsorship available|sponsorship provided)\b/.test(lower)) {
    return true;
  }
  return null;
}

function normalizeHimalayasJob(
  raw: HimalayasRawJob,
  countryCode: string
): JobListing | null {
  const title = raw.title?.trim();
  // Himalayas API terms require using the exact applicationLink unchanged
  const applyLink = raw.applicationLink?.trim() || raw.url?.trim();
  if (!title || !applyLink) return null;

  const restrictions = Array.isArray(raw.locationRestrictions)
    ? raw.locationRestrictions.filter(Boolean)
    : [];

  const targetCountryName = COUNTRY_NAMES[countryCode] ?? countryCode;
  const location =
    restrictions.length > 0
      ? `Remote (${restrictions.join(", ")})`
      : "Remote (Worldwide)";

  const country =
    restrictions.length === 0
      ? "Worldwide"
      : restrictions.some(
            (r) =>
              r.toUpperCase() === countryCode ||
              r.toLowerCase() === targetCountryName.toLowerCase()
          )
        ? targetCountryName
        : restrictions[0];

  const currency = raw.currency?.trim().toUpperCase() || null;
  const salary = formatOriginalSalary(
    raw.minSalary,
    raw.maxSalary,
    currency,
    raw.salaryPeriod
  );

  const descriptionText = `${raw.excerpt ?? ""} ${raw.description ?? ""}`.replace(
    /<[^>]+>/g,
    " "
  );

  return {
    title,
    company: raw.companyName?.trim() || "Unknown Company",
    country,
    location,
    salary,
    currency,
    jobType: raw.employmentType?.trim() || null,
    remoteOrOnsite: "Remote",
    visaSponsorship: detectVisaSponsorship(descriptionText),
    platform: "himalayas",
    applyLink,
    postedDate: parseHimalayasDate(raw.pubDate),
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
        jobs: [],
        error: `Himalayas API returned HTTP ${response.status}`,
      };
    }

    const data = (await response.json()) as HimalayasApiResponse;
    const rawJobs = Array.isArray(data.jobs) ? data.jobs : [];

    // Filter out already-expired jobs per Himalayas API guidelines
    const nowMs = Date.now();
    const activeRawJobs = rawJobs.filter((item) => {
      if (!item.expiryDate) return true;
      const expiryIso = parseHimalayasDate(item.expiryDate);
      if (!expiryIso) return true;
      return Date.parse(expiryIso) >= nowMs;
    });

    const jobs = activeRawJobs
      .map((item) => normalizeHimalayasJob(item, country))
      .filter((job): job is JobListing => job !== null);

    return {
      platform: "himalayas",
      status: "ok",
      jobs,
    };
  } catch (err) {
    return {
      platform: "himalayas",
      status: "error",
      jobs: [],
      error: err instanceof Error ? err.message : "Failed to fetch Himalayas jobs",
    };
  }
}
