import "../../../../test/setup";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { SubscriptionTier } from "../../../../generated/prisma/client";
import type { LlmLiteJsonCallOptions } from "../../../lib/llmAdapter";
import type { Clock } from "../../../shared/clock";
import { AppError } from "../../../utils/AppError";
import type { CvDraft, CvGenerateRequestInput } from "../cvBuilder.interface";
import {
  CV_GENERATION_JOB_TYPE,
  type CvBuilderPrismaClient,
  computeDhakaMonthBounds,
  computeProfileReadiness,
  createCvBuilderService,
} from "../cvBuilder.service";

const FIXED_NOW = new Date("2026-12-15T12:00:00.000Z"); // 2026-12-15 18:00 Asia/Dhaka
const fixedClock: Clock = {
  now: () => new Date(FIXED_NOW.getTime()),
  nowMs: () => FIXED_NOW.getTime(),
};

interface StoredJob {
  id: string;
  type: string;
  status: "COMPLETED";
  correlationId: string;
  quotaChargedAt: Date | null;
  payload: unknown;
  createdAt: Date;
}

interface MockFixtureOptions {
  tier?: SubscriptionTier;
  headline?: string;
  education?: unknown;
  links?: unknown;
  userDeleted?: boolean;
  userMissing?: boolean;
  profileMissing?: boolean;
  repos?: Array<{
    id: string;
    repoName: string;
    repoUrl: string;
    isSelected: boolean;
    lastSyncedAt: Date | null;
    languages: unknown;
    dependencies: unknown;
    stargazers: number;
    repoDigest: unknown;
  }>;
  skills?: Array<{
    skill: { name: string; category: string };
    overallScore?: number;
    dossier?: unknown;
  }>;
  jobs?: StoredJob[];
  onTxLockCount?: () => number;
}

const createMockPrisma = (options: MockFixtureOptions = {}) => {
  let profile = options.profileMissing
    ? null
    : {
        id: "cand-1",
        userId: "user-1",
        name: "Ada Lovelace",
        headline: options.headline ?? "Backend Engineer",
        education: options.education ?? [
          {
            institution: "BUET",
            degree: "B.Sc.",
            fieldOfStudy: "CSE",
            result: "CGPA 3.90 / 4.00",
          },
        ],
        links: options.links ?? { github: "https://github.com/ada" },
        subscriptionTier: options.tier ?? ("FREE" as SubscriptionTier),
        githubRepos: options.repos ?? [],
        skills: (options.skills ?? []).map((s) => ({
          skill: { name: s.skill.name, category: s.skill.category },
        })),
      };

  const jobs: StoredJob[] = [...(options.jobs ?? [])];
  const createdJobs: StoredJob[] = [];
  let lockQueries = 0;

  const countMatching = (where: {
    type: string;
    correlationId: string;
    status: "COMPLETED";
    quotaChargedAt: { gte: Date; lt: Date };
  }) =>
    jobs.filter(
      (j) =>
        j.type === where.type &&
        j.correlationId === where.correlationId &&
        j.status === where.status &&
        j.quotaChargedAt !== null &&
        j.quotaChargedAt >= where.quotaChargedAt.gte &&
        j.quotaChargedAt < where.quotaChargedAt.lt,
    ).length;

  const createJob = async (args: {
    data: {
      type: string;
      status: "COMPLETED";
      correlationId: string;
      quotaChargedAt: Date | null;
      payload: unknown;
    };
  }) => {
    const job: StoredJob = {
      id: `job-${jobs.length + 1}`,
      type: args.data.type,
      status: args.data.status,
      correlationId: args.data.correlationId,
      quotaChargedAt: args.data.quotaChargedAt,
      payload: args.data.payload,
      createdAt: new Date(FIXED_NOW.getTime() + jobs.length * 1000),
    };
    jobs.push(job);
    createdJobs.push(job);
    return { id: job.id };
  };

  const client: CvBuilderPrismaClient = {
    user: {
      findUnique: async () => {
        if (options.userMissing) return null;
        return {
          id: "user-1",
          name: "Ada Lovelace",
          email: "ada@example.com",
          isDeleted: Boolean(options.userDeleted),
          candidateProfile: profile,
        };
      },
    },
    candidateProfile: {
      create: async (args) => {
        profile = {
          id: "cand-1",
          userId: args.data.userId,
          name: args.data.name,
          headline: "",
          education: [],
          links: {},
          subscriptionTier: "FREE",
          githubRepos: [],
          skills: [],
        };
        return profile;
      },
      findUnique: async () => profile,
    },
    backgroundJob: {
      count: async ({ where }) => countMatching(where),
      findFirst: async ({ where }) => {
        const matches = jobs
          .filter(
            (j) =>
              j.type === where.type &&
              j.correlationId === where.correlationId &&
              j.status === where.status,
          )
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        return matches[0] ?? null;
      },
      create: createJob,
    },
    $transaction: async (fn) =>
      fn({
        $queryRaw: async () => {
          lockQueries += 1;
          if (!profile) return [] as never;
          return [
            { id: profile.id, subscriptionTier: profile.subscriptionTier },
          ] as never;
        },
        backgroundJob: {
          count: async ({ where }) =>
            options.onTxLockCount
              ? options.onTxLockCount()
              : countMatching(where),
          create: createJob,
        },
      }),
  };

  return {
    client,
    jobs,
    createdJobs,
    getLockQueries: () => lockQueries,
    setTier: (tier: SubscriptionTier) => {
      if (profile) profile.subscriptionTier = tier;
    },
  };
};

const baseRequest = (
  overrides: Partial<CvGenerateRequestInput> = {},
): CvGenerateRequestInput => ({
  targetRole: "Backend Engineer",
  selectedRepoUrls: [],
  extraProjects: [],
  repoOverrides: {},
  experience: [],
  extraSkills: [],
  achievements: [],
  extraLinks: [],
  ...overrides,
});

