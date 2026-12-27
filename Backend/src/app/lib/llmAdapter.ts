import type { z } from "zod";
import config from "../config";
import { type Clock, systemClock } from "../shared/clock";

export type LlmProviderName = "gemini" | "groq" | "openrouter";
export type LlmTaskType = "extraction" | "comparison";
export type LlmKeyTier = "primary" | "backup";

export const DEFAULT_GEMINI_MODEL = "gemini-4-hydrogen";
export const GEMINI_FALLBACK_MODELS = [
  "gemini-4-hydrogen",
  "gemini-3.8-flash",
  "gemini-3.6-flash",
  "gemini-3-flash-preview",
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
] as const;
export const GEMINI_CHAT_FALLBACK_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
] as const;
const PROTECTED_EXTRACTION_GEMINI_MODELS = new Set<string>([
  "gemini-4-hydrogen",
  "gemini-3.8-flash",
  "gemini-3.6-flash",
  "gemini-3-flash-preview",
]);
export const GEMINI_TRANSIENT_RETRY_DELAYS = [1_200];
export const GROQ_COMPACT_PROMPT_THRESHOLD_CHARS = 20_000;

export const DEFAULT_PER_CALL_TIMEOUT_MS = 20_000;
export const DEFAULT_COMPARISON_PER_CALL_TIMEOUT_MS = 12_000;
export const DEFAULT_CHAT_PER_CALL_TIMEOUT_MS = 12_000;
export const DEFAULT_LITE_JSON_TEMPERATURE = 0.3;
export const DEFAULT_LITE_JSON_MAX_OUTPUT_TOKENS = 4096;
export const DEFAULT_LITE_JSON_PER_CALL_TIMEOUT_MS = 15_000;
export const DEFAULT_OVERALL_EXTRACTION_TIMEOUT_MS = 120_000;
export const DEFAULT_OVERALL_COMPARISON_TIMEOUT_MS = 45_000;
export const DEFAULT_OVERALL_CHAT_TIMEOUT_MS = 25_000;
export const DEFAULT_OVERALL_LITE_JSON_TIMEOUT_MS = 35_000;
export const DEFAULT_MAX_RESPONSE_BYTES = 2 * 1024 * 1024; // 2 MiB
export const MAX_ERROR_BODY_BYTES = 8 * 1024; // 8 KiB
export const MAX_REPAIR_ERROR_CHARS = 600;
export const DEFAULT_RETRY_JITTER_RATIO = 0.2;

export const PROVIDER_MAX_PROMPT_CHARS: Record<LlmProviderName, number> = {
  gemini: 80_000,
  openrouter: 80_000,
  groq: GROQ_COMPACT_PROMPT_THRESHOLD_CHARS,
};

export type LlmChatMessage = {
  role: "user" | "assistant";
  content: string;
};

export interface LlmAdapterConfig {
  geminiApiKey: string;
  geminiFallbackApiKey: string;
  geminiModel: string;
  geminiChatModels?: string[];
  groqApiKey: string;
  groqFallbackApiKey: string;
  groqModel: string;
  openrouterApiKey: string;
  openrouterFallbackApiKey: string;
  openrouterModel: string;
  frontendUrl: string;
}

export interface LlmChatCallOptions {
  systemPrompt: string;
  messages: LlmChatMessage[];
  temperature?: number;
  maxOutputTokens?: number;
  timeoutMs?: number;
  overallTimeoutMs?: number;
  maxResponseBytes?: number;
  retryJitterRatio?: number;
  retryDelaysMs?: number[];
  sleepFn?: (ms: number) => Promise<void>;
  clock?: Clock;
  randomFn?: () => number;
  fetchFn?: typeof globalThis.fetch;
  adapterConfig?: Partial<LlmAdapterConfig>;
}

export interface LlmChatCallResult {
  text: string;
  provider: LlmProviderName;
  model: string;
  isFallbackScored: boolean;
  keyTier?: LlmKeyTier;
}

export interface LlmJsonCallOptions<T> {
  task: LlmTaskType;
  systemPrompt: string;
  userPrompt: string;
  /** Compact prompt used automatically for tighter-TPM providers like Groq when `userPrompt.length > 20_000`, or on HTTP 413 retry for any provider. */
  compactUserPrompt?: string;
  /** Backward-compatible alias for `compactUserPrompt`. */
  fallbackUserPrompt?: string;
  schema: z.ZodType<T>;
  temperature?: number;
  maxOutputTokens?: number;
  timeoutMs?: number;
  /** Single overall deadline across the entire provider/model/retry chain. */
  overallTimeoutMs?: number;
  /** Maximum response body size in bytes before cancelling the stream. */
  maxResponseBytes?: number;
  /** Maximum characters allowed for repair prompts (defaults to provider limit). */
  maxRepairPromptChars?: number;
  /** Symmetric jitter ratio in [0, 1] applied to retry backoffs (default 0.2). */
  retryJitterRatio?: number;
  /** Override backoff delays in ms (useful for unit tests). */
  retryDelaysMs?: number[];
  /** Override sleep implementation (useful for unit tests). */
  sleepFn?: (ms: number) => Promise<void>;
  /** Injectable clock for deadline enforcement (defaults to systemClock). */
  clock?: Clock;
  /** Injectable PRNG in [0, 1) for retry jitter (defaults to Math.random). */
  randomFn?: () => number;
  /** Injectable fetch implementation (defaults to globalThis.fetch). */
  fetchFn?: typeof globalThis.fetch;
  /** Injectable provider config overrides (defaults to app config). */
  adapterConfig?: Partial<LlmAdapterConfig>;
}

export interface LlmJsonCallResult<T> {
  data: T;
  provider: LlmProviderName;
  model: string;
  isFallbackScored: boolean;
  keyTier?: LlmKeyTier;
}

export type LlmLiteJsonCallOptions<T> = Omit<LlmJsonCallOptions<T>, "task">;

