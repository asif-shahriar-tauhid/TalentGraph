import { performance } from "node:perf_hooks";
import bcrypt from "bcryptjs";
import config from "../src/app/config";
import { encryptToken } from "../src/app/lib/tokenCrypto";
import { FakeCloudinary, FakeGitHub, FakeLlm } from "../src/test/fakes";
import {
  seedAssessmentTemplate,
  seedCandidate,
  seedJob,
  seedRecruiterWithCompany,
  seedSkill,
  signAccessToken,
  startTestServer,
} from "../src/test/integration/testHarness";

interface ScenarioResult {
  scenario: string;
  requests: number;
  concurrency: number;
  durationMs: number;
  rps: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  maxMs: number;
  errors: number;
  errorRatePct: number;
  statuses: Record<number, number>;
  peakRssMb: number;
  peakHeapMb: number;
}

const CONCURRENCY = Math.max(1, Number(process.env.LOAD_CONCURRENCY) || 10);
const ITERATIONS = Math.max(CONCURRENCY, Number(process.env.LOAD_ITERATIONS) || 50);

const percentile = (sorted: number[], p: number): number => {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Number(sorted[idx].toFixed(2));
};

const toMb = (bytes: number): number => Number((bytes / (1024 * 1024)).toFixed(2));

async function runConcurrentLoad(
  scenario: string,
  total: number,
  concurrency: number,
  fn: (index: number) => Promise<number>,
): Promise<ScenarioResult> {
  const latencies: number[] = new Array(total);
  const statuses: Record<number, number> = {};
  let errors = 0;
  let nextIdx = 0;

  let peakRss = process.memoryUsage().rss;
  let peakHeap = process.memoryUsage().heapUsed;
  const memTimer = setInterval(() => {
    const m = process.memoryUsage();
    if (m.rss > peakRss) peakRss = m.rss;
    if (m.heapUsed > peakHeap) peakHeap = m.heapUsed;
  }, 50);

  const startedAt = performance.now();

  const worker = async () => {
    while (true) {
      const idx = nextIdx;
      nextIdx += 1;
      if (idx >= total) return;

      const t0 = performance.now();
      try {
        const status = await fn(idx);
        statuses[status] = (statuses[status] ?? 0) + 1;
        if (status >= 400) errors += 1;
      } catch {
        statuses[0] = (statuses[0] ?? 0) + 1;
        errors += 1;
      } finally {
        latencies[idx] = performance.now() - t0;
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, total) }, () => worker()));

  clearInterval(memTimer);
  const finalMem = process.memoryUsage();
  if (finalMem.rss > peakRss) peakRss = finalMem.rss;
  if (finalMem.heapUsed > peakHeap) peakHeap = finalMem.heapUsed;

  const durationMs = Math.max(1, performance.now() - startedAt);
  const sorted = [...latencies].sort((a, b) => a - b);

  return {
    scenario,
    requests: total,
    concurrency,
    durationMs: Number(durationMs.toFixed(1)),
    rps: Number(((total / durationMs) * 1000).toFixed(1)),
    p50Ms: percentile(sorted, 50),
    p95Ms: percentile(sorted, 95),
    p99Ms: percentile(sorted, 99),
    maxMs: percentile(sorted, 100),
    errors,
    errorRatePct: Number(((errors / total) * 100).toFixed(2)),
    statuses,
    peakRssMb: toMb(peakRss),
    peakHeapMb: toMb(peakHeap),
  };
}

function configureWorkerGithubRoutes(fakeGh: FakeGitHub) {
  fakeGh.setRoute(/^\/repos\/[^/]+\/[^/]+\/branches\/.+$/, {
    mode: "ok",
    status: 200,
    body: { name: "main", commit: { sha: "abc123def456" } },
  });
  fakeGh.setRoute(/^\/repos\/[^/]+\/[^/]+\/contributors$/, {
    mode: "ok",
    status: 200,
    body: [{ login: "octocat", contributions: 10 }],
  });
  fakeGh.setRoute(/^\/repos\/[^/]+\/[^/]+\/languages$/, {
    mode: "ok",
    status: 200,
    body: { TypeScript: 2500 },
  });
  fakeGh.setRoute(/^\/repos\/[^/]+\/[^/]+\/git\/blobs\/.+$/, {
    mode: "ok",
    status: 200,
    body: {
      encoding: "base64",
      content: Buffer.from(
        "export function sum(a: number, b: number): number {\n  return a + b;\n}\n",
        "utf8",
      ).toString("base64"),
    },
  });
}

