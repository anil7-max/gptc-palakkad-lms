import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "../..");

function listFilesRecursive(dir: string, extRegex: RegExp): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listFilesRecursive(full, extRegex));
    } else if (extRegex.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

describe("Security & PostgreSQL RLS Static Audit", () => {
  it("verifies EVERY table across all 10 SQL migrations enables RLS and defines policies", () => {
    const migDir = path.join(ROOT, "supabase", "migrations");
    const files = fs.readdirSync(migDir).filter((f) => f.endsWith(".sql")).sort();
    expect(files.length).toBe(10);

    const allSql = files.map((f) => fs.readFileSync(path.join(migDir, f), "utf8")).join("\n");
    const tableMatches = Array.from(
      allSql.matchAll(/CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+public\.([a-z0-9_]+)/gi)
    ).map((m) => m[1]);

    expect(tableMatches.length).toBeGreaterThanOrEqual(20);

    for (const table of tableMatches) {
      const rlsRegex = new RegExp(
        `ALTER\\s+TABLE\\s+public\\.${table}\\s+ENABLE\\s+ROW\\s+LEVEL\\s+SECURITY`,
        "i"
      );
      expect(allSql).toMatch(rlsRegex);

      const policyRegex = new RegExp(
        `CREATE\\s+POLICY\\s+"[^"]+"\\s+ON\\s+public\\.${table}`,
        "i"
      );
      expect(allSql).toMatch(policyRegex);
    }
  });

  it("verifies zero server secrets or dangerous RCE primitives exist in src/", () => {
    const srcFiles = listFilesRecursive(path.join(ROOT, "src"), /\.(ts|tsx)$/);
    for (const file of srcFiles) {
      const content = fs.readFileSync(file, "utf8");
      expect(content).not.toMatch(/NEXT_PUBLIC_.*(SECRET|SERVICE_ROLE|GEMINI_API_KEY|RESEND_API_KEY|JUDGE0_API_KEY)/);
      expect(content).not.toMatch(/require\(['"]child_process['"]\)|from\s+['"]child_process['"]/);
      expect(content).not.toMatch(/\beval\s*\(/);
      expect(content).not.toMatch(/new\s+Function\s*\(/);
    }
  });

  it("verifies every protected API route checks getSessionProfile or x-cron-secret", () => {
    const apiFiles = listFilesRecursive(path.join(ROOT, "src", "app", "api"), /route\.ts$/);
    const publicRoutes = new Set([
      path.normalize("src/app/api/health/route.ts"),
      path.normalize("src/app/api/auth/login/route.ts"),
      path.normalize("src/app/api/auth/logout/route.ts"),
    ]);

    for (const file of apiFiles) {
      const rel = path.relative(ROOT, file);
      if (publicRoutes.has(path.normalize(rel))) continue;
      const content = fs.readFileSync(file, "utf8");
      const hasAuthGuard =
        content.includes("getSessionProfile") || content.includes("x-cron-secret");
      expect(hasAuthGuard, `Missing server auth guard in ${rel}`).toBe(true);
    }
  });
});
