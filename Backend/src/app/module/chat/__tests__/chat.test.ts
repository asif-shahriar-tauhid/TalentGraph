import "../../../../test/setup";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import httpStatus from "http-status";
import { LlmDeadlineExceededError, type LlmChatCallOptions } from "../../../lib/llmAdapter";
import {
  AI_QUIZ_FREE_TIER_MAX_QUESTIONS,
  AI_QUIZ_PAID_TIER_MAX_QUESTIONS,
} from "../../assessment/assessment.helpers";
import {
  FREE_MONTHLY_CV_LIMIT,
  MAX_CV_REPOS,
  PREMIUM_MONTHLY_CV_LIMIT,
} from "../../cvBuilder/cvBuilder.interface";
import { MAX_SELECTED_REPOS } from "../../github/github.evidence";
import { PAYMENT_PLANS, getMonthlySyncLimit } from "../../payment/payment.plans";
import { AppError } from "../../../utils/AppError";
import type { ChatPrismaClient, ChatRedisClient, ChatUser } from "../chat.interface";
import { buildPlatformKnowledge, getSuggestedPrompts } from "../chat.knowledge";
import { createChatService } from "../chat.service";
import { ChatValidation } from "../chat.validation";

const VALID_UUID_1 = "11111111-1111-4111-8111-111111111111";
const VALID_UUID_2 = "22222222-2222-4222-8222-222222222222";
const VALID_UUID_3 = "33333333-3333-4333-8333-333333333333";

const CANDIDATE_USER: ChatUser = {
  userId: "cand-user-1",
  email: "cand@example.com",
  name: "Candidate One",
  role: "CANDIDATE",
};

const RECRUITER_USER: ChatUser = {
  userId: "rec-user-1",
  email: "rec@example.com",
  name: "Recruiter One",
  role: "RECRUITER",
};

const createFakeRedis = (opts: { isReady?: boolean; nowMs?: () => number } = {}) => {
  const strings = new Map<string, { value: string; expiresAtMs: number | null }>();
  const setCalls: Array<{ key: string; value: string; options?: { EX?: number } }> = [];
  const delCalls: string[] = [];
  const now = opts.nowMs ?? (() => Date.now());

  const readLive = (key: string) => {
    const entry = strings.get(key);
    if (!entry) return null;
    if (entry.expiresAtMs !== null && now() >= entry.expiresAtMs) {
      strings.delete(key);
      return null;
    }
    return entry;
  };

  const client: ChatRedisClient = {
    isReady: opts.isReady ?? true,
    async get(key) {
      return readLive(key)?.value ?? null;
    },
    async set(key, value, options) {
      setCalls.push({ key, value, options });
      strings.set(key, {
        value,
        expiresAtMs: options?.EX ? now() + options.EX * 1000 : null,
      });
      return "OK";
    },
    async del(key) {
      delCalls.push(key);
      return Number(strings.delete(key));
    },
    async incr(key) {
      const existing = readLive(key);
      const next = existing ? Number(existing.value) + 1 : 1;
      strings.set(key, {
        value: String(next),
        expiresAtMs: existing?.expiresAtMs ?? null,
      });
      return next;
    },
    async expire(key, seconds) {
      const existing = strings.get(key);
      if (existing) {
        existing.expiresAtMs = now() + seconds * 1000;
      }
      return 1;
    },
  };

  return { client, strings, setCalls, delCalls };
};

const createFakePrisma = (activeAttempt: { id: string } | null = null) => {
  let calls = 0;
  let lastWhere: unknown = null;
  const client: ChatPrismaClient = {
    assessmentAttempt: {
      async findFirst(args) {
        calls += 1;
        lastWhere = args.where;
        return activeAttempt;
      },
    },
  };
  return {
    client,
    getCalls: () => calls,
    getLastWhere: () => lastWhere,
  };
};

