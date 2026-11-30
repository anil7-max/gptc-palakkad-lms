"use client";

import React, { useCallback, useState } from "react";
import {
  Bell,
  CheckCheck,
  Mail,
  Megaphone,
  Play,
  RefreshCw,
  Search,
  Sliders,
} from "lucide-react";
import type {
  NotificationCategory,
  NotificationItem,
  NotificationsWorkspacePayload,
} from "@/types/domain";
import { formatUtcToIst } from "@/lib/time/ist";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/ToastProvider";

interface NotificationsWorkspaceViewProps {
  initialData: NotificationsWorkspacePayload;
}

const CATEGORY_LABELS: Record<NotificationCategory, string> = {
  assignments: "Assignments",
  quizzes: "Quizzes",
  deadlines: "Deadlines",
  exams: "Exams",
  record_evaluation: "Record Evaluation",
  announcements: "Announcements",
};

export function NotificationsWorkspaceView({
  initialData,
}: NotificationsWorkspaceViewProps) {
  const { pushToast } = useToast();
  const [data, setData] = useState<NotificationsWorkspacePayload>(initialData);
  const [notifications, setNotifications] = useState<NotificationItem[]>(
    initialData.notifications
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [readFilter, setReadFilter] = useState<"all" | "unread" | "read">("all");
  const [loadingList, setLoadingList] = useState(false);

  // Announcement Modal
  const [announceOpen, setAnnounceOpen] = useState(false);
  const [annTitle, setAnnTitle] = useState("");
  const [annMessage, setAnnMessage] = useState("");
  const [annBatchId, setAnnBatchId] = useState(initialData.batches[0]?.id ?? "");
  const [annEmail, setAnnEmail] = useState(true);
  const [sendingAnn, setSendingAnn] = useState(false);

  const [processingQueue, setProcessingQueue] = useState(false);

  const canAnnounce =
    data.role === "teacher" || data.role === "hod" || data.role === "super_admin";
  const canProcessEmails = data.role === "hod" || data.role === "super_admin";

  const fetchFilteredNotifications = useCallback(
    async (qVal = searchQuery, catVal = categoryFilter, stVal = readFilter) => {
      setLoadingList(true);
      try {
        const params = new URLSearchParams();
        if (qVal.trim()) params.set("q", qVal.trim());
        if (catVal !== "all") params.set("category", catVal);
        if (stVal !== "all") params.set("status", stVal);

        const res = await fetch(`/api/notifications?${params.toString()}`, {
          cache: "no-store",
        });
        const body = (await res.json()) as {
          notifications?: NotificationItem[];
          error?: string;
        };
        if (!res.ok) throw new Error(body.error ?? "Failed to search notifications");
        setNotifications(body.notifications ?? []);
      } catch (err) {
        pushToast({
          title: "Search failed",
          description: err instanceof Error ? err.message : undefined,
          tone: "error",
        });
      } finally {
        setLoadingList(false);
      }
    },
    [searchQuery, categoryFilter, readFilter, pushToast]
  );

  const markRead = async (id: string) => {
    const res = await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "mark_one", id }),
    });
    if (res.ok) {
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, is_read: true } : n))
      );
    }
  };

  const markAllRead = async () => {
    const res = await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "mark_all" }),
    });
    if (res.ok) {
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
      pushToast({ title: "All notifications marked as read", tone: "success" });
    }
  };

  const togglePreference = async (
    category: NotificationCategory,
    channel: "in_app_enabled" | "email_enabled",
    nextVal: boolean
  ) => {
    const current = data.preferences.find((p) => p.category === category);
    if (!current) return;
    const updated = { ...current, [channel]: nextVal };

    setData((prev) => ({
      ...prev,
      preferences: prev.preferences.map((p) =>
        p.category === category ? updated : p
      ),
    }));

    const res = await fetch("/api/notifications/preferences", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updated),
    });
    if (!res.ok) {
      pushToast({ title: "Could not save preference", tone: "error" });
    } else {
      pushToast({
        title: `${CATEGORY_LABELS[category]} preference saved`,
        tone: "success",
      });
    }
  };

  const handleBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    setSendingAnn(true);
    try {
      const res = await fetch("/api/notifications/announce", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: annTitle,
          message: annMessage,
          batch_id: annBatchId || null,
          send_email: annEmail,
        }),
      });
      const body = (await res.json()) as {
        error?: string;
        notifiedCount?: number;
        queuedEmails?: number;
      };
      if (!res.ok) throw new Error(body.error ?? "Announcement failed");
      setAnnounceOpen(false);
      setAnnTitle("");
      setAnnMessage("");
      pushToast({
        title: "Announcement sent",
        description: `In-app: ${body.notifiedCount ?? 0} · Queued emails: ${body.queuedEmails ?? 0}`,
        tone: "success",
      });
      await fetchFilteredNotifications();
    } catch (err) {
      pushToast({
        title: "Broadcast failed",
        description: err instanceof Error ? err.message : undefined,
        tone: "error",
      });
    } finally {
      setSendingAnn(false);
    }
  };

  const handleProcessEmailQueue = async () => {
    setProcessingQueue(true);
    try {
      const res = await fetch("/api/notifications/process-emails", {
        method: "POST",
      });
      const body = (await res.json()) as {
        error?: string;
        processed?: number;
        sent?: number;
        retried?: number;
      };
      if (!res.ok) throw new Error(body.error ?? "Email queue run failed");
      pushToast({
        title: "Email queue processed",
        description: `Sent: ${body.sent ?? 0}, Retried: ${body.retried ?? 0}`,
        tone: "success",
      });
    } catch (err) {
      pushToast({
        title: "Queue error",
        description: err instanceof Error ? err.message : undefined,
        tone: "error",
      });
    } finally {
      setProcessingQueue(false);
    }
  };

  return (
    <DashboardShell profile={data.profile}>
      <div className="animate-enter space-y-6">
        {/* Header */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                Notifications & Preferences
              </h1>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  data.emailConfigured
                    ? "bg-teal-500/15 text-[var(--brand-teal)]"
                    : "bg-amber-500/15 text-[var(--brand-amber)]"
                }`}
              >
                <Mail className="h-3 w-3" />
                {data.emailConfigured ? "Email Relay Ready" : "RESEND_API_KEY Optional"}
              </span>
            </div>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Searchable notification history, per-category channel preferences, and email retry queue
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={markAllRead}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold"
            >
              <CheckCheck className="h-3.5 w-3.5 text-[var(--brand-teal)]" />
              Mark All Read
            </button>
            {canProcessEmails && (
              <button
                type="button"
                disabled={processingQueue}
                onClick={handleProcessEmailQueue}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--brand-teal)] disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5" />
                {processingQueue ? "Processing..." : "Process Email Queue"}
              </button>
            )}
            {canAnnounce && (
              <button
                type="button"
                onClick={() => setAnnounceOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--brand-blue)] px-4 py-2 text-xs font-semibold text-white"
              >
                <Megaphone className="h-3.5 w-3.5" />
                Send Announcement
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Searchable History */}
          <section className="saas-card rounded-2xl p-5 lg:col-span-8">
            <div className="flex flex-col gap-3 border-b border-[var(--border-subtle)] pb-4 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--text-secondary)]" />
                <input
                  type="search"
                  aria-label="Search notification history"
                  placeholder="Search notifications by title or message..."
                  value={searchQuery}
                  onChange={(e) => {
                    const nextQ = e.target.value;
                    setSearchQuery(nextQ);
                    void fetchFilteredNotifications(nextQ, categoryFilter, readFilter);
                  }}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] py-2 pl-9 pr-3 text-xs"
                />
              </div>

              <select
                aria-label="Filter by category"
                value={categoryFilter}
                onChange={(e) => {
                  const nextCat = e.target.value;
                  setCategoryFilter(nextCat);
                  void fetchFilteredNotifications(searchQuery, nextCat, readFilter);
                }}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-xs"
              >
                <option value="all">All Categories</option>
                {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by read status"
                value={readFilter}
                onChange={(e) => {
                  const nextSt = e.target.value as "all" | "unread" | "read";
                  setReadFilter(nextSt);
                  void fetchFilteredNotifications(searchQuery, categoryFilter, nextSt);
                }}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-xs"
              >
                <option value="all">All</option>
                <option value="unread">Unread</option>
                <option value="read">Read</option>
              </select>

              <button
                type="button"
                aria-label="Refresh notification list"
                onClick={() => fetchFilteredNotifications()}
                className="rounded-xl border border-[var(--border-subtle)] p-2 text-[var(--text-secondary)]"
              >
                <RefreshCw className="h-4 w-4" />
              </button>
            </div>

            {loadingList ? (
              <p className="py-10 text-center text-xs text-[var(--text-secondary)]">
                Searching notifications...
              </p>
            ) : notifications.length === 0 ? (
              <div className="py-10 text-center">
                <Bell className="mx-auto h-8 w-8 text-[var(--text-secondary)] opacity-60" />
                <p className="mt-2 text-sm font-semibold">No notifications found</p>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  Adjust filters or wait for deadline, quiz, or evaluation updates.
                </p>
              </div>
            ) : (
              <ul className="mt-4 space-y-2.5">
                {notifications.map((n) => (
                  <li
                    key={n.id}
                    className={`rounded-xl border p-3.5 text-xs ${
                      n.is_read
                        ? "border-[var(--border-subtle)] opacity-80"
                        : "border-blue-500/30 bg-[var(--bg-surface-elevated)]"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="rounded bg-[var(--border-subtle)] px-2 py-0.5 text-[10px] font-semibold uppercase">
                          {CATEGORY_LABELS[n.category]}
                        </span>
                        <p className="mt-1.5 text-sm font-semibold text-[var(--text-primary)]">
                          {n.title}
                        </p>
                      </div>
                      {!n.is_read && (
                        <button
                          type="button"
                          onClick={() => markRead(n.id)}
                          className="shrink-0 font-semibold text-[var(--brand-blue)] hover:underline"
                        >
                          Mark read
                        </button>
                      )}
                    </div>
                    <p className="mt-1 text-[var(--text-secondary)]">{n.message}</p>
                    <p className="mt-1.5 font-mono text-[11px] text-[var(--text-secondary)]">
                      {formatUtcToIst(n.created_at)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Preferences Panel */}
          <aside className="saas-card rounded-2xl p-5 lg:col-span-4">
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              <Sliders className="h-4 w-4 text-[var(--brand-teal)]" />
              Channel Preferences
            </h2>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Control in-app and email alerts per category.
            </p>

            <div className="mt-4 space-y-3">
              {data.preferences.map((pref) => (
                <div
                  key={pref.category}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] p-3 text-xs"
                >
                  <p className="font-semibold text-[var(--text-primary)]">
                    {CATEGORY_LABELS[pref.category]}
                  </p>
                  <div className="mt-2 flex items-center gap-4">
                    <label className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={pref.in_app_enabled}
                        onChange={(e) =>
                          togglePreference(pref.category, "in_app_enabled", e.target.checked)
                        }
                      />
                      In-App
                    </label>
                    <label className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={pref.email_enabled}
                        onChange={(e) =>
                          togglePreference(pref.category, "email_enabled", e.target.checked)
                        }
                      />
                      Email
                    </label>
                  </div>
                </div>
              ))}
            </div>
          </aside>
        </div>
      </div>

      {/* Announcement Modal */}
      {canAnnounce && (
        <Modal
          open={announceOpen}
          onClose={() => setAnnounceOpen(false)}
          title="Broadcast Announcement"
          description="Respects each recipient's in-app and email preferences."
        >
          <form onSubmit={handleBroadcast} className="space-y-3 text-xs">
            <div>
              <label className="block font-semibold">Target Audience</label>
              <select
                value={annBatchId}
                onChange={(e) => setAnnBatchId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm"
              >
                {data.role !== "teacher" && (
                  <option value="">
                    {data.role === "hod" ? "Entire Department" : "All Active Users"}
                  </option>
                )}
                {data.batches.map((b) => (
                  <option key={b.id} value={b.id}>
                    Batch: {b.code} ({b.name})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold">Title</label>
              <input
                type="text"
                required
                minLength={3}
                value={annTitle}
                onChange={(e) => setAnnTitle(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block font-semibold">Message</label>
              <textarea
                rows={3}
                required
                minLength={5}
                value={annMessage}
                onChange={(e) => setAnnMessage(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] p-2 text-sm"
              />
            </div>
            <label className="flex items-center gap-2 font-medium">
              <input
                type="checkbox"
                checked={annEmail}
                onChange={(e) => setAnnEmail(e.target.checked)}
              />
              Also queue email delivery (with automatic retry on failure)
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAnnounceOpen(false)}
                className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={sendingAnn}
                className="rounded-xl bg-[var(--brand-blue)] px-4 py-2 font-semibold text-white"
              >
                {sendingAnn ? "Sending..." : "Send"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </DashboardShell>
  );
}
