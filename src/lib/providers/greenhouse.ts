import { GREENHOUSE_BOARDS } from "@/lib/company-boards";
import {
  detectCountryFromLocation,
  detectExperienceLevel,
  detectVisaSponsorship,
  formatOriginalSalary,
  inferWorkplaceMode,
  normalizeJobType,
  stripHtml,
  toIsoDate,
} from "@/lib/jobs/normalize";
import { fetchBoardsInParallel } from "@/lib/providers/ats-utils";
import type {
  JobProviderQuery,
  ProviderFetchResult,
  ProviderJobCandidate,
} from "@/types/job";

interface GreenhousePayRange {
  min_cents?: number | null;
  max_cents?: number | null;
  currency_type?: string | null;
}

interface GreenhouseRawJob {
  title?: string;
  absolute_url?: string;
  updated_at?: string;
  first_published?: string;
  location?: { name?: string };
  offices?: Array<{ name?: string; location?: string }>;
  departments?: Array<{ name?: string }>;
  content?: string;
  pay_input_ranges?: GreenhousePayRange[];
  metadata?: Array<{ name?: string; value?: unknown }>;
}

interface GreenhouseBoardResponse {
  jobs?: GreenhouseRawJob[];
}

/**
 * Fetches open roles from Greenhouse's public Job Board API:
 * GET https://boards-api.greenhouse.io/v1/boards/{board}/jobs
 * Public GET endpoint; no API key required.
 */
export async function fetchGreenhouseJobs(
  params: JobProviderQuery
): Promise<ProviderFetchResult> {
  return fetchBoardsInParallel(
    "greenhouse",
    GREENHOUSE_BOARDS,
    params,
    async (entry): Promise<ProviderJobCandidate[]> => {
      const url = `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(entry.board)}/jobs`;
      const response = await fetch(url, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(15000),
        cache: "no-store",
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const data = (await response.json()) as GreenhouseBoardResponse;
      const rawJobs = Array.isArray(data.jobs) ? data.jobs : [];
      const candidates: ProviderJobCandidate[] = [];

      for (const raw of rawJobs) {
        const title = raw.title?.trim();
        const applyLink = raw.absolute_url?.trim();
        if (!title || !applyLink) continue;

        const officeLoc = raw.offices
          ?.map((o) => o.location || o.name)
          .find((val) => Boolean(val && val.trim()));

        const location =
          raw.location?.name?.trim() || officeLoc?.trim() || "Not specified";

        const plainDescription = stripHtml(raw.content);
        const departments = (raw.departments ?? [])
          .map((d) => d.name)
          .filter(Boolean)
          .join(" ");

        let salary: string | null = null;
        let currency: string | null = null;
        const pay = raw.pay_input_ranges?.[0];
        if (pay && (pay.min_cents || pay.max_cents)) {
          currency = pay.currency_type?.trim().toUpperCase() || null;
          salary = formatOriginalSalary(
            pay.min_cents ? pay.min_cents / 100 : null,
            pay.max_cents ? pay.max_cents / 100 : null,
            currency,
            "year"
          );
        }

        const employmentMeta = raw.metadata?.find((m) =>
          /employment|type|commitment/i.test(m.name ?? "")
        );
        const rawJobType =
          typeof employmentMeta?.value === "string"
            ? employmentMeta.value.trim()
            : null;

        candidates.push({
          job: {
            title,
            company: entry.company,
            country: detectCountryFromLocation(location),
            location,
            locations: [location],
            salary,
            currency,
            jobType: normalizeJobType(rawJobType, title),
            experienceLevel: detectExperienceLevel(title, plainDescription),
            remoteOrOnsite: inferWorkplaceMode(
              null,
              null,
              `${title} ${location}`
            ),
            visaSponsorship: detectVisaSponsorship(plainDescription),
            platform: "greenhouse",
            applyLink,
            postedDate: toIsoDate(raw.first_published || raw.updated_at),
          },
          searchText: `${departments} ${plainDescription}`.trim(),
        });
      }

      return candidates;
    }
  );
}