async function main() {
  const srv = await startTestServer();
  const fakeGh = new FakeGitHub();
  const fakeLlm = new FakeLlm();
  const fakeCloud = new FakeCloudinary();

  const ghHandle = fakeGh.install();
  const llmHandle = fakeLlm.install();
  const cloudHandle = fakeCloud.install();

  const results: ScenarioResult[] = [];

  try {
    // 1. Login scenario (distinct seeded users so rate limits test real auth throughput)
    await srv.resetState();
    const loginPassword = "LoadTestPassword@123";
    const passwordHash = await bcrypt.hash(loginPassword, config.bcrypt_salt_rounds);
    const loginEmails: string[] = [];
    for (let i = 0; i < ITERATIONS; i += 1) {
      const email = `load_login_${i}@example.com`;
      loginEmails.push(email);
      await srv.prisma.user.create({
        data: {
          name: `Load User ${i}`,
          email,
          password: passwordHash,
          role: "CANDIDATE",
          status: "ACTIVE",
          authProvider: "CREDENTIAL",
          emailVerified: true,
        },
      });
    }

    results.push(
      await runConcurrentLoad("login", ITERATIONS, CONCURRENCY, async (i) => {
        const res = await fetch(`${srv.baseUrl}/api/v1/auth/login`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: loginEmails[i], password: loginPassword }),
        });
        await res.arrayBuffer();
        return res.status;
      }),
    );

    // 2. Apply scenario (candidates with saved CV applying concurrently)
    await srv.resetState();
    const { company: c2, recruiter: r2 } = await seedRecruiterWithCompany();
    const skill2 = await seedSkill("TypeScript");
    const job2 = await seedJob({ companyId: c2.id, recruiterId: r2.id, skillId: skill2.id });
    const applyTokens: string[] = [];
    for (let i = 0; i < ITERATIONS; i += 1) {
      const cand = await seedCandidate({
        cvUrl: "https://res.cloudinary.com/testcloud/raw/upload/v1/candidate_cvs/load.pdf",
      });
      applyTokens.push(cand.accessToken);
    }

    results.push(
      await runConcurrentLoad("apply", ITERATIONS, CONCURRENCY, async (i) => {
        const form = new FormData();
        form.append("jobId", job2.id);
        const res = await fetch(`${srv.baseUrl}/api/v1/applications`, {
          method: "POST",
          headers: { Authorization: `Bearer ${applyTokens[i]}` },
          body: form,
        });
        await res.arrayBuffer();
        return res.status;
      }),
    );

    // Helper to seed N started assessment attempts for scenarios 3 & 4
    const seedStartedAttempts = async (count: number) => {
      await srv.resetState();
      const { company, recruiter } = await seedRecruiterWithCompany();
      const skill = await seedSkill("Distributed Systems");
      const template = await seedAssessmentTemplate({
        companyId: company.id,
        recruiterId: recruiter.id,
      });
      const job = await seedJob({
        companyId: company.id,
        recruiterId: recruiter.id,
        skillId: skill.id,
        assessmentId: template.id,
      });

      const items: Array<{ token: string; attemptId: string; questionId: string; optionId: string }> =
        [];
      for (let i = 0; i < count; i += 1) {
        const cand = await seedCandidate({
          cvUrl: "https://res.cloudinary.com/testcloud/raw/upload/v1/candidate_cvs/exam.pdf",
        });
        const application = await srv.prisma.application.create({
          data: {
            jobId: job.id,
            candidateId: cand.profile.id,
            status: "ASSESSMENT_PENDING",
            cvSnapshotUrl: cand.profile.cvUrl,
          },
        });
        const startRes = await fetch(
          `${srv.baseUrl}/api/v1/candidate/assessments/applications/${application.id}/start`,
          {
            method: "POST",
            headers: { Authorization: `Bearer ${cand.accessToken}` },
          },
        );
        const startJson = (await startRes.json()) as {
          data: { attemptId: string; questions: Array<{ id: string; options: Array<{ id: string }> }> };
        };
        items.push({
          token: cand.accessToken,
          attemptId: startJson.data.attemptId,
          questionId: startJson.data.questions[0].id,
          optionId: startJson.data.questions[0].options[0].id,
        });
      }
      return items;
    };

    // 3. Submit answer scenario
    const answerFixtures = await seedStartedAttempts(ITERATIONS);
    results.push(
      await runConcurrentLoad("submit answer", ITERATIONS, CONCURRENCY, async (i) => {
        const fx = answerFixtures[i];
        const res = await fetch(
          `${srv.baseUrl}/api/v1/candidate/assessments/attempts/${fx.attemptId}/answers`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${fx.token}`,
            },
            body: JSON.stringify({
              questionId: fx.questionId,
              selectedOptionId: fx.optionId,
              timeTakenSecs: 10,
            }),
          },
        );
        await res.arrayBuffer();
        return res.status;
      }),
    );

    // 4. Submit exam scenario
    const submitFixtures = await seedStartedAttempts(ITERATIONS);
    results.push(
      await runConcurrentLoad("submit exam", ITERATIONS, CONCURRENCY, async (i) => {
        const fx = submitFixtures[i];
        const res = await fetch(
          `${srv.baseUrl}/api/v1/candidate/assessments/attempts/${fx.attemptId}/submit`,
          {
            method: "POST",
            headers: { Authorization: `Bearer ${fx.token}` },
          },
        );
        await res.arrayBuffer();
        return res.status;
      }),
    );

    // 5. GitHub sync scenario
    await srv.resetState();
    await seedSkill("TypeScript");
    configureWorkerGithubRoutes(fakeGh);
    fakeLlm.setStructuredResponse({
      summary: "Demonstrated TypeScript helper implementation.",
      skills: [
        {
          skillName: "TypeScript",
          demonstratedConcepts: ["typed functions"],
          limitations: [],
          evidences: [],
        },
      ],
    });
    const encryptedGhToken = encryptToken("gho_load_test_token_123");
    const syncTokens: string[] = [];
    for (let i = 0; i < ITERATIONS; i += 1) {
      const cand = await seedCandidate({
        githubId: `gh_load_${i}`,
        githubToken: encryptedGhToken,
      });
      await srv.prisma.gitHubRepo.create({
        data: {
          candidateId: cand.profile.id,
          repoName: "talentgraph-sample",
          repoUrl: "https://github.com/octocat/talentgraph-sample",
          isSelected: true,
          languages: { TypeScript: 2500 },
          dependencies: [],
          stargazers: 5,
          lastCommitAt: new Date("2026-01-10T00:00:00.000Z"),
        },
      });
      syncTokens.push(signAccessToken(cand.user));
    }

    results.push(
      await runConcurrentLoad("sync", ITERATIONS, CONCURRENCY, async (i) => {
        const res = await fetch(`${srv.baseUrl}/api/v1/candidate/github/sync`, {
          method: "POST",
          headers: { Authorization: `Bearer ${syncTokens[i]}` },
        });
        await res.arrayBuffer();
        return res.status;
      }),
    );

    // Drain background sync jobs before disconnecting Prisma/Redis.
    const drainDeadline = Date.now() + 15_000;
    while (Date.now() < drainDeadline) {
      const pending = await srv.prisma.backgroundJob.count({
        where: { status: { in: ["PENDING", "PROCESSING"] } },
      });
      if (pending === 0) break;
      await new Promise((r) => setTimeout(r, 100));
    }

    console.log("\n=== TalentGraph Load Test Baseline ===");
    console.log(`Config: concurrency=${CONCURRENCY}, iterations_per_scenario=${ITERATIONS}`);
    console.log(
      "| Scenario | Requests | Concurrency | Duration (ms) | RPS | p50 (ms) | p95 (ms) | p99 (ms) | Max (ms) | Error Rate | Peak RSS (MB) | Peak Heap (MB) | Statuses |",
    );
    console.log("|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|");
    for (const r of results) {
      console.log(
        `| ${r.scenario} | ${r.requests} | ${r.concurrency} | ${r.durationMs} | ${r.rps} | ${r.p50Ms} | ${r.p95Ms} | ${r.p99Ms} | ${r.maxMs} | ${r.errorRatePct}% | ${r.peakRssMb} | ${r.peakHeapMb} | ${JSON.stringify(r.statuses)} |`,
      );
    }
    console.log("");
  } finally {
    ghHandle.restore();
    llmHandle.restore();
    cloudHandle.restore();
    await srv.close();
  }
}

void main().catch((err) => {
  console.error("[load-test] fatal error:", err);
  process.exit(1);
});
