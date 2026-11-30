import {
  executeInSandbox,
  normalizeProgramOutput,
  type SupportedLanguage,
} from "@/lib/judge/runner";

export interface EvaluationTestCase {
  caseOrder: number;
  stdin: string;
  expectedOutput: string;
  isHidden: boolean;
  weight: number;
}

export interface EvaluatedCaseOutcome {
  caseOrder: number;
  isHidden: boolean;
  passed: boolean;
  status: string;
  executionTimeMs: number | null;
  // Note: actualOutput is ONLY populated for non-hidden (sample) cases so hidden cases never leak.
  actualOutput?: string;
}

export interface EvaluationSummary {
  jobStatus: "completed" | "timeout" | "error";
  passedCases: number;
  totalCases: number;
  autoScore: number;
  stdoutPreview: string;
  stderrPreview: string;
  maxTimeMs: number | null;
  maxMemoryKb: number | null;
  caseResults: EvaluatedCaseOutcome[];
}

export async function evaluateTestCasesInSandbox(params: {
  language: SupportedLanguage;
  sourceCode: string;
  testCases: EvaluationTestCase[];
  maxMarks: number;
  cpuTimeLimitMs: number;
  memoryLimitKb: number;
  fetchImpl?: typeof fetch;
}): Promise<EvaluationSummary> {
  const cases = params.testCases;
  const totalCases = cases.length;

  let passedCases = 0;
  let totalWeight = 0;
  let earnedWeight = 0;
  let maxTimeMs: number | null = null;
  let maxMemoryKb: number | null = null;
  let firstStdout = "";
  let firstStderr = "";
  let sawTimeout = false;
  let sawServiceError = false;
  const caseResults: EvaluatedCaseOutcome[] = [];

  for (const tc of cases) {
    totalWeight += tc.weight;
    const result = await executeInSandbox(
      {
        language: params.language,
        sourceCode: params.sourceCode,
        stdin: tc.stdin,
        cpuTimeLimitMs: params.cpuTimeLimitMs,
        memoryLimitKb: params.memoryLimitKb,
      },
      params.fetchImpl
    );

    if (result.executionTimeMs !== null) {
      maxTimeMs = maxTimeMs === null ? result.executionTimeMs : Math.max(maxTimeMs, result.executionTimeMs);
    }
    if (result.memoryUsedKb !== null) {
      maxMemoryKb = maxMemoryKb === null ? result.memoryUsedKb : Math.max(maxMemoryKb, result.memoryUsedKb);
    }
    if (!firstStdout && result.stdout) firstStdout = result.stdout.slice(0, 1500);
    if (!firstStderr && result.stderr) firstStderr = result.stderr.slice(0, 1500);

    if (result.status === "timeout") sawTimeout = true;
    if (result.status === "service_error") sawServiceError = true;

    const passed =
      result.status === "ok" &&
      normalizeProgramOutput(result.stdout) === normalizeProgramOutput(tc.expectedOutput);

    if (passed) {
      passedCases += 1;
      earnedWeight += tc.weight;
    }

    caseResults.push({
      caseOrder: tc.caseOrder,
      isHidden: tc.isHidden,
      passed,
      status: passed
        ? "Passed"
        : result.status === "ok"
          ? "Wrong Answer"
          : result.statusDescription,
      executionTimeMs: result.executionTimeMs,
      ...(tc.isHidden ? {} : { actualOutput: result.stdout.slice(0, 1000) }),
    });

    // Short-circuit remaining cases if compilation failed or runner service is down
    if (result.status === "compile_error" || result.status === "service_error") {
      break;
    }
  }

  const autoScore =
    totalWeight > 0
      ? Math.round((earnedWeight / totalWeight) * params.maxMarks * 100) / 100
      : 0;

  return {
    jobStatus: sawServiceError ? "error" : sawTimeout ? "timeout" : "completed",
    passedCases,
    totalCases,
    autoScore,
    stdoutPreview: firstStdout,
    stderrPreview: firstStderr,
    maxTimeMs,
    maxMemoryKb,
    caseResults,
  };
}
