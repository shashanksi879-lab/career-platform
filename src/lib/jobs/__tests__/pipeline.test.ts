import { describe, expect, it } from "vitest";
import { providerCache } from "../cache";
import { detectCountryFromLocation, normalizeJobType } from "../normalize";
import {
  deduplicateAndSortJobs,
  isExpiredOrClosedJob,
  scoreJobRelevance,
} from "../pipeline";
import { JOB_AGGREGATOR_SETTINGS } from "../settings";
import type { JobListing, ProviderJobCandidate } from "@/types/job";

function makeJob(overrides: Partial<JobListing> = {}): JobListing {
  return {
    title: "Software Engineer",
    company: "Acme Corp",
    country: "India",
    location: "Bengaluru, India",
    locations: ["Bengaluru, India"],
    salary: null,
    currency: null,
    jobType: "Full-time",
    remoteOrOnsite: "Hybrid",
    visaSponsorship: null,
    platform: "greenhouse",
    applyLink: "https://example.com/jobs/1",
    postedDate: "2026-12-10T00:00:00.000Z",
    ...overrides,
  };
}

describe("Country accuracy", () => {
  it("detects country strictly from real location and uses Unknown when unspecified", () => {
    expect(detectCountryFromLocation("Bengaluru, Karnataka")).toBe("India");
    expect(detectCountryFromLocation("USA")).toBe("United States");
    expect(detectCountryFromLocation("London")).toBe("United Kingdom");
    expect(detectCountryFromLocation("Remote (Worldwide)")).toBe("Worldwide");
    expect(detectCountryFromLocation("Remote")).toBe("Unknown");
    expect(detectCountryFromLocation("")).toBe("Unknown");
    expect(detectCountryFromLocation("Location not specified")).toBe("Unknown");
  });
});

describe("Job type normalization", () => {
  it("normalizes into Full-time, Part-time, Internship, Contract, Other and detects Intern/Trainee in title", () => {
    expect(normalizeJobType("full time", "Backend Engineer")).toBe("Full-time");
    expect(normalizeJobType("PART_TIME", "Support Lead")).toBe("Part-time");
    expect(normalizeJobType("Contractor", "UI Designer")).toBe("Contract");
    expect(normalizeJobType("Full-time", "Software Engineer Intern")).toBe(
      "Internship"
    );
    expect(normalizeJobType(null, "Graduate Engineer Trainee")).toBe(
      "Internship"
    );
    expect(normalizeJobType(null, "Product Manager")).toBe("Other");
  });
});

describe("Relevance scoring & sorting", () => {
  it("scores title matches above description matches and drops non-matching jobs", () => {
    const exactTitle: ProviderJobCandidate = {
      job: makeJob({ title: "React Developer" }),
    };
    const descMatch: ProviderJobCandidate = {
      job: makeJob({ title: "Frontend Engineer" }),
      searchText: "Experience with React and TypeScript required",
    };
    const noMatch: ProviderJobCandidate = {
      job: makeJob({ title: "Sales Manager" }),
      searchText: "Manage enterprise accounts",
    };

    expect(scoreJobRelevance(exactTitle, "react")).toBe(4);
    expect(scoreJobRelevance(descMatch, "react")).toBe(1);
    expect(scoreJobRelevance(noMatch, "react")).toBe(0);
  });

  it("sorts by relevance descending then newest postedDate descending", () => {
    const olderTitleMatch = makeJob({
      title: "React Developer",
      company: "Company A",
      postedDate: "2026-12-01T00:00:00.000Z",
    });
    const newerTitleMatch = makeJob({
      title: "React Developer",
      company: "Company B",
      postedDate: "2026-12-12T00:00:00.000Z",
    });
    const newerDescMatch = makeJob({
      title: "Frontend Engineer",
      company: "Company C",
      postedDate: "2026-12-13T00:00:00.000Z",
    });

    const sorted = deduplicateAndSortJobs([
      { job: newerDescMatch, relevance: 1 },
      { job: olderTitleMatch, relevance: 4 },
      { job: newerTitleMatch, relevance: 4 },
    ]);

    expect(sorted.map((j) => j.company)).toEqual([
      "Company B",
      "Company A",
      "Company C",
    ]);
  });
});

