import type { ReviewStatus, SubmissionStatus, TimeDerivedStatus } from "@/types/domain";

export interface TimeEvaluationResult {
  timeStatus: TimeDerivedStatus;
  delaySeconds: number;
}

export interface TransitionInput {
  currentStatus: SubmissionStatus;
  currentTimeStatus: TimeDerivedStatus;
  currentReviewStatus: ReviewStatus;
  originalDeadlineUtc: string;
  allowLateSubmission: boolean;
}

export type StudentAction =
  | {
      type: "submit";
      submittedAtUtc: string;
      notes: string;
    }
  | {
      type: "mark_overdue";
      nowUtc: string;
    };

export type TeacherReviewAction = {
  type: "under_review" | "approved" | "rejected" | "resubmission_required";
  reason: string;
  marks?: number | null;
  maxMarks?: number;
};

export interface TransitionOutcome {
  nextStatus: SubmissionStatus;
  nextTimeStatus: TimeDerivedStatus;
  nextReviewStatus: ReviewStatus;
  delaySeconds: number;
  reason: string;
}

export class StateMachineError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StateMachineError";
  }
}

/**
 * Pure UTC time evaluation.
 * Rule: A submission made before or at the deadline is NEVER marked late.
 */
export function evaluateSubmissionTimeUtc(
  originalDeadlineUtc: string,
  submittedAtUtc: string
): TimeEvaluationResult {
  const deadlineMs = Date.parse(originalDeadlineUtc);
  const submittedMs = Date.parse(submittedAtUtc);

  if (Number.isNaN(deadlineMs) || Number.isNaN(submittedMs)) {
    throw new StateMachineError("Invalid UTC timestamp supplied for deadline evaluation.");
  }

  if (submittedMs <= deadlineMs) {
    return { timeStatus: "on_time", delaySeconds: 0 };
  }

  const delaySeconds = Math.max(1, Math.ceil((submittedMs - deadlineMs) / 1000));
  return { timeStatus: "late", delaySeconds };
}

export function formatDelayDuration(delaySeconds: number): string {
  if (delaySeconds <= 0) return "On time";
  const days = Math.floor(delaySeconds / 86400);
  const hours = Math.floor((delaySeconds % 86400) / 3600);
  const minutes = Math.floor((delaySeconds % 3600) / 60);
  const seconds = delaySeconds % 60;

  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0) parts.push(`${hours}h`);
  if (minutes > 0) parts.push(`${minutes}m`);
  if (seconds > 0 && days === 0) parts.push(`${seconds}s`);
  return parts.join(" ") || "1s";
}

const ALLOWED_STUDENT_SUBMIT_FROM = new Set<SubmissionStatus>([
  "not_submitted",
  "overdue",
  "rejected",
  "resubmission_required",
]);

export function applyStudentDeadlineTransition(
  state: TransitionInput,
  action: StudentAction
): TransitionOutcome {
  if (action.type === "mark_overdue") {
    if (state.currentStatus !== "not_submitted") {
      throw new StateMachineError(
        `Cannot mark overdue from status '${state.currentStatus}'.`
      );
    }
    const deadlineMs = Date.parse(state.originalDeadlineUtc);
    const nowMs = Date.parse(action.nowUtc);
    if (Number.isNaN(deadlineMs) || Number.isNaN(nowMs)) {
      throw new StateMachineError("Invalid timestamp for overdue check.");
    }
    if (nowMs <= deadlineMs) {
      throw new StateMachineError("Cannot mark overdue before or at the UTC deadline.");
    }
    return {
      nextStatus: "overdue",
      nextTimeStatus: "overdue",
      nextReviewStatus: state.currentReviewStatus,
      delaySeconds: Math.max(1, Math.ceil((nowMs - deadlineMs) / 1000)),
      reason: "Marked overdue automatically after UTC deadline elapsed",
    };
  }

  if (!ALLOWED_STUDENT_SUBMIT_FROM.has(state.currentStatus)) {
    throw new StateMachineError(
      `Submission is not allowed when status is '${state.currentStatus}'.`
    );
  }

  const trimmedNotes = action.notes.trim();
  if (trimmedNotes.length < 3) {
    throw new StateMachineError("Submission notes or solution summary must be at least 3 characters.");
  }

  const { timeStatus, delaySeconds } = evaluateSubmissionTimeUtc(
    state.originalDeadlineUtc,
    action.submittedAtUtc
  );

  if (timeStatus === "late" && !state.allowLateSubmission) {
    throw new StateMachineError("Late submissions are disabled for this task.");
  }

  const isResubmission =
    state.currentStatus === "rejected" || state.currentStatus === "resubmission_required";

  return {
    nextStatus: timeStatus === "late" ? "late_submission" : "on_time",
    nextTimeStatus: timeStatus,
    nextReviewStatus: "under_review",
    delaySeconds,
    reason: isResubmission
      ? timeStatus === "late"
        ? `Resubmitted late (+${formatDelayDuration(delaySeconds)})`
        : "Resubmitted on time"
      : timeStatus === "late"
        ? `Submitted late (+${formatDelayDuration(delaySeconds)})`
        : "Submitted on time",
  };
}

