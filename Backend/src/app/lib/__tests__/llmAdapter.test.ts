import "../../../test/setup";
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { z } from "zod";
import config from "../../config";
import {
  DEFAULT_GEMINI_MODEL,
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
}

const originalFetch = globalThis.fetch;
const savedConfig = {
  gemini_api_key: config.gemini_api_key,
  gemini_model: config.gemini_model,
  groq_api_key: config.groq_api_key,
  groq_model: config.groq_model,
  openrouter_api_key: config.openrouter_api_key,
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

  if (url.includes("generativelanguage.googleapis.com")) {
    const match = url.match(/\/models\/([^:]+):generateContent/);
    const model = decodeURIComponent(match?.[1] ?? "");
    const contents = body.contents as Array<{ parts?: Array<{ text?: string }> }> | undefined;
    const userPrompt = contents?.[0]?.parts?.[0]?.text ?? "";
    return { url, provider: "gemini", model, userPrompt };
  }

  const provider = url.includes("api.groq.com") ? "groq" : "openrouter";
  const messages = body.messages as Array<{ role?: string; content?: string }> | undefined;
  const userPrompt = messages?.find((m) => m.role === "user")?.content ?? "";
  return {
    url,
    provider,
    model: String(body.model ?? ""),
    userPrompt,
  };
};

describe("LlmAdapter resilience and fallback", () => {
  beforeEach(() => {
    config.gemini_api_key = "test-gemini-key";
    config.gemini_model = DEFAULT_GEMINI_MODEL;
    config.groq_api_key = "test-groq-key";
    config.groq_model = "openai/gpt-oss-120b";
    config.openrouter_api_key = "";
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
