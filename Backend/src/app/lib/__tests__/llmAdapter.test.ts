import "../../../test/setup";
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { z } from "zod";
import config from "../../config";
import {
  DEFAULT_COMPARISON_PER_CALL_TIMEOUT_MS,
  DEFAULT_GEMINI_MODEL,
  DEFAULT_OVERALL_COMPARISON_TIMEOUT_MS,
  DEFAULT_OVERALL_EXTRACTION_TIMEOUT_MS,
  DEFAULT_PER_CALL_TIMEOUT_MS,
  GEMINI_FALLBACK_MODELS,
  GEMINI_TRANSIENT_RETRY_DELAYS,
  LlmAdapter,
} from "../llmAdapter";

const testSchema = z.object({
  ok: z.boolean(),
  note: z.string(),
});

interface RecordedFetchCall {
  url: string;
  provider: "gemini" | "groq" | "openrouter";
  model: string;
  userPrompt: string;
  apiKey: string;
}

const originalFetch = globalThis.fetch;
const savedConfig = {
  gemini_api_key: config.gemini_api_key,
  gemini_api_key_fallback: config.gemini_api_key_fallback,
  gemini_model: config.gemini_model,
  groq_api_key: config.groq_api_key,
  groq_api_key_fallback: config.groq_api_key_fallback,
  groq_model: config.groq_model,
  openrouter_api_key: config.openrouter_api_key,
  openrouter_api_key_fallback: config.openrouter_api_key_fallback,
  openrouter_model: config.openrouter_model,
};

const makeGeminiOk = (payload: unknown) =>
  new Response(
    JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }],
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );

