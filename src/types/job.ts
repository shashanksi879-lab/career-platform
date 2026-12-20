export type JobPlatform =
  | "himalayas"
  | "jooble"
  | "greenhouse"
  | "lever"
  | "ashby";

export type WorkplaceMode = "Remote" | "Onsite" | "Hybrid" | "Not specified";

export type NormalizedJobType =
  | "Full-time"
  | "Part-time"
  | "Internship"
  | "Contract"
  | "Other";

export type ExperienceLevel =
  | "Fresher/Intern"
  | "0-2 yrs"
  | "3-5 yrs"
  | "5+ yrs"
  | "Not specified";

/**
 * Common job format returned by every provider and /api/jobs.
 */
export interface JobListing {
  title: string;
  company: string;
  country: string;
  location: string;
  locations: string[];
  locationSummary?: string;
  salary: string | null;
  currency: string | null;
  jobType: NormalizedJobType;
  experienceLevel: ExperienceLevel;
  remoteOrOnsite: WorkplaceMode;
  visaSponsorship: boolean | null;
  platform: JobPlatform;
  applyLink: string;
  postedDate: string | null;
}

export interface JobProviderQuery {
  query: string;
  country: string; // 2-letter ISO code (e.g. "IN", "US", "GB") or "WORLDWIDE"
}

/**
 * Internal candidate returned by providers before pipeline filtering/deduplication.
 */
export interface ProviderJobCandidate {
  job: JobListing;
  /** Extra skills/description text used only for relevance scoring and filtering */
  searchText?: string;
  /** Expiration timestamp if provided by the source API */
  expiresAt?: string | null;
  /** Explicit closed/inactive indicator from the source API */
  isClosed?: boolean;
}

export interface ProviderFetchResult {
  platform: JobPlatform;
  status: "ok" | "skipped" | "error";
  candidates: ProviderJobCandidate[];
  cached?: boolean;
  error?: string;
}
