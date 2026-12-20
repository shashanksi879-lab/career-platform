"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { computeJobMatch, type JobMatchScore } from "@/lib/matching/score";
import { createClient } from "@/lib/supabase/client";
import type {
  ExperienceLevel,
  JobListing,
  JobPlatform,
  NormalizedJobType,
  WorkplaceMode,
} from "@/types/job";
import type { ResumeRecord } from "@/types/resume";

interface JobMatchExplanation {
  matchedSkills: string[];
  missingSkills: string[];
  explanation: string;
  titleOnly?: boolean;
}

interface ProviderStatus {
  platform: JobPlatform;
  status: "ok" | "skipped" | "error";
  count: number;
  cached?: boolean;
  error?: string;
}

interface JobsApiResponse {
  query: string;
  country: string;
  total: number;
  jobs: JobListing[];
  providers: ProviderStatus[];
}

const COUNTRIES = [
  { code: "IN", label: "India" },
  { code: "US", label: "United States" },
  { code: "GB", label: "United Kingdom" },
  { code: "CA", label: "Canada" },
  { code: "DE", label: "Germany" },
  { code: "SG", label: "Singapore" },
  { code: "AU", label: "Australia" },
  { code: "WORLDWIDE", label: "Worldwide / Remote" },
];

const PLATFORM_LABELS: Record<JobPlatform, { name: string; badge: string }> = {
  himalayas: { name: "Himalayas", badge: "bg-indigo-50 text-indigo-700 border-indigo-200" },
  jooble: { name: "Jooble", badge: "bg-sky-50 text-sky-700 border-sky-200" },
  greenhouse: { name: "Greenhouse", badge: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  lever: { name: "Lever", badge: "bg-cyan-50 text-cyan-700 border-cyan-200" },
  ashby: { name: "Ashby", badge: "bg-violet-50 text-violet-700 border-violet-200" },
};

function formatRelativeDate(iso: string | null): string {
  if (!iso) return "Recent";
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return "Recent";
  const diffDays = Math.floor((Date.now() - ms) / (1000 * 60 * 60 * 24));
  if (diffDays <= 0) return "Today";
  if (diffDays === 1) return "1 day ago";
  return `${diffDays} days ago`;
}

function getJobKey(job: JobListing): string {
  return job.id || job.applyLink || `${job.platform}:${job.company}:${job.title}`;
}

export function JobSearchClient({ userId = null }: { userId?: string | null }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [country, setCountry] = useState("IN");
  const [companyFilter, setCompanyFilter] = useState("");
  const [locationFilter, setLocationFilter] = useState("");
  const [experienceLevel, setExperienceLevel] = useState<"all" | ExperienceLevel>("all");
  const [jobType, setJobType] = useState<"all" | NormalizedJobType>("all");
  const [workplace, setWorkplace] = useState<"all" | WorkplaceMode>("all");
  const [platform, setPlatform] = useState<"all" | JobPlatform>("all");
  const [maxDays, setMaxDays] = useState<"all" | "7" | "30" | "60">("60");
  const [sortBy, setSortBy] = useState<"relevance" | "newest" | "best_match">("relevance");
  const [showMoreFilters, setShowMoreFilters] = useState(false);

  const [data, setData] = useState<JobsApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savedLinks, setSavedLinks] = useState<Set<string>>(new Set());
  const [savingLink, setSavingLink] = useState<string | null>(null);
  const [resumes, setResumes] = useState<ResumeRecord[]>([]);
  const [activeResumeId, setActiveResumeId] = useState<string>("");
  const [matchExplanations, setMatchExplanations] = useState<Record<string, JobMatchExplanation>>({});
  const [explainingJobId, setExplainingJobId] = useState<string | null>(null);
  const [explainErrors, setExplainErrors] = useState<Record<string, string>>({});

  const fetchJobs = useCallback(
    async (
      q: string,
      c: string,
      opts?: { company?: string; location?: string; experienceLevel?: string }
    ) => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({ country: c });
        if (q.trim()) params.set("q", q.trim());
        if (opts?.company?.trim()) params.set("company", opts.company.trim());
        if (opts?.location?.trim()) params.set("location", opts.location.trim());
        if (opts?.experienceLevel && opts.experienceLevel !== "all") {
          params.set("experienceLevel", opts.experienceLevel);
        }
        const res = await fetch(`/api/jobs?${params.toString()}`);
        if (!res.ok) throw new Error(`Request failed (${res.status})`);
        const json = (await res.json()) as JobsApiResponse;
        setData(json);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load jobs.");
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    void fetchJobs("", "IN");
  }, [fetchJobs]);

  useEffect(() => {
    if (!userId) return;
    const supabase = createClient();
    supabase
      .from("applications")
      .select("apply_link")
      .then(({ data: rows }) => {
        if (rows) {
          setSavedLinks(new Set(rows.map((r) => r.apply_link as string)));
        }
      });

    supabase
      .from("resumes")
      .select("id, user_id, title, content, created_at")
      .order("created_at", { ascending: false })
      .then(({ data: resumeRows }) => {
        if (resumeRows && resumeRows.length > 0) {
          const typed = resumeRows as ResumeRecord[];
          setResumes(typed);
          setActiveResumeId((prev) => prev || typed[0].id);
        }
      });
  }, [userId]);

  const activeResume = useMemo(
    () => resumes.find((r) => r.id === activeResumeId) ?? null,
    [resumes, activeResumeId]
  );

  const matchMap = useMemo(() => {
    const map = new Map<string, JobMatchScore>();
    if (!activeResume || !data?.jobs) return map;
    for (const job of data.jobs) {
      map.set(
        getJobKey(job),
        computeJobMatch(activeResume.content, {
          title: job.title,
          description: job.description,
        })
      );
    }
    return map;
  }, [activeResume, data?.jobs]);

  const handleExplainMatch = async (job: JobListing) => {
    if (!activeResume) return;
    const jobKey = getJobKey(job);
    setExplainingJobId(jobKey);
    setExplainErrors((prev) => {
      const next = { ...prev };
      delete next[jobKey];
      return next;
    });
    try {
      const res = await fetch("/api/jobs/match-explain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          resumeId: activeResume.id,
          jobId: jobKey,
          jobTitle: job.title,
          company: job.company,
          jobDescription: job.description ?? "",
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setExplainErrors((prev) => ({
          ...prev,
          [jobKey]: json.error || "Could not explain match.",
        }));
      } else {
        setMatchExplanations((prev) => ({
          ...prev,
          [jobKey]: {
            matchedSkills: Array.isArray(json.matchedSkills) ? json.matchedSkills : [],
            missingSkills: Array.isArray(json.missingSkills) ? json.missingSkills : [],
            explanation: typeof json.explanation === "string" ? json.explanation : "",
            titleOnly: Boolean(json.titleOnly),
          },
        }));
      }
    } catch {
      setExplainErrors((prev) => ({
        ...prev,
        [jobKey]: "Network error explaining match.",
      }));
    } finally {
      setExplainingJobId(null);
    }
  };

  const handleSaveJob = async (job: JobListing) => {
    if (!userId) {
      router.push("/login");
      return;
    }
    if (savedLinks.has(job.applyLink)) return;
    setSavingLink(job.applyLink);
    try {
      const supabase = createClient();
      const { error: insertError } = await supabase.from("applications").insert({
        user_id: userId,
        title: job.title,
        company: job.company,
        location: job.locationSummary || job.location,
        salary: job.salary,
        currency: job.currency,
        job_type: job.jobType,
        platform: job.platform,
        apply_link: job.applyLink,
        status: "Saved",
      });
      if (!insertError) {
        setSavedLinks((prev) => new Set(prev).add(job.applyLink));
      }
    } finally {
      setSavingLink(null);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void fetchJobs(query, country, {
      company: companyFilter,
      location: locationFilter,
      experienceLevel,
    });
  };

  const filteredJobs = useMemo(() => {
    const list = data?.jobs ?? [];
    const now = Date.now();
    const daysLimit = maxDays === "all" ? null : Number(maxDays);
    const compNeedle = companyFilter.trim().toLowerCase();
    const locNeedle = locationFilter.trim().toLowerCase();

    const filtered = list.filter((job) => {
      if (compNeedle && !job.company.toLowerCase().includes(compNeedle)) return false;
      if (locNeedle) {
        const locHaystack = `${job.location} ${job.locationSummary ?? ""} ${job.locations.join(" ")}`.toLowerCase();
        if (!locHaystack.includes(locNeedle)) return false;
      }
      if (experienceLevel !== "all" && job.experienceLevel !== experienceLevel) return false;
      if (jobType !== "all" && job.jobType !== jobType) return false;
      if (workplace !== "all" && job.remoteOrOnsite !== workplace) return false;
      if (platform !== "all" && job.platform !== platform) return false;
      if (daysLimit && job.postedDate) {
        const postedMs = Date.parse(job.postedDate);
        if (!Number.isNaN(postedMs)) {
          const ageDays = (now - postedMs) / (1000 * 60 * 60 * 24);
          if (ageDays > daysLimit) return false;
        }
      }
      return true;
    });

    if (sortBy === "best_match") {
      return [...filtered].sort((a, b) => {
        const sA = matchMap.get(getJobKey(a))?.score ?? -1;
        const sB = matchMap.get(getJobKey(b))?.score ?? -1;
        return sB - sA;
      });
    }

    if (sortBy === "newest") {
      return [...filtered].sort((a, b) => {
        const tA = a.postedDate ? Date.parse(a.postedDate) : 0;
        const tB = b.postedDate ? Date.parse(b.postedDate) : 0;
        return (Number.isNaN(tB) ? 0 : tB) - (Number.isNaN(tA) ? 0 : tA);
      });
    }
    return filtered;
  }, [
    companyFilter,
    data?.jobs,
    experienceLevel,
    jobType,
    locationFilter,
    matchMap,
    maxDays,
    platform,
    sortBy,
    workplace,
  ]);

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
      <header className="mb-6 rounded-3xl bg-gradient-to-br from-indigo-600 via-violet-600 to-indigo-700 p-6 text-white shadow-lg shadow-indigo-500/20 sm:p-8">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          Find your next role, matched to your resume
        </h1>
        <p className="mt-1.5 text-sm text-indigo-100">
          Search jobs and internships across India and global remote boards.
        </p>
      </header>

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-sm sm:p-5">
        <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-12">
          <div className="sm:col-span-5">
            <label htmlFor="search-q" className="mb-1 block text-xs font-medium text-[var(--muted)]">
              Role or skills
            </label>
            <input
              id="search-q"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="e.g. React, Backend, Intern"
              className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 text-sm text-[var(--text)] placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-3">
            <label htmlFor="search-country" className="mb-1 block text-xs font-medium text-[var(--muted)]">
              Country
            </label>
            <select
              id="search-country"
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm text-[var(--text)] focus:border-[var(--accent)] focus:outline-none"
            >
              {COUNTRIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-end gap-2 sm:col-span-4">
            <button
              type="submit"
              disabled={loading}
              className="min-h-11 flex-1 rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-60"
            >
              {loading ? "Searching..." : "Search"}
            </button>
            <button
              type="button"
              onClick={() => setShowMoreFilters((v) => !v)}
              className="min-h-11 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 text-xs font-semibold text-[var(--text)] transition hover:opacity-80"
            >
              {showMoreFilters ? "Hide filters" : "More filters"}
            </button>
          </div>

          {showMoreFilters && (
            <div className="grid grid-cols-1 gap-3 border-t border-[var(--border)] pt-3 sm:col-span-12 sm:grid-cols-2 lg:grid-cols-4">
              <input
                type="text"
                value={companyFilter}
                onChange={(e) => setCompanyFilter(e.target.value)}
                placeholder="Filter by company"
                className="min-h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs text-[var(--text)] placeholder:text-[var(--muted)]"
              />
              <input
                type="text"
                value={locationFilter}
                onChange={(e) => setLocationFilter(e.target.value)}
                placeholder="Filter by city/location"
                className="min-h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs text-[var(--text)] placeholder:text-[var(--muted)]"
              />
              <select
                aria-label="Experience level"
                value={experienceLevel}
                onChange={(e) => setExperienceLevel(e.target.value as "all" | ExperienceLevel)}
                className="min-h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs text-[var(--text)]"
              >
                <option value="all">All levels</option>
                <option value="Intern">Intern</option>
                <option value="Junior">Junior</option>
                <option value="Mid">Mid</option>
                <option value="Senior">Senior</option>
                <option value="Lead">Lead</option>
              </select>
              <select
                aria-label="Job type"
                value={jobType}
                onChange={(e) => setJobType(e.target.value as "all" | NormalizedJobType)}
                className="min-h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs text-[var(--text)]"
              >
                <option value="all">All types</option>
                <option value="Full-time">Full-time</option>
                <option value="Part-time">Part-time</option>
                <option value="Contract">Contract</option>
                <option value="Internship">Internship</option>
              </select>
              <select
                aria-label="Workplace"
                value={workplace}
                onChange={(e) => setWorkplace(e.target.value as "all" | WorkplaceMode)}
                className="min-h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs text-[var(--text)]"
              >
                <option value="all">Remote &amp; Onsite</option>
                <option value="Remote">Remote</option>
                <option value="Hybrid">Hybrid</option>
                <option value="Onsite">Onsite</option>
              </select>
              <select
                aria-label="Platform"
                value={platform}
                onChange={(e) => setPlatform(e.target.value as "all" | JobPlatform)}
                className="min-h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs text-[var(--text)]"
              >
                <option value="all">All platforms</option>
                <option value="himalayas">Himalayas</option>
                <option value="jooble">Jooble</option>
                <option value="greenhouse">Greenhouse</option>
                <option value="lever">Lever</option>
                <option value="ashby">Ashby</option>
              </select>
              <select
                aria-label="Posted date"
                value={maxDays}
                onChange={(e) => setMaxDays(e.target.value as "all" | "7" | "30" | "60")}
                className="min-h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs text-[var(--text)]"
              >
                <option value="7">Last 7 days</option>
                <option value="30">Last 30 days</option>
                <option value="60">Last 60 days</option>
                <option value="all">Any date</option>
              </select>
              <select
                aria-label="Sort by"
                value={sortBy}
                onChange={(e) =>
                  setSortBy(e.target.value as "relevance" | "newest" | "best_match")
                }
                className="min-h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs text-[var(--text)]"
              >
                <option value="relevance">Sort: Relevance</option>
                <option value="newest">Sort: Newest</option>
                {activeResume && <option value="best_match">Sort: Best match</option>}
              </select>
            </div>
          )}

          {(companyFilter ||
            locationFilter ||
            experienceLevel !== "all" ||
            jobType !== "all" ||
            workplace !== "all" ||
            platform !== "all" ||
            maxDays !== "60") && (
            <div className="flex flex-wrap gap-2 sm:col-span-12">
              {companyFilter && (
                <button
                  type="button"
                  onClick={() => setCompanyFilter("")}
                  className="rounded-full border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1 text-xs font-medium text-[var(--text)] hover:opacity-80"
                >
                  Company: {companyFilter} ×
                </button>
              )}
              {locationFilter && (
                <button
                  type="button"
                  onClick={() => setLocationFilter("")}
                  className="rounded-full border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1 text-xs font-medium text-[var(--text)] hover:opacity-80"
                >
                  Location: {locationFilter} ×
                </button>
              )}
              {experienceLevel !== "all" && (
                <button
                  type="button"
                  onClick={() => setExperienceLevel("all")}
                  className="rounded-full border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1 text-xs font-medium text-[var(--text)] hover:opacity-80"
                >
                  Level: {experienceLevel} ×
                </button>
              )}
              {jobType !== "all" && (
                <button
                  type="button"
                  onClick={() => setJobType("all")}
                  className="rounded-full border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1 text-xs font-medium text-[var(--text)] hover:opacity-80"
                >
                  Type: {jobType} ×
                </button>
              )}
              {workplace !== "all" && (
                <button
                  type="button"
                  onClick={() => setWorkplace("all")}
                  className="rounded-full border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1 text-xs font-medium text-[var(--text)] hover:opacity-80"
                >
                  Workplace: {workplace} ×
                </button>
              )}
              {platform !== "all" && (
                <button
                  type="button"
                  onClick={() => setPlatform("all")}
                  className="rounded-full border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1 text-xs font-medium text-[var(--text)] hover:opacity-80"
                >
                  Platform: {platform} ×
                </button>
              )}
              {maxDays !== "60" && (
                <button
                  type="button"
                  onClick={() => setMaxDays("60")}
                  className="rounded-full border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1 text-xs font-medium text-[var(--text)] hover:opacity-80"
                >
                  Date: {maxDays === "all" ? "Any" : `${maxDays}d`} ×
                </button>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 pt-1 sm:col-span-12 sm:grid-cols-3">
            <input
              aria-label="Company"
              type="text"
              value={companyFilter}
              onChange={(e) => setCompanyFilter(e.target.value)}
              placeholder="Filter by company (e.g. Stripe)"
              className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-800 placeholder:text-slate-400"
            />
            <input
              aria-label="Location"
              type="text"
              value={locationFilter}
              onChange={(e) => setLocationFilter(e.target.value)}
              placeholder="Filter by location (e.g. Bengaluru)"
              className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-800 placeholder:text-slate-400"
            />
            <select
              aria-label="Experience level"
              value={experienceLevel}
              onChange={(e) => setExperienceLevel(e.target.value as "all" | ExperienceLevel)}
              className="min-h-10 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-800"
            >
              <option value="all">All experience levels</option>
              <option value="Fresher/Intern">Fresher/Intern</option>
              <option value="0-2 yrs">0-2 yrs</option>
              <option value="3-5 yrs">3-5 yrs</option>
              <option value="5+ yrs">5+ yrs</option>
              <option value="Not specified">Not specified</option>
            </select>
          </div>

          <div className="grid grid-cols-1 gap-3 pt-1 sm:col-span-12 sm:grid-cols-2 lg:grid-cols-5">
            <select
              aria-label="Job type"
              value={jobType}
              onChange={(e) => setJobType(e.target.value as "all" | NormalizedJobType)}
              className="min-h-10 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-800"
            >
              <option value="all">All job types</option>
              <option value="Full-time">Full-time</option>
              <option value="Internship">Internship</option>
              <option value="Contract">Contract</option>
              <option value="Part-time">Part-time</option>
            </select>

            <select
              aria-label="Work mode"
              value={workplace}
              onChange={(e) => setWorkplace(e.target.value as "all" | WorkplaceMode)}
              className="min-h-10 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-800"
            >
              <option value="all">Remote &amp; Onsite</option>
              <option value="Remote">Remote</option>
              <option value="Hybrid">Hybrid</option>
              <option value="Onsite">Onsite</option>
            </select>

            <select
              aria-label="Platform"
              value={platform}
              onChange={(e) => setPlatform(e.target.value as "all" | JobPlatform)}
              className="min-h-10 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-800"
            >
              <option value="all">All platforms</option>
              <option value="himalayas">Himalayas</option>
              <option value="jooble">Jooble</option>
              <option value="greenhouse">Greenhouse</option>
              <option value="lever">Lever</option>
              <option value="ashby">Ashby</option>
            </select>

            <select
              aria-label="Posted date"
              value={maxDays}
              onChange={(e) => setMaxDays(e.target.value as "all" | "7" | "30" | "60")}
              className="min-h-10 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-800"
            >
              <option value="60">Last 60 days</option>
              <option value="30">Last 30 days</option>
              <option value="7">Last 7 days</option>
              <option value="all">Any date</option>
            </select>

            <select
              aria-label="Sort by"
              value={sortBy}
              onChange={(e) =>
                setSortBy(e.target.value as "relevance" | "newest" | "best_match")
              }
              className="col-span-2 min-h-10 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-800 sm:col-span-1"
            >
              <option value="relevance">Sort: Relevance</option>
              <option value="newest">Sort: Newest</option>
              {activeResume && <option value="best_match">Sort: Best match</option>}
            </select>
          </div>

          {userId && (
            <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-3 text-xs sm:col-span-12">
              <label htmlFor="active-resume" className="font-medium text-[var(--muted)]">
                Active resume:
              </label>
              {resumes.length > 0 ? (
                <select
                  id="active-resume"
                  value={activeResumeId}
                  onChange={(e) => {
                    setActiveResumeId(e.target.value);
                    setMatchExplanations({});
                    setExplainErrors({});
                  }}
                  className="min-h-8 rounded-lg border border-[var(--border)] bg-[var(--input)] px-2.5 text-xs text-[var(--text)]"
                >
                  <option value="">None</option>
                  {resumes.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.title}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="text-[var(--muted)]">
                  No saved resumes yet. Upload one on the Resume page to see match scores.
                </span>
              )}
            </div>
          )}
        </form>
      </section>

      {data?.providers && (
        <details className="mt-4 rounded-xl border border-[var(--border)] bg-[var(--card)] px-4 py-2.5 text-xs text-[var(--muted)]">
          <summary className="cursor-pointer font-medium text-[var(--text)]">
            Provider status ({filteredJobs.length} jobs shown)
          </summary>
          <div className="mt-2 flex flex-wrap gap-2 pb-1">
            {data.providers.map((p) => (
              <span
                key={p.platform}
                title={p.error}
                className={`rounded-md border px-2 py-1 ${
                  p.status === "ok"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                    : p.status === "skipped"
                      ? "border-amber-200 bg-amber-50 text-amber-800"
                      : "border-rose-200 bg-rose-50 text-rose-700"
                }`}
              >
                {PLATFORM_LABELS[p.platform].name}: {p.status} ({p.count})
                {p.cached ? " • cached" : ""}
              </span>
            ))}
          </div>
        </details>
      )}

      {error && (
        <div
          role="alert"
          className="mt-5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
        >
          {error}
        </div>
      )}

      {loading ? (
        <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="h-44 animate-pulse rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5"
            />
          ))}
        </div>
      ) : filteredJobs.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-dashed border-[var(--border)] bg-[var(--card)] p-10 text-center">
          <p className="text-base font-semibold text-[var(--text)]">No matching jobs found</p>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Try another keyword, country, or relax your filters.
          </p>
        </div>
      ) : (
        <ul className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filteredJobs.map((job, idx) => {
            const badge = PLATFORM_LABELS[job.platform];
            const locationText = job.locationSummary || job.location;
            const jobKey = getJobKey(job);
            const match = activeResume ? matchMap.get(jobKey) : undefined;
            const initial = (job.company?.trim()[0] || "?").toUpperCase();

            return (
              <li key={`${job.platform}-${job.applyLink}-${idx}`}>
                <article className="flex h-full flex-col justify-between rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 shadow-sm transition hover:shadow-md">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-start gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-sm font-bold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                          {initial}
                        </div>
                        <div className="min-w-0">
                          <h2 className="text-base font-semibold leading-snug text-[var(--text)]">
                            {job.title}
                          </h2>
                          <p className="mt-0.5 truncate text-sm font-medium text-[var(--muted)]">
                            {job.company}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-medium ${badge.badge}`}
                      >
                        {badge.name}
                      </span>
                    </div>
                    <p
                      className="mt-2.5 truncate text-xs text-slate-600 dark:text-slate-400"
                      title={locationText}
                    >
                      {locationText}
                    </p>
                    <p className="mt-1.5 text-xs font-medium text-slate-800 dark:text-slate-200">
                      {job.salary
                        ? `${job.salary}${job.currency && !job.salary.includes(job.currency) ? ` (${job.currency})` : ""}`
                        : "Salary not disclosed"}
                    </p>
                    <div className="mt-3 flex flex-wrap items-center gap-1.5">
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        {job.jobType}
                      </span>
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        {job.remoteOrOnsite}
                      </span>
                      {job.experienceLevel !== "Not specified" && (
                        <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-xs text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                          {job.experienceLevel}
                        </span>
                      )}
                      {match && (
                        match.limitedInfo ? (
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                            No match data
                          </span>
                        ) : (
                          <div className="ml-auto flex items-center gap-1.5">
                            <svg className="h-7 w-7 -rotate-90" viewBox="0 0 36 36">
                              <circle
                                cx="18"
                                cy="18"
                                r="15"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="3"
                                className="text-slate-200 dark:text-slate-700"
                              />
                              <circle
                                cx="18"
                                cy="18"
                                r="15"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="3"
                                strokeDasharray={`${Math.round((match.score / 100) * 94.25)} 94.25`}
                                strokeLinecap="round"
                                className={
                                  match.score >= 60
                                    ? "text-emerald-500"
                                    : match.score >= 30
                                      ? "text-amber-500"
                                      : "text-rose-500"
                                }
                              />
                            </svg>
                            <span
                              className={`text-xs font-semibold ${
                                match.score >= 60
                                  ? "text-emerald-700 dark:text-emerald-400"
                                  : match.score >= 30
                                    ? "text-amber-700 dark:text-amber-400"
                                    : "text-rose-700 dark:text-rose-400"
                              }`}
                            >
                              {match.score}%
                            </span>
                          </div>
                        )
                      )}
                    </div>

                    {activeResume && (
                      <div className="mt-3">
                        {!matchExplanations[jobKey] && (
                          !job.description?.trim() ? (
                            <div className="space-y-1">
                              <p className="text-xs text-[var(--muted)]">
                                No job description available, so a detailed match isn&apos;t possible.
                              </p>
                              <button
                                type="button"
                                onClick={() => void handleExplainMatch(job)}
                                disabled={explainingJobId === jobKey}
                                className="text-xs font-medium text-indigo-600 hover:text-indigo-700 disabled:opacity-50 dark:text-indigo-400"
                              >
                                {explainingJobId === jobKey
                                  ? "Analyzing title..."
                                  : "Check title-only match"}
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => void handleExplainMatch(job)}
                              disabled={explainingJobId === jobKey}
                              className="text-xs font-medium text-indigo-600 hover:text-indigo-700 disabled:opacity-50 dark:text-indigo-400"
                            >
                              {explainingJobId === jobKey
                                ? "Analyzing match..."
                                : "Why this match?"}
                            </button>
                          )
                        )}
                        {explainErrors[jobKey] && (
                          <p className="mt-1 text-xs text-rose-600">{explainErrors[jobKey]}</p>
                        )}
                        {matchExplanations[jobKey] && (
                          <div className="mt-2 rounded-lg border border-indigo-200 bg-indigo-50/50 p-2.5 text-xs text-[var(--text)] dark:border-indigo-900 dark:bg-indigo-950/40">
                            {matchExplanations[jobKey].titleOnly && (
                              <p className="mb-1 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                                Based on the job title only
                              </p>
                            )}
                            <p>{matchExplanations[jobKey].explanation}</p>
                            {matchExplanations[jobKey].matchedSkills.length > 0 && (
                              <p className="mt-1.5">
                                <span className="font-semibold text-emerald-700">Matched: </span>
                                {matchExplanations[jobKey].matchedSkills.join(", ")}
                              </p>
                            )}
                            {matchExplanations[jobKey].missingSkills.length > 0 && (
                              <p className="mt-1">
                                <span className="font-semibold text-amber-700">Missing: </span>
                                {matchExplanations[jobKey].missingSkills.join(", ")}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-[var(--border)] pt-3">
                    <span className="text-xs text-[var(--muted)]">
                      {formatRelativeDate(job.postedDate)}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleSaveJob(job)}
                        disabled={savedLinks.has(job.applyLink) || savingLink === job.applyLink}
                        className={`rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                          savedLinks.has(job.applyLink)
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                            : "border-[var(--border)] bg-[var(--bg)] text-[var(--text)] hover:opacity-80"
                        }`}
                      >
                        {savedLinks.has(job.applyLink)
                          ? "Saved ✓"
                          : savingLink === job.applyLink
                            ? "Saving..."
                            : "Save"}
                      </button>
                      <a
                        href={job.applyLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-white transition hover:opacity-90"
                      >
                        Apply
                      </a>
                    </div>
                  </div>
                </article>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
