"use client";

import React, { useCallback, useMemo, useState } from "react";
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  ClipboardCheck,
  Info,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  TrendingUp,
  Users,
} from "lucide-react";
import type { ProgressWorkspacePayload, StudentProgressSummary } from "@/types/domain";
import { formatFormulaTooltip } from "@/lib/progress/formula";
import { formatUtcToIst } from "@/lib/time/ist";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { AnimatedCounter } from "@/components/ui/AnimatedCounter";
import { AnimatedProgressBar } from "@/components/ui/AnimatedProgressBar";
import { InteractiveBarChart } from "@/components/charts/InteractiveBarChart";
import { Modal } from "@/components/ui/Modal";
import { DashboardSkeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/ToastProvider";

interface ProgressWorkspaceViewProps {
  initialData: ProgressWorkspacePayload;
}

export function ProgressWorkspaceView({ initialData }: ProgressWorkspaceViewProps) {
  const { pushToast } = useToast();
  const [data, setData] = useState<ProgressWorkspacePayload>(initialData);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showFormula, setShowFormula] = useState(false);

  // Teacher / Admin filters & drilldown
  const [searchQuery, setSearchQuery] = useState("");
  const [riskOnly, setRiskOnly] = useState(false);
  const [selectedStudent, setSelectedStudent] =
    useState<StudentProgressSummary | null>(null);

  // HOD / Super Admin Weight Editor
  const [weightsOpen, setWeightsOpen] = useState(false);
  const [wLab, setWLab] = useState(initialData.weights.lab_programs_weight);
  const [wAssign, setWAssign] = useState(initialData.weights.assignments_weight);
  const [wQuiz, setWQuiz] = useState(initialData.weights.quizzes_weight);
  const [wRec, setWRec] = useState(initialData.weights.records_weight);
  const [wAtt, setWAtt] = useState(initialData.weights.attendance_weight);
  const [wRisk, setWRisk] = useState(initialData.weights.at_risk_threshold);
  const [savingWeights, setSavingWeights] = useState(false);

  // Teacher Quick Quiz Score Modal
  const [quizOpen, setQuizOpen] = useState(false);
  const [quizAllocId, setQuizAllocId] = useState(initialData.allocations[0]?.id ?? "");
  const [quizStudentId, setQuizStudentId] = useState(
    initialData.studentMonitoringList[0]?.student_id ?? ""
  );
  const [quizTitle, setQuizTitle] = useState("");
  const [quizMax, setQuizMax] = useState("20");
  const [quizScore, setQuizScore] = useState("");
  const [savingQuiz, setSavingQuiz] = useState(false);

  // Teacher Quick Attendance Modal
  const [attOpen, setAttOpen] = useState(false);
  const [attAllocId, setAttAllocId] = useState(initialData.allocations[0]?.id ?? "");
  const [attDate, setAttDate] = useState(new Date().toISOString().slice(0, 10));
  const [attTopic, setAttTopic] = useState("");
  const [attStatusMap, setAttStatusMap] = useState<Record<string, "present" | "absent" | "late_excused">>({});
  const [savingAtt, setSavingAtt] = useState(false);

  const weightsSum = wLab + wAssign + wQuiz + wRec + wAtt;
  const formulaTooltip = formatFormulaTooltip(data.weights);

  const refreshProgress = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/progress", { cache: "no-store" });
      const body = (await res.json()) as ProgressWorkspacePayload & { error?: string };
      if (!res.ok) throw new Error(body.error ?? "Failed to sync progress data");
      setData(body);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to load progress data";
      setError(msg);
      pushToast({ title: "Sync error", description: msg, tone: "error" });
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  const handleSaveWeights = async (e: React.FormEvent) => {
    e.preventDefault();
    if (weightsSum !== 100) {
      pushToast({ title: "Weights must sum to 100%", tone: "error" });
      return;
    }
    setSavingWeights(true);
    try {
      const res = await fetch("/api/progress/weights", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          department_id: data.profile.department_id,
          lab_programs_weight: wLab,
          assignments_weight: wAssign,
          quizzes_weight: wQuiz,
          records_weight: wRec,
          attendance_weight: wAtt,
          at_risk_threshold: wRisk,
        }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error ?? "Failed to update weights");
      setWeightsOpen(false);
      pushToast({ title: "Progress weights updated", tone: "success" });
      await refreshProgress();
    } catch (err) {
      pushToast({
        title: "Weight update failed",
        description: err instanceof Error ? err.message : undefined,
        tone: "error",
      });
    } finally {
      setSavingWeights(false);
    }
  };

  const handleSaveQuizScore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quizAllocId || !quizStudentId) return;
    setSavingQuiz(true);
    try {
      const res = await fetch("/api/progress/quizzes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          allocation_id: quizAllocId,
          student_id: quizStudentId,
          title: quizTitle,
          max_score: Number(quizMax),
          score: Number(quizScore),
        }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error ?? "Failed to save quiz score");
      setQuizOpen(false);
      setQuizTitle("");
      setQuizScore("");
      pushToast({ title: "Quiz score recorded", tone: "success" });
      await refreshProgress();
    } catch (err) {
      pushToast({
        title: "Quiz entry failed",
        description: err instanceof Error ? err.message : undefined,
        tone: "error",
      });
    } finally {
      setSavingQuiz(false);
    }
  };

  const handleSaveAttendance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!attAllocId || data.studentMonitoringList.length === 0) return;
    setSavingAtt(true);
    try {
      const records = data.studentMonitoringList.map((stu) => ({
        student_id: stu.student_id,
        status: attStatusMap[stu.student_id] ?? "present",
      }));
      const res = await fetch("/api/progress/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          allocation_id: attAllocId,
          session_date: attDate,
          topic: attTopic,
          records,
        }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error ?? "Failed to save attendance");
      setAttOpen(false);
      setAttTopic("");
      pushToast({ title: "Attendance session saved", tone: "success" });
      await refreshProgress();
    } catch (err) {
      pushToast({
        title: "Attendance save failed",
        description: err instanceof Error ? err.message : undefined,
        tone: "error",
      });
    } finally {
      setSavingAtt(false);
    }
  };

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return data.studentMonitoringList.filter((s) => {
      if (riskOnly && !s.is_at_risk) return false;
      if (
        q &&
        !s.full_name.toLowerCase().includes(q) &&
        !(s.register_number ?? "").toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [data.studentMonitoringList, searchQuery, riskOnly]);

  const atRiskTotal = data.studentMonitoringList.filter((s) => s.is_at_risk).length;

  return (
    <DashboardShell profile={data.profile}>
      {loading ? (
        <DashboardSkeleton />
      ) : error ? (
        <div role="alert" className="saas-card rounded-2xl p-10 text-center">
          <AlertTriangle className="mx-auto h-10 w-10 text-[var(--brand-rose)]" />
          <h2 className="mt-3 text-lg font-semibold">Unable to load progress metrics</h2>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">{error}</p>
          <button
            type="button"
            onClick={refreshProgress}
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
              <div className="flex items-center gap-2">
                <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                  Student Progress Tracking
                </h1>
                <div className="relative">
                  <button
                    type="button"
                    aria-label="View overall progress formula"
                    aria-expanded={showFormula}
                    onClick={() => setShowFormula((s) => !s)}
                    onMouseEnter={() => setShowFormula(true)}
                    onMouseLeave={() => setShowFormula(false)}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--brand-blue)] hover:bg-[var(--bg-surface-elevated)]"
                  >
                    <Info className="h-4 w-4" />
                  </button>
                  {showFormula && (
                    <div
                      role="tooltip"
                      className="animate-enter absolute left-0 top-9 z-40 w-80 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-xs text-[var(--text-primary)] shadow-xl"
                    >
                      <p className="font-semibold text-[var(--brand-teal)]">
                        Overall Progress Formula
                      </p>
                      <p className="mt-1 leading-relaxed text-[var(--text-secondary)]">
                        {formulaTooltip}
                      </p>
                    </div>
                  )}
                </div>
              </div>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Aggregated from PostgreSQL SQL views (`v_student_overall_progress` &
                `v_student_subject_progress`)
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={refreshProgress}
                className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-elevated)]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Refresh
              </button>
              {data.role === "teacher" && (
                <>
                  <button
                    type="button"
                    disabled={data.allocations.length === 0 || data.studentMonitoringList.length === 0}
                    onClick={() => setQuizOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--brand-blue)] disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Record Quiz
                  </button>
                  <button
                    type="button"
                    disabled={data.allocations.length === 0 || data.studentMonitoringList.length === 0}
                    onClick={() => setAttOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--brand-blue)] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
                  >
                    <ClipboardCheck className="h-3.5 w-3.5" />
                    Mark Attendance
                  </button>
                </>
              )}
              {(data.role === "hod" || data.role === "super_admin") && (
                <button
                  type="button"
                  onClick={() => setWeightsOpen(true)}
                  className="inline-flex items-center gap-2 rounded-xl bg-[var(--brand-blue)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--brand-blue-hover)]"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  Configure Formula Weights
                </button>
              )}
            </div>
          </div>

          {/* STUDENT VIEW */}
          {data.role === "student" && (
            <>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-6">
                <div className="saas-card rounded-2xl border-t-4 border-t-[var(--brand-teal-fill)] p-5 sm:col-span-2">
                  <p className="text-xs font-semibold uppercase text-[var(--text-secondary)]">
                    Overall Academic Progress
                  </p>
                  <p className="mt-3 text-4xl font-bold text-[var(--text-primary)]">
                    <AnimatedCounter
                      value={Math.round(data.studentSummary?.overall_progress_pct ?? 0)}
                      suffix="%"
                    />
                  </p>
                  <p className="mt-2 text-xs text-[var(--text-secondary)]">
                    Weights: Lab {data.weights.lab_programs_weight}% · Assign{" "}
                    {data.weights.assignments_weight}% · Quiz {data.weights.quizzes_weight}% ·
                    Records {data.weights.records_weight}% · Att {data.weights.attendance_weight}%
                  </p>
                </div>

                {[
                  {
                    label: "Lab Programs",
                    pct: data.studentSummary?.lab_pct ?? 0,
                    sub: `${data.studentSummary?.completed_lab_programs ?? 0}/${
                      data.studentSummary?.total_lab_programs ?? 0
                    } completed`,
                  },
                  {
                    label: "Assignments",
                    pct: data.studentSummary?.assignments_pct ?? 0,
                    sub: `${data.studentSummary?.completed_assignments ?? 0}/${
                      data.studentSummary?.total_assignments ?? 0
                    } done`,
                  },
                  {
                    label: "Quiz Avg",
                    pct: data.studentSummary?.quiz_pct ?? 0,
                    sub: `${data.studentSummary?.total_quizzes ?? 0} quizzes`,
                  },
                  {
                    label: "Attendance",
                    pct: data.studentSummary?.attendance_pct ?? 0,
                    sub: `${data.studentSummary?.attended_sessions ?? 0}/${
                      data.studentSummary?.total_sessions ?? 0
                    } sessions`,
                  },
                ].map((card) => (
                  <div key={card.label} className="saas-card rounded-2xl p-4">
                    <p className="text-[11px] font-semibold uppercase text-[var(--text-secondary)]">
                      {card.label}
                    </p>
                    <p className="mt-2 text-2xl font-bold text-[var(--text-primary)]">
                      <AnimatedCounter value={Math.round(card.pct)} suffix="%" />
                    </p>
                    <p className="mt-1 text-[11px] text-[var(--text-secondary)]">{card.sub}</p>
                    <div className="mt-3">
                      <AnimatedProgressBar
                        percentage={card.pct}
                        label={card.label}
                        tone={card.pct >= 75 ? "teal" : card.pct >= 50 ? "blue" : "amber"}
                      />
                    </div>
                  </div>
                ))}
              </div>

              {/* Charts: Subject Progress + Weekly Activity */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <InteractiveBarChart
                  title="Subject-wise Assignment & Lab Completion"
                  subtitle="Computed directly from v_student_subject_progress"
                  data={data.subjectBreakdown.map((s) => {
                    const tot = s.total_lab_programs + s.total_assignments + s.total_records;
                    const done = s.completed_lab_programs + s.completed_assignments + s.approved_records;
                    const pct = tot > 0 ? Math.round((done / tot) * 100) : 0;
                    return {
                      label: s.subject_code,
                      value: pct,
                      accent: pct >= 75 ? "teal" : pct >= 50 ? "blue" : "amber",
                    };
                  })}
                />
                <InteractiveBarChart
                  title="Weekly Activity Trend (IST)"
                  subtitle="Last 8 weeks of recorded academic & lab activity"
                  unitSuffix=" acts"
                  data={data.weeklyActivity.map((w) => ({
                    label: w.week_start_ist,
                    value: w.activity_count,
                    accent: "blue",
                  }))}
                />
              </div>

              {/* Lab Timeline + Semester Performance + Achievements */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
                <section className="saas-card rounded-2xl p-5">
                  <h2 className="flex items-center gap-2 text-base font-semibold">
                    <TrendingUp className="h-4 w-4 text-[var(--brand-teal)]" />
                    Lab Program Timeline
                  </h2>
                  {data.labTimeline.length === 0 ? (
                    <p className="mt-4 text-xs text-[var(--text-secondary)]">
                      No lab programs assigned yet.
                    </p>
                  ) : (
                    <ul className="mt-4 space-y-2.5 text-xs">
                      {data.labTimeline.map((lp) => (
                        <li
                          key={lp.id}
                          className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-2"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-[var(--text-primary)]">
                              #{lp.program_number} {lp.title}
                            </p>
                            <p className="text-[11px] text-[var(--text-secondary)]">
                              {lp.subject_code} · {lp.language.toUpperCase()} · {lp.difficulty}
                            </p>
                          </div>
                          <span
                            className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize ${
                              lp.status === "completed"
                                ? "bg-teal-500/15 text-[var(--brand-teal)]"
                                : "bg-amber-500/15 text-[var(--brand-amber)]"
                            }`}
                          >
                            {lp.status}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section className="saas-card rounded-2xl p-5">
                  <h2 className="flex items-center gap-2 text-base font-semibold">
                    <CheckCircle2 className="h-4 w-4 text-[var(--brand-blue)]" />
                    Semester-wise Performance
                  </h2>
                  {data.semesterPerformance.length === 0 ? (
                    <p className="mt-4 text-xs text-[var(--text-secondary)]">
                      No semester records found yet.
                    </p>
                  ) : (
                    <div className="mt-4 space-y-3 text-xs">
                      {data.semesterPerformance.map((sem) => (
                        <div
                          key={sem.semester}
                          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] p-3"
                        >
                          <div className="flex justify-between font-semibold">
                            <span>Semester {sem.semester}</span>
                            <span className="text-[var(--brand-teal)]">
                              {sem.completion_pct}% done
                            </span>
                          </div>
                          <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                            {sem.subject_count} subjects · Quiz Avg: {sem.avg_quiz_pct}% · Att:{" "}
                            {sem.attendance_pct}%
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <section className="saas-card rounded-2xl p-5">
                  <h2 className="flex items-center gap-2 text-base font-semibold">
                    <Award className="h-4 w-4 text-[var(--brand-amber)]" />
                    Achievements
                  </h2>
                  {data.achievements.length === 0 ? (
                    <p className="mt-4 text-xs text-[var(--text-secondary)]">
                      Complete lab milestones and on-time streaks to earn badges.
                    </p>
                  ) : (
                    <ul className="mt-4 space-y-2.5 text-xs">
                      {data.achievements.map((ach) => (
                        <li
                          key={ach.id}
                          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] p-3"
                        >
                          <p className="font-semibold text-[var(--text-primary)]">{ach.title}</p>
                          <p className="mt-0.5 text-[var(--text-secondary)]">{ach.description}</p>
                          <p className="mt-1 font-mono text-[10px] text-[var(--text-secondary)]">
                            {formatUtcToIst(ach.awarded_at)}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
            </>
          )}

          {/* TEACHER / HOD / SUPER ADMIN VIEW */}
          {data.role !== "student" && (
            <>
              {/* Admin / HOD Department Analytics */}
              {(data.role === "hod" || data.role === "super_admin") && (
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                  <InteractiveBarChart
                    title="Department Average Overall Progress"
                    subtitle="Scoped from PostgreSQL progress views"
                    data={data.departmentAnalytics.map((d) => ({
                      label: d.department_code,
                      value: Math.round(d.avg_overall_pct),
                      accent: d.avg_overall_pct >= 70 ? "teal" : "blue",
                    }))}
                  />
                  <section className="saas-card rounded-2xl p-5 sm:p-6">
                    <h2 className="text-base font-semibold text-[var(--text-primary)]">
                      Department Health & At-Risk Summary
                    </h2>
                    <div className="mt-4 space-y-3">
                      {data.departmentAnalytics.map((d) => (
                        <div
                          key={d.department_id}
                          className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-4 py-3 text-xs"
                        >
                          <div>
                            <p className="font-semibold text-[var(--text-primary)]">
                              {d.department_code} · {d.department_name}
                            </p>
                            <p className="mt-0.5 text-[var(--text-secondary)]">
                              {d.student_count} students · Avg Att: {d.avg_attendance_pct}%
                            </p>
                          </div>
                          <span
                            className={`rounded-full px-2.5 py-1 font-semibold ${
                              d.at_risk_count > 0
                                ? "bg-rose-500/15 text-[var(--brand-rose)]"
                                : "bg-teal-500/15 text-[var(--brand-teal)]"
                            }`}
                          >
                            {d.at_risk_count} at-risk
                          </span>
                        </div>
                      ))}
                    </div>
                  </section>
                </div>
              )}

              {/* Student Monitoring Table with At-Risk Flags */}
              <section className="saas-card overflow-hidden rounded-2xl">
                <div className="flex flex-col gap-3 border-b border-[var(--border-subtle)] p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-2">
                    <Users className="h-4 w-4 text-[var(--brand-blue)]" />
                    <h2 className="text-sm font-semibold">
                      Student Monitoring ({filteredStudents.length}) ·{" "}
                      <span className="text-[var(--brand-rose)]">{atRiskTotal} At-Risk</span>
                    </h2>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[var(--text-secondary)]" />
                      <input
                        type="search"
                        placeholder="Search student or reg no..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] py-1.5 pl-8 pr-3 text-xs"
                      />
                    </div>
                    <label className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium">
                      <input
                        type="checkbox"
                        checked={riskOnly}
                        onChange={(e) => setRiskOnly(e.target.checked)}
                      />
                      At-Risk Only
                    </label>
                  </div>
                </div>

                {filteredStudents.length === 0 ? (
                  <div className="p-10 text-center text-xs text-[var(--text-secondary)]">
                    No student progress records match the current filter.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] text-[11px] uppercase text-[var(--text-secondary)]">
                        <tr>
                          <th className="px-4 py-3">Student</th>
                          <th className="px-4 py-3">Overall</th>
                          <th className="px-4 py-3">Labs</th>
                          <th className="px-4 py-3">Assignments</th>
                          <th className="px-4 py-3">Quiz Avg</th>
                          <th className="px-4 py-3">Attendance</th>
                          <th className="px-4 py-3">Status</th>
                          <th className="px-4 py-3 text-right">Details</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-subtle)]">
                        {filteredStudents.map((stu) => (
                          <tr key={stu.student_id} className="hover:bg-[var(--bg-surface-elevated)]/60">
                            <td className="px-4 py-3">
                              <p className="font-semibold text-[var(--text-primary)]">
                                {stu.full_name}
                              </p>
                              <p className="font-mono text-[11px] text-[var(--text-secondary)]">
                                {stu.register_number ?? stu.department_code ?? "Student"}
                              </p>
                            </td>
                            <td className="px-4 py-3 font-mono font-bold">
                              {stu.overall_progress_pct}%
                            </td>
                            <td className="px-4 py-3 font-mono">{stu.lab_pct}%</td>
                            <td className="px-4 py-3 font-mono">{stu.assignments_pct}%</td>
                            <td className="px-4 py-3 font-mono">{stu.quiz_pct}%</td>
                            <td className="px-4 py-3 font-mono">{stu.attendance_pct}%</td>
                            <td className="px-4 py-3">
                              {stu.is_at_risk ? (
                                <span
                                  title={stu.risk_reasons.join(" · ")}
                                  className="inline-flex rounded-full bg-rose-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-[var(--brand-rose)]"
                                >
                                  At-Risk ({stu.risk_reasons[0]})
                                </span>
                              ) : (
                                <span className="inline-flex rounded-full bg-teal-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-[var(--brand-teal)]">
                                  On Track
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <button
                                type="button"
                                onClick={() => setSelectedStudent(stu)}
                                className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 text-[11px] font-semibold text-[var(--brand-blue)] hover:bg-[var(--bg-surface-elevated)]"
                              >
                                Inspect
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      )}

      {/* Student Drilldown Modal */}
      <Modal
        open={Boolean(selectedStudent)}
        onClose={() => setSelectedStudent(null)}
        title={selectedStudent?.full_name ?? "Student Progress"}
        description={selectedStudent?.register_number ?? undefined}
      >
        {selectedStudent && (
          <div className="space-y-3 text-xs">
            <div className="rounded-xl bg-[var(--bg-surface-elevated)] p-3">
              <p className="font-semibold">
                Overall Weighted Progress: {selectedStudent.overall_progress_pct}%
              </p>
              {selectedStudent.risk_reasons.length > 0 && (
                <p className="mt-1 text-[var(--brand-rose)]">
                  Risk triggers: {selectedStudent.risk_reasons.join(" · ")}
                </p>
              )}
            </div>
            {[
              { label: "Lab Programs", val: selectedStudent.lab_pct },
              { label: "Assignments", val: selectedStudent.assignments_pct },
              { label: "Quizzes", val: selectedStudent.quiz_pct },
              { label: "Records Approved", val: selectedStudent.records_pct },
              { label: "Attendance", val: selectedStudent.attendance_pct },
            ].map((item) => (
              <div key={item.label} className="space-y-1">
                <div className="flex justify-between font-medium">
                  <span>{item.label}</span>
                  <span className="font-mono">{item.val}%</span>
                </div>
                <AnimatedProgressBar percentage={item.val} label={item.label} />
              </div>
            ))}
          </div>
        )}
      </Modal>

      {/* HOD / Super Admin Weight Config Modal */}
      <Modal
        open={weightsOpen}
        onClose={() => setWeightsOpen(false)}
        title="Configure Overall Progress Formula"
        description="Weights must sum to exactly 100%."
      >
        <form onSubmit={handleSaveWeights} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            {[
              { id: "w-lab", label: "Lab Programs %", val: wLab, set: setWLab },
              { id: "w-assign", label: "Assignments %", val: wAssign, set: setWAssign },
              { id: "w-quiz", label: "Quizzes %", val: wQuiz, set: setWQuiz },
              { id: "w-rec", label: "Lab Records %", val: wRec, set: setWRec },
              { id: "w-att", label: "Attendance %", val: wAtt, set: setWAtt },
              { id: "w-risk", label: "At-Risk Threshold %", val: wRisk, set: setWRisk },
            ].map((f) => (
              <div key={f.id}>
                <label htmlFor={f.id} className="block font-semibold">
                  {f.label}
                </label>
                <input
                  id={f.id}
                  type="number"
                  min={0}
                  max={100}
                  required
                  value={f.val}
                  onChange={(e) => f.set(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm"
                />
              </div>
            ))}
          </div>
          <p
            className={`font-semibold ${
              weightsSum === 100 ? "text-[var(--brand-teal)]" : "text-[var(--brand-rose)]"
            }`}
          >
            Component Weight Total: {weightsSum}% (must equal 100%)
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setWeightsOpen(false)}
              className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 font-semibold text-[var(--text-secondary)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingWeights || weightsSum !== 100}
              className="rounded-xl bg-[var(--brand-blue)] px-4 py-2 font-semibold text-white disabled:opacity-50"
            >
              {savingWeights ? "Saving..." : "Save Formula"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Teacher Record Quiz Score Modal */}
      <Modal
        open={quizOpen}
        onClose={() => setQuizOpen(false)}
        title="Record Quiz Score"
      >
        <form onSubmit={handleSaveQuizScore} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold">Subject Allocation</label>
            <select
              value={quizAllocId}
              onChange={(e) => setQuizAllocId(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm"
            >
              {data.allocations.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.subject_code} ({a.batch_code})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold">Student</label>
            <select
              value={quizStudentId}
              onChange={(e) => setQuizStudentId(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm"
            >
              {data.studentMonitoringList.map((s) => (
                <option key={s.student_id} value={s.student_id}>
                  {s.full_name} ({s.register_number ?? "No Reg"})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold">Quiz Title</label>
            <input
              type="text"
              required
              minLength={3}
              value={quizTitle}
              onChange={(e) => setQuizTitle(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold">Max Score</label>
              <input
                type="number"
                required
                min={1}
                max={200}
                value={quizMax}
                onChange={(e) => setQuizMax(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block font-semibold">Obtained Score</label>
              <input
                type="number"
                required
                min={0}
                max={200}
                step="0.5"
                value={quizScore}
                onChange={(e) => setQuizScore(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setQuizOpen(false)}
              className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingQuiz}
              className="rounded-xl bg-[var(--brand-blue)] px-4 py-2 font-semibold text-white"
            >
              {savingQuiz ? "Saving..." : "Save Quiz"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Teacher Mark Attendance Modal */}
      <Modal
        open={attOpen}
        onClose={() => setAttOpen(false)}
        title="Mark Lab / Class Attendance"
      >
        <form onSubmit={handleSaveAttendance} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold">Subject</label>
              <select
                value={attAllocId}
                onChange={(e) => setAttAllocId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm"
              >
                {data.allocations.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.subject_code} ({a.batch_code})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold">Session Date</label>
              <input
                type="date"
                required
                value={attDate}
                onChange={(e) => setAttDate(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block font-semibold">Session Topic</label>
            <input
              type="text"
              required
              minLength={2}
              placeholder="e.g. Lab Cycle 2 — Linked Lists"
              value={attTopic}
              onChange={(e) => setAttTopic(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm"
            />
          </div>
          <div className="max-h-48 space-y-2 overflow-y-auto rounded-xl border border-[var(--border-subtle)] p-2">
            {data.studentMonitoringList.map((stu) => (
              <div key={stu.student_id} className="flex items-center justify-between gap-2">
                <span className="truncate font-medium">{stu.full_name}</span>
                <select
                  value={attStatusMap[stu.student_id] ?? "present"}
                  onChange={(e) =>
                    setAttStatusMap((prev) => ({
                      ...prev,
                      [stu.student_id]: e.target.value as "present" | "absent" | "late_excused",
                    }))
                  }
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-2 py-1"
                >
                  <option value="present">Present</option>
                  <option value="absent">Absent</option>
                  <option value="late_excused">Late Excused</option>
                </select>
              </div>
            ))}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAttOpen(false)}
              className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingAtt}
              className="rounded-xl bg-[var(--brand-blue)] px-4 py-2 font-semibold text-white"
            >
              {savingAtt ? "Saving..." : "Save Attendance"}
            </button>
          </div>
        </form>
      </Modal>
    </DashboardShell>
  );
}
