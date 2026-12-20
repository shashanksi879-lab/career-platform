"use client";

import { useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import {
  APPLICATION_STATUSES,
  type ApplicationRecord,
  type ApplicationStatus,
} from "@/types/application";

export function DashboardClient({
  userId,
  initialApplications,
}: {
  userId: string;
  initialApplications: ApplicationRecord[];
}) {
  const [apps, setApps] = useState<ApplicationRecord[]>(initialApplications);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [showAddForm, setShowAddForm] = useState(false);
  const [adding, setAdding] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newCompany, setNewCompany] = useState("");
  const [newPlatform, setNewPlatform] = useState("");
  const [newLocation, setNewLocation] = useState("");
  const [newApplyLink, setNewApplyLink] = useState("");
  const [newStatus, setNewStatus] = useState<ApplicationStatus>("Applied");
  const [newDeadline, setNewDeadline] = useState("");
  const [newInterviewDate, setNewInterviewDate] = useState("");
  const [newNotes, setNewNotes] = useState("");

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<Partial<ApplicationRecord>>({});

  const counts = useMemo(() => {
    const map = {
      Total: apps.length,
      Applied: 0,
      "Under Review": 0,
      Assessment: 0,
      Interview: 0,
      Selected: 0,
      Rejected: 0,
    };
    for (const app of apps) {
      if (app.status in map) {
        map[app.status as keyof typeof map] += 1;
      }
    }
    return map;
  }, [apps]);

  const upcomingItems = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const weekLater = new Date(today);
    weekLater.setDate(weekLater.getDate() + 7);

    const items: Array<{
      id: string;
      kind: "Interview" | "Deadline";
      date: string;
      title: string;
      company: string;
    }> = [];

    for (const app of apps) {
      for (const [kind, dateStr] of [
        ["Interview", app.interview_date],
        ["Deadline", app.deadline],
      ] as const) {
        if (!dateStr) continue;
        const d = new Date(`${dateStr}T00:00:00`);
        if (!Number.isNaN(d.getTime()) && d >= today && d <= weekLater) {
          items.push({
            id: `${app.id}-${kind}`,
            kind,
            date: dateStr,
            title: app.title,
            company: app.company,
          });
        }
      }
    }

    return items.sort((a, b) => a.date.localeCompare(b.date));
  }, [apps]);

  const updateRow = async (
    id: string,
    patch: Partial<
      Pick<
        ApplicationRecord,
        | "title"
        | "company"
        | "platform"
        | "location"
        | "apply_link"
        | "status"
        | "deadline"
        | "interview_date"
        | "notes"
      >
    >
  ) => {
    setBusyId(id);
    setError(null);
    try {
      const supabase = createClient();
      const { error: updateError } = await supabase
        .from("applications")
        .update(patch)
        .eq("id", id);
      if (updateError) throw updateError;
      setApps((prev) =>
        prev.map((item) => (item.id === id ? { ...item, ...patch } : item))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update application.");
    } finally {
      setBusyId(null);
    }
  };

  const deleteRow = async (id: string) => {
    setBusyId(id);
    setError(null);
    try {
      const supabase = createClient();
      const { error: deleteError } = await supabase
        .from("applications")
        .delete()
        .eq("id", id);
      if (deleteError) throw deleteError;
      setApps((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete application.");
    } finally {
      setBusyId(null);
    }
  };

  const handleAddManual = async (e: FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newCompany.trim()) return;
    setAdding(true);
    setError(null);
    try {
      const supabase = createClient();
      const { data: inserted, error: insertError } = await supabase
        .from("applications")
        .insert({
          user_id: userId,
          title: newTitle.trim(),
          company: newCompany.trim(),
          platform: newPlatform.trim() || null,
          location: newLocation.trim() || null,
          apply_link: newApplyLink.trim() || null,
          status: newStatus,
          deadline: newDeadline || null,
          interview_date: newInterviewDate || null,
          notes: newNotes.trim() || null,
          source: "manual",
        })
        .select("*")
        .single();
      if (insertError) throw insertError;
      if (inserted) {
        setApps((prev) => [inserted as ApplicationRecord, ...prev]);
      }
      setNewTitle("");
      setNewCompany("");
      setNewPlatform("");
      setNewLocation("");
      setNewApplyLink("");
      setNewStatus("Applied");
      setNewDeadline("");
      setNewInterviewDate("");
      setNewNotes("");
      setShowAddForm(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add application.");
    } finally {
      setAdding(false);
    }
  };

  const startEdit = (app: ApplicationRecord) => {
    setEditingId(app.id);
    setEditDraft({
      title: app.title,
      company: app.company,
      platform: app.platform ?? "",
      location: app.location ?? "",
      apply_link: app.apply_link ?? "",
      deadline: app.deadline ?? "",
      interview_date: app.interview_date ?? "",
      notes: app.notes ?? "",
    });
  };

  const saveEdit = async (id: string) => {
    await updateRow(id, {
      title: editDraft.title?.trim() || "Untitled",
      company: editDraft.company?.trim() || "Unknown",
      platform: editDraft.platform?.trim() || null,
      location: editDraft.location?.trim() || null,
      apply_link: editDraft.apply_link?.trim() || null,
      deadline: editDraft.deadline || null,
      interview_date: editDraft.interview_date || null,
      notes: editDraft.notes?.trim() || null,
    });
    setEditingId(null);
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[var(--text)]">Application Tracker</h1>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Track your saved jobs, deadlines, interview dates, and application statuses.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAddForm((prev) => !prev)}
            className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            {showAddForm ? "Close Form" : "+ Add Application Manually"}
          </button>
          <Link
            href="/"
            className="rounded-xl border border-[var(--border)] bg-[var(--card)] px-4 py-2 text-xs font-semibold text-[var(--text)] hover:bg-[var(--bg)]"
          >
            Back to Job Search
          </Link>
        </div>
      </div>

      {showAddForm && (
        <form
          onSubmit={handleAddManual}
          className="mb-6 grid grid-cols-1 gap-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 shadow-sm sm:grid-cols-12"
        >
          <h2 className="text-sm font-semibold text-[var(--text)] sm:col-span-12">
            Add application manually
          </h2>
          <input
            required
            placeholder="Job title *"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            className="min-h-10 rounded-lg border border-[var(--border)] px-3 text-xs sm:col-span-4"
          />
          <input
            required
            placeholder="Company *"
            value={newCompany}
            onChange={(e) => setNewCompany(e.target.value)}
            className="min-h-10 rounded-lg border border-[var(--border)] px-3 text-xs sm:col-span-4"
          />
          <input
            placeholder="Platform (e.g. LinkedIn, Internshala, Naukri)"
            value={newPlatform}
            onChange={(e) => setNewPlatform(e.target.value)}
            className="min-h-10 rounded-lg border border-[var(--border)] px-3 text-xs sm:col-span-4"
          />
          <input
            placeholder="Location"
            value={newLocation}
            onChange={(e) => setNewLocation(e.target.value)}
            className="min-h-10 rounded-lg border border-[var(--border)] px-3 text-xs sm:col-span-4"
          />
          <input
            type="url"
            placeholder="Apply link (optional)"
            value={newApplyLink}
            onChange={(e) => setNewApplyLink(e.target.value)}
            className="min-h-10 rounded-lg border border-[var(--border)] px-3 text-xs sm:col-span-4"
          />
          <select
            value={newStatus}
            onChange={(e) => setNewStatus(e.target.value as ApplicationStatus)}
            className="min-h-10 rounded-lg border border-[var(--border)] bg-[var(--card)] px-2.5 text-xs sm:col-span-4"
          >
            {APPLICATION_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <div className="sm:col-span-3">
            <label className="mb-1 block text-[11px] text-[var(--muted)]">Deadline</label>
            <input
              type="date"
              value={newDeadline}
              onChange={(e) => setNewDeadline(e.target.value)}
              className="min-h-10 w-full rounded-lg border border-[var(--border)] px-2.5 text-xs"
            />
          </div>
          <div className="sm:col-span-3">
            <label className="mb-1 block text-[11px] text-[var(--muted)]">Interview date</label>
            <input
              type="date"
              value={newInterviewDate}
              onChange={(e) => setNewInterviewDate(e.target.value)}
              className="min-h-10 w-full rounded-lg border border-[var(--border)] px-2.5 text-xs"
            />
          </div>
          <div className="sm:col-span-6">
            <label className="mb-1 block text-[11px] text-[var(--muted)]">Notes</label>
            <input
              placeholder="Notes..."
              value={newNotes}
              onChange={(e) => setNewNotes(e.target.value)}
              className="min-h-10 w-full rounded-lg border border-[var(--border)] px-3 text-xs"
            />
          </div>
          <div className="flex justify-end sm:col-span-12">
            <button
              type="submit"
              disabled={adding}
              className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-600 disabled:opacity-60"
            >
              {adding ? "Saving..." : "Save Application"}
            </button>
          </div>
        </form>
      )}

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
        {Object.entries(counts).map(([label, value]) => (
          <div
            key={label}
            className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-sm"
          >
            <p className="text-xs font-medium text-[var(--muted)]">{label}</p>
            <p className="mt-1 text-2xl font-bold text-[var(--text)]">{value}</p>
          </div>
        ))}
      </section>

      {upcomingItems.length > 0 && (
        <section className="mt-6 rounded-2xl border border-indigo-200 bg-indigo-50/50 p-4">
          <h2 className="text-sm font-semibold text-indigo-950">
            Upcoming (Next 7 days)
          </h2>
          <ul className="mt-2 space-y-1.5 text-xs text-[var(--text)]">
            {upcomingItems.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center gap-2">
                <span className="rounded bg-[var(--card)] px-2 py-0.5 font-semibold text-indigo-700">
                  {item.date}
                </span>
                <span className="font-medium">{item.kind}:</span>
                <span>
                  {item.title} at {item.company}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {error && (
        <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-xs text-rose-700">
          {error}
        </p>
      )}

      {apps.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-dashed border-[var(--border)] bg-[var(--card)] p-10 text-center">
          <p className="text-base font-semibold text-[var(--text)]">No saved jobs yet</p>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Save jobs from the search page to track them here.
          </p>
        </div>
      ) : (
        <ul className="mt-6 space-y-4">
          {apps.map((app) => (
            <li
              key={app.id}
              className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 shadow-sm"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-[var(--text)]">{app.title}</h2>
                  <p className="text-sm font-medium text-[var(--text)]">
                    {app.company}
                    {app.location ? ` • ${app.location}` : ""}
                  </p>
                  {app.salary && (
                    <p className="mt-1 text-xs text-[var(--muted)]">{app.salary}</p>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {app.apply_link && (
                    <a
                      href={app.apply_link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-600"
                    >
                      Apply
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      editingId === app.id ? setEditingId(null) : startEdit(app)
                    }
                    className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] hover:bg-[var(--bg)]"
                  >
                    {editingId === app.id ? "Cancel" : "Edit"}
                  </button>
                  <button
                    type="button"
                    disabled={busyId === app.id}
                    onClick={() => void deleteRow(app.id)}
                    className="rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                  >
                    Delete
                  </button>
                </div>
              </div>

              {editingId === app.id ? (
                <div className="mt-4 grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-12">
                  <input
                    value={editDraft.title ?? ""}
                    onChange={(e) => setEditDraft({ ...editDraft, title: e.target.value })}
                    placeholder="Job title"
                    className="min-h-10 rounded-lg border border-[var(--border)] px-3 text-xs sm:col-span-4"
                  />
                  <input
                    value={editDraft.company ?? ""}
                    onChange={(e) => setEditDraft({ ...editDraft, company: e.target.value })}
                    placeholder="Company"
                    className="min-h-10 rounded-lg border border-[var(--border)] px-3 text-xs sm:col-span-4"
                  />
                  <input
                    value={editDraft.platform ?? ""}
                    onChange={(e) => setEditDraft({ ...editDraft, platform: e.target.value })}
                    placeholder="Platform"
                    className="min-h-10 rounded-lg border border-[var(--border)] px-3 text-xs sm:col-span-4"
                  />
                  <input
                    value={editDraft.location ?? ""}
                    onChange={(e) => setEditDraft({ ...editDraft, location: e.target.value })}
                    placeholder="Location"
                    className="min-h-10 rounded-lg border border-[var(--border)] px-3 text-xs sm:col-span-4"
                  />
                  <input
                    value={editDraft.apply_link ?? ""}
                    onChange={(e) => setEditDraft({ ...editDraft, apply_link: e.target.value })}
                    placeholder="Apply link (optional)"
                    className="min-h-10 rounded-lg border border-[var(--border)] px-3 text-xs sm:col-span-4"
                  />
                  <input
                    type="date"
                    value={editDraft.deadline ?? ""}
                    onChange={(e) => setEditDraft({ ...editDraft, deadline: e.target.value })}
                    className="min-h-10 rounded-lg border border-[var(--border)] px-2.5 text-xs sm:col-span-2"
                  />
                  <input
                    type="date"
                    value={editDraft.interview_date ?? ""}
                    onChange={(e) =>
                      setEditDraft({ ...editDraft, interview_date: e.target.value })
                    }
                    className="min-h-10 rounded-lg border border-[var(--border)] px-2.5 text-xs sm:col-span-2"
                  />
                  <input
                    value={editDraft.notes ?? ""}
                    onChange={(e) => setEditDraft({ ...editDraft, notes: e.target.value })}
                    placeholder="Notes"
                    className="min-h-10 rounded-lg border border-[var(--border)] px-3 text-xs sm:col-span-10"
                  />
                  <button
                    type="button"
                    disabled={busyId === app.id}
                    onClick={() => void saveEdit(app.id)}
                    className="min-h-10 rounded-lg bg-indigo-600 px-3 text-xs font-semibold text-white hover:bg-indigo-700 sm:col-span-2"
                  >
                    Save
                  </button>
                </div>
              ) : (
                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-12">
                <div className="sm:col-span-3">
                  <label className="mb-1 block text-xs font-medium text-[var(--muted)]">
                    Status
                  </label>
                  <select
                    value={app.status}
                    disabled={busyId === app.id}
                    onChange={(e) =>
                      void updateRow(app.id, {
                        status: e.target.value as ApplicationStatus,
                      })
                    }
                    className="min-h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--card)] px-2.5 text-xs text-[var(--text)]"
                  >
                    {APPLICATION_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-3">
                  <label className="mb-1 block text-xs font-medium text-[var(--muted)]">
                    Interview date (optional)
                  </label>
                  <input
                    type="date"
                    value={app.interview_date ?? ""}
                    disabled={busyId === app.id}
                    onChange={(e) =>
                      void updateRow(app.id, {
                        interview_date: e.target.value || null,
                      })
                    }
                    className="min-h-10 w-full rounded-lg border border-[var(--border)] px-2.5 text-xs text-[var(--text)]"
                  />
                </div>

                <div className="sm:col-span-6">
                  <label className="mb-1 block text-xs font-medium text-[var(--muted)]">
                    Notes
                  </label>
                  <input
                    type="text"
                    defaultValue={app.notes ?? ""}
                    placeholder="Add referral, prep notes, or follow-up..."
                    onBlur={(e) => {
                      const next = e.target.value.trim() || null;
                      if (next !== (app.notes ?? null)) {
                        void updateRow(app.id, { notes: next });
                      }
                    }}
                    className="min-h-10 w-full rounded-lg border border-[var(--border)] px-3 text-xs text-[var(--text)]"
                  />
                </div>
              </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
