export type SupportedLanguage = "c" | "python" | "java";

export interface SandboxExecutionRequest {
  language: SupportedLanguage;
  sourceCode: string;
  stdin: string;
  cpuTimeLimitMs: number;
  memoryLimitKb: number;
}

export interface SandboxExecutionResult {
  status: "ok" | "compile_error" | "runtime_error" | "timeout" | "service_error";
  stdout: string;
  stderr: string;
  executionTimeMs: number | null;
  memoryUsedKb: number | null;
  statusDescription: string;
}

export class RunnerNotConfiguredError extends Error {
  constructor() {
    super(
      "Sandboxed code runner is not configured. Set JUDGE0_API_URL or PISTON_API_URL in .env.local."
    );
    this.name = "RunnerNotConfiguredError";
  }
}

const JUDGE0_LANGUAGE_IDS: Record<SupportedLanguage, number> = {
  c: 50,
  python: 71,
  java: 62,
};

const PISTON_RUNTIMES: Record<
  SupportedLanguage,
  { language: string; version: string; filename: string }
> = {
  c: { language: "c", version: "10.2.0", filename: "main.c" },
  python: { language: "python", version: "3.10.0", filename: "main.py" },
  java: { language: "java", version: "15.0.2", filename: "Main.java" },
};

export function isCodeRunnerConfigured(): boolean {
  return Boolean(process.env.JUDGE0_API_URL || process.env.PISTON_API_URL);
}

export function normalizeProgramOutput(output: string): string {
  return output
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.replace(/\s+$/g, ""))
    .join("\n")
    .trim();
}

export async function executeInSandbox(
  req: SandboxExecutionRequest,
  fetchImpl: typeof fetch = fetch
): Promise<SandboxExecutionResult> {
  const provider =
    process.env.CODE_RUNNER_PROVIDER ??
    (process.env.JUDGE0_API_URL ? "judge0" : process.env.PISTON_API_URL ? "piston" : null);

  if (!provider) {
    throw new RunnerNotConfiguredError();
  }

  const clampedCpuMs = Math.max(500, Math.min(10_000, req.cpuTimeLimitMs));
  const clampedMemKb = Math.max(16_384, Math.min(524_288, req.memoryLimitKb));
  const abortController = new AbortController();
  const hardTimeoutMs = clampedCpuMs + 12_000;
  const timer = setTimeout(() => abortController.abort(), hardTimeoutMs);

  try {
    if (provider === "judge0") {
      const baseUrl = process.env.JUDGE0_API_URL;
      if (!baseUrl) throw new RunnerNotConfiguredError();
      return await runWithJudge0(baseUrl, req, clampedCpuMs, clampedMemKb, abortController.signal, fetchImpl);
    }

    const pistonUrl = process.env.PISTON_API_URL;
    if (!pistonUrl) throw new RunnerNotConfiguredError();
    return await runWithPiston(pistonUrl, req, clampedCpuMs, clampedMemKb, abortController.signal, fetchImpl);
  } catch (err) {
    if (err instanceof RunnerNotConfiguredError) {
      throw err;
    }
    if (err instanceof Error && err.name === "AbortError") {
      return {
        status: "timeout",
        stdout: "",
        stderr: "Execution timed out waiting for sandbox response.",
        executionTimeMs: clampedCpuMs,
        memoryUsedKb: null,
        statusDescription: "Time Limit Exceeded",
      };
    }
    return {
      status: "service_error",
      stdout: "",
      stderr: err instanceof Error ? err.message : "Sandbox communication error",
      executionTimeMs: null,
      memoryUsedKb: null,
      statusDescription: "Runner Error",
    };
  } finally {
    clearTimeout(timer);
  }
}

