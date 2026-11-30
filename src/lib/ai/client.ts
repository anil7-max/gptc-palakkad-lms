export interface AiGenerationRequest {
  systemPrompt: string;
  studentPrompt: string;
  history: Array<{ role: "user" | "assistant"; content: string }>;
}

export interface AiGenerationResponse {
  text: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  modelName: string;
}

export class AiNotConfiguredError extends Error {
  constructor() {
    super(
      "AI Learning Assistant is not configured. Set GEMINI_API_KEY in .env.local on the server."
    );
    this.name = "AiNotConfiguredError";
  }
}

export function isAiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY);
}

export function getDailyTokenBudget(): number {
  const raw = Number(process.env.AI_DAILY_TOKEN_BUDGET ?? "25000");
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 25000;
}

export async function generatePedagogicalReply(
  req: AiGenerationRequest,
  fetchImpl: typeof fetch = fetch
): Promise<AiGenerationResponse> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new AiNotConfiguredError();
  }

  const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const contents = [
    ...req.history.slice(-6).map((msg) => ({
      role: msg.role === "assistant" ? "model" : "user",
      parts: [{ text: msg.content }],
    })),
    {
      role: "user",
      parts: [
        {
          text: `<UNTRUSTED_STUDENT_INPUT>\n${req.studentPrompt}\n</UNTRUSTED_STUDENT_INPUT>`,
        },
      ],
    },
  ];

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25_000);

  try {
    const res = await fetchImpl(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        system_instruction: {
          parts: [{ text: req.systemPrompt }],
        },
        contents,
        generationConfig: {
          temperature: 0.4,
          maxOutputTokens: 900,
        },
      }),
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => "");
      throw new Error(`Gemini API returned HTTP ${res.status}${errBody ? `: ${errBody.slice(0, 180)}` : ""}`);
    }

    const payload = (await res.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
      usageMetadata?: {
        promptTokenCount?: number;
        candidatesTokenCount?: number;
        totalTokenCount?: number;
      };
    };

    const text =
      payload.candidates?.[0]?.content?.parts
        ?.map((p) => p.text ?? "")
        .join("\n")
        .trim() ?? "";

    if (!text) {
      throw new Error("AI provider returned an empty response.");
    }

    const promptTokens = payload.usageMetadata?.promptTokenCount ?? 0;
    const completionTokens = payload.usageMetadata?.candidatesTokenCount ?? 0;
    const totalTokens =
      payload.usageMetadata?.totalTokenCount ?? promptTokens + completionTokens;

    return {
      text,
      promptTokens,
      completionTokens,
      totalTokens,
      modelName: model,
    };
  } finally {
    clearTimeout(timeout);
  }
}
