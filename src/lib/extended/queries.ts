import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  Department,
  ExtendedWorkspacePayload,
  Profile,
} from "@/types/domain";
import { isCodeRunnerConfigured } from "@/lib/judge/runner";
import { isAiConfigured } from "@/lib/ai/client";
import { isEmailProviderConfigured } from "@/lib/notifications/email-worker";

function unwrapOne<T>(val: T | T[] | null | undefined): T | null {
  if (!val) return null;
  return Array.isArray(val) ? val[0] ?? null : val;
}

export async function getExtendedWorkspaceData(
  supabase: SupabaseClient,
  profile: Profile
): Promise<ExtendedWorkspacePayload> {
  const isAdminOrHod = profile.role === "hod" || profile.role === "super_admin";

  const [resRes, qbRes, certRes, subjRes, deptRes, batchRes, stuRes, auditRes, cronRes] =
    await Promise.all([
      supabase
        .from("resource_library_items")
        .select("id, department_id, subject_id, title, resource_kind, resource_url, description, created_at, subjects(code, name)")
        .order("created_at", { ascending: false })
        .limit(50),
      supabase
        .from("question_bank_items")
        .select("id, subject_id, topic, question_type, difficulty, prompt, options, answer_key, is_practice_visible, created_at, subjects(code, name)")
        .order("created_at", { ascending: false })
        .limit(50),
      supabase
        .from("completion_certificates")
        .select("id, student_id, title, verification_code, issued_at, profiles:student_id(full_name, register_number), subjects(code, name)")
        .order("issued_at", { ascending: false })
        .limit(50),
      supabase.from("subjects").select("id, code, name, department_id").order("code"),
      supabase.from("departments").select("id, code, name").order("code"),
      supabase.from("batches").select("id, code, name, department_id").order("code"),
      profile.role !== "student"
        ? supabase
            .from("profiles")
            .select("id, full_name, register_number, department_id")
            .eq("role", "student")
            .eq("is_active", true)
            .order("full_name")
            .limit(100)
        : Promise.resolve({ data: [] }),
      isAdminOrHod
        ? supabase
            .from("audit_logs")
            .select("id, actor_role, action, resource_type, resource_id, details, created_at, profiles:actor_id(full_name)")
            .order("created_at", { ascending: false })
            .limit(40)
        : Promise.resolve({ data: [] }),
      isAdminOrHod
        ? supabase
            .from("cron_job_runs")
            .select("id, job_name, status, overdue_marked, reminders_sent, started_at")
            .order("started_at", { ascending: false })
            .limit(5)
        : Promise.resolve({ data: [] }),
    ]);

  const resources = ((resRes.data ?? []) as Array<{
    id: string;
    title: string;
    resource_kind: ExtendedWorkspacePayload["resources"][number]["resource_kind"];
    resource_url: string;
    description: string;
    created_at: string;
    subjects: { code: string; name: string } | Array<{ code: string; name: string }> | null;
  }>).map((r) => {
    const s = unwrapOne(r.subjects);
    return {
      id: r.id,
      title: r.title,
      resource_kind: r.resource_kind,
      resource_url: r.resource_url,
      description: r.description,
      subject_code: s?.code ?? "GEN",
      created_at: r.created_at,
    };
  });

  const questionBank = ((qbRes.data ?? []) as Array<{
    id: string;
    topic: string;
    question_type: ExtendedWorkspacePayload["questionBank"][number]["question_type"];
    difficulty: "easy" | "medium" | "hard";
    prompt: string;
    options: string[];
    answer_key: string;
    is_practice_visible: boolean;
    subjects: { code: string } | Array<{ code: string }> | null;
  }>).map((q) => ({
    id: q.id,
    subject_code: unwrapOne(q.subjects)?.code ?? "SUB",
    topic: q.topic,
    question_type: q.question_type,
    difficulty: q.difficulty,
    prompt: q.prompt,
    options: Array.isArray(q.options) ? q.options : [],
    answer_key: profile.role === "student" ? "" : q.answer_key,
    is_practice_visible: q.is_practice_visible,
  }));

  const certificates = ((certRes.data ?? []) as Array<{
    id: string;
    student_id: string;
    title: string;
    verification_code: string;
    issued_at: string;
    profiles:
      | { full_name: string; register_number: string | null }
      | Array<{ full_name: string; register_number: string | null }>
      | null;
    subjects: { code: string; name: string } | Array<{ code: string; name: string }> | null;
  }>).map((c) => {
    const stu = unwrapOne(c.profiles);
    const subj = unwrapOne(c.subjects);
    return {
      id: c.id,
      student_id: c.student_id,
      student_name: stu?.full_name ?? "Student",
      register_number: stu?.register_number ?? null,
      subject_label: subj ? `${subj.code} · ${subj.name}` : null,
      title: c.title,
      verification_code: c.verification_code,
      issued_at: c.issued_at,
    };
  });

  const auditLogs = ((auditRes.data ?? []) as Array<{
    id: string;
    actor_role: string | null;
    action: string;
    resource_type: string;
    resource_id: string | null;
    details: Record<string, unknown>;
    created_at: string;
    profiles: { full_name: string } | Array<{ full_name: string }> | null;
  }>).map((a) => ({
    id: a.id,
    actor_name: unwrapOne(a.profiles)?.full_name ?? "System",
    actor_role: a.actor_role ?? "system",
    action: a.action,
    resource_type: a.resource_type,
    resource_id: a.resource_id,
    created_at: a.created_at,
  }));

  return {
    role: profile.role,
    profile,
    resources,
    questionBank,
    certificates,
    subjects: (subjRes.data ?? []) as ExtendedWorkspacePayload["subjects"],
    departments: (deptRes.data ?? []) as Department[],
    batches: (batchRes.data ?? []) as ExtendedWorkspacePayload["batches"],
    students: (stuRes.data ?? []) as ExtendedWorkspacePayload["students"],
    auditLogs,
    systemStatus: {
      supabaseConfigured: Boolean(
        process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
      ),
      serviceRoleConfigured: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
      codeRunnerConfigured: isCodeRunnerConfigured(),
      aiConfigured: isAiConfigured(),
      emailConfigured: isEmailProviderConfigured(),
      recentCronRuns: (cronRes.data ?? []) as ExtendedWorkspacePayload["systemStatus"]["recentCronRuns"],
    },
  };
}