export class LlmDeadlineExceededError extends Error {
  constructor(overallTimeoutMs: number) {
    super(`LLM provider chain exceeded overall deadline of ${overallTimeoutMs}ms.`);
    this.name = "LlmDeadlineExceededError";
  }
}

export class LlmResponseSizeError extends Error {
  constructor(provider: LlmProviderName, maxBytes: number) {
    super(`[${provider}] Response exceeded maximum size limit of ${maxBytes} bytes.`);
    this.name = "LlmResponseSizeError";
  }
}

class LlmProviderHttpError extends Error {
  public readonly isAuthError: boolean;

  constructor(
    public readonly provider: LlmProviderName,
    public readonly status: number,
    message: string,
  ) {
    super(`[${provider}] HTTP ${status}: ${message}`);
    this.name = "LlmProviderHttpError";
    this.isAuthError = isInvalidApiKeyError(status, message);
  }

  get isTransient(): boolean {
    return (
      this.status === 500 ||
      this.status === 502 ||
      this.status === 503 ||
      this.status === 504
    );
  }

  get isRetryable(): boolean {
    return !this.isAuthError && (this.status === 429 || this.isTransient);
  }
}

const DEFAULT_EXTRACTION_RETRY_DELAYS = [5_000, 15_000, 45_000];
const DEFAULT_COMPARISON_RETRY_DELAYS = [1_500];

const INVALID_KEY_PATTERN =
  /api[_\s-]*key[_\s-]*(?:not[_\s-]*valid|invalid|expired|missing|revoked)|api_key_invalid|invalid[_\s-]*api[_\s-]*key|invalid[_\s-]*key|unauthorized|authentication[_\s-]*failed|invalid[_\s-]*credentials|incorrect[_\s-]*api[_\s-]*key/i;

const JSON_MODE_UNSUPPORTED_PATTERN =
  /response_format|json_object|json[_\s-]*mode|structured[_\s-]*output/i;

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

const resolveAdapterConfig = (overrides?: Partial<LlmAdapterConfig>): LlmAdapterConfig => ({
  geminiApiKey: overrides?.geminiApiKey ?? config.gemini_api_key,
  geminiFallbackApiKey: overrides?.geminiFallbackApiKey ?? config.gemini_api_key_fallback,
  geminiModel: overrides?.geminiModel ?? config.gemini_model,
  geminiChatModels: overrides?.geminiChatModels ?? config.gemini_chat_models,
  groqApiKey: overrides?.groqApiKey ?? config.groq_api_key,
  groqFallbackApiKey: overrides?.groqFallbackApiKey ?? config.groq_api_key_fallback,
  groqModel: overrides?.groqModel ?? config.groq_model,
  openrouterApiKey: overrides?.openrouterApiKey ?? config.openrouter_api_key,
  openrouterFallbackApiKey:
    overrides?.openrouterFallbackApiKey ?? config.openrouter_api_key_fallback,
  openrouterModel: overrides?.openrouterModel ?? config.openrouter_model,
  frontendUrl: overrides?.frontendUrl ?? config.frontend_url,
});

export const isInvalidApiKeyError = (status: number, errorBody: string): boolean => {
  if (status === 401 || status === 403) return true;
  if (status === 400 && INVALID_KEY_PATTERN.test(errorBody)) return true;
  return false;
};

export const isJsonModeUnsupportedError = (status: number, errorBody: string): boolean => {
  if (status !== 400) return false;
  if (isInvalidApiKeyError(status, errorBody)) return false;
  return JSON_MODE_UNSUPPORTED_PATTERN.test(errorBody);
};

export const computeJitteredDelayMs = (
  baseMs: number,
  jitterRatio = DEFAULT_RETRY_JITTER_RATIO,
  randomFn: () => number = Math.random,
): number => {
  if (!Number.isFinite(baseMs) || baseMs <= 0) return 0;
  const clampedRatio = Math.min(1, Math.max(0, Number.isFinite(jitterRatio) ? jitterRatio : 0));
  if (clampedRatio === 0) return Math.round(baseMs);
  const sample = Math.min(1, Math.max(0, randomFn()));
  const offset = (sample * 2 - 1) * baseMs * clampedRatio;
  return Math.max(0, Math.round(baseMs + offset));
};

const tryParseJson = (text: string): boolean => {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
};

export const extractJsonText = (raw: string): string => {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return "";

  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fenced?.[1] ?? trimmed).trim();
  if (!candidate) return "";

  // Parse valid JSON objects, arrays, or primitives directly without destructive slicing.
  if (tryParseJson(candidate)) {
    return candidate;
  }

  const firstObj = candidate.indexOf("{");
  const lastObj = candidate.lastIndexOf("}");
  const objSlice =
    firstObj !== -1 && lastObj > firstObj ? candidate.slice(firstObj, lastObj + 1) : null;

  const firstArr = candidate.indexOf("[");
  const lastArr = candidate.lastIndexOf("]");
  const arrSlice =
    firstArr !== -1 && lastArr > firstArr ? candidate.slice(firstArr, lastArr + 1) : null;

  const orderedSlices: string[] = [];
  if (arrSlice && objSlice) {
    if (firstArr < firstObj) {
      orderedSlices.push(arrSlice, objSlice);
    } else {
      orderedSlices.push(objSlice, arrSlice);
    }
  } else if (arrSlice) {
    orderedSlices.push(arrSlice);
  } else if (objSlice) {
    orderedSlices.push(objSlice);
  }

  for (const slice of orderedSlices) {
    if (tryParseJson(slice)) {
      return slice;
    }
  }

  return orderedSlices[0] ?? candidate;
};

