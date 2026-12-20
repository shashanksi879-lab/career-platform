"use client";

import { useState, type ChangeEvent } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { ResumeAnalyzer } from "@/components/ResumeAnalyzer";
import { downloadResumeDocx, downloadResumePdf } from "@/lib/resumes/export";
import type { ResumeRecord } from "@/types/resume";

const MAX_RESUMES = 3;
const MAX_BYTES = 5 * 1024 * 1024;

export function ResumeClient({
  userId,
  initialResumes,
}: {
  userId: string;
  initialResumes: ResumeRecord[];
}) {
  const [resumes, setResumes] = useState<ResumeRecord[]>(initialResumes);
  const [uploading, setUploading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  const handleUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setError(null);
    setStatus(null);

    if (resumes.length >= MAX_RESUMES) {
      setError(`You can save up to ${MAX_RESUMES} resumes. Delete one first.`);
      return;
    }

    if (file.size > MAX_BYTES) {
      setError("File exceeds the 5 MB limit.");
      return;
    }

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch("/api/resumes/extract", {
        method: "POST",
        body: formData,
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Failed to extract text.");
      }

      const supabase = createClient();
      const { data: inserted, error: insertError } = await supabase
        .from("resumes")
        .insert({
          user_id: userId,
          title: json.title,
          content: json.content,
        })
        .select("*")
        .single();

      if (insertError) throw new Error(insertError.message);
      if (inserted) {
        setResumes((prev) => [inserted as ResumeRecord, ...prev]);
        setStatus("Resume text extracted and saved.");
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : err && typeof err === "object" && "message" in err
            ? String((err as { message: unknown }).message)
            : "Upload failed.";
      setError(msg);
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async (id: string, title: string, content: string) => {
    setBusyId(id);
    setError(null);
    setStatus(null);
    try {
      const supabase = createClient();
      const { error: updateError } = await supabase
        .from("resumes")
        .update({ title: title.trim() || "Untitled Resume", content })
        .eq("id", id);
      if (updateError) throw updateError;
      setStatus("Saved changes.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save resume.");
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    setError(null);
    setStatus(null);
    try {
      const supabase = createClient();
      const { error: deleteError } = await supabase
        .from("resumes")
        .delete()
        .eq("id", id);
      if (deleteError) throw deleteError;
      setResumes((prev) => prev.filter((r) => r.id !== id));
      setStatus("Resume deleted.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete resume.");
    } finally {
      setBusyId(null);
    }
  };

  const updateLocal = (id: string, patch: Partial<Pick<ResumeRecord, "title" | "content">>) => {
    setResumes((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6 lg:px-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[var(--text)]">Resumes</h1>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Upload a PDF or DOCX (max 5 MB). Only the extracted text is saved (up to {MAX_RESUMES} resumes).
          </p>
        </div>
        <Link
          href="/"
          className="rounded-xl border border-[var(--border)] bg-[var(--card)] px-4 py-2 text-xs font-semibold text-[var(--text)] hover:bg-[var(--bg)]"
        >
          Back to Job Search
        </Link>
      </div>

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 shadow-sm">
        <label
          htmlFor="resume-upload"
          className="block text-sm font-semibold text-[var(--text)]"
        >
          Upload Resume ({resumes.length}/{MAX_RESUMES} used)
        </label>
        <input
          id="resume-upload"
          type="file"
          accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          disabled={uploading || resumes.length >= MAX_RESUMES}
          onChange={handleUpload}
          className="mt-3 block w-full text-xs text-[var(--text)] file:mr-3 file:rounded-lg file:border-0 file:bg-indigo-600 file:px-4 file:py-2 file:text-xs file:font-semibold file:text-white hover:file:bg-indigo-700 disabled:opacity-50"
        />
        {uploading && (
          <p className="mt-2 text-xs text-indigo-700">Extracting text...</p>
        )}
      </section>

      {error && (
        <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-xs text-rose-700">
          {error}
        </p>
      )}
      {status && (
        <p role="status" className="mt-4 rounded-xl bg-emerald-50 p-3 text-xs text-emerald-700">
          {status}
        </p>
      )}

      {resumes.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-dashed border-[var(--border)] bg-[var(--card)] p-10 text-center">
          <p className="text-base font-semibold text-[var(--text)]">No resumes saved yet</p>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Upload a text-based PDF or DOCX above to extract and edit your resume text.
          </p>
        </div>
      ) : (
        <ul className="mt-6 space-y-5">
          {resumes.map((resume) => (
            <li
              key={resume.id}
              className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <input
                  aria-label="Resume title"
                  type="text"
                  value={resume.title}
                  onChange={(e) => updateLocal(resume.id, { title: e.target.value })}
                  className="min-h-10 flex-1 rounded-lg border border-[var(--border)] px-3 text-sm font-semibold text-[var(--text)]"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void downloadResumeDocx(resume.title, resume.content)}
                    className="rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-xs font-semibold text-[var(--text)] hover:bg-[var(--bg)]"
                  >
                    Download DOCX
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadResumePdf(resume.title, resume.content)}
                    className="rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-xs font-semibold text-[var(--text)] hover:bg-[var(--bg)]"
                  >
                    Download PDF
                  </button>
                  <button
                    type="button"
                    disabled={busyId === resume.id}
                    onClick={() => void handleSave(resume.id, resume.title, resume.content)}
                    className="rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                  >
                    {busyId === resume.id ? "Saving..." : "Save"}
                  </button>
                  <button
                    type="button"
                    disabled={busyId === resume.id}
                    onClick={() => void handleDelete(resume.id)}
                    className="rounded-lg border border-rose-200 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                  >
                    Delete
                  </button>
                </div>
              </div>

              <textarea
                aria-label="Extracted resume text"
                rows={10}
                value={resume.content}
                onChange={(e) => updateLocal(resume.id, { content: e.target.value })}
                className="mt-3 w-full rounded-xl border border-[var(--border)] p-3 font-mono text-xs leading-relaxed text-[var(--text)]"
              />
            </li>
          ))}
        </ul>
      )}

      <ResumeAnalyzer
        resumes={resumes}
        canSaveMore={resumes.length < MAX_RESUMES}
        onSaveNewResume={async (title: string, content: string) => {
          if (resumes.length >= MAX_RESUMES) {
            throw new Error(`You can save up to ${MAX_RESUMES} resumes. Delete one first.`);
          }
          const supabase = createClient();
          const { data: inserted, error: insertError } = await supabase
            .from("resumes")
            .insert({ user_id: userId, title, content })
            .select("id, user_id, title, content, created_at")
            .single();
          if (insertError || !inserted) {
            throw new Error(insertError?.message || "Failed to save tailored resume.");
          }
          setResumes((prev) => [inserted as ResumeRecord, ...prev]);
        }}
      />
    </div>
  );
}
