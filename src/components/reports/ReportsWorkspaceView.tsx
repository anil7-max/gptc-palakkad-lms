"use client";

import React, { useCallback, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  Download,
  FileSpreadsheet,
  FileText,
  Filter,
  RefreshCw,
} from "lucide-react";
import type { ReportsWorkspacePayload } from "@/types/domain";
import { formatUtcToIst } from "@/lib/time/ist";
import { formatDelayDuration } from "@/lib/deadlines/state-machine";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { AnimatedCounter } from "@/components/ui/AnimatedCounter";
import { InteractiveBarChart } from "@/components/charts/InteractiveBarChart";
import { StatusBreakdownChart } from "@/components/charts/StatusBreakdownChart";
import { DashboardSkeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/ToastProvider";

interface ReportsWorkspaceViewProps {
  initialData: ReportsWorkspacePayload;
}

export function ReportsWorkspaceView({ initialData }: ReportsWorkspaceViewProps) {
  const { pushToast } = useToast();
  const [data, setData] = useState<ReportsWorkspacePayload>(initialData);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [startDate, setStartDate] = useState(initialData.filters.startDate ?? "");
  const [endDate, setEndDate] = useState(initialData.filters.endDate ?? "");
  const [departmentId, setDepartmentId] = useState(
    initialData.filters.departmentId ?? ""
  );
  const [semester, setSemester] = useState(
    initialData.filters.semester ? String(initialData.filters.semester) : ""
  );
  const [batchId, setBatchId] = useState(initialData.filters.batchId ?? "");

  const buildQueryString = useCallback(
    (extra?: Record<string, string>) => {
      const sp = new URLSearchParams();
      if (startDate) sp.set("startDate", startDate);
      if (endDate) sp.set("endDate", endDate);
      if (departmentId) sp.set("departmentId", departmentId);
      if (semester) sp.set("semester", semester);
      if (batchId) sp.set("batchId", batchId);
      if (extra) {
        Object.entries(extra).forEach(([k, v]) => sp.set(k, v));
      }
      return sp.toString();
    },
    [startDate, endDate, departmentId, semester, batchId]
  );

  const applyFilters = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const qs = buildQueryString();
      const res = await fetch(`/api/reports${qs ? `?${qs}` : ""}`, {
        cache: "no-store",
      });
      const body = (await res.json()) as ReportsWorkspacePayload & { error?: string };
      if (!res.ok) throw new Error(body.error ?? "Failed to filter reports");
      setData(body);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to load analytics";
      setError(msg);
      pushToast({ title: "Analytics error", description: msg, tone: "error" });
    } finally {
      setLoading(false);
    }
  };

  const triggerExport = (format: "pdf" | "xlsx") => {
    const qs = buildQueryString({ format });
    window.open(`/api/reports/export?${qs}`, "_blank", "noopener,noreferrer");
    pushToast({
      title: `Generating ${format.toUpperCase()} report`,
      description: "Server-side export initiated with RBAC scope.",
      tone: "info",
    });
  };

  return (
    <DashboardShell profile={data.profile}>
      {loading ? (
        <DashboardSkeleton />
      ) : error ? (
        <div role="alert" className="saas-card rounded-2xl p-10 text-center">
          <AlertTriangle className="mx-auto h-10 w-10 text-[var(--brand-rose)]" />
          <h2 className="mt-3 text-lg font-semibold">Failed to load Analytics</h2>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">{error}</p>
          <button
            type="button"
            onClick={() => applyFilters()}
            className="mt-4 rounded-xl bg-[var(--brand-blue)] px-4 py-2 text-xs font-semibold text-white"
          >
            Retry
          </button>
        </div>
      ) : (
        <div className="animate-enter space-y-6">
          {/* Header + Export Controls */}
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                Analytics & Reports
              </h1>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Filtered real-time institutional, department, semester, lab, quiz, and overdue
                analytics
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => triggerExport("pdf")}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--brand-rose)] hover:bg-[var(--bg-surface-elevated)]"
              >
                <FileText className="h-3.5 w-3.5" />
                Export PDF
              </button>
              <button
                type="button"
                onClick={() => triggerExport("xlsx")}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--brand-blue)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--brand-blue-hover)]"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                Export Excel
              </button>
            </div>
          </div>

          {/* Filter Form */}
          <form
            onSubmit={applyFilters}
            className="saas-card grid grid-cols-1 gap-3 rounded-2xl p-4 sm:grid-cols-2 lg:grid-cols-6"
          >
            <div>
              <label className="block text-[11px] font-semibold">From Date</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold">To Date</label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold">Department</label>
              <select
                aria-label="Filter by department"
                disabled={data.role === "hod"}
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-2.5 py-1.5 text-xs disabled:opacity-60"
              >
                {data.role !== "hod" && <option value="">All Departments</option>}
                {data.departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.code} · {d.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold">Semester</label>
              <select
                aria-label="Filter by semester"
                value={semester}
                onChange={(e) => setSemester(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-2.5 py-1.5 text-xs"
              >
                <option value="">All Semesters</option>
                {[1, 2, 3, 4, 5, 6].map((s) => (
                  <option key={s} value={s}>
                    Semester {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold">Batch</label>
              <select
                aria-label="Filter by batch"
                value={batchId}
                onChange={(e) => setBatchId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-2.5 py-1.5 text-xs"
              >
                <option value="">All Batches</option>
                {data.batches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-end gap-2">
              <button
                type="submit"
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--brand-teal-fill)] px-3 py-2 text-xs font-semibold text-white"
              >
                <Filter className="h-3.5 w-3.5" />
                Apply
              </button>
              <button
                type="button"
                aria-label="Reset filters"
                onClick={() => {
                  setStartDate("");
                  setEndDate("");
                  if (data.role !== "hod") setDepartmentId("");
                  setSemester("");
                  setBatchId("");
                  void applyFilters();
                }}
                className="rounded-xl border border-[var(--border-subtle)] p-2"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
            </div>
          </form>

          {/* Top KPI Strip */}
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="saas-card rounded-2xl border-t-4 border-t-[var(--brand-blue)] p-4">
              <p className="text-[11px] font-semibold uppercase text-[var(--text-secondary)]">
                Attendance Rate
              </p>
              <p className="mt-2 text-2xl font-bold">
                <AnimatedCounter value={Math.round(data.attendanceSummary.attendance_pct)} suffix="%" />
              </p>
              <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                {data.attendanceSummary.total_sessions} sessions conducted
              </p>
            </div>
            <div className="saas-card rounded-2xl border-t-4 border-t-[var(--brand-teal-fill)] p-4">
              <p className="text-[11px] font-semibold uppercase text-[var(--text-secondary)]">
                Quiz Average
              </p>
              <p className="mt-2 text-2xl font-bold">
                <AnimatedCounter value={Math.round(data.quizAnalysis.avg_score_pct)} suffix="%" />
              </p>
              <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                {data.quizAnalysis.total_attempts} attempts across {data.quizAnalysis.total_quizzes} quizzes
              </p>
            </div>
            <div className="saas-card rounded-2xl border-t-4 border-t-[var(--brand-navy)] p-4">
              <p className="text-[11px] font-semibold uppercase text-[var(--text-secondary)]">
                Lab Programs Completed
              </p>
              <p className="mt-2 text-2xl font-bold">
                <AnimatedCounter value={data.labCompletion.completed_count} />
              </p>
              <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                of {data.labCompletion.total_programs} labs · Avg Auto Score:{" "}
                {data.labCompletion.avg_auto_score}
              </p>
            </div>
            <div className="saas-card rounded-2xl border-t-4 border-t-[var(--brand-amber)] p-4">
              <p className="text-[11px] font-semibold uppercase text-[var(--text-secondary)]">
                Overdue / Late Flags
              </p>
              <p className="mt-2 text-2xl font-bold">
                <AnimatedCounter
                  value={data.submissionStats.overdue + data.submissionStats.late_submission}
                />
              </p>
              <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                {data.submissionStats.overdue} overdue · {data.submissionStats.late_submission} late
              </p>
            </div>
          </div>

          {/* Interactive Charts */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <InteractiveBarChart
              title="Semester-wise Overall Comparison"
              subtitle="Average student progress % across semesters"
              data={data.semesterComparison.map((s) => ({
                label: `Sem ${s.semester}`,
                value: s.avg_overall_pct,
                accent: s.avg_overall_pct >= 70 ? "teal" : "blue",
              }))}
            />
            <StatusBreakdownChart
              title="Submission Lifecycle Distribution"
              subtitle="Filtered submission & deadline compliance"
              data={[
                { label: "Approved", value: data.submissionStats.approved, accent: "teal" },
                { label: "On Time", value: data.submissionStats.on_time, accent: "blue" },
                { label: "Late", value: data.submissionStats.late_submission, accent: "amber" },
                { label: "Overdue", value: data.submissionStats.overdue, accent: "rose" },
              ]}
            />
          </div>

          {/* Quiz Analysis by Subject + Department Stats */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <InteractiveBarChart
              title="Quiz Analysis by Subject"
              subtitle="Mean quiz percentage per allocated subject"
              data={data.quizAnalysis.by_subject.map((q) => ({
                label: q.subject_code,
                value: Math.round(q.avg_pct),
                accent: "blue",
              }))}
            />
            <section className="saas-card rounded-2xl p-5">
              <h2 className="flex items-center gap-2 text-base font-semibold">
                <BarChart3 className="h-4 w-4 text-[var(--brand-teal)]" />
                Department Statistics
              </h2>
              {data.departmentStats.length === 0 ? (
                <p className="mt-4 text-xs text-[var(--text-secondary)]">
                  No department analytics in the current filter.
                </p>
              ) : (
                <div className="mt-4 space-y-2.5 text-xs">
                  {data.departmentStats.map((d) => (
                    <div
                      key={d.department_code}
                      className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3.5 py-2.5"
                    >
                      <div>
                        <p className="font-semibold">
                          {d.department_code} · {d.department_name}
                        </p>
                        <p className="text-[11px] text-[var(--text-secondary)]">
                          {d.student_count} students · Late: {d.late_count} · Overdue:{" "}
                          {d.overdue_count}
                        </p>
                      </div>
                      <span className="font-mono font-bold text-[var(--brand-teal)]">
                        {d.avg_overall_pct}%
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Teacher Activity (Faculty / HOD / Admin) */}
          {data.role !== "student" && (
            <section className="saas-card overflow-hidden rounded-2xl">
              <div className="border-b border-[var(--border-subtle)] p-4">
                <h2 className="text-sm font-semibold">Faculty Activity Summary</h2>
              </div>
              {data.teacherActivity.length === 0 ? (
                <p className="p-6 text-center text-xs text-[var(--text-secondary)]">
                  No faculty activity records in scope.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] text-[11px] uppercase text-[var(--text-secondary)]">
                      <tr>
                        <th className="px-4 py-2.5">Faculty</th>
                        <th className="px-4 py-2.5">Allocations</th>
                        <th className="px-4 py-2.5">Tasks Published</th>
                        <th className="px-4 py-2.5">Submissions Reviewed</th>
                        <th className="px-4 py-2.5">Lab Code Reviewed</th>
                        <th className="px-4 py-2.5">Attendance Sessions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {data.teacherActivity.map((t) => (
                        <tr key={t.teacher_id}>
                          <td className="px-4 py-2.5 font-semibold">{t.teacher_name}</td>
                          <td className="px-4 py-2.5 font-mono">{t.allocation_count}</td>
                          <td className="px-4 py-2.5 font-mono">{t.tasks_published}</td>
                          <td className="px-4 py-2.5 font-mono">{t.submissions_reviewed}</td>
                          <td className="px-4 py-2.5 font-mono">{t.lab_code_reviewed}</td>
                          <td className="px-4 py-2.5 font-mono">
                            {t.attendance_sessions_conducted}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {/* Overdue Report Table */}
          <section className="saas-card overflow-hidden rounded-2xl">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] p-4">
              <h2 className="text-sm font-semibold">
                Overdue & Late Submissions Report ({data.overdueReports.length})
              </h2>
              <button
                type="button"
                onClick={() => triggerExport("xlsx")}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--brand-blue)]"
              >
                <Download className="h-3.5 w-3.5" />
                Download Sheet
              </button>
            </div>
            {data.overdueReports.length === 0 ? (
              <p className="p-6 text-center text-xs text-[var(--text-secondary)]">
                No overdue or late submission items in this filter range.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] text-[11px] uppercase text-[var(--text-secondary)]">
                    <tr>
                      <th className="px-4 py-2.5">Student</th>
                      <th className="px-4 py-2.5">Subject</th>
                      <th className="px-4 py-2.5">Task</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5">Delay</th>
                      <th className="px-4 py-2.5">Deadline (IST)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {data.overdueReports.map((o, idx) => (
                      <tr key={`${o.student_name}-${o.assignment_title}-${idx}`}>
                        <td className="px-4 py-2.5 font-semibold">
                          {o.student_name}{" "}
                          <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                            {o.register_number ?? ""}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 font-mono">{o.subject_code}</td>
                        <td className="px-4 py-2.5">{o.assignment_title}</td>
                        <td className="px-4 py-2.5 capitalize">{o.status.replace("_", " ")}</td>
                        <td className="px-4 py-2.5 font-mono text-[var(--brand-amber)]">
                          +{formatDelayDuration(o.delay_seconds)}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[11px] text-[var(--text-secondary)]">
                          {formatUtcToIst(o.due_at)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </DashboardShell>
  );
}
