"use client";

import React, { useCallback, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Clock,
  Plus,
  RefreshCw,
} from "lucide-react";
import type { DashboardPayload } from "@/types/domain";
import { formatRelativeDeadlineIst, formatUtcToIst } from "@/lib/time/ist";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { AnimatedCounter } from "@/components/ui/AnimatedCounter";
import { AnimatedProgressBar } from "@/components/ui/AnimatedProgressBar";
import { DashboardSkeleton } from "@/components/ui/Skeleton";
import { InteractiveBarChart } from "@/components/charts/InteractiveBarChart";
import { StatusBreakdownChart } from "@/components/charts/StatusBreakdownChart";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/ToastProvider";

interface RoleDashboardViewProps {
  initialData: DashboardPayload;
}

const STAT_ACCENT_BORDER = {
  blue: "border-t-[var(--brand-blue)]",
  teal: "border-t-[var(--brand-teal-fill)]",
  navy: "border-t-[var(--brand-navy)]",
  amber: "border-t-[var(--brand-amber)]",
};

export function RoleDashboardView({ initialData }: RoleDashboardViewProps) {
  const { pushToast } = useToast();
  const [data, setData] = useState<DashboardPayload>(initialData);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [publishOpen, setPublishOpen] = useState(false);
  const [allocationId, setAllocationId] = useState(
    initialData.allocations[0]?.id ?? ""
  );
  const [taskTitle, setTaskTitle] = useState("");
  const [taskKind, setTaskKind] = useState<"assignment" | "lab_record" | "practical">(
    "assignment"
  );
  const [taskDueLocal, setTaskDueLocal] = useState("");
  const [taskMarks, setTaskMarks] = useState("20");
  const [taskDescription, setTaskDescription] = useState("");
  const [publishing, setPublishing] = useState(false);

  const canPublish = data.role === "teacher" || data.role === "hod" || data.role === "super_admin";

  const refreshDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/dashboard", { cache: "no-store" });
      const body = (await res.json()) as DashboardPayload & { error?: string };
      if (!res.ok) {
        throw new Error(body.error ?? "Failed to refresh dashboard");
      }
      setData(body);
      pushToast({ title: "Dashboard synced with database", tone: "success" });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not load dashboard";
      setError(message);
      pushToast({ title: "Sync failed", description: message, tone: "error" });
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  const handlePublishTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!allocationId || !taskDueLocal) {
      pushToast({ title: "Please select an allocation and due date", tone: "error" });
      return;
    }

    setPublishing(true);
    try {
      // Convert local IST input value to UTC ISO string
      const dueUtcIso = new Date(taskDueLocal).toISOString();
      const res = await fetch("/api/assignments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          allocation_id: allocationId,
          title: taskTitle,
          kind: taskKind,
          description: taskDescription,
          due_at_utc: dueUtcIso,
          max_marks: Number(taskMarks),
        }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error ?? "Could not publish task");

      setPublishOpen(false);
      setTaskTitle("");
      setTaskDescription("");
      pushToast({ title: "Task published", tone: "success" });
      await refreshDashboard();
    } catch (err) {
      pushToast({
        title: "Failed to publish task",
        description: err instanceof Error ? err.message : undefined,
        tone: "error",
      });
    } finally {
      setPublishing(false);
    }
  };

  return (
    <DashboardShell
      profile={data.profile}
      onProfileUpdated={(updatedName) =>
        setData((prev) => ({
          ...prev,
          profile: { ...prev.profile, full_name: updatedName },
        }))
      }
    >
      {loading ? (
        <DashboardSkeleton />
      ) : error ? (
        <div
          role="alert"
          className="saas-card flex flex-col items-center justify-center rounded-2xl p-10 text-center"
        >
          <AlertTriangle className="h-10 w-10 text-[var(--brand-rose)]" />
          <h2 className="mt-3 text-lg font-semibold text-[var(--text-primary)]">
            Unable to load live dashboard metrics
          </h2>
          <p className="mt-1 max-w-md text-sm text-[var(--text-secondary)]">{error}</p>
          <button
            type="button"
            onClick={refreshDashboard}
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[var(--brand-blue)] px-4 py-2 text-xs font-semibold text-white"
          >
            <RefreshCw className="h-4 w-4" />
            Retry Query
          </button>
        </div>
      ) : (
        <div className="animate-enter space-y-6">
          {/* Header + Quick Actions */}
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                Welcome back, {data.profile.full_name}
              </h1>
              <p className="mt-1 flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                <Clock className="h-3.5 w-3.5 text-[var(--brand-teal)]" />
                <span>Synced {formatUtcToIst(data.generatedAtUtc)}</span>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={refreshDashboard}
                className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] shadow-xs transition-transform active:scale-95 hover:bg-[var(--bg-surface-elevated)] focus-visible:outline-2 focus-visible:outline-[var(--brand-blue)]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Refresh Live Data
              </button>
              {canPublish && (
                <button
                  type="button"
                  disabled={data.allocations.length === 0}
                  onClick={() => setPublishOpen(true)}
                  className="inline-flex items-center gap-2 rounded-xl bg-[var(--brand-blue)] px-4 py-2 text-xs font-semibold text-white shadow-sm transition-transform active:scale-95 hover:bg-[var(--brand-blue-hover)] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-[var(--brand-blue)]"
                >
                  <Plus className="h-4 w-4" />
                  Publish Task
                </button>
              )}
            </div>
          </div>

          {/* Stat Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {data.stats.map((stat) => (
              <article
                key={stat.id}
                className={`saas-card saas-card-interactive rounded-2xl border-t-4 p-5 ${
                  STAT_ACCENT_BORDER[stat.tone]
                }`}
              >
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                  {stat.label}
                </p>
                <p className="mt-3 text-3xl font-bold tracking-tight text-[var(--text-primary)]">
                  <AnimatedCounter value={stat.value} suffix={stat.suffix} />
                </p>
                <p className="mt-2 text-xs text-[var(--text-secondary)]">{stat.helperText}</p>
              </article>
            ))}
          </div>

          {/* Charts */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <InteractiveBarChart
              title={data.primaryChartTitle}
              subtitle={data.primaryChartSubtitle}
              data={data.primaryChart}
              unitSuffix={data.role === "hod" || data.role === "super_admin" ? "" : "%"}
            />
            <StatusBreakdownChart
              title={data.secondaryChartTitle}
              subtitle={data.secondaryChartSubtitle}
              data={data.secondaryChart}
            />
          </div>

          {/* Progress Indicators + Upcoming Deadlines */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <section
              aria-label={data.progressTitle}
              className="saas-card rounded-2xl p-5 sm:p-6 lg:col-span-6"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-[var(--text-primary)]">
                  {data.progressTitle}
                </h2>
                <CheckCircle2 className="h-4 w-4 text-[var(--brand-teal)]" />
              </div>

              {data.progressItems.length === 0 ? (
                <div className="mt-6 rounded-xl border border-dashed border-[var(--border-strong)] p-6 text-center">
                  <p className="text-sm font-medium text-[var(--text-primary)]">
                    No subject allocations found
                  </p>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">
                    Once subjects are allocated to your batch or account, live progress bars will appear here.
                  </p>
                </div>
              ) : (
                <div className="mt-5 space-y-4">
                  {data.progressItems.map((item) => (
                    <div key={item.id} className="space-y-1.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-[var(--text-primary)]">
                            {item.label}
                          </p>
                          <p className="truncate text-xs text-[var(--text-secondary)]">
                            {item.sublabel}
                          </p>
                        </div>
                        <span className="shrink-0 font-mono text-xs font-semibold tabular-nums text-[var(--text-primary)]">
                          {item.completed}/{item.total} ({item.percentage}%)
                        </span>
                      </div>
                      <AnimatedProgressBar
                        percentage={item.percentage}
                        label={`${item.label} completion`}
                        tone={item.percentage >= 75 ? "teal" : item.percentage >= 40 ? "blue" : "amber"}
                      />
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section
              aria-label="Upcoming Deadlines"
              className="saas-card rounded-2xl p-5 sm:p-6 lg:col-span-6"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-[var(--text-primary)]">
                  Upcoming Deadlines
                </h2>
                <CalendarClock className="h-4 w-4 text-[var(--brand-blue)]" />
              </div>

              {data.upcomingDeadlines.length === 0 ? (
                <div className="mt-6 rounded-xl border border-dashed border-[var(--border-strong)] p-6 text-center">
                  <p className="text-sm font-medium text-[var(--text-primary)]">
                    No upcoming deadlines
                  </p>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">
                    Published assignments, lab records, and practicals will show here with IST due times.
                  </p>
                </div>
              ) : (
                <ul className="mt-4 divide-y divide-[var(--border-subtle)]">
                  {data.upcomingDeadlines.map((item) => {
                    const rel = formatRelativeDeadlineIst(item.due_at);
                    return (
                      <li key={item.id} className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                            {item.title}
                          </p>
                          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                            {item.subject_code} · {item.batch_code} ·{" "}
                            <span className="capitalize">{item.kind.replace("_", " ")}</span>
                          </p>
                          <p className="mt-1 font-mono text-[11px] text-[var(--text-secondary)]">
                            Due: {formatUtcToIst(item.due_at)}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                            rel.isOverdue
                              ? "bg-rose-500/15 text-[var(--brand-rose)]"
                              : rel.isUrgent
                                ? "bg-amber-500/15 text-[var(--brand-amber)]"
                                : "bg-teal-500/15 text-[var(--brand-teal)]"
                          }`}
                        >
                          {rel.label}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>

          {/* Activity Timeline */}
          <section aria-label="Activity Timeline" className="saas-card rounded-2xl p-5 sm:p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                Recent Activity Timeline
              </h2>
              <Activity className="h-4 w-4 text-[var(--brand-teal)]" />
            </div>

            {data.activityTimeline.length === 0 ? (
              <div className="mt-5 rounded-xl border border-dashed border-[var(--border-strong)] p-6 text-center">
                <p className="text-sm font-medium text-[var(--text-primary)]">
                  No activity logged yet
                </p>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  Database-backed actions such as task publishing and reviews appear here automatically.
                </p>
              </div>
            ) : (
              <ol className="mt-5 space-y-4 border-l-2 border-[var(--border-subtle)] pl-4">
                {data.activityTimeline.map((event) => (
                  <li key={event.id} className="relative">
                    <span
                      aria-hidden="true"
                      className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-[var(--brand-blue)] ring-4 ring-[var(--bg-surface)]"
                    />
                    <p className="text-sm font-medium text-[var(--text-primary)]">
                      {event.summary}
                    </p>
                    <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                      {event.actor_name ? `${event.actor_name} · ` : ""}
                      {formatUtcToIst(event.created_at)}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      )}

      {/* Quick Action Modal: Publish Task (Teacher / HOD / Super Admin) */}
      {canPublish && (
        <Modal
          open={publishOpen}
          onClose={() => setPublishOpen(false)}
          title="Publish Assessment or Lab Task"
          description="Timestamps are converted from your local time to UTC before storage."
        >
          <form onSubmit={handlePublishTask} className="space-y-4">
            <div>
              <label
                htmlFor="task-allocation"
                className="block text-xs font-semibold text-[var(--text-primary)]"
              >
                Subject & Batch Allocation
              </label>
              <select
                id="task-allocation"
                value={allocationId}
                onChange={(e) => setAllocationId(e.target.value)}
                required
                className="mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm text-[var(--text-primary)]"
              >
                {data.allocations.map((alloc) => (
                  <option key={alloc.id} value={alloc.id}>
                    {alloc.subject_code} · {alloc.subject_name} ({alloc.batch_code})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="task-kind"
                  className="block text-xs font-semibold text-[var(--text-primary)]"
                >
                  Task Type
                </label>
                <select
                  id="task-kind"
                  value={taskKind}
                  onChange={(e) =>
                    setTaskKind(e.target.value as "assignment" | "lab_record" | "practical")
                  }
                  className="mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm text-[var(--text-primary)]"
                >
                  <option value="assignment">Assignment</option>
                  <option value="lab_record">Lab Record</option>
                  <option value="practical">Practical</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="task-marks"
                  className="block text-xs font-semibold text-[var(--text-primary)]"
                >
                  Max Marks
                </label>
                <input
                  id="task-marks"
                  type="number"
                  min={1}
                  max={200}
                  required
                  value={taskMarks}
                  onChange={(e) => setTaskMarks(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm text-[var(--text-primary)]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="task-title"
                className="block text-xs font-semibold text-[var(--text-primary)]"
              >
                Title
              </label>
              <input
                id="task-title"
                type="text"
                required
                minLength={3}
                maxLength={200}
                placeholder="e.g. Lab Cycle 2 — Linked List Operations in C"
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm text-[var(--text-primary)]"
              />
            </div>

            <div>
              <label
                htmlFor="task-due"
                className="block text-xs font-semibold text-[var(--text-primary)]"
              >
                Deadline (Local / IST)
              </label>
              <input
                id="task-due"
                type="datetime-local"
                required
                value={taskDueLocal}
                onChange={(e) => setTaskDueLocal(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm text-[var(--text-primary)]"
              />
            </div>

            <div>
              <label
                htmlFor="task-desc"
                className="block text-xs font-semibold text-[var(--text-primary)]"
              >
                Instructions (Optional)
              </label>
              <textarea
                id="task-desc"
                rows={3}
                maxLength={2000}
                value={taskDescription}
                onChange={(e) => setTaskDescription(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm text-[var(--text-primary)]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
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
                className="rounded-xl bg-[var(--brand-blue)] px-4 py-2 text-xs font-semibold text-white disabled:opacity-60"
              >
                {publishing ? "Publishing..." : "Publish Task"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </DashboardShell>
  );
}
