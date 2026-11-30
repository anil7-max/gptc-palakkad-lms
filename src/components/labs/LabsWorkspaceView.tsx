"use client";

import React, { useCallback, useMemo, useState } from "react";
import {
  AlertTriangle,
  BookOpenCheck,
  CheckCircle2,
  Code2,
  Cpu,
  ExternalLink,
  EyeOff,
  Play,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Terminal,
  XCircle,
} from "lucide-react";
import type {
  LabExecutionJobRecord,
  LabLanguage,
  LabProgramDetail,
  LabsWorkspacePayload,
} from "@/types/domain";
import { formatUtcToIst } from "@/lib/time/ist";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { Modal } from "@/components/ui/Modal";
import { DashboardSkeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/ToastProvider";

interface LabsWorkspaceViewProps {
  initialData: LabsWorkspacePayload;
}

const DEFAULT_STARTERS: Record<LabLanguage, string> = {
  c: '#include <stdio.h>\n\nint main(void) {\n    // Write your C solution\n    return 0;\n}\n',
  python: '# Write your Python 3 solution\nimport sys\n\ndef main():\n    pass\n\nif __name__ == "__main__":\n    main()\n',
  java: 'import java.util.*;\n\npublic class Main {\n    public static void main(String[] args) {\n        // Write your Java solution\n    }\n}\n',
};

export function LabsWorkspaceView({ initialData }: LabsWorkspaceViewProps) {
  const { pushToast } = useToast();
  const [data, setData] = useState<LabsWorkspacePayload>(initialData);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedProgramId, setSelectedProgramId] = useState<string>(
    initialData.programs[0]?.id ?? ""
  );
  const selectedProgram: LabProgramDetail | null = useMemo(
    () =>
      data.programs.find((p) => p.id === selectedProgramId) ?? data.programs[0] ?? null,
    [data.programs, selectedProgramId]
  );

  const [language, setLanguage] = useState<LabLanguage>(
    selectedProgram?.language ?? "c"
  );
  const [sourceCode, setSourceCode] = useState<string>(
    selectedProgram?.starter_code || DEFAULT_STARTERS[selectedProgram?.language ?? "c"]
  );
  const [runningMode, setRunningMode] = useState<"run_sample" | "submit_eval" | null>(
    null
  );
  const [latestRunResult, setLatestRunResult] = useState<{
    jobStatus: string;
    passedCases: number;
    totalCases: number;
    autoScore: number;
    stdoutPreview: string;
    stderrPreview: string;
    executionTimeMs: number | null;
    caseResults: LabExecutionJobRecord["case_results"];
  } | null>(null);

  // Create Lab Program Modal (Teacher / HOD / Super Admin)
  const [createOpen, setCreateOpen] = useState(false);
  const [newAllocId, setNewAllocId] = useState(initialData.allocations[0]?.id ?? "");
  const [newProgNum, setNewProgNum] = useState("1");
  const [newTitle, setNewTitle] = useState("");
  const [newLang, setNewLang] = useState<LabLanguage>("c");
  const [newDiff, setNewDiff] = useState<"easy" | "medium" | "hard">("medium");
  const [newDesc, setNewDesc] = useState("");
  const [newSampleIn, setNewSampleIn] = useState("");
  const [newSampleOut, setNewSampleOut] = useState("");
  const [newHiddenIn, setNewHiddenIn] = useState("");
  const [newHiddenOut, setNewHiddenOut] = useState("");
  const [newRefNotes, setNewRefNotes] = useState("");
  const [newManualUrl, setNewManualUrl] = useState("");
  const [creatingProg, setCreatingProg] = useState(false);

  // Faculty Review Modal
  const [reviewJob, setReviewJob] = useState<LabExecutionJobRecord | null>(null);
  const [reviewStatus, setReviewStatus] = useState<"approved" | "needs_revision" | "rejected">(
    "approved"
  );
  const [reviewFeedback, setReviewFeedback] = useState("");
  const [reviewScore, setReviewScore] = useState("");
  const [savingReview, setSavingReview] = useState(false);

  const canManageLabs =
    data.role === "teacher" || data.role === "hod" || data.role === "super_admin";

  const refreshLabs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/labs", { cache: "no-store" });
      const body = (await res.json()) as LabsWorkspacePayload & { error?: string };
      if (!res.ok) throw new Error(body.error ?? "Failed to sync labs");
      setData(body);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to load digital labs";
      setError(msg);
      pushToast({ title: "Sync error", description: msg, tone: "error" });
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  const selectProgram = (prog: LabProgramDetail) => {
    setSelectedProgramId(prog.id);
    setLanguage(prog.language);
    setSourceCode(prog.starter_code || DEFAULT_STARTERS[prog.language]);
    setLatestRunResult(null);
  };

  const handleExecute = async (mode: "run_sample" | "submit_eval") => {
    if (!selectedProgram) return;
    setRunningMode(mode);
    try {
      const res = await fetch("/api/labs/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lab_program_id: selectedProgram.id,
          language,
          source_code: sourceCode,
          mode,
        }),
      });
      const body = (await res.json()) as {
        error?: string;
        jobStatus?: string;
        passedCases?: number;
        totalCases?: number;
        autoScore?: number;
        stdoutPreview?: string;
        stderrPreview?: string;
        executionTimeMs?: number | null;
        caseResults?: LabExecutionJobRecord["case_results"];
      };
      if (!res.ok) throw new Error(body.error ?? "Execution failed");

      setLatestRunResult({
        jobStatus: body.jobStatus ?? "completed",
        passedCases: body.passedCases ?? 0,
        totalCases: body.totalCases ?? 0,
        autoScore: body.autoScore ?? 0,
        stdoutPreview: body.stdoutPreview ?? "",
        stderrPreview: body.stderrPreview ?? "",
        executionTimeMs: body.executionTimeMs ?? null,
        caseResults: body.caseResults ?? [],
      });

      pushToast({
        title:
          mode === "submit_eval"
            ? `Evaluated: ${body.passedCases}/${body.totalCases} test cases passed`
            : `Sample Run: ${body.jobStatus}`,
        tone: body.passedCases === body.totalCases ? "success" : "info",
      });
      if (mode === "submit_eval") {
        await refreshLabs();
      }
    } catch (err) {
      pushToast({
        title: "Execution could not run",
        description: err instanceof Error ? err.message : undefined,
        tone: "error",
      });
    } finally {
      setRunningMode(null);
    }
  };

  const handleCreateProgram = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingProg(true);
    try {
      const testCases = [
        {
          stdin: newSampleIn,
          expected_output: newSampleOut,
          is_hidden: false,
          weight: 1,
        },
        ...(newHiddenOut.trim()
          ? [
              {
                stdin: newHiddenIn,
                expected_output: newHiddenOut,
                is_hidden: true,
                weight: 2,
              },
            ]
          : []),
      ];

      const res = await fetch("/api/labs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          allocation_id: newAllocId,
          program_number: Number(newProgNum),
          title: newTitle,
          language: newLang,
          difficulty: newDiff,
          description: newDesc,
          sample_input: newSampleIn,
          sample_output: newSampleOut,
          starter_code: DEFAULT_STARTERS[newLang],
          reference_notes: newRefNotes,
          manual_url: newManualUrl,
          test_cases: testCases,
        }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error ?? "Failed to create lab program");
      setCreateOpen(false);
      setNewTitle("");
      setNewDesc("");
      pushToast({ title: "Lab program published", tone: "success" });
      await refreshLabs();
    } catch (err) {
      pushToast({
        title: "Publish failed",
        description: err instanceof Error ? err.message : undefined,
        tone: "error",
      });
    } finally {
      setCreatingProg(false);
    }
  };

  const handleSaveReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewJob) return;
    setSavingReview(true);
    try {
      const res = await fetch("/api/labs/review", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          job_id: reviewJob.id,
          review_status: reviewStatus,
          teacher_feedback: reviewFeedback,
          final_score: reviewScore === "" ? undefined : Number(reviewScore),
        }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error ?? "Review save failed");
      setReviewJob(null);
      pushToast({ title: "Lab review saved & synced to progress", tone: "success" });
      await refreshLabs();
    } catch (err) {
      pushToast({
        title: "Could not save review",
        description: err instanceof Error ? err.message : undefined,
        tone: "error",
      });
    } finally {
      setSavingReview(false);
    }
  };

  return (
    <DashboardShell profile={data.profile}>
      {loading ? (
        <DashboardSkeleton />
      ) : error ? (
        <div role="alert" className="saas-card rounded-2xl p-10 text-center">
          <AlertTriangle className="mx-auto h-10 w-10 text-[var(--brand-rose)]" />
          <h2 className="mt-3 text-lg font-semibold">Failed to load Digital Labs</h2>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">{error}</p>
          <button
            type="button"
            onClick={refreshLabs}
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
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                  Digital Lab Management & Code Execution
                </h1>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    data.runnerConfigured
                      ? "bg-teal-500/15 text-[var(--brand-teal)]"
                      : "bg-amber-500/15 text-[var(--brand-amber)]"
                  }`}
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {data.runnerConfigured ? "Sandbox Connected" : "Runner Env Required"}
                </span>
              </div>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Sandboxed C, Python & Java execution via Judge0/Piston (no code runs on app server)
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={refreshLabs}
                className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Refresh
              </button>
              {canManageLabs && (
                <button
                  type="button"
                  disabled={data.allocations.length === 0}
                  onClick={() => setCreateOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--brand-blue)] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" />
                  New Lab Program
                </button>
              )}
            </div>
          </div>

          {data.programs.length === 0 ? (
            <div className="saas-card rounded-2xl p-10 text-center">
              <Code2 className="mx-auto h-10 w-10 text-[var(--text-secondary)] opacity-60" />
              <p className="mt-3 text-sm font-semibold">No lab programs published yet</p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Faculty can publish C, Python, or Java lab experiments with sample & hidden test cases.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* Program List */}
              <aside className="saas-card rounded-2xl p-4 lg:col-span-4">
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  Lab Experiments ({data.programs.length})
                </h2>
                <div className="mt-3 space-y-2">
                  {data.programs.map((prog) => {
                    const active = prog.id === selectedProgram?.id;
                    return (
                      <button
                        key={prog.id}
                        type="button"
                        onClick={() => selectProgram(prog)}
                        className={`w-full rounded-xl border p-3 text-left transition-opacity ${
                          active
                            ? "border-[var(--brand-blue)] bg-[var(--bg-surface-elevated)]"
                            : "border-[var(--border-subtle)] hover:bg-[var(--bg-surface-elevated)]/60"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="font-mono font-semibold text-[var(--brand-blue)]">
                            {prog.subject_code} · #{prog.program_number}
                          </span>
                          <span className="rounded-full bg-[var(--border-subtle)] px-2 py-0.5 font-semibold uppercase">
                            {prog.language}
                          </span>
                        </div>
                        <p className="mt-1 truncate text-sm font-semibold text-[var(--text-primary)]">
                          {prog.title}
                        </p>
                        <p className="mt-0.5 text-[11px] capitalize text-[var(--text-secondary)]">
                          {prog.difficulty} · {prog.max_marks} marks
                        </p>
                      </button>
                    );
                  })}
                </div>
              </aside>

              {/* Active Problem + Code Workbench */}
              {selectedProgram && (
                <div className="space-y-6 lg:col-span-8">
                  <section className="saas-card rounded-2xl p-5 sm:p-6">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h2 className="text-lg font-bold text-[var(--text-primary)]">
                          #{selectedProgram.program_number} {selectedProgram.title}
                        </h2>
                        <p className="mt-1 flex flex-wrap items-center gap-3 text-xs text-[var(--text-secondary)]">
                          <span>{selectedProgram.subject_name}</span>
                          <span className="inline-flex items-center gap-1">
                            <Cpu className="h-3.5 w-3.5 text-[var(--brand-teal)]" />
                            CPU: {selectedProgram.cpu_time_limit_ms}ms · RAM:{" "}
                            {Math.round(selectedProgram.memory_limit_kb / 1024)}MB · Network Disabled
                          </span>
                        </p>
                      </div>
                      {selectedProgram.manual_url && (
                        <a
                          href={selectedProgram.manual_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-semibold text-[var(--brand-blue)]"
                        >
                          Lab Manual <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )}
                    </div>

                    <p className="mt-4 whitespace-pre-wrap text-sm leading-relaxed text-[var(--text-primary)]">
                      {selectedProgram.description}
                    </p>

                    <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] p-3">
                        <p className="text-[11px] font-semibold uppercase text-[var(--text-secondary)]">
                          Sample Input
                        </p>
                        <pre className="mt-1 overflow-x-auto font-mono text-xs text-[var(--text-primary)]">
                          {selectedProgram.sample_input || "(none)"}
                        </pre>
                      </div>
                      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] p-3">
                        <p className="text-[11px] font-semibold uppercase text-[var(--text-secondary)]">
                          Sample Output
                        </p>
                        <pre className="mt-1 overflow-x-auto font-mono text-xs text-[var(--text-primary)]">
                          {selectedProgram.sample_output || "(none)"}
                        </pre>
                      </div>
                    </div>

                    {selectedProgram.reference_notes && (
                      <div className="mt-3 rounded-xl border border-[var(--border-subtle)] p-3 text-xs text-[var(--text-secondary)]">
                        <span className="font-semibold text-[var(--text-primary)]">
                          Reference Notes:{" "}
                        </span>
                        {selectedProgram.reference_notes}
                      </div>
                    )}
                  </section>

                  {/* Code Editor & Controls */}
                  <section className="saas-card rounded-2xl p-5 sm:p-6">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <Terminal className="h-4 w-4 text-[var(--brand-blue)]" />
                        <label htmlFor="lab-lang" className="text-xs font-semibold">
                          Language:
                        </label>
                        <select
                          id="lab-lang"
                          value={language}
                          onChange={(e) => {
                            const lang = e.target.value as LabLanguage;
                            setLanguage(lang);
                            setSourceCode(DEFAULT_STARTERS[lang]);
                          }}
                          className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-2.5 py-1 text-xs font-semibold uppercase"
                        >
                          <option value="c">C (GCC)</option>
                          <option value="python">Python 3</option>
                          <option value="java">Java (OpenJDK)</option>
                        </select>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={runningMode !== null || !data.runnerConfigured}
                          onClick={() => handleExecute("run_sample")}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] disabled:opacity-50"
                        >
                          <Play className="h-3.5 w-3.5 text-[var(--brand-teal)]" />
                          {runningMode === "run_sample" ? "Running..." : "Run Sample"}
                        </button>
                        <button
                          type="button"
                          disabled={runningMode !== null || !data.runnerConfigured}
                          onClick={() => handleExecute("submit_eval")}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--brand-blue)] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
                        >
                          <Send className="h-3.5 w-3.5" />
                          {runningMode === "submit_eval" ? "Evaluating..." : "Submit & Evaluate"}
                        </button>
                      </div>
                    </div>

                    <textarea
                      aria-label="Source code editor"
                      rows={12}
                      spellCheck={false}
                      value={sourceCode}
                      onChange={(e) => setSourceCode(e.target.value)}
                      className="mt-4 w-full rounded-xl border border-[var(--border-strong)] bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-100 focus:border-[var(--brand-blue)] focus:outline-none"
                    />

                    {latestRunResult && (
                      <div className="mt-4 space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] p-4 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-[var(--text-primary)]">
                            Result: {latestRunResult.passedCases}/{latestRunResult.totalCases}{" "}
                            passed · Score {latestRunResult.autoScore}
                          </span>
                          <span className="font-mono text-[11px] uppercase text-[var(--brand-blue)]">
                            {latestRunResult.jobStatus}
                            {latestRunResult.executionTimeMs !== null
                              ? ` · ${latestRunResult.executionTimeMs}ms`
                              : ""}
                          </span>
                        </div>

                        <div className="flex flex-wrap gap-2">
                          {latestRunResult.caseResults.map((c) => (
                            <span
                              key={c.caseOrder}
                              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                                c.passed
                                  ? "bg-teal-500/15 text-[var(--brand-teal)]"
                                  : "bg-rose-500/15 text-[var(--brand-rose)]"
                              }`}
                            >
                              {c.passed ? (
                                <CheckCircle2 className="h-3 w-3" />
                              ) : (
                                <XCircle className="h-3 w-3" />
                              )}
                              {c.isHidden && <EyeOff className="h-3 w-3" />}
                              Case #{c.caseOrder}: {c.status}
                            </span>
                          ))}
                        </div>

                        {latestRunResult.stderrPreview && (
                          <pre className="overflow-x-auto rounded-lg bg-rose-950/30 p-3 font-mono text-[11px] text-[var(--brand-rose)]">
                            {latestRunResult.stderrPreview}
                          </pre>
                        )}
                      </div>
                    )}
                  </section>
                </div>
              )}
            </div>
          )}

          {/* Execution & Faculty Review Queue */}
          <section className="saas-card overflow-hidden rounded-2xl">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] p-4">
              <h2 className="flex items-center gap-2 text-sm font-semibold">
                <BookOpenCheck className="h-4 w-4 text-[var(--brand-teal)]" />
                Recent Code Submissions & Evaluations ({data.jobs.length})
              </h2>
            </div>
            {data.jobs.length === 0 ? (
              <p className="p-8 text-center text-xs text-[var(--text-secondary)]">
                No code executions or submissions recorded yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] text-[11px] uppercase text-[var(--text-secondary)]">
                    <tr>
                      <th className="px-4 py-3">Student</th>
                      <th className="px-4 py-3">Program</th>
                      <th className="px-4 py-3">Tests</th>
                      <th className="px-4 py-3">Score</th>
                      <th className="px-4 py-3">Review</th>
                      <th className="px-4 py-3">Timestamp (IST)</th>
                      {canManageLabs && <th className="px-4 py-3 text-right">Action</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {data.jobs.map((job) => (
                      <tr key={job.id} className="hover:bg-[var(--bg-surface-elevated)]/60">
                        <td className="px-4 py-3 font-semibold">{job.student_name}</td>
                        <td className="px-4 py-3">
                          {job.program_title} ({job.language.toUpperCase()})
                        </td>
                        <td className="px-4 py-3 font-mono">
                          {job.passed_cases}/{job.total_cases} ({job.job_status})
                        </td>
                        <td className="px-4 py-3 font-mono font-semibold">{job.auto_score}</td>
                        <td className="px-4 py-3 capitalize">
                          {job.review_status.replace("_", " ")}
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-[var(--text-secondary)]">
                          {formatUtcToIst(job.created_at)}
                        </td>
                        {canManageLabs && (
                          <td className="px-4 py-3 text-right">
                            {job.mode === "submit_eval" && (
                              <button
                                type="button"
                                onClick={() => {
                                  setReviewJob(job);
                                  setReviewStatus("approved");
                                  setReviewFeedback(job.teacher_feedback ?? "");
                                  setReviewScore(String(job.auto_score));
                                }}
                                className="rounded-lg bg-[var(--brand-blue)] px-2.5 py-1 text-[11px] font-semibold text-white"
                              >
                                Review
                              </button>
                            )}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Create Lab Program Modal */}
      {canManageLabs && (
        <Modal
          open={createOpen}
          onClose={() => setCreateOpen(false)}
          title="Publish Lab Program"
          description="Include sample I/O and hidden evaluation test cases."
        >
          <form onSubmit={handleCreateProgram} className="max-h-[75vh] space-y-3 overflow-y-auto pr-1 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold">Subject Allocation</label>
                <select
                  value={newAllocId}
                  onChange={(e) => setNewAllocId(e.target.value)}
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
                <label className="block font-semibold">Program #</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={newProgNum}
                  onChange={(e) => setNewProgNum(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block font-semibold">Title</label>
              <input
                type="text"
                required
                minLength={3}
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold">Language</label>
                <select
                  value={newLang}
                  onChange={(e) => setNewLang(e.target.value as LabLanguage)}
                  className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm"
                >
                  <option value="c">C</option>
                  <option value="python">Python</option>
                  <option value="java">Java</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold">Difficulty</label>
                <select
                  value={newDiff}
                  onChange={(e) => setNewDiff(e.target.value as "easy" | "medium" | "hard")}
                  className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm"
                >
                  <option value="easy">Easy</option>
                  <option value="medium">Medium</option>
                  <option value="hard">Hard</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block font-semibold">Problem Description</label>
              <textarea
                rows={3}
                required
                minLength={5}
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] p-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold">Sample Input</label>
                <textarea
                  rows={2}
                  value={newSampleIn}
                  onChange={(e) => setNewSampleIn(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] p-2 font-mono text-xs"
                />
              </div>
              <div>
                <label className="block font-semibold">Sample Expected Output</label>
                <textarea
                  rows={2}
                  required
                  value={newSampleOut}
                  onChange={(e) => setNewSampleOut(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] p-2 font-mono text-xs"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold">Hidden Test Input</label>
                <textarea
                  rows={2}
                  value={newHiddenIn}
                  onChange={(e) => setNewHiddenIn(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] p-2 font-mono text-xs"
                />
              </div>
              <div>
                <label className="block font-semibold">Hidden Expected Output</label>
                <textarea
                  rows={2}
                  value={newHiddenOut}
                  onChange={(e) => setNewHiddenOut(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] p-2 font-mono text-xs"
                />
              </div>
            </div>
            <div>
              <label className="block font-semibold">Reference Notes (Optional)</label>
              <input
                type="text"
                value={newRefNotes}
                onChange={(e) => setNewRefNotes(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block font-semibold">Manual URL (Optional)</label>
              <input
                type="url"
                value={newManualUrl}
                onChange={(e) => setNewManualUrl(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creatingProg}
                className="rounded-xl bg-[var(--brand-blue)] px-4 py-2 font-semibold text-white"
              >
                {creatingProg ? "Publishing..." : "Publish Lab"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Faculty Lab Review Modal */}
      <Modal
        open={Boolean(reviewJob)}
        onClose={() => setReviewJob(null)}
        title={`Review Lab Code — ${reviewJob?.student_name ?? ""}`}
        description={reviewJob?.program_title}
      >
        {reviewJob && (
          <form onSubmit={handleSaveReview} className="space-y-3 text-xs">
            <pre className="max-h-48 overflow-auto rounded-xl bg-slate-950 p-3 font-mono text-[11px] text-slate-100">
              {reviewJob.source_code}
            </pre>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold">Verdict</label>
                <select
                  value={reviewStatus}
                  onChange={(e) =>
                    setReviewStatus(e.target.value as "approved" | "needs_revision" | "rejected")
                  }
                  className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm"
                >
                  <option value="approved">Approve (Mark Complete)</option>
                  <option value="needs_revision">Needs Revision</option>
                  <option value="rejected">Reject</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold">Final Score</label>
                <input
                  type="number"
                  step="0.5"
                  min={0}
                  max={200}
                  value={reviewScore}
                  onChange={(e) => setReviewScore(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block font-semibold">Faculty Remarks</label>
              <textarea
                rows={2}
                value={reviewFeedback}
                onChange={(e) => setReviewFeedback(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] p-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReviewJob(null)}
                className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingReview}
                className="rounded-xl bg-[var(--brand-blue)] px-4 py-2 font-semibold text-white"
              >
                {savingReview ? "Saving..." : "Save Verdict"}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </DashboardShell>
  );
}
