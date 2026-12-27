import "../../../test/setup";
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { z } from "zod";
import config from "../../config";
import {
  DEFAULT_GEMINI_MODEL,
  DEFAULT_LITE_JSON_MAX_OUTPUT_TOKENS,
  DEFAULT_LITE_JSON_TEMPERATURE,
  GEMINI_CHAT_FALLBACK_MODELS,
  LlmAdapter,
  LlmDeadlineExceededError,
  generateLiteStructuredJson,
  resolveGeminiChatModels,
} from "../llmAdapter";

interface RecordedLiteCall {
  url: string;
  provider: "gemini" | "groq" | "openrouter";
  model: string;
  apiKey: string;
  body: Record<string, unknown>;
}

const cvSummarySchema = z.object({
  summary: z.string().min(5),
  skills: z.array(z.string()).min(1),
});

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

const makeGeminiOk = (text: string) =>
  new Response(
    JSON.stringify({
      candidates: [{ content: { parts: [{ text }] } }],
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );

const makeOpenAiOk = (text: string) =>
  new Response(
    JSON.stringify({
      choices: [{ message: { content: text } }],
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );

const parseRecordedLiteCall = (
  input: string | URL | Request,
  init?: RequestInit,
): RecordedLiteCall => {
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

describe("LlmAdapter.generateLiteStructuredJson", () => {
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

  it("exposes generateLiteStructuredJson and resolveGeminiChatModels on LlmAdapter", () => {
    assert.equal(LlmAdapter.generateLiteStructuredJson, generateLiteStructuredJson);
    assert.equal(LlmAdapter.resolveGeminiChatModels, resolveGeminiChatModels);
  });

  it("starts on gemini-3.5-flash-lite with lite defaults and JSON mode enabled", async () => {
    const calls: RecordedLiteCall[] = [];
    const payload = {
      summary: "Full-stack engineer focused on TypeScript APIs.",
      skills: ["TypeScript", "Node.js"],
    };

    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      calls.push(parseRecordedLiteCall(input, init));
      return makeGeminiOk(JSON.stringify(payload));
    }) as typeof fetch;

    const result = await LlmAdapter.generateLiteStructuredJson({
      systemPrompt: "Draft a concise ATS-ready CV summary.",
      userPrompt: "Candidate skills: TypeScript, Node.js",
      schema: cvSummarySchema,
    });

    assert.deepEqual(result.data, payload);
    assert.equal(result.provider, "gemini");
    assert.equal(result.model, "gemini-3.5-flash-lite");
    assert.equal(result.isFallbackScored, false);
    assert.equal(result.keyTier, "primary");
    assert.equal(calls.length, 1);

    const genConfig = calls[0]!.body.generationConfig as Record<string, unknown>;
    assert.equal(genConfig.temperature, DEFAULT_LITE_JSON_TEMPERATURE);
    assert.equal(genConfig.maxOutputTokens, DEFAULT_LITE_JSON_MAX_OUTPUT_TOKENS);
    assert.equal(genConfig.responseMimeType, "application/json");
  });

  it("never calls protected extraction Gemini models even if config.gemini_model or geminiChatModels includes them", async () => {
    const calls: RecordedLiteCall[] = [];
    config.gemini_model = "gemini-4-hydrogen";

    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      calls.push(parseRecordedLiteCall(input, init));
      return new Response("429 quota exceeded", { status: 429 });
    }) as typeof fetch;

    await assert.rejects(
      LlmAdapter.generateLiteStructuredJson({
        systemPrompt: "sys",
        userPrompt: "prompt",
        schema: cvSummarySchema,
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

  it("fails over on 429 in exact order: gemini-3.5-flash-lite -> gemini-3.1-flash-lite -> groq -> openrouter -> backup tier", async () => {
    const calls: RecordedLiteCall[] = [];
    const sleeps: number[] = [];
    const payload = {
      summary: "Backend engineer experienced with distributed queues.",
      skills: ["Go", "PostgreSQL"],
    };

    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const call = parseRecordedLiteCall(input, init);
      calls.push(call);
      if (call.provider === "openrouter" && call.apiKey === "backup-openrouter-key") {
        return makeOpenAiOk(JSON.stringify(payload));
      }
      return new Response("429 rate limited", { status: 429 });
    }) as typeof fetch;

    const result = await LlmAdapter.generateLiteStructuredJson({
      systemPrompt: "sys prompt",
      userPrompt: "user prompt",
      schema: cvSummarySchema,
      sleepFn: async (ms) => {
        sleeps.push(ms);
      },
    });

    assert.deepEqual(result.data, payload);
    assert.equal(result.provider, "openrouter");
    assert.equal(result.keyTier, "backup");
    assert.equal(result.isFallbackScored, true);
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
    assert.deepEqual(groqCall.body.response_format, { type: "json_object" });
    const openrouterCall = calls.find((c) => c.provider === "openrouter")!;
    assert.deepEqual(openrouterCall.body.response_format, { type: "json_object" });
  });

  it("validates Zod schema with bounded repair retry at temperature 0", async () => {
    const calls: RecordedLiteCall[] = [];
    let attempt = 0;

    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      calls.push(parseRecordedLiteCall(input, init));
      attempt += 1;
      if (attempt === 1) {
        // Missing `skills` and too-short `summary`
        return makeGeminiOk(JSON.stringify({ summary: "hi" }));
      }
      return makeGeminiOk(
        JSON.stringify({
          summary: "Experienced frontend developer building accessible React apps.",
          skills: ["React", "TypeScript"],
        }),
      );
    }) as typeof fetch;

    const result = await LlmAdapter.generateLiteStructuredJson({
      systemPrompt: "Return valid JSON.",
      userPrompt: "Draft CV summary.",
      schema: cvSummarySchema,
      retryDelaysMs: [],
      sleepFn: async () => {},
    });

    assert.equal(calls.length, 2);
    assert.equal(result.provider, "gemini");
    assert.equal(result.model, "gemini-3.5-flash-lite");
    assert.deepEqual(result.data.skills, ["React", "TypeScript"]);

    const firstGenConfig = calls[0]!.body.generationConfig as Record<string, unknown>;
    const repairGenConfig = calls[1]!.body.generationConfig as Record<string, unknown>;
    assert.equal(firstGenConfig.temperature, DEFAULT_LITE_JSON_TEMPERATURE);
    assert.equal(repairGenConfig.temperature, 0);

    const repairContents = calls[1]!.body.contents as Array<{
      parts?: Array<{ text?: string }>;
    }>;
    const repairPromptText = repairContents[0]?.parts?.[0]?.text ?? "";
    assert.match(repairPromptText, /failed validation/i);
  });

  it("fails over to next model when repair retry also fails schema validation", async () => {
    const calls: RecordedLiteCall[] = [];
    const validPayload = {
      summary: "Systems engineer specializing in PostgreSQL and Docker.",
      skills: ["PostgreSQL", "Docker"],
    };

    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const call = parseRecordedLiteCall(input, init);
      calls.push(call);
      if (call.model === "gemini-3.5-flash-lite") {
        return makeGeminiOk("not valid json {{{");
      }
      return makeGeminiOk(JSON.stringify(validPayload));
    }) as typeof fetch;

    const result = await LlmAdapter.generateLiteStructuredJson({
      systemPrompt: "sys",
      userPrompt: "prompt",
      schema: cvSummarySchema,
      retryDelaysMs: [],
      sleepFn: async () => {},
    });

    assert.deepEqual(result.data, validPayload);
    assert.equal(result.provider, "gemini");
    assert.equal(result.model, "gemini-3.1-flash-lite");
    assert.deepEqual(
      calls.map((c) => c.model),
      ["gemini-3.5-flash-lite", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"],
    );
  });

  it("skips remaining models on auth error and enforces overall deadline", async () => {
    const calls: RecordedLiteCall[] = [];
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const call = parseRecordedLiteCall(input, init);
      calls.push(call);
      if (call.provider === "gemini") {
        return new Response(JSON.stringify({ error: { message: "API key not valid" } }), {
          status: 400,
        });
      }
      return makeOpenAiOk(
        JSON.stringify({
          summary: "Served by Groq after Gemini auth failure.",
          skills: ["Node.js"],
        }),
      );
    }) as typeof fetch;

    const fallback = await LlmAdapter.generateLiteStructuredJson({
      systemPrompt: "sys",
      userPrompt: "prompt",
      schema: cvSummarySchema,
      sleepFn: async () => {},
    });

    assert.equal(fallback.provider, "groq");
    assert.equal(fallback.keyTier, "primary");
    assert.deepEqual(
      calls.map((c) => `${c.provider}:${c.model}`),
      ["gemini:gemini-3.5-flash-lite", "groq:openai/gpt-oss-120b"],
    );

    // Overall deadline check
    let nowMs = 5_000;
    const fakeClock = {
      now: () => new Date(nowMs),
      nowMs: () => nowMs,
    };

    globalThis.fetch = (async () => {
      nowMs += 4_000;
      return new Response("503 temporary", { status: 503 });
    }) as typeof fetch;

    await assert.rejects(
      LlmAdapter.generateLiteStructuredJson({
        systemPrompt: "sys",
        userPrompt: "prompt",
        schema: cvSummarySchema,
        overallTimeoutMs: 5_000,
        clock: fakeClock,
        randomFn: () => 0.5,
        sleepFn: async (ms) => {
          nowMs += ms;
        },
      }),
      (err: unknown) => err instanceof LlmDeadlineExceededError,
    );
  });

  it("filters out Gemini thought:true parts containing braces before JSON extraction", async () => {
    const payload = {
      summary: "Verified backend engineer.",
      skills: ["TypeScript"],
    };

    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    thought: true,
                    text: 'Let me think { not valid json: "oops" } first.',
                  },
                  {
                    text: JSON.stringify(payload),
                  },
                ],
              },
            },
          ],
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        },
      )) as typeof fetch;

    const result = await LlmAdapter.generateLiteStructuredJson({
      systemPrompt: "Draft JSON summary.",
      userPrompt: "Candidate skills: TypeScript",
      schema: cvSummarySchema,
    });

    assert.deepEqual(result.data, payload);
    assert.equal(result.provider, "gemini");
  });
});