const sampleDraft = (overrides: Partial<CvDraft> = {}): CvDraft => ({
  header: {
    fullName: "Ada Lovelace",
    headline: "Backend Engineer",
    email: "ada@example.com",
    links: [{ label: "Github", url: "https://github.com/ada" }],
  },
  summary: "Backend engineer focused on reliable distributed APIs.",
  skillGroups: [{ category: "Languages", skills: ["TypeScript"] }],
  experience: [],
  projects: [],
  education: [
    {
      institution: "BUET",
      degree: "B.Sc.",
      fieldOfStudy: "CSE",
      result: "CGPA 3.90 / 4.00",
    },
  ],
  achievements: [],
  extraLinks: [],
  ...overrides,
});

describe("cvBuilder.service", () => {
  it("computes Asia/Dhaka month bounds accurately", () => {
    const bounds = computeDhakaMonthBounds(new Date("2026-12-31T19:00:00.000Z"));
    // 2026-12-31 19:00 UTC is 2027-01-01 01:00 Asia/Dhaka
    assert.equal(bounds.dhakaYear, 2027);
    assert.equal(bounds.dhakaMonth, 1);
    assert.equal(bounds.monthStart.toISOString(), "2026-12-31T18:00:00.000Z");
    assert.equal(bounds.nextResetDate.toISOString(), "2027-01-31T18:00:00.000Z");
  });

  it("getBootstrapData returns profileReadiness, score-free skills/repos, quota (3/6), and latestDraft", async () => {
    const incompleteReadiness = computeProfileReadiness(
      { name: "Ada", email: "ada@example.com" },
      { name: "Ada", headline: "", education: [] },
    );
    assert.equal(incompleteReadiness.isComplete, false);
    assert.deepEqual(incompleteReadiness.missingFields, ["headline", "education"]);

    const persistedDraft = sampleDraft({
      summary: "Restored summary (Score: 95/100)",
    });

    const syncedRepoDigest = {
      repoSummary: "High-throughput API gateway with rubric score: 70/75.",
      skills: [
        {
          skillName: "TypeScript (94%)",
          overallScore: 94,
          rubricScore: 70,
          qualitySummary: "Strict typing across modules.",
          demonstratedConcepts: ["Zod validation"],
          evidences: [{ title: "Transactional lock", extractedScore: 95 }],
        },
      ],
    };

    const mock = createMockPrisma({
      tier: "FREE",
      repos: [
        {
          id: "repo-1",
          repoName: "api-gateway",
          repoUrl: "https://github.com/ada/api-gateway",
          isSelected: true,
          lastSyncedAt: new Date("2026-12-10T00:00:00.000Z"),
          languages: ["TypeScript"],
          dependencies: ["express"],
          stargazers: 15,
          repoDigest: syncedRepoDigest,
        },
        {
          id: "repo-2",
          repoName: "notes-app",
          repoUrl: "https://github.com/ada/notes-app",
          isSelected: false,
          lastSyncedAt: null,
          languages: ["JavaScript"],
          dependencies: [],
          stargazers: 2,
          repoDigest: null,
        },
      ],
      skills: [
        { skill: { name: "TypeScript", category: "Languages" }, overallScore: 92 },
        { skill: { name: "PostgreSQL", category: "Databases" }, overallScore: 86 },
      ],
      jobs: [
        {
          id: "job-prev-month",
          type: CV_GENERATION_JOB_TYPE,
          status: "COMPLETED",
          correlationId: "cand-1",
          quotaChargedAt: new Date("2026-11-15T10:00:00.000Z"), // previous Dhaka month
          payload: { draft: sampleDraft({ summary: "Old draft" }) },
          createdAt: new Date("2026-11-15T10:00:00.000Z"),
        },
        {
          id: "job-current-charged",
          type: CV_GENERATION_JOB_TYPE,
          status: "COMPLETED",
          correlationId: "cand-1",
          quotaChargedAt: new Date("2026-12-05T10:00:00.000Z"),
          payload: { draft: persistedDraft },
          createdAt: new Date("2026-12-05T10:00:00.000Z"),
        },
        {
          id: "job-current-fallback",
          type: CV_GENERATION_JOB_TYPE,
          status: "COMPLETED",
          correlationId: "cand-1",
          quotaChargedAt: null, // fallback does NOT count toward quota
          payload: { draft: persistedDraft, usedFallback: true },
          createdAt: new Date("2026-12-06T10:00:00.000Z"),
        },
      ],
    });

    const service = createCvBuilderService({
      prisma: mock.client,
      clock: fixedClock,
    });

    const freeData = await service.getBootstrapData("user-1");
    assert.equal(freeData.profileReadiness.isComplete, true);
    assert.deepEqual(freeData.profileReadiness.missingFields, []);
    assert.equal(freeData.quota.tier, "FREE");
    assert.equal(freeData.quota.limit, 3);
    assert.equal(freeData.quota.used, 1);
    assert.equal(freeData.quota.remaining, 2);
    assert.equal(freeData.quota.resetAt, "2026-12-31T18:00:00.000Z");

    assert.deepEqual(freeData.syncedSkills, [
      { name: "TypeScript", category: "Languages" },
      { name: "PostgreSQL", category: "Databases" },
    ]);
    assert.equal(freeData.repos.length, 2);
    assert.equal(freeData.repos[0]?.hasSyncedAnalysis, true);
    assert.equal(freeData.repos[0]?.summaryPreview, "High-throughput API gateway.");
    assert.equal(freeData.repos[1]?.hasSyncedAnalysis, false);
    assert.equal(freeData.repos[1]?.summaryPreview, null);
    assert.equal(freeData.latestDraft?.summary, "Restored summary");

    // Verify PREMIUM quota & syncExpiredSubscriptions hook
    let syncCalled = false;
    mock.setTier("PREMIUM");
    const premiumService = createCvBuilderService({
      prisma: mock.client,
      clock: fixedClock,
      syncExpiredSubscriptions: async () => {
        syncCalled = true;
        return "PREMIUM";
      },
    });
    const premiumData = await premiumService.getBootstrapData("user-1");
    assert.equal(syncCalled, true);
    assert.equal(premiumData.quota.limit, 6);
    assert.equal(premiumData.quota.used, 1);
    assert.equal(premiumData.quota.remaining, 5);
  });

  it("getBootstrapData auto-creates missing profile and throws 404 for deleted user", async () => {
    const missingProfileMock = createMockPrisma({ profileMissing: true });
    const service = createCvBuilderService({
      prisma: missingProfileMock.client,
      clock: fixedClock,
    });
    const data = await service.getBootstrapData("user-1");
    assert.equal(data.profile.fullName, "Ada Lovelace");
    assert.equal(data.profileReadiness.isComplete, false);
    assert.deepEqual(data.profileReadiness.missingFields, ["headline", "education"]);

    const deletedMock = createMockPrisma({ userDeleted: true });
    const deletedService = createCvBuilderService({
      prisma: deletedMock.client,
      clock: fixedClock,
    });
    await assert.rejects(
      () => deletedService.getBootstrapData("user-1"),
      (err: unknown) => err instanceof AppError && err.statusCode === 404,
    );
  });

  it("enforces FREE (3/mo) and PREMIUM (6/mo) quota limits before calling LLM", async () => {
    let llmCalls = 0;
    const mockLlm = async <T>() => {
      llmCalls += 1;
      return {
        data: sampleDraft() as T,
        provider: "gemini" as const,
        model: "gemini-3.5-flash-lite",
        isFallbackScored: false,
      };
    };

    const freeMock = createMockPrisma({ tier: "FREE" });
    const freeService = createCvBuilderService({
      prisma: freeMock.client,
      generateLiteStructuredJson: mockLlm,
      clock: fixedClock,
    });

    for (let i = 1; i <= 3; i += 1) {
      const res = await freeService.generateCvDraft("user-1", baseRequest());
      assert.equal(res.usedFallback, false);
      assert.equal(res.provider, "gemini");
      assert.equal(res.model, "gemini-3.5-flash-lite");
      assert.equal(res.quota.used, i);
      assert.equal(res.quota.remaining, 3 - i);
    }
    assert.equal(llmCalls, 3);
    assert.equal(freeMock.getLockQueries(), 3);

    // 4th attempt rejected with 429 BEFORE calling LLM
    await assert.rejects(
      () => freeService.generateCvDraft("user-1", baseRequest()),
      (err: unknown) =>
        err instanceof AppError &&
        err.statusCode === 429 &&
        err.message.includes("3 per month"),
    );
    assert.equal(llmCalls, 3);

    // PREMIUM allows 6 and rejects 7th
    llmCalls = 0;
    const premiumMock = createMockPrisma({ tier: "PREMIUM" });
    const premiumService = createCvBuilderService({
      prisma: premiumMock.client,
      generateLiteStructuredJson: mockLlm,
      clock: fixedClock,
    });

    for (let i = 1; i <= 6; i += 1) {
      const res = await premiumService.generateCvDraft("user-1", baseRequest());
      assert.equal(res.quota.used, i);
      assert.equal(res.quota.remaining, 6 - i);
    }
    assert.equal(llmCalls, 6);

    await assert.rejects(
      () => premiumService.generateCvDraft("user-1", baseRequest()),
      (err: unknown) =>
        err instanceof AppError &&
        err.statusCode === 429 &&
        err.message.includes("6 per month"),
    );
    assert.equal(llmCalls, 6);
  });

  it("blocks concurrent race condition inside FOR UPDATE transaction re-check with 429", async () => {
    const raceMock = createMockPrisma({
      tier: "FREE",
      jobs: [
        {
          id: "j1",
          type: CV_GENERATION_JOB_TYPE,
          status: "COMPLETED",
          correlationId: "cand-1",
          quotaChargedAt: new Date("2026-12-01T10:00:00.000Z"),
          payload: {},
          createdAt: new Date("2026-12-01T10:00:00.000Z"),
        },
        {
          id: "j2",
          type: CV_GENERATION_JOB_TYPE,
          status: "COMPLETED",
          correlationId: "cand-1",
          quotaChargedAt: new Date("2026-12-02T10:00:00.000Z"),
          payload: {},
          createdAt: new Date("2026-12-02T10:00:00.000Z"),
        },
      ],
      // Simulates another concurrent request finishing right before our tx lock
      onTxLockCount: () => 3,
    });

    const service = createCvBuilderService({
      prisma: raceMock.client,
      generateLiteStructuredJson: async <T>() => ({
        data: sampleDraft() as T,
        provider: "gemini" as const,
        model: "gemini-3.5-flash-lite",
        isFallbackScored: false,
      }),
      clock: fixedClock,
    });

    await assert.rejects(
      () => service.generateCvDraft("user-1", baseRequest()),
      (err: unknown) => err instanceof AppError && err.statusCode === 429,
    );
    assert.equal(raceMock.getLockQueries(), 1);
    assert.equal(raceMock.createdJobs.length, 0);
  });

  it("rejects with 400 when profile lacks meaningful content without calling LLM", async () => {
    let llmCalls = 0;
    const mock = createMockPrisma({
      headline: "",
      education: [],
      repos: [],
      skills: [],
    });
    const service = createCvBuilderService({
      prisma: mock.client,
      generateLiteStructuredJson: async <T>() => {
        llmCalls += 1;
        return {
          data: sampleDraft() as T,
          provider: "gemini" as const,
          model: "gemini-3.5-flash-lite",
          isFallbackScored: false,
        };
      },
      clock: fixedClock,
    });

    await assert.rejects(
      () =>
        service.generateCvDraft(
          "user-1",
          baseRequest({ targetRole: undefined }),
        ),
      (err: unknown) => err instanceof AppError && err.statusCode === 400,
    );
    assert.equal(llmCalls, 0);
  });

  it("enforces synced-only zero-score prompts, supports >6 repos, strips leaked LLM scores, and preserves verbatim URLs/results", async () => {
    const repos = Array.from({ length: 10 }, (_, idx) => {
      const isSynced = idx < 5;
      return {
        id: `repo-${idx + 1}`,
        repoName: `project-${idx + 1}`,
        repoUrl: `https://github.com/ada/project-${idx + 1}`,
        isSelected: isSynced,
        lastSyncedAt: isSynced ? new Date("2026-12-10T00:00:00.000Z") : null,
        languages: ["TypeScript"],
        dependencies: ["zod"],
        stargazers: idx + 1,
        repoDigest: isSynced
          ? {
              repoSummary: `Service ${idx + 1} with clean architecture (88/100).`,
              gitMetrics: { candidateCommits: 42 },
              skills: [
                {
                  skillName: "TypeScript (94%)",
                  overallScore: 94,
                  rubricScore: 68,
                  repoSkillScore: 88,
                  finalScore: 91,
                  extractedScore: 90,
                  multiRepoBonus: 4,
                  rubric: { codeQuality: 14 },
                  qualitySummary: "Strict modular architecture.",
                  demonstratedConcepts: ["Generics"],
                  evidences: [
                    { title: "Atomic lock", extractedScore: 95 },
                  ],
                },
              ],
            }
          : null,
      };
    });

    const mock = createMockPrisma({
      repos,
      skills: [
        {
          skill: { name: "TypeScript", category: "Languages" },
          overallScore: 94,
          dossier: { finalScore: 94 },
        },
      ],
    });

    let capturedUserPrompt = "";
    let capturedCompactPrompt = "";

    const service = createCvBuilderService({
      prisma: mock.client,
      clock: fixedClock,
      generateLiteStructuredJson: async <T>(opts: LlmLiteJsonCallOptions<T>) => {
        capturedUserPrompt = opts.userPrompt;
        capturedCompactPrompt = opts.compactUserPrompt ?? "";

        // Simulate a misbehaving LLM leaking TalentGraph scores/percentages and dropping liveDemoUrl/proofUrl
        const leakyDraft: CvDraft = {
          header: {
            fullName: "Ada Lovelace",
            headline: "Backend Engineer (TalentGraph score: 92/100)",
            email: "ada@example.com",
            links: [],
          },
          summary: "Strong backend engineer (94%) with rubric score: 68/75.",
          skillGroups: [{ category: "Languages", skills: ["TypeScript (94%)"] }],
          experience: [],
          projects: [
            {
              name: "project-1",
              repoUrl: "https://github.com/ada/project-1",
              techStack: ["TypeScript (90%)"],
              highlights: [
                "Built modular service (TalentGraph verified score: 88/100) with git metrics.",
              ],
            },
          ],
          education: [
            {
              institution: "BUET",
              degree: "B.Sc.",
              fieldOfStudy: "CSE",
              result: "CGPA 3.90 / 4.00",
            },
          ],
          achievements: [
            {
              title: "ICPC Finalist",
              issuer: "ICPC",
            },
          ],
          extraLinks: [],
        };

        return {
          data: leakyDraft as T,
          provider: "groq" as const,
          model: "llama-3.3-70b-versatile",
          isFallbackScored: true,
        };
      },
    });

    const result = await service.generateCvDraft(
      "user-1",
      baseRequest({
        selectedRepoUrls: repos.map((r) => r.repoUrl.toUpperCase()), // verify case-insensitive match
        repoOverrides: {
          "https://github.com/ada/project-1": {
            liveDemoUrl: "https://project-1.example.com",
            customNote: "Deployed on Render.",
          },
        },
        achievements: [
          {
            title: "ICPC Finalist",
            issuer: "ICPC",
            proofUrl: "https://drive.google.com/file/d/icpc-proof/view",
          },
        ],
      }),
    );

    // Inspect captured prompts: ZERO TalentGraph scores allowed
    for (const prompt of [capturedUserPrompt, capturedCompactPrompt]) {
      for (const forbidden of [
        "overallScore",
        "rubricScore",
        "repoSkillScore",
        "finalScore",
        "extractedScore",
        "multiRepoBonus",
        "gitMetrics",
        '"rubric"',
        "88/100",
        "94%",
      ]) {
        assert.equal(
          prompt.includes(forbidden),
          false,
          `Prompt must not contain ${forbidden}`,
        );
      }
      assert.equal(prompt.includes('"hasSyncedAnalysis":true'), true);
      assert.equal(prompt.includes('"hasSyncedAnalysis":false'), true);
      assert.equal(prompt.includes("project-10"), true);
      assert.equal(prompt.includes("UNTRUSTED_CANDIDATE_DATA"), true);
    }

    // Verify all 10 repos were included in prompt payload
    const match = capturedUserPrompt.match(
      /<UNTRUSTED_CANDIDATE_DATA>\n([\s\S]*)\n<\/UNTRUSTED_CANDIDATE_DATA>/,
    );
    assert.ok(match?.[1], "Expected <UNTRUSTED_CANDIDATE_DATA> JSON block");
    const parsedPromptData = JSON.parse(match[1]) as {
      projects: Array<{ name: string; hasSyncedAnalysis: boolean }>;
    };
    assert.equal(parsedPromptData.projects.length, 10);
    assert.equal(
      parsedPromptData.projects.filter((p) => p.hasSyncedAnalysis).length,
      5,
    );
    assert.equal(
      parsedPromptData.projects.filter((p) => !p.hasSyncedAnalysis).length,
      5,
    );

    // Verify leaked scores stripped from returned draft
    assert.equal(result.draft.summary.includes("%"), false);
    assert.equal(result.draft.summary.includes("rubric score"), false);
    assert.equal(result.draft.header.headline?.includes("92/100"), false);
    assert.deepEqual(result.draft.skillGroups[0]?.skills, ["TypeScript"]);
    assert.equal(
      result.draft.projects[0]?.highlights[0]?.includes("88/100"),
      false,
    );

    // Verify verbatim preservation of education.result, liveDemoUrl, proofUrl, profile links
    assert.equal(result.draft.education[0]?.result, "CGPA 3.90 / 4.00");
    assert.equal(
      result.draft.projects[0]?.liveDemoUrl,
      "https://project-1.example.com",
    );
    assert.equal(
      result.draft.achievements[0]?.proofUrl,
      "https://drive.google.com/file/d/icpc-proof/view",
    );
    assert.deepEqual(result.draft.header.links, [
      { label: "Github", url: "https://github.com/ada" },
    ]);
  });

  it("falls back to deterministic score-free draft with quotaChargedAt: null when LLM fails", async () => {
    const mock = createMockPrisma({
      tier: "FREE",
      repos: [
        {
          id: "repo-1",
          repoName: "wallet-service",
          repoUrl: "https://github.com/ada/wallet-service",
          isSelected: true,
          lastSyncedAt: new Date("2026-12-10T00:00:00.000Z"),
          languages: ["TypeScript"],
          dependencies: ["prisma"],
          stargazers: 8,
          repoDigest: {
            repoSummary: "Ledger API with idempotent transfers (Score: 91/100).",
            skills: [],
          },
        },
      ],
      skills: [{ skill: { name: "TypeScript", category: "Languages" } }],
    });

    const service = createCvBuilderService({
      prisma: mock.client,
      clock: fixedClock,
      generateLiteStructuredJson: async () => {
        throw new Error("All LLM providers unavailable");
      },
    });

    const result = await service.generateCvDraft(
      "user-1",
      baseRequest({
        selectedRepoUrls: ["https://github.com/ada/wallet-service"],
        repoOverrides: {
          "https://github.com/ada/wallet-service": {
            liveDemoUrl: "https://wallet.example.com",
          },
        },
      }),
    );

    assert.equal(result.usedFallback, true);
    assert.equal(result.provider, null);
    assert.equal(result.model, null);
    assert.equal(result.quota.used, 0);
    assert.equal(result.quota.remaining, 3);
    assert.equal(result.draft.education[0]?.result, "CGPA 3.90 / 4.00");
    assert.equal(
      result.draft.projects[0]?.liveDemoUrl,
      "https://wallet.example.com",
    );
    assert.equal(JSON.stringify(result.draft).includes("91/100"), false);

    assert.equal(mock.createdJobs.length, 1);
    assert.equal(mock.createdJobs[0]?.quotaChargedAt, null);
    assert.equal(mock.createdJobs[0]?.status, "COMPLETED");
    assert.equal(mock.createdJobs[0]?.type, CV_GENERATION_JOB_TYPE);
  });

  it("preserves ALL user-supplied sections, fixes blank headline and 1-word summary, and curates techStack even when LLM drops them", async () => {
    const mock = createMockPrisma({
      headline: "",
      education: [
        {
          institution: "BUET",
          degree: "B.Sc.",
          fieldOfStudy: "Computer Science and Engineering",
          startDate: "2020-01",
          endDate: "2024-05",
          result: "CGPA 3.88 / 4.00",
          description: "Dean's List honoree in algorithms and databases.",
        },
        {
          institution: "Notre Dame College",
          degree: "HSC",
          fieldOfStudy: "Science",
          result: "GPA 5.00 / 5.00",
        },
      ],
      repos: [
        {
          id: "repo-1",
          repoName: "talentgraph-api",
          repoUrl: "https://github.com/ada/talentgraph-api",
          isSelected: true,
          lastSyncedAt: new Date("2026-12-10T00:00:00.000Z"),
          languages: ["TypeScript", "EJS", "PLpgSQL", "Shell", "HTML", "CSS"],
          dependencies: ["express", "prisma", "postgresql", "redis", "zod"],
          stargazers: 25,
          repoDigest: {
            repoSummary: "AI-backed hiring platform backend with strict validation.",
            skills: [
              {
                skillName: "TypeScript",
                qualitySummary: "Modular service layers with strict typing.",
                demonstratedConcepts: ["Generics", "Zod"],
                evidences: [{ title: "Transactional quota lock" }],
              },
            ],
          },
        },
        {
          id: "repo-2",
          repoName: "mobile-tracker",
          repoUrl: "https://github.com/ada/mobile-tracker",
          isSelected: true,
          lastSyncedAt: null,
          languages: ["Dart", "Shell"],
          dependencies: ["flutter", "dio"],
          stargazers: 6,
          repoDigest: null,
        },
      ],
      skills: [
        { skill: { name: "TypeScript", category: "Languages" } },
        { skill: { name: "Flutter", category: "Mobile" } },
      ],
    });

    const service = createCvBuilderService({
      prisma: mock.client,
      clock: fixedClock,
      generateLiteStructuredJson: async <T>() => {
        // Worst-case misbehaving LLM: blank headline, 1-word summary, dropped sections & project, noisy tech stack
        const strippedDraft: CvDraft = {
          header: {
            fullName: "Ada Lovelace",
            headline: "",
            email: "ada@example.com",
            links: [],
          },
          summary: "Philosopher",
          skillGroups: [{ category: "Languages & Core", skills: ["TypeScript", "Dart"] }],
          experience: [],
          projects: [
            {
              name: "talentgraph-api",
              repoUrl: "https://github.com/ada/talentgraph-api",
              techStack: [
                "TypeScript",
                "Node.js",
                "Express",
                "Prisma",
                "PostgreSQL",
                "Redis",
                "Zod",
                "EJS",
                "PLpgSQL",
                "Shell",
                "Batchfile",
                "Dockerfile",
              ],
              highlights: ["Engineered modular REST APIs with transactional state."],
            },
          ],
          education: [],
          achievements: [],
          languages: [],
          extraLinks: [],
        };

        return {
          data: strippedDraft as T,
          provider: "gemini" as const,
          model: "gemini-3.5-flash-lite",
          isFallbackScored: false,
        };
      },
    });

    const result = await service.generateCvDraft(
      "user-1",
      baseRequest({
        targetRole: "Full-Stack Developer",
        customSummaryNote: "Philosopher",
        selectedRepoUrls: [
          "https://github.com/ada/talentgraph-api",
          "https://github.com/ada/mobile-tracker",
        ],
        repoOverrides: {
          "https://github.com/ada/talentgraph-api": {
            liveDemoUrl: "https://talentgraph.example.com",
          },
          "https://github.com/ada/mobile-tracker": {
            liveDemoUrl: "https://mobile-tracker.example.com",
            customNote: "Cross-platform habit tracking client.",
          },
        },
        extraProjects: [
          {
            repoName: "cli-formatter",
            repoUrl: "https://github.com/ada/cli-formatter",
            liveDemoUrl: "https://cli.example.com",
            techStack: ["Rust", "Shell", "Makefile"],
            customNote: "Zero-config code formatting CLI tool.",
          },
        ],
        experience: [
          {
            company: "Acme Corp",
            role: "Software Engineer",
            location: "Dhaka",
            startDate: "2024-01",
            current: true,
            bullets: [
              "Built event-driven backend APIs handling high concurrency.",
              "Improved query latency across critical reporting endpoints.",
            ],
          },
        ],
        achievements: [
          {
            title: "ICPC Regionalist",
            issuer: "ICPC Foundation",
            date: "2023",
            description: "Placed top 15 among regional university teams.",
            proofUrl: "https://drive.google.com/file/d/icpc/view",
          },
        ],
        languages: [
          { language: "Bangla", proficiency: "Native" },
          { language: "English", proficiency: "Professional Working Proficiency" },
        ],
        extraLinks: [
          { label: "Portfolio", url: "https://ada.dev" },
        ],
      }),
    );

    // Headline fallback from targetRole
    assert.equal(result.draft.header.headline, "Full-Stack Developer");

    // Degenerate 1-word summary replaced with proper multi-sentence summary
    assert.equal(result.draft.summary.length >= 40, true);
    assert.equal(result.draft.summary.includes("Philosopher"), false);
    assert.match(result.draft.summary, /Full-Stack Developer/);

    // Experience preserved verbatim
    assert.equal(result.draft.experience.length, 1);
    assert.equal(result.draft.experience[0]?.company, "Acme Corp");
    assert.equal(result.draft.experience[0]?.role, "Software Engineer");
    assert.equal(result.draft.experience[0]?.location, "Dhaka");
    assert.equal(result.draft.experience[0]?.startDate, "2024-01");
    assert.equal(result.draft.experience[0]?.current, true);
    assert.deepEqual(result.draft.experience[0]?.bullets, [
      "Built event-driven backend APIs handling high concurrency.",
      "Improved query latency across critical reporting endpoints.",
    ]);

    // Education preserved with result & description
    assert.equal(result.draft.education.length, 2);
    assert.equal(result.draft.education[0]?.result, "CGPA 3.88 / 4.00");
    assert.equal(
      result.draft.education[0]?.description,
      "Dean's List honoree in algorithms and databases.",
    );
    assert.equal(result.draft.education[1]?.institution, "Notre Dame College");
    assert.equal(result.draft.education[1]?.result, "GPA 5.00 / 5.00");

    // Achievements preserved with issuer, date, description, proofUrl
    assert.equal(result.draft.achievements.length, 1);
    assert.deepEqual(result.draft.achievements[0], {
      title: "ICPC Regionalist",
      issuer: "ICPC Foundation",
      date: "2023",
      description: "Placed top 15 among regional university teams.",
      proofUrl: "https://drive.google.com/file/d/icpc/view",
    });

    // Languages & extraLinks preserved
    assert.deepEqual(result.draft.languages, [
      { language: "Bangla", proficiency: "Native" },
      { language: "English", proficiency: "Professional Working Proficiency" },
    ]);
    assert.deepEqual(result.draft.extraLinks, [
      { label: "Portfolio", url: "https://ada.dev" },
    ]);

    // All 3 projects present with repoUrl, liveDemoUrl, description, and curated techStack
    assert.equal(result.draft.projects.length, 3);
    const tg = result.draft.projects.find((p) => p.name === "talentgraph-api")!;
    assert.equal(tg.repoUrl, "https://github.com/ada/talentgraph-api");
    assert.equal(tg.liveDemoUrl, "https://talentgraph.example.com");
    assert.equal(
      tg.description,
      "AI-backed hiring platform backend with strict validation.",
    );
    assert.equal(tg.techStack.length <= 7, true);
    for (const noisy of ["EJS", "PLpgSQL", "Shell", "Batchfile", "Dockerfile"]) {
      assert.equal(tg.techStack.includes(noisy), false, `Must filter ${noisy}`);
    }

    const mobile = result.draft.projects.find((p) => p.name === "mobile-tracker")!;
    assert.equal(mobile.repoUrl, "https://github.com/ada/mobile-tracker");
    assert.equal(mobile.liveDemoUrl, "https://mobile-tracker.example.com");
    assert.equal(mobile.description, "Cross-platform habit tracking client.");
    assert.equal(mobile.techStack.includes("Shell"), false);

    const cli = result.draft.projects.find((p) => p.name === "cli-formatter")!;
    assert.equal(cli.repoUrl, "https://github.com/ada/cli-formatter");
    assert.equal(cli.liveDemoUrl, "https://cli.example.com");
    assert.equal(cli.description, "Zero-config code formatting CLI tool.");
    assert.deepEqual(cli.techStack, ["Rust"]);
  });

  it("keeps AI-polished experience bullets and matches 'ProjectName - Tagline' without duplication", async () => {
    const mock = createMockPrisma({
      repos: [
        {
          id: "repo-1",
          repoName: "TalentGraph",
          repoUrl: "https://github.com/ada/talentgraph",
          isSelected: true,
          lastSyncedAt: new Date("2026-12-10T00:00:00.000Z"),
          languages: ["TypeScript"],
          dependencies: ["express", "prisma"],
          stargazers: 10,
          repoDigest: {
            repoSummary: "Evidence-backed hiring platform.",
            skills: [],
          },
        },
      ],
      skills: [{ skill: { name: "TypeScript", category: "Languages" } }],
    });

    const service = createCvBuilderService({
      prisma: mock.client,
      clock: fixedClock,
      generateLiteStructuredJson: async <T>() => {
        const polishedDraft: CvDraft = {
          header: {
            fullName: "Ada Lovelace",
            headline: "Backend Software Engineer",
            email: "ada@example.com",
            links: [],
          },
          summary:
            "Backend Software Engineer specializing in TypeScript, Express, and PostgreSQL for reliable production APIs.",
          skillGroups: [{ category: "Languages", skills: ["TypeScript"] }],
          experience: [
            {
              company: "  acme corp ",
              role: "software engineer",
              bullets: [
                "Architected idempotent event ingestion pipelines with row-level database locking.",
              ],
            },
          ],
          projects: [
            {
              // Omit repoUrl and append tagline to test base-name matching without duplication
              name: "TalentGraph - Evidence-Backed Hiring Platform",
              description: "Platform that evaluates engineering skills from code repositories.",
              techStack: ["TypeScript", "Express", "Prisma"],
              highlights: ["Built deterministic CV export pipelines in PDF and DOCX."],
            },
          ],
          education: [{ institution: "BUET", degree: "B.Sc.", result: "CGPA 3.90 / 4.00" }],
          achievements: [],
          extraLinks: [],
        };
        return {
          data: polishedDraft as T,
          provider: "groq" as const,
          model: "llama-3.3-70b-versatile",
          isFallbackScored: false,
        };
      },
    });

    const result = await service.generateCvDraft(
      "user-1",
      baseRequest({
        selectedRepoUrls: ["https://github.com/ada/talentgraph"],
        repoOverrides: {
          "https://github.com/ada/talentgraph": {
            liveDemoUrl: "https://talentgraph.dev",
          },
        },
        experience: [
          {
            company: "Acme Corp",
            role: "Software Engineer",
            location: "Dhaka",
            startDate: "2024-01",
            current: true,
            bullets: ["Worked on backend events."],
          },
        ],
      }),
    );

    assert.equal(result.draft.experience.length, 1);
    assert.equal(result.draft.experience[0]?.company, "Acme Corp");
    assert.equal(result.draft.experience[0]?.role, "Software Engineer");
    assert.equal(result.draft.experience[0]?.location, "Dhaka");
    assert.deepEqual(result.draft.experience[0]?.bullets, [
      "Architected idempotent event ingestion pipelines with row-level database locking.",
    ]);

    assert.equal(result.draft.projects.length, 1);
    assert.equal(
      result.draft.projects[0]?.name,
      "TalentGraph - Evidence-Backed Hiring Platform",
    );
    assert.equal(result.draft.projects[0]?.repoUrl, "https://github.com/ada/talentgraph");
    assert.equal(result.draft.projects[0]?.liveDemoUrl, "https://talentgraph.dev");
  });

  it("getBootstrapData loads legacy saved drafts omitting languages and project.description cleanly", async () => {
    const legacyDraftWithoutNewFields = {
      header: {
        fullName: "Ada Lovelace",
        headline: "Backend Engineer",
        email: "ada@example.com",
        links: [{ label: "Github", url: "https://github.com/ada" }],
      },
      summary: "Experienced backend engineer focused on reliable TypeScript APIs.",
      skillGroups: [{ category: "Languages", skills: ["TypeScript"] }],
      experience: [],
      projects: [
        {
          name: "legacy-api",
          repoUrl: "https://github.com/ada/legacy-api",
          techStack: ["TypeScript"],
          highlights: ["Built REST service."],
        },
      ],
      education: [{ institution: "BUET", degree: "B.Sc.", result: "CGPA 3.90 / 4.00" }],
      achievements: [],
      extraLinks: [],
    };

    const mock = createMockPrisma({
      jobs: [
        {
          id: "job-legacy",
          type: CV_GENERATION_JOB_TYPE,
          status: "COMPLETED",
          correlationId: "cand-1",
          quotaChargedAt: new Date("2026-12-01T10:00:00.000Z"),
          payload: { draft: legacyDraftWithoutNewFields },
          createdAt: new Date("2026-12-01T10:00:00.000Z"),
        },
      ],
    });

    const service = createCvBuilderService({
      prisma: mock.client,
      clock: fixedClock,
    });

    const data = await service.getBootstrapData("user-1");
    assert.ok(data.latestDraft);
    assert.deepEqual(data.latestDraft.languages, []);
    assert.equal(data.latestDraft.projects[0]?.description, undefined);
    assert.equal(data.latestDraft.projects[0]?.name, "legacy-api");
  });

  it("saveGeneratedCvToProfile uploads PDF/DOCX with suffixed public_id and cleans up unreferenced previous CV after commit", async () => {
    for (const format of ["pdf", "docx"] as const) {
      const events: string[] = [];
      const uploadCalls: Array<{ folder: string; options: Record<string, unknown> }> = [];
      let deletedPublicIds: string[] = [];
      let updatedData: { cvUrl: string; cvPublicId: string } | null = null;

      const mock = createMockPrisma();
      const customPrisma: CvBuilderPrismaClient = {
        ...mock.client,
        $transaction: async (fn) => {
          events.push("tx:start");
          const result = await fn({
            $queryRaw: async () => {
              events.push("tx:lock");
              return [
                {
                  id: "cand-1",
                  cvUrl:
                    "https://res.cloudinary.com/demo/raw/upload/v1/candidate_cvs/old_cv_11112222.pdf",
                  cvPublicId: "candidate_cvs/old_cv_11112222.pdf",
                },
              ] as never;
            },
            candidateProfile: {
              update: async ({ data }) => {
                events.push("tx:update");
                updatedData = data;
                return { id: "cand-1", ...data };
              },
            },
            application: {
              count: async () => {
                events.push("tx:count");
                return 0;
              },
            },
            backgroundJob: {
              count: async () => 0,
              create: async () => ({ id: "unused" }),
            },
          });
          events.push("tx:commit");
          return result;
        },
      };

      const service = createCvBuilderService({
        prisma: customPrisma,
        clock: fixedClock,
        storage: {
          uploadRaw: async (_buf, folder, options = {}) => {
            events.push("upload");
            uploadCalls.push({ folder, options });
            const publicId = `${folder}/${String(options.public_id ?? "")}`;
            return {
              secure_url: `https://res.cloudinary.com/demo/raw/upload/v2/${publicId}`,
              public_id: publicId,
            };
          },
          deleteRaw: async (publicId) => {
            events.push(`delete:${publicId}`);
            deletedPublicIds.push(publicId);
          },
        },
      });

      const res = await service.saveGeneratedCvToProfile("user-1", {
        draft: sampleDraft(),
        format,
        fileName: `Ada Lovelace Resume.${format}`,
      });

      assert.equal(uploadCalls.length, 1);
      assert.equal(uploadCalls[0]?.folder, "candidate_cvs");
      assert.equal(uploadCalls[0]?.options.resource_type, "raw");
      const uploadedPublicId = String(uploadCalls[0]?.options.public_id ?? "");
      assert.match(
        uploadedPublicId,
        new RegExp(`^Ada_Lovelace_Resume_[a-f0-9]{8}\\.${format}$`),
      );
      assert.equal(res.format, format);
      assert.equal(res.fileName, `Ada_Lovelace_Resume.${format}`);
      assert.equal(res.cvUrl.endsWith(`/${uploadedPublicId}`), true);
      assert.ok(updatedData);
      assert.deepEqual(deletedPublicIds, ["candidate_cvs/old_cv_11112222.pdf"]);
      assert.deepEqual(events, [
        "upload",
        "tx:start",
        "tx:lock",
        "tx:update",
        "tx:count",
        "tx:commit",
        "delete:candidate_cvs/old_cv_11112222.pdf",
      ]);
    }
  });

  it("saveGeneratedCvToProfile keeps referenced previous CV and deletes orphan upload on DB error", async () => {
    const deleted: string[] = [];
    const mock = createMockPrisma();

    // Case 1: previous CV referenced by an application -> do NOT delete
    const referencedPrisma: CvBuilderPrismaClient = {
      ...mock.client,
      $transaction: async (fn) =>
        fn({
          $queryRaw: async () => [
            {
              id: "cand-1",
              cvUrl: "https://res.cloudinary.com/demo/raw/upload/v1/candidate_cvs/ref.pdf",
              cvPublicId: "candidate_cvs/ref.pdf",
            },
          ] as never,
          candidateProfile: {
            update: async ({ data }) => ({ id: "cand-1", ...data }),
          },
          application: {
            count: async () => 2,
          },
          backgroundJob: {
            count: async () => 0,
            create: async () => ({ id: "unused" }),
          },
        }),
    };

    const referencedService = createCvBuilderService({
      prisma: referencedPrisma,
      storage: {
        uploadRaw: async (_buf, folder, options = {}) => {
          const publicId = `${folder}/${String(options.public_id ?? "")}`;
          return {
            secure_url: `https://res.cloudinary.com/demo/raw/upload/v2/${publicId}`,
            public_id: publicId,
          };
        },
        deleteRaw: async (publicId) => {
          deleted.push(publicId);
        },
      },
    });

    await referencedService.saveGeneratedCvToProfile("user-1", {
      draft: sampleDraft(),
      format: "pdf",
    });
    assert.equal(deleted.length, 0);

    // Case 2: DB transaction throws -> orphan newly uploaded asset is deleted
    const failingPrisma: CvBuilderPrismaClient = {
      ...mock.client,
      $transaction: async () => {
        throw new Error("tx failed");
      },
    };
    let uploadedId = "";
    const failingService = createCvBuilderService({
      prisma: failingPrisma,
      storage: {
        uploadRaw: async (_buf, folder, options = {}) => {
          uploadedId = `${folder}/${String(options.public_id ?? "")}`;
          return {
            secure_url: `https://res.cloudinary.com/demo/raw/upload/v2/${uploadedId}`,
            public_id: uploadedId,
          };
        },
        deleteRaw: async (publicId) => {
          deleted.push(publicId);
        },
      },
    });

    await assert.rejects(
      () =>
        failingService.saveGeneratedCvToProfile("user-1", {
          draft: sampleDraft(),
          format: "pdf",
        }),
      /tx failed/,
    );
    assert.deepEqual(deleted, [uploadedId]);
  });
});
