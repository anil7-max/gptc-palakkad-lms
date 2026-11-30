"use client";

import React, { useCallback, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileText,
  History,
  Lock,
  RefreshCw,
  Search,
  Upload,
} from "lucide-react";
import type {
  AcademicDocumentRecord,
  RecordsWorkspacePayload,
} from "@/types/domain";
import { formatUtcToIst } from "@/lib/time/ist";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { Modal } from "@/components/ui/Modal";
import { DashboardSkeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/ToastProvider";

interface RecordsWorkspaceViewProps {
  initialData: RecordsWorkspacePayload;
}

const STATUS_BADGE: Record<
  AcademicDocumentRecord["review_status"],
  { label: string; className: string }
> = {
  pending_review: {
    label: "Pending Review",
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

export function RecordsWorkspaceView({ initialData }: RecordsWorkspaceViewProps) {
  const { pushToast } = useToast();
  const [data, setData] = useState<RecordsWorkspacePayload>(initialData);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  // Upload Modal (New or Re-upload Version)
  const [uploadOpen, setUploadOpen] = useState(false);
  const [targetDocId, setTargetDocId] = useState<string | null>(null);
  const [allocId, setAllocId] = useState(initialData.allocations[0]?.id ?? "");
  const [recordType, setRecordType] = useState<
    "lab_record" | "assignment_pdf" | "certificate" | "project_report"
  >("lab_record");
  const [title, setTitle] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  // Version History Modal
  const [historyDoc, setHistoryDoc] = useState<AcademicDocumentRecord | null>(null);

  // Faculty Review Modal
  const [reviewDoc, setReviewDoc] = useState<AcademicDocumentRecord | null>(null);
  const [reviewDecision, setReviewDecision] = useState<
    "approved" | "rejected" | "resubmission_required"
  >("approved");
  const [reviewFeedback, setReviewFeedback] = useState("");
  const [savingReview, setSavingReview] = useState(false);

  const canReview =
    data.role === "teacher" || data.role === "hod" || data.role === "super_admin";

  const refreshRecords = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/records", { cache: "no-store" });
      const body = (await res.json()) as RecordsWorkspacePayload & { error?: string };
      if (!res.ok) throw new Error(body.error ?? "Failed to sync records");
      setData(body);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to load records";
      setError(msg);
      pushToast({ title: "Sync failed", description: msg, tone: "error" });
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      pushToast({ title: "Select a PDF, PNG, or JPEG file", tone: "error" });
      return;
    }

    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", selectedFile);
      fd.append("allocation_id", allocId);
      fd.append("record_type", recordType);
      fd.append("title", title);
      if (targetDocId) fd.append("document_id", targetDocId);

      const res = await fetch("/api/records/upload", {
        method: "POST",
        body: fd,
      });
      const body = (await res.json()) as { error?: string; version?: number };
      if (!res.ok) throw new Error(body.error ?? "Upload failed");

      setUploadOpen(false);
      setTargetDocId(null);
      setTitle("");
      setSelectedFile(null);
      pushToast({
        title: `Uploaded safely (v${body.version ?? 1})`,
        description: "Magic-byte verified and stored in private bucket.",
        tone: "success",
      });
      await refreshRecords();
    } catch (err) {
      pushToast({
        title: "Upload blocked",
        description: err instanceof Error ? err.message : undefined,
        tone: "error",
      });
    } finally {
      setUploading(false);
    }
  };

  const handleSignedDownload = async (docId: string, versionId?: string) => {
    try {
      const query = versionId ? `?versionId=${encodeURIComponent(versionId)}` : "";
      const res = await fetch(`/api/records/${docId}/download${query}`, {
        cache: "no-store",
      });
      const body = (await res.json()) as {
        error?: string;
        signedUrl?: string;
        expiresInSeconds?: number;
      };
      if (!res.ok || !body.signedUrl) {
        throw new Error(body.error ?? "Failed to issue signed download link");
      }
      window.open(body.signedUrl, "_blank", "noopener,noreferrer");
      pushToast({
        title: "Signed URL issued",
        description: `Link expires in ${body.expiresInSeconds ?? 60}s.`,
        tone: "info",
      });
    } catch (err) {
      pushToast({
        title: "Download unauthorized",
        description: err instanceof Error ? err.message : undefined,
        tone: "error",
      });
    }
  };

  const handleSaveReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewDoc) return;
    setSavingReview(true);
    try {
      const res = await fetch("/api/records/review", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          document_id: reviewDoc.id,
          review_status: reviewDecision,
          teacher_feedback: reviewFeedback,
        }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error ?? "Review failed");

      setReviewDoc(null);
      setReviewFeedback("");
      pushToast({ title: "Document evaluation saved", tone: "success" });
      await refreshRecords();
    } catch (err) {
      pushToast({
        title: "Evaluation failed",
        description: err instanceof Error ? err.message : undefined,
        tone: "error",
      });
    } finally {
      setSavingReview(false);
    }
  };

  const filteredDocs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return data.documents.filter((doc) => {
      if (statusFilter !== "all" && doc.review_status !== statusFilter) return false;
      if (
        q &&
        !doc.title.toLowerCase().includes(q) &&
        !doc.student_name.toLowerCase().includes(q) &&
        !doc.subject_code.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [data.documents, searchQuery, statusFilter]);

  return (
    <DashboardShell profile={data.profile}>
      {loading ? (
        <DashboardSkeleton />
      ) : error ? (
        <div role="alert" className="saas-card rounded-2xl p-10 text-center">
          <AlertTriangle className="mx-auto h-10 w-10 text-[var(--brand-rose)]" />
          <h2 className="mt-3 text-lg font-semibold">Failed to load Academic Records</h2>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">{error}</p>
          <button
            type="button"
            onClick={refreshRecords}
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
                  Academic Records & Private Storage
                </h1>
                <span className="inline-flex items-center gap-1 rounded-full bg-teal-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-[var(--brand-teal)]">
                  <Lock className="h-3 w-3" />
                  Private Bucket · 60s Signed URLs
                </span>
              </div>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Magic-byte verified PDF/PNG/JPEG uploads (max 10 MB) with immutable version history
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={refreshRecords}
                className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Refresh
              </button>
              {data.role === "student" && (
                <button
                  type="button"
                  disabled={data.allocations.length === 0}
                  onClick={() => {
                    setTargetDocId(null);
                    setTitle("");
                    setSelectedFile(null);
                    setUploadOpen(true);
                  }}
                  className="inline-flex items-center gap-2 rounded-xl bg-[var(--brand-blue)] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
                >
                  <Upload className="h-4 w-4" />
                  Upload Record
                </button>
              )}
            </div>
          </div>

          {/* Filters */}
          <div className="saas-card flex flex-col gap-3 rounded-2xl p-4 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--text-secondary)]" />
              <input
                type="search"
                placeholder="Search record title, subject, or student..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] py-2 pl-9 pr-3 text-xs"
              />
            </div>
            <select
              aria-label="Filter by review status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-xs font-medium"
            >
              <option value="all">All Review Statuses</option>
              <option value="pending_review">Pending Review</option>
              <option value="approved">Approved</option>
              <option value="resubmission_required">Resubmission Required</option>
              <option value="rejected">Rejected</option>
            </select>
          </div>

          {/* Documents List */}
          {filteredDocs.length === 0 ? (
            <div className="saas-card rounded-2xl p-10 text-center">
              <FileText className="mx-auto h-9 w-9 text-[var(--text-secondary)] opacity-60" />
              <p className="mt-3 text-sm font-semibold">No academic documents uploaded yet</p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Students can upload verified PDF lab records, assignments, and certificates here.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredDocs.map((doc) => {
                const badge = STATUS_BADGE[doc.review_status];
                const canReupload =
                  data.role === "student" &&
                  doc.student_id === data.profile.id &&
                  doc.review_status !== "approved";

                return (
                  <article
                    key={doc.id}
                    className="saas-card flex flex-col justify-between gap-4 rounded-2xl p-5 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded bg-[var(--bg-surface-elevated)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--brand-blue)]">
                          {doc.subject_code} · v{doc.current_version}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                        <span className="text-[11px] capitalize text-[var(--text-secondary)]">
                          {doc.record_type.replace("_", " ")}
                        </span>
                      </div>
                      <h2 className="text-base font-semibold text-[var(--text-primary)]">
                        {doc.title}
                      </h2>
                      <p className="text-xs text-[var(--text-secondary)]">
                        {doc.student_name} ({doc.register_number ?? doc.batch_code}) · Updated{" "}
                        {formatUtcToIst(doc.updated_at)}
                      </p>
                      {doc.teacher_feedback && (
                        <p className="rounded-lg bg-[var(--bg-surface-elevated)] px-3 py-1.5 text-xs text-[var(--text-primary)]">
                          Faculty Feedback: {doc.teacher_feedback}
                        </p>
                      )}
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setHistoryDoc(doc)}
                        className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      >
                        <History className="h-3.5 w-3.5" />
                        Versions ({doc.versions.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSignedDownload(doc.id)}
                        className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-xs font-semibold text-[var(--brand-blue)]"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download
                      </button>
                      {canReupload && (
                        <button
                          type="button"
                          onClick={() => {
                            setTargetDocId(doc.id);
                            setAllocId(doc.allocation_id);
                            setRecordType(doc.record_type);
                            setTitle(doc.title);
                            setSelectedFile(null);
                            setUploadOpen(true);
                          }}
                          className="inline-flex items-center gap-1 rounded-xl bg-[var(--brand-teal-fill)] px-3 py-2 text-xs font-semibold text-white"
                        >
                          <Upload className="h-3.5 w-3.5" />
                          New Version
                        </button>
                      )}
                      {canReview && doc.review_status !== "approved" && (
                        <button
                          type="button"
                          onClick={() => {
                            setReviewDoc(doc);
                            setReviewDecision("approved");
                            setReviewFeedback(doc.teacher_feedback ?? "");
                          }}
                          className="inline-flex items-center gap-1 rounded-xl bg-[var(--brand-blue)] px-3.5 py-2 text-xs font-semibold text-white"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Evaluate
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Upload / New Version Modal */}
      <Modal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        title={targetDocId ? `Upload New Version — ${title}` : "Upload Academic Document"}
        description="Allowed: PDF, PNG, JPEG (max 10 MB). Verified via magic bytes."
      >
        <form onSubmit={handleUpload} className="space-y-3 text-xs">
          {!targetDocId && (
            <>
              <div>
                <label className="block font-semibold">Subject Allocation</label>
                <select
                  value={allocId}
                  onChange={(e) => setAllocId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm"
                >
                  {data.allocations.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.subject_code} · {a.subject_name} ({a.batch_code})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold">Record Type</label>
                <select
                  value={recordType}
                  onChange={(e) => setRecordType(e.target.value as typeof recordType)}
                  className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm"
                >
                  <option value="lab_record">Lab Record</option>
                  <option value="assignment_pdf">Assignment PDF</option>
                  <option value="certificate">Certificate</option>
                  <option value="project_report">Project Report</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold">Document Title</label>
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={200}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm"
                />
              </div>
            </>
          )}
          <div>
            <label className="block font-semibold">File (PDF, PNG, JPEG)</label>
            <input
              type="file"
              required
              accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
              onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
              className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] p-2 text-xs"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setUploadOpen(false)}
              className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={uploading}
              className="rounded-xl bg-[var(--brand-blue)] px-4 py-2 font-semibold text-white"
            >
              {uploading ? "Validating & Uploading..." : "Upload Securely"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Version History Modal */}
      <Modal
        open={Boolean(historyDoc)}
        onClose={() => setHistoryDoc(null)}
        title="Document Version History"
        description={historyDoc?.title}
      >
        {historyDoc && (
          <ul className="max-h-80 space-y-2.5 overflow-y-auto text-xs">
            {historyDoc.versions.map((ver) => (
              <li
                key={ver.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] p-3"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-[var(--text-primary)]">
                    v{ver.version_number} · {ver.original_filename}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                    {(ver.byte_size / 1024).toFixed(1)} KB · {ver.scan_status} ·{" "}
                    {formatUtcToIst(ver.uploaded_at)}
                  </p>
                  <p className="mt-0.5 truncate font-mono text-[10px] text-[var(--text-secondary)]">
                    SHA-256: {ver.sha256_hash.slice(0, 16)}...
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleSignedDownload(historyDoc.id, ver.id)}
                  className="shrink-0 rounded-lg bg-[var(--brand-blue)] px-2.5 py-1.5 text-[11px] font-semibold text-white"
                >
                  Download
                </button>
              </li>
            ))}
          </ul>
        )}
      </Modal>

      {/* Faculty Review Modal */}
      <Modal
        open={Boolean(reviewDoc)}
        onClose={() => setReviewDoc(null)}
        title={`Evaluate Record — ${reviewDoc?.student_name ?? ""}`}
        description={reviewDoc?.title}
      >
        <form onSubmit={handleSaveReview} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold">Decision</label>
            <select
              value={reviewDecision}
              onChange={(e) => setReviewDecision(e.target.value as typeof reviewDecision)}
              className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm"
            >
              <option value="approved">Approve</option>
              <option value="resubmission_required">Require Resubmission</option>
              <option value="rejected">Reject</option>
            </select>
          </div>
          <div>
            <label className="block font-semibold">Faculty Remarks</label>
            <textarea
              rows={3}
              required={reviewDecision !== "approved"}
              value={reviewFeedback}
              onChange={(e) => setReviewFeedback(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] p-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setReviewDoc(null)}
              className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingReview}
              className="rounded-xl bg-[var(--brand-blue)] px-4 py-2 font-semibold text-white"
            >
              {savingReview ? "Saving..." : "Save Decision"}
            </button>
          </div>
        </form>
      </Modal>
    </DashboardShell>
  );
}
