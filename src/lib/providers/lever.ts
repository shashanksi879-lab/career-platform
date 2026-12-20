import { LEVER_BOARDS } from "@/lib/company-boards";
import {
  detectCountryFromLocation,
  detectExperienceLevel,
  detectVisaSponsorship,
  formatOriginalSalary,
  inferWorkplaceMode,
  normalizeJobType,
  toIsoDate,
} from "@/lib/jobs/normalize";
import { fetchBoardsInParallel } from "@/lib/providers/ats-utils";
import type {
  JobProviderQuery,
  ProviderFetchResult,
  ProviderJobCandidate,
} from "@/types/job";

interface LeverRawJob {
  text?: string;
  hostedUrl?: string;
  applyUrl?: string;
  createdAt?: number;
  country?: string | null;
  workplaceType?: string;
  descriptionPlain?: string;
  categories?: {
    commitment?: string;
    department?: string;
    team?: string;
    location?: string;
    allLocations?: string[];
  };
  salaryRange?: {
    currency?: string;
    interval?: string;
    min?: number;
    max?: number;
  };
  salaryDescriptionPlain?: string;
}

/**
 * Fetches open roles from Lever's public Postings API:
 * GET https://api.lever.co/v0/postings/{board}?mode=json
 * Public GET endpoint; no API key required.
 */
export async function fetchLeverJobs(
  params: JobProviderQuery
): Promise<ProviderFetchResult> {
  return fetchBoardsInParallel(
    "lever",
    LEVER_BOARDS,
    params,
    async (entry): Promise<ProviderJobCandidate[]> => {
      const url = `https://api.lever.co/v0/postings/${encodeURIComponent(entry.board)}?mode=json`;
      const response = await fetch(url, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(15000),
        cache: "no-store",
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const rawJobs = (await response.json()) as LeverRawJob[];
      if (!Array.isArray(rawJobs)) return [];

      const candidates: ProviderJobCandidate[] = [];

      for (const raw of rawJobs) {
        const title = raw.text?.trim();
        const applyLink = raw.applyUrl?.trim() || raw.hostedUrl?.trim();
        if (!title || !applyLink) continue;

        const location =
          raw.categories?.location?.trim() ||
          raw.categories?.allLocations?.[0]?.trim() ||
          "Not specified";

        const currency =
          raw.salaryRange?.currency?.trim().toUpperCase() || null;
        const salary = raw.salaryRange
          ? formatOriginalSalary(
              raw.salaryRange.min,
              raw.salaryRange.max,
              currency,
              raw.salaryRange.interval
            )
          : raw.salaryDescriptionPlain?.trim() || null;

        const extraSearch = [
          raw.categories?.team,
          raw.categories?.department,
          raw.descriptionPlain,
        ]
          .filter(Boolean)
          .join(" ");

        candidates.push({
          job: {
            title,
            company: entry.company,
            country: detectCountryFromLocation(location, raw.country),
            location,
            locations: [location],
            salary,
            currency: salary ? currency : null,
            jobType: normalizeJobType(raw.categories?.commitment, title),
            experienceLevel: detectExperienceLevel(title, raw.descriptionPlain),
            remoteOrOnsite: inferWorkplaceMode(
              raw.workplaceType,
              null,
              `${title} ${location}`
            ),
            visaSponsorship: detectVisaSponsorship(raw.descriptionPlain),
            platform: "lever",
            applyLink,
            postedDate: toIsoDate(raw.createdAt),
          },
          searchText: extraSearch,
        });
      }

      return candidates;
    }
  );
}