export const buildBoundedRepairPrompt = (params: {
  basePrompt: string;
  compactPrompt?: string;
  errorMessage: string;
  maxChars: number;
}): string => {
  const safeMaxChars = Math.max(128, Math.floor(params.maxChars));
  const cappedError = params.errorMessage.trim().slice(0, MAX_REPAIR_ERROR_CHARS);
  const suffix = [
    "",
    "Your previous JSON output failed validation:",
    cappedError,
    "Return ONLY valid JSON matching the exact schema with no markdown fences or extra text.",
  ].join("\n");

  if (suffix.length >= safeMaxChars) {
    return suffix.slice(suffix.length - safeMaxChars);
  }

  const preferredBase =
    params.basePrompt.length + suffix.length <= safeMaxChars
      ? params.basePrompt
      : params.compactPrompt && params.compactPrompt.length + suffix.length <= safeMaxChars
        ? params.compactPrompt
        : params.compactPrompt && params.compactPrompt.length < params.basePrompt.length
          ? params.compactPrompt
          : params.basePrompt;

  const availableForBase = safeMaxChars - suffix.length;
  if (preferredBase.length <= availableForBase) {
    return `${preferredBase}${suffix}`;
  }

  const closingTag = "</UNTRUSTED_REPO_CODE>";
  const closingIdx = preferredBase.lastIndexOf(closingTag);
  const truncationNotice = "\n...[truncated for repair]...\n";

  if (closingIdx !== -1) {
    const tail = `${truncationNotice}${closingTag}`;
    if (tail.length <= availableForBase) {
      const headBudget = availableForBase - tail.length;
      return `${preferredBase.slice(0, headBudget)}${tail}${suffix}`;
    }
  }

  if (truncationNotice.length < availableForBase) {
    return `${preferredBase.slice(0, availableForBase - truncationNotice.length)}${truncationNotice}${suffix}`;
  }

  return `${preferredBase.slice(0, availableForBase)}${suffix}`;
};

const drainResponseBody = async (response: Response): Promise<void> => {
  try {
    if (response.body && !response.bodyUsed) {
      await response.body.cancel();
    }
  } catch {
    // Ignore stream cancellation errors during cleanup.
  }
};

const readResponseTextBounded = async (
  response: Response,
  provider: LlmProviderName,
  maxBytes: number,
  truncateOnLimit: boolean,
): Promise<string> => {
  const contentLengthHeader = response.headers.get("content-length");
  if (!truncateOnLimit && contentLengthHeader) {
    const declared = Number(contentLengthHeader);
    if (Number.isFinite(declared) && declared > maxBytes) {
      await drainResponseBody(response);
      throw new LlmResponseSizeError(provider, maxBytes);
    }
  }

  if (!response.body) {
    const text = await response.text().catch(() => "");
    const bytes = Buffer.byteLength(text, "utf8");
    if (!truncateOnLimit && bytes > maxBytes) {
      throw new LlmResponseSizeError(provider, maxBytes);
    }
    return truncateOnLimit ? text.slice(0, maxBytes) : text;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;

      if (totalBytes + value.byteLength > maxBytes) {
        if (truncateOnLimit) {
          const remaining = Math.max(0, maxBytes - totalBytes);
          if (remaining > 0) {
            chunks.push(value.subarray(0, remaining));
            totalBytes += remaining;
          }
          await reader.cancel().catch(() => {});
          break;
        }
        await reader.cancel().catch(() => {});
        throw new LlmResponseSizeError(provider, maxBytes);
      }

      chunks.push(value);
      totalBytes += value.byteLength;
    }
  } catch (err) {
    await reader.cancel().catch(() => {});
    throw err;
  } finally {
    reader.releaseLock();
  }

  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(combined);
};

const getModelsForProvider = (
  provider: LlmProviderName,
  adapterConfig: LlmAdapterConfig,
): string[] => {
  switch (provider) {
    case "gemini": {
      const primary = adapterConfig.geminiModel.trim() || DEFAULT_GEMINI_MODEL;
      return [primary, ...GEMINI_FALLBACK_MODELS.filter((m) => m !== primary)];
    }
    case "groq":
      return [adapterConfig.groqModel];
    case "openrouter":
      return [adapterConfig.openrouterModel];
  }
};

export const resolveGeminiChatModels = (
  adapterConfig: Pick<LlmAdapterConfig, "geminiChatModels">,
): string[] => {
  const seen = new Set<string>();
  const filtered: string[] = [];
  for (const raw of adapterConfig.geminiChatModels ?? []) {
    const model = raw.trim();
    if (!model || PROTECTED_EXTRACTION_GEMINI_MODELS.has(model) || seen.has(model)) {
      continue;
    }
    seen.add(model);
    filtered.push(model);
  }
  return filtered.length > 0 ? filtered : [...GEMINI_CHAT_FALLBACK_MODELS];
};

const getChatModelsForProvider = (
  provider: LlmProviderName,
  adapterConfig: LlmAdapterConfig,
): string[] => {
  switch (provider) {
    case "gemini":
      return resolveGeminiChatModels(adapterConfig);
    case "groq":
      return [adapterConfig.groqModel];
    case "openrouter":
      return [adapterConfig.openrouterModel];
  }
};

interface LlmProviderAttempt {
  provider: LlmProviderName;
  apiKey: string;
  keyTier: LlmKeyTier;
}

const getPrimaryKey = (
  provider: LlmProviderName,
  adapterConfig: LlmAdapterConfig,
): string => {
  switch (provider) {
    case "gemini":
      return adapterConfig.geminiApiKey.trim();
    case "groq":
      return adapterConfig.groqApiKey.trim();
    case "openrouter":
      return adapterConfig.openrouterApiKey.trim();
  }
};

const getFallbackKey = (
  provider: LlmProviderName,
  adapterConfig: LlmAdapterConfig,
): string => {
  switch (provider) {
    case "gemini":
      return adapterConfig.geminiFallbackApiKey.trim();
    case "groq":
      return adapterConfig.groqFallbackApiKey.trim();
    case "openrouter":
      return adapterConfig.openrouterFallbackApiKey.trim();
  }
};

