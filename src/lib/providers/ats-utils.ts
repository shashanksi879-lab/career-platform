import type { CompanyBoard } from "@/lib/company-boards";
import type {
  JobListing,
  JobPlatform,
  JobProviderQuery,
  ProviderFetchResult,
  WorkplaceMode,
} from "@/types/job";

const COUNTRY_CONFIG: Record<
  string,
  { name: string; matchers: string[] }
> = {
  IN: {
    name: "India",
    matchers: [
      "india",
      "bengaluru",
      "bangalore",
      "mumbai",
      "delhi",
      "new delhi",
      "ncr",
      "gurgaon",
      "gurugram",
      "noida",
      "hyderabad",
      "pune",
      "chennai",
      "kolkata",
      "ahmedabad",
      "jaipur",
      "kochi",
      "chandigarh",
      "indore",
    ],
  },
  US: {
    name: "United States",
    matchers: [
      "united states",
      "usa",
      "u.s.",
      "san francisco",
      "new york",
      "seattle",
      "austin",
      "boston",
      "chicago",
      "los angeles",
      ", ca",
      ", ny",
      ", tx",
      ", wa",
    ],
  },
  GB: {
    name: "United Kingdom",
    matchers: [
      "united kingdom",
      "uk",
      "u.k.",
      "london",
      "manchester",
      "edinburgh",
      "birmingham",
      "bristol",
      "cambridge",
      "england",
      "scotland",
    ],
  },
  CA: {
    name: "Canada",
    matchers: [
      "canada",
      "toronto",
      "vancouver",
      "montreal",
      "ottawa",
      "waterloo",
      "calgary",
    ],
  },
  DE: {
    name: "Germany",
    matchers: [
      "germany",
      "deutschland",
      "berlin",
      "munich",
      "münchen",
      "hamburg",
      "frankfurt",
    ],
  },
  SG: {
    name: "Singapore",
    matchers: ["singapore"],
  },
  AU: {
    name: "Australia",
    matchers: ["australia", "sydney", "melbourne", "brisbane", "perth"],
  },
  WORLDWIDE: {
    name: "Worldwide",
    matchers: ["worldwide", "anywhere", "global", "distributed", "remote"],
  },
};

export function stripHtml(html?: string | null): string {
  if (!html) return "";
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/\s+/g, " ")
    .trim();
}

export function formatOriginalSalary(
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

  if (!period) return range;
  const lowerPeriod = period.toLowerCase();
  const cleanPeriod = lowerPeriod.includes("year")
    ? "year"
    : lowerPeriod.includes("month")
      ? "month"
      : lowerPeriod.includes("hour")
        ? "hour"
        : null;

  return cleanPeriod ? `${range} / ${cleanPeriod}` : range;
}

export function inferWorkplaceMode(
  rawValue?: string | null,
  isRemoteFlag?: boolean | null,
  fallbackText?: string | null
): WorkplaceMode {
  if (isRemoteFlag === true) return "Remote";
  const combined = `${rawValue ?? ""} ${fallbackText ?? ""}`.toLowerCase();
  if (/\bhybrid\b/.test(combined)) return "Hybrid";
  if (/\b(remote|work from home|wfh|distributed|anywhere)\b/.test(combined)) {
    return "Remote";
  }
  if (/\b(onsite|on-site|in-office|in person)\b/.test(combined)) {
    return "Onsite";
  }
  if (isRemoteFlag === false) return "Onsite";
  return "Not specified";
}

export function detectVisaSponsorship(text?: string | null): boolean | null {
  if (!text) return null;
  const lower = text.toLowerCase();
  if (
    /\b(no visa sponsorship|unable to sponsor|cannot sponsor|without sponsorship|not offer visa sponsorship)\b/.test(
      lower
    )
  ) {
    return false;
  }
  if (
    /\b(visa sponsorship|will sponsor|sponsorship available|sponsorship provided|work permit sponsorship)\b/.test(
      lower
    )
  ) {
    return true;
  }
  return null;
}

export function toIsoDate(value?: string | number | null): string | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

