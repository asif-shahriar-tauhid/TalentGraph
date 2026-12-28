import "../../../../test/setup";
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import type { SubscriptionTier } from "../../../../generated/prisma/client";
import { LlmAdapter } from "../../../lib/llmAdapter";
import { prisma } from "../../../lib/prisma";
import { systemClock } from "../../../shared/clock";
import { AppError } from "../../../utils/AppError";
import {
  AssessmentService,
  buildAiQuizOutputSchema,
  setAssessmentServiceClock,
} from "../assessment.service";
import { AssessmentValidation } from "../assessment.validation";

const origRecruiterFindUnique = prisma.recruiterProfile.findUnique;
const origCompanyFindUnique = prisma.company.findUnique;
const origCompanyUpdate = prisma.company.update;
const origSubUpdateMany = prisma.subscription.updateMany;
const origSubFindMany = prisma.subscription.findMany;
const origJobFindUnique = prisma.job.findUnique;
const origGenerateLiteJson = LlmAdapter.generateLiteStructuredJson;

const restoreAll = () => {
  prisma.recruiterProfile.findUnique = origRecruiterFindUnique;
  prisma.company.findUnique = origCompanyFindUnique;
  prisma.company.update = origCompanyUpdate;
  prisma.subscription.updateMany = origSubUpdateMany;
  prisma.subscription.findMany = origSubFindMany;
  prisma.job.findUnique = origJobFindUnique;
  LlmAdapter.generateLiteStructuredJson = origGenerateLiteJson;
  setAssessmentServiceClock(systemClock);
};

const makeSampleQuestions = (count: number) =>
  Array.from({ length: count }, (_, idx) => ({
    text: `Which technique best optimizes query ${idx + 1} in PostgreSQL?`,
    timeLimitSecs: 45,
    options: [
      `Add targeted B-tree index ${idx + 1}`,
      `Disable connection pooling ${idx + 1}`,
      `Drop primary key constraints ${idx + 1}`,
      `Run VACUUM FULL on every read ${idx + 1}`,
    ],
    correctOptionIndex: idx % 4,
  }));

const stubCompanyTier = (
  tier: SubscriptionTier,
  options: {
    companyId?: string | null;
    activeSubs?: Array<{ tier: SubscriptionTier; jobSlotCreditsRemaining: number }>;
    onSyncExpired?: () => void;
    onCompanyUpdate?: (tier: SubscriptionTier) => void;
  } = {},
) => {
  const companyId = options.companyId === undefined ? "comp-1" : options.companyId;
  const activeSubs =
    options.activeSubs ??
    (tier === "FREE" ? [] : [{ tier, jobSlotCreditsRemaining: 1 }]);
  let storedTier: SubscriptionTier = tier;

  (prisma.recruiterProfile as unknown as Record<string, unknown>).findUnique =
    async () => ({
      id: "rec-1",
      userId: "user-rec-1",
      companyId,
    });

  (prisma.subscription as unknown as Record<string, unknown>).updateMany =
    async () => {
      options.onSyncExpired?.();
      return { count: 0 };
    };

  (prisma.subscription as unknown as Record<string, unknown>).findMany =
    async () => activeSubs;

  (prisma.company as unknown as Record<string, unknown>).update = async (args: {
    data: { subscriptionTier: SubscriptionTier };
  }) => {
    storedTier = args.data.subscriptionTier;
    options.onCompanyUpdate?.(storedTier);
    return { id: companyId, subscriptionTier: storedTier };
  };

  (prisma.company as unknown as Record<string, unknown>).findUnique =
    async () => ({
      id: companyId,
      subscriptionTier: storedTier,
    });
};

