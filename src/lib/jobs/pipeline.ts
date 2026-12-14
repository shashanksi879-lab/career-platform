import { JOB_AGGREGATOR_SETTINGS } from "@/lib/jobs/settings";
import type { JobListing, ProviderJobCandidate } from "@/types/job";

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Checks whether a job is marked closed or older than maxJobAgeDays (default: 60 days).
 */
export function isExpiredOrClosedJob(
  candidate: ProviderJobCandidate,
  maxAgeDays = JOB_AGGREGATOR_SETTINGS.maxJobAgeDays,
  nowMs = Date.now()
): boolean {
  if (candidate.isClosed) return true;

  const title = candidate.job.title.toLowerCase();
  if (
    /\b(position filled|role filled|job closed|no longer accepting)\b/.test(
      title
    ) ||
    /\[(closed|filled)\]|\((closed|filled)\)/i.test(candidate.job.title)
  ) {
    return true;
  }

  if (candidate.expiresAt) {
    const expiryMs = Date.parse(candidate.expiresAt);
    if (!Number.isNaN(expiryMs) && expiryMs < nowMs) {
      return true;
    }
  }

  if (candidate.job.postedDate) {
    const postedMs = Date.parse(candidate.job.postedDate);
    if (!Number.isNaN(postedMs)) {
      const ageMs = nowMs - postedMs;
      if (ageMs > maxAgeDays * MS_PER_DAY) {
        return true;
      }
    }
  }

  return false;
}

function tokenizeQuery(query: string): string[] {
  return query
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * Scores relevance of a job against the search query:
 * - 4: Exact phrase match in job title
 * - 3: All query tokens match in job title
 * - 2: At least one query token matches in title AND remaining tokens match in skills/description
 * - 1: All query tokens match in skills/description/company/location
 * - 0: Does not match (should be dropped)
 */
export function scoreJobRelevance(
  candidate: ProviderJobCandidate,
  query: string
): number {
  const normalizedQuery = query.trim().toLowerCase().replace(/\s+/g, " ");
  if (!normalizedQuery) return 1;

  const tokens = tokenizeQuery(normalizedQuery);
  const titleLower = candidate.job.title.toLowerCase();

  if (titleLower.includes(normalizedQuery)) {
    return 4;
  }

  const allInTitle = tokens.every((t) => titleLower.includes(t));
  if (allInTitle) {
    return 3;
  }

  const extraText =
    `${candidate.searchText ?? ""} ${candidate.job.company} ${candidate.job.location} ${candidate.job.jobType}`.toLowerCase();
  const combined = `${titleLower} ${extraText}`;

  const allInCombined = tokens.every((t) => combined.includes(t));
  if (!allInCombined) {
    return 0;
  }

  const anyInTitle = tokens.some((t) => titleLower.includes(t));
  return anyInTitle ? 2 : 1;
}

function normalizeDedupeSegment(value: string): string {
  return value
    .toLowerCase()
    .replace(/['’‘`]/g, "")
    .replace(/[^a-z0-9\s]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function buildDedupeKey(job: JobListing): string {
  return `${normalizeDedupeSegment(job.company)}::${normalizeDedupeSegment(job.title)}`;
}

function mergeLocationsList(existing: string[], incoming: string[]): string[] {
  const seen = new Set<string>();
  const merged: string[] = [];

  for (const loc of [...existing, ...incoming]) {
    const cleaned = loc.trim();
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(cleaned);
  }

  return merged;
}

function jobRichnessScore(job: JobListing): number {
  let score = 0;
  if (job.salary) score += 4;
  if (job.currency) score += 2;
  if (job.postedDate) score += 2;
  if (job.visaSponsorship !== null) score += 2;
  if (job.company !== "Not specified") score += 2;
  if (job.country !== "Unknown") score += 1;
  if (job.remoteOrOnsite !== "Not specified") score += 1;
  return score;
}

export interface ScoredJobItem {
  job: JobListing;
  relevance: number;
}

function buildLocationSummary(
  locations: string[],
  isRemote: boolean
): string | undefined {
  if (locations.length <= 3) return undefined;

  const indiaIndex = locations.findIndex((loc) => /\bindia\b/i.test(loc));
  const firstPlace = indiaIndex >= 0 ? locations[indiaIndex] : locations[0];
  const remaining = locations.length - 1;

  if (isRemote && !/^remote\b/i.test(firstPlace)) {
    return `Remote (${firstPlace} + ${remaining} more)`;
  }
  return `${firstPlace} + ${remaining} more`;
}

/**
 * Deduplicates jobs by normalized (company + title), keeps the stronger record,
 * merges all unique locations into `locations`, and sorts by relevance then newest.
 */
export function deduplicateAndSortJobs(items: ScoredJobItem[]): JobListing[] {
  const deduped = new Map<string, ScoredJobItem>();

  for (const item of items) {
    const key = buildDedupeKey(item.job);
    const existing = deduped.get(key);

    if (!existing) {
      const initialLocations = mergeLocationsList(
        item.job.locations.length > 0
          ? item.job.locations
          : item.job.location
            ? [item.job.location]
            : [],
        []
      );
      const locationSummary = buildLocationSummary(
        initialLocations,
        item.job.remoteOrOnsite === "Remote"
      );
      deduped.set(key, {
        relevance: item.relevance,
        job: {
          ...item.job,
          locations: initialLocations,
          location: initialLocations[0] ?? item.job.location,
          ...(locationSummary ? { locationSummary } : {}),
        },
      });
      continue;
    }

    const keepIncoming =
      item.relevance > existing.relevance ||
      (item.relevance === existing.relevance &&
        jobRichnessScore(item.job) > jobRichnessScore(existing.job));

    const primary = keepIncoming ? item.job : existing.job;
    const secondary = keepIncoming ? existing.job : item.job;

    const mergedLocations = mergeLocationsList(
      existing.job.locations.length > 0
        ? existing.job.locations
        : [existing.job.location],
      item.job.locations.length > 0
        ? item.job.locations
        : [item.job.location]
    );
    const locationSummary = buildLocationSummary(
      mergedLocations,
      primary.remoteOrOnsite === "Remote"
    );

    deduped.set(key, {
      relevance: Math.max(existing.relevance, item.relevance),
      job: {
        ...primary,
        country: primary.country !== "Unknown" ? primary.country : secondary.country,
        location: mergedLocations.join(" | ") || primary.location,
        locations: mergedLocations,
        ...(locationSummary ? { locationSummary } : {}),
        salary: primary.salary ?? secondary.salary,
        currency: primary.currency ?? secondary.currency,
        visaSponsorship: primary.visaSponsorship ?? secondary.visaSponsorship,
        postedDate: primary.postedDate ?? secondary.postedDate,
      },
    });
  }

  return Array.from(deduped.values())
    .sort((a, b) => {
      if (b.relevance !== a.relevance) {
        return b.relevance - a.relevance;
      }
      const timeA = a.job.postedDate ? Date.parse(a.job.postedDate) : 0;
      const timeB = b.job.postedDate ? Date.parse(b.job.postedDate) : 0;
      return (Number.isNaN(timeB) ? 0 : timeB) - (Number.isNaN(timeA) ? 0 : timeA);
    })
    .map((entry) => entry.job);
}
