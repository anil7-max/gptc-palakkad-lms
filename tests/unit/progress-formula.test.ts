import { describe, expect, it } from "vitest";
import {
  computeOverallProgress,
  DEFAULT_PROGRESS_WEIGHTS,
  formatFormulaTooltip,
} from "@/lib/progress/formula";
import { progressWeightsSchema } from "@/lib/validation/schemas";

describe("Overall Progress Formula & At-Risk Flags", () => {
  it("computes exact weighted percentage when all 5 components are active", () => {
    const res = computeOverallProgress(
      {
        totalLabPrograms: 10,
        completedLabPrograms: 8, // 80% * 25 = 20
        totalAssignments: 4,
        completedAssignments: 3, // 75% * 25 = 18.75
        totalQuizzes: 2,
        avgQuizPct: 90, // 90% * 20 = 18
        totalRecords: 5,
        approvedRecords: 4, // 80% * 15 = 12
        totalSessions: 20,
        attendedSessions: 18, // 90% * 15 = 13.5
      },
      DEFAULT_PROGRESS_WEIGHTS
    );

    expect(res.activeWeightSum).toBe(100);
    expect(res.overallPct).toBe(82.3); // (20 + 18.75 + 18 + 12 + 13.5) / 100 = 82.25 -> 82.3
    expect(res.isAtRisk).toBe(false);
  });

  it("normalizes cleanly over active components when quizzes or attendance are not conducted yet", () => {
    const res = computeOverallProgress(
      {
        totalLabPrograms: 4,
        completedLabPrograms: 4, // 100% * 25
        totalAssignments: 2,
        completedAssignments: 1, // 50% * 25
        totalQuizzes: 0,
        avgQuizPct: 0,
        totalRecords: 0,
        approvedRecords: 0,
        totalSessions: 0,
        attendedSessions: 0,
      },
      DEFAULT_PROGRESS_WEIGHTS
    );

    expect(res.activeWeightSum).toBe(50);
    expect(res.overallPct).toBe(75);
  });

  it("flags at-risk when overall < threshold, attendance < 75%, or overdue >= 2", () => {
    const res = computeOverallProgress({
      totalLabPrograms: 10,
      completedLabPrograms: 5,
      totalAssignments: 4,
      completedAssignments: 2,
      totalQuizzes: 1,
      avgQuizPct: 50,
      totalRecords: 0,
      approvedRecords: 0,
      totalSessions: 10,
      attendedSessions: 7, // 70% < 75%
      overdueCount: 2,
    });

    expect(res.isAtRisk).toBe(true);
    expect(res.riskReasons.length).toBeGreaterThanOrEqual(2);
  });

  it("validates HOD weight sum equals 100% in Zod schema", () => {
    expect(
      progressWeightsSchema.safeParse({
        department_id: null,
        lab_programs_weight: 30,
        assignments_weight: 20,
        quizzes_weight: 20,
        records_weight: 15,
        attendance_weight: 15,
        at_risk_threshold: 60,
      }).success
    ).toBe(true);

    expect(
      progressWeightsSchema.safeParse({
        department_id: null,
        lab_programs_weight: 40,
        assignments_weight: 20,
        quizzes_weight: 20,
        records_weight: 15,
        attendance_weight: 15,
        at_risk_threshold: 60,
      }).success
    ).toBe(false);

    expect(formatFormulaTooltip(DEFAULT_PROGRESS_WEIGHTS)).toContain("Lab × 25%");
  });
});
