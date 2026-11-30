"use client";

import React, { useCallback, useState } from "react";
import {
  Bot,
  MessageSquarePlus,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import type { AiWorkspacePayload } from "@/types/domain";
import { formatUtcToIst } from "@/lib/time/ist";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { AnimatedProgressBar } from "@/components/ui/AnimatedProgressBar";
import { useToast } from "@/components/ui/ToastProvider";

interface AiAssistantViewProps {
  initialData: AiWorkspacePayload;
}

export function AiAssistantView({ initialData }: AiAssistantViewProps) {
  const { pushToast } = useToast();
  const [data, setData] = useState<AiWorkspacePayload>(initialData);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(
    initialData.sessions[0]?.id ?? null
  );
  const [messages, setMessages] = useState(initialData.activeMessages);

  const [topic, setTopic] = useState<
    "c" | "python" | "java" | "data_structures" | "algorithms"
  >(initialData.sessions[0]?.topic ?? "c");
  const [mode, setMode] = useState<
    "hint" | "concept" | "compiler_error" | "practice" | "learning_path"
  >(initialData.sessions[0]?.mode ?? "hint");
  const [hintLevel, setHintLevel] = useState<1 | 2 | 3>(
    initialData.sessions[0]?.hint_level ?? 1
  );
  const [linkedTaskValue, setLinkedTaskValue] = useState<string>("");
  const [prompt, setPrompt] = useState("");
  const [sending, setSending] = useState(false);

  const refreshWorkspace = useCallback(async () => {
    try {
      const res = await fetch("/api/ai", { cache: "no-store" });
      if (!res.ok) return;
      const body = (await res.json()) as AiWorkspacePayload;
      setData(body);
    } catch {
      // ignore background sync errors
    }
  }, []);

  const loadSession = async (sessionId: string) => {
    setActiveSessionId(sessionId);
    const meta = data.sessions.find((s) => s.id === sessionId);
    if (meta) {
      setTopic(meta.topic);
      setMode(meta.mode);
      setHintLevel(meta.hint_level);
    }
    try {
      const res = await fetch(`/api/ai/sessions/${sessionId}`, { cache: "no-store" });
      const body = (await res.json()) as {
        messages?: AiWorkspacePayload["activeMessages"];
        error?: string;
      };
      if (!res.ok) throw new Error(body.error ?? "Failed to load session");
      setMessages(body.messages ?? []);
    } catch (err) {
      pushToast({
        title: "Could not load conversation",
        description: err instanceof Error ? err.message : undefined,
        tone: "error",
      });
    }
  };

  const startNewSession = () => {
    setActiveSessionId(null);
    setMessages([]);
    setHintLevel(1);
  };

  const handleSendPrompt = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = prompt.trim();
    if (trimmed.length < 3) return;
    setSending(true);

    const [linkKind, linkId] = linkedTaskValue ? linkedTaskValue.split(":") : [null, null];

    try {
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          session_id: activeSessionId,
          topic,
          mode,
          hint_level: hintLevel,
          linked_lab_program_id: linkKind === "lab" ? linkId : null,
          linked_assignment_id: linkKind === "asg" ? linkId : null,
          prompt: trimmed,
        }),
      });
      const body = (await res.json()) as {
        error?: string;
        sessionId?: string;
        reply?: string;
        wasRedacted?: boolean;
        tokensUsedToday?: number;
      };
      if (!res.ok) {
        throw new Error(body.error ?? "AI request failed");
      }

      const nowIso = new Date().toISOString();
      setPrompt("");
      if (body.sessionId) setActiveSessionId(body.sessionId);

      setMessages((prev) => [
        ...prev,
        {
          id: `u-${Date.now()}`,
          session_id: body.sessionId ?? "temp",
          role: "user",
          content: trimmed,
          hint_level: hintLevel,
          was_redacted: false,
          created_at: nowIso,
        },
        {
          id: `a-${Date.now()}`,
          session_id: body.sessionId ?? "temp",
          role: "assistant",
          content: body.reply ?? "",
          hint_level: hintLevel,
          was_redacted: Boolean(body.wasRedacted),
          created_at: nowIso,
        },
      ]);

      if (body.wasRedacted) {
        pushToast({
          title: "Academic Integrity Guard applied",
          description: "Full graded solution withheld; progressive guidance shown instead.",
          tone: "info",
        });
      }
      await refreshWorkspace();
    } catch (err) {
      pushToast({
        title: "AI Assistant",
        description: err instanceof Error ? err.message : "Failed to send prompt",
        tone: "error",
      });
    } finally {
      setSending(false);
    }
  };

  const budgetPct = Math.min(
    100,
    Math.round((data.tokensUsedToday / Math.max(1, data.dailyTokenBudget)) * 100)
  );

  return (
    <DashboardShell profile={data.profile}>
      <div className="animate-enter space-y-6">
        {/* Header */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                AI Pedagogical Lab Assistant
              </h1>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  data.aiConfigured
                    ? "bg-teal-500/15 text-[var(--brand-teal)]"
                    : "bg-amber-500/15 text-[var(--brand-amber)]"
                }`}
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                {data.aiConfigured ? "Server AI Ready" : "GEMINI_API_KEY Required"}
              </span>
            </div>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Concept → Approach → Pseudocode scaffolding for C, Python, Java, Data Structures &
              Algorithms. Full graded solutions are blocked.
            </p>
          </div>

          <div className="saas-card w-full rounded-xl p-3 sm:w-64">
            <div className="flex justify-between text-[11px] font-semibold">
              <span>Daily Token Budget</span>
              <span className="font-mono">
                {data.tokensUsedToday.toLocaleString("en-IN")} /{" "}
                {data.dailyTokenBudget.toLocaleString("en-IN")}
              </span>
            </div>
            <div className="mt-1.5">
              <AnimatedProgressBar
                percentage={budgetPct}
                label="Daily AI token budget"
                tone={budgetPct >= 85 ? "amber" : "teal"}
              />
            </div>
          </div>
        </div>

        {/* Main Workspace */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Sessions Sidebar */}
          <aside className="saas-card rounded-2xl p-4 lg:col-span-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Learning Sessions</h2>
              <button
                type="button"
                onClick={startNewSession}
                className="inline-flex items-center gap-1 rounded-lg bg-[var(--brand-blue)] px-2.5 py-1 text-[11px] font-semibold text-white"
              >
                <MessageSquarePlus className="h-3.5 w-3.5" />
                New
              </button>
            </div>

            {data.sessions.length === 0 ? (
              <p className="mt-6 text-center text-xs text-[var(--text-secondary)]">
                No previous AI sessions yet. Ask a question to start learning.
              </p>
            ) : (
              <ul className="mt-3 space-y-2">
                {data.sessions.map((sess) => (
                  <li key={sess.id}>
                    <button
                      type="button"
                      onClick={() => loadSession(sess.id)}
                      className={`w-full rounded-xl border p-3 text-left text-xs ${
                        activeSessionId === sess.id
                          ? "border-[var(--brand-blue)] bg-[var(--bg-surface-elevated)]"
                          : "border-[var(--border-subtle)] hover:bg-[var(--bg-surface-elevated)]/60"
                      }`}
                    >
                      <p className="truncate font-semibold text-[var(--text-primary)]">
                        {sess.title}
                      </p>
                      <p className="mt-1 text-[11px] uppercase text-[var(--text-secondary)]">
                        {sess.topic.replace("_", " ")} · {sess.mode.replace("_", " ")} · L
                        {sess.hint_level}
                      </p>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </aside>

          {/* Chat & Guardrail Controls */}
          <section className="saas-card flex flex-col rounded-2xl p-5 lg:col-span-8">
            {/* Pedagogical Controls */}
            <div className="grid grid-cols-1 gap-3 border-b border-[var(--border-subtle)] pb-4 sm:grid-cols-4">
              <div>
                <label htmlFor="ai-topic" className="block text-[11px] font-semibold">
                  Topic
                </label>
                <select
                  id="ai-topic"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value as typeof topic)}
                  className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-2.5 py-1.5 text-xs"
                >
                  <option value="c">C Programming</option>
                  <option value="python">Python</option>
                  <option value="java">Java</option>
                  <option value="data_structures">Data Structures</option>
                  <option value="algorithms">Algorithms</option>
                </select>
              </div>

              <div>
                <label htmlFor="ai-mode" className="block text-[11px] font-semibold">
                  Mode
                </label>
                <select
                  id="ai-mode"
                  value={mode}
                  onChange={(e) => setMode(e.target.value as typeof mode)}
                  className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-2.5 py-1.5 text-xs"
                >
                  <option value="hint">Progressive Hints</option>
                  <option value="concept">Concept Explanation</option>
                  <option value="compiler_error">Compiler Error Help</option>
                  <option value="practice">Practice Questions</option>
                  <option value="learning_path">Learning Path</option>
                </select>
              </div>

              <div>
                <label htmlFor="ai-hint-level" className="block text-[11px] font-semibold">
                  Hint Scaffold
                </label>
                <select
                  id="ai-hint-level"
                  value={hintLevel}
                  onChange={(e) => setHintLevel(Number(e.target.value) as 1 | 2 | 3)}
                  className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-2.5 py-1.5 text-xs"
                >
                  <option value={1}>1 · Concept</option>
                  <option value={2}>2 · Approach</option>
                  <option value={3}>3 · Pseudocode</option>
                </select>
              </div>

              <div>
                <label htmlFor="ai-task" className="block text-[11px] font-semibold">
                  Graded Task Context
                </label>
                <select
                  id="ai-task"
                  value={linkedTaskValue}
                  onChange={(e) => setLinkedTaskValue(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-2.5 py-1.5 text-xs"
                >
                  <option value="">General Study</option>
                  {data.gradedLabPrograms.map((l) => (
                    <option key={l.id} value={`lab:${l.id}`}>
                      Lab: {l.title}
                    </option>
                  ))}
                  {data.gradedAssignments.map((a) => (
                    <option key={a.id} value={`asg:${a.id}`}>
                      Task: {a.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Messages */}
            <div className="my-4 min-h-72 max-h-96 flex-1 space-y-3 overflow-y-auto pr-1">
              {messages.length === 0 ? (
                <div className="flex h-64 flex-col items-center justify-center rounded-xl border border-dashed border-[var(--border-strong)] p-6 text-center">
                  <Sparkles className="h-8 w-8 text-[var(--brand-teal)] opacity-75" />
                  <p className="mt-2 text-sm font-semibold">Ask for Hints or Compiler Help</p>
                  <p className="mt-1 max-w-md text-xs text-[var(--text-secondary)]">
                    Paste a GCC/Python/Java error, ask how a linked list reversal works, or request
                    a step-by-step study path.
                  </p>
                </div>
              ) : (
                messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`rounded-2xl p-3.5 text-xs leading-relaxed ${
                      msg.role === "user"
                        ? "ml-auto max-w-[85%] bg-[var(--brand-blue)] text-white"
                        : "mr-auto max-w-[92%] border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] text-[var(--text-primary)]"
                    }`}
                  >
                    <div className="mb-1 flex items-center gap-2 text-[10px] font-semibold uppercase opacity-80">
                      {msg.role === "assistant" && <Bot className="h-3.5 w-3.5" />}
                      <span>{msg.role === "user" ? "You" : "Pedagogical Tutor"}</span>
                      {msg.was_redacted && (
                        <span className="inline-flex items-center gap-1 rounded bg-amber-500/20 px-1.5 py-0.5 text-[var(--brand-amber)]">
                          <ShieldAlert className="h-3 w-3" /> Solution Guarded
                        </span>
                      )}
                    </div>
                    <p className="whitespace-pre-wrap">{msg.content}</p>
                  </div>
                ))
              )}
            </div>

            {/* Prompt Input */}
            <form onSubmit={handleSendPrompt} className="flex gap-2">
              <input
                type="text"
                aria-label="Ask the AI Lab Assistant"
                required
                minLength={3}
                maxLength={4000}
                placeholder={
                  data.aiConfigured
                    ? "Ask about a concept, compiler error, or debugging step..."
                    : "Configure GEMINI_API_KEY in .env.local to enable live AI replies..."
                }
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                className="flex-1 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3.5 py-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--brand-blue)] focus:outline-none"
              />
              <button
                type="submit"
                disabled={sending || !data.aiConfigured}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--brand-blue)] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                {sending ? "Thinking..." : "Ask"}
              </button>
            </form>
          </section>
        </div>

        {/* Usage & Guardrail Audit Table */}
        <section className="saas-card overflow-hidden rounded-2xl">
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] p-4">
            <h2 className="text-sm font-semibold">AI Usage & Guardrail Telemetry</h2>
            <button
              type="button"
              onClick={refreshWorkspace}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--brand-blue)]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Sync
            </button>
          </div>
          {data.usageSummary.length === 0 ? (
            <p className="p-6 text-center text-xs text-[var(--text-secondary)]">
              No AI usage logs recorded yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] text-[11px] uppercase text-[var(--text-secondary)]">
                  <tr>
                    <th className="px-4 py-2.5">Topic</th>
                    <th className="px-4 py-2.5">Mode</th>
                    <th className="px-4 py-2.5">Tokens</th>
                    <th className="px-4 py-2.5">Guardrail</th>
                    <th className="px-4 py-2.5">Time (IST)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {data.usageSummary.map((log) => (
                    <tr key={log.id}>
                      <td className="px-4 py-2.5 font-semibold uppercase">{log.topic}</td>
                      <td className="px-4 py-2.5 capitalize">{log.mode.replace("_", " ")}</td>
                      <td className="px-4 py-2.5 font-mono">{log.total_tokens}</td>
                      <td className="px-4 py-2.5">{log.guardrail_triggered ?? "none"}</td>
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
    </DashboardShell>
  );
}
