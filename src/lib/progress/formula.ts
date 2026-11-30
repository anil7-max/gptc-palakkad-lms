export interface ProgressWeightsConfig {
  lab_programs_weight: number;
  assignments_weight: number;
  quizzes_weight: number;
  records_weight: number;
  attendance_weight: number;
  at_risk_threshold: number;
}

export interface ProgressMetricsInput {
  totalLabPrograms: number;
  completedLabPrograms: number;
  totalAssignments: number;
  completedAssignments: number;
  totalQuizzes: number;
  avgQuizPct: number;
  totalRecords: number;
  approvedRecords: number;
  totalSessions: number;
  attendedSessions: number;
  overdueCount?: number;
}

export interface ComputedProgressResult {
  overallPct: number;
  labPct: number;
  assignmentsPct: number;
  quizPct: number;
  recordsPct: number;
  attendancePct: number;
  activeWeightSum: number;
  isAtRisk: boolean;
  riskReasons: string[];
}

export const DEFAULT_PROGRESS_WEIGHTS: ProgressWeightsConfig = {
  lab_programs_weight: 25,
  assignments_weight: 25,
  quizzes_weight: 20,
  records_weight: 15,
  attendance_weight: 15,
  at_risk_threshold: 60,
};

/**
 * Exact Overall Progress Formula (mirrors v_student_overall_progress in SQL):
 *   Overall % = Sum(active_component_pct_i * weight_i) / Sum(weight_i for active components)
 *   where a component is active iff its denominator (total items/sessions) > 0.
 *   When all 5 components have items, Sum(weight_i) = 100.
 */
export function computeOverallProgress(
  input: ProgressMetricsInput,
  weights: ProgressWeightsConfig = DEFAULT_PROGRESS_WEIGHTS
): ComputedProgressResult {
  const labPct =
    input.totalLabPrograms > 0
      ? round1((input.completedLabPrograms / input.totalLabPrograms) * 100)
      : 0;
  const assignmentsPct =
    input.totalAssignments > 0
      ? round1((input.completedAssignments / input.totalAssignments) * 100)
      : 0;
  const quizPct = input.totalQuizzes > 0 ? round1(input.avgQuizPct) : 0;
  const recordsPct =
    input.totalRecords > 0
      ? round1((input.approvedRecords / input.totalRecords) * 100)
      : 0;
  const attendancePct =
    input.totalSessions > 0
      ? round1((input.attendedSessions / input.totalSessions) * 100)
      : 0;

  let weightedSum = 0;
  let activeWeightSum = 0;

  if (input.totalLabPrograms > 0) {
    weightedSum += labPct * weights.lab_programs_weight;
    activeWeightSum += weights.lab_programs_weight;
  }
  if (input.totalAssignments > 0) {
    weightedSum += assignmentsPct * weights.assignments_weight;
    activeWeightSum += weights.assignments_weight;
  }
  if (input.totalQuizzes > 0) {
    weightedSum += quizPct * weights.quizzes_weight;
    activeWeightSum += weights.quizzes_weight;
  }
  if (input.totalRecords > 0) {
    weightedSum += recordsPct * weights.records_weight;
    activeWeightSum += weights.records_weight;
  }
  if (input.totalSessions > 0) {
    weightedSum += attendancePct * weights.attendance_weight;
    activeWeightSum += weights.attendance_weight;
  }

  const overallPct = activeWeightSum > 0 ? round1(weightedSum / activeWeightSum) : 0;

  const riskReasons: string[] = [];
  if (activeWeightSum > 0 && overallPct < weights.at_risk_threshold) {
    riskReasons.push(`Overall ${overallPct}% < ${weights.at_risk_threshold}% threshold`);
  }
  if (input.totalSessions > 0 && attendancePct < 75) {
    riskReasons.push(`Attendance ${attendancePct}% < 75%`);
  }
  if ((input.overdueCount ?? 0) >= 2) {
    riskReasons.push(`${input.overdueCount} overdue tasks`);
  }

  return {
    overallPct,
    labPct,
    assignmentsPct,
    quizPct,
    recordsPct,
    attendancePct,
    activeWeightSum,
    isAtRisk: riskReasons.length > 0,
    riskReasons,
  };
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function formatFormulaTooltip(weights: ProgressWeightsConfig): string {
  return `Overall % = [(Lab × ${weights.lab_programs_weight}%) + (Assignments × ${weights.assignments_weight}%) + (Quizzes × ${weights.quizzes_weight}%) + (Records × ${weights.records_weight}%) + (Attendance × ${weights.attendance_weight}%)] normalized over active components. At-risk if < ${weights.at_risk_threshold}% or attendance < 75%.`;
}