const makeOpenAiOk = (payload: unknown) =>
  new Response(
    JSON.stringify({
      choices: [{ message: { content: JSON.stringify(payload) } }],
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );

const parseRecordedCall = (
  input: string | URL | Request,
  init?: RequestInit,
): RecordedFetchCall => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
  const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
  const headers = new Headers(init?.headers);

  if (url.includes("generativelanguage.googleapis.com")) {
    const match = url.match(/\/models\/([^:]+):generateContent/);
    const model = decodeURIComponent(match?.[1] ?? "");
    const contents = body.contents as Array<{ parts?: Array<{ text?: string }> }> | undefined;
    const userPrompt = contents?.[0]?.parts?.[0]?.text ?? "";
    const apiKey = headers.get("x-goog-api-key") ?? "";
    return { url, provider: "gemini", model, userPrompt, apiKey };
  }

  const provider = url.includes("api.groq.com") ? "groq" : "openrouter";
  const messages = body.messages as Array<{ role?: string; content?: string }> | undefined;
  const userPrompt = messages?.find((m) => m.role === "user")?.content ?? "";
  const authHeader = headers.get("authorization") ?? "";
  const apiKey = authHeader.replace(/^Bearer\s+/i, "");
  return {
    url,
    provider,
    model: String(body.model ?? ""),
    userPrompt,
    apiKey,
  };
};

describe("LlmAdapter resilience and fallback", () => {
  beforeEach(() => {
    config.gemini_api_key = "test-gemini-key";
    config.gemini_api_key_fallback = "";
    config.gemini_model = DEFAULT_GEMINI_MODEL;
    config.groq_api_key = "test-groq-key";
    config.groq_api_key_fallback = "";
    config.groq_model = "openai/gpt-oss-120b";
    config.openrouter_api_key = "";
    config.openrouter_api_key_fallback = "";
    config.openrouter_model = "meta-llama/llama-3.3-70b-instruct:free";
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    Object.assign(config, savedConfig);
  });

  it("retries gemini-4-hydrogen once on HTTP 503 with [1200] backoff before succeeding", async () => {
    assert.equal(DEFAULT_GEMINI_MODEL, "gemini-4-hydrogen");
    assert.deepEqual(GEMINI_TRANSIENT_RETRY_DELAYS, [1_200]);

    const calls: RecordedFetchCall[] = [];
    const recordedSleeps: number[] = [];
    let attempt = 0;

    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      calls.push(parseRecordedCall(input, init));
      attempt += 1;
      if (attempt === 1) {
        return new Response("Service Unavailable", { status: 503 });
      }
      return makeGeminiOk({ ok: true, note: "recovered-on-second" });
    }) as typeof fetch;

    const result = await LlmAdapter.generateStructuredJson({
      task: "extraction",
      systemPrompt: "sys",
      userPrompt: "full prompt",
      compactUserPrompt: "compact prompt",
      schema: testSchema,
      sleepFn: async (ms) => {
        recordedSleeps.push(ms);
      },
      randomFn: () => 0.5,
    });

    assert.equal(result.provider, "gemini");
    assert.equal(result.model, DEFAULT_GEMINI_MODEL);
    assert.equal(result.isFallbackScored, false);
    assert.deepEqual(result.data, { ok: true, note: "recovered-on-second" });
    assert.deepEqual(recordedSleeps, [1_200]);
    assert.equal(calls.length, 2);
    assert.ok(calls.every((c) => c.model === DEFAULT_GEMINI_MODEL && c.userPrompt === "full prompt"));
  });

  it("fails over from gemini-4-hydrogen (503 x2) to gemini-3.8-flash with full prompt without calling Groq", async () => {
    const calls: RecordedFetchCall[] = [];
    const recordedSleeps: number[] = [];
    const fullPrompt = "F".repeat(30_000);

    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const call = parseRecordedCall(input, init);
      calls.push(call);
      if (call.model === "gemini-4-hydrogen") {
        return new Response("Demand spike", { status: 503 });
      }
      if (call.model === "gemini-3.8-flash") {
        return makeGeminiOk({ ok: true, note: "flash-3.8-ok" });
      }
      throw new Error(`Unexpected call to ${call.provider}:${call.model}`);
    }) as typeof fetch;

    const result = await LlmAdapter.generateStructuredJson({
      task: "extraction",
      systemPrompt: "sys",
      userPrompt: fullPrompt,
      compactUserPrompt: "compact",
      schema: testSchema,
      sleepFn: async (ms) => {
        recordedSleeps.push(ms);
      },
      randomFn: () => 0.5,
    });

    assert.equal(result.provider, "gemini");
    assert.equal(result.model, "gemini-3.8-flash");
    assert.equal(result.isFallbackScored, false);
    assert.deepEqual(result.data, { ok: true, note: "flash-3.8-ok" });
    assert.deepEqual(recordedSleeps, [1_200]);
    assert.deepEqual(
      calls.map((c) => `${c.provider}:${c.model}`),
      [
        "gemini:gemini-4-hydrogen",
        "gemini:gemini-4-hydrogen",
        "gemini:gemini-3.8-flash",
      ],
    );
    assert.equal(calls[2]?.userPrompt, fullPrompt);
  });

  it("fails over immediately (0 retries, 0 sleep) on 429 and 404 across the 6-model high-tier Gemini chain before routing compact prompt to Groq", async () => {
    const calls: RecordedFetchCall[] = [];
    const recordedSleeps: number[] = [];
    const fullPrompt = "P".repeat(25_000);
    const compactPrompt = "C".repeat(12_000);

    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const call = parseRecordedCall(input, init);
      calls.push(call);
      if (call.provider === "gemini") {
        if (call.model === "gemini-3-flash-preview") {
          return new Response("Not Found", { status: 404 });
        }
        return new Response("429 quota", { status: 429 });
      }
      if (call.provider === "groq") {
        return makeOpenAiOk({ ok: true, note: "groq-compact-fallback" });
      }
      throw new Error(`Unexpected call to ${call.provider}:${call.model}`);
    }) as typeof fetch;

    const result = await LlmAdapter.generateStructuredJson({
      task: "extraction",
      systemPrompt: "sys",
      userPrompt: fullPrompt,
      compactUserPrompt: compactPrompt,
      schema: testSchema,
      sleepFn: async (ms) => {
        recordedSleeps.push(ms);
      },
    });

    assert.equal(result.provider, "groq");
    assert.equal(result.isFallbackScored, true);
    assert.deepEqual(result.data, { ok: true, note: "groq-compact-fallback" });
    assert.deepEqual(recordedSleeps, []);
    assert.deepEqual(
      calls.map((c) => `${c.provider}:${c.model}`),
      [
        "gemini:gemini-4-hydrogen",
        "gemini:gemini-3.8-flash",
        "gemini:gemini-3.6-flash",
        "gemini:gemini-3-flash-preview",
        "gemini:gemini-3.5-flash-lite",
        "gemini:gemini-3.1-flash-lite",
        "groq:openai/gpt-oss-120b",
      ],
    );
    assert.equal(calls[6]?.userPrompt, compactPrompt);
    assert.ok(calls.slice(0, 6).every((c) => c.userPrompt === fullPrompt));
  });

  it("excludes whichever Gemini model already ran as primary from the backup chain", async () => {
    config.gemini_model = GEMINI_FALLBACK_MODELS[2]; // "gemini-3.6-flash"
    const calls: RecordedFetchCall[] = [];

    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const call = parseRecordedCall(input, init);
      calls.push(call);
      if (call.model === "gemini-3.6-flash" || call.model === "gemini-4-hydrogen") {
        return new Response("429", { status: 429 });
      }
      if (call.model === "gemini-3.8-flash") {
        return makeGeminiOk({ ok: true, note: "no-duplicate" });
      }
      throw new Error(`Unexpected model ${call.model}`);
    }) as typeof fetch;

    const result = await LlmAdapter.generateStructuredJson({
      task: "extraction",
      systemPrompt: "sys",
      userPrompt: "prompt",
      schema: testSchema,
      sleepFn: async () => {},
    });

    assert.equal(result.model, "gemini-3.8-flash");
    assert.deepEqual(
      calls.map((c) => c.model),
      ["gemini-3.6-flash", "gemini-4-hydrogen", "gemini-3.8-flash"],
    );
  });

  it("sends compactUserPrompt to groq when userPrompt exceeds 20,000 chars after all Gemini models fail", async () => {
    const calls: RecordedFetchCall[] = [];
    const fullPrompt = "X".repeat(76_000);
    const compactPrompt = "C".repeat(12_000);

    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const call = parseRecordedCall(input, init);
      calls.push(call);
      if (call.provider === "gemini") {
        return new Response("429", { status: 429 });
      }
      return makeOpenAiOk({ ok: true, note: "groq-compact" });
    }) as typeof fetch;

    const result = await LlmAdapter.generateStructuredJson({
      task: "extraction",
      systemPrompt: "sys",
      userPrompt: fullPrompt,
      compactUserPrompt: compactPrompt,
      schema: testSchema,
      sleepFn: async () => {},
    });

    assert.equal(result.provider, "groq");
    assert.equal(result.isFallbackScored, true);
    assert.deepEqual(result.data, { ok: true, note: "groq-compact" });

    const groqCalls = calls.filter((c) => c.provider === "groq");
    assert.equal(groqCalls.length, 1);
    assert.equal(groqCalls[0]?.userPrompt, compactPrompt);
    assert.equal(groqCalls[0]?.userPrompt.length, 12_000);

    const geminiModelsTried = calls.filter((c) => c.provider === "gemini").map((c) => c.model);
    assert.deepEqual(geminiModelsTried, [...GEMINI_FALLBACK_MODELS]);
  });

  it("immediately retries once with compactUserPrompt on HTTP 413 for openrouter", async () => {
    config.gemini_api_key = "";
    config.groq_api_key = "";
    config.openrouter_api_key = "test-openrouter-key";

    const calls: RecordedFetchCall[] = [];
    const sleeps: number[] = [];
    const fullPrompt = "L".repeat(76_000);
    const compactPrompt = "S".repeat(12_000);

    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const call = parseRecordedCall(input, init);
      calls.push(call);
      if (call.userPrompt === fullPrompt) {
        return new Response("Payload Too Large", { status: 413 });
      }
      return makeOpenAiOk({ ok: true, note: "openrouter-413-recovered" });
    }) as typeof fetch;

    const result = await LlmAdapter.generateStructuredJson({
      task: "extraction",
      systemPrompt: "sys",
      userPrompt: fullPrompt,
      compactUserPrompt: compactPrompt,
      schema: testSchema,
      sleepFn: async (ms) => {
        sleeps.push(ms);
      },
    });

    assert.equal(result.provider, "openrouter");
    assert.deepEqual(result.data, { ok: true, note: "openrouter-413-recovered" });
    assert.equal(sleeps.length, 0);
    assert.equal(calls.length, 2);
    assert.equal(calls[0]?.userPrompt, fullPrompt);
    assert.equal(calls[1]?.userPrompt, compactPrompt);
  });

  it("immediately retries once on groq HTTP 413 when userPrompt <= 20,000 chars, and does not loop if compact also 413s", async () => {
    config.gemini_api_key = "";
    config.openrouter_api_key = "";
    config.groq_api_key = "test-groq-key";

    const calls: RecordedFetchCall[] = [];
    const sleeps: number[] = [];
    const mediumPrompt = "M".repeat(19_000);
    const compactPrompt = "S".repeat(10_000);

    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const call = parseRecordedCall(input, init);
      calls.push(call);
      if (call.userPrompt === mediumPrompt) {
        return new Response("Request too large", { status: 413 });
      }
      return makeOpenAiOk({ ok: true, note: "groq-413-recovered" });
    }) as typeof fetch;

    const recovered = await LlmAdapter.generateStructuredJson({
      task: "comparison",
      systemPrompt: "sys",
      userPrompt: mediumPrompt,
      compactUserPrompt: compactPrompt,
      schema: testSchema,
      sleepFn: async (ms) => {
        sleeps.push(ms);
      },
    });

    assert.equal(recovered.provider, "groq");
    assert.deepEqual(recovered.data, { ok: true, note: "groq-413-recovered" });
    assert.equal(sleeps.length, 0);
    assert.deepEqual(
      calls.map((c) => c.userPrompt.length),
      [19_000, 10_000],
    );

    // If compact retry ALSO returns 413, it must stop immediately after 1 compact retry.
    const repeatCalls: RecordedFetchCall[] = [];
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      repeatCalls.push(parseRecordedCall(input, init));
      return new Response("Still too large", { status: 413 });
    }) as typeof fetch;

    await assert.rejects(
      LlmAdapter.generateStructuredJson({
        task: "comparison",
        systemPrompt: "sys",
        userPrompt: mediumPrompt,
        compactUserPrompt: compactPrompt,
        schema: testSchema,
        sleepFn: async () => {},
      }),
      /HTTP 413/,
    );
    assert.equal(repeatCalls.length, 2);
  });
});

