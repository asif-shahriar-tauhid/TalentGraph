import "../../../../test/setup";
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import config from "../../../config";
import { prisma } from "../../../lib/prisma";
import { encryptToken } from "../../../lib/tokenCrypto";
import { FakeClock, FakeGitHub, FakeLlm } from "../../../../test/fakes";
import { STUCK_SYNC_TIMEOUT_MS } from "../github.evidence";
import {
  claimGithubSyncJob,
  enqueueGithubSyncJob,
  isLeaseExpired,
  parseGithubRateLimitWait,
  processGithubSyncJob,
  recoverStuckGithubSyncJobs,
  resolveOverallSkillScore,
  startGithubSyncWorker,
  stopGithubSyncWorker,
} from "../github.worker";

interface InMemoryJob {
  id: string;
  type: string;
  status: "PENDING" | "PROCESSING" | "COMPLETED" | "FAILED";
  correlationId: string | null;
  payload: Record<string, unknown>;
  retryCount: number;
  errorSummary: string | null;
  leaseOwner: string | null;
  attemptToken: string | null;
  leaseExpiresAt: Date | null;
  heartbeatAt: Date | null;
  quotaChargedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const VALID_LLM_EXTRACTION = {
  repoSummary: "Candidate built a clean TypeScript service with modular business rules.",
  skills: [
    {
      canonicalSkillName: "TypeScript",
      rubric: {
        codeQuality: 7,
        logicalProblemSolving: 7,
        topicDepth: 6,
        engineeringRigor: 6,
        architectureCreativity: 6,
      },
      dossier: {
        qualitySummary: "Clean TypeScript abstractions.",
        architecturalThinking: "Modular service separation.",
        logicalDepth: "Solid edge-case handling.",
        creativityHighlights: "Clean helper composition.",
        demonstratedConcepts: ["Generics", "Async/Await"],
        limitations: ["Could expand tests"],
      },
      evidences: [
        {
          hunkId: "HUNK_01",
          startLine: 1,
          endLine: 6,
          title: "Typed service helpers",
          reasoning: "Candidate authored typed async functions in src/index.ts.",
        },
      ],
    },
  ],
};

const SAMPLE_TS_SOURCE = [
  "export interface Order { id: string; amount: number; }",
  "export async function processOrder(order: Order): Promise<number> {",
  "  if (order.amount <= 0) throw new Error('Invalid amount');",
  "  const total = await Promise.resolve(order.amount * 1.1);",
  "  return Number(total.toFixed(2));",
  "}",
].join("\n");

describe("Finding 10: github.worker lease fencing, failure caching, rate limits, non-GitHub score preservation, and quota/BVA", () => {
  const origBgUpdateMany = prisma.backgroundJob.updateMany;
  const origBgFindUnique = prisma.backgroundJob.findUnique;
  const origBgFindMany = prisma.backgroundJob.findMany;
  const origBgUpdate = prisma.backgroundJob.update;
  const origProfileFindUnique = prisma.candidateProfile.findUnique;
  const origSkillFindMany = prisma.skill.findMany;
  const origRepoUpdate = prisma.gitHubRepo.update;
  const origUserUpdate = prisma.user.update;
  const origTransaction = prisma.$transaction;

  const savedConfig = {
    gemini_api_key: config.gemini_api_key,
    gemini_api_key_fallback: config.gemini_api_key_fallback,
    groq_api_key: config.groq_api_key,
    groq_api_key_fallback: config.groq_api_key_fallback,
    openrouter_api_key: config.openrouter_api_key,
    openrouter_api_key_fallback: config.openrouter_api_key_fallback,
  };

  let ghRestore: (() => void) | null = null;
  let llmRestore: (() => void) | null = null;

  beforeEach(() => {
    config.gemini_api_key = "test-gemini-key";
    config.gemini_api_key_fallback = "";
    config.groq_api_key = "test-groq-key";
    config.groq_api_key_fallback = "";
    config.openrouter_api_key = "";
    config.openrouter_api_key_fallback = "";
  });

  afterEach(() => {
    (prisma.backgroundJob as any).updateMany = origBgUpdateMany;
    (prisma.backgroundJob as any).findUnique = origBgFindUnique;
    (prisma.backgroundJob as any).findMany = origBgFindMany;
    (prisma.backgroundJob as any).update = origBgUpdate;
    stopGithubSyncWorker();
    (prisma.candidateProfile as any).findUnique = origProfileFindUnique;
    (prisma.skill as any).findMany = origSkillFindMany;
    (prisma.gitHubRepo as any).update = origRepoUpdate;
    (prisma.user as any).update = origUserUpdate;
    (prisma as any).$transaction = origTransaction;
    ghRestore?.();
    ghRestore = null;
    llmRestore?.();
    llmRestore = null;
    Object.assign(config, savedConfig);
  });

  const setupHealthyRepoMocks = (fakeGh: FakeGitHub, fakeLlm: FakeLlm) => {
    fakeGh.setDefaultUser({ id: 1001, login: "octocat", name: "Octocat" });
    fakeGh.setDefaultRepos([
      {
        id: 5001,
        name: "demo-api",
        full_name: "octocat/demo-api",
        html_url: "https://github.com/octocat/demo-api",
        description: "Demo API",
        language: "TypeScript",
        stargazers_count: 5,
        forks_count: 0,
        private: false,
        default_branch: "main",
        owner: { login: "octocat" },
        updated_at: "2026-12-01T00:00:00.000Z",
        pushed_at: "2026-12-01T00:00:00.000Z",
      },
    ]);
    fakeGh.setRoute("/repos/octocat/demo-api", {
      mode: "ok",
      status: 200,
      body: {
        id: 5001,
        name: "demo-api",
        full_name: "octocat/demo-api",
        html_url: "https://github.com/octocat/demo-api",
        description: "Demo API",
        language: "TypeScript",
        stargazers_count: 5,
        forks_count: 0,
        fork: false,
        private: false,
        default_branch: "main",
        owner: { login: "octocat", id: 1001 },
        updated_at: "2026-12-01T00:00:00.000Z",
        pushed_at: "2026-12-01T00:00:00.000Z",
      },
    });
    fakeGh.setRoute("/repos/octocat/demo-api/branches/main", {
      mode: "ok",
      status: 200,
      body: { commit: { sha: "sha_head_001" } },
    });
    fakeGh.setRoute("/repos/octocat/demo-api/contributors", {
      mode: "ok",
      status: 200,
      body: [{ id: 1001, login: "octocat", type: "User" }],
    });
    fakeGh.setRoute("/repos/octocat/demo-api/languages", {
      mode: "ok",
      status: 200,
      body: { TypeScript: 4000 },
    });
    fakeGh.setRoute("/repos/octocat/demo-api/contents/src/index.ts", {
      mode: "ok",
      status: 200,
      body: {
        type: "file",
        encoding: "base64",
        content: Buffer.from(SAMPLE_TS_SOURCE, "utf8").toString("base64"),
      },
    });
    fakeLlm.setStructuredResponse(VALID_LLM_EXTRACTION);
  };

  it("never caches a digest built from a failed GitHub commits response (HTTP 500)", async () => {
    const fakeGh = new FakeGitHub();
    const fakeLlm = new FakeLlm();
    setupHealthyRepoMocks(fakeGh, fakeLlm);

    // Override commits endpoint to fail with 500!
    fakeGh.setRoute("/repos/octocat/demo-api/commits", {
      mode: "httpError",
      status: 500,
      body: { message: "Internal Server Error" },
    });

    ghRestore = fakeGh.install().restore;
    llmRestore = fakeLlm.install().restore;

    const repoUpdates: any[] = [];
    const job: InMemoryJob = {
      id: "job-gh-500",
      type: "GITHUB_SYNC",
      status: "PENDING",
      correlationId: "cp-1",
      payload: {},
      retryCount: 0,
      errorSummary: null,
      leaseOwner: null,
      attemptToken: null,
      leaseExpiresAt: null,
      heartbeatAt: null,
      quotaChargedAt: null,
      createdAt: new Date("2026-12-16T00:00:00Z"),
      updatedAt: new Date("2026-12-16T00:00:00Z"),
    };

    (prisma.backgroundJob as any).updateMany = async ({ data }: any) => {
      Object.assign(job, data);
      return { count: 1 };
    };
    (prisma.backgroundJob as any).findUnique = async () => ({ ...job });
    (prisma.backgroundJob as any).update = async ({ data }: any) => {
      Object.assign(job, data);
      return { ...job };
    };
    (prisma.candidateProfile as any).findUnique = async () => ({
      id: "cp-1",
      githubSyncCount: 0,
      githubSyncResetAt: null,
      user: {
        id: "u-1",
        isDeleted: false,
        githubId: "1001",
        githubToken: encryptToken("gho_valid"),
      },
      githubRepos: [
        {
          id: "repo-1",
          repoName: "demo-api",
          repoUrl: "https://github.com/octocat/demo-api",
          isSelected: true,
          lastSyncCommitSha: null,
          repoDigest: null,
          digestRubricVersion: null,
        },
      ],
    });
    (prisma.skill as any).findMany = async () => [
      { id: "sk-ts", name: "TypeScript", aliases: ["TS"], category: "Language" },
    ];
    (prisma.gitHubRepo as any).update = async (args: any) => {
      repoUpdates.push(args);
      return args.data;
    };
    (prisma as any).$transaction = async (cb: (tx: any) => Promise<any>) =>
      cb({
        $queryRaw: async () => [],
        candidateSkill: {
          findMany: async () => [],
          createMany: async () => ({ count: 0 }),
          upsert: async () => ({ id: "cs-1" }),
          deleteMany: async () => ({ count: 0 }),
          delete: async () => ({}),
          update: async () => ({}),
        },
        evidence: {
          deleteMany: async () => ({ count: 0 }),
          createMany: async () => ({ count: 0 }),
        },
        application: { findMany: async () => [], update: async () => ({}) },
        candidateProfile: {
          findUniqueOrThrow: async () => ({
            id: "cp-1",
            githubSyncCount: 0,
            githubSyncResetAt: null,
          }),
          update: async () => ({}),
        },
        gitHubRepo: {
          update: async (args: any) => {
            repoUpdates.push(args);
            return args.data;
          },
        },
        backgroundJob: {
          findUnique: async () => ({ ...job }),
          updateMany: async ({ data }: any) => {
            Object.assign(job, data);
            return { count: 1 };
          },
          update: async ({ data }: any) => {
            Object.assign(job, data);
            return { ...job };
          },
        },
      });

    await processGithubSyncJob(job.id, {
      sleepFn: async () => {},
      randomFn: () => 0.5,
      enableBackgroundHeartbeat: false,
    } as const);

    assert.equal(
      repoUpdates.length,
      0,
      `Must NEVER cache a digest built from a failed GitHub response, got ${repoUpdates.length} gitHubRepo updates`,
    );
    assert.notEqual(job.status, "COMPLETED", "Job with failed GitHub commits call must not succeed with empty digest");
  });

  it("clears user.githubToken ONLY on 401 and honors rate-limit reset on 403/429 without clearing token", async () => {
    const fakeGh = new FakeGitHub();
    const fakeLlm = new FakeLlm();
    setupHealthyRepoMocks(fakeGh, fakeLlm);

    ghRestore = fakeGh.install().restore;
    llmRestore = fakeLlm.install().restore;

    const clearedTokens: string[] = [];
    (prisma.user as any).update = async ({ where, data }: any) => {
      if (data.githubToken === null) clearedTokens.push(where.id);
      return {};
    };

    const clock = new FakeClock("2026-12-16T10:00:00.000Z");
    const sleeps: number[] = [];

    // Scenario A: 429 with Retry-After: 2 -> sleeps ~2000ms, retries, succeeds, NEVER clears token!
    let repoAttempt = 0;
    fakeGh.setRoute("/repos/octocat/demo-api", () => {
      repoAttempt += 1;
      if (repoAttempt === 1) {
        return {
          mode: "httpError",
          status: 429,
          headers: { "retry-after": "2" },
          body: { message: "rate limited" },
        };
      }
      return {
        mode: "ok",
        status: 200,
        body: {
          name: "demo-api",
          private: false,
          fork: false,
          default_branch: "main",
          stargazers_count: 5,
          pushed_at: "2026-12-01T00:00:00.000Z",
          owner: { login: "octocat", id: 1001 },
        },
      };
    });

    const jobA: InMemoryJob = {
      id: "job-429",
      type: "GITHUB_SYNC",
      status: "PENDING",
      correlationId: "cp-1",
      payload: {},
      retryCount: 0,
      errorSummary: null,
      leaseOwner: null,
      attemptToken: null,
      leaseExpiresAt: null,
      heartbeatAt: null,
      quotaChargedAt: null,
      createdAt: clock.now(),
      updatedAt: clock.now(),
    };

    (prisma.backgroundJob as any).updateMany = async ({ data }: any) => {
      Object.assign(jobA, data);
      return { count: 1 };
    };
    (prisma.backgroundJob as any).findUnique = async () => ({ ...jobA });
    (prisma.backgroundJob as any).update = async ({ data }: any) => {
      Object.assign(jobA, data);
      return { ...jobA };
    };
    (prisma.candidateProfile as any).findUnique = async () => ({
      id: "cp-1",
      githubSyncCount: 0,
      githubSyncResetAt: null,
      user: {
        id: "u-429",
        isDeleted: false,
        githubId: "1001",
        githubToken: encryptToken("gho_valid"),
      },
      githubRepos: [
        {
          id: "repo-1",
          repoName: "demo-api",
          repoUrl: "https://github.com/octocat/demo-api",
          isSelected: true,
          lastSyncCommitSha: null,
          repoDigest: null,
          digestRubricVersion: null,
        },
      ],
    });
    (prisma.skill as any).findMany = async () => [
      { id: "sk-ts", name: "TypeScript", aliases: ["TS"], category: "Language" },
    ];
    (prisma.gitHubRepo as any).update = async () => ({});
    (prisma as any).$transaction = async (cb: (tx: any) => Promise<any>) =>
      cb({
        $queryRaw: async () => [],
        candidateSkill: {
          findMany: async () => [],
          createMany: async () => ({ count: 1 }),
          upsert: async () => ({ id: "cs-1" }),
          deleteMany: async () => ({ count: 0 }),
          delete: async () => ({}),
          update: async () => ({}),
        },
        evidence: {
          deleteMany: async () => ({ count: 0 }),
          createMany: async () => ({ count: 1 }),
        },
        application: { findMany: async () => [], update: async () => ({}) },
        candidateProfile: {
          findUniqueOrThrow: async () => ({
            id: "cp-1",
            githubSyncCount: 0,
            githubSyncResetAt: null,
          }),
          update: async () => ({}),
        },
        gitHubRepo: { update: async () => ({}) },
        backgroundJob: {
          findUnique: async () => ({ ...jobA }),
          updateMany: async ({ data }: any) => {
            Object.assign(jobA, data);
            return { count: 1 };
          },
          update: async ({ data }: any) => {
            Object.assign(jobA, data);
            return { ...jobA };
          },
        },
      });

    await processGithubSyncJob(jobA.id, {
      clock,
      randomFn: () => 0.5,
      sleepFn: async (ms: number) => {
        sleeps.push(ms);
        clock.advance(ms);
      },
      enableBackgroundHeartbeat: false,
    } as const);

    assert.equal(jobA.status, "COMPLETED", `Expected COMPLETED after honoring 429 retry-after, got ${jobA.status} (${jobA.errorSummary})`);
    assert.ok(sleeps.some((ms) => ms >= 2_000), `Expected sleep >= 2000ms for Retry-After: 2, got ${JSON.stringify(sleeps)}`);
    assert.deepEqual(clearedTokens, [], "429 must NEVER clear user.githubToken");

    // Scenario B: 401 on repo fetch -> MUST clear user.githubToken!
    fakeGh.setRoute("/repos/octocat/demo-api", {
      mode: "httpError",
      status: 401,
      body: { message: "Bad credentials" },
    });
    jobA.id = "job-401";
    jobA.status = "PENDING";
    jobA.attemptToken = null;
    jobA.quotaChargedAt = null;

    await processGithubSyncJob(jobA.id, {
      clock,
      randomFn: () => 0.5,
      sleepFn: async () => {},
      enableBackgroundHeartbeat: false,
    } as const);

    assert.equal(jobA.status, "FAILED");
    assert.deepEqual(clearedTokens, ["u-429"], "401 on repo fetch must clear user.githubToken");
  });

  it("keeps the higher non-GitHub score when committing CandidateSkill and sets explicit transaction timeout", async () => {
    const fakeGh = new FakeGitHub();
    const fakeLlm = new FakeLlm();
    setupHealthyRepoMocks(fakeGh, fakeLlm);

    ghRestore = fakeGh.install().restore;
    llmRestore = fakeLlm.install().restore;

    const job: InMemoryJob = {
      id: "job-keep-score",
      type: "GITHUB_SYNC",
      status: "PENDING",
      correlationId: "cp-1",
      payload: {},
      retryCount: 0,
      errorSummary: null,
      leaseOwner: null,
      attemptToken: null,
      leaseExpiresAt: null,
      heartbeatAt: null,
      quotaChargedAt: null,
      createdAt: new Date("2026-12-16T00:00:00Z"),
      updatedAt: new Date("2026-12-16T00:00:00Z"),
    };

    const committedSkillWrites: Array<{ skillId?: string; overallScore: number }> = [];
    let observedTxOptions: Record<string, unknown> | undefined;

    (prisma.backgroundJob as any).updateMany = async ({ data }: any) => {
      Object.assign(job, data);
      return { count: 1 };
    };
    (prisma.backgroundJob as any).findUnique = async () => ({ ...job });
    (prisma.backgroundJob as any).update = async ({ data }: any) => {
      Object.assign(job, data);
      return { ...job };
    };
    (prisma.candidateProfile as any).findUnique = async () => ({
      id: "cp-1",
      githubSyncCount: 1,
      githubSyncResetAt: new Date("2027-01-01T00:00:00Z"),
      user: {
        id: "u-1",
        isDeleted: false,
        githubId: "1001",
        githubToken: encryptToken("gho_valid"),
      },
      githubRepos: [
        {
          id: "repo-1",
          repoName: "demo-api",
          repoUrl: "https://github.com/octocat/demo-api",
          isSelected: true,
          lastSyncCommitSha: null,
          repoDigest: null,
          digestRubricVersion: null,
        },
      ],
    });
    (prisma.skill as any).findMany = async () => [
      { id: "sk-ts", name: "TypeScript", aliases: ["TS"], category: "Language" },
    ];
    (prisma.gitHubRepo as any).update = async () => ({});

    (prisma as any).$transaction = async (
      cb: (tx: any) => Promise<any>,
      options?: Record<string, unknown>,
    ) => {
      observedTxOptions = options;
      return cb({
        $queryRaw: async () => [],
        candidateSkill: {
          findMany: async () => [
            {
              id: "cs-existing",
              candidateId: "cp-1",
              skillId: "sk-ts",
              overallScore: 95,
              evidence: [
                { id: "ev-assess", type: "ASSESSMENT_RESULT", extractedScore: 95 },
              ],
            },
          ],
          createMany: async ({ data }: any) => {
            for (const row of data) committedSkillWrites.push(row);
            return { count: data.length };
          },
          upsert: async ({ update }: any) => {
            committedSkillWrites.push({ skillId: "sk-ts", overallScore: update.overallScore });
            return { id: "cs-existing" };
          },
          update: async ({ data }: any) => {
            committedSkillWrites.push({ skillId: "sk-ts", overallScore: data.overallScore });
            return { id: "cs-existing" };
          },
          deleteMany: async () => ({ count: 0 }),
          delete: async () => ({}),
        },
        evidence: {
          deleteMany: async () => ({ count: 0 }),
          createMany: async () => ({ count: 1 }),
        },
        application: { findMany: async () => [], update: async () => ({}) },
        candidateProfile: {
          findUniqueOrThrow: async () => ({
            id: "cp-1",
            githubSyncCount: 1,
            githubSyncResetAt: new Date("2027-01-01T00:00:00Z"),
          }),
          update: async () => ({}),
        },
        gitHubRepo: { update: async () => ({}) },
        backgroundJob: {
          findUnique: async () => ({ ...job }),
          updateMany: async ({ data }: any) => {
            Object.assign(job, data);
            return { count: 1 };
          },
          update: async ({ data }: any) => {
            Object.assign(job, data);
            return { ...job };
          },
        },
      });
    };

    await processGithubSyncJob(job.id, {
      sleepFn: async () => {},
      randomFn: () => 0.5,
      enableBackgroundHeartbeat: false,
    } as const);

    assert.equal(job.status, "COMPLETED");
    assert.ok(
      typeof observedTxOptions?.timeout === "number" && (observedTxOptions.timeout as number) >= 15_000,
      `Expected explicit transaction timeout >= 15000ms, got ${JSON.stringify(observedTxOptions)}`,
    );
    assert.equal(committedSkillWrites.length, 1);
    assert.equal(
      committedSkillWrites[0]!.overallScore,
      95,
      `Expected higher non-GitHub score (95) to be kept, got ${committedSkillWrites[0]!.overallScore}`,
    );
  });

  it("fences commit by attemptToken: stale worker cannot commit or charge quota after another worker reclaims lease", async () => {
    const fakeGh = new FakeGitHub();
    const fakeLlm = new FakeLlm();
    setupHealthyRepoMocks(fakeGh, fakeLlm);

    ghRestore = fakeGh.install().restore;
    llmRestore = fakeLlm.install().restore;

    const job: InMemoryJob = {
      id: "job-fencing",
      type: "GITHUB_SYNC",
      status: "PENDING",
      correlationId: "cp-1",
      payload: {},
      retryCount: 0,
      errorSummary: null,
      leaseOwner: null,
      attemptToken: null,
      leaseExpiresAt: null,
      heartbeatAt: null,
      quotaChargedAt: null,
      createdAt: new Date("2026-12-16T00:00:00Z"),
      updatedAt: new Date("2026-12-16T00:00:00Z"),
    };

    let quotaWrites = 0;
    let skillWrites = 0;
    let hijacked = false;

    const matchesWhere = (where: any): boolean => {
      if (where.id && where.id !== job.id) return false;
      if (where.status && where.status !== job.status) return false;
      if (where.attemptToken !== undefined && where.attemptToken !== job.attemptToken) return false;
      return true;
    };

    (prisma.backgroundJob as any).updateMany = async ({ where, data }: any) => {
      if (!matchesWhere(where)) return { count: 0 };
      Object.assign(job, data);
      return { count: 1 };
    };
    (prisma.backgroundJob as any).findUnique = async () => ({ ...job });
    (prisma.backgroundJob as any).update = async ({ data }: any) => {
      Object.assign(job, data);
      return { ...job };
    };
    (prisma.candidateProfile as any).findUnique = async () => ({
      id: "cp-1",
      githubSyncCount: 0,
      githubSyncResetAt: null,
      user: {
        id: "u-1",
        isDeleted: false,
        githubId: "1001",
        githubToken: encryptToken("gho_valid"),
      },
      githubRepos: [
        {
          id: "repo-1",
          repoName: "demo-api",
          repoUrl: "https://github.com/octocat/demo-api",
          isSelected: true,
          lastSyncCommitSha: null,
          repoDigest: null,
          digestRubricVersion: null,
        },
      ],
    });
    (prisma.skill as any).findMany = async () => [
      { id: "sk-ts", name: "TypeScript", aliases: ["TS"], category: "Language" },
    ];
    (prisma.gitHubRepo as any).update = async () => ({});

    // Simulate Worker B reclaiming the job right before Worker A's transaction commits:
    // status is STILL PROCESSING, only attemptToken and leaseOwner changed!
    (prisma as any).$transaction = async (cb: (tx: any) => Promise<any>) => {
      if (!hijacked) {
        hijacked = true;
        job.status = "PROCESSING";
        job.leaseOwner = "worker-B";
        job.attemptToken = "token-owned-by-worker-B";
      }
      // Run inside a mini-rollback simulation: only apply mutations if cb resolves!
      let pendingQuota = 0;
      let pendingSkills = 0;
      const result = await cb({
        $queryRaw: async () => [],
        candidateSkill: {
          findMany: async () => [],
          createMany: async ({ data }: any) => {
            pendingSkills += data.length;
            return { count: data.length };
          },
          upsert: async () => {
            pendingSkills += 1;
            return { id: "cs-1" };
          },
          update: async () => {
            pendingSkills += 1;
            return { id: "cs-1" };
          },
          deleteMany: async () => ({ count: 0 }),
          delete: async () => ({}),
        },
        evidence: {
          deleteMany: async () => ({ count: 0 }),
          createMany: async () => ({ count: 1 }),
        },
        application: { findMany: async () => [], update: async () => ({}) },
        candidateProfile: {
          findUniqueOrThrow: async () => ({
            id: "cp-1",
            githubSyncCount: 0,
            githubSyncResetAt: null,
          }),
          update: async () => {
            pendingQuota += 1;
            return {};
          },
        },
        gitHubRepo: { update: async () => ({}) },
        backgroundJob: {
          findUnique: async () => ({ ...job }),
          updateMany: async ({ where, data }: any) => {
            if (!matchesWhere(where)) return { count: 0 };
            Object.assign(job, data);
            return { count: 1 };
          },
          update: async ({ data }: any) => {
            Object.assign(job, data);
            return { ...job };
          },
        },
      });
      quotaWrites += pendingQuota;
      skillWrites += pendingSkills;
      return result;
    };

    await processGithubSyncJob(job.id, {
      workerId: "worker-A",
      sleepFn: async () => {},
      randomFn: () => 0.5,
      enableBackgroundHeartbeat: false,
    } as const);

    assert.equal(quotaWrites, 0, "Stale worker must NOT charge quota after lease reclaim");
    assert.equal(skillWrites, 0, "Stale worker must NOT commit skills after lease reclaim");
    assert.equal(job.status, "PROCESSING", "Stale worker must NOT clobber Worker B's PROCESSING job");
    assert.equal(job.attemptToken, "token-owned-by-worker-B", "Worker B's attemptToken must remain intact");
  });

  it("BVA: recoverStuckGithubSyncJobs respects lease age at 10 min -1s, exact, and +1s", async () => {
    const baseMs = Date.parse("2026-12-16T10:00:00.000Z");
    const jobs: InMemoryJob[] = [
      {
        id: "lease-minus-1s",
        type: "GITHUB_SYNC",
        status: "PROCESSING",
        correlationId: "cp-1",
        payload: {},
        retryCount: 0,
        errorSummary: null,
        leaseOwner: "w1",
        attemptToken: "tok-1",
        heartbeatAt: new Date(baseMs),
        leaseExpiresAt: new Date(baseMs + STUCK_SYNC_TIMEOUT_MS),
        quotaChargedAt: null,
        createdAt: new Date(baseMs),
        updatedAt: new Date(baseMs),
      },
    ];

    (prisma.backgroundJob as any).updateMany = async ({ where, data }: any) => {
      let count = 0;
      for (const j of jobs) {
        if (where.type && j.type !== where.type) continue;
        if (where.status && j.status !== where.status) continue;
        if (where.retryCount?.lt !== undefined && !(j.retryCount < where.retryCount.lt)) continue;
        if (where.retryCount?.gte !== undefined && !(j.retryCount >= where.retryCount.gte)) continue;

        let expired = false;
        if (where.OR) {
          for (const branch of where.OR) {
            if (branch.leaseExpiresAt?.lt && j.leaseExpiresAt && j.leaseExpiresAt < branch.leaseExpiresAt.lt) {
              expired = true;
            }
            if (branch.leaseExpiresAt === null && j.leaseExpiresAt === null && branch.updatedAt?.lt && j.updatedAt < branch.updatedAt.lt) {
              expired = true;
            }
          }
        } else if (where.updatedAt?.lt && j.updatedAt < where.updatedAt.lt) {
          expired = true;
        }
        if (!expired) continue;

        Object.assign(j, {
          ...data,
          retryCount: data.retryCount?.increment ? j.retryCount + data.retryCount.increment : j.retryCount,
        });
        count += 1;
      }
      return { count };
    };

    // 10 min - 1s: still active -> 0 recovered
    const clockMinus1s = new FakeClock(baseMs + STUCK_SYNC_TIMEOUT_MS - 1_000);
    assert.equal(await recoverStuckGithubSyncJobs({ clock: clockMinus1s } as any), 0);
    assert.equal(jobs[0]!.status, "PROCESSING");

    // 10 min exact: still active -> 0 recovered
    const clockExact = new FakeClock(baseMs + STUCK_SYNC_TIMEOUT_MS);
    assert.equal(await recoverStuckGithubSyncJobs({ clock: clockExact } as any), 0);
    assert.equal(jobs[0]!.status, "PROCESSING");

    // 10 min + 1s: expired -> 1 recovered!
    const clockPlus1s = new FakeClock(baseMs + STUCK_SYNC_TIMEOUT_MS + 1_000);
    assert.equal(await recoverStuckGithubSyncJobs({ clock: clockPlus1s } as any), 1);
    assert.notEqual(jobs[0]!.status, "PROCESSING");
  });

  it("BVA: enforces quota 0 remaining (refuses commit & charge) vs 1 remaining (commits & charges to 3/3)", async () => {
    const fakeGh = new FakeGitHub();
    const fakeLlm = new FakeLlm();
    setupHealthyRepoMocks(fakeGh, fakeLlm);

    ghRestore = fakeGh.install().restore;
    llmRestore = fakeLlm.install().restore;

    const clock = new FakeClock("2026-12-16T10:00:00.000Z");
    const futureReset = new Date("2027-01-01T00:00:00.000Z");

    const runWithUsedQuota = async (used: number) => {
      const job: InMemoryJob = {
        id: `job-quota-${used}`,
        type: "GITHUB_SYNC",
        status: "PENDING",
        correlationId: "cp-q",
        payload: {},
        retryCount: 0,
        errorSummary: null,
        leaseOwner: null,
        attemptToken: null,
        leaseExpiresAt: null,
        heartbeatAt: null,
        quotaChargedAt: null,
        createdAt: clock.now(),
        updatedAt: clock.now(),
      };
      let storedSyncCount = used;
      let committedSkills = 0;

      (prisma.backgroundJob as any).updateMany = async ({ data }: any) => {
        Object.assign(job, data);
        return { count: 1 };
      };
      (prisma.backgroundJob as any).findUnique = async () => ({ ...job });
      (prisma.backgroundJob as any).update = async ({ data }: any) => {
        Object.assign(job, data);
        return { ...job };
      };
      (prisma.candidateProfile as any).findUnique = async () => ({
        id: "cp-q",
        githubSyncCount: storedSyncCount,
        githubSyncResetAt: futureReset,
        user: {
          id: "u-q",
          isDeleted: false,
          githubId: "1001",
          githubToken: encryptToken("gho_valid"),
        },
        githubRepos: [
          {
            id: "repo-1",
            repoName: "demo-api",
            repoUrl: "https://github.com/octocat/demo-api",
            isSelected: true,
            lastSyncCommitSha: null,
            repoDigest: null,
            digestRubricVersion: null,
          },
        ],
      });
      (prisma.skill as any).findMany = async () => [
        { id: "sk-ts", name: "TypeScript", aliases: ["TS"], category: "Language" },
      ];
      (prisma.gitHubRepo as any).update = async () => ({});
      (prisma as any).$transaction = async (cb: (tx: any) => Promise<any>) =>
        cb({
          $queryRaw: async () => [],
          candidateSkill: {
            findMany: async () => [],
            createMany: async ({ data }: any) => {
              committedSkills += data.length;
              return { count: data.length };
            },
            upsert: async () => {
              committedSkills += 1;
              return { id: "cs-1" };
            },
            deleteMany: async () => ({ count: 0 }),
            delete: async () => ({}),
            update: async () => ({}),
          },
          evidence: {
            deleteMany: async () => ({ count: 0 }),
            createMany: async () => ({ count: 1 }),
          },
          application: { findMany: async () => [], update: async () => ({}) },
          candidateProfile: {
            findUniqueOrThrow: async () => ({
              id: "cp-q",
              githubSyncCount: storedSyncCount,
              githubSyncResetAt: futureReset,
            }),
            update: async ({ data }: any) => {
              storedSyncCount = data.githubSyncCount;
              return {};
            },
          },
          gitHubRepo: { update: async () => ({}) },
          backgroundJob: {
            findUnique: async () => ({ ...job }),
            updateMany: async ({ data }: any) => {
              Object.assign(job, data);
              return { count: 1 };
            },
            update: async ({ data }: any) => {
              Object.assign(job, data);
              return { ...job };
            },
          },
        });

      await processGithubSyncJob(job.id, {
        clock,
        sleepFn: async () => {},
        randomFn: () => 0.5,
        enableBackgroundHeartbeat: false,
      } as const);

      return { job, storedSyncCount, committedSkills };
    };

    // Quota 0 remaining (used = 3/3) -> must fail, 0 skills committed, count stays 3
    const zeroRemaining = await runWithUsedQuota(3);
    assert.equal(zeroRemaining.job.status, "FAILED", "Job with 0 remaining quota must fail");
    assert.equal(zeroRemaining.committedSkills, 0, "Job with 0 remaining quota must not commit skills");
    assert.equal(zeroRemaining.storedSyncCount, 3);

    // Quota 1 remaining (used = 2/3) -> must succeed, commits skills, count becomes 3
    const oneRemaining = await runWithUsedQuota(2);
    assert.equal(oneRemaining.job.status, "COMPLETED", "Job with 1 remaining quota must succeed");
    assert.equal(oneRemaining.committedSkills, 1);
    assert.equal(oneRemaining.storedSyncCount, 3);
    assert.ok(oneRemaining.job.quotaChargedAt instanceof Date, "quotaChargedAt must be stamped on commit");
  });

  it("pure business rules: isLeaseExpired, resolveOverallSkillScore, and parseGithubRateLimitWait BVA", () => {
    const base = Date.parse("2026-12-16T10:00:00.000Z");
    const expiresAt = new Date(base + STUCK_SYNC_TIMEOUT_MS);
    const updatedAt = new Date(base);

    // Lease age BVA: 10m - 1s, exact, 10m + 1s (with explicit leaseExpiresAt and legacy null)
    assert.equal(isLeaseExpired({ leaseExpiresAt: expiresAt, updatedAt, now: new Date(base + STUCK_SYNC_TIMEOUT_MS - 1_000) }), false);
    assert.equal(isLeaseExpired({ leaseExpiresAt: expiresAt, updatedAt, now: new Date(base + STUCK_SYNC_TIMEOUT_MS) }), false);
    assert.equal(isLeaseExpired({ leaseExpiresAt: expiresAt, updatedAt, now: new Date(base + STUCK_SYNC_TIMEOUT_MS + 1_000) }), true);
    assert.equal(isLeaseExpired({ leaseExpiresAt: null, updatedAt, now: new Date(base + STUCK_SYNC_TIMEOUT_MS - 1_000) }), false);
    assert.equal(isLeaseExpired({ leaseExpiresAt: null, updatedAt, now: new Date(base + STUCK_SYNC_TIMEOUT_MS) }), false);
    assert.equal(isLeaseExpired({ leaseExpiresAt: null, updatedAt, now: new Date(base + STUCK_SYNC_TIMEOUT_MS + 1_000) }), true);

    // Non-GitHub score preservation BVA
    assert.equal(resolveOverallSkillScore(60, [92]), 92);
    assert.equal(resolveOverallSkillScore(88, [70, 75]), 88);
    assert.equal(resolveOverallSkillScore(65, []), 65);
    assert.equal(resolveOverallSkillScore(-5, [Number.NaN]), 0);
    assert.equal(resolveOverallSkillScore(110, [95]), 100);

    // Rate-limit header parsing: 403 x-ratelimit-reset, 403 non-rate-limit, 429 Retry-After
    const nowMs = Date.parse("2026-12-16T10:00:00.000Z");
    const resetEpoch = Math.floor((nowMs + 5_000) / 1_000);
    const rl403 = parseGithubRateLimitWait({
      status: 403,
      headers: new Headers({
        "x-ratelimit-remaining": "0",
        "x-ratelimit-reset": String(resetEpoch),
      }),
      bodyText: "API rate limit exceeded",
      nowMs,
    });
    assert.equal(rl403.isRateLimited, true);
    assert.equal(rl403.waitMs, 5_000);

    const nonRl403 = parseGithubRateLimitWait({
      status: 403,
      headers: new Headers({ "x-ratelimit-remaining": "4999" }),
      bodyText: "Resource not accessible by integration",
      nowMs,
    });
    assert.equal(nonRl403.isRateLimited, false);

    const rl429 = parseGithubRateLimitWait({
      status: 429,
      headers: new Headers({ "retry-after": "3" }),
      bodyText: "Too Many Requests",
      nowMs,
    });
    assert.equal(rl429.isRateLimited, true);
    assert.equal(rl429.waitMs, 3_000);
  });

  it("BVA: handles 0 repos, 0 commits (empty repo 404 branch), and disables digest cache on partial GitHub failure (languages 500)", async () => {
    const fakeGh = new FakeGitHub();
    const fakeLlm = new FakeLlm();
    setupHealthyRepoMocks(fakeGh, fakeLlm);

    ghRestore = fakeGh.install().restore;
    llmRestore = fakeLlm.install().restore;

    const clock = new FakeClock("2026-12-16T10:00:00.000Z");

    // Case 1: 0 selected repos -> FAILED, 0 quota charged, 0 external calls
    const job0Repos: InMemoryJob = {
      id: "job-0-repos",
      type: "GITHUB_SYNC",
      status: "PENDING",
      correlationId: "cp-empty",
      payload: {},
      retryCount: 0,
      errorSummary: null,
      leaseOwner: null,
      attemptToken: null,
      leaseExpiresAt: null,
      heartbeatAt: null,
      quotaChargedAt: null,
      createdAt: clock.now(),
      updatedAt: clock.now(),
    };
    (prisma.backgroundJob as any).updateMany = async ({ data }: any) => {
      Object.assign(job0Repos, data);
      return { count: 1 };
    };
    (prisma.backgroundJob as any).findUnique = async () => ({ ...job0Repos });
    (prisma.candidateProfile as any).findUnique = async () => ({
      id: "cp-empty",
      githubSyncCount: 0,
      githubSyncResetAt: null,
      user: { id: "u-e", isDeleted: false, githubId: "1001", githubToken: encryptToken("gho_ok") },
      githubRepos: [],
    });

    await processGithubSyncJob(job0Repos.id, {
      clock,
      sleepFn: async () => {},
      enableBackgroundHeartbeat: false,
    });
    assert.equal(job0Repos.status, "FAILED");
    assert.equal(fakeGh.requests.length, 0);

    // Case 2: 0 commits (empty repo returns 404 on default branch) -> completes cleanly with warning, no crash, no cached digest
    fakeGh.setRoute("/repos/octocat/demo-api/branches/main", {
      mode: "httpError",
      status: 404,
      body: { message: "Branch not found" },
    });
    const job0Commits: InMemoryJob = { ...job0Repos, id: "job-0-commits", status: "PENDING" };
    const repoCheckpoints: any[] = [];
    let externalCallDuringTx = false;
    let inTx = false;

    const trackingFetch: typeof fetch = async (...args) => {
      if (inTx) externalCallDuringTx = true;
      return globalThis.fetch(...args);
    };

    (prisma.backgroundJob as any).updateMany = async ({ data }: any) => {
      Object.assign(job0Commits, data);
      return { count: 1 };
    };
    (prisma.backgroundJob as any).findUnique = async () => ({ ...job0Commits });
    (prisma.candidateProfile as any).findUnique = async () => ({
      id: "cp-empty",
      githubSyncCount: 0,
      githubSyncResetAt: null,
      user: { id: "u-e", isDeleted: false, githubId: "1001", githubToken: encryptToken("gho_ok") },
      githubRepos: [
        {
          id: "repo-empty",
          repoName: "demo-api",
          repoUrl: "https://github.com/octocat/demo-api",
          isSelected: true,
          lastSyncCommitSha: null,
          repoDigest: null,
          digestRubricVersion: null,
        },
      ],
    });
    (prisma.skill as any).findMany = async () => [
      { id: "sk-ts", name: "TypeScript", aliases: ["TS"], category: "Language" },
    ];
    (prisma as any).$transaction = async (cb: (tx: any) => Promise<any>) => {
      inTx = true;
      try {
        return await cb({
          $queryRaw: async () => [],
          candidateSkill: { findMany: async () => [], createMany: async () => ({ count: 0 }), deleteMany: async () => ({ count: 0 }) },
          evidence: { deleteMany: async () => ({ count: 0 }), createMany: async () => ({ count: 0 }) },
          application: { findMany: async () => [] },
          candidateProfile: {
            findUniqueOrThrow: async () => ({ id: "cp-empty", githubSyncCount: 0, githubSyncResetAt: null }),
            update: async () => ({}),
          },
          gitHubRepo: {
            update: async (args: any) => {
              repoCheckpoints.push(args);
              return {};
            },
          },
          backgroundJob: {
            findUnique: async () => ({ ...job0Commits }),
            updateMany: async ({ data }: any) => {
              Object.assign(job0Commits, data);
              return { count: 1 };
            },
          },
        });
      } finally {
        inTx = false;
      }
    };

    await processGithubSyncJob(job0Commits.id, {
      clock,
      fetchFn: trackingFetch,
      sleepFn: async () => {},
      enableBackgroundHeartbeat: false,
    });
    assert.equal(job0Commits.status, "COMPLETED");
    assert.equal(repoCheckpoints.length, 0, "Empty repo with no HEAD SHA must not cache digest");
    assert.equal(externalCallDuringTx, false, "Zero network calls may run inside transaction");

    // Case 3: Partial GitHub failure (/languages returns 500) -> completes skills, but NEVER caches repoDigest!
    setupHealthyRepoMocks(fakeGh, fakeLlm);
    fakeGh.setRoute("/repos/octocat/demo-api/languages", {
      mode: "httpError",
      status: 500,
      body: { message: "languages outage" },
    });
    const jobPartialFail: InMemoryJob = { ...job0Repos, id: "job-partial-500", status: "PENDING" };
    (prisma.backgroundJob as any).updateMany = async ({ data }: any) => {
      Object.assign(jobPartialFail, data);
      return { count: 1 };
    };
    (prisma.backgroundJob as any).findUnique = async () => ({ ...jobPartialFail });
    (prisma as any).$transaction = async (cb: (tx: any) => Promise<any>) =>
      cb({
        $queryRaw: async () => [],
        candidateSkill: { findMany: async () => [], createMany: async () => ({ count: 1 }), deleteMany: async () => ({ count: 0 }) },
        evidence: { deleteMany: async () => ({ count: 0 }), createMany: async () => ({ count: 1 }) },
        application: { findMany: async () => [] },
        candidateProfile: {
          findUniqueOrThrow: async () => ({ id: "cp-empty", githubSyncCount: 0, githubSyncResetAt: null }),
          update: async () => ({}),
        },
        gitHubRepo: {
          update: async (args: any) => {
            repoCheckpoints.push(args);
            return {};
          },
        },
        backgroundJob: {
          findUnique: async () => ({ ...jobPartialFail }),
          updateMany: async ({ data }: any) => {
            Object.assign(jobPartialFail, data);
            return { count: 1 };
          },
        },
      });

    await processGithubSyncJob(jobPartialFail.id, {
      clock,
      sleepFn: async () => {},
      randomFn: () => 0.5,
      enableBackgroundHeartbeat: false,
    });
    assert.equal(jobPartialFail.status, "COMPLETED");
    assert.equal(repoCheckpoints.length, 0, "Digest built with a failed /languages GitHub response must NOT be cached");
  });

  it("claimGithubSyncJob enforces retryCount < maxJobRetries when reclaiming expired PROCESSING leases", async () => {
    let capturedWhere: any = null;
    (prisma.backgroundJob as any).updateMany = async ({ where }: any) => {
      capturedWhere = where;
      return { count: 0 };
    };

    const claim = await claimGithubSyncJob("job-poison", {
      config: { maxJobRetries: 3 },
    });
    assert.equal(claim, null);
    const processingBranch = capturedWhere?.OR?.find((b: any) => b.status === "PROCESSING");
    assert.deepEqual(processingBranch?.retryCount, { lt: 3 });
  });

  it("handles branch names with slashes, skips 404 repos with warnings, reads Link totalRepoCommits, and warns on truncated trees", async () => {
    const fakeGh = new FakeGitHub();
    const fakeLlm = new FakeLlm();
    setupHealthyRepoMocks(fakeGh, fakeLlm);

    // Repo 1: slash in default branch ("release/v1"), truncated tree, and Link header with last page 142
    fakeGh.setRoute("/repos/octocat/demo-api", {
      mode: "ok",
      status: 200,
      body: {
        id: 5001,
        name: "demo-api",
        full_name: "octocat/demo-api",
        html_url: "https://github.com/octocat/demo-api",
        fork: false,
        private: false,
        default_branch: "release/v1",
        stargazers_count: 5,
        owner: { login: "octocat", id: 1001 },
        pushed_at: "2026-12-01T00:00:00.000Z",
      },
    });
    fakeGh.setRoute("/repos/octocat/demo-api/branches/release/v1", {
      mode: "ok",
      status: 200,
      body: { commit: { sha: "sha_slash_001" } },
    });
    fakeGh.setRoute("/repos/octocat/demo-api/git/trees/sha_slash_001", {
      mode: "ok",
      status: 200,
      body: {
        truncated: true,
        tree: [{ path: "src/index.ts", type: "blob", size: SAMPLE_TS_SOURCE.length }],
      },
    });

    // Repo 2: deleted/renamed -> 404
    fakeGh.setRoute("/repos/octocat/gone-repo", {
      mode: "httpError",
      status: 404,
      body: { message: "Not Found" },
    });

    ghRestore = fakeGh.install().restore;
    llmRestore = fakeLlm.install().restore;

    const baseFetch = globalThis.fetch;
    const customFetch: typeof fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes("/repos/octocat/demo-api/commits?") && !url.includes("author=")) {
        return new Response(
          JSON.stringify([{ sha: "c1", parents: [{ sha: "c0" }], commit: { author: { date: "2026-12-01T00:00:00Z" } } }]),
          {
            status: 200,
            headers: {
              "Content-Type": "application/json",
              link: '<https://api.github.com/repos/octocat/demo-api/commits?per_page=1&page=142>; rel="last"',
            },
          },
        );
      }
      return baseFetch(input, init);
    };

    const clock = new FakeClock(new Date("2026-12-16T00:00:00Z"));
    const repoCheckpoints: any[] = [];
    const job: InMemoryJob = {
      id: "job-multi-edge",
      type: "GITHUB_SYNC",
      status: "PENDING",
      correlationId: "cp-edge",
      payload: {},
      retryCount: 0,
      errorSummary: null,
      leaseOwner: null,
      attemptToken: null,
      leaseExpiresAt: null,
      heartbeatAt: null,
      quotaChargedAt: null,
      createdAt: clock.now(),
      updatedAt: clock.now(),
    };

    (prisma.backgroundJob as any).updateMany = async ({ data }: any) => {
      Object.assign(job, data);
      return { count: 1 };
    };
    (prisma.backgroundJob as any).findUnique = async () => ({ ...job });
    (prisma.candidateProfile as any).findUnique = async () => ({
      id: "cp-edge",
      githubSyncCount: 0,
      githubSyncResetAt: null,
      user: { id: "u-edge", isDeleted: false, githubId: "1001", githubToken: encryptToken("gho_ok") },
      githubRepos: [
        {
          id: "repo-gone",
          repoName: "gone-repo",
          repoUrl: "https://github.com/octocat/gone-repo",
          isSelected: true,
          lastSyncCommitSha: null,
          repoDigest: null,
          digestRubricVersion: null,
        },
        {
          id: "repo-slash",
          repoName: "demo-api",
          repoUrl: "https://github.com/octocat/demo-api",
          isSelected: true,
          lastSyncCommitSha: null,
          repoDigest: null,
          digestRubricVersion: null,
        },
      ],
    });
    (prisma.skill as any).findMany = async () => [
      { id: "sk-ts", name: "TypeScript", aliases: ["TS"], category: "Language" },
    ];
    (prisma as any).$transaction = async (cb: (tx: any) => Promise<any>) =>
      cb({
        $queryRaw: async () => [],
        candidateSkill: { findMany: async () => [], createMany: async () => ({ count: 1 }), deleteMany: async () => ({ count: 0 }) },
        evidence: { deleteMany: async () => ({ count: 0 }), createMany: async () => ({ count: 1 }) },
        application: { findMany: async () => [] },
        candidateProfile: {
          findUniqueOrThrow: async () => ({ id: "cp-edge", githubSyncCount: 0, githubSyncResetAt: null }),
          update: async () => ({}),
        },
        gitHubRepo: {
          update: async (args: any) => {
            repoCheckpoints.push(args);
            return {};
          },
        },
        backgroundJob: {
          findUnique: async () => ({ ...job }),
          updateMany: async ({ data }: any) => {
            Object.assign(job, data);
            return { count: 1 };
          },
        },
      });

    await processGithubSyncJob(job.id, {
      clock,
      fetchFn: customFetch,
      sleepFn: async () => {},
      randomFn: () => 0.5,
      enableBackgroundHeartbeat: false,
    });

    assert.equal(job.status, "COMPLETED");
    assert.equal(repoCheckpoints.length, 1);
    assert.equal(repoCheckpoints[0].data.repoDigest.gitMetrics.totalRepoCommits, 142);
    const warnings = (job.payload as any)?.summary?.warnings as string[];
    assert.ok(warnings.some((w) => w.includes("gone-repo")));
    assert.ok(warnings.some((w) => w.includes("truncated")));

    // When ONLY selected repo is 404 -> fails with repo name (non-retryable)
    const jobAllGone: InMemoryJob = { ...job, id: "job-all-gone", status: "PENDING", payload: {} };
    (prisma.backgroundJob as any).updateMany = async ({ data }: any) => {
      Object.assign(jobAllGone, data);
      return { count: 1 };
    };
    (prisma.backgroundJob as any).findUnique = async () => ({ ...jobAllGone });
    (prisma.candidateProfile as any).findUnique = async () => ({
      id: "cp-edge",
      githubSyncCount: 0,
      githubSyncResetAt: null,
      user: { id: "u-edge", isDeleted: false, githubId: "1001", githubToken: encryptToken("gho_ok") },
      githubRepos: [
        {
          id: "repo-gone",
          repoName: "gone-repo",
          repoUrl: "https://github.com/octocat/gone-repo",
          isSelected: true,
          lastSyncCommitSha: null,
          repoDigest: null,
          digestRubricVersion: null,
        },
      ],
    });

    await processGithubSyncJob(jobAllGone.id, {
      clock,
      fetchFn: customFetch,
      sleepFn: async () => {},
      enableBackgroundHeartbeat: false,
    });
    assert.equal(jobAllGone.status, "FAILED");
    assert.ok(jobAllGone.errorSummary?.includes("gone-repo"));
  });
});

