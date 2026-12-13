import type {
  JobListing,
  JobProviderQuery,
  ProviderFetchResult,
  WorkplaceMode,
} from "@/types/job";

interface JoobleRawJob {
  title?: string;
  location?: string;
  snippet?: string;
  salary?: string;
  source?: string;
  type?: string;
  link?: string;
  company?: string;
  updated?: string;
}

interface JoobleApiResponse {
  totalCount?: number;
  jobs?: JoobleRawJob[];
}

const JOOBLE_REGIONAL_CONFIG: Record<
  string,
  {
    domain: string;
    countryName: string;
    locationQuery?: string;
    defaultCurrency: string;
  }
> = {
  IN: { domain: "in.jooble.org", countryName: "India", defaultCurrency: "INR" },
  US: {
    domain: "jooble.org",
    countryName: "United States",
    defaultCurrency: "USD",
  },
  GB: {
    domain: "uk.jooble.org",
    countryName: "United Kingdom",
    defaultCurrency: "GBP",
  },
  CA: { domain: "ca.jooble.org", countryName: "Canada", defaultCurrency: "CAD" },
  DE: {
    domain: "de.jooble.org",
    countryName: "Germany",
    defaultCurrency: "EUR",
  },
  SG: {
    domain: "sg.jooble.org",
    countryName: "Singapore",
    defaultCurrency: "SGD",
  },
  AU: {
    domain: "au.jooble.org",
    countryName: "Australia",
    defaultCurrency: "AUD",
  },
  WORLDWIDE: {
    domain: "jooble.org",
    countryName: "Worldwide",
    locationQuery: "",
    defaultCurrency: "USD",
  },
};

function extractCurrency(
  salaryText: string | null,
  fallbackCurrency: string
): string | null {
  if (!salaryText) return null;
  if (/[₹]|INR|Rs\.?/i.test(salaryText)) return "INR";
  if (/£|GBP/i.test(salaryText)) return "GBP";
  if (/€|EUR/i.test(salaryText)) return "EUR";
  if (/S\$|SGD/i.test(salaryText)) return "SGD";
  if (/C\$|CAD/i.test(salaryText)) return "CAD";
  if (/A\$|AUD/i.test(salaryText)) return "AUD";
  if (/\$|USD/i.test(salaryText)) {
    return fallbackCurrency === "CAD" ||
      fallbackCurrency === "AUD" ||
      fallbackCurrency === "SGD"
      ? fallbackCurrency
      : "USD";
  }
  return fallbackCurrency;
}

function inferWorkplaceMode(raw: JoobleRawJob): WorkplaceMode {
  const combined = `${raw.title ?? ""} ${raw.location ?? ""} ${raw.type ?? ""} ${raw.snippet ?? ""}`.toLowerCase();
  if (/\bhybrid\b/.test(combined)) return "Hybrid";
  if (/\b(remote|work from home|wfh)\b/.test(combined)) return "Remote";
  if (/\b(onsite|on-site|in-office)\b/.test(combined)) return "Onsite";
  return "Not specified";
}

function toIsoDate(value?: string): string | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function normalizeJoobleJob(
  raw: JoobleRawJob,
  countryName: string,
  defaultCurrency: string
): JobListing | null {
  const title = raw.title?.trim();
  const applyLink = raw.link?.trim();
  if (!title || !applyLink) return null;

  const salary = raw.salary?.trim() || null;

  return {
    title,
    company: raw.company?.trim() || "Company via Jooble",
    country: countryName,
    location: raw.location?.trim() || countryName,
    salary,
    currency: extractCurrency(salary, defaultCurrency),
    jobType: raw.type?.trim() || null,
    remoteOrOnsite: inferWorkplaceMode(raw),
    visaSponsorship: null,
    platform: "jooble",
    applyLink,
    postedDate: toIsoDate(raw.updated),
  };
}

function redactSecret(text: string, secret: string): string {
  if (!secret) return text;
  return text.split(secret).join("[REDACTED]");
}

