import type {
  ExperienceLevel,
  NormalizedJobType,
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
      "coimbatore",
      "thiruvananthapuram",
      "surat",
      "nagpur",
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
      "denver",
      "atlanta",
      "miami",
      "california",
      "texas",
      ", ca",
      ", ny",
      ", tx",
      ", wa",
      ", ma",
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
  FR: {
    name: "France",
    matchers: ["france", "paris", "lyon"],
  },
  NL: {
    name: "Netherlands",
    matchers: ["netherlands", "amsterdam", "rotterdam"],
  },
  IE: {
    name: "Ireland",
    matchers: ["ireland", "dublin"],
  },
  JP: {
    name: "Japan",
    matchers: ["japan", "tokyo", "osaka"],
  },
  AE: {
    name: "United Arab Emirates",
    matchers: ["united arab emirates", "uae", "dubai", "abu dhabi"],
  },
};

function matchesTokenList(textLower: string, matchers: string[]): boolean {
  return matchers.some((matcher) => {
    if (matcher.length <= 4 && /^[a-z.\s]+$/.test(matcher)) {
      const escaped = matcher.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return new RegExp(`\\b${escaped}\\b`, "i").test(textLower);
    }
    return textLower.includes(matcher);
  });
}

/**
 * Determines the real country strictly from the job's actual location (and optional ISO code).
 * Never defaults to India or the searched country when unknown; returns "Unknown" instead.
 */
export function detectCountryFromLocation(
  locationText?: string | null,
  explicitCountryCode?: string | null
): string {
  const loc = (locationText ?? "").trim();
  const locLower = loc.toLowerCase();

  // Check explicit location text first so real location always wins
  if (locLower && locLower !== "location not specified") {
    for (const cfg of Object.values(COUNTRY_CONFIG)) {
      if (matchesTokenList(locLower, cfg.matchers)) {
        return cfg.name;
      }
    }

    // Check explicit ISO country codes embedded in location like "Remote, IN" or "Bangalore, IN"
    if (/\bIN\b/.test(loc) && !/\b(?:in\s+[a-z]+|located\s+in)\b/i.test(loc)) {
      return "India";
    }
    if (/\bUS\b/.test(loc)) return "United States";
    if (/\bUK\b/.test(loc)) return "United Kingdom";
  }

  // Next check an explicit ISO code or country field from the API (e.g. Lever/Ashby)
  if (explicitCountryCode && explicitCountryCode.trim()) {
    const trimmed = explicitCountryCode.trim();
    const upper = trimmed.toUpperCase();
    if (COUNTRY_CONFIG[upper]) {
      return COUNTRY_CONFIG[upper].name;
    }
    const byName = Object.values(COUNTRY_CONFIG).find(
      (c) => c.name.toUpperCase() === upper
    );
    if (byName) return byName.name;
    if (!/^(unknown|not specified|n\/a|worldwide|remote)$/i.test(trimmed)) {
      return trimmed;
    }
  }

  if (/\b(worldwide|anywhere|global)\b/i.test(loc)) {
    return "Worldwide";
  }

  return "Unknown";
}

/**
 * Checks if a job's real location/country matches the user's requested country filter.
 */
export function matchesCountryFilter(
  locationText: string,
  detectedCountry: string,
  targetCountryCode: string
): boolean {
  const locLower = locationText.toLowerCase();
  const countryLower = detectedCountry.toLowerCase();

  if (targetCountryCode === "WORLDWIDE") {
    return (
      countryLower === "worldwide" ||
      /\b(worldwide|anywhere|global|distributed|remote)\b/.test(locLower)
    );
  }

  // Worldwide/global remote jobs are eligible for any country filter
  if (
    countryLower === "worldwide" ||
    /\b(worldwide|anywhere|global)\b/.test(locLower)
  ) {
    return true;
  }

  const targetCfg = COUNTRY_CONFIG[targetCountryCode];
  if (!targetCfg) {
    return countryLower === targetCountryCode.toLowerCase();
  }

  if (countryLower === targetCfg.name.toLowerCase()) {
    return true;
  }

  return matchesTokenList(locLower, targetCfg.matchers);
}

/**
 * Normalizes job type strictly into: Full-time, Part-time, Internship, Contract, Other.
 * Always detects internships from the title as well (e.g. "Intern", "Trainee").
 */
export function normalizeJobType(
  rawType?: string | null,
  title?: string | null
): NormalizedJobType {
  const titleText = (title ?? "").toLowerCase();
  const typeText = (rawType ?? "").toLowerCase().replace(/[_-]+/g, " ");

  if (
    /\b(intern|internship|interns|trainee|apprentice|co-op|coop)\b/i.test(
      titleText
    ) ||
    /\b(intern|internship|trainee|apprentice|co-op|coop)\b/i.test(typeText)
  ) {
    return "Internship";
  }

  if (
    /\b(full\s*time|permanent|regular)\b/i.test(typeText) ||
    /\b(full\s*time)\b/i.test(titleText)
  ) {
    return "Full-time";
  }

  if (
    /\b(part\s*time)\b/i.test(typeText) ||
    /\b(part\s*time)\b/i.test(titleText)
  ) {
    return "Part-time";
  }

  if (
    /\b(contract|contractor|freelance|consultant|consulting|temporary|temp)\b/i.test(
      typeText
    ) ||
    /\b(contract|contractor|freelance)\b/i.test(titleText)
  ) {
    return "Contract";
  }

  return "Other";
}

/**
 * Detects experience level from job title first, then description/skills text.
 */
export function detectExperienceLevel(
  title?: string | null,
  text?: string | null
): ExperienceLevel {
  const combined = `${title ?? ""} ${text ?? ""}`.toLowerCase();

  if (
    /\b(intern|internship|trainee|fresher|graduate|entry[\s-]*level|apprentice|co-op|coop|0[\s-]*[-–]\s*1\s*y(ea)?rs?)\b/i.test(
      combined
    )
  ) {
    return "Fresher/Intern";
  }

  if (
    /\b(5\+|6\+|7\+|8\+|10\+|[5-9]\s*[-–]\s*\d+\s*y(ea)?rs?|staff|principal|distinguished|architect|director|vp|head of)\b/i.test(
      combined
    )
  ) {
    return "5+ yrs";
  }

  if (
    /\b(3\+|4\+|3\s*[-–]\s*5\s*y(ea)?rs?|senior|sr\.?|lead)\b/i.test(combined)
  ) {
    return "3-5 yrs";
  }

  if (
    /\b(0\s*[-–]\s*2\s*y(ea)?rs?|1\s*[-–]\s*2\s*y(ea)?rs?|1\+|2\+|junior|jr\.?|associate|sde[\s-]*1|sde[\s-]*i)\b/i.test(
      combined
    )
  ) {
    return "0-2 yrs";
  }

  return "Not specified";
}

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
  const parsed =
    typeof value === "number" && value < 1e12
      ? new Date(value * 1000)
      : new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}