describe("ChatValidation", () => {
  it("accepts valid English, Bangla, and Banglish messages with optional metadata", () => {
    const samples = [
      { message: "How does SkillGraph scoring work?" },
      { message: "স্কিলগ্রাফ স্কোর কীভাবে হিসাব করা হয়?" },
      { message: "Amar GitHub sync kotokkhon lagbe?", sessionId: VALID_UUID_1, currentPath: "/candidate/skillgraph" },
      {
        message: "Tell me about this candidate",
        currentPath: "/recruiter/candidates/abc",
        context: { jobId: VALID_UUID_1, candidateId: VALID_UUID_2, assessmentId: VALID_UUID_3 },
      },
    ];

    for (const sample of samples) {
      const res = ChatValidation.sendMessageSchema.safeParse(sample);
      assert.equal(res.success, true, `Expected valid payload: ${JSON.stringify(sample)}`);
    }

    assert.equal(ChatValidation.resetHistorySchema.safeParse({}).success, true);
    assert.equal(ChatValidation.resetHistorySchema.safeParse({ sessionId: VALID_UUID_1 }).success, true);
  });

  it("rejects empty messages, >1000 chars, invalid UUIDs, and unsafe currentPath values", () => {
    assert.equal(ChatValidation.sendMessageSchema.safeParse({ message: "" }).success, false);
    assert.equal(ChatValidation.sendMessageSchema.safeParse({ message: "   \n  " }).success, false);
    assert.equal(ChatValidation.sendMessageSchema.safeParse({ message: "a".repeat(1001) }).success, false);
    assert.equal(
      ChatValidation.sendMessageSchema.safeParse({ message: "hi", sessionId: "not-a-uuid" }).success,
      false,
    );
    assert.equal(
      ChatValidation.sendMessageSchema.safeParse({ message: "hi", context: { jobId: "bad" } }).success,
      false,
    );
    assert.equal(
      ChatValidation.sendMessageSchema.safeParse({ message: "hi", currentPath: "pricing" }).success,
      false,
    );
    assert.equal(
      ChatValidation.sendMessageSchema.safeParse({ message: "hi", currentPath: "/ok\nInjected" }).success,
      false,
    );
    assert.equal(
      ChatValidation.sendMessageSchema.safeParse({ message: "hi", currentPath: "/ok\r\n" }).success,
      false,
    );
    assert.equal(
      ChatValidation.sendMessageSchema.safeParse({ message: "hi", currentPath: "/ok\ttab" }).success,
      false,
    );
    assert.equal(
      ChatValidation.sendMessageSchema.safeParse({ message: "hi", currentPath: `/${"a".repeat(200)}` }).success,
      false,
    );
    assert.equal(ChatValidation.resetHistorySchema.safeParse({ sessionId: "bad" }).success, false);
  });
});

