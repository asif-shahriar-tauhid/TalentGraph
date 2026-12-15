import type { z } from "zod";
import config from "../config";

export type LlmProviderName = "gemini" | "groq" | "openrouter";
export type LlmTaskType = "extraction" | "comparison";

export interface LlmJsonCallOptions<T> {
  task: LlmTaskType;
  systemPrompt: string;
  userPrompt: string;
  /** Trimmed prompt used automatically if extraction falls back to tighter-TPM providers. */
  fallbackUserPrompt?: string;
  schema: z.ZodType<T>;
  temperature?: number;
  maxOutputTokens?: number;
  timeoutMs?: number;
  /** Override backoff delays in ms (useful for unit tests). */
  retryDelaysMs?: number[];
}

export interface LlmJsonCallResult<T> {
  data: T;
  provider: LlmProviderName;
  model: string;
  isFallbackScored: boolean;
}

class LlmProviderHttpError extends Error {
  constructor(
    public readonly provider: LlmProviderName,
    public readonly status: number,
    message: string,
  ) {
    super(`[${provider}] HTTP ${status}: ${message}`);
    this.name = "LlmProviderHttpError";
  }

  get isRetryable(): boolean {
    return this.status === 429 || this.status === 500 || this.status === 502 || this.status === 503 || this.status === 504;
  }
}

const DEFAULT_EXTRACTION_RETRY_DELAYS = [5_000, 15_000, 45_000];
const DEFAULT_COMPARISON_RETRY_DELAYS = [1_500];

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export const extractJsonText = (raw: string): string => {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced?.[1]?.trim() ?? trimmed;

  const firstObj = candidate.indexOf("{");
  const lastObj = candidate.lastIndexOf("}");
  if (firstObj !== -1 && lastObj > firstObj) {
    return candidate.slice(firstObj, lastObj + 1);
  }

  const firstArr = candidate.indexOf("[");
  const lastArr = candidate.lastIndexOf("]");
  if (firstArr !== -1 && lastArr > firstArr) {
    return candidate.slice(firstArr, lastArr + 1);
  }

  return candidate;
};

const getProviderModel = (provider: LlmProviderName): string => {
  switch (provider) {
    case "gemini":
      return config.gemini_model;
    case "groq":
      return config.groq_model;
    case "openrouter":
      return config.openrouter_model;
  }
};

const isProviderConfigured = (provider: LlmProviderName): boolean => {
  switch (provider) {
    case "gemini":
      return Boolean(config.gemini_api_key.trim());
    case "groq":
      return Boolean(config.groq_api_key.trim());
    case "openrouter":
      return Boolean(config.openrouter_api_key.trim());
  }
};

const getProviderOrder = (task: LlmTaskType): LlmProviderName[] => {
  const order: LlmProviderName[] =
    task === "extraction"
      ? ["gemini", "openrouter", "groq"]
      : ["groq", "gemini", "openrouter"];
  return order.filter(isProviderConfigured);
};

const callGemini = async (params: {
  model: string;
  systemPrompt: string;
  userPrompt: string;
  temperature: number;
  maxOutputTokens: number;
  timeoutMs: number;
}): Promise<string> => {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(params.model)}:generateContent`;

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": config.gemini_api_key.trim(),
    },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: params.systemPrompt }],
      },
      contents: [
        {
          role: "user",
          parts: [{ text: params.userPrompt }],
        },
      ],
      generationConfig: {
        temperature: params.temperature,
        maxOutputTokens: params.maxOutputTokens,
        responseMimeType: "application/json",
      },
    }),
    signal: AbortSignal.timeout(params.timeoutMs),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new LlmProviderHttpError("gemini", response.status, errText.slice(0, 400));
  }

  const json = (await response.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };

  const text = json.candidates?.[0]?.content?.parts
    ?.map((p) => p.text ?? "")
    .join("")
    .trim();

  if (!text) {
    throw new Error("[gemini] Returned empty response content.");
  }

  return text;
};

const callOpenAiCompatible = async (params: {
  provider: "groq" | "openrouter";
  endpoint: string;
  apiKey: string;
  model: string;
  systemPrompt: string;
  userPrompt: string;
  temperature: number;
  maxOutputTokens: number;
  timeoutMs: number;
  useJsonMode?: boolean;
}): Promise<string> => {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${params.apiKey}`,
  };

  if (params.provider === "openrouter") {
    headers["HTTP-Referer"] = config.frontend_url;
    headers["X-Title"] = "TalentGraph";
  }

  const body: Record<string, unknown> = {
    model: params.model,
    temperature: params.temperature,
    max_tokens: params.maxOutputTokens,
    messages: [
      { role: "system", content: params.systemPrompt },
      { role: "user", content: params.userPrompt },
    ],
  };

  if (params.useJsonMode !== false) {
    body.response_format = { type: "json_object" };
  }

  const response = await fetch(params.endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(params.timeoutMs),
  });

  // Some models reject response_format=json_object with HTTP 400; retry once without it.
  if (!response.ok && response.status === 400 && params.useJsonMode !== false) {
    return callOpenAiCompatible({ ...params, useJsonMode: false });
  }

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new LlmProviderHttpError(params.provider, response.status, errText.slice(0, 400));
  }

  const json = (await response.json()) as {
    choices?: Array<{
      message?: { content?: string | null };
    }>;
  };

  const text = json.choices?.[0]?.message?.content?.trim();
  if (!text) {
    throw new Error(`[${params.provider}] Returned empty response content.`);
  }

  return text;
};