describe("AssessmentValidation.aiGenerateQuestionsZodSchema", () => {
  it("accepts valid payloads with defaults", () => {
    const parsed = AssessmentValidation.aiGenerateQuestionsZodSchema.safeParse({
      prompt: "Focus on Node.js event loop, async patterns, and PostgreSQL indexing.",
      questionCount: 5,
    });
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.difficulty, "MIXED");
      assert.equal(parsed.data.marksPerQuestion, 1);
      assert.equal(parsed.data.defaultTimeLimitSecs, 60);
      assert.equal(parsed.data.jobId, undefined);
    }
  });

  it("rejects questionCount > 20, < 1, short prompt, invalid jobId, and marks < 0.5", () => {
    assert.equal(
      AssessmentValidation.aiGenerateQuestionsZodSchema.safeParse({
        prompt: "Valid backend engineering quiz topic prompt",
        questionCount: 21,
      }).success,
      false,
    );
    assert.equal(
      AssessmentValidation.aiGenerateQuestionsZodSchema.safeParse({
        prompt: "Valid backend engineering quiz topic prompt",
        questionCount: 0,
      }).success,
      false,
    );
    assert.equal(
      AssessmentValidation.aiGenerateQuestionsZodSchema.safeParse({
        prompt: "Too short",
        questionCount: 5,
      }).success,
      false,
    );
    assert.equal(
      AssessmentValidation.aiGenerateQuestionsZodSchema.safeParse({
        prompt: "Valid backend engineering quiz topic prompt",
        questionCount: 5,
        jobId: "not-a-uuid",
      }).success,
      false,
    );
    assert.equal(
      AssessmentValidation.aiGenerateQuestionsZodSchema.safeParse({
        prompt: "Valid backend engineering quiz topic prompt",
        questionCount: 5,
        marksPerQuestion: 0.25,
      }).success,
      false,
    );
  });
});

describe("buildAiQuizOutputSchema", () => {
  it("rejects duplicate options case-insensitively and accepts 4 distinct options", () => {
    const schema = buildAiQuizOutputSchema(1);

    const dup = schema.safeParse({
      questions: [
        {
          text: "Which HTTP status code means resource not found?",
          timeLimitSecs: 30,
          options: ["404 Not Found", "404 not found", "500 Error", "200 OK"],
          correctOptionIndex: 0,
        },
      ],
    });
    assert.equal(dup.success, false);

    const valid = schema.safeParse({
      questions: makeSampleQuestions(1),
    });
    assert.equal(valid.success, true);
  });
});

describe("AssessmentService.getAiQuestionLimits", () => {
  afterEach(restoreAll);

  it("throws 403 when recruiter is not linked to a company", async () => {
    stubCompanyTier("FREE", { companyId: null });

    await assert.rejects(
      () => AssessmentService.getAiQuestionLimits("user-rec-1"),
      (err: unknown) => err instanceof AppError && err.statusCode === 403,
    );
  });

  it("returns 10 for FREE and 20 for STARTER, PAY_PER_JOB, and GROWTH", async () => {
    stubCompanyTier("FREE");
    const freeLimits = await AssessmentService.getAiQuestionLimits("user-rec-1");
    assert.deepEqual(freeLimits, {
      subscriptionTier: "FREE",
      isPaidTier: false,
      maxQuestions: 10,
      freeTierMaxQuestions: 10,
      paidTierMaxQuestions: 20,
      defaultMarksPerQuestion: 1,
      defaultTimeLimitSecs: 60,
    });

    for (const paidTier of ["STARTER", "PAY_PER_JOB", "GROWTH"] as const) {
      stubCompanyTier(paidTier);
      const paidLimits = await AssessmentService.getAiQuestionLimits("user-rec-1");
      assert.equal(paidLimits.subscriptionTier, paidTier);
      assert.equal(paidLimits.isPaidTier, true);
      assert.equal(paidLimits.maxQuestions, 20);
      assert.equal(paidLimits.freeTierMaxQuestions, 10);
      assert.equal(paidLimits.paidTierMaxQuestions, 20);
    }
  });

  it("syncs expired paid subscriptions back to FREE (maxQuestions: 10)", async () => {
    let syncCalled = false;
    let updatedTier: SubscriptionTier | undefined;

    stubCompanyTier("GROWTH", {
      activeSubs: [], // expired -> no active subscriptions remain
      onSyncExpired: () => {
        syncCalled = true;
      },
      onCompanyUpdate: (next) => {
        updatedTier = next;
      },
    });

    const limits = await AssessmentService.getAiQuestionLimits("user-rec-1");
    assert.equal(syncCalled, true);
    assert.equal(updatedTier, "FREE");
    assert.equal(limits.subscriptionTier, "FREE");
    assert.equal(limits.isPaidTier, false);
    assert.equal(limits.maxQuestions, 10);
  });
});

