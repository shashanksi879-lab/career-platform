export type JobPlatform =
  | "himalayas"
  | "jooble"
  | "greenhouse"
  | "lever"
  | "ashby";

export type WorkplaceMode = "Remote" | "Onsite" | "Hybrid" | "Not specified";

/**
 * Common job format returned by every provider.
 */
export interface JobListing {
  title: string;
  company: string;
  country: string;
  location: string;
  salary: string | null;
  currency: string | null;
  jobType: string | null;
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

export interface ProviderFetchResult {
  platform: JobPlatform;
  status: "ok" | "skipped" | "error";
  jobs: JobListing[];
  error?: string;
}