const invokeProviderRaw = async (
  provider: LlmProviderName,
  model: string,
  systemPrompt: string,
  userPrompt: string,
  temperature: number,
  maxOutputTokens: number,
  timeoutMs: number,
): Promise<string> => {
  if (provider === "gemini") {
    return callGemini({
      model,
      systemPrompt,
      userPrompt,
      temperature,
      maxOutputTokens,
      timeoutMs,
    });
  }

  if (provider === "groq") {
    return callOpenAiCompatible({
      provider: "groq",
      endpoint: "https://api.groq.com/openai/v1/chat/completions",
      apiKey: config.groq_api_key.trim(),
      model,
      systemPrompt,
      userPrompt,
      temperature,
      maxOutputTokens,
      timeoutMs,
    });
  }

  return callOpenAiCompatible({
    provider: "openrouter",
    endpoint: "https://openrouter.ai/api/v1/chat/completions",
    apiKey: config.openrouter_api_key.trim(),
    model,
    systemPrompt,
    userPrompt,
    temperature,
    maxOutputTokens,
    timeoutMs,
  });
};

const invokeWithBackoff = async (
  provider: LlmProviderName,
  model: string,
  systemPrompt: string,
  userPrompt: string,
  temperature: number,
  maxOutputTokens: number,
  timeoutMs: number,
  retryDelaysMs: number[],
): Promise<string> => {
  let attempt = 0;
  while (true) {
    try {
      return await invokeProviderRaw(
        provider,
        model,
        systemPrompt,
        userPrompt,
        temperature,
        maxOutputTokens,
        timeoutMs,
      );
    } catch (error) {
      const isRetryable =
        error instanceof LlmProviderHttpError
          ? error.isRetryable
          : error instanceof Error && error.name === "TimeoutError";

      if (!isRetryable || attempt >= retryDelaysMs.length) {
        throw error;
      }

      const delay = retryDelaysMs[attempt]!;
      attempt += 1;
      await sleep(delay);
    }
  }
};

const parseAndValidate = <T>(
  rawText: string,
  schema: z.ZodType<T>,
): { ok: true; data: T } | { ok: false; errorMessage: string } => {
  try {
    const cleaned = extractJsonText(rawText);
    const parsedJson = JSON.parse(cleaned);
    const validated = schema.safeParse(parsedJson);
    if (validated.success) {
      return { ok: true, data: validated.data };
    }
    const issues = validated.error.issues
      .slice(0, 6)
      .map((i) => `${i.path.join(".") || "root"}: ${i.message}`)
      .join("; ");
    return { ok: false, errorMessage: `Schema validation failed: ${issues}` };
  } catch (err) {
    return {
      ok: false,
      errorMessage: `Invalid JSON: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
};

export const generateStructuredJson = async <T>(
  options: LlmJsonCallOptions<T>,
): Promise<LlmJsonCallResult<T>> => {
  const providers = getProviderOrder(options.task);
  if (providers.length === 0) {
    throw new Error(
      "No LLM provider API keys are configured. Set GEMINI_API_KEY and/or GROQ_API_KEY in Backend/.env.",
    );
  }

  const temperature = options.temperature ?? (options.task === "extraction" ? 0 : 0.2);
  const maxOutputTokens =
    options.maxOutputTokens ?? (options.task === "extraction" ? 8192 : 4096);
  const timeoutMs = options.timeoutMs ?? 60_000;
  const primaryProvider = providers[0]!;
  const errors: string[] = [];

  for (const provider of providers) {
    const model = getProviderModel(provider);
    const isFallback = provider !== primaryProvider;
    const promptForProvider =
      options.task === "extraction" && isFallback && options.fallbackUserPrompt
        ? options.fallbackUserPrompt
        : options.userPrompt;

    // Give primary provider full exponential backoff retries; fallbacks get at most 1 short retry.
    const retryDelays =
      options.retryDelaysMs ??
      (isFallback
        ? [2_000]
        : options.task === "extraction"
          ? DEFAULT_EXTRACTION_RETRY_DELAYS
          : DEFAULT_COMPARISON_RETRY_DELAYS);

    try {
      const firstRaw = await invokeWithBackoff(
        provider,
        model,
        options.systemPrompt,
        promptForProvider,
        temperature,
        maxOutputTokens,
        timeoutMs,
        retryDelays,
      );

      const firstCheck = parseAndValidate(firstRaw, options.schema);
      if (firstCheck.ok) {
        return {
          data: firstCheck.data,
          provider,
          model,
          isFallbackScored: isFallback,
        };
      }

      // Single auto-repair retry on malformed/schema-invalid JSON.
      const repairPrompt = [
        promptForProvider,
        "",
        "Your previous JSON output failed validation:",
        firstCheck.errorMessage,
        "Return ONLY a single valid JSON object matching the exact schema with no markdown fences or extra text.",
      ].join("\n");

      const repairedRaw = await invokeWithBackoff(
        provider,
        model,
        options.systemPrompt,
        repairPrompt,
        0,
        maxOutputTokens,
        timeoutMs,
        [1_000],
      );

      const secondCheck = parseAndValidate(repairedRaw, options.schema);
      if (secondCheck.ok) {
        return {
          data: secondCheck.data,
          provider,
          model,
          isFallbackScored: isFallback,
        };
      }

      errors.push(`${provider}(${model}): ${secondCheck.errorMessage}`);
    } catch (err) {
      errors.push(
        `${provider}(${model}): ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  throw new Error(`All configured LLM providers failed:\n - ${errors.join("\n - ")}`);
};

export const LlmAdapter = {
  generateStructuredJson,
  extractJsonText,
};