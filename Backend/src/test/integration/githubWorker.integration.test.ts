import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import config from "../../app/config";
import { encryptToken } from "../../app/lib/tokenCrypto";
import { STUCK_SYNC_TIMEOUT_MS } from "../../app/module/github/github.evidence";
import {
  processGithubSyncJob,
  recoverStuckGithubSyncJobs,
} from "../../app/module/github/github.worker";
import { FakeClock, FakeGitHub, FakeLlm } from "../fakes";
import {
  seedCandidate,
  seedSkill,
  startTestServer,
  type TestServerHandle,
} from "./testHarness";

const SAMPLE_TS_SOURCE = [
  "export interface LedgerEntry { id: string; delta: number; }",
  "export async function applyLedger(entries: LedgerEntry[]): Promise<number> {",
  "  let balance = 0;",
  "  for (const entry of entries) {",
  "    if (!Number.isFinite(entry.delta)) throw new Error('Bad delta');",
  "    balance += entry.delta;",
  "  }",
  "  return balance;",
  "}",
].join("\n");

const VALID_EXTRACTION = {
  repoSummary: "Candidate implemented a deterministic TypeScript ledger module.",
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
        qualitySummary: "Typed modular code.",
        architecturalThinking: "Clean single-purpose helpers.",
        logicalDepth: "Handles non-finite values defensively.",
        creativityHighlights: "Clear deterministic loop.",
        demonstratedConcepts: ["Interfaces", "Async/Await"],
        limitations: ["Add property tests"],
      },
      evidences: [
        {
          hunkId: "HUNK_01",
          startLine: 1,
          endLine: 9,
          title: "Ledger balance reducer",
          reasoning: "Candidate authored typed ledger logic in src/index.ts.",
        },
      ],
    },
  ],
};

function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

