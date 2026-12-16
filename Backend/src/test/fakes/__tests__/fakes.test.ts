import "../../setup";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { downloadCloudinaryOrRemoteFile, uploadToCloudinary } from "../../../app/lib/cloudinary";
import { generateStructuredJson } from "../../../app/lib/llmAdapter";
import { FakeClock, FakeCloudinary, FakeGitHub, FakeLlm } from "../index";

describe("Test Fakes", () => {
  it("FakeClock controls time deterministically and returns defensive Date copies", () => {
    const clock = new FakeClock("2026-05-01T10:00:00.000Z");
    const first = clock.now();
    first.setUTCFullYear(1999);
    assert.equal(clock.now().toISOString(), "2026-05-01T10:00:00.000Z");

    clock.advance(500);
    assert.equal(clock.now().toISOString(), "2026-05-01T10:00:00.500Z");
    clock.advanceSeconds(2);
    assert.equal(clock.now().toISOString(), "2026-05-01T10:00:02.500Z");

    clock.set("2026-06-01T00:00:00.000Z");
    assert.equal(clock.now().toISOString(), "2026-06-01T00:00:00.000Z");
    clock.reset();
    assert.equal(clock.now().toISOString(), "2026-05-01T10:00:00.000Z");
  });

  it("FakeGitHub supports 200, 401, 403, 429, 502, timeout, slow, and malformedBody", async () => {
    const gh = new FakeGitHub();
    const handle = gh.install();
    try {
      // 200 default
      const okRes = await fetch("https://api.github.com/user");
      assert.equal(okRes.status, 200);
      assert.equal(((await okRes.json()) as { login: string }).login, "octocat");

      // 401, 403, 429, 502
      for (const status of [401, 403, 429, 502] as const) {
        gh.enqueueFault({ mode: "httpError", status });
        const errRes = await fetch("https://api.github.com/user");
        assert.equal(errRes.status, status);
      }

      // timeout with AbortSignal
      gh.enqueueFault({ mode: "timeout", delayMs: 250 });
      await assert.rejects(
        () => fetch("https://api.github.com/user", { signal: AbortSignal.timeout(20) }),
        (err: Error) => err.name === "TimeoutError" || err.name === "AbortError",
      );

      // slow response
      gh.enqueueFault({
        mode: "slow",
        delayMs: 35,
        then: { mode: "ok", status: 200, body: { login: "slow-octo" } },
      });
      const started = Date.now();
      const slowRes = await fetch("https://api.github.com/user");
      assert.ok(Date.now() - started >= 25);
      assert.equal(((await slowRes.json()) as { login: string }).login, "slow-octo");

      // malformedBody
      gh.enqueueFault({ mode: "malformedBody", status: 200, rawBody: '{"login":' });
      const badRes = await fetch("https://api.github.com/user");
      assert.equal(badRes.status, 200);
      await assert.rejects(() => badRes.json(), SyntaxError);
    } finally {
      handle.restore();
    }
  });

  it("FakeLlm supports 200, 401, 403, 429, 502, timeout, slow, and malformedBody", async () => {
    const llm = new FakeLlm();
    const handle = llm.install();
    try {
      llm.setStructuredResponse({ winner: "A", score: 88 });
      const okRes = await fetch("https://api.groq.com/openai/v1/chat/completions", { method: "POST" });
      assert.equal(okRes.status, 200);
      const okJson = (await okRes.json()) as { choices: Array<{ message: { content: string } }> };
      assert.deepEqual(JSON.parse(okJson.choices[0].message.content), { winner: "A", score: 88 });

      for (const status of [401, 403, 429, 502] as const) {
        llm.enqueueFault({ mode: "httpError", status });
        const res = await fetch("https://openrouter.ai/api/v1/chat/completions", { method: "POST" });
        assert.equal(res.status, status);
      }

      llm.enqueueFault({ mode: "timeout", delayMs: 250 });
      await assert.rejects(
        () =>
          fetch("https://generativelanguage.googleapis.com/v1beta/models/x:generateContent", {
            method: "POST",
            signal: AbortSignal.timeout(20),
          }),
        (err: Error) => err.name === "TimeoutError" || err.name === "AbortError",
      );

      llm.enqueueFault({
        mode: "slow",
        delayMs: 30,
        then: { mode: "ok", status: 200, body: { choices: [{ message: { content: '{"ok":true}' } }] } },
      });
      const t0 = Date.now();
      const slow = await fetch("https://api.groq.com/openai/v1/chat/completions", { method: "POST" });
      assert.ok(Date.now() - t0 >= 20);
      assert.equal(slow.status, 200);

      llm.enqueueFault({ mode: "malformedBody", status: 200, rawBody: "not-json{{" });
      const malformed = await fetch("https://api.groq.com/openai/v1/chat/completions", { method: "POST" });
      await assert.rejects(() => malformed.json(), SyntaxError);

      // Smoke-check export availability from llmAdapter without network
      assert.equal(typeof generateStructuredJson, "function");
    } finally {
      handle.restore();
    }
  });

  it("FakeCloudinary supports 200, 401, 403, 429, 502, timeout, slow, and malformedBody", async () => {
    const cloud = new FakeCloudinary();
    const handle = cloud.install();
    try {
      const pdfBytes = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF");
      const uploaded = await uploadToCloudinary(pdfBytes, "candidate_cvs", { resource_type: "raw" });
      assert.ok(uploaded.secure_url.includes("res.cloudinary.com"));

      const downloaded = await downloadCloudinaryOrRemoteFile(uploaded.secure_url);
      assert.equal(downloaded.size, pdfBytes.length);

      for (const status of [401, 403, 429, 502] as const) {
        cloud.enqueueFault({ mode: "httpError", status });
        await assert.rejects(
          () => uploadToCloudinary(pdfBytes, "candidate_cvs"),
          (err: Error & { http_code?: number }) => err.http_code === status,
        );
      }

      cloud.enqueueFault({ mode: "timeout", delayMs: 25 });
      await assert.rejects(
        () => uploadToCloudinary(pdfBytes, "candidate_cvs"),
        /timed out/i,
      );

      cloud.enqueueFault({
        mode: "slow",
        delayMs: 30,
        then: { mode: "ok", status: 200, body: { public_id: "slow/1", secure_url: "https://res.cloudinary.com/testcloud/raw/upload/v1/slow/1" } },
      });
      const t0 = Date.now();
      const slowUpload = await uploadToCloudinary(pdfBytes, "slow");
      assert.ok(Date.now() - t0 >= 20);
      assert.equal(slowUpload.public_id, "slow/1");

      cloud.enqueueFault({ mode: "malformedBody", status: 200, rawBody: "{broken" });
      await assert.rejects(() => uploadToCloudinary(pdfBytes, "candidate_cvs"), SyntaxError);
    } finally {
      handle.restore();
    }
  });
});