describe("Finding 14: extractJsonText, 400/invalid-key retries, body draining, repair prompt limits, and overall deadline", () => {
  beforeEach(() => {
    config.gemini_api_key = "test-gemini-key";
    config.gemini_api_key_fallback = "";
    config.gemini_model = DEFAULT_GEMINI_MODEL;
    config.groq_api_key = "test-groq-key";
    config.groq_api_key_fallback = "";
    config.groq_model = "openai/gpt-oss-120b";
    config.openrouter_api_key = "";
    config.openrouter_api_key_fallback = "";
    config.openrouter_model = "meta-llama/llama-3.3-70b-instruct:free";
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    Object.assign(config, savedConfig);
  });

  it("extractJsonText parses valid JSON arrays of objects directly (raw, fenced, prose-wrapped, empty, unicode)", () => {
    const rawArray = '[{"ok":true,"note":"first"},{"ok":false,"note":"second"}]';
    assert.equal(LlmAdapter.extractJsonText(rawArray), rawArray);
    assert.deepEqual(JSON.parse(LlmAdapter.extractJsonText(rawArray)), [
      { ok: true, note: "first" },
      { ok: false, note: "second" },
    ]);

    const fencedArray = `\`\`\`json\n${rawArray}\n\`\`\``;
    assert.equal(LlmAdapter.extractJsonText(fencedArray), rawArray);

    const proseArray = `Sure! Here are the items:\n${rawArray}\nHope that helps.`;
    assert.equal(LlmAdapter.extractJsonText(proseArray), rawArray);

    assert.equal(LlmAdapter.extractJsonText("[]"), "[]");
    assert.equal(LlmAdapter.extractJsonText('[{"city":"ঢাকা","emoji":"🚀"}]'), '[{"city":"ঢাকা","emoji":"🚀"}]');
    assert.equal(LlmAdapter.extractJsonText(""), "");
    assert.equal(LlmAdapter.extractJsonText("   "), "");
  });

  it("generateStructuredJson accepts valid JSON array responses without triggering repair", async () => {
    config.gemini_api_key = "test-gemini-key";
    config.groq_api_key = "";

    const arraySchema = z.array(testSchema);
    let callCount = 0;

    globalThis.fetch = (async () => {
      callCount += 1;
      return makeGeminiOk([
        { ok: true, note: "one" },
        { ok: false, note: "two" },
      ]);
    }) as typeof fetch;

    const res = await LlmAdapter.generateStructuredJson({
      task: "extraction",
      systemPrompt: "sys",
      userPrompt: "return array",
      schema: arraySchema,
      sleepFn: async () => {},
    });

    assert.equal(callCount, 1);
    assert.deepEqual(res.data, [
      { ok: true, note: "one" },
      { ok: false, note: "two" },
    ]);
  });

  it("does not retry invalid API key on Gemini HTTP 400 across backup models and advances immediately to next provider", async () => {
    const calls: RecordedFetchCall[] = [];
    let geminiBodyDrained = false;

    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const call = parseRecordedCall(input, init);
      calls.push(call);
      if (call.provider === "gemini") {
        let emitted = false;
        const body = new ReadableStream<Uint8Array>({
          pull(controller) {
            if (!emitted) {
              emitted = true;
              controller.enqueue(
                new TextEncoder().encode(
                  JSON.stringify({
                    error: {
                      code: 400,
                      message: "API key not valid. Please pass a valid API key.",
                      details: [{ reason: "API_KEY_INVALID" }],
                    },
                  }),
                ),
              );
            } else {
              geminiBodyDrained = true;
              controller.close();
            }
          },
          cancel() {
            geminiBodyDrained = true;
          },
        });
        return new Response(body, { status: 400 });
      }
      return makeOpenAiOk({ ok: true, note: "groq-fallback" });
    }) as typeof fetch;

    const result = await LlmAdapter.generateStructuredJson({
      task: "extraction",
      systemPrompt: "sys",
      userPrompt: "prompt",
      schema: testSchema,
      sleepFn: async () => {},
    });

    assert.equal(result.provider, "groq");
    assert.equal(geminiBodyDrained, true);
    assert.deepEqual(
      calls.map((c) => `${c.provider}:${c.model}`),
      ["gemini:gemini-4-hydrogen", "groq:openai/gpt-oss-120b"],
    );
  });

  it("drains HTTP 400 body on OpenAI-compatible provider, never retries invalid key 400, and only retries without response_format when json_object is unsupported", async () => {
    config.gemini_api_key = "";
    config.groq_api_key = "bad-groq-key";
    config.openrouter_api_key = "good-openrouter-key";

    const calls: Array<{ call: RecordedFetchCall; hasResponseFormat: boolean }> = [];
    const drainedResponses: boolean[] = [];

    const makeTrackedErrorResponse = (status: number, textPayload: string) => {
      const idx = drainedResponses.length;
      drainedResponses.push(false);
      let consumed = false;
      const stream = new ReadableStream<Uint8Array>({
        pull(controller) {
          if (!consumed) {
            consumed = true;
            controller.enqueue(new TextEncoder().encode(textPayload));
          } else {
            drainedResponses[idx] = true;
            controller.close();
          }
        },
        cancel() {
          drainedResponses[idx] = true;
        },
      });
      return new Response(stream, { status });
    };

    // Case 1: Groq returns HTTP 400 invalid API key -> must drain body, must NOT retry Groq without response_format, must advance to OpenRouter
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const call = parseRecordedCall(input, init);
      const parsedBody = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
      calls.push({ call, hasResponseFormat: "response_format" in parsedBody });
      if (call.provider === "groq") {
        return makeTrackedErrorResponse(400, '{"error":{"message":"Invalid API Key"}}');
      }
      return makeOpenAiOk({ ok: true, note: "openrouter-ok" });
    }) as typeof fetch;

    const r1 = await LlmAdapter.generateStructuredJson({
      task: "comparison",
      systemPrompt: "sys",
      userPrompt: "prompt",
      schema: testSchema,
      sleepFn: async () => {},
    });
    assert.equal(r1.provider, "openrouter");
    assert.equal(calls.filter((c) => c.call.provider === "groq").length, 1);
    assert.equal(drainedResponses[0], true, "Failed 400 response body must be drained");

    // Case 2: Groq rejects response_format=json_object specifically -> must drain first 400 body and retry once without response_format
    calls.length = 0;
    drainedResponses.length = 0;
    config.openrouter_api_key = "";

    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const call = parseRecordedCall(input, init);
      const parsedBody = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
      const hasResponseFormat = "response_format" in parsedBody;
      calls.push({ call, hasResponseFormat });
      if (hasResponseFormat) {
        return makeTrackedErrorResponse(
          400,
          '{"error":{"message":"response_format json_object is not supported by this model"}}',
        );
      }
      return makeOpenAiOk({ ok: true, note: "retried-without-json-mode" });
    }) as typeof fetch;

    const r2 = await LlmAdapter.generateStructuredJson({
      task: "comparison",
      systemPrompt: "sys",
      userPrompt: "prompt",
      schema: testSchema,
      sleepFn: async () => {},
    });
    assert.equal(r2.data.note, "retried-without-json-mode");
    assert.equal(calls.length, 2);
    assert.equal(calls[0]?.hasResponseFormat, true);
    assert.equal(calls[1]?.hasResponseFormat, false);
    assert.equal(drainedResponses[0], true, "First 400 body must be drained before retrying without response_format");
  });

  it("keeps repair prompts strictly within provider limits and preserves </UNTRUSTED_REPO_CODE> delimiters", async () => {
    config.gemini_api_key = "";
    config.openrouter_api_key = "";
    config.groq_api_key = "test-groq-key";

    const calls: RecordedFetchCall[] = [];
    const nearLimitPrompt = `<UNTRUSTED_REPO_CODE>\n${"A".repeat(19_850)}\n</UNTRUSTED_REPO_CODE>`;
    let attempt = 0;

    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      calls.push(parseRecordedCall(input, init));
      attempt += 1;
      if (attempt === 1) {
        // Invalid schema reply to trigger auto-repair
        return makeOpenAiOk({ ok: "not-a-boolean", extra: "E".repeat(5_000) });
      }
      return makeOpenAiOk({ ok: true, note: "repaired-within-limit" });
    }) as typeof fetch;

    const res = await LlmAdapter.generateStructuredJson({
      task: "comparison",
      systemPrompt: "sys",
      userPrompt: nearLimitPrompt,
      schema: testSchema,
      sleepFn: async () => {},
    });

    assert.equal(res.data.note, "repaired-within-limit");
    assert.equal(calls.length, 2);
    const repairPrompt = calls[1]!.userPrompt;
    assert.ok(
      repairPrompt.length <= 20_000,
      `Expected repairPrompt.length <= 20000 for groq, got ${repairPrompt.length}`,
    );
    assert.ok(
      repairPrompt.includes("</UNTRUSTED_REPO_CODE>"),
      "Trimmed repair prompt must preserve closing </UNTRUSTED_REPO_CODE> delimiter",
    );
  });

  it("enforces one overall deadline across the entire provider chain using injected clock", async () => {
    let nowMs = 1_000_000;
    const fakeClock = {
      now: () => new Date(nowMs),
      nowMs: () => nowMs,
    };

    const calls: RecordedFetchCall[] = [];
    const sleeps: number[] = [];

    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      calls.push(parseRecordedCall(input, init));
      // Simulate each provider call taking 3,000ms
      nowMs += 3_000;
      return new Response("503 overloaded", { status: 503 });
    }) as typeof fetch;

    await assert.rejects(
      LlmAdapter.generateStructuredJson({
        task: "extraction",
        systemPrompt: "sys",
        userPrompt: "prompt",
        schema: testSchema,
        overallTimeoutMs: 5_000,
        clock: fakeClock,
        randomFn: () => 0.5,
        sleepFn: async (ms) => {
          sleeps.push(ms);
          nowMs += ms;
        },
      }),
      /deadline|timed out/i,
    );

    // Call 1 took 3000ms -> backoff 1200ms (total 4200ms < 5000ms) -> Call 2 took 3000ms (total 7200ms >= 5000ms) -> MUST STOP, never touch remaining 5 Gemini models or Groq!
    assert.equal(calls.length, 2, `Expected 2 calls before overall deadline stopped chain, got ${calls.length}`);
    assert.deepEqual(sleeps, [1_200]);
  });

  it("BVA: handles empty, truncated, and non-JSON LLM replies cleanly via repair or failover", async () => {
    config.gemini_api_key = "test-gemini-key";
    config.groq_api_key = "test-groq-key";

    const badReplies = [
      "", // empty
      '{"ok": true, "note": "trun', // truncated
      "Sorry, I cannot provide JSON for this request.", // non-JSON
    ];

    for (const badReply of badReplies) {
      let attempt = 0;
      globalThis.fetch = (async () => {
        attempt += 1;
        if (attempt === 1) {
          return new Response(
            JSON.stringify({
              candidates: [{ content: { parts: [{ text: badReply }] } }],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        return makeGeminiOk({ ok: true, note: "recovered" });
      }) as typeof fetch;

      const res = await LlmAdapter.generateStructuredJson({
        task: "extraction",
        systemPrompt: "sys",
        userPrompt: "prompt",
        schema: testSchema,
        sleepFn: async () => {},
      });
      assert.equal(res.data.ok, true);
      assert.equal(attempt, 2);
    }
  });

  it("enforces maxResponseBytes size limit and cancels oversized response stream", async () => {
    config.gemini_api_key = "test-gemini-key";
    config.groq_api_key = "";

    let cancelled = false;
    globalThis.fetch = (async () => {
      let chunks = 0;
      const stream = new ReadableStream<Uint8Array>({
        pull(controller) {
          if (chunks >= 10) {
            controller.close();
            return;
          }
          chunks += 1;
          controller.enqueue(new Uint8Array(2048).fill(65));
        },
        cancel() {
          cancelled = true;
        },
      });
      return new Response(stream, { status: 200 });
    }) as typeof fetch;

    await assert.rejects(
      LlmAdapter.generateStructuredJson({
        task: "extraction",
        systemPrompt: "sys",
        userPrompt: "prompt",
        schema: testSchema,
        maxResponseBytes: 4096,
        sleepFn: async () => {},
      }),
      /size limit|exceeded|too large/i,
    );
    assert.equal(cancelled, true, "Oversized response stream must be cancelled");
  });

  it("applies bounded symmetric jitter on retry delays and handles jitter boundaries cleanly", () => {
    assert.equal(LlmAdapter.computeJitteredDelayMs(1_000, 0.2, () => 0), 800);
    assert.equal(LlmAdapter.computeJitteredDelayMs(1_000, 0.2, () => 0.5), 1_000);
    assert.equal(LlmAdapter.computeJitteredDelayMs(1_000, 0.2, () => 1), 1_200);
    assert.equal(LlmAdapter.computeJitteredDelayMs(0, 0.2, () => 0.5), 0);
    assert.equal(LlmAdapter.computeJitteredDelayMs(-100, 0.2, () => 0.5), 0);
  });

  it("never sleeps past overall deadline when remaining budget is smaller than backoff delay", async () => {
    let nowMs = 5_000_000;
    const fakeClock = {
      now: () => new Date(nowMs),
      nowMs: () => nowMs,
    };

    const calls: RecordedFetchCall[] = [];
    const sleeps: number[] = [];

    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const call = parseRecordedCall(input, init);
      calls.push(call);
      if (call.model === "gemini-4-hydrogen") {
        nowMs += 1_500; // Leaves 500ms < 1200ms retry delay
        return new Response("503 overloaded", { status: 503 });
      }
      nowMs += 100;
      return makeGeminiOk({ ok: true, note: "backup-model-saved-before-deadline" });
    }) as typeof fetch;

    const result = await LlmAdapter.generateStructuredJson({
      task: "extraction",
      systemPrompt: "sys",
      userPrompt: "prompt",
      schema: testSchema,
      overallTimeoutMs: 2_000,
      clock: fakeClock,
      randomFn: () => 0.5,
      sleepFn: async (ms) => {
        sleeps.push(ms);
        nowMs += ms;
      },
    });

    assert.equal(result.provider, "gemini");
    assert.equal(result.model, "gemini-3.8-flash");
    assert.deepEqual(sleeps, [], "Must skip retry sleep when delay >= remaining overall deadline");
  });

  it("caps comparison per-call timeout below overall deadline and fails over immediately across Gemini models", async () => {
    assert.ok(
      DEFAULT_COMPARISON_PER_CALL_TIMEOUT_MS < DEFAULT_OVERALL_COMPARISON_TIMEOUT_MS,
      "Comparison per-call timeout must leave budget for fallback models",
    );

    config.groq_api_key = "test-groq-key";
    config.gemini_api_key = "test-gemini-key";
    config.gemini_model = DEFAULT_GEMINI_MODEL;

    const calls: RecordedFetchCall[] = [];
    const sleeps: number[] = [];

    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const call = parseRecordedCall(input, init);
      calls.push(call);
      if (call.model === "gemini-4-hydrogen") {
        const timeoutErr = new Error("The operation was aborted due to timeout");
        timeoutErr.name = "TimeoutError";
        throw timeoutErr;
      }
      if (call.model === "gemini-3.8-flash") {
        return new Response("Demand spike", { status: 503 });
      }
      if (call.model === "gemini-3.6-flash") {
        return makeGeminiOk({ ok: true, note: "comparison-fallback-ok" });
      }
      throw new Error(`Unexpected call to ${call.provider}:${call.model}`);
    }) as typeof fetch;

    const result = await LlmAdapter.generateStructuredJson({
      task: "comparison",
      systemPrompt: "sys",
      userPrompt: "compare",
      schema: testSchema,
      sleepFn: async (ms) => {
        sleeps.push(ms);
      },
    });

    assert.equal(result.provider, "gemini");
    assert.equal(result.model, "gemini-3.6-flash");
    assert.equal(result.isFallbackScored, false);
    assert.deepEqual(result.data, { ok: true, note: "comparison-fallback-ok" });
    assert.deepEqual(
      calls.map((c) => `${c.provider}:${c.model}`),
      [
        "gemini:gemini-4-hydrogen",
        "gemini:gemini-3.8-flash",
        "gemini:gemini-3.6-flash",
      ],
    );
    assert.deepEqual(sleeps, []);
  });

  it("sends reasoning_effort low only for Groq openai/gpt-oss-* models", async () => {
    const recordedBodies: Array<{ url: string; body: Record<string, unknown> }> = [];

    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
      recordedBodies.push({ url, body });
      return makeOpenAiOk({ ok: true, note: "ok" });
    }) as typeof fetch;

    // 1. Groq with openai/gpt-oss-120b -> includes reasoning_effort: "low"
    config.gemini_api_key = "";
    config.openrouter_api_key = "";
    config.groq_api_key = "test-groq-key";
    config.groq_model = "openai/gpt-oss-120b";

    await LlmAdapter.generateStructuredJson({
      task: "comparison",
      systemPrompt: "sys",
      userPrompt: "prompt",
      schema: testSchema,
    });
    assert.equal(recordedBodies[0]?.body.reasoning_effort, "low");

    // 2. Groq with non-gpt-oss model -> omits reasoning_effort
    config.groq_model = "qwen/qwen3.8-27b";
    await LlmAdapter.generateStructuredJson({
      task: "comparison",
      systemPrompt: "sys",
      userPrompt: "prompt",
      schema: testSchema,
    });
    assert.equal("reasoning_effort" in (recordedBodies[1]?.body ?? {}), false);

    // 3. OpenRouter -> omits reasoning_effort even if model starts with openai/gpt-oss-
    config.groq_api_key = "";
    config.openrouter_api_key = "test-openrouter-key";
    config.openrouter_model = "openai/gpt-oss-120b";
    await LlmAdapter.generateStructuredJson({
      task: "comparison",
      systemPrompt: "sys",
      userPrompt: "prompt",
      schema: testSchema,
    });
    assert.equal("reasoning_effort" in (recordedBodies[2]?.body ?? {}), false);
  });

  it("caps extraction per-call timeout below overall deadline and fails over immediately on Gemini TimeoutError", async () => {
    assert.ok(
      DEFAULT_PER_CALL_TIMEOUT_MS * 2 < DEFAULT_OVERALL_EXTRACTION_TIMEOUT_MS,
      "Extraction per-call timeout must leave plenty of budget for fallback models",
    );

    const calls: RecordedFetchCall[] = [];
    const sleeps: number[] = [];

    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const call = parseRecordedCall(input, init);
      calls.push(call);
      if (call.model === "gemini-4-hydrogen") {
        const timeoutErr = new Error("The operation was aborted due to timeout");
        timeoutErr.name = "TimeoutError";
        throw timeoutErr;
      }
      if (call.model === "gemini-3.8-flash") {
        return makeGeminiOk({ ok: true, note: "extraction-timeout-failover-ok" });
      }
      throw new Error(`Unexpected call to ${call.provider}:${call.model}`);
    }) as typeof fetch;

    const result = await LlmAdapter.generateStructuredJson({
      task: "extraction",
      systemPrompt: "sys",
      userPrompt: "extract",
      schema: testSchema,
      sleepFn: async (ms) => {
        sleeps.push(ms);
      },
    });

    assert.equal(result.provider, "gemini");
    assert.equal(result.model, "gemini-3.8-flash");
    assert.deepEqual(result.data, { ok: true, note: "extraction-timeout-failover-ok" });
    assert.deepEqual(
      calls.map((c) => `${c.provider}:${c.model}`),
      ["gemini:gemini-4-hydrogen", "gemini:gemini-3.8-flash"],
    );
    assert.deepEqual(sleeps, []);
  });
});

