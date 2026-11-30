import { describe, expect, it } from "vitest";
import {
  applyStudentDeadlineTransition,
  applyTeacherReviewTransition,
  evaluateSubmissionTimeUtc,
  formatDelayDuration,
  StateMachineError,
} from "@/lib/deadlines/state-machine";

describe("Deadline & Late Submission State Machine", () => {
  const deadlineUtc = "2026-11-30T18:29:59.000Z"; // 2026-11-30 23:59:59 IST

  it("boundary: submission before deadline is ALWAYS on_time with 0 delay", () => {
    const res = evaluateSubmissionTimeUtc(deadlineUtc, "2026-11-30T18:29:58.000Z");
    expect(res.timeStatus).toBe("on_time");
    expect(res.delaySeconds).toBe(0);
  });

  it("boundary: submission EXACTLY at deadline is NEVER marked late", () => {
    const res = evaluateSubmissionTimeUtc(deadlineUtc, "2026-11-30T18:29:59.000Z");
    expect(res.timeStatus).toBe("on_time");
    expect(res.delaySeconds).toBe(0);

    const transition = applyStudentDeadlineTransition(
      {
        currentStatus: "not_submitted",
        currentTimeStatus: "not_submitted",
        currentReviewStatus: "none",
        originalDeadlineUtc: deadlineUtc,
        allowLateSubmission: false,
      },
      {
        type: "submit",
        submittedAtUtc: "2026-11-30T18:29:59.000Z",
        notes: "Submitted right on the deadline second",
      }
    );
    expect(transition.nextStatus).toBe("on_time");
    expect(transition.nextTimeStatus).toBe("on_time");
    expect(transition.delaySeconds).toBe(0);
  });

  it("boundary: submission 1 second after deadline is marked late with 1s delay", () => {
    const oneSecondAfter = "2026-11-30T18:30:00.000Z"; // 2026-12-01 00:00:00 IST
    const res = evaluateSubmissionTimeUtc(deadlineUtc, oneSecondAfter);
    expect(res.timeStatus).toBe("late");
    expect(res.delaySeconds).toBe(1);

    const transition = applyStudentDeadlineTransition(
      {
        currentStatus: "not_submitted",
        currentTimeStatus: "not_submitted",
        currentReviewStatus: "none",
        originalDeadlineUtc: deadlineUtc,
        allowLateSubmission: true,
      },
      {
        type: "submit",
        submittedAtUtc: oneSecondAfter,
        notes: "Submitted 1 second past IST midnight",
      }
    );
    expect(transition.nextStatus).toBe("late_submission");
    expect(transition.nextTimeStatus).toBe("late");
    expect(transition.delaySeconds).toBe(1);
  });

  it("DST-free IST edge case: +05:30 offset remains constant in summer and winter", () => {
    // 2026-06-15 23:59:59+05:30 === 2026-06-15T18:29:59.000Z (no DST shift in IST)
    const summerDeadlineIst = "2026-06-15T23:59:59+05:30";
    const exactMatchUtc = "2026-06-15T18:29:59.000Z";
    const oneSecondPastIst = "2026-06-16T00:00:00+05:30";

    expect(evaluateSubmissionTimeUtc(summerDeadlineIst, exactMatchUtc)).toEqual({
      timeStatus: "on_time",
      delaySeconds: 0,
    });
    expect(evaluateSubmissionTimeUtc(summerDeadlineIst, oneSecondPastIst)).toEqual({
      timeStatus: "late",
      delaySeconds: 1,
    });
  });

  it("blocks late submission when allowLateSubmission is false", () => {
    expect(() =>
      applyStudentDeadlineTransition(
        {
          currentStatus: "overdue",
          currentTimeStatus: "overdue",
          currentReviewStatus: "none",
          originalDeadlineUtc: deadlineUtc,
          allowLateSubmission: false,
        },
        {
          type: "submit",
          submittedAtUtc: "2026-12-01T00:00:00.000Z",
          notes: "Attempted late upload",
        }
      )
    ).toThrow(StateMachineError);
  });

  it("handles teacher rejection -> student resubmission after deadline and preserves time state on approval", () => {
    // 1. Original on-time submission
    const initialSubmit = applyStudentDeadlineTransition(
      {
        currentStatus: "not_submitted",
        currentTimeStatus: "not_submitted",
        currentReviewStatus: "none",
        originalDeadlineUtc: deadlineUtc,
        allowLateSubmission: true,
      },
      {
        type: "submit",
        submittedAtUtc: "2026-11-30T15:00:00.000Z",
        notes: "Initial lab solution",
      }
    );
    expect(initialSubmit.nextStatus).toBe("on_time");

    // 2. Teacher rejects with reason
    const rejected = applyTeacherReviewTransition(
      {
        currentStatus: initialSubmit.nextStatus,
        currentTimeStatus: initialSubmit.nextTimeStatus,
        currentReviewStatus: initialSubmit.nextReviewStatus,
        originalDeadlineUtc: deadlineUtc,
        allowLateSubmission: true,
      },
      {
        type: "rejected",
        reason: "Missing boundary check in stack pop()",
      }
    );
    expect(rejected.nextStatus).toBe("rejected");
    expect(rejected.nextReviewStatus).toBe("rejected");

    // 3. Student resubmits AFTER original deadline -> timeStatus becomes late
    const resubmitted = applyStudentDeadlineTransition(
      {
        currentStatus: rejected.nextStatus,
        currentTimeStatus: rejected.nextTimeStatus,
        currentReviewStatus: rejected.nextReviewStatus,
        originalDeadlineUtc: deadlineUtc,
        allowLateSubmission: true,
      },
      {
        type: "submit",
        submittedAtUtc: "2026-11-30T19:30:00.000Z", // 1h 0m 1s after deadline
        notes: "Fixed boundary check and re-tested",
      }
    );
    expect(resubmitted.nextStatus).toBe("late_submission");
    expect(resubmitted.nextTimeStatus).toBe("late");
    expect(resubmitted.delaySeconds).toBe(3601);

    // 4. Teacher approves late submission -> requires reason and preserves timeStatus = 'late'
    expect(() =>
      applyTeacherReviewTransition(
        {
          currentStatus: resubmitted.nextStatus,
          currentTimeStatus: resubmitted.nextTimeStatus,
          currentReviewStatus: resubmitted.nextReviewStatus,
          originalDeadlineUtc: deadlineUtc,
          allowLateSubmission: true,
        },
        {
          type: "approved",
          reason: "",
        }
      )
    ).toThrow(StateMachineError);

    const approvedLate = applyTeacherReviewTransition(
      {
        currentStatus: resubmitted.nextStatus,
        currentTimeStatus: resubmitted.nextTimeStatus,
        currentReviewStatus: resubmitted.nextReviewStatus,
        originalDeadlineUtc: deadlineUtc,
        allowLateSubmission: true,
      },
      {
        type: "approved",
        reason: "Accepted late resubmission after lab viva verification",
        marks: 17,
        maxMarks: 20,
      }
    );
    expect(approvedLate.nextStatus).toBe("approved");
    expect(approvedLate.nextTimeStatus).toBe("late");
    expect(approvedLate.nextReviewStatus).toBe("approved");
  });

  it("overdue transition refuses timestamps <= deadline and accepts > deadline", () => {
    expect(() =>
      applyStudentDeadlineTransition(
        {
          currentStatus: "not_submitted",
          currentTimeStatus: "not_submitted",
          currentReviewStatus: "none",
          originalDeadlineUtc: deadlineUtc,
          allowLateSubmission: true,
        },
        { type: "mark_overdue", nowUtc: deadlineUtc }
      )
    ).toThrow(StateMachineError);

    const overdue = applyStudentDeadlineTransition(
      {
        currentStatus: "not_submitted",
        currentTimeStatus: "not_submitted",
        currentReviewStatus: "none",
        originalDeadlineUtc: deadlineUtc,
        allowLateSubmission: true,
      },
      { type: "mark_overdue", nowUtc: "2026-11-30T18:30:00.000Z" }
    );
    expect(overdue.nextStatus).toBe("overdue");
    expect(overdue.delaySeconds).toBe(1);
    expect(formatDelayDuration(3661)).toBe("1h 1m 1s");
  });
});
