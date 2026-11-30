"use client";

import React, { useCallback, useMemo, useState } from "react";
import {
  AlertTriangle,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Download,
  FileUp,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import type {
  CalendarEventItem,
  CalendarEventType,
  CalendarWorkspacePayload,
} from "@/types/domain";
import { formatUtcToIst, toIstDayKey } from "@/lib/time/ist";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { Modal } from "@/components/ui/Modal";
import { DashboardSkeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/ToastProvider";

interface CalendarWorkspaceViewProps {
  initialData: CalendarWorkspacePayload;
}

const EVENT_TYPE_BADGE: Record<CalendarEventType, { label: string; className: string }> = {
  academic: { label: "Academic", className: "bg-blue-500/15 text-[var(--brand-blue)]" },
  holiday: { label: "Holiday", className: "bg-teal-500/15 text-[var(--brand-teal)]" },
  exam: { label: "Exam", className: "bg-rose-500/15 text-[var(--brand-rose)]" },
  practical: { label: "Practical", className: "bg-indigo-500/15 text-indigo-600 dark:text-indigo-300" },
  deadline: { label: "Deadline", className: "bg-amber-500/15 text-[var(--brand-amber)]" },
  announcement: { label: "Announcement", className: "bg-slate-500/15 text-[var(--text-primary)]" },
};

function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

export function CalendarWorkspaceView({ initialData }: CalendarWorkspaceViewProps) {
  const { pushToast } = useToast();
  const [data, setData] = useState<CalendarWorkspacePayload>(initialData);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<"month" | "week" | "day">("month");
  const [anchorDate, setAnchorDate] = useState<Date>(() => new Date());
  const [typeFilter, setTypeFilter] = useState<string>("all");

  // Create Event Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [evTitle, setEvTitle] = useState("");
  const [evDesc, setEvDesc] = useState("");
  const [evType, setEvType] = useState<CalendarEventType>("academic");
  const [evScope, setEvScope] = useState<"institution" | "department" | "batch">(
    initialData.role === "teacher"
      ? "batch"
      : initialData.role === "hod"
        ? "department"
        : "institution"
  );
  const [evDeptId, setEvDeptId] = useState(
    initialData.profile.department_id ?? initialData.departments[0]?.id ?? ""
  );
  const [evBatchId, setEvBatchId] = useState(initialData.batches[0]?.id ?? "");
  const [evStartLocal, setEvStartLocal] = useState("");
  const [evEndLocal, setEvEndLocal] = useState("");
  const [evAllDay, setEvAllDay] = useState(false);
  const [savingEvent, setSavingEvent] = useState(false);

  // Calendar PDF Upload Modal (HOD / Super Admin)
  const [pdfOpen, setPdfOpen] = useState(false);
  const [pdfTitle, setPdfTitle] = useState("");
  const [pdfYear, setPdfYear] = useState("2026-27");
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [uploadingPdf, setUploadingPdf] = useState(false);

  const canManageEvents =
    data.role === "teacher" || data.role === "hod" || data.role === "super_admin";
  const canUploadPdf = data.role === "hod" || data.role === "super_admin";

  const refreshCalendar = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/calendar", { cache: "no-store" });
      const body = (await res.json()) as CalendarWorkspacePayload & { error?: string };
      if (!res.ok) throw new Error(body.error ?? "Failed to sync calendar");
      setData(body);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to load calendar";
      setError(msg);
      pushToast({ title: "Sync error", description: msg, tone: "error" });
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  const filteredEvents = useMemo(
    () =>
      data.events.filter((ev) =>
        typeFilter === "all" ? true : ev.event_type === typeFilter
      ),
    [data.events, typeFilter]
  );

  const eventsByIstDay = useMemo(() => {
    const map = new Map<string, CalendarEventItem[]>();
    for (const ev of filteredEvents) {
      const key = toIstDayKey(ev.starts_at);
      if (!key) continue;
      const list = map.get(key) ?? [];
      list.push(ev);
      map.set(key, list);
    }
    return map;
  }, [filteredEvents]);

  const visibleDays = useMemo(() => {
    if (viewMode === "day") {
      return [anchorDate];
    }
    if (viewMode === "week") {
      const dayOfWeek = anchorDate.getDay();
      const sunday = addDays(anchorDate, -dayOfWeek);
      return Array.from({ length: 7 }, (_, i) => addDays(sunday, i));
    }
    const year = anchorDate.getFullYear();
    const month = anchorDate.getMonth();
    const first = new Date(year, month, 1);
    const startOffset = first.getDay();
    const startCell = addDays(first, -startOffset);
    return Array.from({ length: 35 }, (_, i) => addDays(startCell, i));
  }, [anchorDate, viewMode]);

  const navigateRange = (dir: -1 | 1) => {
    if (viewMode === "day") {
      setAnchorDate((d) => addDays(d, dir));
    } else if (viewMode === "week") {
      setAnchorDate((d) => addDays(d, dir * 7));
    } else {
      setAnchorDate((d) => new Date(d.getFullYear(), d.getMonth() + dir, 1));
    }
  };

  const rangeLabel = useMemo(() => {
    if (viewMode === "day") {
      return anchorDate.toLocaleDateString("en-IN", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      });
    }
    if (viewMode === "week") {
      const first = visibleDays[0];
      const last = visibleDays[6];
      return `${first.toLocaleDateString("en-IN", { day: "numeric", month: "short" })} – ${last.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}`;
    }
    return anchorDate.toLocaleDateString("en-IN", { month: "long", year: "numeric" });
  }, [anchorDate, viewMode, visibleDays]);

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evStartLocal || !evEndLocal) return;
    setSavingEvent(true);
    try {
      const res = await fetch("/api/calendar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: evTitle,
          description: evDesc,
          event_type: evType,
          scope: evScope,
          department_id: evScope === "department" ? evDeptId : null,
          batch_id: evScope === "batch" ? evBatchId : null,
          starts_at_utc: new Date(evStartLocal).toISOString(),
          ends_at_utc: new Date(evEndLocal).toISOString(),
          all_day: evAllDay,
        }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error ?? "Failed to save event");
      setCreateOpen(false);
      setEvTitle("");
      setEvDesc("");
      pushToast({ title: "Calendar event added", tone: "success" });
      await refreshCalendar();
    } catch (err) {
      pushToast({
        title: "Could not create event",
        description: err instanceof Error ? err.message : undefined,
        tone: "error",
      });
    } finally {
      setSavingEvent(false);
    }
  };

  const handleDeleteEvent = async (id: string) => {
    try {
      const res = await fetch(`/api/calendar?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error ?? "Delete failed");
      pushToast({ title: "Event removed", tone: "success" });
      await refreshCalendar();
    } catch (err) {
      pushToast({
        title: "Cannot delete event",
        description: err instanceof Error ? err.message : undefined,
        tone: "error",
      });
    }
  };

  const handleUploadPdf = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pdfFile) return;
    setUploadingPdf(true);
    try {
      const fd = new FormData();
      fd.append("file", pdfFile);
      fd.append("title", pdfTitle);
      fd.append("academic_year", pdfYear);

      const res = await fetch("/api/calendar/pdf", { method: "POST", body: fd });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error ?? "Upload failed");
      setPdfOpen(false);
      setPdfTitle("");
      setPdfFile(null);
      pushToast({ title: "Academic calendar PDF published", tone: "success" });
      await refreshCalendar();
    } catch (err) {
      pushToast({
        title: "PDF upload failed",
        description: err instanceof Error ? err.message : undefined,
        tone: "error",
      });
    } finally {
      setUploadingPdf(false);
    }
  };

  const handleDownloadPdf = async (pdfId: string) => {
    try {
      const res = await fetch(`/api/calendar/pdf/${pdfId}`, { cache: "no-store" });
      const body = (await res.json()) as { signedUrl?: string; error?: string };
      if (!res.ok || !body.signedUrl) throw new Error(body.error ?? "Download failed");
      window.open(body.signedUrl, "_blank", "noopener,noreferrer");
    } catch (err) {
      pushToast({
        title: "Download error",
        description: err instanceof Error ? err.message : undefined,
        tone: "error",
      });
    }
  };

  return (
    <DashboardShell profile={data.profile}>
      {loading ? (
        <DashboardSkeleton />
      ) : error ? (
        <div role="alert" className="saas-card rounded-2xl p-10 text-center">
          <AlertTriangle className="mx-auto h-10 w-10 text-[var(--brand-rose)]" />
          <h2 className="mt-3 text-lg font-semibold">Failed to load Calendar</h2>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">{error}</p>
          <button
            type="button"
            onClick={refreshCalendar}
            className="mt-4 rounded-xl bg-[var(--brand-blue)] px-4 py-2 text-xs font-semibold text-white"
          >
            Retry
          </button>
        </div>
      ) : (
        <div className="animate-enter space-y-6">
          {/* Header */}
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                Academic Calendar & Events
              </h1>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Assignment deadlines auto-sync in Asia/Kolkata (IST) alongside campus events
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={refreshCalendar}
                className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Refresh
              </button>
              {canUploadPdf && (
                <button
                  type="button"
                  onClick={() => setPdfOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--brand-teal)]"
                >
                  <FileUp className="h-3.5 w-3.5" />
                  Upload Calendar PDF
                </button>
              )}
              {canManageEvents && (
                <button
                  type="button"
                  onClick={() => setCreateOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--brand-blue)] px-4 py-2 text-xs font-semibold text-white"
                >
                  <Plus className="h-4 w-4" />
                  Add Event
                </button>
              )}
            </div>
          </div>

          {/* Toolbar */}
          <div className="saas-card flex flex-col gap-3 rounded-2xl p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="Previous period"
                onClick={() => navigateRange(-1)}
                className="rounded-lg border border-[var(--border-subtle)] p-1.5 hover:bg-[var(--bg-surface-elevated)]"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setAnchorDate(new Date())}
                className="rounded-lg border border-[var(--border-subtle)] px-3 py-1 text-xs font-semibold"
              >
                Today
              </button>
              <button
                type="button"
                aria-label="Next period"
                onClick={() => navigateRange(1)}
                className="rounded-lg border border-[var(--border-subtle)] p-1.5 hover:bg-[var(--bg-surface-elevated)]"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              <h2 className="ml-2 text-sm font-bold text-[var(--text-primary)]">{rangeLabel}</h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div role="group" aria-label="Calendar view mode" className="inline-flex rounded-xl border border-[var(--border-subtle)] p-0.5 text-xs">
                {(["month", "week", "day"] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setViewMode(mode)}
                    className={`rounded-lg px-3 py-1 font-semibold capitalize ${
                      viewMode === mode
                        ? "bg-[var(--brand-blue)] text-white"
                        : "text-[var(--text-secondary)]"
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>

              <select
                aria-label="Filter by event type"
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-1.5 text-xs font-medium"
              >
                <option value="all">All Event Types</option>
                <option value="academic">Academic</option>
                <option value="holiday">Holiday</option>
                <option value="exam">Exam</option>
                <option value="practical">Practical</option>
                <option value="deadline">Deadline</option>
                <option value="announcement">Announcement</option>
              </select>
            </div>
          </div>

          {/* Calendar Grid */}
          {viewMode === "month" ? (
            <div className="saas-card overflow-x-auto rounded-2xl p-4">
              <div className="min-w-[640px]">
                <div className="grid grid-cols-7 gap-2 pb-2 text-center text-[11px] font-semibold uppercase text-[var(--text-secondary)]">
                  {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
                    <div key={d}>{d}</div>
                  ))}
                </div>
                <div className="grid grid-cols-7 gap-2">
                  {visibleDays.map((day) => {
                    const key = toIstDayKey(day);
                    const dayEvents = eventsByIstDay.get(key) ?? [];
                    const isCurrentMonth = day.getMonth() === anchorDate.getMonth();
                    return (
                      <div
                        key={key}
                        className={`min-h-24 rounded-xl border border-[var(--border-subtle)] p-2 ${
                          isCurrentMonth
                            ? "bg-[var(--bg-surface)]"
                            : "bg-[var(--bg-surface-elevated)]/50 opacity-60"
                        }`}
                      >
                        <p className="font-mono text-[11px] font-semibold text-[var(--text-secondary)]">
                          {day.getDate()}
                        </p>
                        <div className="mt-1 space-y-1">
                          {dayEvents.slice(0, 3).map((ev) => {
                            const badge = EVENT_TYPE_BADGE[ev.event_type];
                            return (
                              <div
                                key={ev.id}
                                title={ev.title}
                                className={`truncate rounded px-1.5 py-0.5 text-[10px] font-semibold ${badge.className}`}
                              >
                                {ev.title}
                              </div>
                            );
                          })}
                          {dayEvents.length > 3 && (
                            <p className="text-[10px] text-[var(--text-secondary)]">
                              +{dayEvents.length - 3} more
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-7">
              {visibleDays.map((day) => {
                const key = toIstDayKey(day);
                const dayEvents = eventsByIstDay.get(key) ?? [];
                return (
                  <div
                    key={key}
                    className={`saas-card rounded-2xl p-4 ${
                      viewMode === "day" ? "md:col-span-7" : ""
                    }`}
                  >
                    <p className="text-xs font-bold text-[var(--text-primary)]">
                      {day.toLocaleDateString("en-IN", {
                        weekday: "short",
                        day: "numeric",
                        month: "short",
                      })}
                    </p>
                    {dayEvents.length === 0 ? (
                      <p className="mt-3 text-[11px] text-[var(--text-secondary)]">
                        No events scheduled.
                      </p>
                    ) : (
                      <ul className="mt-3 space-y-2">
                        {dayEvents.map((ev) => {
                          const badge = EVENT_TYPE_BADGE[ev.event_type];
                          return (
                            <li
                              key={ev.id}
                              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] p-2.5 text-xs"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${badge.className}`}
                                >
                                  {badge.label}
                                </span>
                                {ev.can_delete && (
                                  <button
                                    type="button"
                                    aria-label={`Delete ${ev.title}`}
                                    onClick={() => handleDeleteEvent(ev.id)}
                                    className="text-[var(--brand-rose)] hover:opacity-75"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                              <p className="mt-1.5 font-semibold text-[var(--text-primary)]">
                                {ev.title}
                              </p>
                              <p className="mt-0.5 font-mono text-[10px] text-[var(--text-secondary)]">
                                {formatUtcToIst(ev.starts_at)}
                              </p>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Official Academic Calendar PDFs + Upcoming Events List */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="saas-card rounded-2xl p-5">
              <h2 className="flex items-center gap-2 text-base font-semibold">
                <CalendarDays className="h-4 w-4 text-[var(--brand-teal)]" />
                Official Academic Calendar PDFs
              </h2>
              {data.pdfs.length === 0 ? (
                <p className="mt-4 text-xs text-[var(--text-secondary)]">
                  No academic calendar PDFs uploaded yet.
                </p>
              ) : (
                <ul className="mt-4 space-y-2.5 text-xs">
                  {data.pdfs.map((pdf) => (
                    <li
                      key={pdf.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] p-3"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-[var(--text-primary)]">
                          {pdf.title}
                        </p>
                        <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                          {pdf.academic_year} · {(pdf.byte_size / 1024).toFixed(1)} KB
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDownloadPdf(pdf.id)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[var(--brand-blue)] px-3 py-1.5 text-[11px] font-semibold text-white"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download PDF
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="saas-card rounded-2xl p-5">
              <h2 className="text-base font-semibold">Chronological Event Feed</h2>
              {filteredEvents.length === 0 ? (
                <p className="mt-4 text-xs text-[var(--text-secondary)]">
                  No scheduled events or deadlines match the filter.
                </p>
              ) : (
                <ul className="mt-4 max-h-72 space-y-2.5 overflow-y-auto text-xs">
                  {filteredEvents.slice(0, 15).map((ev) => {
                    const badge = EVENT_TYPE_BADGE[ev.event_type];
                    return (
                      <li
                        key={ev.id}
                        className="flex items-start justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] p-3"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${badge.className}`}
                            >
                              {badge.label}
                            </span>
                            {ev.is_auto_deadline && (
                              <span className="text-[10px] font-semibold text-[var(--brand-teal)]">
                                Auto-Synced Deadline
                              </span>
                            )}
                          </div>
                          <p className="mt-1 font-semibold text-[var(--text-primary)]">
                            {ev.title}
                          </p>
                          <p className="mt-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
                            {formatUtcToIst(ev.starts_at)}
                          </p>
                        </div>
                        {ev.can_delete && (
                          <button
                            type="button"
                            aria-label={`Remove ${ev.title}`}
                            onClick={() => handleDeleteEvent(ev.id)}
                            className="text-[var(--brand-rose)] hover:opacity-75"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        </div>
      )}

      {/* Create Event Modal */}
      {canManageEvents && (
        <Modal
          open={createOpen}
          onClose={() => setCreateOpen(false)}
          title="Schedule Calendar Event"
          description="Scope is enforced server-side according to your role."
        >
          <form onSubmit={handleCreateEvent} className="space-y-3 text-xs">
            <div>
              <label className="block font-semibold">Event Title</label>
              <input
                type="text"
                required
                minLength={3}
                value={evTitle}
                onChange={(e) => setEvTitle(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold">Event Type</label>
                <select
                  value={evType}
                  onChange={(e) => setEvType(e.target.value as CalendarEventType)}
                  className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm"
                >
                  <option value="academic">Academic</option>
                  <option value="holiday">Holiday</option>
                  <option value="exam">Exam</option>
                  <option value="practical">Practical</option>
                  <option value="deadline">Deadline</option>
                  <option value="announcement">Announcement</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold">Visibility Scope</label>
                <select
                  value={evScope}
                  onChange={(e) =>
                    setEvScope(e.target.value as "institution" | "department" | "batch")
                  }
                  className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm"
                >
                  {data.role === "super_admin" && (
                    <option value="institution">Institution-wide</option>
                  )}
                  {(data.role === "hod" || data.role === "super_admin") && (
                    <option value="department">Department</option>
                  )}
                  <option value="batch">Batch</option>
                </select>
              </div>
            </div>

            {evScope === "department" && data.role === "super_admin" && (
              <div>
                <label className="block font-semibold">Department</label>
                <select
                  value={evDeptId}
                  onChange={(e) => setEvDeptId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm"
                >
                  {data.departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.code} · {d.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {evScope === "batch" && (
              <div>
                <label className="block font-semibold">Batch</label>
                <select
                  value={evBatchId}
                  onChange={(e) => setEvBatchId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm"
                >
                  {data.batches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.code} · {b.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold">Starts (IST)</label>
                <input
                  type="datetime-local"
                  required
                  value={evStartLocal}
                  onChange={(e) => setEvStartLocal(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block font-semibold">Ends (IST)</label>
                <input
                  type="datetime-local"
                  required
                  value={evEndLocal}
                  onChange={(e) => setEvEndLocal(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 font-medium">
              <input
                type="checkbox"
                checked={evAllDay}
                onChange={(e) => setEvAllDay(e.target.checked)}
              />
              All-day event
            </label>

            <div>
              <label className="block font-semibold">Description (Optional)</label>
              <textarea
                rows={2}
                value={evDesc}
                onChange={(e) => setEvDesc(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] p-2 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEvent}
                className="rounded-xl bg-[var(--brand-blue)] px-4 py-2 font-semibold text-white"
              >
                {savingEvent ? "Saving..." : "Publish Event"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Upload Academic Calendar PDF Modal */}
      {canUploadPdf && (
        <Modal
          open={pdfOpen}
          onClose={() => setPdfOpen(false)}
          title="Upload Official Academic Calendar PDF"
        >
          <form onSubmit={handleUploadPdf} className="space-y-3 text-xs">
            <div>
              <label className="block font-semibold">Title</label>
              <input
                type="text"
                required
                minLength={3}
                placeholder="e.g. GPTC Palakkad Odd Semester Calendar 2026"
                value={pdfTitle}
                onChange={(e) => setPdfTitle(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block font-semibold">Academic Year</label>
              <input
                type="text"
                required
                minLength={4}
                value={pdfYear}
                onChange={(e) => setPdfYear(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block font-semibold">Calendar PDF</label>
              <input
                type="file"
                required
                accept=".pdf,application/pdf"
                onChange={(e) => setPdfFile(e.target.files?.[0] ?? null)}
                className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] p-2 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPdfOpen(false)}
                className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={uploadingPdf}
                className="rounded-xl bg-[var(--brand-blue)] px-4 py-2 font-semibold text-white"
              >
                {uploadingPdf ? "Uploading..." : "Publish PDF"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </DashboardShell>
  );
}