function resolveJoobleCredentials(
  country: string,
  regionalDomain: string
): { apiKey: string; candidateDomains: string[] } | null {
  const regionalVarName = `JOOBLE_API_KEY_${country}`;
  const regionalKey = process.env[regionalVarName]?.trim();
  const hasUsableRegionalKey = Boolean(
    regionalKey && !regionalKey.startsWith("your-")
  );

  // Use country-specific key when configured; otherwise fall back to JOOBLE_API_KEY_IN / JOOBLE_API_KEY
  if (hasUsableRegionalKey && country !== "IN") {
    return {
      apiKey: regionalKey!,
      candidateDomains:
        regionalDomain === "jooble.org"
          ? ["jooble.org"]
          : [regionalDomain, "jooble.org"],
    };
  }

  const indiaOrDefaultKey =
    (hasUsableRegionalKey ? regionalKey : undefined) ||
    process.env.JOOBLE_API_KEY_IN?.trim() ||
    process.env.JOOBLE_API_KEY?.trim();

  if (!indiaOrDefaultKey || indiaOrDefaultKey.startsWith("your-")) {
    return null;
  }

  // Jooble keys issued via jooble.org/api/about return 403 on subdomains like in.jooble.org,
  // so try jooble.org first and only fall back to the regional subdomain on 403.
  const candidateDomains =
    regionalDomain === "jooble.org"
      ? ["jooble.org"]
      : ["jooble.org", regionalDomain];

  return { apiKey: indiaOrDefaultKey, candidateDomains };
}

/**
 * Fetches job listings from the official Jooble REST API:
 * POST https://jooble.org/api/{api_key} (or regional domain for regional keys)
 * Body: { keywords, location, page }
 * Free tier: 100 requests/day per key (resets 00:00 UTC).
 */
export async function fetchJoobleJobs({
  query,
  country,
}: JobProviderQuery): Promise<ProviderFetchResult> {
  const region = JOOBLE_REGIONAL_CONFIG[country];
  if (!region) {
    return {
      platform: "jooble",
      status: "skipped",
      jobs: [],
      error: `Jooble does not have a configured regional domain for country "${country}".`,
    };
  }

  const credentials = resolveJoobleCredentials(country, region.domain);
  if (!credentials) {
    const envKeyName =
      country === "IN" ? "JOOBLE_API_KEY_IN" : `JOOBLE_API_KEY_${country}`;
    console.warn(
      `[Jooble] Skipping fetch: ${envKeyName} is not configured in .env.local.`
    );
    return {
      platform: "jooble",
      status: "skipped",
      jobs: [],
      error: `${envKeyName} is not configured in .env.local.`,
    };
  }

  const { apiKey, candidateDomains } = credentials;
  const payload = {
    keywords: query.trim() || "software developer",
    location: region.locationQuery ?? region.countryName,
    page: 1,
  };

  let lastError = "Failed to fetch Jooble jobs";

  for (let i = 0; i < candidateDomains.length; i++) {
    const domain = candidateDomains[i];
    try {
      const endpoint = `https://${domain}/api/${apiKey}`;
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(15000),
        cache: "no-store",
      });

      if (!response.ok) {
        const rawBody = await response.text().catch(() => "");
        const safeSnippet = redactSecret(
          rawBody.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(),
          apiKey
        ).slice(0, 200);
        lastError = `Jooble (${domain}) returned HTTP ${response.status}${safeSnippet ? `: ${safeSnippet}` : ""}`;
        console.error(
          `[Jooble] domain=${domain} country=${country} status=${response.status} error=${safeSnippet || "HTTP error"}`
        );

        // Retry on the next candidate domain only for 403 domain/key mismatches
        if (response.status === 403 && i < candidateDomains.length - 1) {
          continue;
        }

        return {
          platform: "jooble",
          status: "error",
          jobs: [],
          error: `Jooble (${domain}) returned HTTP ${response.status}`,
        };
      }

      const data = (await response.json()) as JoobleApiResponse;
      const rawJobs = Array.isArray(data.jobs) ? data.jobs : [];

      const jobs = rawJobs
        .map((item) =>
          normalizeJoobleJob(item, region.countryName, region.defaultCurrency)
        )
        .filter((job): job is JobListing => job !== null);

      console.info(
        `[Jooble] domain=${domain} country=${country} status=${response.status} totalCount=${data.totalCount ?? rawJobs.length} jobs=${jobs.length}`
      );

      return {
        platform: "jooble",
        status: "ok",
        jobs,
      };
    } catch (err) {
      const message = redactSecret(
        err instanceof Error ? err.message : "Failed to fetch Jooble jobs",
        apiKey
      );
      lastError = message;
      console.error(
        `[Jooble] domain=${domain} country=${country} status=network_error error=${message}`
      );
    }
  }

  return {
    platform: "jooble",
    status: "error",
    jobs: [],
    error: lastError,
  };
}