export function matchesCountryFilter(
  locationText: string,
  explicitCountry: string | null | undefined,
  targetCountryCode: string
): boolean {
  const combined = `${locationText} ${explicitCountry ?? ""}`.toLowerCase();
  if (!combined.trim()) return false;

  if (targetCountryCode === "WORLDWIDE") {
    return /\b(worldwide|anywhere|global|distributed|remote)\b/.test(combined);
  }

  // Explicitly allow global/worldwide remote openings for any country filter
  if (/\b(worldwide|anywhere|global)\b/.test(combined)) {
    return true;
  }

  const upperExplicit = explicitCountry?.trim().toUpperCase() ?? "";
  const cfg = COUNTRY_CONFIG[targetCountryCode];
  if (
    upperExplicit === targetCountryCode ||
    (cfg && upperExplicit === cfg.name.toUpperCase())
  ) {
    return true;
  }

  if (!cfg) {
    return combined.includes(targetCountryCode.toLowerCase());
  }

  return cfg.matchers.some((matcher) => {
    if (matcher.length <= 4 && /^[a-z.\s]+$/.test(matcher)) {
      const escaped = matcher.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return new RegExp(`\\b${escaped}\\b`, "i").test(combined);
    }
    return combined.includes(matcher);
  });
}

export function resolveCountryLabel(
  locationText: string,
  explicitCountry: string | null | undefined,
  targetCountryCode: string
): string {
  if (/\b(worldwide|anywhere|global)\b/i.test(locationText)) {
    return "Worldwide";
  }
  if (explicitCountry && explicitCountry.trim()) {
    const upper = explicitCountry.trim().toUpperCase();
    return COUNTRY_CONFIG[upper]?.name ?? explicitCountry.trim();
  }

  for (const [code, cfg] of Object.entries(COUNTRY_CONFIG)) {
    if (code === "WORLDWIDE") continue;
    if (matchesCountryFilter(locationText, null, code)) {
      return cfg.name;
    }
  }

  return COUNTRY_CONFIG[targetCountryCode] &&
    matchesCountryFilter(locationText, null, targetCountryCode)
    ? COUNTRY_CONFIG[targetCountryCode].name
    : locationText;
}

export function matchesQueryText(
  job: JobListing,
  query: string,
  extraDescription = ""
): boolean {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return true;
  const tokens = trimmed.split(/\s+/).filter(Boolean);
  const haystack =
    `${job.title} ${job.company} ${job.location} ${job.jobType ?? ""} ${extraDescription}`.toLowerCase();
  return tokens.every((token) => haystack.includes(token));
}

export interface BoardJobCandidate {
  job: JobListing;
  extraText?: string;
}

const BOARD_CONCURRENCY = 5;

/**
 * Fetches all configured company boards in parallel (with bounded concurrency),
 * skips any board that fails, and filters the collected jobs by search query and target country.
 */
export async function fetchBoardsInParallel(
  platform: JobPlatform,
  boards: CompanyBoard[],
  { query, country }: JobProviderQuery,
  fetchBoard: (board: CompanyBoard) => Promise<BoardJobCandidate[]>
): Promise<ProviderFetchResult> {
  if (boards.length === 0) {
    return {
      platform,
      status: "skipped",
      jobs: [],
      error: `No company boards configured for ${platform}.`,
    };
  }

  const settled: PromiseSettledResult<BoardJobCandidate[]>[] = new Array(
    boards.length
  );
  let nextIndex = 0;

  async function worker() {
    while (nextIndex < boards.length) {
      const current = nextIndex++;
      try {
        const value = await fetchBoard(boards[current]);
        settled[current] = { status: "fulfilled", value };
      } catch (reason) {
        settled[current] = { status: "rejected", reason };
      }
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(BOARD_CONCURRENCY, boards.length) }, () =>
      worker()
    )
  );

  const collected: JobListing[] = [];
  let succeededBoards = 0;

  for (let i = 0; i < settled.length; i++) {
    const result = settled[i];
    if (result.status === "fulfilled") {
      succeededBoards += 1;
      for (const candidate of result.value) {
        if (
          matchesCountryFilter(
            candidate.job.location,
            candidate.job.country,
            country
          ) &&
          matchesQueryText(candidate.job, query, candidate.extraText ?? "")
        ) {
          collected.push(candidate.job);
        }
      }
    } else {
      console.warn(
        `[${platform}] Skipping failed board "${boards[i].board}": ${
          result.reason instanceof Error ? result.reason.message : "Fetch error"
        }`
      );
    }
  }

  if (succeededBoards === 0) {
    return {
      platform,
      status: "error",
      jobs: [],
      error: `All ${platform} company boards failed to respond.`,
    };
  }

  return {
    platform,
    status: "ok",
    jobs: collected,
  };
}