const ALLOWED_TEACHER_REVIEW_FROM = new Set<SubmissionStatus>([
  "on_time",
  "late_submission",
  "under_review",
  "rejected",
  "resubmission_required",
]);

export function applyTeacherReviewTransition(
  state: TransitionInput,
  action: TeacherReviewAction
): TransitionOutcome {
  if (!ALLOWED_TEACHER_REVIEW_FROM.has(state.currentStatus)) {
    throw new StateMachineError(
      `Cannot review a submission in '${state.currentStatus}' state.`
    );
  }

  if (state.currentStatus === "approved") {
    throw new StateMachineError("Approved submissions cannot be transitioned without reopening.");
  }

  const reason = action.reason.trim();
  const requiresReason =
    action.type === "rejected" ||
    action.type === "resubmission_required" ||
    state.currentTimeStatus === "late";

  if (requiresReason && reason.length < 3) {
    throw new StateMachineError(
      state.currentTimeStatus === "late"
        ? "A reason is required when accepting or rejecting a late submission."
        : "Please provide a clear reason for rejection or resubmission."
    );
  }

  if (
    action.marks !== undefined &&
    action.marks !== null &&
    action.maxMarks !== undefined &&
    (action.marks < 0 || action.marks > action.maxMarks)
  ) {
    throw new StateMachineError(`Marks must be between 0 and ${action.maxMarks}.`);
  }

  return {
    nextStatus: action.type,
    nextTimeStatus: state.currentTimeStatus,
    nextReviewStatus: action.type,
    delaySeconds:
      state.currentTimeStatus === "late"
        ? Math.max(1, evaluateDefaultDelay(state))
        : 0,
    reason:
      reason ||
      (action.type === "approved"
        ? "Submission approved by faculty"
        : "Moved under faculty review"),
  };
}

function evaluateDefaultDelay(state: TransitionInput): number {
  void state;
  return 1;
}

export const DEADLINE_TRANSITION_TABLE = [
  {
    from: "not_submitted",
    actor: "student",
    trigger: "submit (submitted_at <= due_at)",
    toStatus: "on_time",
    toTimeStatus: "on_time",
    toReviewStatus: "under_review",
  },
  {
    from: "not_submitted | overdue",
    actor: "student",
    trigger: "submit (submitted_at > due_at, late allowed)",
    toStatus: "late_submission",
    toTimeStatus: "late",
    toReviewStatus: "under_review",
  },
  {
    from: "not_submitted",
    actor: "system (pg_cron)",
    trigger: "now_utc > due_at",
    toStatus: "overdue",
    toTimeStatus: "overdue",
    toReviewStatus: "none",
  },
  {
    from: "on_time | late_submission",
    actor: "teacher",
    trigger: "mark under_review",
    toStatus: "under_review",
    toTimeStatus: "preserved",
    toReviewStatus: "under_review",
  },
  {
    from: "on_time | late_submission | under_review",
    actor: "teacher",
    trigger: "approve (reason required if late)",
    toStatus: "approved",
    toTimeStatus: "preserved",
    toReviewStatus: "approved",
  },
  {
    from: "on_time | late_submission | under_review",
    actor: "teacher",
    trigger: "reject (reason required)",
    toStatus: "rejected",
    toTimeStatus: "preserved",
    toReviewStatus: "rejected",
  },
  {
    from: "on_time | late_submission | under_review | rejected",
    actor: "teacher",
    trigger: "request resubmission (reason required)",
    toStatus: "resubmission_required",
    toTimeStatus: "preserved",
    toReviewStatus: "resubmission_required",
  },
  {
    from: "rejected | resubmission_required",
    actor: "student",
    trigger: "resubmit (recomputed vs original_deadline_at)",
    toStatus: "on_time | late_submission",
    toTimeStatus: "on_time | late",
    toReviewStatus: "under_review",
  },
] as const;
