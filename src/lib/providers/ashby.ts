import { ASHBY_BOARDS } from "@/lib/company-boards";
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

interface AshbyCompensationComponent {
  compensationType?: string;
  interval?: string;
  currencyCode?: string | null;
  minValue?: number | null;
  maxValue?: number | null;
}

interface AshbyRawJob {
  title?: string;
  location?: string;
  department?: string;
  team?: string;
  isListed?: boolean;
  isRemote?: boolean | null;
  workplaceType?: string;
  employmentType?: string;
  publishedAt?: string;
  jobUrl?: string;
  applyUrl?: string;
  descriptionPlain?: string;
  address?: {
    postalAddress?: {
      addressCountry?: string;
      addressLocality?: string;
      addressRegion?: string;
    };
  };
  compensation?: {
    scrapeableCompensationSalarySummary?: string;
    compensationTiers?: Array<{
      components?: AshbyCompensationComponent[];
    }>;
  };
}

interface AshbyBoardResponse {
  jobs?: AshbyRawJob[];
}

/**
 * Fetches open roles from Ashby's public Job Posting API:
 * GET https://api.ashbyhq.com/posting-api/job-board/{board}?includeCompensation=true
 * Public GET endpoint; no API key required.
 */
export async function fetchAshbyJobs(
  params: JobProviderQuery
): Promise<ProviderFetchResult> {
  return fetchBoardsInParallel(
    "ashby",
    ASHBY_BOARDS,
    params,
    async (entry): Promise<ProviderJobCandidate[]> => {
      const url = `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(entry.board)}?includeCompensation=true`;
      const response = await fetch(url, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(15000),
        cache: "no-store",
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const data = (await response.json()) as AshbyBoardResponse;
      const rawJobs = Array.isArray(data.jobs) ? data.jobs : [];
      const candidates: ProviderJobCandidate[] = [];

      for (const raw of rawJobs) {
        const title = raw.title?.trim();
        const applyLink = raw.applyUrl?.trim() || raw.jobUrl?.trim();
        if (!title || !applyLink) continue;

        const postal = raw.address?.postalAddress;
        const location =
          raw.location?.trim() ||
          [postal?.addressLocality, postal?.addressRegion, postal?.addressCountry]
            .filter(Boolean)
            .join(", ") ||
          "Not specified";

        let salary: string | null = null;
        let currency: string | null = null;

        const salaryComp = raw.compensation?.compensationTiers
          ?.flatMap((tier) => tier.components ?? [])
          .find((comp) => comp.compensationType === "Salary");

        if (salaryComp) {
          currency = salaryComp.currencyCode?.trim().toUpperCase() || null;
          salary = formatOriginalSalary(
            salaryComp.minValue,
            salaryComp.maxValue,
            currency,
            salaryComp.interval
          );
        } else if (raw.compensation?.scrapeableCompensationSalarySummary) {
          salary = raw.compensation.scrapeableCompensationSalarySummary;
        }

        const extraSearch = [raw.department, raw.team, raw.descriptionPlain]
          .filter(Boolean)
          .join(" ");

        candidates.push({
          job: {
            title,
            company: entry.company,
            country: detectCountryFromLocation(location, postal?.addressCountry),
            location,
            locations: [location],
            salary,
            currency,
            jobType: normalizeJobType(raw.employmentType, title),
            experienceLevel: detectExperienceLevel(title, raw.descriptionPlain),
            remoteOrOnsite: inferWorkplaceMode(
              raw.workplaceType,
              raw.isRemote,
              `${title} ${location}`
            ),
            visaSponsorship: detectVisaSponsorship(raw.descriptionPlain),
            platform: "ashby",
            applyLink,
            postedDate: toIsoDate(raw.publishedAt),
          },
          searchText: extraSearch,
          isClosed: raw.isListed === false,
        });
      }

      return candidates;
    }
  );
}