describe("chat.knowledge", () => {
  it("dynamically includes live PAYMENT_PLANS prices and FREE monthly sync limit", () => {
    const knowledge = buildPlatformKnowledge();

    assert.ok(knowledge.includes(String(PAYMENT_PLANS.CANDIDATE_PREMIUM.amountBdt)));
    assert.ok(knowledge.includes(String(PAYMENT_PLANS.RECRUITER_STARTER.amountBdt)));
    assert.ok(knowledge.includes(String(PAYMENT_PLANS.RECRUITER_GROWTH.amountBdt)));
    assert.ok(knowledge.includes(String(PAYMENT_PLANS.RECRUITER_PAY_PER_JOB.amountBdt)));
    assert.ok(knowledge.includes(String(getMonthlySyncLimit("FREE"))));
    assert.ok(knowledge.includes("/billing/result"));
    assert.ok(knowledge.includes("GitHub OAuth"));
    assert.ok(knowledge.includes("Google OAuth"));
  });

  it("includes exact 75/25 SkillGraph scoring breakdown and sub-metric weights", () => {
    const knowledge = buildPlatformKnowledge();

    // 75% Rubric dimensions (0-10 each, scaled to 15 pts max)
    for (const token of [
      "Code Quality",
      "Logical Problem Solving",
      "Topic Depth",
      "Engineering Rigor",
      "Architecture & Creativity",
      "75",
      "15 pts",
      "6/10",
      "7/10",
    ]) {
      assert.ok(knowledge.includes(token), `Missing rubric token: ${token}`);
    }

    // 25% Objective Git metrics exact breakdown
    for (const token of [
      "Authored Substance",
      "8.0 pts",
      "5.8 pts",
      "2.2 pts",
      "Iterative Depth & Consistency",
      "7.0 pts",
      "4.5 pts",
      "2.5 pts",
      "0.35x",
      "Verified Concept Breadth",
      "6.0 pts",
      "3.8 pts",
      "Recency",
      "4.0 pts",
      "60 days",
      "0.8 pt floor",
      "+8.0",
    ]) {
      assert.ok(knowledge.includes(token), `Missing git metric token: ${token}`);
    }
  });

  it("includes GitHub sync workflow, updated ATS CV Builder, Profile Readiness, and navigation routes", () => {
    const knowledge = buildPlatformKnowledge();

    for (const token of [
      "Connected GitHub Repositories",
      "Save selection",
      "Sync selected repositories",
      "Revoke GitHub Connection",
      String(MAX_SELECTED_REPOS),
      String(getMonthlySyncLimit("FREE")),
      String(getMonthlySyncLimit("PREMIUM")),
      "Asia/Dhaka",
      "1. Setup & Inputs",
      "2. Generated CV",
      String(MAX_CV_REPOS),
      String(FREE_MONTHLY_CV_LIMIT),
      String(PREMIUM_MONTHLY_CV_LIMIT),
      "score-free",
      "Synced-only deep bullets",
      "Download PDF",
      "Download DOCX",
      "Save as My Profile CV",
      "Unlimited free edits, downloads, and saves",
      "10%",
      "20%",
      "15%",
      "25%",
      "/candidate/dashboard",
      "/candidate/profile",
      "/candidate/skillgraph",
      "/candidate/cv-builder",
      "/candidate/jobs",
      "/candidate/applications",
      "/candidate/assessments",
      "/candidate/subscription",
      "/recruiter/dashboard",
      "/recruiter/company",
      "/recruiter/jobs",
      "/recruiter/applicants",
      "/recruiter/assessments",
      "/recruiter/pipeline",
      "/recruiter/billing",
      "/login",
      "/register",
      "/pricing",
    ]) {
      assert.ok(knowledge.includes(token), `Missing platform knowledge token: ${token}`);
    }
  });

  it("includes post-posting assessment management and tiered AI Quiz Generator details", () => {
    const knowledge = buildPlatformKnowledge();

    for (const token of [
      "/recruiter/jobs/[jobId]/applicants",
      "/recruiter/jobs/[jobId]/edit",
      "/recruiter/assessments",
      "New Assessment",
      "notifies existing active applicants automatically",
      "Generate with AI",
      "wrong options are set to `0`",
      `${AI_QUIZ_FREE_TIER_MAX_QUESTIONS} questions on Free`,
      `${AI_QUIZ_PAID_TIER_MAX_QUESTIONS} questions on Paid recruiter plans`,
      "Starter",
      "Pay-Per-Job",
      "Growth",
      `up to ${AI_QUIZ_FREE_TIER_MAX_QUESTIONS} questions per assessment`,
    ]) {
      assert.ok(knowledge.includes(token), `Missing recruiter assessment token: ${token}`);
    }
  });

  it("returns up to 3 deterministic suggested prompts tailored to role and route", () => {
    const guestPrompts = getSuggestedPrompts("GUEST", "/");
    const cvBuilderPrompts = getSuggestedPrompts("CANDIDATE", "/candidate/cv-builder");
    const profilePrompts = getSuggestedPrompts("CANDIDATE", "/candidate/profile");
    const dashboardPrompts = getSuggestedPrompts("CANDIDATE", "/candidate/dashboard");
    const skillGraphPrompts = getSuggestedPrompts("CANDIDATE", "/candidate/skillgraph");
    const reviewPrompts = getSuggestedPrompts("RECRUITER", "/recruiter/assessments/123/review");
    const pricingPrompts = getSuggestedPrompts("GUEST", "/pricing");

    for (const list of [
      guestPrompts,
      cvBuilderPrompts,
      profilePrompts,
      dashboardPrompts,
      skillGraphPrompts,
      reviewPrompts,
      pricingPrompts,
    ]) {
      assert.ok(list.length > 0 && list.length <= 3);
      assert.ok(list.every((p) => typeof p === "string" && p.length > 0));
    }

    assert.notDeepEqual(skillGraphPrompts, reviewPrompts);
    assert.notDeepEqual(cvBuilderPrompts, profilePrompts);
    assert.ok(pricingPrompts.some((p) => p.toLowerCase().includes("bkash")));
    assert.ok(cvBuilderPrompts.some((p) => p.toLowerCase().includes("cv")));
    assert.ok(profilePrompts.some((p) => p.toLowerCase().includes("github")));
  });
});

