"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import type { ResumeRecord } from "@/types/resume";

interface SkillGapResult {
  existingSkills: string[];
  skillsToLearn: string[];
  learningPath: string[];
}

interface InterviewPrepResult {
  categories: string[];
  questions: string[];
  whatToStudy: string[];
  tips: string[];
}

export function AssistantClient({ resumes }: { resumes: ResumeRecord[] }) {
  const [remainingToday, setRemainingToday] = useState<number | null>(null);

  // Section 1: Skill gap
  const [resumeId, setResumeId] = useState<string>(resumes[0]?.id ?? "");
  const [gapRole, setGapRole] = useState("");
  const [gapJd, setGapJd] = useState("");
  const [gapLoading, setGapLoading] = useState(false);
  const [gapError, setGapError] = useState<string | null>(null);
  const [gapResult, setGapResult] = useState<SkillGapResult | null>(null);

  // Section 2: Interview prep
  const [prepCompany, setPrepCompany] = useState("");
  const [prepRole, setPrepRole] = useState("");
  const [prepExperience, setPrepExperience] = useState<
    "Intern/Fresher" | "1-3 years" | "3+ years"
  >("Intern/Fresher");
  const [prepLoading, setPrepLoading] = useState(false);
  const [prepError, setPrepError] = useState<string | null>(null);
  const [prepResult, setPrepResult] = useState<InterviewPrepResult | null>(null);

  const selectedResumeId =
    resumes.some((r) => r.id === resumeId) ? resumeId : (resumes[0]?.id ?? "");

  const handleSkillGap = async (e: FormEvent) => {
    e.preventDefault();
    setGapError(null);
    setGapLoading(true);
    try {
      const res = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "skill_gap",
          resumeId: selectedResumeId,
          role: gapRole,
          jobDescription: gapJd,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setGapError(json.error || "Skill gap analysis failed.");
        return;
      }
      setGapResult(json.result as SkillGapResult);
      if (typeof json.remaining === "number") setRemainingToday(json.remaining);
    } catch {
      setGapError("Network error while analyzing skill gap.");
    } finally {
      setGapLoading(false);
    }
  };

  const handleInterviewPrep = async (e: FormEvent) => {
    e.preventDefault();
    setPrepError(null);
    setPrepLoading(true);
    try {
      const res = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "interview_prep",
          company: prepCompany,
          role: prepRole,
          experienceLevel: prepExperience,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setPrepError(json.error || "Interview prep failed.");
        return;
      }
      setPrepResult(json.result as InterviewPrepResult);
      if (typeof json.remaining === "number") setRemainingToday(json.remaining);
    } catch {
      setPrepError("Network error while generating interview prep.");
    } finally {
      setPrepLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-8 px-4 py-6 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-[var(--text)]">Career Assistant</h1>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Identify skill gaps from your saved resume and prepare for upcoming interviews.
          </p>
        </div>
        {remainingToday !== null && (
          <span className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-medium text-[var(--text)]">
            {remainingToday} AI requests left today
          </span>
        )}
      </div>

      {/* Section 1: Skill Gap */}
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 shadow-sm">
        <h2 className="text-lg font-bold text-[var(--text)]">1. Skill Gap Analysis</h2>
        <p className="mt-1 text-xs text-[var(--muted)]">
          Compares your saved resume against a target role using only facts in your resume.
        </p>

        {resumes.length === 0 ? (
          <p className="mt-4 text-sm text-[var(--muted)]">
            No saved resumes yet.{" "}
            <Link href="/resume" className="font-semibold text-indigo-600 hover:underline">
              Upload a resume
            </Link>{" "}
            first.
          </p>
        ) : (
          <form onSubmit={handleSkillGap} className="mt-4 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[var(--text)]">
                  Saved Resume
                </label>
                <select
                  value={selectedResumeId}
                  onChange={(e) => setResumeId(e.target.value)}
                  className="min-h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 text-sm text-[var(--text)]"
                >
                  {resumes.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.title}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[var(--text)]">
                  Target Role
                </label>
                <input
                  type="text"
                  required
                  value={gapRole}
                  onChange={(e) => setGapRole(e.target.value)}
                  placeholder="e.g. Full-Stack Engineer"
                  className="min-h-10 w-full rounded-lg border border-[var(--border)] px-3 text-sm text-[var(--text)]"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[var(--text)]">
                Job Description (Optional)
              </label>
              <textarea
                rows={4}
                value={gapJd}
                onChange={(e) => setGapJd(e.target.value)}
                placeholder="Paste job description for more targeted skill gap analysis..."
                className="w-full rounded-lg border border-[var(--border)] p-3 text-sm text-[var(--text)]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={gapLoading}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {gapLoading ? "Analyzing..." : "Analyze Skill Gap"}
              </button>
              {gapError && <p className="text-xs text-rose-600">{gapError}</p>}
            </div>
          </form>
        )}

        {gapResult && (
          <div className="mt-6 grid gap-4 md:grid-cols-3">
            <InfoList title="Skills You Have" items={gapResult.existingSkills} />
            <InfoList title="Skills to Learn (Prioritized)" items={gapResult.skillsToLearn} />
            <InfoList title="Learning Path" items={gapResult.learningPath} ordered />
          </div>
        )}
      </section>

      {/* Section 2: Interview Prep */}
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-[var(--text)]">2. Interview Prep</h2>
          <span className="rounded-md bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800">
            General guidance — not insider info about the company
          </span>
        </div>

        <form onSubmit={handleInterviewPrep} className="mt-4 space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[var(--text)]">
                Company
              </label>
              <input
                type="text"
                required
                value={prepCompany}
                onChange={(e) => setPrepCompany(e.target.value)}
                placeholder="e.g. Stripe"
                className="min-h-10 w-full rounded-lg border border-[var(--border)] px-3 text-sm text-[var(--text)]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[var(--text)]">
                Target Role
              </label>
              <input
                type="text"
                required
                value={prepRole}
                onChange={(e) => setPrepRole(e.target.value)}
                placeholder="e.g. Backend Engineer"
                className="min-h-10 w-full rounded-lg border border-[var(--border)] px-3 text-sm text-[var(--text)]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[var(--text)]">
                Experience Level
              </label>
              <select
                value={prepExperience}
                onChange={(e) =>
                  setPrepExperience(
                    e.target.value as "Intern/Fresher" | "1-3 years" | "3+ years"
                  )
                }
                className="min-h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 text-sm text-[var(--text)]"
              >
                <option value="Intern/Fresher">Intern/Fresher</option>
                <option value="1-3 years">1-3 years</option>
                <option value="3+ years">3+ years</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={prepLoading}
              className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-600 disabled:opacity-50"
            >
              {prepLoading ? "Generating..." : "Generate Interview Prep"}
            </button>
            {prepError && <p className="text-xs text-rose-600">{prepError}</p>}
          </div>
        </form>

        {prepResult && (
          <div className="mt-6 grid gap-4 md:grid-cols-2">
            <InfoList title="Likely Question Categories" items={prepResult.categories} />
            <InfoList title="What to Study" items={prepResult.whatToStudy} />
            <InfoList title="8 Sample Questions" items={prepResult.questions} ordered />
            <InfoList title="Tips" items={prepResult.tips} />
          </div>
        )}
      </section>
    </div>
  );
}

function InfoList({
  title,
  items,
  ordered = false,
}: {
  title: string;
  items: string[];
  ordered?: boolean;
}) {
  const ListTag = ordered ? "ol" : "ul";
  return (
    <div className="rounded-xl border border-[var(--border)] p-4">
      <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--text)]">{title}</h3>
      {items.length === 0 ? (
        <p className="mt-2 text-xs text-[var(--muted)]">None listed.</p>
      ) : (
        <ListTag
          className={`mt-2 space-y-1.5 pl-4 text-xs text-[var(--text)] ${
            ordered ? "list-decimal" : "list-disc"
          }`}
        >
          {items.map((item, idx) => (
            <li key={idx}>{item}</li>
          ))}
        </ListTag>
      )}
    </div>
  );
}
