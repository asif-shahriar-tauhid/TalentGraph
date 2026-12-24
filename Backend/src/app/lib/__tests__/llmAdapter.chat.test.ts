import "../../../test/setup";
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import config from "../../config";
import {
  DEFAULT_GEMINI_MODEL,
  GEMINI_CHAT_FALLBACK_MODELS,
  LlmAdapter,
  LlmDeadlineExceededError,
  generateChatText,
  type LlmChatMessage,
} from "../llmAdapter";

interface RecordedChatCall {
  url: string;
  provider: "gemini" | "groq" | "openrouter";
  model: string;
  apiKey: string;
  body: Record<string, unknown>;
}

const originalFetch = globalThis.fetch;
const savedConfig = {
  gemini_api_key: config.gemini_api_key,
  gemini_api_key_fallback: config.gemini_api_key_fallback,
  gemini_model: config.gemini_model,
  gemini_chat_models: [...config.gemini_chat_models],
  groq_api_key: config.groq_api_key,
  groq_api_key_fallback: config.groq_api_key_fallback,
  groq_model: config.groq_model,
  openrouter_api_key: config.openrouter_api_key,
  openrouter_api_key_fallback: config.openrouter_api_key_fallback,
  openrouter_model: config.openrouter_model,
};

const makeGeminiTextOk = (text: string) =>
  new Response(
    JSON.stringify({
      candidates: [{ content: { parts: [{ text }] } }],
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );

const makeOpenAiTextOk = (text: string) =>
  new Response(
    JSON.stringify({
      choices: [{ message: { content: text } }],
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );

const parseRecordedChatCall = (
  input: string | URL | Request,
  init?: RequestInit,
): RecordedChatCall => {
  const url =
    typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
  const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
  const headers = new Headers(init?.headers);

  if (url.includes("generativelanguage.googleapis.com")) {
    const match = url.match(/\/models\/([^:]+):generateContent/);
    const model = decodeURIComponent(match?.[1] ?? "");
    const apiKey = headers.get("x-goog-api-key") ?? "";
    return { url, provider: "gemini", model, apiKey, body };
  }

  const provider = url.includes("api.groq.com") ? "groq" : "openrouter";
  const authHeader = headers.get("authorization") ?? "";
  const apiKey = authHeader.replace(/^Bearer\s+/i, "");
  return {
    url,
    provider,
    model: String(body.model ?? ""),
    apiKey,
    body,
  };
};

const SAMPLE_MESSAGES: LlmChatMessage[] = [
  { role: "user", content: "Hello, what can TalentGraph do?" },
  { role: "assistant", content: "I can help you explore verified skills and jobs." },
  { role: "user", content: "How does GitHub verification work?" },
];

describe("LlmAdapter.generateChatText", () => {
  beforeEach(() => {
    config.gemini_api_key = "primary-gemini-key";
    config.gemini_api_key_fallback = "backup-gemini-key";
    config.gemini_model = DEFAULT_GEMINI_MODEL;
    config.gemini_chat_models = [...GEMINI_CHAT_FALLBACK_MODELS];
    config.groq_api_key = "primary-groq-key";
    config.groq_api_key_fallback = "backup-groq-key";
    config.groq_model = "openai/gpt-oss-120b";
    config.openrouter_api_key = "primary-openrouter-key";
    config.openrouter_api_key_fallback = "backup-openrouter-key";
    config.openrouter_model = "meta-llama/llama-3.3-70b-instruct:free";
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    Object.assign(config, savedConfig);
    config.gemini_chat_models = [...savedConfig.gemini_chat_models];
  });

  it("exposes generateChatText both as named export and on LlmAdapter", () => {
    assert.equal(LlmAdapter.generateChatText, generateChatText);
  });

  it("throws early without calling fetch when messages is empty", async () => {
    let called = false;
    globalThis.fetch = (async () => {
      called = true;
      return makeGeminiTextOk("should not happen");
    }) as typeof fetch;

    await assert.rejects(
      LlmAdapter.generateChatText({
        systemPrompt: "You are a helpful assistant.",
        messages: [],
      }),
      /at least one message/i,
    );
    assert.equal(called, false);
  });

  it("calls gemini-3.5-flash-lite first, maps assistant -> model, omits responseMimeType, and returns plain text with no repair retry", async () => {
    const calls: RecordedChatCall[] = [];
    const plainReply = "GitHub verification analyzes your public repositories and commits.";

    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      calls.push(parseRecordedChatCall(input, init));
      return makeGeminiTextOk(plainReply);
    }) as typeof fetch;

    const result = await LlmAdapter.generateChatText({
      systemPrompt: "Be concise and accurate.",
      messages: SAMPLE_MESSAGES,
    });

    assert.equal(result.text, plainReply);
    assert.equal(result.provider, "gemini");
    assert.equal(result.model, "gemini-3.5-flash-lite");
    assert.equal(result.isFallbackScored, false);
    assert.equal(result.keyTier, "primary");
    assert.equal(calls.length, 1);

    const reqBody = calls[0]!.body;
    assert.deepEqual(reqBody.systemInstruction, {
      parts: [{ text: "Be concise and accurate." }],
    });
    assert.deepEqual(reqBody.contents, [
      { role: "user", parts: [{ text: "Hello, what can TalentGraph do?" }] },
      { role: "model", parts: [{ text: "I can help you explore verified skills and jobs." }] },
      { role: "user", parts: [{ text: "How does GitHub verification work?" }] },
    ]);
    const genConfig = reqBody.generationConfig as Record<string, unknown>;
    assert.equal(genConfig.temperature, 0.4);
    assert.equal(genConfig.maxOutputTokens, 1024);
    assert.equal("responseMimeType" in genConfig, false);
  });

  it("never calls protected extraction Gemini models even if config.gemini_model or geminiChatModels includes them", async () => {
    const calls: RecordedChatCall[] = [];
    config.gemini_model = "gemini-4-hydrogen";

    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      calls.push(parseRecordedChatCall(input, init));
      return new Response("429 quota", { status: 429 });
    }) as typeof fetch;

    await assert.rejects(
      LlmAdapter.generateChatText({
        systemPrompt: "sys",
        messages: [{ role: "user", content: "hi" }],
        adapterConfig: {
          geminiChatModels: [
            "gemini-4-hydrogen",
            "gemini-3.8-flash",
            "gemini-3.6-flash",
            "gemini-3-flash-preview",
          ],
        },
        retryDelaysMs: [],
        sleepFn: async () => {},
      }),
      /All configured LLM providers failed/,
    );

    const geminiModels = calls.filter((c) => c.provider === "gemini").map((c) => c.model);
    assert.ok(geminiModels.length > 0);
    for (const forbidden of [
      "gemini-4-hydrogen",
      "gemini-3.8-flash",
      "gemini-3.6-flash",
      "gemini-3-flash-preview",
    ]) {
      assert.equal(geminiModels.includes(forbidden), false, `Must never call ${forbidden}`);
    }
    assert.deepEqual(geminiModels, [
      "gemini-3.5-flash-lite",
      "gemini-3.1-flash-lite",
      "gemini-3.5-flash-lite",
      "gemini-3.1-flash-lite",
    ]);
  });

  it("falls back in exact order on 429: gemini-3.5-flash-lite -> gemini-3.1-flash-lite -> groq -> openrouter -> backup tier", async () => {
    const calls: RecordedChatCall[] = [];
    const sleeps: number[] = [];

    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const call = parseRecordedChatCall(input, init);
      calls.push(call);
      if (call.provider === "openrouter" && call.apiKey === "backup-openrouter-key") {
        return makeOpenAiTextOk("Served by OpenRouter backup!");
      }
      return new Response("429 rate limit", { status: 429 });
    }) as typeof fetch;

    const result = await LlmAdapter.generateChatText({
      systemPrompt: "sys prompt",
      messages: SAMPLE_MESSAGES,
      sleepFn: async (ms) => {
        sleeps.push(ms);
      },
    });

    assert.equal(result.text, "Served by OpenRouter backup!");
    assert.equal(result.provider, "openrouter");
    assert.equal(result.model, "meta-llama/llama-3.3-70b-instruct:free");
    assert.equal(result.isFallbackScored, true);
    assert.equal(result.keyTier, "backup");
    assert.deepEqual(sleeps, []);

    assert.deepEqual(
      calls.map((c) => `${c.provider}:${c.apiKey}:${c.model}`),
      [
        "gemini:primary-gemini-key:gemini-3.5-flash-lite",
        "gemini:primary-gemini-key:gemini-3.1-flash-lite",
        "groq:primary-groq-key:openai/gpt-oss-120b",
        "openrouter:primary-openrouter-key:meta-llama/llama-3.3-70b-instruct:free",
        "gemini:backup-gemini-key:gemini-3.5-flash-lite",
        "gemini:backup-gemini-key:gemini-3.1-flash-lite",
        "groq:backup-groq-key:openai/gpt-oss-120b",
        "openrouter:backup-openrouter-key:meta-llama/llama-3.3-70b-instruct:free",
      ],
    );

    const groqCall = calls.find((c) => c.provider === "groq")!;
    assert.equal("response_format" in groqCall.body, false);
    assert.equal(groqCall.body.reasoning_effort, "low");
    assert.deepEqual(groqCall.body.messages, [
      { role: "system", content: "sys prompt" },
      ...SAMPLE_MESSAGES,
    ]);

    const openrouterCall = calls.find((c) => c.provider === "openrouter")!;
    assert.equal("response_format" in openrouterCall.body, false);
    assert.equal("reasoning_effort" in openrouterCall.body, false);
    assert.deepEqual(openrouterCall.body.messages, [
      { role: "system", content: "sys prompt" },
      ...SAMPLE_MESSAGES,
    ]);
  });

  it("retries transient 503 with backoff and advances immediately on auth error", async () => {
    const calls: RecordedChatCall[] = [];
    const sleeps: number[] = [];
    let attempt = 0;

    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      calls.push(parseRecordedChatCall(input, init));
      attempt += 1;
      if (attempt === 1) {
        return new Response("503 temporary", { status: 503 });
      }
      return makeGeminiTextOk("Recovered after 503");
    }) as typeof fetch;

    const recovered = await LlmAdapter.generateChatText({
      systemPrompt: "sys",
      messages: [{ role: "user", content: "ping" }],
      randomFn: () => 0.5,
      sleepFn: async (ms) => {
        sleeps.push(ms);
      },
    });
    assert.equal(recovered.text, "Recovered after 503");
    assert.deepEqual(sleeps, [1_200]);
    assert.equal(calls.length, 2);

    // Invalid Gemini key (400 API_KEY_INVALID) skips gemini-3.1-flash-lite and jumps straight to groq.
    calls.length = 0;
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const call = parseRecordedChatCall(input, init);
      calls.push(call);
      if (call.provider === "gemini") {
        return new Response(JSON.stringify({ error: { message: "API key not valid" } }), {
          status: 400,
        });
      }
      return makeOpenAiTextOk("Served by groq after Gemini auth failure");
    }) as typeof fetch;

    const fallback = await LlmAdapter.generateChatText({
      systemPrompt: "sys",
      messages: [{ role: "user", content: "ping" }],
      sleepFn: async () => {},
    });
    assert.equal(fallback.provider, "groq");
    assert.equal(fallback.keyTier, "primary");
    assert.equal(fallback.isFallbackScored, true);
    assert.deepEqual(
      calls.map((c) => `${c.provider}:${c.model}`),
      ["gemini:gemini-3.5-flash-lite", "groq:openai/gpt-oss-120b"],
    );
  });

  it("enforces overall deadline with LlmDeadlineExceededError and stops the chain", async () => {
    let nowMs = 10_000;
    const fakeClock = {
      now: () => new Date(nowMs),
      nowMs: () => nowMs,
    };

    const calls: RecordedChatCall[] = [];
    const sleeps: number[] = [];

    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      calls.push(parseRecordedChatCall(input, init));
      nowMs += 3_000;
      return new Response("503 overloaded", { status: 503 });
    }) as typeof fetch;

    await assert.rejects(
      LlmAdapter.generateChatText({
        systemPrompt: "sys",
        messages: [{ role: "user", content: "hello" }],
        overallTimeoutMs: 5_000,
        clock: fakeClock,
        randomFn: () => 0.5,
        sleepFn: async (ms) => {
          sleeps.push(ms);
          nowMs += ms;
        },
      }),
      (err: unknown) => err instanceof LlmDeadlineExceededError,
    );

    assert.equal(calls.length, 2);
    assert.deepEqual(sleeps, [1_200]);
  });
});