const buildProviderAttemptOrder = (
  baseOrder: LlmProviderName[],
  adapterConfig: LlmAdapterConfig,
): LlmProviderAttempt[] => {
  const attempts: LlmProviderAttempt[] = [];

  for (const provider of baseOrder) {
    const primaryKey = getPrimaryKey(provider, adapterConfig);
    if (primaryKey) {
      attempts.push({ provider, apiKey: primaryKey, keyTier: "primary" });
    }
  }

  for (const provider of baseOrder) {
    const primaryKey = getPrimaryKey(provider, adapterConfig);
    const fallbackKey = getFallbackKey(provider, adapterConfig);
    if (fallbackKey && fallbackKey !== primaryKey) {
      attempts.push({ provider, apiKey: fallbackKey, keyTier: "backup" });
    }
  }

  return attempts;
};

const getProviderAttemptOrder = (
  task: LlmTaskType,
  adapterConfig: LlmAdapterConfig,
): LlmProviderAttempt[] => {
  const baseOrder: LlmProviderName[] =
    task === "extraction"
      ? ["gemini", "openrouter", "groq"]
      : ["gemini", "groq", "openrouter"];

  return buildProviderAttemptOrder(baseOrder, adapterConfig);
};

const getRemainingDeadlineMs = (
  deadlineAtMs: number,
  overallTimeoutMs: number,
  clock: Clock,
): number => {
  const remaining = deadlineAtMs - clock.nowMs();
  if (remaining <= 0) {
    throw new LlmDeadlineExceededError(overallTimeoutMs);
  }
  return remaining;
};