describe("Finding 10: GitHub Worker Postgres Integration, BVA, Kill-Mid-Job Fencing & 20-Job Stress", () => {
  let srv: TestServerHandle;
  let fakeGh: FakeGitHub;
  let fakeLlm: FakeLlm;
  let ghHandle: { restore: () => void };
  let llmHandle: { restore: () => void };

  const savedConfig = {
    gemini_api_key: config.gemini_api_key,
    gemini_api_key_fallback: config.gemini_api_key_fallback,
    groq_api_key: config.groq_api_key,
    groq_api_key_fallback: config.groq_api_key_fallback,
    openrouter_api_key: config.openrouter_api_key,
    openrouter_api_key_fallback: config.openrouter_api_key_fallback,
  };

  before(async () => {
    srv = await startTestServer();
    fakeGh = new FakeGitHub();
    fakeLlm = new FakeLlm();
    ghHandle = fakeGh.install();
    llmHandle = fakeLlm.install();
  });

  beforeEach(async () => {
    await srv.resetState();
    fakeGh.reset();
    fakeLlm.reset();
    config.gemini_api_key = "test-gemini-key";
    config.gemini_api_key_fallback = "";
    config.groq_api_key = "test-groq-key";
    config.groq_api_key_fallback = "";
    config.openrouter_api_key = "test-openrouter-key";
    config.openrouter_api_key_fallback = "";
  });

  after(async () => {
    ghHandle.restore();
    llmHandle.restore();
    Object.assign(config, savedConfig);
    await srv.close();
  });

  const configureHealthyGithubRepo = (owner: string, repo: string, githubNumericId = 1001) => {
    fakeGh.setDefaultUser({ id: githubNumericId, login: owner, name: owner });
    fakeGh.setRoute(`/repos/${owner}/${repo}`, {
      mode: "ok",
      status: 200,
      body: {
        id: 8000 + githubNumericId,
        name: repo,
        full_name: `${owner}/${repo}`,
        html_url: `https://github.com/${owner}/${repo}`,
        description: "Test repo",
        language: "TypeScript",
        stargazers_count: 10,
        forks_count: 0,
        fork: false,
        private: false,
        default_branch: "main",
        owner: { login: owner, id: githubNumericId },
        updated_at: "2026-12-01T00:00:00.000Z",
        pushed_at: "2026-12-01T00:00:00.000Z",
      },
    });
    fakeGh.setRoute(`/repos/${owner}/${repo}/branches/main`, {
      mode: "ok",
      status: 200,
      body: { commit: { sha: `head_${repo}` } },
    });
    fakeGh.setRoute(`/repos/${owner}/${repo}/contributors`, {
      mode: "ok",
      status: 200,
      body: [{ id: githubNumericId, login: owner, type: "User" }],
    });
    fakeGh.setRoute(`/repos/${owner}/${repo}/languages`, {
      mode: "ok",
      status: 200,
      body: { TypeScript: 5000 },
    });
    fakeGh.setRoute(`/repos/${owner}/${repo}/contents/src/index.ts`, {
      mode: "ok",
      status: 200,
      body: {
        type: "file",
        encoding: "base64",
        content: Buffer.from(SAMPLE_TS_SOURCE, "utf8").toString("base64"),
      },
    });
    fakeLlm.setStructuredResponse(VALID_EXTRACTION);
  };

  it("BVA (Postgres): lease age at 10 min -1s, exact, and +1s governs recoverStuckGithubSyncJobs", async () => {
    const baseMs = Date.parse("2026-12-16T10:00:00.000Z");
    const candidate = await seedCandidate({
      githubId: "1001",
      githubToken: encryptToken("gho_valid"),
    });

    const job = await srv.prisma.backgroundJob.create({
      data: {
        type: "GITHUB_SYNC",
        status: "PROCESSING",
        correlationId: candidate.profile.id,
        leaseOwner: "worker-crashed",
        attemptToken: "tok-crashed",
        heartbeatAt: new Date(baseMs),
        leaseExpiresAt: new Date(baseMs + STUCK_SYNC_TIMEOUT_MS),
      },
    });

    // 10 min - 1s: still active
    assert.equal(
      await recoverStuckGithubSyncJobs({
        clock: new FakeClock(baseMs + STUCK_SYNC_TIMEOUT_MS - 1_000),
      }),
      0,
    );
    assert.equal((await srv.prisma.backgroundJob.findUniqueOrThrow({ where: { id: job.id } })).status, "PROCESSING");

    // 10 min exact: still active
    assert.equal(
      await recoverStuckGithubSyncJobs({
        clock: new FakeClock(baseMs + STUCK_SYNC_TIMEOUT_MS),
      }),
      0,
    );
    assert.equal((await srv.prisma.backgroundJob.findUniqueOrThrow({ where: { id: job.id } })).status, "PROCESSING");

    // 10 min + 1s: expired and recovered to PENDING with cleared lease
    assert.equal(
      await recoverStuckGithubSyncJobs({
        clock: new FakeClock(baseMs + STUCK_SYNC_TIMEOUT_MS + 1_000),
      }),
      1,
    );
    const afterRecover = await srv.prisma.backgroundJob.findUniqueOrThrow({ where: { id: job.id } });
    assert.equal(afterRecover.status, "PENDING");
    assert.equal(afterRecover.attemptToken, null);
    assert.equal(afterRecover.leaseOwner, null);
    assert.equal(afterRecover.retryCount, 1);
  });

  it("BVA (Postgres): preserves higher non-GitHub ASSESSMENT_RESULT score and respects quota 0 vs 1 remaining", async () => {
    const clock = new FakeClock("2026-12-16T10:00:00.000Z");
    const skill = await seedSkill("TypeScript");
    const candidate = await seedCandidate({
      githubId: "1001",
      githubToken: encryptToken("gho_valid"),
    });
    configureHealthyGithubRepo("octocat", "ledger-app", 1001);

    await srv.prisma.gitHubRepo.create({
      data: {
        candidateId: candidate.profile.id,
        repoName: "ledger-app",
        repoUrl: "https://github.com/octocat/ledger-app",
        isSelected: true,
        languages: {},
        dependencies: {},
        stargazers: 10,
        lastCommitAt: clock.now(),
      },
    });

    // Pre-existing higher ASSESSMENT_RESULT score (94)
    const existingCs = await srv.prisma.candidateSkill.create({
      data: {
        candidateId: candidate.profile.id,
        skillId: skill.id,
        overallScore: 94,
      },
    });
    await srv.prisma.evidence.create({
      data: {
        candidateSkillId: existingCs.id,
        type: "ASSESSMENT_RESULT",
        sourceUrl: "https://talentgraph.local/assessments/1",
        description: "Passed timed TypeScript assessment",
        extractedScore: 94,
        metadata: { attemptId: "att-1" },
      },
    });

    // Quota 1 remaining (used = 2/3)
    const futureReset = new Date("2027-01-01T00:00:00.000Z");
    await srv.prisma.candidateProfile.update({
      where: { id: candidate.profile.id },
      data: { githubSyncCount: 2, githubSyncResetAt: futureReset },
    });

    const job1 = await srv.prisma.backgroundJob.create({
      data: {
        type: "GITHUB_SYNC",
        status: "PENDING",
        correlationId: candidate.profile.id,
      },
    });

    await processGithubSyncJob(job1.id, {
      clock,
      sleepFn: async () => {},
      randomFn: () => 0.5,
      enableBackgroundHeartbeat: false,
    });

    const doneJob1 = await srv.prisma.backgroundJob.findUniqueOrThrow({ where: { id: job1.id } });
    assert.equal(doneJob1.status, "COMPLETED");
    assert.ok(doneJob1.quotaChargedAt !== null);

    const updatedProfile = await srv.prisma.candidateProfile.findUniqueOrThrow({
      where: { id: candidate.profile.id },
    });
    assert.equal(updatedProfile.githubSyncCount, 3);

    // Higher non-GitHub score (94) MUST be preserved!
    const updatedSkill = await srv.prisma.candidateSkill.findUniqueOrThrow({
      where: {
        candidateId_skillId: {
          candidateId: candidate.profile.id,
          skillId: skill.id,
        },
      },
      include: { evidence: true },
    });
    assert.equal(updatedSkill.overallScore, 94);
    assert.ok(updatedSkill.evidence.some((e) => e.type === "GITHUB_REPO"));
    assert.ok(updatedSkill.evidence.some((e) => e.type === "ASSESSMENT_RESULT"));

    // Quota 0 remaining (used = 3/3) -> next job fails without committing or mutating quota
    const job2 = await srv.prisma.backgroundJob.create({
      data: {
        type: "GITHUB_SYNC",
        status: "PENDING",
        correlationId: candidate.profile.id,
      },
    });

    await processGithubSyncJob(job2.id, {
      clock,
      sleepFn: async () => {},
      randomFn: () => 0.5,
      enableBackgroundHeartbeat: false,
    });

    const failedJob2 = await srv.prisma.backgroundJob.findUniqueOrThrow({ where: { id: job2.id } });
    assert.equal(failedJob2.status, "FAILED");
    assert.equal(failedJob2.quotaChargedAt, null);
    assert.equal(
      (await srv.prisma.candidateProfile.findUniqueOrThrow({ where: { id: candidate.profile.id } })).githubSyncCount,
      3,
    );
  });

  it("STRESS (Postgres): kill worker mid-job and run duplicates -> exactly ONE commit and ONE quota charge", async () => {
    const clock = new FakeClock("2026-12-16T10:00:00.000Z");
    await seedSkill("TypeScript");
    const candidate = await seedCandidate({
      githubId: "1001",
      githubToken: encryptToken("gho_valid"),
    });
    configureHealthyGithubRepo("octocat", "stress-fencing", 1001);

    await srv.prisma.gitHubRepo.create({
      data: {
        candidateId: candidate.profile.id,
        repoName: "stress-fencing",
        repoUrl: "https://github.com/octocat/stress-fencing",
        isSelected: true,
        languages: {},
        dependencies: {},
        stargazers: 10,
        lastCommitAt: clock.now(),
      },
    });

    const job = await srv.prisma.backgroundJob.create({
      data: {
        type: "GITHUB_SYNC",
        status: "PENDING",
        correlationId: candidate.profile.id,
      },
    });

    let releaseZombieWorker!: () => void;
    const zombiePausedGate = new Promise<void>((resolve) => {
      releaseZombieWorker = resolve;
    });
    let zombieReachedCommit!: () => void;
    const zombieAtCommitPromise = new Promise<void>((resolve) => {
      zombieReachedCommit = resolve;
    });

    // Worker 1 starts, fetches + analyzes, then freezes right before commit (simulating hang/kill past lease expiry)
    const worker1Promise = processGithubSyncJob(job.id, {
      workerId: "worker-zombie-1",
      clock,
      sleepFn: async () => {},
      randomFn: () => 0.5,
      enableBackgroundHeartbeat: false,
      onPhaseTransition: async (phase) => {
        if (phase === "committing") {
          zombieReachedCommit();
          await zombiePausedGate;
        }
      },
    });

    await zombieAtCommitPromise;

    // Advance clock past 10 min + 1s lease expiry while Worker 1 is stalled
    clock.advance(STUCK_SYNC_TIMEOUT_MS + 1_000);

    // 4 duplicate workers race concurrently to reclaim and run the same job!
    await Promise.all([
      processGithubSyncJob(job.id, {
        workerId: "worker-dup-2",
        clock,
        sleepFn: async () => {},
        randomFn: () => 0.5,
        enableBackgroundHeartbeat: false,
      }),
      processGithubSyncJob(job.id, {
        workerId: "worker-dup-3",
        clock,
        sleepFn: async () => {},
        randomFn: () => 0.5,
        enableBackgroundHeartbeat: false,
      }),
      processGithubSyncJob(job.id, {
        workerId: "worker-dup-4",
        clock,
        sleepFn: async () => {},
        randomFn: () => 0.5,
        enableBackgroundHeartbeat: false,
      }),
      processGithubSyncJob(job.id, {
        workerId: "worker-dup-5",
        clock,
        sleepFn: async () => {},
        randomFn: () => 0.5,
        enableBackgroundHeartbeat: false,
      }),
    ]);

    // Now wake up zombie Worker 1 so it attempts to commit with its stale attemptToken!
    releaseZombieWorker();
    await worker1Promise;

    // Also run one more duplicate after COMPLETED
    await processGithubSyncJob(job.id, {
      workerId: "worker-dup-6",
      clock,
      sleepFn: async () => {},
      randomFn: () => 0.5,
      enableBackgroundHeartbeat: false,
    });

    const finalJob = await srv.prisma.backgroundJob.findUniqueOrThrow({ where: { id: job.id } });
    assert.equal(finalJob.status, "COMPLETED");
    assert.ok(finalJob.quotaChargedAt !== null);

    const finalProfile = await srv.prisma.candidateProfile.findUniqueOrThrow({
      where: { id: candidate.profile.id },
    });
    assert.equal(finalProfile.githubSyncCount, 1, "Monthly quota must be charged exactly ONCE");

    const skills = await srv.prisma.candidateSkill.findMany({
      where: { candidateId: candidate.profile.id },
      include: { evidence: true },
    });
    assert.equal(skills.length, 1);
    assert.equal(skills[0]!.evidence.length, 1, "Evidence must be committed once with zero duplicates");
  });

  it("STRESS (Postgres): 20 jobs with 30% provider failures finish with 0 stuck jobs and 0 zero-skill results", async () => {
    const clock = new FakeClock("2026-12-16T10:00:00.000Z");
    await seedSkill("TypeScript");

    const jobIds: string[] = [];
    const candidateIds: string[] = [];

    for (let i = 0; i < 20; i += 1) {
      const ghId = 2000 + i;
      const login = `dev${i}`;
      const repoName = `project-${i}`;
      const cand = await seedCandidate({
        name: `Candidate ${i}`,
        githubId: String(ghId),
        githubToken: encryptToken(`gho_token_${i}`),
      });
      candidateIds.push(cand.profile.id);

      await srv.prisma.gitHubRepo.create({
        data: {
          candidateId: cand.profile.id,
          repoName,
          repoUrl: `https://github.com/${login}/${repoName}`,
          isSelected: true,
          languages: {},
          dependencies: {},
          stargazers: i + 1,
          lastCommitAt: clock.now(),
        },
      });

      const job = await srv.prisma.backgroundJob.create({
        data: {
          type: "GITHUB_SYNC",
          status: "PENDING",
          correlationId: cand.profile.id,
        },
      });
      jobIds.push(job.id);
    }

    // Deterministic 30% provider failure injector across BOTH GitHub API and LLM endpoints
    const faultRng = createSeededRandom(20261216);
    const workerRng = createSeededRandom(424242);
    let injectedFailures = 0;
    let totalExternalRequests = 0;

    const flakyFetch: typeof fetch = async (input, init) => {
      totalExternalRequests += 1;
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      const parsed = new URL(url);

      // Inject 30% failures on external calls (GitHub + LLM)
      if (faultRng() < 0.30) {
        injectedFailures += 1;
        const r = faultRng();
        if (parsed.hostname === "api.github.com") {
          if (r < 0.4) {
            return new Response(JSON.stringify({ message: "rate limited" }), {
              status: 429,
              headers: { "retry-after": "0" },
            });
          }
          if (r < 0.7) {
            return new Response(JSON.stringify({ message: "Bad Gateway" }), { status: 502 });
          }
          return new Response(JSON.stringify({ message: "Service Unavailable" }), { status: 503 });
        }

        // LLM provider failures: 503, 429, empty, truncated, or non-JSON
        if (r < 0.35) return new Response("503 overloaded", { status: 503 });
        if (r < 0.65) return new Response("429 quota", { status: 429 });
        const badPayload = r < 0.78 ? "" : r < 0.9 ? '{"repoSummary":"cut' : "Not JSON at all";
        if (parsed.hostname === "generativelanguage.googleapis.com") {
          return new Response(
            JSON.stringify({ candidates: [{ content: { parts: [{ text: badPayload }] } }] }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response(
          JSON.stringify({ choices: [{ message: { content: badPayload } }] }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      // Healthy responses
      if (parsed.hostname === "api.github.com") {
        const auth = new Headers(init?.headers).get("authorization") ?? "";
        const idxMatch = auth.match(/gho_token_(\d+)/);
        const idx = idxMatch ? Number(idxMatch[1]) : 0;
        const ghId = 2000 + idx;
        const login = `dev${idx}`;
        const repoName = `project-${idx}`;

        if (parsed.pathname === "/user") {
          return new Response(JSON.stringify({ id: ghId, login, name: login }), { status: 200 });
        }
        if (parsed.pathname === `/repos/${login}/${repoName}`) {
          return new Response(
            JSON.stringify({
              name: repoName,
              private: false,
              fork: false,
              default_branch: "main",
              stargazers_count: idx + 1,
              pushed_at: "2026-12-01T00:00:00.000Z",
              owner: { login, id: ghId },
            }),
            { status: 200 },
          );
        }
        if (parsed.pathname === `/repos/${login}/${repoName}/branches/main`) {
          return new Response(JSON.stringify({ commit: { sha: `sha_${idx}` } }), { status: 200 });
        }
        if (parsed.pathname === `/repos/${login}/${repoName}/commits`) {
          return new Response(
            JSON.stringify([
              {
                sha: `sha_${idx}`,
                parents: [],
                commit: { message: "feat: ledger", author: { date: "2026-12-01T00:00:00.000Z" } },
              },
            ]),
            { status: 200 },
          );
        }
        if (parsed.pathname === `/repos/${login}/${repoName}/contributors`) {
          return new Response(
            JSON.stringify([{ id: ghId, login, type: "User" }]),
            { status: 200 },
          );
        }
        if (parsed.pathname === `/repos/${login}/${repoName}/languages`) {
          return new Response(JSON.stringify({ TypeScript: 4000 }), { status: 200 });
        }
        if (parsed.pathname.startsWith(`/repos/${login}/${repoName}/git/trees/`)) {
          return new Response(
            JSON.stringify({
              truncated: false,
              tree: [{ path: "src/index.ts", type: "blob", size: 300 }],
            }),
            { status: 200 },
          );
        }
        if (parsed.pathname === `/repos/${login}/${repoName}/contents/src/index.ts`) {
          return new Response(
            JSON.stringify({
              type: "file",
              encoding: "base64",
              content: Buffer.from(SAMPLE_TS_SOURCE, "utf8").toString("base64"),
            }),
            { status: 200 },
          );
        }
        return new Response(JSON.stringify({ message: `Unexpected path ${parsed.pathname}` }), {
          status: 404,
        });
      }

      // Healthy LLM response
      const text = JSON.stringify(VALID_EXTRACTION);
      if (parsed.hostname === "generativelanguage.googleapis.com") {
        return new Response(
          JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(
        JSON.stringify({ choices: [{ message: { content: text } }] }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    };

    // Drain all 20 jobs (with worker retries if any single attempt exhausts retries)
    for (let round = 0; round < 5; round += 1) {
      const pending = await srv.prisma.backgroundJob.findMany({
        where: { id: { in: jobIds }, status: "PENDING" },
        select: { id: true },
      });
      if (pending.length === 0) break;

      await Promise.all(
        pending.map((j, idx) =>
          processGithubSyncJob(j.id, {
            workerId: `stress-worker-${round}-${idx}`,
            clock,
            fetchFn: flakyFetch,
            sleepFn: async () => {},
            randomFn: workerRng,
            enableBackgroundHeartbeat: false,
            config: { maxJobRetries: 5, githubMaxRetries: 4 },
          }),
        ),
      );
    }

    assert.ok(
      injectedFailures > 20,
      `Expected substantial 30% fault injection (got ${injectedFailures}/${totalExternalRequests})`,
    );

    const allJobs = await srv.prisma.backgroundJob.findMany({
      where: { id: { in: jobIds } },
    });
    const stuckCount = allJobs.filter((j) => j.status === "PROCESSING").length;
    const failedCount = allJobs.filter((j) => j.status === "FAILED").length;
    const completedCount = allJobs.filter((j) => j.status === "COMPLETED").length;

    assert.equal(stuckCount, 0, "Must have 0 stuck PROCESSING jobs");
    assert.equal(failedCount, 0, `Expected 0 FAILED jobs, got ${JSON.stringify(allJobs.filter((j) => j.status === "FAILED").map((j) => j.errorSummary))}`);
    assert.equal(completedCount, 20, "All 20 jobs must complete");
    assert.ok(allJobs.every((j) => j.quotaChargedAt !== null), "Every completed job must stamp quotaChargedAt");

    const profiles = await srv.prisma.candidateProfile.findMany({
      where: { id: { in: candidateIds } },
      include: { skills: { include: { evidence: true } } },
    });
    assert.equal(profiles.length, 20);

    const zeroSkillProfiles = profiles.filter(
      (p) => p.skills.length === 0 || p.skills.every((s) => s.overallScore <= 0),
    );
    assert.equal(zeroSkillProfiles.length, 0, "Must have 0 zero-skill results across all 20 jobs");
    assert.ok(
      profiles.every((p) => p.githubSyncCount === 1),
      "Every candidate must be charged exactly 1 monthly sync",
    );
  });
});
