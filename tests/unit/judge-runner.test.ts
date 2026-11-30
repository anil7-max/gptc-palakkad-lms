import { afterEach, describe, expect, it, vi } from "vitest";
import {
  executeInSandbox,
  normalizeProgramOutput,
  RunnerNotConfiguredError,
} from "@/lib/judge/runner";
import { evaluateTestCasesInSandbox } from "@/lib/judge/evaluator";

describe("Sandboxed Code Runner & Evaluator", () => {
  const origJudgeUrl = process.env.JUDGE0_API_URL;
  const origPistonUrl = process.env.PISTON_API_URL;
  const origProvider = process.env.CODE_RUNNER_PROVIDER;

  afterEach(() => {
    process.env.JUDGE0_API_URL = origJudgeUrl;
    process.env.PISTON_API_URL = origPistonUrl;
    process.env.CODE_RUNNER_PROVIDER = origProvider;
  });

  it("throws RunnerNotConfiguredError when no sandbox URL is configured", async () => {
    delete process.env.JUDGE0_API_URL;
    delete process.env.PISTON_API_URL;
    delete process.env.CODE_RUNNER_PROVIDER;

    await expect(
      executeInSandbox({
        language: "python",
        sourceCode: "print(1)",
        stdin: "",
        cpuTimeLimitMs: 2000,
        memoryLimitKb: 131072,
      })
    ).rejects.toThrow(RunnerNotConfiguredError);
  });

  it("enforces Judge0 resource & network-disabled limits and handles TLE timeout", async () => {
    process.env.CODE_RUNNER_PROVIDER = "judge0";
    process.env.JUDGE0_API_URL = "http://localhost:2358";

    const mockFetch = vi.fn(async (_url, init) => {
      const parsed = JSON.parse(String(init?.body));
      expect(parsed.enable_network).toBe(false);
      expect(parsed.cpu_time_limit).toBe(2);
      expect(parsed.memory_limit).toBe(131072);

      return new Response(
        JSON.stringify({
          status: { id: 5, description: "Time Limit Exceeded" },
          stdout: null,
          stderr: "CPU limit reached",
          time: "2.01",
          memory: 4096,
        }),
        { status: 200 }
      );
    }) as unknown as typeof fetch;

    const result = await executeInSandbox(
      {
        language: "c",
        sourceCode: "int main(){ while(1){} }",
        stdin: "",
        cpuTimeLimitMs: 2000,
        memoryLimitKb: 131072,
      },
      mockFetch
    );

    expect(result.status).toBe("timeout");
    expect(result.statusDescription).toBe("Time Limit Exceeded");
  });

  it("evaluates visible and hidden test cases without leaking hidden outputs", async () => {
    process.env.CODE_RUNNER_PROVIDER = "judge0";
    process.env.JUDGE0_API_URL = "http://localhost:2358";

    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            status: { id: 3, description: "Accepted" },
            stdout: "15\r\n",
            time: "0.02",
            memory: 2048,
          }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            status: { id: 3, description: "Accepted" },
            stdout: "99\n",
            time: "0.03",
            memory: 2048,
          }),
          { status: 200 }
        )
      ) as unknown as typeof fetch;

    const summary = await evaluateTestCasesInSandbox({
      language: "java",
      sourceCode: "public class Main { public static void main(String[] a){} }",
      maxMarks: 20,
      cpuTimeLimitMs: 2000,
      memoryLimitKb: 131072,
      testCases: [
        { caseOrder: 1, stdin: "10 5", expectedOutput: "15", isHidden: false, weight: 1 },
        { caseOrder: 2, stdin: "50 49", expectedOutput: "99", isHidden: true, weight: 3 },
      ],
      fetchImpl: mockFetch,
    });

    expect(summary.jobStatus).toBe("completed");
    expect(summary.passedCases).toBe(2);
    expect(summary.totalCases).toBe(2);
    expect(summary.autoScore).toBe(20);
    expect(summary.caseResults[0]?.actualOutput).toBe("15\r\n");
    expect(summary.caseResults[1]?.actualOutput).toBeUndefined();
    expect(normalizeProgramOutput("hello  \r\nworld \n")).toBe("hello\nworld");
  });
});