describe("Strict backup key failover (*_1 keys)", () => {
  beforeEach(() => {
    config.gemini_api_key = "primary-gemini-key";
    config.gemini_api_key_fallback = "backup-gemini-key";
    config.gemini_model = DEFAULT_GEMINI_MODEL;
    config.groq_api_key = "primary-groq-key";
    config.groq_api_key_fallback = "backup-groq-key";
    config.groq_model = "openai/gpt-oss-120b";
    config.openrouter_api_key = "";
    config.openrouter_api_key_fallback = "backup-openrouter-key";
    config.openrouter_model = "meta-llama/llama-3.3-70b-instruct:free";
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    Object.assign(config, savedConfig);
  });

  it("uses primary key first on extraction and never invokes other primaries or backups when primary succeeds", async () => {
    const calls: RecordedFetchCall[] = [];
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      calls.push(parseRecordedCall(input, init));
      return makeGeminiOk({ ok: true, note: "primary-gemini-ok" });
    }) as typeof fetch;

    const result = await LlmAdapter.generateStructuredJson({
      task: "extraction",
      systemPrompt: "sys",
      userPrompt: "prompt",
      schema: testSchema,
      sleepFn: async () => {},
    });

    assert.equal(result.provider, "gemini");
    assert.equal(result.keyTier, "primary");
    assert.equal(result.isFallbackScored, false);
    assert.deepEqual(
      calls.map((c) => `${c.provider}:${c.apiKey}:${c.model}`),
      [`gemini:primary-gemini-key:${DEFAULT_GEMINI_MODEL}`],
    );
  });

  it("exhausts all primary keys before touching any backup key on extraction", async () => {
    const calls: RecordedFetchCall[] = [];
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const call = parseRecordedCall(input, init);
      calls.push(call);
      if (call.apiKey === "primary-gemini-key") {
        return new Response("429 quota", { status: 429 });
      }
      if (call.apiKey === "primary-groq-key") {
        return makeOpenAiOk({ ok: true, note: "primary-groq-ok" });
      }
      throw new Error(`Unexpected backup call to ${call.provider}:${call.apiKey}`);
    }) as typeof fetch;

    const result = await LlmAdapter.generateStructuredJson({
      task: "extraction",
      systemPrompt: "sys",
      userPrompt: "prompt",
      schema: testSchema,
      sleepFn: async () => {},
    });

    assert.equal(result.provider, "groq");
    assert.equal(result.keyTier, "primary");
    assert.equal(result.isFallbackScored, true);
    assert.deepEqual(
      calls.map((c) => `${c.provider}:${c.apiKey}`),
      [
        ...GEMINI_FALLBACK_MODELS.map(() => "gemini:primary-gemini-key"),
        "groq:primary-groq-key",
      ],
    );
  });

  it("routes extraction through full primary tier then backup tier including OpenRouter backup-only key", async () => {
    const calls: RecordedFetchCall[] = [];
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const call = parseRecordedCall(input, init);
      calls.push(call);
      if (call.apiKey === "backup-openrouter-key") {
        return makeOpenAiOk({ ok: true, note: "backup-openrouter-ok" });
      }
      return new Response("429 quota", { status: 429 });
    }) as typeof fetch;

    const resOpenRouter = await LlmAdapter.generateStructuredJson({
      task: "extraction",
      systemPrompt: "sys",
      userPrompt: "prompt",
      schema: testSchema,
      retryDelaysMs: [],
      sleepFn: async () => {},
    });

    assert.equal(resOpenRouter.provider, "openrouter");
    assert.equal(resOpenRouter.keyTier, "backup");
    assert.equal(resOpenRouter.isFallbackScored, true);
    assert.deepEqual(
      calls.map((c) => `${c.provider}:${c.apiKey}:${c.model}`),
      [
        ...GEMINI_FALLBACK_MODELS.map((m) => `gemini:primary-gemini-key:${m}`),
        "groq:primary-groq-key:openai/gpt-oss-120b",
        ...GEMINI_FALLBACK_MODELS.map((m) => `gemini:backup-gemini-key:${m}`),
        "openrouter:backup-openrouter-key:meta-llama/llama-3.3-70b-instruct:free",
      ],
    );

    // If backup OpenRouter also fails, falls through to backup Groq.
    calls.length = 0;
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const call = parseRecordedCall(input, init);
      calls.push(call);
      if (call.apiKey === "backup-groq-key") {
        return makeOpenAiOk({ ok: true, note: "backup-groq-ok" });
      }
      return new Response("429 quota", { status: 429 });
    }) as typeof fetch;

    const resGroqBackup = await LlmAdapter.generateStructuredJson({
      task: "extraction",
      systemPrompt: "sys",
      userPrompt: "prompt",
      schema: testSchema,
      retryDelaysMs: [],
      sleepFn: async () => {},
    });

    assert.equal(resGroqBackup.provider, "groq");
    assert.equal(resGroqBackup.keyTier, "backup");
    assert.equal(resGroqBackup.isFallbackScored, true);
    assert.deepEqual(
      calls.map((c) => `${c.provider}:${c.apiKey}`),
      [
        ...GEMINI_FALLBACK_MODELS.map(() => "gemini:primary-gemini-key"),
        "groq:primary-groq-key",
        ...GEMINI_FALLBACK_MODELS.map(() => "gemini:backup-gemini-key"),
        "openrouter:backup-openrouter-key",
        "groq:backup-groq-key",
      ],
    );
  });

  it("routes comparison through primary (gemini -> groq) then backup (gemini -> groq -> openrouter)", async () => {
    const calls: RecordedFetchCall[] = [];
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const call = parseRecordedCall(input, init);
      calls.push(call);
      if (call.apiKey === "backup-openrouter-key") {
        return makeOpenAiOk({ ok: true, note: "comparison-openrouter-backup-ok" });
      }
      return new Response("429 quota", { status: 429 });
    }) as typeof fetch;

    const result = await LlmAdapter.generateStructuredJson({
      task: "comparison",
      systemPrompt: "sys",
      userPrompt: "prompt",
      schema: testSchema,
      retryDelaysMs: [],
      sleepFn: async () => {},
    });

    assert.equal(result.provider, "openrouter");
    assert.equal(result.keyTier, "backup");
    assert.equal(result.isFallbackScored, true);
    assert.deepEqual(
      calls.map((c) => `${c.provider}:${c.apiKey}`),
      [
        ...GEMINI_FALLBACK_MODELS.map(() => "gemini:primary-gemini-key"),
        "groq:primary-groq-key",
        ...GEMINI_FALLBACK_MODELS.map(() => "gemini:backup-gemini-key"),
        "groq:backup-groq-key",
        "openrouter:backup-openrouter-key",
      ],
    );
  });

  it("skips remaining primary Gemini models on invalid primary key 400 but still uses backup Gemini key after primary tier fails", async () => {
    const calls: RecordedFetchCall[] = [];
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const call = parseRecordedCall(input, init);
      calls.push(call);
      if (call.apiKey === "primary-gemini-key") {
        return new Response(
          JSON.stringify({
            error: {
              code: 400,
              message: "API key not valid. Please pass a valid API key.",
              details: [{ reason: "API_KEY_INVALID" }],
            },
          }),
          { status: 400 },
        );
      }
      if (call.apiKey === "primary-groq-key") {
        return new Response("429 quota", { status: 429 });
      }
      if (call.apiKey === "backup-gemini-key") {
        return makeGeminiOk({ ok: true, note: "backup-gemini-saved" });
      }
      throw new Error(`Unexpected call to ${call.provider}:${call.apiKey}`);
    }) as typeof fetch;

    const result = await LlmAdapter.generateStructuredJson({
      task: "extraction",
      systemPrompt: "sys",
      userPrompt: "prompt",
      schema: testSchema,
      retryDelaysMs: [],
      sleepFn: async () => {},
    });

    assert.equal(result.provider, "gemini");
    assert.equal(result.keyTier, "backup");
    assert.equal(result.isFallbackScored, false);
    assert.deepEqual(
      calls.map((c) => `${c.provider}:${c.apiKey}:${c.model}`),
      [
        `gemini:primary-gemini-key:${DEFAULT_GEMINI_MODEL}`,
        "groq:primary-groq-key:openai/gpt-oss-120b",
        `gemini:backup-gemini-key:${DEFAULT_GEMINI_MODEL}`,
      ],
    );
  });

  it("runs OpenRouter using OPENROUTER_API_KEY_1 when all primary and other backup keys are empty", async () => {
    config.gemini_api_key = "";
    config.gemini_api_key_fallback = "";
    config.groq_api_key = "";
    config.groq_api_key_fallback = "";
    config.openrouter_api_key = "";
    config.openrouter_api_key_fallback = "backup-openrouter-key";

    const calls: RecordedFetchCall[] = [];
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      calls.push(parseRecordedCall(input, init));
      return makeOpenAiOk({ ok: true, note: "backup-only-openrouter" });
    }) as typeof fetch;

    const result = await LlmAdapter.generateStructuredJson({
      task: "extraction",
      systemPrompt: "sys",
      userPrompt: "prompt",
      schema: testSchema,
      sleepFn: async () => {},
    });

    assert.equal(result.provider, "openrouter");
    assert.equal(result.keyTier, "backup");
    assert.equal(result.isFallbackScored, false);
    assert.deepEqual(
      calls.map((c) => `${c.provider}:${c.apiKey}`),
      ["openrouter:backup-openrouter-key"],
    );
  });

  it("deduplicates backup key when identical to primary key", async () => {
    config.gemini_api_key = "same-gemini-key";
    config.gemini_api_key_fallback = "same-gemini-key";
    config.groq_api_key = "";
    config.groq_api_key_fallback = "";
    config.openrouter_api_key = "";
    config.openrouter_api_key_fallback = "";

    const calls: RecordedFetchCall[] = [];
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      calls.push(parseRecordedCall(input, init));
      return new Response("429 quota", { status: 429 });
    }) as typeof fetch;

    await assert.rejects(
      LlmAdapter.generateStructuredJson({
        task: "extraction",
        systemPrompt: "sys",
        userPrompt: "prompt",
        schema: testSchema,
        sleepFn: async () => {},
      }),
      /All configured LLM providers failed/,
    );

    assert.equal(calls.length, GEMINI_FALLBACK_MODELS.length);
  });
});