describe("github.worker idle sleep and wake-on-enqueue", () => {
  const origBgFindMany = prisma.backgroundJob.findMany;
  const origBgUpdateMany = prisma.backgroundJob.updateMany;

  afterEach(() => {
    stopGithubSyncWorker();
    (prisma.backgroundJob as any).findMany = origBgFindMany;
    (prisma.backgroundJob as any).updateMany = origBgUpdateMany;
  });

  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  it("stops polling immediately when idle, wakes on enqueue, and returns to idle", async () => {
    let findManyCalls = 0;
    let updateManyCalls = 0;
    (prisma.backgroundJob as any).findMany = async () => {
      findManyCalls += 1;
      return [];
    };
    (prisma.backgroundJob as any).updateMany = async () => {
      updateManyCalls += 1;
      return { count: 0 };
    };

    startGithubSyncWorker({ config: { pollIntervalMs: 25 } });
    await wait(90);
    assert.equal(findManyCalls, 1);
    assert.equal(updateManyCalls, 0);

    enqueueGithubSyncJob("j-wake", { config: { pollIntervalMs: 25 } });
    await wait(120);
    assert.equal(findManyCalls, 2);
  });

  it("keeps polling while PROCESSING jobs exist and stops once cleared", async () => {
    let findManyCalls = 0;
    let updateManyCalls = 0;
    (prisma.backgroundJob as any).findMany = async () => {
      findManyCalls += 1;
      return findManyCalls <= 2 ? [{ id: "j-proc", status: "PROCESSING" }] : [];
    };
    (prisma.backgroundJob as any).updateMany = async () => {
      updateManyCalls += 1;
      return { count: 0 };
    };

    startGithubSyncWorker({ config: { pollIntervalMs: 20 } });
    await wait(130);
    assert.equal(findManyCalls, 3);
    assert.equal(updateManyCalls, 4);
  });
});