describe("Expired and closed job filtering", () => {
  it("removes jobs older than maxJobAgeDays (60) and jobs marked closed", () => {
    const now = Date.parse("2026-12-13T00:00:00.000Z");

    expect(JOB_AGGREGATOR_SETTINGS.maxJobAgeDays).toBe(60);

    const oldJob: ProviderJobCandidate = {
      job: makeJob({ postedDate: "2026-09-01T00:00:00.000Z" }),
    };
    const recentJob: ProviderJobCandidate = {
      job: makeJob({ postedDate: "2026-11-15T00:00:00.000Z" }),
    };
    const closedFlagJob: ProviderJobCandidate = {
      job: makeJob({ postedDate: "2026-12-12T00:00:00.000Z" }),
      isClosed: true,
    };
    const closedTitleJob: ProviderJobCandidate = {
      job: makeJob({
        title: "Backend Engineer [Closed]",
        postedDate: "2026-12-12T00:00:00.000Z",
      }),
    };

    expect(isExpiredOrClosedJob(oldJob, 60, now)).toBe(true);
    expect(isExpiredOrClosedJob(recentJob, 60, now)).toBe(false);
    expect(isExpiredOrClosedJob(closedFlagJob, 60, now)).toBe(true);
    expect(isExpiredOrClosedJob(closedTitleJob, 60, now)).toBe(true);
  });
});

describe("Deduplication with merged locations", () => {
  it("deduplicates same company + title ignoring case/extra spaces and merges locations", () => {
    const job1 = makeJob({
      title: "  Backend   Engineer ",
      company: "Razorpay",
      location: "Bengaluru, India",
      locations: ["Bengaluru, India"],
    });
    const job2 = makeJob({
      title: "backend engineer",
      company: "  razorpay ",
      location: "Hyderabad, India",
      locations: ["Hyderabad, India"],
      salary: "₹25,00,000 / year",
      currency: "INR",
    });

    const merged = deduplicateAndSortJobs([
      { job: job1, relevance: 4 },
      { job: job2, relevance: 4 },
    ]);

    expect(merged).toHaveLength(1);
    expect(merged[0].locations).toEqual([
      "Bengaluru, India",
      "Hyderabad, India",
    ]);
    expect(merged[0].salary).toBe("₹25,00,000 / year");
  });

  it("ignores punctuation and apostrophes when deduplicating", () => {
    const job1 = makeJob({
      title: "DevOp's Engineer",
      company: "Acme Corp.",
      location: "Bengaluru, India",
      locations: ["Bengaluru, India"],
    });
    const job2 = makeJob({
      title: "DevOps Engineer",
      company: "Acme Corp",
      location: "Pune, India",
      locations: ["Pune, India"],
    });

    const merged = deduplicateAndSortJobs([
      { job: job1, relevance: 4 },
      { job: job2, relevance: 4 },
    ]);

    expect(merged).toHaveLength(1);
    expect(merged[0].locations).toEqual(["Bengaluru, India", "Pune, India"]);
  });

  it("adds locationSummary mentioning India first when locations has more than 3 places", () => {
    const remoteMulti = makeJob({
      title: "Platform Engineer",
      company: "GlobalCo",
      remoteOrOnsite: "Remote",
      location: "Remote (USA, UK, Germany, India)",
      locations: ["USA", "UK", "Germany", "India"],
    });

    const result = deduplicateAndSortJobs([{ job: remoteMulti, relevance: 4 }]);
    expect(result[0].locations).toEqual(["USA", "UK", "Germany", "India"]);
    expect(result[0].locationSummary).toBe("Remote (India + 3 more)");
  });
});

describe("Provider 20-minute cache", () => {
  it("caches ok results for 20 minutes and skips caching error results", () => {
    providerCache.clear();
    expect(JOB_AGGREGATOR_SETTINGS.providerCacheTtlMinutes).toBe(20);

    const okKey = providerCache.buildKey("himalayas", "react", "IN");
    const errKey = providerCache.buildKey("jooble", "react", "IN");
    const now = 1_000_000;

    providerCache.set(
      okKey,
      { platform: "himalayas", status: "ok", candidates: [{ job: makeJob() }] },
      20 * 60 * 1000,
      now
    );
    providerCache.set(
      errKey,
      { platform: "jooble", status: "error", candidates: [], error: "timeout" },
      20 * 60 * 1000,
      now
    );

    expect(providerCache.get(okKey, now + 5 * 60 * 1000)?.cached).toBe(true);
    expect(providerCache.get(okKey, now + 21 * 60 * 1000)).toBeNull();
    expect(providerCache.get(errKey, now + 1000)).toBeNull();
  });
});
