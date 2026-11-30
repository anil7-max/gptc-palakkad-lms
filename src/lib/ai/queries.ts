import type { SupabaseClient } from "@supabase/supabase-js";
import type { AiWorkspacePayload, Profile } from "@/types/domain";
import { getDailyTokenBudget, isAiConfigured } from "@/lib/ai/client";

export async function getAiWorkspaceData(
  supabase: SupabaseClient,
  profile: Profile
): Promise<AiWorkspacePayload> {
  const utcDayStart = new Date();
  utcDayStart.setUTCHours(0, 0, 0, 0);

  const [sessionsRes, labsRes, assignRes, usageTodayRes, usageSummaryRes] =
    await Promise.all([
      supabase
        .from("ai_chat_sessions")
        .select(
          "id, topic, mode, hint_level, title, linked_lab_program_id, linked_assignment_id, updated_at"
        )
        .eq("user_id", profile.id)
        .order("updated_at", { ascending: false })
        .limit(20),
      supabase
        .from("lab_programs")
        .select("id, title")
        .order("program_number", { ascending: true }),
      supabase
        .from("assignments")
        .select("id, title")
        .order("due_at", { ascending: true }),
      supabase
        .from("ai_usage_logs")
        .select("total_tokens")
        .eq("user_id", profile.id)
        .gte("created_at", utcDayStart.toISOString()),
      supabase
        .from("ai_usage_logs")
        .select(
          "id, mode, topic, total_tokens, matched_graded_task, guardrail_triggered, created_at"
        )
        .order("created_at", { ascending: false })
        .limit(20),
    ]);

  const sessions = (sessionsRes.data ?? []) as AiWorkspacePayload["sessions"];
  const firstSessionId = sessions[0]?.id ?? null;

  let activeMessages: AiWorkspacePayload["activeMessages"] = [];
  if (firstSessionId) {
    const { data: msgs } = await supabase
      .from("ai_messages")
      .select("id, session_id, role, content, hint_level, was_redacted, created_at")
      .eq("session_id", firstSessionId)
      .order("created_at", { ascending: true });
    activeMessages = (msgs ?? []) as AiWorkspacePayload["activeMessages"];
  }

  const tokensUsedToday = ((usageTodayRes.data ?? []) as Array<{ total_tokens: number }>).reduce(
    (sum, r) => sum + Number(r.total_tokens ?? 0),
    0
  );

  return {
    role: profile.role,
    profile,
    aiConfigured: isAiConfigured(),
    dailyTokenBudget: getDailyTokenBudget(),
    tokensUsedToday,
    sessions,
    activeMessages,
    gradedLabPrograms: (labsRes.data ?? []) as Array<{ id: string; title: string }>,
    gradedAssignments: (assignRes.data ?? []) as Array<{ id: string; title: string }>,
    usageSummary: (usageSummaryRes.data ?? []) as AiWorkspacePayload["usageSummary"],
  };
}
