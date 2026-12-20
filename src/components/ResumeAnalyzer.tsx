"use client";

import { useState, type FormEvent } from "react";
import { downloadResumeDocx, downloadResumePdf } from "@/lib/resumes/export";
import type { ResumeRecord } from "@/types/resume";

interface AnalysisResult {
  overallScore: number;
  atsScore: number;
  strengths: string[];
  weaknesses: string[];
  missingSkills: string[];
  suggestedChanges: string[];
}

export function ResumeAnalyzer({
  resumes,
  canSaveMore = true,
  onSaveNewResume,
}: {
  resumes: ResumeRecord[];
  canSaveMore?: boolean;
  onSaveNewResume?: (title: string, content: string) => Promise<void>;
}) {
  const [resumeId, setResumeId] = useState<string>(resumes[0]?.id ?? "");
  const [company, setCompany] = useState("");
  const [role, setRole] = useState("");
  const [jobDescription, setJobDescription] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [remainingToday, setRemainingToday] = useState<number | null>(null);

  const [tailoring, setTailoring] = useState(false);
  const [tailorError, setTailorError] = useState<string | null>(null);
  const [tailoredText, setTailoredText] = useState<string | null>(null);
  const [tailorUnchanged, setTailorUnchanged] = useState(false);
  const [tailorChanges, setTailorChanges] = useState<string[]>([]);
  const [tailorNeedsReview, setTailorNeedsReview] = useState<string[]>([]);
  const [savingTailored, setSavingTailored] = useState(false);
  const [saveTailoredMsg, setSaveTailoredMsg] = useState<string | null>(null);

  const selectedResumeId =
    resumes.some((r) => r.id === resumeId) ? resumeId : (resumes[0]?.id ?? "");
  const selectedResume = resumes.find((r) => r.id === selectedResumeId) ?? null;

  const handleTailor = async () => {
    setTailorError(null);
    setSaveTailoredMsg(null);
    setTailoring(true);
    try {
      const res = await fetch("/api/resumes/tailor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          resumeId: selectedResumeId,
          company,
          role,
          jobDescription,
          suggestedChanges: result?.suggestedChanges ?? [],
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setTailorError(json.error || "Tailoring failed. Please try again.");
        return;
      }
      setTailoredText(typeof json.tailoredText === "string" ? json.tailoredText : "");
      setTailorUnchanged(Boolean(json.unchanged));
      setTailorChanges(Array.isArray(json.changes) ? json.changes : []);
      setTailorNeedsReview(Array.isArray(json.needsReview) ? json.needsReview : []);
      if (typeof json.remaining === "number") {
        setRemainingToday(json.remaining);
      }
    } catch {
      setTailorError("Network error while tailoring resume. Please try again.");
    } finally {
      setTailoring(false);
    }
  };

  const handleSaveTailored = async () => {
    if (!onSaveNewResume || !tailoredText?.trim()) return;
    setTailorError(null);
    setSaveTailoredMsg(null);
    setSavingTailored(true);
    try {
      const title = `${selectedResume?.title || "Resume"} - ${role.trim() || "Tailored"}`;
      await onSaveNewResume(title.slice(0, 120), tailoredText.trim());
      setSaveTailoredMsg("Saved as a new resume.");
    } catch (err) {
      setTailorError(err instanceof Error ? err.message : "Failed to save tailored resume.");
    } finally {
      setSavingTailored(false);
    }
  };

  const handleAnalyze = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!selectedResumeId) {
      setError("Please upload or save a resume first.");
      return;
    }
    if (!company.trim() || !role.trim()) {
      setError("Please enter both target company and target role.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/resumes/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          resumeId: selectedResumeId,
          company: company.trim(),
          role: role.trim(),
          jobDescription: jobDescription.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Analysis failed. Please try again.");
      }
      setResult(json.analysis as AnalysisResult);
      if (typeof json.remainingToday === "number") {
        setRemainingToday(json.remainingToday);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Something went wrong. Please try again."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <section
      aria-label="Analyze Resume"
      className="mt-10 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-[var(--text)]">Analyze Resume</h2>
          <p className="mt-0.5 text-xs text-[var(--muted)]">
            Get an AI &amp; ATS review tailored to your target role (up to 10 analyses/day).
          </p>
        </div>
        {remainingToday !== null && (
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-[var(--text)]">
            {remainingToday} left today
          </span>
        )}
      </div>

      {resumes.length === 0 ? (
        <p className="mt-4 text-sm text-[var(--muted)]">
          Save a resume above to run an AI analysis.
        </p>
      ) : (
        <form onSubmit={handleAnalyze} className="mt-5 space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label
                htmlFor="analyze-resume-select"
                className="block text-xs font-semibold text-[var(--text)]"
              >
                Saved Resume
              </label>
              <select
                id="analyze-resume-select"
                value={selectedResumeId}
                onChange={(e) => setResumeId(e.target.value)}
                className="mt-1 min-h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 text-sm text-[var(--text)]"
              >
                {resumes.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.title || "Untitled Resume"}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="analyze-company"
                className="block text-xs font-semibold text-[var(--text)]"
              >
                Target Company
              </label>
              <input
                id="analyze-company"
                type="text"
                required
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                placeholder="e.g. Stripe"
                className="mt-1 min-h-10 w-full rounded-lg border border-[var(--border)] px-3 text-sm text-[var(--text)]"
              />
            </div>

            <div>
              <label
                htmlFor="analyze-role"
                className="block text-xs font-semibold text-[var(--text)]"
              >
                Target Role
              </label>
              <input
                id="analyze-role"
                type="text"
                required
                value={role}
                onChange={(e) => setRole(e.target.value)}
                placeholder="e.g. Frontend Engineer"
                className="mt-1 min-h-10 w-full rounded-lg border border-[var(--border)] px-3 text-sm text-[var(--text)]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="analyze-jd"
              className="block text-xs font-semibold text-[var(--text)]"
            >
              Job Description <span className="font-normal text-[var(--muted)]">(optional)</span>
            </label>
            <textarea
              id="analyze-jd"
              rows={4}
              value={jobDescription}
              onChange={(e) => setJobDescription(e.target.value)}
              placeholder="Paste the job description here for a more accurate skill-gap and ATS check..."
              className="mt-1 w-full rounded-xl border border-[var(--border)] p-3 text-xs leading-relaxed text-[var(--text)]"
            />
          </div>

          {error && (
            <p role="alert" className="rounded-xl bg-rose-50 p-3 text-xs text-rose-700">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="rounded-lg bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {loading ? "Analyzing..." : "Analyze Resume"}
          </button>
        </form>
      )}

      {result && (
        <div className="mt-6 space-y-5 border-t border-[var(--border)] pt-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl bg-[var(--bg)] p-4">
              <p className="text-xs font-medium text-[var(--muted)]">Overall Score</p>
              <p className="mt-1 text-2xl font-bold text-[var(--text)]">
                {result.overallScore}
                <span className="text-sm font-normal text-[var(--muted)]"> / 100</span>
              </p>
            </div>
            <div className="rounded-xl bg-[var(--bg)] p-4">
              <p className="text-xs font-medium text-[var(--muted)]">ATS Score</p>
              <p className="mt-1 text-2xl font-bold text-[var(--text)]">
                {result.atsScore}
                <span className="text-sm font-normal text-[var(--muted)]"> / 100</span>
              </p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <ResultList title="Strengths" items={result.strengths} emptyText="None noted." />
            <ResultList
              title="Weaknesses & Errors"
              items={result.weaknesses}
              emptyText="No major issues found."
            />
            <ResultList
              title="Missing Skills"
              items={result.missingSkills}
              emptyText="No missing skills identified."
            />
            <ResultList
              title="Suggested Changes"
              items={result.suggestedChanges}
              emptyText="No specific changes suggested."
            />
          </div>

          <div className="border-t border-[var(--border)] pt-4">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => void handleTailor()}
                disabled={tailoring}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50"
              >
                {tailoring ? "Tailoring resume..." : "Tailor resume"}
              </button>
              {tailorError && <p className="text-xs text-rose-600">{tailorError}</p>}
            </div>

            {tailoredText !== null && (
              <div className="mt-4 space-y-4">
                {tailorUnchanged && (
                  <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                    The tailored output matched your original resume—see the notes below.
                  </p>
                )}
                <div className="grid gap-4 lg:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                      Original Resume
                    </label>
                    <textarea
                      readOnly
                      value={selectedResume?.content ?? ""}
                      rows={14}
                      className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 text-xs text-[var(--text)]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="tailored-resume-text"
                      className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-indigo-700"
                    >
                      Tailored Resume (Editable)
                    </label>
                    <textarea
                      id="tailored-resume-text"
                      value={tailoredText}
                      onChange={(e) => setTailoredText(e.target.value)}
                      rows={14}
                      className="w-full rounded-xl border border-indigo-200 bg-[var(--card)] p-3 text-xs text-[var(--text)] focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                </div>

                {tailorChanges.length > 0 && (
                  <ResultList
                    title="What Changed"
                    items={tailorChanges}
                    emptyText="No changes listed."
                  />
                )}

                {tailorNeedsReview.length > 0 && (
                  <ResultList
                    title="Needs Review"
                    items={tailorNeedsReview}
                    emptyText="Nothing flagged for review."
                  />
                )}

                {onSaveNewResume && (
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => void handleSaveTailored()}
                      disabled={savingTailored || !canSaveMore || !tailoredText.trim()}
                      className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-600 disabled:opacity-50"
                    >
                      {savingTailored ? "Saving..." : "Save as new resume"}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void downloadResumeDocx(
                          `${selectedResume?.title || "Resume"} - ${role.trim() || "Tailored"}`,
                          tailoredText
                        )
                      }
                      disabled={!tailoredText.trim()}
                      className="rounded-lg border border-[var(--border)] bg-[var(--card)] px-3.5 py-2 text-xs font-semibold text-[var(--text)] hover:bg-[var(--bg)] disabled:opacity-50"
                    >
                      Download DOCX
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        downloadResumePdf(
                          `${selectedResume?.title || "Resume"} - ${role.trim() || "Tailored"}`,
                          tailoredText
                        )
                      }
                      disabled={!tailoredText.trim()}
                      className="rounded-lg border border-[var(--border)] bg-[var(--card)] px-3.5 py-2 text-xs font-semibold text-[var(--text)] hover:bg-[var(--bg)] disabled:opacity-50"
                    >
                      Download PDF
                    </button>
                    {!canSaveMore && (
                      <span className="text-xs text-amber-700">
                        3-resume limit reached. Delete a resume above to save this one.
                      </span>
                    )}
                    {saveTailoredMsg && (
                      <span className="text-xs font-medium text-emerald-700">
                        {saveTailoredMsg}
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

function ResultList({
  title,
  items,
  emptyText,
}: {
  title: string;
  items: string[];
  emptyText: string;
}) {
  return (
    <div className="rounded-xl border border-[var(--border)] p-4">
      <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--text)]">{title}</h3>
      {items.length === 0 ? (
        <p className="mt-2 text-xs text-[var(--muted)]">{emptyText}</p>
      ) : (
        <ul className="mt-2 list-disc space-y-1.5 pl-4 text-xs leading-relaxed text-[var(--text)]">
          {items.map((item, idx) => (
            <li key={idx}>{item}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
