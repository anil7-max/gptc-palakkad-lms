import { describe, expect, it } from "vitest";
import {
  formatRelativeDeadlineIst,
  formatUtcToIst,
  toIstDayKey,
} from "@/lib/time/ist";

describe("UTC to Asia/Kolkata (IST) formatting", () => {
  it("converts UTC timestamp to IST (+05:30) across midnight boundary", () => {
    // 2026-11-29T19:00:00Z -> 2026-11-30 00:30 AM IST
    const formatted = formatUtcToIst("2026-11-29T19:00:00.000Z");
    expect(formatted).toContain("30 Nov 2026");
    expect(formatted).toContain("12:30");
    expect(formatted).toContain("IST");
    expect(toIstDayKey("2026-11-29T19:00:00.000Z")).toBe("2026-11-30");
  });

  it("handles invalid date strings gracefully", () => {
    expect(formatUtcToIst("not-a-date")).toBe("Invalid date");
  });

  it("computes relative deadline urgency accurately", () => {
    const now = new Date("2026-11-30T10:00:00.000Z");
    const urgent = formatRelativeDeadlineIst("2026-11-30T20:00:00.000Z", now);
    expect(urgent.isUrgent).toBe(true);
    expect(urgent.isOverdue).toBe(false);
    expect(urgent.label).toBe("Due in 10h");

    const closed = formatRelativeDeadlineIst("2026-11-30T08:00:00.000Z", now);
    expect(closed.isOverdue).toBe(true);
    expect(closed.label).toBe("Closed 2h ago");
  });
});
