"use client";

import React, { useCallback, useMemo, useState } from "react";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Clock,
  Filter,
  History,
  Play,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
} from "lucide-react";
import type {
  DeadlinesWorkspacePayload,
  DeadlineTaskRecord,
  FacultySubmissionRow,
  StatusHistoryEntry,
  SubmissionStatus,
} from "@/types/domain";
import { formatRelativeDeadlineIst, formatUtcToIst } from "@/lib/time/ist";
import { formatDelayDuration } from "@/lib/deadlines/state-machine";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { AnimatedCounter } from "@/components/ui/AnimatedCounter";
import { Modal } from "@/components/ui/Modal";
import { DashboardSkeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/ToastProvider";

interface DeadlinesWorkspaceViewProps {
  initialData: DeadlinesWorkspacePayload;
}

const STATUS_BADGE_MAP: Record<
  SubmissionStatus,
  { label: string; className: string }
> = {
  not_submitted: {
    label: "Not Submitted",
    className: "bg-slate-500/15 text-[var(--text-secondary)]",
  },
  on_time: {
    label: "On Time",
    className: "bg-teal-500/15 text-[var(--brand-teal)]",
  },
  late_submission: {
    label: "Late Submission",
    className: "bg-amber-500/15 text-[var(--brand-amber)]",
  },
  overdue: {
    label: "Overdue",
    className: "bg-rose-500/15 text-[var(--brand-rose)]",
  },
  under_review: {
    label: "Under Review",
    className: "bg-blue-500/15 text-[var(--brand-blue)]",
  },
  approved: {
    label: "Approved",
    className: "bg-teal-500/15 text-[var(--brand-teal)]",
  },
  rejected: {
    label: "Rejected",
    className: "bg-rose-500/15 text-[var(--brand-rose)]",
  },
  resubmission_required: {
    label: "Resubmission Required",
    className: "bg-amber-500/15 text-[var(--brand-amber)]",
  },
};

export function DeadlinesWorkspaceView({ initialData }: DeadlinesWorkspaceViewProps) {
  const { pushToast } = useToast();
  const [data, setData] = useState<DeadlinesWorkspacePayload>(initialData);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [allocationFilter, setAllocationFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");

  // Student submit modal
  const [submitTask, setSubmitTask] = useState<DeadlineTaskRecord | null>(null);
  const [submissionNotes, setSubmissionNotes] = useState("");
  const [submittingWork, setSubmittingWork] = useState(false);

  // Teacher review modal
  const [reviewRow, setReviewRow] = useState<FacultySubmissionRow | null>(null);
  const [reviewDecision, setReviewDecision] = useState<
    "under_review" | "approved" | "rejected" | "resubmission_required"
  >("approved");
  const [reviewReason, setReviewReason] = useState("");
  const [reviewMarks, setReviewMarks] = useState("");
  const [savingReview, setSavingReview] = useState(false);

  // Publish modal (Teacher / HOD / Super Admin)
  const [publishOpen, setPublishOpen] = useState(false);
  const [pubAllocId, setPubAllocId] = useState(initialData.allocations[0]?.id ?? "");
  const [pubTitle, setPubTitle] = useState("");
  const [pubKind, setPubKind] = useState<"assignment" | "lab_record" | "practical">("lab_record");
  const [pubDueLocal, setPubDueLocal] = useState("");
  const [pubMaxMarks, setPubMaxMarks] = useState("20");
  const [pubAllowLate, setPubAllowLate] = useState(true);
  const [pubDesc, setPubDesc] = useState("");
  const [publishing, setPublishing] = useState(false);

  // Status history modal
  const [historyTitle, setHistoryTitle] = useState<string | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyItems, setHistoryItems] = useState<StatusHistoryEntry[]>([]);

  const [runningCron, setRunningCron] = useState(false);

  const canPublish = data.role === "teacher" || data.role === "hod" || data.role === "super_admin";
  const canTriggerCron = data.role === "hod" || data.role === "super_admin";

  const refreshWorkspace = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/deadlines", { cache: "no-store" });
      const body = (await res.json()) as DeadlinesWorkspacePayload & { error?: string };
      if (!res.ok) throw new Error(body.error ?? "Failed to sync deadlines");
      setData(body);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to load deadlines";
      setError(msg);
      pushToast({ title: "Sync error", description: msg, tone: "error" });
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  const openHistoryModal = async (submissionId: string | null, title: string) => {
    if (!submissionId) {
      pushToast({ title: "No submission history recorded yet", tone: "info" });
      return;
    }
    setHistoryTitle(title);
    setHistoryLoading(true);
    setHistoryItems([]);
    try {
      const res = await fetch(`/api/submissions/${submissionId}/history`, { cache: "no-store" });
      const body = (await res.json()) as { history?: StatusHistoryEntry[]; error?: string };
      if (!res.ok) throw new Error(body.error ?? "Failed to fetch history");
      setHistoryItems(body.history ?? []);
    } catch (err) {
      pushToast({
        title: "Could not load status history",
        description: err instanceof Error ? err.message : undefined,
        tone: "error",
      });
    } finally {
      setHistoryLoading(false);
    }
  };

  const handleStudentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!submitTask) return;
    setSubmittingWork(true);
    try {
      const res = await fetch("/api/submissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          assignment_id: submitTask.id,
          submission_notes: submissionNotes,
        }),
      });
      const body = (await res.json()) as {
        error?: string;
        status?: SubmissionStatus;
        delaySeconds?: number;
      };
      if (!res.ok) throw new Error(body.error ?? "Submission failed");

      setSubmitTask(null);
      setSubmissionNotes("");
      pushToast({
        title: `Submitted (${STATUS_BADGE_MAP[body.status ?? "on_time"].label})`,
        description:
          body.delaySeconds && body.delaySeconds > 0
            ? `Recorded delay: ${formatDelayDuration(body.delaySeconds)}`
            : "Submitted within UTC deadline",
        tone: "success",
      });
      await refreshWorkspace();
    } catch (err) {
      pushToast({
        title: "Submission rejected",
        description: err instanceof Error ? err.message : undefined,
        tone: "error",
      });
    } finally {
      setSubmittingWork(false);
    }
  };

  const handleTeacherReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewRow?.submission_id) return;
    setSavingReview(true);
    try {
      const res = await fetch("/api/submissions/review", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          submission_id: reviewRow.submission_id,
          decision: reviewDecision,
          reason: reviewReason,
          marks: reviewMarks.trim() === "" ? null : Number(reviewMarks),
        }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error ?? "Review failed");

      setReviewRow(null);
      setReviewReason("");
      setReviewMarks("");
      pushToast({ title: "Evaluation recorded", tone: "success" });
      await refreshWorkspace();
    } catch (err) {
      pushToast({
        title: "Could not save evaluation",
        description: err instanceof Error ? err.message : undefined,
        tone: "error",
      });
    } finally {
      setSavingReview(false);
    }
  };

  const handlePublishTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pubAllocId || !pubDueLocal) return;
    setPublishing(true);
    try {
      const dueUtcIso = new Date(pubDueLocal).toISOString();
      const res = await fetch("/api/assignments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          allocation_id: pubAllocId,
          title: pubTitle,
          kind: pubKind,
          description: pubDesc,
          due_at_utc: dueUtcIso,
          max_marks: Number(pubMaxMarks),
          allow_late_submission: pubAllowLate,
        }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error ?? "Failed to publish task");
      setPublishOpen(false);
      setPubTitle("");
      setPubDesc("");
      pushToast({ title: "Task published with UTC deadline", tone: "success" });
      await refreshWorkspace();
    } catch (err) {
      pushToast({
        title: "Publish failed",
        description: err instanceof Error ? err.message : undefined,
        tone: "error",
      });
    } finally {
      setPublishing(false);
    }
  };

  const handleTriggerMaintenance = async () => {
    setRunningCron(true);
    try {
      const res = await fetch("/api/cron/deadlines", { method: "POST" });
      const body = (await res.json()) as {
        error?: string;
        result?: { overdue_marked: number; reminders_sent: number; digests_sent: number };
      };
      if (!res.ok) throw new Error(body.error ?? "Maintenance run failed");
      pushToast({
        title: "Overdue & reminder maintenance completed",
        description: `Overdue: ${body.result?.overdue_marked ?? 0}, Reminders: ${body.result?.reminders_sent ?? 0}, Digests: ${body.result?.digests_sent ?? 0}`,
        tone: "success",
      });
      await refreshWorkspace();
    } catch (err) {
      pushToast({
        title: "Maintenance failed",
        description: err instanceof Error ? err.message : undefined,
        tone: "error",
      });
    } finally {
      setRunningCron(false);
    }
  };

  const filteredStudentTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return data.tasks.filter((task) => {
      const status = task.my_submission?.status ?? "not_submitted";
      if (statusFilter !== "all" && status !== statusFilter) return false;
      if (allocationFilter !== "all" && task.allocation_id !== allocationFilter) return false;
      if (
        q &&
        !task.title.toLowerCase().includes(q) &&
        !task.subject_code.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [data.tasks, statusFilter, allocationFilter, searchQuery]);

  const filteredFacultyRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return data.submissions.filter((row) => {
      if (statusFilter !== "all" && row.status !== statusFilter) return false;
      if (allocationFilter !== "all") {
        const alloc = data.allocations.find((a) => a.id === allocationFilter);
        if (alloc && row.subject_code !== alloc.subject_code) return false;
      }
      if (
        q &&
        !row.student_name.toLowerCase().includes(q) &&
        !row.assignment_title.toLowerCase().includes(q) &&
        !(row.register_number ?? "").toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [data.submissions, data.allocations, statusFilter, allocationFilter, searchQuery]);

  return (
    <DashboardShell profile={data.profile}>
      {loading ? (
        <DashboardSkeleton />
      ) : error ? (
        <div role="alert" className="saas-card rounded-2xl p-10 text-center">
          <AlertTriangle className="mx-auto h-10 w-10 text-[var(--brand-rose)]" />
          <h2 className="mt-3 text-lg font-semibold">Failed to load Deadlines Engine</h2>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">{error}</p>
          <button
            type="button"
            onClick={refreshWorkspace}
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
                Deadlines & Late Submission Engine
              </h1>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                UTC-anchored deadlines displayed in Asia/Kolkata (IST) with full state history
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={refreshWorkspace}
                className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-elevated)]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Refresh
              </button>
              {canTriggerCron && (
                <button
                  type="button"
                  disabled={runningCron}
                  onClick={handleTriggerMaintenance}
                  className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--brand-teal)] hover:bg-[var(--bg-surface-elevated)] disabled:opacity-50"
                >
                  <Play className="h-3.5 w-3.5" />
                  {runningCron ? "Running Job..." : "Run Overdue Check"}
                </button>
              )}
              {canPublish && (
                <button
                  type="button"
                  disabled={data.allocations.length === 0}
                  onClick={() => setPublishOpen(true)}
                  className="inline-flex items-center gap-2 rounded-xl bg-[var(--brand-blue)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--brand-blue-hover)] disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" />
                  Set New Deadline
                </button>
              )}
            </div>
          </div>

          {/* Late Submission Statistics Strip */}
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
            <div className="saas-card rounded-2xl border-t-4 border-t-[var(--brand-teal-fill)] p-4">
              <p className="text-[11px] font-semibold uppercase text-[var(--text-secondary)]">
                On Time
              </p>
              <p className="mt-2 text-2xl font-bold text-[var(--text-primary)]">
                <AnimatedCounter value={data.lateStats.on_time_count} />
              </p>
            </div>
            <div className="saas-card rounded-2xl border-t-4 border-t-[var(--brand-amber)] p-4">
              <p className="text-[11px] font-semibold uppercase text-[var(--text-secondary)]">
                Late Submissions
              </p>
              <p className="mt-2 text-2xl font-bold text-[var(--text-primary)]">
                <AnimatedCounter value={data.lateStats.late_count} />
              </p>
            </div>
            <div className="saas-card rounded-2xl border-t-4 border-t-[var(--brand-rose)] p-4">
              <p className="text-[11px] font-semibold uppercase text-[var(--text-secondary)]">
                Overdue
              </p>
              <p className="mt-2 text-2xl font-bold text-[var(--text-primary)]">
                <AnimatedCounter value={data.lateStats.overdue_count} />
              </p>
            </div>
            <div className="saas-card rounded-2xl border-t-4 border-t-[var(--brand-blue)] p-4">
              <p className="text-[11px] font-semibold uppercase text-[var(--text-secondary)]">
                Approved
              </p>
              <p className="mt-2 text-2xl font-bold text-[var(--text-primary)]">
                <AnimatedCounter value={data.lateStats.approved_count} />
              </p>
            </div>
            <div className="saas-card col-span-2 rounded-2xl border-t-4 border-t-[var(--brand-navy)] p-4 lg:col-span-1">
              <p className="text-[11px] font-semibold uppercase text-[var(--text-secondary)]">
                Avg Late Delay
              </p>
              <p className="mt-2 text-lg font-bold text-[var(--text-primary)]">
                {data.lateStats.avg_late_delay_seconds > 0
                  ? formatDelayDuration(data.lateStats.avg_late_delay_seconds)
                  : "0s"}
              </p>
            </div>
          </div>

          {/* Filter Bar */}
          <div className="saas-card flex flex-col gap-3 rounded-2xl p-4 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--text-secondary)]" />
              <input
                type="search"
                aria-label="Search tasks or students"
                placeholder={
                  data.role === "student"
                    ? "Search by task title or subject code..."
                    : "Search student name, reg no, or task..."
                }
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] py-2 pl-9 pr-3 text-xs text-[var(--text-primary)] focus:border-[var(--brand-blue)] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Filter className="h-4 w-4 text-[var(--text-secondary)]" />
              <select
                aria-label="Filter by submission status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-xs font-medium text-[var(--text-primary)]"
              >
                <option value="all">All Statuses</option>
                <option value="not_submitted">Not Submitted</option>
                <option value="on_time">On Time</option>
                <option value="late_submission">Late Submission</option>
                <option value="overdue">Overdue</option>
                <option value="under_review">Under Review</option>
                <option value="approved">Approved</option>
                <option value="rejected">Rejected</option>
                <option value="resubmission_required">Resubmission Required</option>
              </select>

              <select
                aria-label="Filter by subject"
                value={allocationFilter}
                onChange={(e) => setAllocationFilter(e.target.value)}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-xs font-medium text-[var(--text-primary)]"
              >
                <option value="all">All Subjects</option>
                {data.allocations.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.subject_code} ({a.batch_code})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Student View */}
          {data.role === "student" ? (
            <section aria-label="Assigned deadlines" className="space-y-3">
              {filteredStudentTasks.length === 0 ? (
                <div className="saas-card rounded-2xl p-10 text-center">
                  <CalendarClock className="mx-auto h-8 w-8 text-[var(--text-secondary)] opacity-60" />
                  <p className="mt-3 text-sm font-semibold">No matching tasks found</p>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">
                    Adjust your filters or wait for faculty to publish tasks for your batch.
                  </p>
                </div>
              ) : (
                filteredStudentTasks.map((task) => {
                  const sub = task.my_submission;
                  const status: SubmissionStatus = sub?.status ?? "not_submitted";
                  const badge = STATUS_BADGE_MAP[status];
                  const rel = formatRelativeDeadlineIst(task.original_deadline_at);
                  const canSubmit =
                    status === "not_submitted" ||
                    status === "rejected" ||
                    status === "resubmission_required" ||
                    (status === "overdue" && task.allow_late_submission);

                  return (
                    <article
                      key={task.id}
                      className="saas-card flex flex-col justify-between gap-4 rounded-2xl p-5 sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-md bg-[var(--bg-surface-elevated)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--brand-blue)]">
                            {task.subject_code}
                          </span>
                          <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badge.className}`}>
                            {badge.label}
                          </span>
                          {sub && sub.time_status === "late" && sub.delay_seconds > 0 && (
                            <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-[var(--brand-amber)]">
                              Delay: {formatDelayDuration(sub.delay_seconds)}
                            </span>
                          )}
                        </div>
                        <h2 className="text-base font-semibold text-[var(--text-primary)]">
                          {task.title}
                        </h2>
                        <p className="text-xs text-[var(--text-secondary)]">
                          {task.subject_name} · {task.batch_code} · Max {task.max_marks} marks
                        </p>
                        <p className="flex items-center gap-1.5 font-mono text-[11px] text-[var(--text-secondary)]">
                          <Clock className="h-3.5 w-3.5" />
                          Deadline: {formatUtcToIst(task.original_deadline_at)} ({rel.label})
                        </p>
                        {sub?.feedback && (
                          <p className="mt-1 rounded-lg bg-[var(--bg-surface-elevated)] px-3 py-1.5 text-xs text-[var(--text-primary)]">
                            Faculty feedback: {sub.feedback}
                            {sub.marks !== null ? ` · Marks: ${sub.marks}/${task.max_marks}` : ""}
                          </p>
                        )}
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        {sub?.id && (
                          <button
                            type="button"
                            onClick={() => openHistoryModal(sub.id, task.title)}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                          >
                            <History className="h-3.5 w-3.5" />
                            History
                          </button>
                        )}
                        {canSubmit && (
                          <button
                            type="button"
                            onClick={() => {
                              setSubmitTask(task);
                              setSubmissionNotes(sub?.submission_notes ?? "");
                            }}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--brand-blue)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--brand-blue-hover)]"
                          >
                            <Send className="h-3.5 w-3.5" />
                            {status === "rejected" || status === "resubmission_required"
                              ? "Resubmit"
                              : "Submit Work"}
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })
              )}
            </section>
          ) : (
            /* Teacher / HOD / Super Admin Submissions Matrix */
            <section aria-label="Student submission evaluations" className="saas-card overflow-hidden rounded-2xl">
              {filteredFacultyRows.length === 0 ? (
                <div className="p-10 text-center">
                  <CheckCircle2 className="mx-auto h-8 w-8 text-[var(--text-secondary)] opacity-60" />
                  <p className="mt-3 text-sm font-semibold">No submission records match filters</p>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">
                    Students and tasks for your allocated batches appear here automatically.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] text-[11px] uppercase text-[var(--text-secondary)]">
                      <tr>
                        <th className="px-4 py-3 font-semibold">Student</th>
                        <th className="px-4 py-3 font-semibold">Task</th>
                        <th className="px-4 py-3 font-semibold">Time State</th>
                        <th className="px-4 py-3 font-semibold">Status</th>
                        <th className="px-4 py-3 font-semibold">Submitted (IST)</th>
                        <th className="px-4 py-3 text-right font-semibold">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {filteredFacultyRows.map((row) => {
                        const badge = STATUS_BADGE_MAP[row.status];
                        return (
                          <tr
                            key={`${row.assignment_id}-${row.student_id}`}
                            className="hover:bg-[var(--bg-surface-elevated)]/60"
                          >
                            <td className="px-4 py-3">
                              <p className="font-semibold text-[var(--text-primary)]">
                                {row.student_name}
                              </p>
                              <p className="font-mono text-[11px] text-[var(--text-secondary)]">
                                {row.register_number ?? row.batch_code}
                              </p>
                            </td>
                            <td className="px-4 py-3">
                              <p className="font-medium text-[var(--text-primary)]">
                                {row.assignment_title}
                              </p>
                              <p className="text-[11px] text-[var(--text-secondary)]">
                                {row.subject_code} · Due {formatUtcToIst(row.original_deadline_at)}
                              </p>
                            </td>
                            <td className="px-4 py-3">
                              <span className="font-medium capitalize text-[var(--text-primary)]">
                                {row.time_status.replace("_", " ")}
                              </span>
                              {row.delay_seconds > 0 && (
                                <p className="font-mono text-[11px] text-[var(--brand-amber)]">
                                  +{formatDelayDuration(row.delay_seconds)}
                                </p>
                              )}
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badge.className}`}
                              >
                                {badge.label}
                              </span>
                            </td>
                            <td className="px-4 py-3 font-mono text-[11px] text-[var(--text-secondary)]">
                              {row.submitted_at ? formatUtcToIst(row.submitted_at) : "—"}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="inline-flex items-center gap-2">
                                {row.submission_id && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        openHistoryModal(
                                          row.submission_id,
                                          `${row.student_name} — ${row.assignment_title}`
                                        )
                                      }
                                      className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                                    >
                                      History
                                    </button>
                                    {row.status !== "approved" && row.status !== "overdue" && row.status !== "not_submitted" && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setReviewRow(row);
                                          setReviewDecision("approved");
                                          setReviewReason(row.feedback ?? "");
                                          setReviewMarks(
                                            row.marks !== null ? String(row.marks) : ""
                                          );
                                        }}
                                        className="rounded-lg bg-[var(--brand-blue)] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[var(--brand-blue-hover)]"
                                      >
                                        Evaluate
                                      </button>
                                    )}
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {/* Cron Job Audit Strip for HOD / Super Admin */}
          {canTriggerCron && data.recentCronRuns.length > 0 && (
            <section className="saas-card rounded-2xl p-5">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
                <ShieldAlert className="h-4 w-4 text-[var(--brand-teal)]" />
                Recent Overdue & Reminder Job Executions
              </h2>
              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
                {data.recentCronRuns.slice(0, 3).map((run) => (
                  <div
                    key={run.id}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] p-3 text-xs"
                  >
                    <p className="font-semibold text-[var(--text-primary)]">
                      {run.status.toUpperCase()} · {formatUtcToIst(run.started_at)}
                    </p>
                    <p className="mt-1 text-[var(--text-secondary)]">
                      Overdue: {run.overdue_marked} · Reminders: {run.reminders_sent} · Digests:{" "}
                      {run.digests_sent}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* Student Submit Modal */}
      <Modal
        open={Boolean(submitTask)}
        onClose={() => setSubmitTask(null)}
        title={`Submit: ${submitTask?.title ?? ""}`}
        description={`Original UTC deadline: ${
          submitTask ? formatUtcToIst(submitTask.original_deadline_at) : ""
        }`}
      >
        <form onSubmit={handleStudentSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="submission-notes"
              className="block text-xs font-semibold text-[var(--text-primary)]"
            >
              Submission Notes / Solution Summary
            </label>
            <textarea
              id="submission-notes"
              required
              minLength={3}
              maxLength={4000}
              rows={4}
              placeholder="Describe your implementation, test results, or repository reference..."
              value={submissionNotes}
              onChange={(e) => setSubmissionNotes(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] p-3 text-sm text-[var(--text-primary)]"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setSubmitTask(null)}
              className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-xs font-semibold text-[var(--text-secondary)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submittingWork}
              className="rounded-xl bg-[var(--brand-blue)] px-4 py-2 text-xs font-semibold text-white disabled:opacity-60"
            >
              {submittingWork ? "Submitting..." : "Confirm Submission"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Teacher Review Modal */}
      <Modal
        open={Boolean(reviewRow)}
        onClose={() => setReviewRow(null)}
        title={`Evaluate: ${reviewRow?.student_name ?? ""}`}
        description={
          reviewRow?.time_status === "late"
            ? `Late submission (+${formatDelayDuration(reviewRow.delay_seconds)}). Reason is mandatory.`
            : `${reviewRow?.assignment_title ?? ""} (${reviewRow?.subject_code ?? ""})`
        }
      >
        <form onSubmit={handleTeacherReview} className="space-y-4">
          {reviewRow?.submission_notes && (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] p-3 text-xs text-[var(--text-primary)]">
              <p className="font-semibold text-[var(--text-secondary)]">Student Notes:</p>
              <p className="mt-1 whitespace-pre-wrap">{reviewRow.submission_notes}</p>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="review-decision"
                className="block text-xs font-semibold text-[var(--text-primary)]"
              >
                Decision
              </label>
              <select
                id="review-decision"
                value={reviewDecision}
                onChange={(e) =>
                  setReviewDecision(
                    e.target.value as
                      | "under_review"
                      | "approved"
                      | "rejected"
                      | "resubmission_required"
                  )
                }
                className="mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm text-[var(--text-primary)]"
              >
                <option value="approved">Approve</option>
                <option value="under_review">Mark Under Review</option>
                <option value="resubmission_required">Require Resubmission</option>
                <option value="rejected">Reject</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="review-marks"
                className="block text-xs font-semibold text-[var(--text-primary)]"
              >
                Marks (0 – {reviewRow?.max_marks ?? 100})
              </label>
              <input
                id="review-marks"
                type="number"
                min={0}
                max={reviewRow?.max_marks ?? 200}
                value={reviewMarks}
                onChange={(e) => setReviewMarks(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm text-[var(--text-primary)]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="review-reason"
              className="block text-xs font-semibold text-[var(--text-primary)]"
            >
              Reason / Faculty Remarks
            </label>
            <textarea
              id="review-reason"
              rows={3}
              required={
                reviewRow?.time_status === "late" ||
                reviewDecision === "rejected" ||
                reviewDecision === "resubmission_required"
              }
              placeholder="Explain approval of late work or reason for rejection/resubmission..."
              value={reviewReason}
              onChange={(e) => setReviewReason(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] p-3 text-sm text-[var(--text-primary)]"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setReviewRow(null)}
              className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-xs font-semibold text-[var(--text-secondary)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingReview}
              className="rounded-xl bg-[var(--brand-blue)] px-4 py-2 text-xs font-semibold text-white disabled:opacity-60"
            >
              {savingReview ? "Saving..." : "Save Evaluation"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Publish Task Modal */}
      {canPublish && (
        <Modal
          open={publishOpen}
          onClose={() => setPublishOpen(false)}
          title="Set Task Deadline"
          description="Original deadline is stored immutably in UTC."
        >
          <form onSubmit={handlePublishTask} className="space-y-4">
            <div>
              <label htmlFor="pub-alloc" className="block text-xs font-semibold">
                Allocation
              </label>
              <select
                id="pub-alloc"
                value={pubAllocId}
                onChange={(e) => setPubAllocId(e.target.value)}
                required
                className="mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm"
              >
                {data.allocations.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.subject_code} · {a.subject_name} ({a.batch_code})
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="pub-kind" className="block text-xs font-semibold">
                  Type
                </label>
                <select
                  id="pub-kind"
                  value={pubKind}
                  onChange={(e) =>
                    setPubKind(e.target.value as "assignment" | "lab_record" | "practical")
                  }
                  className="mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm"
                >
                  <option value="lab_record">Lab Record</option>
                  <option value="assignment">Assignment</option>
                  <option value="practical">Practical</option>
                </select>
              </div>
              <div>
                <label htmlFor="pub-marks" className="block text-xs font-semibold">
                  Max Marks
                </label>
                <input
                  id="pub-marks"
                  type="number"
                  min={1}
                  max={200}
                  required
                  value={pubMaxMarks}
                  onChange={(e) => setPubMaxMarks(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div>
              <label htmlFor="pub-title" className="block text-xs font-semibold">
                Title
              </label>
              <input
                id="pub-title"
                type="text"
                required
                minLength={3}
                value={pubTitle}
                onChange={(e) => setPubTitle(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="pub-due" className="block text-xs font-semibold">
                Deadline (IST)
              </label>
              <input
                id="pub-due"
                type="datetime-local"
                required
                value={pubDueLocal}
                onChange={(e) => setPubDueLocal(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm"
              />
            </div>
            <label className="flex items-center gap-2 text-xs font-medium">
              <input
                type="checkbox"
                checked={pubAllowLate}
                onChange={(e) => setPubAllowLate(e.target.checked)}
              />
              Allow late submissions for faculty review after deadline
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPublishOpen(false)}
                className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-xs font-semibold text-[var(--text-secondary)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={publishing}
                className="rounded-xl bg-[var(--brand-blue)] px-4 py-2 text-xs font-semibold text-white"
              >
                {publishing ? "Publishing..." : "Publish Deadline"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Status History Modal */}
      <Modal
        open={Boolean(historyTitle)}
        onClose={() => setHistoryTitle(null)}
        title="Submission Status History"
        description={historyTitle ?? undefined}
      >
        {historyLoading ? (
          <p className="py-6 text-center text-xs text-[var(--text-secondary)]">
            Loading transition history...
          </p>
        ) : historyItems.length === 0 ? (
          <p className="py-6 text-center text-xs text-[var(--text-secondary)]">
            No status transitions logged yet.
          </p>
        ) : (
          <ol className="max-h-80 space-y-3 overflow-y-auto border-l-2 border-[var(--border-subtle)] pl-4">
            {historyItems.map((entry) => (
              <li key={entry.id} className="relative text-xs">
                <span
                  aria-hidden="true"
                  className="absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full bg-[var(--brand-teal-fill)] ring-4 ring-[var(--bg-surface)]"
                />
                <p className="font-semibold text-[var(--text-primary)]">
                  {entry.previous_status ? `${entry.previous_status} → ` : ""}
                  {entry.new_status}
                </p>
                <p className="mt-0.5 text-[var(--text-secondary)]">{entry.reason}</p>
                <p className="mt-1 font-mono text-[11px] text-[var(--text-secondary)]">
                  {entry.changed_by_name} · {formatUtcToIst(entry.changed_at)}
                </p>
              </li>
            ))}
          </ol>
        )}
      </Modal>
    </DashboardShell>
  );
}