async function runWithJudge0(
  baseUrl: string,
  req: SandboxExecutionRequest,
  cpuMs: number,
  memKb: number,
  signal: AbortSignal,
  fetchImpl: typeof fetch
): Promise<SandboxExecutionResult> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (process.env.JUDGE0_API_KEY) {
    headers["X-Auth-Token"] = process.env.JUDGE0_API_KEY;
    headers["X-RapidAPI-Key"] = process.env.JUDGE0_API_KEY;
  }

  const endpoint = `${baseUrl.replace(/\/$/, "")}/submissions?base64_encoded=false&wait=true`;
  const res = await fetchImpl(endpoint, {
    method: "POST",
    headers,
    signal,
    body: JSON.stringify({
      language_id: JUDGE0_LANGUAGE_IDS[req.language],
      source_code: req.sourceCode,
      stdin: req.stdin,
      cpu_time_limit: Number((cpuMs / 1000).toFixed(2)),
      wall_time_limit: Number((cpuMs / 1000 + 3).toFixed(2)),
      memory_limit: memKb,
      enable_network: false,
    }),
  });

  if (!res.ok) {
    return {
      status: "service_error",
      stdout: "",
      stderr: `Judge0 returned HTTP ${res.status}`,
      executionTimeMs: null,
      memoryUsedKb: null,
      statusDescription: "Sandbox Unavailable",
    };
  }

  const payload = (await res.json()) as {
    stdout?: string | null;
    stderr?: string | null;
    compile_output?: string | null;
    time?: string | null;
    memory?: number | null;
    status?: { id: number; description: string };
  };

  const statusId = payload.status?.id ?? 13;
  const timeMs = payload.time ? Math.round(Number(payload.time) * 1000) : null;

  if (statusId === 5) {
    return {
      status: "timeout",
      stdout: payload.stdout ?? "",
      stderr: payload.stderr ?? "CPU or wall time limit exceeded.",
      executionTimeMs: timeMs ?? cpuMs,
      memoryUsedKb: payload.memory ?? null,
      statusDescription: payload.status?.description ?? "Time Limit Exceeded",
    };
  }

  if (statusId === 6) {
    return {
      status: "compile_error",
      stdout: "",
      stderr: (payload.compile_output ?? payload.stderr ?? "Compilation failed").slice(0, 4000),
      executionTimeMs: timeMs,
      memoryUsedKb: payload.memory ?? null,
      statusDescription: "Compilation Error",
    };
  }

  if (statusId >= 7) {
    return {
      status: "runtime_error",
      stdout: (payload.stdout ?? "").slice(0, 4000),
      stderr: (payload.stderr ?? payload.compile_output ?? "Runtime error").slice(0, 4000),
      executionTimeMs: timeMs,
      memoryUsedKb: payload.memory ?? null,
      statusDescription: payload.status?.description ?? "Runtime Error",
    };
  }

  return {
    status: "ok",
    stdout: payload.stdout ?? "",
    stderr: payload.stderr ?? "",
    executionTimeMs: timeMs,
    memoryUsedKb: payload.memory ?? null,
    statusDescription: payload.status?.description ?? "Accepted",
  };
}

async function runWithPiston(
  pistonUrl: string,
  req: SandboxExecutionRequest,
  cpuMs: number,
  memKb: number,
  signal: AbortSignal,
  fetchImpl: typeof fetch
): Promise<SandboxExecutionResult> {
  const runtime = PISTON_RUNTIMES[req.language];
  const endpoint = `${pistonUrl.replace(/\/$/, "")}/execute`;

  const res = await fetchImpl(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal,
    body: JSON.stringify({
      language: runtime.language,
      version: runtime.version,
      files: [{ name: runtime.filename, content: req.sourceCode }],
      stdin: req.stdin,
      run_timeout: cpuMs,
      compile_timeout: 10_000,
      run_memory_limit: memKb * 1024,
    }),
  });

  if (!res.ok) {
    return {
      status: "service_error",
      stdout: "",
      stderr: `Piston returned HTTP ${res.status}`,
      executionTimeMs: null,
      memoryUsedKb: null,
      statusDescription: "Sandbox Unavailable",
    };
  }

  const payload = (await res.json()) as {
    compile?: { code?: number; stderr?: string; output?: string };
    run?: {
      code?: number;
      signal?: string | null;
      stdout?: string;
      stderr?: string;
    };
  };

  if (payload.compile && payload.compile.code && payload.compile.code !== 0) {
    return {
      status: "compile_error",
      stdout: "",
      stderr: (payload.compile.stderr || payload.compile.output || "Compilation failed").slice(0, 4000),
      executionTimeMs: null,
      memoryUsedKb: null,
      statusDescription: "Compilation Error",
    };
  }

  const run = payload.run ?? {};
  if (run.signal === "SIGKILL" || run.signal === "SIGTERM") {
    return {
      status: "timeout",
      stdout: (run.stdout ?? "").slice(0, 4000),
      stderr: run.stderr || "Process terminated due to time or memory limit.",
      executionTimeMs: cpuMs,
      memoryUsedKb: null,
      statusDescription: "Time/Memory Limit Exceeded",
    };
  }

  if ((run.code ?? 0) !== 0) {
    return {
      status: "runtime_error",
      stdout: (run.stdout ?? "").slice(0, 4000),
      stderr: (run.stderr ?? `Exited with code ${run.code}`).slice(0, 4000),
      executionTimeMs: null,
      memoryUsedKb: null,
      statusDescription: "Runtime Error",
    };
  }

  return {
    status: "ok",
    stdout: run.stdout ?? "",
    stderr: run.stderr ?? "",
    executionTimeMs: null,
    memoryUsedKb: null,
    statusDescription: "Executed",
  };
}