const callGemini = async (params: {
  model: string;
  systemPrompt: string;
  userPrompt: string;
  messages?: LlmChatMessage[];
  temperature: number;
  maxOutputTokens: number;
  timeoutMs: number;
  maxResponseBytes: number;
  apiKey: string;
  fetchFn: typeof globalThis.fetch;
  useJsonMode?: boolean;
}): Promise<string> => {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(params.model)}:generateContent`;
  const sourceMessages: LlmChatMessage[] = params.messages ?? [
    { role: "user", content: params.userPrompt },
  ];
  const generationConfig: Record<string, unknown> = {
    temperature: params.temperature,
    maxOutputTokens: params.maxOutputTokens,
  };
  if (params.useJsonMode !== false) {
    generationConfig.responseMimeType = "application/json";
  }

  const response = await params.fetchFn(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": params.apiKey,
    },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: params.systemPrompt }],
      },
      contents: sourceMessages.map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }],
      })),
      generationConfig,
    }),
    signal: AbortSignal.timeout(params.timeoutMs),
  });

  if (!response.ok) {
    const errText = await readResponseTextBounded(
      response,
      "gemini",
      MAX_ERROR_BODY_BYTES,
      true,
    ).catch(() => "");
    throw new LlmProviderHttpError("gemini", response.status, errText.slice(0, 400));
  }

  const rawBody = await readResponseTextBounded(
    response,
    "gemini",
    params.maxResponseBytes,
    false,
  );
  const json = JSON.parse(rawBody) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string; thought?: boolean }> };
    }>;
  };

  const text = json.candidates?.[0]?.content?.parts
    ?.filter((p) => p.thought !== true)
    .map((p) => p.text ?? "")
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
  frontendUrl: string;
  model: string;
  systemPrompt: string;
  userPrompt: string;
  messages?: LlmChatMessage[];
  temperature: number;
  maxOutputTokens: number;
  timeoutMs: number;
  deadlineAtMs: number;
  overallTimeoutMs: number;
  clock: Clock;
  maxResponseBytes: number;
  fetchFn: typeof globalThis.fetch;
  useJsonMode?: boolean;
}): Promise<string> => {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${params.apiKey}`,
  };

  if (params.provider === "openrouter") {
    headers["HTTP-Referer"] = params.frontendUrl;
    headers["X-Title"] = "TalentGraph";
  }

  const chatMessages = params.messages
    ? params.messages.map((m) => ({ role: m.role, content: m.content }))
    : [{ role: "user", content: params.userPrompt }];

  const body: Record<string, unknown> = {
    model: params.model,
    temperature: params.temperature,
    max_tokens: params.maxOutputTokens,
    messages: [{ role: "system", content: params.systemPrompt }, ...chatMessages],
  };

  if (params.useJsonMode !== false) {
    body.response_format = { type: "json_object" };
  }

  if (params.provider === "groq" && /^openai\/gpt-oss-/i.test(params.model)) {
    body.reasoning_effort = "low";
  }

  const remainingMs = getRemainingDeadlineMs(
    params.deadlineAtMs,
    params.overallTimeoutMs,
    params.clock,
  );
  const effectiveTimeoutMs = Math.max(1, Math.min(params.timeoutMs, remainingMs));

  const response = await params.fetchFn(params.endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(effectiveTimeoutMs),
  });

  if (!response.ok) {
    // Always drain failed response bodies before deciding whether to retry or throw.
    const errText = await readResponseTextBounded(
      response,
      params.provider,
      MAX_ERROR_BODY_BYTES,
      true,
    ).catch(() => "");

    // Retry once without response_format ONLY when the 400 error specifically rejects json_object/json mode.
    if (
      params.useJsonMode !== false &&
      isJsonModeUnsupportedError(response.status, errText)
    ) {
      return callOpenAiCompatible({ ...params, useJsonMode: false });
    }

    throw new LlmProviderHttpError(params.provider, response.status, errText.slice(0, 400));
  }

  const rawBody = await readResponseTextBounded(
    response,
    params.provider,
    params.maxResponseBytes,
    false,
  );
  const json = JSON.parse(rawBody) as {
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

const invokeProviderRaw = async (params: {
  provider: LlmProviderName;
  apiKey: string;
  frontendUrl: string;
  model: string;
  systemPrompt: string;
  userPrompt: string;
  messages?: LlmChatMessage[];
  useJsonMode?: boolean;
  temperature: number;
  maxOutputTokens: number;
  timeoutMs: number;
  deadlineAtMs: number;
  overallTimeoutMs: number;
  clock: Clock;
  maxResponseBytes: number;
  fetchFn: typeof globalThis.fetch;
}): Promise<string> => {
  const remainingMs = getRemainingDeadlineMs(
    params.deadlineAtMs,
    params.overallTimeoutMs,
    params.clock,
  );
  const effectiveTimeoutMs = Math.max(1, Math.min(params.timeoutMs, remainingMs));

  if (params.provider === "gemini") {
    return callGemini({
      model: params.model,
      systemPrompt: params.systemPrompt,
      userPrompt: params.userPrompt,
      messages: params.messages,
      useJsonMode: params.useJsonMode,
      temperature: params.temperature,
      maxOutputTokens: params.maxOutputTokens,
      timeoutMs: effectiveTimeoutMs,
      maxResponseBytes: params.maxResponseBytes,
      apiKey: params.apiKey,
      fetchFn: params.fetchFn,
    });
  }

  if (params.provider === "groq") {
    return callOpenAiCompatible({
      provider: "groq",
      endpoint: "https://api.groq.com/openai/v1/chat/completions",
      apiKey: params.apiKey,
      frontendUrl: params.frontendUrl,
      model: params.model,
      systemPrompt: params.systemPrompt,
      userPrompt: params.userPrompt,
      messages: params.messages,
      useJsonMode: params.useJsonMode,
      temperature: params.temperature,
      maxOutputTokens: params.maxOutputTokens,
      timeoutMs: effectiveTimeoutMs,
      deadlineAtMs: params.deadlineAtMs,
      overallTimeoutMs: params.overallTimeoutMs,
      clock: params.clock,
      maxResponseBytes: params.maxResponseBytes,
      fetchFn: params.fetchFn,
    });
  }

  return callOpenAiCompatible({
    provider: "openrouter",
    endpoint: "https://openrouter.ai/api/v1/chat/completions",
    apiKey: params.apiKey,
    frontendUrl: params.frontendUrl,
    model: params.model,
    systemPrompt: params.systemPrompt,
    userPrompt: params.userPrompt,
    messages: params.messages,
    useJsonMode: params.useJsonMode,
    temperature: params.temperature,
    maxOutputTokens: params.maxOutputTokens,
    timeoutMs: effectiveTimeoutMs,
    deadlineAtMs: params.deadlineAtMs,
    overallTimeoutMs: params.overallTimeoutMs,
    clock: params.clock,
    maxResponseBytes: params.maxResponseBytes,
    fetchFn: params.fetchFn,
  });
};

const invokeWithBackoff = async (params: {
  provider: LlmProviderName;
  apiKey: string;
  frontendUrl: string;
  model: string;
  systemPrompt: string;
  userPrompt: string;
  messages?: LlmChatMessage[];
  useJsonMode?: boolean;
  temperature: number;
  maxOutputTokens: number;
  timeoutMs: number;
  deadlineAtMs: number;
  overallTimeoutMs: number;
  clock: Clock;
  maxResponseBytes: number;
  fetchFn: typeof globalThis.fetch;
  retryDelaysMs: number[];
  retryOn429: boolean;
  retryJitterRatio: number;
  randomFn: () => number;
  sleepFn: (ms: number) => Promise<void>;
}): Promise<string> => {
  let attempt = 0;
  while (true) {
    // Enforce overall deadline before each attempt.
    getRemainingDeadlineMs(params.deadlineAtMs, params.overallTimeoutMs, params.clock);

    try {
      return await invokeProviderRaw({
        provider: params.provider,
        apiKey: params.apiKey,
        frontendUrl: params.frontendUrl,
        model: params.model,
        systemPrompt: params.systemPrompt,
        userPrompt: params.userPrompt,
        messages: params.messages,
        useJsonMode: params.useJsonMode,
        temperature: params.temperature,
        maxOutputTokens: params.maxOutputTokens,
        timeoutMs: params.timeoutMs,
        deadlineAtMs: params.deadlineAtMs,
        overallTimeoutMs: params.overallTimeoutMs,
        clock: params.clock,
        maxResponseBytes: params.maxResponseBytes,
        fetchFn: params.fetchFn,
      });
    } catch (error) {
      if (error instanceof LlmDeadlineExceededError) {
        throw error;
      }

      const remainingAfterAttempt = params.deadlineAtMs - params.clock.nowMs();
      if (remainingAfterAttempt <= 0) {
        throw new LlmDeadlineExceededError(params.overallTimeoutMs);
      }

      const isTimeout = error instanceof Error && error.name === "TimeoutError";
      const isRetryable =
        error instanceof LlmProviderHttpError
          ? params.retryOn429
            ? error.isRetryable
            : !error.isAuthError && error.isTransient
          : isTimeout && params.provider !== "gemini";

      if (!isRetryable || attempt >= params.retryDelaysMs.length) {
        throw error;
      }

      const baseDelay = params.retryDelaysMs[attempt]!;
      const delay = computeJitteredDelayMs(baseDelay, params.retryJitterRatio, params.randomFn);

      // Never sleep past the overall deadline.
      if (delay >= remainingAfterAttempt) {
        throw error;
      }

      attempt += 1;
      await params.sleepFn(delay);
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
  const adapterConfig = resolveAdapterConfig(options.adapterConfig);
  const attempts = getProviderAttemptOrder(options.task, adapterConfig);
  if (attempts.length === 0) {
    throw new Error(
      "No LLM provider API keys are configured. Set GEMINI_API_KEY, GROQ_API_KEY, or OPENROUTER_API_KEY (or their *_1 backup keys) in Backend/.env.",
    );
  }

  const clock = options.clock ?? systemClock;
  const fetchFn = options.fetchFn ?? ((...args: Parameters<typeof fetch>) => globalThis.fetch(...args));
  const randomFn = options.randomFn ?? Math.random;
  const retryJitterRatio = options.retryJitterRatio ?? DEFAULT_RETRY_JITTER_RATIO;
  const maxResponseBytes = options.maxResponseBytes ?? DEFAULT_MAX_RESPONSE_BYTES;
  const compactPrompt = options.compactUserPrompt ?? options.fallbackUserPrompt;
  const sleepFn = options.sleepFn ?? sleep;
  const temperature = options.temperature ?? (options.task === "extraction" ? 0 : 0.2);
  const maxOutputTokens =
    options.maxOutputTokens ?? (options.task === "extraction" ? 8192 : 4096);
  const timeoutMs =
    options.timeoutMs ??
    (options.task === "comparison"
      ? DEFAULT_COMPARISON_PER_CALL_TIMEOUT_MS
      : DEFAULT_PER_CALL_TIMEOUT_MS);
  const overallTimeoutMs =
    options.overallTimeoutMs ??
    (options.task === "extraction"
      ? DEFAULT_OVERALL_EXTRACTION_TIMEOUT_MS
      : DEFAULT_OVERALL_COMPARISON_TIMEOUT_MS);
  const deadlineAtMs = clock.nowMs() + overallTimeoutMs;

  const primaryProvider = attempts[0]!.provider;
  const hasPrimaryAttempts = attempts.some((a) => a.keyTier === "primary");
  let loggedBackupTierEntry = false;
  const errors: string[] = [];

  for (const attempt of attempts) {
    getRemainingDeadlineMs(deadlineAtMs, overallTimeoutMs, clock);

    const { provider, apiKey, keyTier } = attempt;
    if (keyTier === "backup" && hasPrimaryAttempts && !loggedBackupTierEntry) {
      loggedBackupTierEntry = true;
      console.warn(
        `[LlmAdapter] Primary LLM keys exhausted for ${options.task}; routing to backup key tier.`,
      );
    }

    const isFallbackProvider = provider !== primaryProvider;
    const useFallbackRetryPolicy = isFallbackProvider || keyTier === "backup";
    const errorLabel = keyTier === "backup" ? `${provider}:backup` : provider;
    const models = getModelsForProvider(provider, adapterConfig);
    const providerMaxPromptChars =
      options.maxRepairPromptChars ?? PROVIDER_MAX_PROMPT_CHARS[provider];

    let useCompactForProvider =
      provider === "groq" &&
      Boolean(compactPrompt) &&
      options.userPrompt.length > GROQ_COMPACT_PROMPT_THRESHOLD_CHARS;
    let triedCompactForProvider = useCompactForProvider;

    for (let modelIndex = 0; modelIndex < models.length; modelIndex += 1) {
      getRemainingDeadlineMs(deadlineAtMs, overallTimeoutMs, clock);

      const model = models[modelIndex]!;
      const retryOn429 = provider !== "gemini";
      const retryDelays =
        provider === "gemini"
          ? (options.retryDelaysMs ??
              (options.task === "comparison" ? [] : GEMINI_TRANSIENT_RETRY_DELAYS))
          : (options.retryDelaysMs ??
              (useFallbackRetryPolicy
                ? [2_000]
                : options.task === "extraction"
                  ? DEFAULT_EXTRACTION_RETRY_DELAYS
                  : DEFAULT_COMPARISON_RETRY_DELAYS));

      let advanceToNextAttempt = false;

      while (true) {
        getRemainingDeadlineMs(deadlineAtMs, overallTimeoutMs, clock);

        const promptForCall =
          useCompactForProvider && compactPrompt ? compactPrompt : options.userPrompt;

        try {
          const firstRaw = await invokeWithBackoff({
            provider,
            apiKey,
            frontendUrl: adapterConfig.frontendUrl,
            model,
            systemPrompt: options.systemPrompt,
            userPrompt: promptForCall,
            temperature,
            maxOutputTokens,
            timeoutMs,
            deadlineAtMs,
            overallTimeoutMs,
            clock,
            maxResponseBytes,
            fetchFn,
            retryDelaysMs: retryDelays,
            retryOn429,
            retryJitterRatio,
            randomFn,
            sleepFn,
          });

          const firstCheck = parseAndValidate(firstRaw, options.schema);
          if (firstCheck.ok) {
            return {
              data: firstCheck.data,
              provider,
              model,
              isFallbackScored: isFallbackProvider,
              keyTier,
            };
          }

          // Single auto-repair retry on malformed/schema-invalid JSON, bounded within provider limits.
          const repairPrompt = buildBoundedRepairPrompt({
            basePrompt: promptForCall,
            compactPrompt,
            errorMessage: firstCheck.errorMessage,
            maxChars: providerMaxPromptChars,
          });

          const repairedRaw = await invokeWithBackoff({
            provider,
            apiKey,
            frontendUrl: adapterConfig.frontendUrl,
            model,
            systemPrompt: options.systemPrompt,
            userPrompt: repairPrompt,
            temperature: 0,
            maxOutputTokens,
            timeoutMs,
            deadlineAtMs,
            overallTimeoutMs,
            clock,
            maxResponseBytes,
            fetchFn,
            retryDelaysMs: options.retryDelaysMs ? options.retryDelaysMs.slice(0, 1) : [1_000],
            retryOn429,
            retryJitterRatio,
            randomFn,
            sleepFn,
          });

          const secondCheck = parseAndValidate(repairedRaw, options.schema);
          if (secondCheck.ok) {
            return {
              data: secondCheck.data,
              provider,
              model,
              isFallbackScored: isFallbackProvider,
              keyTier,
            };
          }

          errors.push(`${errorLabel}(${model}): ${secondCheck.errorMessage}`);
          break;
        } catch (err) {
          if (err instanceof LlmDeadlineExceededError) {
            throw err;
          }

          if (
            err instanceof LlmProviderHttpError &&
            err.status === 413 &&
            compactPrompt &&
            !triedCompactForProvider &&
            compactPrompt !== promptForCall
          ) {
            triedCompactForProvider = true;
            useCompactForProvider = true;
            continue;
          }

          errors.push(
            `${errorLabel}(${model}): ${err instanceof Error ? err.message : String(err)}`,
          );

          if (
            err instanceof LlmProviderHttpError &&
            (err.isAuthError || err.status === 413)
          ) {
            advanceToNextAttempt = true;
          }
          break;
        }
      }

      if (advanceToNextAttempt) break;
    }
  }

  throw new Error(`All configured LLM providers failed:\n - ${errors.join("\n - ")}`);
};

export const generateChatText = async (
  options: LlmChatCallOptions,
): Promise<LlmChatCallResult> => {
  if (!Array.isArray(options.messages) || options.messages.length === 0) {
    throw new Error("LlmAdapter.generateChatText requires at least one message.");
  }

  const adapterConfig = resolveAdapterConfig(options.adapterConfig);
  const attempts = buildProviderAttemptOrder(["gemini", "groq", "openrouter"], adapterConfig);
  if (attempts.length === 0) {
    throw new Error(
      "No LLM provider API keys are configured. Set GEMINI_API_KEY, GROQ_API_KEY, or OPENROUTER_API_KEY (or their *_1 backup keys) in Backend/.env.",
    );
  }

  const clock = options.clock ?? systemClock;
  const fetchFn = options.fetchFn ?? ((...args: Parameters<typeof fetch>) => globalThis.fetch(...args));
  const randomFn = options.randomFn ?? Math.random;
  const retryJitterRatio = options.retryJitterRatio ?? DEFAULT_RETRY_JITTER_RATIO;
  const maxResponseBytes = options.maxResponseBytes ?? DEFAULT_MAX_RESPONSE_BYTES;
  const sleepFn = options.sleepFn ?? sleep;
  const temperature = options.temperature ?? 0.4;
  const maxOutputTokens = options.maxOutputTokens ?? 1024;
  const timeoutMs = options.timeoutMs ?? DEFAULT_CHAT_PER_CALL_TIMEOUT_MS;
  const overallTimeoutMs = options.overallTimeoutMs ?? DEFAULT_OVERALL_CHAT_TIMEOUT_MS;
  const deadlineAtMs = clock.nowMs() + overallTimeoutMs;

  const primaryProvider = attempts[0]!.provider;
  const hasPrimaryAttempts = attempts.some((a) => a.keyTier === "primary");
  let loggedBackupTierEntry = false;
  const errors: string[] = [];

  for (const attempt of attempts) {
    getRemainingDeadlineMs(deadlineAtMs, overallTimeoutMs, clock);

    const { provider, apiKey, keyTier } = attempt;
    if (keyTier === "backup" && hasPrimaryAttempts && !loggedBackupTierEntry) {
      loggedBackupTierEntry = true;
      console.warn(
        "[LlmAdapter] Primary LLM keys exhausted for chat; routing to backup key tier.",
      );
    }

    const isFallbackProvider = provider !== primaryProvider;
    const errorLabel = keyTier === "backup" ? `${provider}:backup` : provider;
    const models = getChatModelsForProvider(provider, adapterConfig);

    for (const model of models) {
      getRemainingDeadlineMs(deadlineAtMs, overallTimeoutMs, clock);

      const retryDelays =
        options.retryDelaysMs ??
        (provider === "gemini" ? GEMINI_TRANSIENT_RETRY_DELAYS : DEFAULT_COMPARISON_RETRY_DELAYS);

      try {
        const text = await invokeWithBackoff({
          provider,
          apiKey,
          frontendUrl: adapterConfig.frontendUrl,
          model,
          systemPrompt: options.systemPrompt,
          userPrompt: "",
          messages: options.messages,
          useJsonMode: false,
          temperature,
          maxOutputTokens,
          timeoutMs,
          deadlineAtMs,
          overallTimeoutMs,
          clock,
          maxResponseBytes,
          fetchFn,
          retryDelaysMs: retryDelays,
          retryOn429: false,
          retryJitterRatio,
          randomFn,
          sleepFn,
        });

        return {
          text,
          provider,
          model,
          isFallbackScored: isFallbackProvider,
          keyTier,
        };
      } catch (err) {
        if (err instanceof LlmDeadlineExceededError) {
          throw err;
        }

        errors.push(
          `${errorLabel}(${model}): ${err instanceof Error ? err.message : String(err)}`,
        );

        if (err instanceof LlmProviderHttpError && err.isAuthError) {
          break;
        }
      }
    }
  }

  throw new Error(`All configured LLM providers failed:\n - ${errors.join("\n - ")}`);
};

export const generateLiteStructuredJson = async <T>(
  options: LlmLiteJsonCallOptions<T>,
): Promise<LlmJsonCallResult<T>> => {
  const adapterConfig = resolveAdapterConfig(options.adapterConfig);
  const attempts = buildProviderAttemptOrder(["gemini", "groq", "openrouter"], adapterConfig);
  if (attempts.length === 0) {
    throw new Error(
      "No LLM provider API keys are configured. Set GEMINI_API_KEY, GROQ_API_KEY, or OPENROUTER_API_KEY (or their *_1 backup keys) in Backend/.env.",
    );
  }

  const clock = options.clock ?? systemClock;
  const fetchFn = options.fetchFn ?? ((...args: Parameters<typeof fetch>) => globalThis.fetch(...args));
  const randomFn = options.randomFn ?? Math.random;
  const retryJitterRatio = options.retryJitterRatio ?? DEFAULT_RETRY_JITTER_RATIO;
  const maxResponseBytes = options.maxResponseBytes ?? DEFAULT_MAX_RESPONSE_BYTES;
  const compactPrompt = options.compactUserPrompt ?? options.fallbackUserPrompt;
  const sleepFn = options.sleepFn ?? sleep;
  const temperature = options.temperature ?? DEFAULT_LITE_JSON_TEMPERATURE;
  const maxOutputTokens = options.maxOutputTokens ?? DEFAULT_LITE_JSON_MAX_OUTPUT_TOKENS;
  const timeoutMs = options.timeoutMs ?? DEFAULT_LITE_JSON_PER_CALL_TIMEOUT_MS;
  const overallTimeoutMs = options.overallTimeoutMs ?? DEFAULT_OVERALL_LITE_JSON_TIMEOUT_MS;
  const deadlineAtMs = clock.nowMs() + overallTimeoutMs;

  const primaryProvider = attempts[0]!.provider;
  const hasPrimaryAttempts = attempts.some((a) => a.keyTier === "primary");
  let loggedBackupTierEntry = false;
  const errors: string[] = [];

  for (const attempt of attempts) {
    getRemainingDeadlineMs(deadlineAtMs, overallTimeoutMs, clock);

    const { provider, apiKey, keyTier } = attempt;
    if (keyTier === "backup" && hasPrimaryAttempts && !loggedBackupTierEntry) {
      loggedBackupTierEntry = true;
      console.warn(
        "[LlmAdapter] Primary LLM keys exhausted for lite structured JSON; routing to backup key tier.",
      );
    }

    const isFallbackProvider = provider !== primaryProvider;
    const errorLabel = keyTier === "backup" ? `${provider}:backup` : provider;
    const models = getChatModelsForProvider(provider, adapterConfig);
    const providerMaxPromptChars =
      options.maxRepairPromptChars ?? PROVIDER_MAX_PROMPT_CHARS[provider];

    let useCompactForProvider =
      provider === "groq" &&
      Boolean(compactPrompt) &&
      options.userPrompt.length > GROQ_COMPACT_PROMPT_THRESHOLD_CHARS;
    let triedCompactForProvider = useCompactForProvider;

    for (let modelIndex = 0; modelIndex < models.length; modelIndex += 1) {
      getRemainingDeadlineMs(deadlineAtMs, overallTimeoutMs, clock);

      const model = models[modelIndex]!;
      const retryOn429 = false;
      const retryDelays =
        options.retryDelaysMs ??
        (provider === "gemini" ? GEMINI_TRANSIENT_RETRY_DELAYS : DEFAULT_COMPARISON_RETRY_DELAYS);

      let advanceToNextAttempt = false;

      while (true) {
        getRemainingDeadlineMs(deadlineAtMs, overallTimeoutMs, clock);

        const promptForCall =
          useCompactForProvider && compactPrompt ? compactPrompt : options.userPrompt;

        try {
          const firstRaw = await invokeWithBackoff({
            provider,
            apiKey,
            frontendUrl: adapterConfig.frontendUrl,
            model,
            systemPrompt: options.systemPrompt,
            userPrompt: promptForCall,
            temperature,
            maxOutputTokens,
            timeoutMs,
            deadlineAtMs,
            overallTimeoutMs,
            clock,
            maxResponseBytes,
            fetchFn,
            retryDelaysMs: retryDelays,
            retryOn429,
            retryJitterRatio,
            randomFn,
            sleepFn,
          });

          const firstCheck = parseAndValidate(firstRaw, options.schema);
          if (firstCheck.ok) {
            return {
              data: firstCheck.data,
              provider,
              model,
              isFallbackScored: isFallbackProvider,
              keyTier,
            };
          }

          // Single auto-repair retry on malformed/schema-invalid JSON, bounded within provider limits.
          const repairPrompt = buildBoundedRepairPrompt({
            basePrompt: promptForCall,
            compactPrompt,
            errorMessage: firstCheck.errorMessage,
            maxChars: providerMaxPromptChars,
          });

          const repairedRaw = await invokeWithBackoff({
            provider,
            apiKey,
            frontendUrl: adapterConfig.frontendUrl,
            model,
            systemPrompt: options.systemPrompt,
            userPrompt: repairPrompt,
            temperature: 0,
            maxOutputTokens,
            timeoutMs,
            deadlineAtMs,
            overallTimeoutMs,
            clock,
            maxResponseBytes,
            fetchFn,
            retryDelaysMs: options.retryDelaysMs ? options.retryDelaysMs.slice(0, 1) : [1_000],
            retryOn429,
            retryJitterRatio,
            randomFn,
            sleepFn,
          });

          const secondCheck = parseAndValidate(repairedRaw, options.schema);
          if (secondCheck.ok) {
            return {
              data: secondCheck.data,
              provider,
              model,
              isFallbackScored: isFallbackProvider,
              keyTier,
            };
          }

          errors.push(`${errorLabel}(${model}): ${secondCheck.errorMessage}`);
          break;
        } catch (err) {
          if (err instanceof LlmDeadlineExceededError) {
            throw err;
          }

          if (
            err instanceof LlmProviderHttpError &&
            err.status === 413 &&
            compactPrompt &&
            !triedCompactForProvider &&
            compactPrompt !== promptForCall
          ) {
            triedCompactForProvider = true;
            useCompactForProvider = true;
            continue;
          }

          errors.push(
            `${errorLabel}(${model}): ${err instanceof Error ? err.message : String(err)}`,
          );

          if (
            err instanceof LlmProviderHttpError &&
            (err.isAuthError || err.status === 413)
          ) {
            advanceToNextAttempt = true;
          }
          break;
        }
      }

      if (advanceToNextAttempt) break;
    }
  }

  throw new Error(`All configured LLM providers failed:\n - ${errors.join("\n - ")}`);
};

export const LlmAdapter = {
  generateStructuredJson,
  generateLiteStructuredJson,
  generateChatText,
  resolveGeminiChatModels,
  extractJsonText,
  buildBoundedRepairPrompt,
  computeJitteredDelayMs,
  isInvalidApiKeyError,
  isJsonModeUnsupportedError,
};