describe("ChatService", () => {
  it("enforces kill switch with 503 without calling Prisma or LLM", async () => {
    const prisma = createFakePrisma();
    const redis = createFakeRedis();
    let llmCalls = 0;

    const service = createChatService({
      prisma: prisma.client,
      redis: redis.client,
      config: { chatbot_enabled: false },
      generateChatText: async () => {
        llmCalls += 1;
        return {
          text: "unused",
          provider: "gemini",
          model: "gemini-3.5-flash-lite",
          isFallbackScored: false,
        };
      },
    });

    assert.deepEqual(service.getStatus(), { enabled: false });

    await assert.rejects(
      service.sendMessage({
        user: CANDIDATE_USER,
        clientIp: "127.0.0.1",
        input: { message: "Hello" },
      }),
      (err: unknown) =>
        err instanceof AppError && err.statusCode === httpStatus.SERVICE_UNAVAILABLE,
    );

    assert.equal(prisma.getCalls(), 0);
    assert.equal(llmCalls, 0);
  });

  it("blocks CANDIDATE with active STARTED assessment (403) before rate-limit or LLM, and allows non-active/recruiter", async () => {
    const blockedPrisma = createFakePrisma({ id: "attempt-1" });
    const redis = createFakeRedis();
    let llmCalls = 0;

    const blockedService = createChatService({
      prisma: blockedPrisma.client,
      redis: redis.client,
      config: { chatbot_enabled: true },
      generateChatText: async () => {
        llmCalls += 1;
        return {
          text: "Hello!",
          provider: "gemini",
          model: "gemini-3.5-flash-lite",
          isFallbackScored: false,
        };
      },
    });

    await assert.rejects(
      blockedService.sendMessage({
        user: CANDIDATE_USER,
        clientIp: "10.0.0.1",
        input: { message: "Give me the answer" },
      }),
      (err: unknown) =>
        err instanceof AppError &&
        err.statusCode === httpStatus.FORBIDDEN &&
        /paused during an active proctored assessment/i.test(err.message),
    );

    assert.equal(llmCalls, 0);
    assert.equal(redis.strings.size, 0, "Rate-limit counters must not be charged when blocked");
    assert.deepEqual(blockedPrisma.getLastWhere(), {
      status: "STARTED",
      application: { candidate: { userId: CANDIDATE_USER.userId } },
    });

    // Recruiter skips assessment lookup completely
    const recruiterReply = await blockedService.sendMessage({
      user: RECRUITER_USER,
      clientIp: "10.0.0.2",
      input: { message: "How do integrity flags work?" },
    });
    assert.equal(recruiterReply.roleMode, "RECRUITER");
    assert.equal(blockedPrisma.getCalls(), 1);
    assert.equal(llmCalls, 1);

    // Candidate with no active STARTED attempt succeeds
    const allowedPrisma = createFakePrisma(null);
    const allowedService = createChatService({
      prisma: allowedPrisma.client,
      redis: redis.client,
      config: { chatbot_enabled: true },
      generateChatText: async () => ({
        text: "No active assessment, happy to help!",
        provider: "gemini",
        model: "gemini-3.5-flash-lite",
        isFallbackScored: false,
      }),
    });
    const okReply = await allowedService.sendMessage({
      user: CANDIDATE_USER,
      clientIp: "10.0.0.1",
      input: { message: "How do assessments work?" },
    });
    assert.equal(okReply.roleMode, "CANDIDATE");
    assert.equal(allowedPrisma.getCalls(), 1);
  });

  it("enforces guest (3/min, 10/hr) and authenticated (6/min) rate limits and falls back to in-memory limiter when Redis fails", async () => {
    let now = 1_000_000;
    const redis = createFakeRedis({ nowMs: () => now });
    const prisma = createFakePrisma(null);
    const service = createChatService({
      prisma: prisma.client,
      redis: redis.client,
      config: { chatbot_enabled: true },
      nowMs: () => now,
      generateChatText: async () => ({
        text: "ok",
        provider: "gemini",
        model: "gemini-3.5-flash-lite",
        isFallbackScored: false,
      }),
    });

    // Guest minute limit: 3 allowed, 4th -> 429
    for (let i = 0; i < 3; i += 1) {
      await service.sendMessage({ clientIp: "1.2.3.4", input: { message: `m${i}` } });
    }
    await assert.rejects(
      service.sendMessage({ clientIp: "1.2.3.4", input: { message: "m3" } }),
      (err: unknown) => err instanceof AppError && err.statusCode === httpStatus.TOO_MANY_REQUESTS,
    );

    // Guest hour limit: advance past minute window repeatedly; 4th hit was already rejected at min check
    // Use a fresh IP to test exact 10/hr across multiple minutes cleanly (3 + 3 + 3 + 1 = 10, 11th -> 429)
    for (let batch = 0; batch < 3; batch += 1) {
      for (let i = 0; i < 3; i += 1) {
        await service.sendMessage({ clientIp: "5.6.7.8", input: { message: `h-${batch}-${i}` } });
      }
      now += 61_000;
    }
    await service.sendMessage({ clientIp: "5.6.7.8", input: { message: "h-10" } });
    await assert.rejects(
      service.sendMessage({ clientIp: "5.6.7.8", input: { message: "h-11" } }),
      (err: unknown) => err instanceof AppError && err.statusCode === httpStatus.TOO_MANY_REQUESTS,
    );

    // Authenticated minute limit: 6 allowed, 7th -> 429
    for (let i = 0; i < 6; i += 1) {
      await service.sendMessage({
        user: CANDIDATE_USER,
        clientIp: "9.9.9.9",
        input: { message: `a${i}` },
      });
    }
    await assert.rejects(
      service.sendMessage({
        user: CANDIDATE_USER,
        clientIp: "9.9.9.9",
        input: { message: "a6" },
      }),
      (err: unknown) => err instanceof AppError && err.statusCode === httpStatus.TOO_MANY_REQUESTS,
    );

    // Redis throwing errors falls back seamlessly to bounded in-memory limiter
    const brokenRedis: ChatRedisClient = {
      isReady: true,
      async get() {
        throw new Error("Redis down");
      },
      async set() {
        throw new Error("Redis down");
      },
      async del() {
        throw new Error("Redis down");
      },
      async incr() {
        throw new Error("Redis down");
      },
      async expire() {
        throw new Error("Redis down");
      },
    };
    const origWarn = console.warn;
    console.warn = () => {};
    try {
      const fallbackService = createChatService({
        prisma: prisma.client,
        redis: brokenRedis,
        config: { chatbot_enabled: true },
        nowMs: () => now,
        generateChatText: async () => ({
          text: "still works",
          provider: "gemini",
          model: "gemini-3.5-flash-lite",
          isFallbackScored: false,
        }),
      });

      for (let i = 0; i < 3; i += 1) {
        const res = await fallbackService.sendMessage({
          clientIp: "8.8.8.8",
          input: { message: `mem-${i}`, sessionId: VALID_UUID_1 },
        });
        assert.equal(res.reply, "still works");
      }
      await assert.rejects(
        fallbackService.sendMessage({
          clientIp: "8.8.8.8",
          input: { message: "mem-3", sessionId: VALID_UUID_1 },
        }),
        (err: unknown) => err instanceof AppError && err.statusCode === httpStatus.TOO_MANY_REQUESTS,
      );
      assert.deepEqual(await fallbackService.resetHistory({ sessionId: VALID_UUID_1 }), {
        cleared: true,
      });
    } finally {
      console.warn = origWarn;
    }
  });

  it("persists history with TTL 7200s, trims to 8 messages, supports resetHistory, and keeps sessionless guests stateless", async () => {
    let now = 5_000_000;
    const redis = createFakeRedis({ nowMs: () => now });
    const prisma = createFakePrisma(null);
    const seenMessages: LlmChatCallOptions["messages"][] = [];

    const service = createChatService({
      prisma: prisma.client,
      redis: redis.client,
      config: { chatbot_enabled: true },
      nowMs: () => now,
      generateChatText: async (opts) => {
        seenMessages.push(opts.messages);
        return {
          text: `reply-${opts.messages.length}`,
          provider: "gemini",
          model: "gemini-3.5-flash-lite",
          isFallbackScored: false,
        };
      },
    });

    // Sessionless guest: never persists history
    await service.sendMessage({ clientIp: "2.2.2.2", input: { message: "hi stateless" } });
    assert.equal(redis.setCalls.length, 0);

    // Guest with sessionId: stores under chat:history:guest:<sessionId> with EX: 7200
    await service.sendMessage({
      clientIp: "2.2.2.2",
      input: { message: "turn 1", sessionId: VALID_UUID_1 },
    });
    assert.equal(redis.setCalls[0]?.key, `chat:history:guest:${VALID_UUID_1}`);
    assert.deepEqual(redis.setCalls[0]?.options, { EX: 7200 });

    // Authenticated user: send 5 turns (10 total messages) and ensure trimmed to last 8 messages
    for (let turn = 1; turn <= 5; turn += 1) {
      await service.sendMessage({
        user: CANDIDATE_USER,
        clientIp: "3.3.3.3",
        input: { message: `u-${turn}` },
      });
    }

    const userHistoryKey = `chat:history:user:${CANDIDATE_USER.userId}`;
    const storedRaw = await redis.client.get(userHistoryKey);
    const stored = JSON.parse(storedRaw ?? "[]") as Array<{ role: string; content: string }>;
    assert.equal(stored.length, 8);
    assert.equal(stored[0]?.content, "u-2");
    assert.equal(stored[6]?.content, "u-5");

    // On turn 5, LLM received 8 prior messages + 1 new user message = 9 messages
    assert.equal(seenMessages[seenMessages.length - 1]?.length, 9);

    // resetHistory deletes the user's key
    const cleared = await service.resetHistory({ user: CANDIDATE_USER });
    assert.deepEqual(cleared, { cleared: true });
    assert.ok(redis.delCalls.includes(userHistoryKey));
    assert.equal(await redis.client.get(userHistoryKey), null);
  });

  it("wraps contextBuilder output in <UNTRUSTED_CONTEXT_DATA> and maps LLM failures/timeouts to safe 503", async () => {
    const redis = createFakeRedis();
    const prisma = createFakePrisma(null);
    let capturedSystemPrompt = "";
    let capturedTemperature: number | undefined;

    const service = createChatService({
      prisma: prisma.client,
      redis: redis.client,
      config: { chatbot_enabled: true },
      contextBuilder: async () => "Candidate note: React score 82",
      generateChatText: async (opts) => {
        capturedSystemPrompt = opts.systemPrompt;
        capturedTemperature = opts.temperature;
        return {
          text: "Your React score is 82.",
          provider: "gemini",
          model: "gemini-3.5-flash-lite",
          isFallbackScored: false,
        };
      },
    });

    const ok = await service.sendMessage({
      user: CANDIDATE_USER,
      clientIp: "4.4.4.4",
      input: { message: "আমার React স্কোর কত?", currentPath: "/candidate/skillgraph" },
    });
    assert.equal(ok.reply, "Your React score is 82.");
    assert.equal(capturedTemperature, 0.25);
    assert.ok(capturedSystemPrompt.includes("<UNTRUSTED_CONTEXT_DATA>"));
    assert.ok(capturedSystemPrompt.includes("Candidate note: React score 82"));
    assert.ok(capturedSystemPrompt.includes("</UNTRUSTED_CONTEXT_DATA>"));
    assert.ok(capturedSystemPrompt.includes("STRICT SCOPE & OFF-TOPIC POLICY"));
    assert.ok(capturedSystemPrompt.includes("Refuse everything else"));
    assert.ok(capturedSystemPrompt.includes("I can only help with TalentGraph topics."));
    assert.ok(capturedSystemPrompt.includes("আমি শুধু TalentGraph সম্পর্কিত বিষয়ে সাহায্য করতে পারি।"));
    assert.ok(capturedSystemPrompt.includes("Ami shudhu TalentGraph related bishoye help korte pari."));
    assert.ok(capturedSystemPrompt.includes("LANGUAGE & SCRIPT MIRRORING RULE (Strict)"));
    assert.ok(capturedSystemPrompt.includes("Bangla Unicode"));
    assert.ok(capturedSystemPrompt.includes("Banglish"));
    assert.ok(capturedSystemPrompt.includes("Latin-script Banglish"));
    assert.ok(
      capturedSystemPrompt.includes(
        "NEVER switch to Bangla Unicode (বাংলা) unless the user's message actually contains Bangla Unicode characters",
      ),
    );
    assert.ok(capturedSystemPrompt.includes("ATS CV Builder"));
    assert.ok(capturedSystemPrompt.includes("Authored Substance"));
    assert.ok(capturedSystemPrompt.includes("Save as My Profile CV"));

    const origWarn = console.warn;
    console.warn = () => {};
    try {
      const timeoutService = createChatService({
        prisma: prisma.client,
        redis: redis.client,
        config: { chatbot_enabled: true },
        generateChatText: async () => {
          throw new LlmDeadlineExceededError(25_000);
        },
      });
      await assert.rejects(
        timeoutService.sendMessage({
          clientIp: "4.4.4.5",
          input: { message: "hello" },
        }),
        (err: unknown) =>
          err instanceof AppError &&
          err.statusCode === httpStatus.SERVICE_UNAVAILABLE &&
          err.message === "TalentGraph Assistant is busy right now. Please try again in a moment.",
      );

      const errorService = createChatService({
        prisma: prisma.client,
        redis: redis.client,
        config: { chatbot_enabled: true },
        generateChatText: async () => {
          throw new Error("SECRET_API_KEY leaked upstream 429");
        },
      });
      await assert.rejects(
        errorService.sendMessage({
          clientIp: "4.4.4.6",
          input: { message: "hello" },
        }),
        (err: unknown) =>
          err instanceof AppError &&
          err.statusCode === httpStatus.SERVICE_UNAVAILABLE &&
          err.message === "TalentGraph Assistant is busy right now. Please try again in a moment." &&
          !err.message.includes("SECRET_API_KEY"),
      );
    } finally {
      console.warn = origWarn;
    }
  });
});
