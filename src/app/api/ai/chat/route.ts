import { NextRequest, NextResponse } from "next/server";
import { getSessionProfile } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";
import { aiChatSchema } from "@/lib/validation/schemas";
import { checkRateLimit } from "@/lib/security/rate-limit";
import {
  AiNotConfiguredError,
  generatePedagogicalReply,
  getDailyTokenBudget,
  isAiConfigured,
} from "@/lib/ai/client";
import {
  buildPedagogicalSystemPrompt,
  detectGradedTaskMatch,
  detectPromptInjection,
  isFullSolutionRequest,
  sanitizeAssistantOutput,
  type GradedTaskRef,
  type HintLevel,
} from "@/lib/ai/guardrails";

export async function POST(request: NextRequest) {
  const { profile, error } = await getSessionProfile();
  if (!profile) {
    return NextResponse.json({ error: error ?? "Authentication required." }, { status: 401 });
  }

  const rate = checkRateLimit(`ai:${profile.id}`, 15, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "AI assistant rate limit reached. Please wait a minute before asking again." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = aiChatSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid AI prompt payload." },
      { status: 400 }
    );
  }

  const supabase = await createSupabaseServerClient();

  // Check persistent daily token budget
  const utcDayStart = new Date();
  utcDayStart.setUTCHours(0, 0, 0, 0);
  const { data: todayUsage } = await supabase
    .from("ai_usage_logs")
    .select("total_tokens")
    .eq("user_id", profile.id)
    .gte("created_at", utcDayStart.toISOString());

  const tokensUsedToday = ((todayUsage ?? []) as Array<{ total_tokens: number }>).reduce(
    (sum, r) => sum + Number(r.total_tokens ?? 0),
    0
  );
  const dailyBudget = getDailyTokenBudget();
  if (tokensUsedToday >= dailyBudget) {
    return NextResponse.json(
      { error: `Daily token budget (${dailyBudget.toLocaleString("en-IN")}) reached. Resets at 00:00 UTC.` },
      { status: 429 }
    );
  }

  // Layer 1 Guardrail: Prompt Injection Detection
  const injection = detectPromptInjection(parsed.data.prompt);
  if (injection.isInjection) {
    await supabase.from("ai_usage_logs").insert({
      user_id: profile.id,
      session_id: parsed.data.session_id ?? null,
      mode: parsed.data.mode,
      topic: parsed.data.topic,
      prompt_tokens: 0,
      completion_tokens: 0,
      total_tokens: 0,
      matched_graded_task: false,
      guardrail_triggered: "prompt_injection_blocked",
    });

    return NextResponse.json(
      {
        error:
          "Request blocked by academic integrity guardrails. Ask about concepts, compiler errors, or debugging steps instead.",
      },
      { status: 422 }
    );
  }

  if (!isAiConfigured()) {
    return NextResponse.json(
      {
        error:
          "AI Learning Assistant is not configured on the server. Set GEMINI_API_KEY in .env.local.",
      },
      { status: 503 }
    );
  }

  // Fetch active graded tasks visible to this user via RLS
  const [labsRes, assignRes] = await Promise.all([
    supabase.from("lab_programs").select("id, title"),
    supabase.from("assignments").select("id, title"),
  ]);

  const activeTasks: GradedTaskRef[] = [
    ...((labsRes.data ?? []) as Array<{ id: string; title: string }>).map((l) => ({
      id: l.id,
      title: l.title,
      source: "lab_program" as const,
    })),
    ...((assignRes.data ?? []) as Array<{ id: string; title: string }>).map((a) => ({
      id: a.id,
      title: a.title,
      source: "assignment" as const,
    })),
  ];

  const linkedId =
    parsed.data.linked_lab_program_id ?? parsed.data.linked_assignment_id ?? null;
  const match = detectGradedTaskMatch(parsed.data.prompt, activeTasks, linkedId);
  const fullSolutionAsked = isFullSolutionRequest(parsed.data.prompt);
  const enforceScaffold = match.matched || fullSolutionAsked;
  const hintLevel = parsed.data.hint_level as HintLevel;

  // Ensure session exists
  let sessionId = parsed.data.session_id ?? null;
  if (!sessionId) {
    const titleSnippet = parsed.data.prompt.slice(0, 64);
    const { data: newSession, error: sessErr } = await supabase
      .from("ai_chat_sessions")
      .insert({
        user_id: profile.id,
        topic: parsed.data.topic,
        mode: parsed.data.mode,
        hint_level: hintLevel,
        linked_lab_program_id: parsed.data.linked_lab_program_id ?? null,
        linked_assignment_id: parsed.data.linked_assignment_id ?? null,
        title: titleSnippet,
      })
      .select("id")
      .single();

    if (sessErr || !newSession) {
      return NextResponse.json({ error: "Failed to create AI session." }, { status: 500 });
    }
    sessionId = newSession.id;
  } else {
    await supabase
      .from("ai_chat_sessions")
      .update({
        mode: parsed.data.mode,
        topic: parsed.data.topic,
        hint_level: hintLevel,
        updated_at: new Date().toISOString(),
      })
      .eq("id", sessionId)
      .eq("user_id", profile.id);
  }

  const { data: prevMsgs } = await supabase
    .from("ai_messages")
    .select("role, content")
    .eq("session_id", sessionId)
    .order("created_at", { ascending: true })
    .limit(10);

  const systemPrompt = buildPedagogicalSystemPrompt({
    topic: parsed.data.topic,
    mode: parsed.data.mode,
    hintLevel,
    matchedGradedTitles: match.matchedTitles,
  });

  try {
    const reply = await generatePedagogicalReply({
      systemPrompt,
      studentPrompt: parsed.data.prompt,
      history: (prevMsgs ?? []) as Array<{ role: "user" | "assistant"; content: string }>,
    });

    const sanitized = sanitizeAssistantOutput({
      text: reply.text,
      matchedGradedTask: enforceScaffold,
      hintLevel,
    });

    await supabase.from("ai_messages").insert([
      {
        session_id: sessionId,
        role: "user",
        content: parsed.data.prompt,
        hint_level: hintLevel,
        was_redacted: false,
      },
      {
        session_id: sessionId,
        role: "assistant",
        content: sanitized.text,
        hint_level: hintLevel,
        was_redacted: sanitized.wasRedacted,
      },
    ]);

    await supabase.from("ai_usage_logs").insert({
      user_id: profile.id,
      session_id: sessionId,
      mode: parsed.data.mode,
      topic: parsed.data.topic,
      prompt_tokens: reply.promptTokens,
      completion_tokens: reply.completionTokens,
      total_tokens: reply.totalTokens,
      matched_graded_task: match.matched,
      guardrail_triggered: sanitized.wasRedacted
        ? "graded_solution_redacted"
        : enforceScaffold
          ? "progressive_hint_enforced"
          : null,
      model_name: reply.modelName,
    });

    return NextResponse.json({
      ok: true,
      sessionId,
      reply: sanitized.text,
      wasRedacted: sanitized.wasRedacted,
      matchedGradedTitles: match.matchedTitles,
      tokensUsed: reply.totalTokens,
      tokensUsedToday: tokensUsedToday + reply.totalTokens,
    });
  } catch (err) {
    if (err instanceof AiNotConfiguredError) {
      return NextResponse.json({ error: err.message }, { status: 503 });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "AI generation failed." },
      { status: 502 }
    );
  }
}
