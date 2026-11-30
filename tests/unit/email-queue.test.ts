import { afterEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  computeNextRetryUtc,
  processEmailQueueBatch,
} from "@/lib/notifications/email-worker";

describe("Notification Email Queue & Backoff Retry", () => {
  const origKey = process.env.RESEND_API_KEY;
  const origFrom = process.env.EMAIL_FROM;

  afterEach(() => {
    process.env.RESEND_API_KEY = origKey;
    process.env.EMAIL_FROM = origFrom;
  });

  it("computes exponential retry delays (5m -> 10m -> 20m)", () => {
    const t0 = 1_700_000_000_000;
    expect(Date.parse(computeNextRetryUtc(1, t0)) - t0).toBe(5 * 60_000);
    expect(Date.parse(computeNextRetryUtc(2, t0)) - t0).toBe(10 * 60_000);
    expect(Date.parse(computeNextRetryUtc(3, t0)) - t0).toBe(20 * 60_000);
  });

  it("processes pending emails: marks sent on 200, failed with retry, and dead_letter at max_attempts", async () => {
    process.env.RESEND_API_KEY = "re_test_key";
    process.env.EMAIL_FROM = "noreply@gptcpalakkad.ac.in";

    const updates: Array<{ id: string; values: Record<string, unknown> }> = [];
    const jobs = [
      {
        id: "job-1",
        recipient_email: "stu1@gptcpalakkad.ac.in",
        subject: "Reminder",
        body_text: "Due soon",
        attempts: 0,
        max_attempts: 3,
      },
      {
        id: "job-2",
        recipient_email: "stu2@gptcpalakkad.ac.in",
        subject: "Reminder",
        body_text: "Due soon",
        attempts: 0,
        max_attempts: 3,
      },
      {
        id: "job-3",
        recipient_email: "stu3@gptcpalakkad.ac.in",
        subject: "Reminder",
        body_text: "Due soon",
        attempts: 2,
        max_attempts: 3,
      },
    ];

    const mockSupabase = {
      from: () => ({
        select: () => ({
          in: () => ({
            lte: () => ({
              order: () => ({
                limit: async () => ({ data: jobs }),
              }),
            }),
          }),
        }),
        update: (values: Record<string, unknown>) => ({
          eq: async (_col: string, id: string) => {
            updates.push({ id, values });
            return { error: null };
          },
        }),
      }),
    } as unknown as SupabaseClient;

    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: "em1" }), { status: 200 }))
      .mockResolvedValueOnce(new Response("rate limit", { status: 500 }))
      .mockResolvedValueOnce(new Response("bounce", { status: 500 })) as unknown as typeof fetch;

    const result = await processEmailQueueBatch(mockSupabase, mockFetch);
    expect(result).toEqual({ processed: 3, sent: 1, retried: 1, deadLettered: 1 });
    expect(updates.find((u) => u.id === "job-1")?.values.status).toBe("sent");
    expect(updates.find((u) => u.id === "job-2")?.values.status).toBe("failed");
    expect(updates.find((u) => u.id === "job-3")?.values.status).toBe("dead_letter");
  });
});
