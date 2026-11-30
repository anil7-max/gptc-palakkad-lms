"use client";

import React, { useCallback, useState } from "react";
import {
  Activity,
  Award,
  BookOpen,
  Download,
  ExternalLink,
  FileSpreadsheet,
  HelpCircle,
  Plus,
  RefreshCw,
  ShieldCheck,
  Upload,
} from "lucide-react";
import type { ExtendedWorkspacePayload } from "@/types/domain";
import type { CsvValidationSummary } from "@/lib/extended/csv-enrollment";
import { formatUtcToIst } from "@/lib/time/ist";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/ToastProvider";

interface ExtendedWorkspaceViewProps {
  initialData: ExtendedWorkspacePayload;
}

type TabKey = "resources" | "questions" | "certificates" | "bulk_enroll" | "ops";

export function ExtendedWorkspaceView({ initialData }: ExtendedWorkspaceViewProps) {
  const { pushToast } = useToast();
  const [data, setData] = useState<ExtendedWorkspacePayload>(initialData);
  const [activeTab, setActiveTab] = useState<TabKey>("resources");

  // Add Resource Modal
  const [resOpen, setResOpen] = useState(false);
  const [resTitle, setResTitle] = useState("");
  const [resKind, setResKind] = useState<
    "lab_manual" | "notes" | "syllabus" | "video_link" | "reference"
  >("lab_manual");
  const [resSubjectId, setResSubjectId] = useState(initialData.subjects[0]?.id ?? "");
  const [resUrl, setResUrl] = useState("");
  const [resDesc, setResDesc] = useState("");
  const [savingRes, setSavingRes] = useState(false);

  // Add Question Modal
  const [qOpen, setQOpen] = useState(false);
  const [qSubjectId, setQSubjectId] = useState(initialData.subjects[0]?.id ?? "");
  const [qTopic, setQTopic] = useState("");
  const [qType, setQType] = useState<"mcq" | "viva" | "short_answer" | "coding">("viva");
  const [qDiff, setQDiff] = useState<"easy" | "medium" | "hard">("medium");
  const [qPrompt, setQPrompt] = useState("");
  const [qAnswer, setQAnswer] = useState("");
  const [qPractice, setQPractice] = useState(true);
  const [savingQ, setSavingQ] = useState(false);

  // Issue Certificate Modal
  const [certOpen, setCertOpen] = useState(false);
  const [certStudentId, setCertStudentId] = useState(initialData.students[0]?.id ?? "");
  const [certSubjectId, setCertSubjectId] = useState(initialData.subjects[0]?.id ?? "");
  const [certTitle, setCertTitle] = useState("C Programming & Data Structures Lab Excellence");
  const [savingCert, setSavingCert] = useState(false);

  // Bulk CSV Enrollment
  const [csvText, setCsvText] = useState(
    "email,full_name,register_number,batch_code\n"
  );
  const [preview, setPreview] = useState<
    (CsvValidationSummary & { errorReportCsv?: string }) | null
  >(null);
  const [runningCsv, setRunningCsv] = useState(false);

  const canAuthor = data.role !== "student";
  const isAdminOrHod = data.role === "hod" || data.role === "super_admin";

  const refreshData = useCallback(async () => {
    const res = await fetch("/api/extended", { cache: "no-store" });
    if (res.ok) {
      const body = (await res.json()) as ExtendedWorkspacePayload;
      setData(body);
    }
  }, []);

  const handleSaveResource = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingRes(true);
    try {
      const res = await fetch("/api/resources", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject_id: resSubjectId || null,
          title: resTitle,
          resource_kind: resKind,
          resource_url: resUrl,
          description: resDesc,
        }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error ?? "Failed to save resource");
      setResOpen(false);
      setResTitle("");
      setResUrl("");
      setResDesc("");
      pushToast({ title: "Resource added to library", tone: "success" });
      await refreshData();
    } catch (err) {
      pushToast({
        title: "Resource error",
        description: err instanceof Error ? err.message : undefined,
        tone: "error",
      });
    } finally {
      setSavingRes(false);
    }
  };

  const handleSaveQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingQ(true);
    try {
      const res = await fetch("/api/question-bank", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject_id: qSubjectId,
          topic: qTopic,
          question_type: qType,
          difficulty: qDiff,
          prompt: qPrompt,
          answer_key: qAnswer,
          is_practice_visible: qPractice,
        }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error ?? "Failed to add question");
      setQOpen(false);
      setQTopic("");
      setQPrompt("");
      setQAnswer("");
      pushToast({ title: "Question added to bank", tone: "success" });
      await refreshData();
    } catch (err) {
      pushToast({
        title: "Question save failed",
        description: err instanceof Error ? err.message : undefined,
        tone: "error",
      });
    } finally {
      setSavingQ(false);
    }
  };

  const handleIssueCert = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCert(true);
    try {
      const res = await fetch("/api/certificates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          student_id: certStudentId,
          subject_id: certSubjectId || null,
          title: certTitle,
        }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error ?? "Certificate issue failed");
      setCertOpen(false);
      pushToast({ title: "Verifiable certificate issued", tone: "success" });
      await refreshData();
    } catch (err) {
      pushToast({
        title: "Certificate failed",
        description: err instanceof Error ? err.message : undefined,
        tone: "error",
      });
    } finally {
      setSavingCert(false);
    }
  };

  const handleCsvAction = async (mode: "preview" | "commit") => {
    setRunningCsv(true);
    try {
      const res = await fetch(`/api/admin/bulk-enroll?mode=${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ csvText }),
      });
      const body = (await res.json()) as CsvValidationSummary & {
        error?: string;
        errorReportCsv?: string;
        enrolledCount?: number;
        failedCount?: number;
      };
      if (!res.ok) throw new Error(body.error ?? "CSV processing failed");

      if (mode === "preview") {
        setPreview(body);
        pushToast({
          title: `Validated ${body.totalRows} row(s): ${body.validCount} valid, ${body.invalidCount} errors`,
          tone: body.invalidCount > 0 ? "info" : "success",
        });
      } else {
        pushToast({
          title: `Bulk enrollment committed`,
          description: `Enrolled: ${body.enrolledCount ?? 0} · Failed: ${body.failedCount ?? 0}`,
          tone: "success",
        });
        await refreshData();
      }
    } catch (err) {
      pushToast({
        title: "Bulk CSV error",
        description: err instanceof Error ? err.message : undefined,
        tone: "error",
      });
    } finally {
      setRunningCsv(false);
    }
  };

  const downloadErrorCsv = () => {
    if (!preview?.errorReportCsv) return;
    const blob = new Blob([preview.errorReportCsv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "enrollment-errors.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <DashboardShell profile={data.profile}>
      <div className="animate-enter space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
              Academic Resources, Question Bank & Admin Tools
            </h1>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Curated study materials, reusable viva/MCQ bank, verifiable certificates, bulk CSV
              enrollment, and audit monitoring
            </p>
          </div>
          <button
            type="button"
            onClick={refreshData}
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap gap-2 border-b border-[var(--border-subtle)] pb-3 text-xs">
          {[
            { id: "resources", label: "Resource Library", icon: BookOpen },
            { id: "questions", label: "Question Bank", icon: HelpCircle },
            { id: "certificates", label: "Certificates", icon: Award },
            ...(isAdminOrHod
              ? [
                  { id: "bulk_enroll", label: "Bulk CSV Enrollment", icon: FileSpreadsheet },
                  { id: "ops", label: "Audit Logs & Monitoring", icon: ShieldCheck },
                ]
              : []),
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as TabKey)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 font-semibold ${
                  active
                    ? "bg-[var(--brand-blue)] text-white"
                    : "border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* 1. Resource Library */}
        {activeTab === "resources" && (
          <section className="space-y-4">
            {canAuthor && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setResOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--brand-blue)] px-4 py-2 text-xs font-semibold text-white"
                >
                  <Plus className="h-4 w-4" />
                  Add Resource
                </button>
              </div>
            )}
            {data.resources.length === 0 ? (
              <div className="saas-card rounded-2xl p-10 text-center text-xs text-[var(--text-secondary)]">
                No study resources published yet.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {data.resources.map((r) => (
                  <article key={r.id} className="saas-card rounded-2xl p-5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="rounded bg-[var(--bg-surface-elevated)] px-2 py-0.5 font-mono font-semibold text-[var(--brand-blue)]">
                        {r.subject_code}
                      </span>
                      <span className="capitalize text-[var(--text-secondary)]">
                        {r.resource_kind.replace("_", " ")}
                      </span>
                    </div>
                    <h2 className="mt-2 text-sm font-semibold text-[var(--text-primary)]">
                      {r.title}
                    </h2>
                    {r.description && (
                      <p className="mt-1 text-[var(--text-secondary)]">{r.description}</p>
                    )}
                    <a
                      href={r.resource_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-3 inline-flex items-center gap-1 font-semibold text-[var(--brand-teal)] hover:underline"
                    >
                      Open Resource <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {/* 2. Question Bank */}
        {activeTab === "questions" && (
          <section className="space-y-4">
            {canAuthor && (
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={data.subjects.length === 0}
                  onClick={() => setQOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--brand-blue)] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" />
                  Add Question
                </button>
              </div>
            )}
            {data.questionBank.length === 0 ? (
              <div className="saas-card rounded-2xl p-10 text-center text-xs text-[var(--text-secondary)]">
                No question bank entries available in your scope.
              </div>
            ) : (
              <div className="space-y-3">
                {data.questionBank.map((q) => (
                  <article key={q.id} className="saas-card rounded-2xl p-5 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-semibold text-[var(--brand-blue)]">
                        {q.subject_code}
                      </span>
                      <span className="rounded-full bg-[var(--bg-surface-elevated)] px-2 py-0.5 capitalize">
                        {q.question_type.replace("_", " ")} · {q.difficulty}
                      </span>
                      <span className="text-[var(--text-secondary)]">{q.topic}</span>
                    </div>
                    <p className="mt-2 text-sm font-medium text-[var(--text-primary)]">
                      {q.prompt}
                    </p>
                    {canAuthor && q.answer_key && (
                      <p className="mt-2 rounded-lg bg-[var(--bg-surface-elevated)] p-2.5 text-[var(--brand-teal)]">
                        Answer Key: {q.answer_key}
                      </p>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {/* 3. Completion Certificates */}
        {activeTab === "certificates" && (
          <section className="space-y-4">
            {canAuthor && (
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={data.students.length === 0}
                  onClick={() => setCertOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--brand-blue)] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
                >
                  <Award className="h-4 w-4" />
                  Issue Certificate
                </button>
              </div>
            )}
            {data.certificates.length === 0 ? (
              <div className="saas-card rounded-2xl p-10 text-center text-xs text-[var(--text-secondary)]">
                No completion certificates issued yet.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {data.certificates.map((c) => (
                  <article
                    key={c.id}
                    className="saas-card flex items-center justify-between gap-3 rounded-2xl p-5 text-xs"
                  >
                    <div>
                      <p className="font-mono text-[11px] font-semibold text-[var(--brand-teal)]">
                        {c.verification_code}
                      </p>
                      <h2 className="mt-1 text-sm font-semibold">{c.title}</h2>
                      <p className="mt-0.5 text-[var(--text-secondary)]">
                        {c.student_name} {c.register_number ? `(${c.register_number})` : ""}
                      </p>
                    </div>
                    <a
                      href={`/api/certificates/${c.id}/pdf`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-[var(--brand-blue)] px-3 py-2 font-semibold text-white"
                    >
                      <Download className="h-3.5 w-3.5" />
                      PDF
                    </a>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {/* 4. Bulk CSV Enrollment */}
        {activeTab === "bulk_enroll" && isAdminOrHod && (
          <section className="saas-card space-y-4 rounded-2xl p-6 text-xs">
            <div>
              <h2 className="text-base font-semibold">Bulk Student CSV Enrollment</h2>
              <p className="mt-1 text-[var(--text-secondary)]">
                Columns: <code>email,full_name,register_number,batch_code</code>. Always run
                Validation Preview before committing.
              </p>
            </div>
            <textarea
              aria-label="Bulk CSV input"
              rows={6}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] p-3 font-mono text-xs"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={runningCsv}
                onClick={() => handleCsvAction("preview")}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-4 py-2 font-semibold"
              >
                <Upload className="h-3.5 w-3.5" />
                Validate & Preview
              </button>
              <button
                type="button"
                disabled={runningCsv || !preview || preview.validCount === 0}
                onClick={() => handleCsvAction("commit")}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--brand-blue)] px-4 py-2 font-semibold text-white disabled:opacity-50"
              >
                Commit Valid Rows ({preview?.validCount ?? 0})
              </button>
              {preview && preview.invalidCount > 0 && (
                <button
                  type="button"
                  onClick={downloadErrorCsv}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 px-4 py-2 font-semibold text-[var(--brand-rose)]"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download Error Report ({preview.invalidCount})
                </button>
              )}
            </div>

            {preview && (
              <div className="overflow-x-auto rounded-xl border border-[var(--border-subtle)]">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="bg-[var(--bg-surface-elevated)] text-[11px] uppercase">
                    <tr>
                      <th className="px-3 py-2">Line</th>
                      <th className="px-3 py-2">Email</th>
                      <th className="px-3 py-2">Reg No</th>
                      <th className="px-3 py-2">Batch</th>
                      <th className="px-3 py-2">Validation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {preview.rows.map((r) => (
                      <tr key={r.lineNumber}>
                        <td className="px-3 py-2 font-mono">{r.lineNumber}</td>
                        <td className="px-3 py-2">{r.email}</td>
                        <td className="px-3 py-2 font-mono">{r.registerNumber}</td>
                        <td className="px-3 py-2 font-mono">{r.batchCode}</td>
                        <td
                          className={`px-3 py-2 font-semibold ${
                            r.valid ? "text-[var(--brand-teal)]" : "text-[var(--brand-rose)]"
                          }`}
                        >
                          {r.valid ? "Valid" : r.error}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* 5. Audit Logs & System Monitoring */}
        {activeTab === "ops" && isAdminOrHod && (
          <div className="space-y-6">
            <section className="saas-card rounded-2xl p-5">
              <h2 className="flex items-center gap-2 text-sm font-semibold">
                <Activity className="h-4 w-4 text-[var(--brand-teal)]" />
                System Readiness & Monitoring
              </h2>
              <div className="mt-3 grid grid-cols-2 gap-3 text-xs sm:grid-cols-5">
                {[
                  { label: "Supabase Auth/DB", ok: data.systemStatus.supabaseConfigured },
                  { label: "Service Role", ok: data.systemStatus.serviceRoleConfigured },
                  { label: "Sandbox Runner", ok: data.systemStatus.codeRunnerConfigured },
                  { label: "AI Assistant", ok: data.systemStatus.aiConfigured },
                  { label: "Email Relay", ok: data.systemStatus.emailConfigured },
                ].map((svc) => (
                  <div
                    key={svc.label}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] p-3"
                  >
                    <p className="font-semibold">{svc.label}</p>
                    <p
                      className={`mt-1 font-mono text-[11px] font-bold ${
                        svc.ok ? "text-[var(--brand-teal)]" : "text-[var(--brand-amber)]"
                      }`}
                    >
                      {svc.ok ? "CONFIGURED" : "ENV MISSING"}
                    </p>
                  </div>
                ))}
              </div>
            </section>

            <section className="saas-card overflow-hidden rounded-2xl">
              <div className="border-b border-[var(--border-subtle)] p-4">
                <h2 className="text-sm font-semibold">Immutable Security Audit Logs</h2>
              </div>
              {data.auditLogs.length === 0 ? (
                <p className="p-6 text-center text-xs text-[var(--text-secondary)]">
                  No audit events logged yet.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="bg-[var(--bg-surface-elevated)] text-[11px] uppercase">
                      <tr>
                        <th className="px-4 py-2.5">Actor</th>
                        <th className="px-4 py-2.5">Action</th>
                        <th className="px-4 py-2.5">Resource</th>
                        <th className="px-4 py-2.5">Timestamp (IST)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {data.auditLogs.map((log) => (
                        <tr key={log.id}>
                          <td className="px-4 py-2.5 font-semibold">
                            {log.actor_name} ({log.actor_role})
                          </td>
                          <td className="px-4 py-2.5 font-mono text-[var(--brand-blue)]">
                            {log.action}
                          </td>
                          <td className="px-4 py-2.5">{log.resource_type}</td>
                          <td className="px-4 py-2.5 font-mono text-[11px] text-[var(--text-secondary)]">
                            {formatUtcToIst(log.created_at)}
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
      </div>

      {/* Add Resource Modal */}
      <Modal open={resOpen} onClose={() => setResOpen(false)} title="Add Study Resource">
        <form onSubmit={handleSaveResource} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold">Title</label>
            <input
              type="text"
              required
              minLength={3}
              value={resTitle}
              onChange={(e) => setResTitle(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold">Type</label>
              <select
                value={resKind}
                onChange={(e) => setResKind(e.target.value as typeof resKind)}
                className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm"
              >
                <option value="lab_manual">Lab Manual</option>
                <option value="notes">Notes</option>
                <option value="syllabus">Syllabus</option>
                <option value="video_link">Video Link</option>
                <option value="reference">Reference</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold">Subject</label>
              <select
                value={resSubjectId}
                onChange={(e) => setResSubjectId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm"
              >
                <option value="">General</option>
                {data.subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} · {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block font-semibold">Resource URL (https://...)</label>
            <input
              type="url"
              required
              value={resUrl}
              onChange={(e) => setResUrl(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setResOpen(false)} className="rounded-xl border px-4 py-2 font-semibold">
              Cancel
            </button>
            <button type="submit" disabled={savingRes} className="rounded-xl bg-[var(--brand-blue)] px-4 py-2 font-semibold text-white">
              {savingRes ? "Saving..." : "Save Resource"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Add Question Modal */}
      <Modal open={qOpen} onClose={() => setQOpen(false)} title="Add Question Bank Entry">
        <form onSubmit={handleSaveQuestion} className="space-y-3 text-xs">
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block font-semibold">Subject</label>
              <select
                value={qSubjectId}
                onChange={(e) => setQSubjectId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-2 py-2"
              >
                {data.subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold">Type</label>
              <select
                value={qType}
                onChange={(e) => setQType(e.target.value as typeof qType)}
                className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-2 py-2"
              >
                <option value="viva">Viva</option>
                <option value="mcq">MCQ</option>
                <option value="short_answer">Short Answer</option>
                <option value="coding">Coding</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold">Difficulty</label>
              <select
                value={qDiff}
                onChange={(e) => setQDiff(e.target.value as typeof qDiff)}
                className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-2 py-2"
              >
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block font-semibold">Topic</label>
            <input
              type="text"
              required
              minLength={2}
              value={qTopic}
              onChange={(e) => setQTopic(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block font-semibold">Question Prompt</label>
            <textarea
              rows={3}
              required
              minLength={5}
              value={qPrompt}
              onChange={(e) => setQPrompt(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] p-2 text-sm"
            />
          </div>
          <div>
            <label className="block font-semibold">Answer Key (Faculty Only)</label>
            <input
              type="text"
              value={qAnswer}
              onChange={(e) => setQAnswer(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm"
            />
          </div>
          <label className="flex items-center gap-2 font-medium">
            <input
              type="checkbox"
              checked={qPractice}
              onChange={(e) => setQPractice(e.target.checked)}
            />
            Visible to students for practice (answer key stays hidden)
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setQOpen(false)} className="rounded-xl border px-4 py-2 font-semibold">
              Cancel
            </button>
            <button type="submit" disabled={savingQ} className="rounded-xl bg-[var(--brand-blue)] px-4 py-2 font-semibold text-white">
              {savingQ ? "Saving..." : "Save Question"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Issue Certificate Modal */}
      <Modal open={certOpen} onClose={() => setCertOpen(false)} title="Issue Completion Certificate">
        <form onSubmit={handleIssueCert} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold">Student</label>
            <select
              value={certStudentId}
              onChange={(e) => setCertStudentId(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm"
            >
              {data.students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.full_name} ({s.register_number ?? "No Reg"})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold">Subject</label>
            <select
              value={certSubjectId}
              onChange={(e) => setCertSubjectId(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm"
            >
              {data.subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} · {s.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold">Certificate Title</label>
            <input
              type="text"
              required
              minLength={5}
              value={certTitle}
              onChange={(e) => setCertTitle(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCertOpen(false)} className="rounded-xl border px-4 py-2 font-semibold">
              Cancel
            </button>
            <button type="submit" disabled={savingCert} className="rounded-xl bg-[var(--brand-blue)] px-4 py-2 font-semibold text-white">
              {savingCert ? "Issuing..." : "Issue Certificate"}
            </button>
          </div>
        </form>
      </Modal>
    </DashboardShell>
  );
}
