import type { SupabaseClient } from "@supabase/supabase-js";
import type { NotificationCategory } from "@/types/domain";

export const NOTIFICATION_CATEGORIES: NotificationCategory[] = [
  "assignments",
  "quizzes",
  "deadlines",
  "exams",
  "record_evaluation",
  "announcements",
];

export function isEmailProviderConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
}

/**
 * Exponential backoff in minutes: 5m, 10m, 20m, ...
 */
export function computeNextRetryUtc(
  attemptsAfterFailure: number,
  nowMs: number = Date.now()
): string {
  const backoffMinutes = 5 * Math.pow(2, Math.max(0, attemptsAfterFailure - 1));
  return new Date(nowMs + backoffMinutes * 60_000).toISOString();
}

export async function sendEmailViaResend(
  params: { to: string; subject: string; text: string },
  fetchImpl: typeof fetch = fetch
): Promise<{ ok: boolean; error?: string }> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!apiKey || !from) {
    return { ok: false, error: "RESEND_API_KEY or EMAIL_FROM is not configured." };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);

  try {
    const res = await fetchImpl("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      signal: controller.signal,
      body: JSON.stringify({
        from,
        to: [params.to],
        subject: params.subject,
        text: params.text,
      }),
    });

    if (!res.ok) {
      const msg = await res.text().catch(() => "");
      return { ok: false, error: `HTTP ${res.status}${msg ? `: ${msg.slice(0, 140)}` : ""}` };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Email transport failure",
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function processEmailQueueBatch(
  adminClient: SupabaseClient,
  fetchImpl: typeof fetch = fetch,
  limit = 25
): Promise<{ processed: number; sent: number; retried: number; deadLettered: number }> {
  const nowIso = new Date().toISOString();
  const { data: dueRows } = await adminClient
    .from("email_queue")
    .select("id, recipient_email, subject, body_text, attempts, max_attempts")
    .in("status", ["pending", "failed"])
    .lte("next_retry_at", nowIso)
    .order("next_retry_at", { ascending: true })
    .limit(limit);

  const jobs = (dueRows ?? []) as Array<{
    id: string;
    recipient_email: string;
    subject: string;
    body_text: string;
    attempts: number;
    max_attempts: number;
  }>;

  let sent = 0;
  let retried = 0;
  let deadLettered = 0;

  for (const job of jobs) {
    const nextAttempts = job.attempts + 1;
    const outcome = await sendEmailViaResend(
      {
        to: job.recipient_email,
        subject: job.subject,
        text: job.body_text,
      },
      fetchImpl
    );

    if (outcome.ok) {
      await adminClient
        .from("email_queue")
        .update({
          status: "sent",
          attempts: nextAttempts,
          sent_at: new Date().toISOString(),
          last_error: null,
        })
        .eq("id", job.id);
      sent += 1;
    } else if (nextAttempts >= job.max_attempts) {
      await adminClient
        .from("email_queue")
        .update({
          status: "dead_letter",
          attempts: nextAttempts,
          last_error: outcome.error ?? "Max retries exceeded",
        })
        .eq("id", job.id);
      deadLettered += 1;
    } else {
      await adminClient
        .from("email_queue")
        .update({
          status: "failed",
          attempts: nextAttempts,
          next_retry_at: computeNextRetryUtc(nextAttempts),
          last_error: outcome.error ?? "Delivery failed",
        })
        .eq("id", job.id);
      retried += 1;
    }
  }

  return {
    processed: jobs.length,
    sent,
    retried,
    deadLettered,
  };
}
