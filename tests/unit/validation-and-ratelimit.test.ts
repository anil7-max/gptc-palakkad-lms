import { beforeEach, describe, expect, it } from "vitest";
import { checkRateLimit, resetRateLimitStore } from "@/lib/security/rate-limit";
import {
  createAssignmentQuickSchema,
  loginSchema,
  notificationPatchSchema,
  updateProfileSchema,
} from "@/lib/validation/schemas";

describe("Zod validation schemas", () => {
  it("validates login credentials and rejects malformed email or short password", () => {
    expect(
      loginSchema.safeParse({ email: "student@gptcpalakkad.ac.in", password: "secret12" }).success
    ).toBe(true);
    expect(loginSchema.safeParse({ email: "bad-email", password: "secret12" }).success).toBe(false);
    expect(
      loginSchema.safeParse({ email: "student@gptcpalakkad.ac.in", password: "123" }).success
    ).toBe(false);
  });

  it("validates assignment quick-create payload", () => {
    const valid = createAssignmentQuickSchema.safeParse({
      allocation_id: "550e8400-e29b-41d4-a716-446655440000",
      title: "Lab 1: Stack Implementation in C",
      kind: "lab_record",
      due_at_utc: "2026-12-05T18:29:00.000Z",
      max_marks: 25,
    });
    expect(valid.success).toBe(true);

    const invalid = createAssignmentQuickSchema.safeParse({
      allocation_id: "not-a-uuid",
      title: "Ab",
      kind: "unknown",
      due_at_utc: "2026-12-05",
    });
    expect(invalid.success).toBe(false);
  });

  it("validates notification patch discriminated union and profile update", () => {
    expect(notificationPatchSchema.safeParse({ action: "mark_all" }).success).toBe(true);
    expect(
      notificationPatchSchema.safeParse({
        action: "mark_one",
        id: "550e8400-e29b-41d4-a716-446655440000",
      }).success
    ).toBe(true);
    expect(notificationPatchSchema.safeParse({ action: "mark_one", id: "bad" }).success).toBe(
      false
    );
    expect(updateProfileSchema.safeParse({ full_name: "A" }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ full_name: "Anil Kumar" }).success).toBe(true);
  });
});

describe("Sliding-window rate limiter", () => {
  beforeEach(() => {
    resetRateLimitStore();
  });

  it("enforces max requests inside window and resets after expiry", () => {
    const t0 = 1_000_000;
    expect(checkRateLimit("login:1.2.3.4", 2, 10_000, t0).allowed).toBe(true);
    expect(checkRateLimit("login:1.2.3.4", 2, 10_000, t0 + 100).allowed).toBe(true);
    const blocked = checkRateLimit("login:1.2.3.4", 2, 10_000, t0 + 200);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThanOrEqual(1);

    const afterWindow = checkRateLimit("login:1.2.3.4", 2, 10_000, t0 + 10_500);
    expect(afterWindow.allowed).toBe(true);
  });
});