describe("AssessmentService.generateAiQuestions", () => {
  afterEach(restoreAll);

  it("allows FREE tier up to 10 questions and rejects 11 with 403 without calling LLM", async () => {
    stubCompanyTier("FREE");
    let llmCalls = 0;

    (LlmAdapter as unknown as Record<string, unknown>).generateLiteStructuredJson =
      async (opts: { maxOutputTokens?: number }) => {
        llmCalls += 1;
        assert.equal(opts.maxOutputTokens, 4096);
        return {
          data: { questions: makeSampleQuestions(10) },
          provider: "gemini",
          model: "gemini-3.5-flash-lite",
          isFallbackScored: false,
        };
      };

    const okResult = await AssessmentService.generateAiQuestions("user-rec-1", {
      prompt: "Generate PostgreSQL and TypeScript backend questions",
      questionCount: 10,
      difficulty: "MEDIUM",
      marksPerQuestion: 2,
      defaultTimeLimitSecs: 60,
    });
    assert.equal(okResult.questions.length, 10);
    assert.equal(okResult.meta.subscriptionTier, "FREE");
    assert.equal(okResult.meta.isPaidTier, false);
    assert.equal(okResult.meta.maxQuestions, 10);
    assert.equal(llmCalls, 1);

    await assert.rejects(
      () =>
        AssessmentService.generateAiQuestions("user-rec-1", {
          prompt: "Generate PostgreSQL and TypeScript backend questions",
          questionCount: 11,
        }),
      (err: unknown) => err instanceof AppError && err.statusCode === 403,
    );
    assert.equal(llmCalls, 1);
  });

  it("allows paid tiers up to 20 questions with maxOutputTokens=8192 for > 10", async () => {
    for (const paidTier of ["STARTER", "GROWTH", "PAY_PER_JOB"] as const) {
      stubCompanyTier(paidTier);
      let observedMaxTokens: number | undefined;

      (LlmAdapter as unknown as Record<string, unknown>).generateLiteStructuredJson =
        async (opts: { maxOutputTokens?: number }) => {
          observedMaxTokens = opts.maxOutputTokens;
          return {
            data: { questions: makeSampleQuestions(20) },
            provider: "gemini",
            model: "gemini-3.5-flash-lite",
            isFallbackScored: false,
          };
        };

      const result = await AssessmentService.generateAiQuestions("user-rec-1", {
        prompt: "Distributed systems, caching, and API design fundamentals",
        questionCount: 20,
        difficulty: "HARD",
      });

      assert.equal(observedMaxTokens, 8192);
      assert.equal(result.questions.length, 20);
      assert.equal(result.meta.subscriptionTier, paidTier);
      assert.equal(result.meta.isPaidTier, true);
      assert.equal(result.meta.maxQuestions, 20);
      assert.equal(result.meta.requestedCount, 20);
      assert.equal(result.meta.generatedCount, 20);
      assert.equal(result.meta.difficulty, "HARD");
    }
  });

  it("enforces deterministic correct-option-only marking and slices extra items", async () => {
    stubCompanyTier("FREE");

    (LlmAdapter as unknown as Record<string, unknown>).generateLiteStructuredJson =
      async () => ({
        data: { questions: makeSampleQuestions(5) }, // extra 2 beyond requested 3
        provider: "groq",
        model: "llama-3.3-70b-versatile",
        isFallbackScored: true,
      });

    const result = await AssessmentService.generateAiQuestions("user-rec-1", {
      prompt: "React rendering lifecycle and TypeScript generics",
      questionCount: 3,
      marksPerQuestion: 2.5,
      defaultTimeLimitSecs: 90,
    });

    assert.equal(result.questions.length, 3);
    assert.equal(result.meta.requestedCount, 3);
    assert.equal(result.meta.generatedCount, 3);
    assert.equal(result.meta.marksPerQuestion, 2.5);
    assert.equal(result.meta.provider, "groq");

    for (const q of result.questions) {
      assert.equal(q.options.length, 4);
      const positive = q.options.filter((o) => o.marks === 2.5);
      const zero = q.options.filter((o) => o.marks === 0);
      assert.equal(positive.length, 1);
      assert.equal(zero.length, 3);
    }

    const templateValidation = AssessmentValidation.createTemplateZodSchema.safeParse({
      title: "AI Generated Screening",
      description: "Created from AI generator",
      startsAt: "2099-01-01T10:00:00.000Z",
      questions: result.questions,
    });
    assert.equal(templateValidation.success, true);
  });

  it("enforces jobId existence (404), ownership (403), and includes job context in LLM prompt", async () => {
    stubCompanyTier("FREE");
    let llmCalled = false;
    let capturedPrompt = "";

    (LlmAdapter as unknown as Record<string, unknown>).generateLiteStructuredJson =
      async (opts: { userPrompt: string }) => {
        llmCalled = true;
        capturedPrompt = opts.userPrompt;
        return {
          data: { questions: makeSampleQuestions(2) },
          provider: "gemini",
          model: "gemini-3.5-flash-lite",
          isFallbackScored: false,
        };
      };

    // Missing job -> 404
    (prisma.job as unknown as Record<string, unknown>).findUnique = async () => null;
    await assert.rejects(
      () =>
        AssessmentService.generateAiQuestions("user-rec-1", {
          prompt: "Assess core backend engineering concepts",
          questionCount: 2,
          jobId: "11111111-1111-4111-8111-111111111111",
        }),
      (err: unknown) => err instanceof AppError && err.statusCode === 404,
    );
    assert.equal(llmCalled, false);

    // Job from another company -> 403
    (prisma.job as unknown as Record<string, unknown>).findUnique = async () => ({
      id: "22222222-2222-4222-8222-222222222222",
      companyId: "comp-other",
      title: "Other Company Engineer",
      experienceLevel: "SENIOR",
      description: "Confidential description",
      requirements: [],
    });
    await assert.rejects(
      () =>
        AssessmentService.generateAiQuestions("user-rec-1", {
          prompt: "Assess core backend engineering concepts",
          questionCount: 2,
          jobId: "22222222-2222-4222-8222-222222222222",
        }),
      (err: unknown) => err instanceof AppError && err.statusCode === 403,
    );
    assert.equal(llmCalled, false);

    // Valid company job -> includes title and required skills in LLM prompt
    (prisma.job as unknown as Record<string, unknown>).findUnique = async () => ({
      id: "33333333-3333-4333-8333-333333333333",
      companyId: "comp-1",
      title: "Senior Distributed Systems Engineer",
      experienceLevel: "SENIOR",
      description: "Build low-latency Postgres-backed APIs in TypeScript.",
      requirements: [
        { weight: 60, isPreferred: false, skill: { name: "PostgreSQL" } },
        { weight: 40, isPreferred: true, skill: { name: "Redis" } },
      ],
    });
    const okResult = await AssessmentService.generateAiQuestions("user-rec-1", {
      prompt: "Focus on indexing and caching trade-offs",
      questionCount: 2,
      jobId: "33333333-3333-4333-8333-333333333333",
    });
    assert.equal(okResult.questions.length, 2);
    assert.equal(llmCalled, true);
    assert.match(capturedPrompt, /Senior Distributed Systems Engineer/);
    assert.match(capturedPrompt, /PostgreSQL/);
    assert.match(capturedPrompt, /Redis/);
  });

  it("throws a clean 503 AppError without leaking provider secrets when LLM fails", async () => {
    stubCompanyTier("FREE");
    const origConsoleError = console.error;
    console.error = () => {};

    try {
      (LlmAdapter as unknown as Record<string, unknown>).generateLiteStructuredJson =
        async () => {
          throw new Error("gemini(secret-key-leak-123): quota exceeded");
        };

      await assert.rejects(
        () =>
          AssessmentService.generateAiQuestions("user-rec-1", {
            prompt: "Test resilience when all LLM providers fail",
            questionCount: 3,
          }),
        (err: unknown) => {
          assert.ok(err instanceof AppError);
          assert.equal(err.statusCode, 503);
          assert.match(err.message, /temporarily unavailable/i);
          assert.equal(err.message.includes("secret-key-leak-123"), false);
          return true;
        },
      );
    } finally {
      console.error = origConsoleError;
    }
  });
});
