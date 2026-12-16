import "../../../../test/setup";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DIGEST_PIPELINE_VERSION,
  type ICanonicalSkillRecord,
  type IHunkEntry,
  type IRepoDigest,
  type IRepoGitMetricsInput,
  RUBRIC_VERSION,
  aggregateCandidateSkillsFromDigests,
  extractHunksFromUnifiedPatch,
  formatBlameFileAsHunks,
  formatSoloFileAsHunk,
  formatSoloFileAsHunks,
  isIgnoredRepoFile,
  isLikelyBoilerplateDump,
  sampleSpreadCommits,
  scoreSoloFilePriority,
  selectDiverseFiles,
  validateAndScoreRepoExtraction,
} from "../github.evidence";

describe("isIgnoredRepoFile", () => {
  it("ignores lockfiles, generated prisma/migrations, .next artifacts, and vendor dirs", () => {
    for (const ignored of [
      "package-lock.json",
      "Backend/package-lock.json",
      "yarn.lock",
      "pnpm-lock.yaml",
      "src/generated/prisma/client.ts",
      "prisma/migrations/20260101_init/migration.sql",
      ".next/static/chunks/main.js",
      "frontend/.next/types/app/page.ts",
      "node_modules/express/index.js",
      "dist/server.js",
      ".env.local",
    ]) {
      assert.equal(isIgnoredRepoFile(ignored), true, `Expected ignored: ${ignored}`);
    }
  });

  it("allows normal application source files", () => {
    for (const kept of [
      "Backend/src/app/module/github/github.service.ts",
      "frontend/src/components/Navbar.tsx",
      "src/utils/cache.py",
      "lib/services/auth_service.dart",
    ]) {
      assert.equal(isIgnoredRepoFile(kept), false, `Expected allowed: ${kept}`);
    }
  });
});

describe("extractHunksFromUnifiedPatch", () => {
  it("tracks exact [A] and [C] new-file line numbers and HUNK_01 ID across deletions and additions", () => {
    let seq = 0;
    const patch = [
      "@@ -10,5 +10,6 @@ export async function runJob() {",
      " const start = Date.now();",
      "-const legacy = true;",
      "+const mode = 'v2';",
      "+const timeoutMs = 5000;",
      " return { start, mode, timeoutMs };",
      "@@ -40,2 +41,3 @@ export function helper() {",
      " const ok = true;",
      "+return ok;",
    ].join("\n");

    const hunks = extractHunksFromUnifiedPatch({
      repoUrl: "https://github.com/dev/repo",
      commitSha: "abc123def456",
      filePath: "src/worker.ts",
      patch,
      nextHunkIndex: () => {
        seq += 1;
        return seq;
      },
    });

    assert.equal(hunks.length, 2);
    const first = hunks[0]!;
    assert.equal(first.hunkId, "HUNK_01");
    assert.equal(first.minLine, 10);
    assert.equal(first.maxLine, 13);
    assert.deepEqual(first.authoredLines, [11, 12]);
    assert.match(first.renderedBlock, /^\[HUNK_01\] FILE: src\/worker\.ts \(lines 10-13\)/);
    assert.equal(first.renderedBlock.includes("10 [C] const start = Date.now();"), true);
    assert.equal(first.renderedBlock.includes("11 [A] const mode = 'v2';"), true);
    assert.equal(first.renderedBlock.includes("12 [A] const timeoutMs = 5000;"), true);
    assert.equal(first.renderedBlock.includes("13 [C] return { start, mode, timeoutMs };"), true);

    const second = hunks[1]!;
    assert.equal(second.hunkId, "HUNK_02");
    assert.deepEqual(second.authoredLines, [42]);
  });

  it("omits deletion-only hunks with no candidate-authored additions", () => {
    let seq = 0;
    const patch = ["@@ -5,3 +5,2 @@", " keepA();", "-removed();", " keepB();"].join("\n");
    const hunks = extractHunksFromUnifiedPatch({
      repoUrl: "https://github.com/dev/repo",
      commitSha: "abc123",
      filePath: "src/cleanup.ts",
      patch,
      nextHunkIndex: () => {
        seq += 1;
        return seq;
      },
    });
    assert.equal(hunks.length, 0);
  });

  it("emits Top and Bottom hunks preserving tail line numbers when a single diff hunk exceeds 160 lines", () => {
    let seq = 0;
    const addedLines = Array.from(
      { length: 260 },
      (_, i) => `+export const line_${i + 1} = ${i + 1};`,
    );
    const patch = ["@@ -0,0 +1,260 @@", ...addedLines].join("\n");

    const hunks = extractHunksFromUnifiedPatch({
      repoUrl: "https://github.com/dev/team-repo",
      commitSha: "deadbeef",
      filePath: "src/largeModule.ts",
      patch,
      nextHunkIndex: () => {
        seq += 1;
        return seq;
      },
    });

    assert.equal(hunks.length, 2);
    const top = hunks[0]!;
    const bottom = hunks[1]!;

    assert.equal(top.hunkId, "HUNK_01");
    assert.equal(top.minLine, 1);
    assert.equal(top.maxLine, 90);
    assert.equal(top.authoredLines.length, 90);
    assert.equal(top.authoredLines[0], 1);
    assert.equal(top.authoredLines[89], 90);

    assert.equal(bottom.hunkId, "HUNK_02");
    assert.equal(bottom.minLine, 171);
    assert.equal(bottom.maxLine, 260);
    assert.equal(bottom.authoredLines.length, 90);
    assert.equal(bottom.authoredLines[0], 171);
    assert.equal(bottom.authoredLines[89], 260);
    assert.equal(
      bottom.renderedBlock.includes("260 [A] export const line_260 = 260;"),
      true,
    );
  });
});

describe("formatSoloFileAsHunks", () => {
  it("returns 1 full hunk for a 350-line file and keeps formatSoloFileAsHunk backward-compatible", () => {
    let seq = 0;
    const content = Array.from(
      { length: 350 },
      (_, i) => `const value${i + 1} = ${i + 1};`,
    ).join("\n");

    const hunks = formatSoloFileAsHunks({
      repoUrl: "https://github.com/dev/solo-app",
      commitSha: "sha350",
      filePath: "src/service.ts",
      content,
      nextHunkIndex: () => {
        seq += 1;
        return seq;
      },
    });

    assert.equal(hunks.length, 1);
    assert.equal(hunks[0]!.hunkId, "HUNK_01");
    assert.equal(hunks[0]!.minLine, 1);
    assert.equal(hunks[0]!.maxLine, 350);
    assert.equal(hunks[0]!.authoredLines.length, 350);

    let compatSeq = 0;
    const compatHunk = formatSoloFileAsHunk({
      repoUrl: "https://github.com/dev/solo-app",
      commitSha: "sha350",
      filePath: "src/service.ts",
      content,
      nextHunkIndex: () => {
        compatSeq += 1;
        return compatSeq;
      },
    });
    assert.ok(compatHunk);
    assert.equal(compatHunk.minLine, 1);
    assert.equal(compatHunk.maxLine, 350);
  });

  it("splits an 800-line file into 3 non-overlapping windows (Top, Highest-Complexity Middle, Bottom) and validates a Bottom permalink", () => {
    let seq = 0;
    const lines = Array.from({ length: 800 }, (_, i) => {
      const lineNum = i + 1;
      if (lineNum >= 400 && lineNum <= 480) {
        return `export async function step${lineNum}() { try { if (ok) { await db.transaction(async () => { throw new Error('x'); }); } } catch (e) {} }`;
      }
      if (lineNum >= 700 && lineNum <= 750) {
        return `export async function finalize${lineNum}() { return await Promise.resolve(${lineNum}); }`;
      }
      return `const plain${lineNum} = ${lineNum};`;
    });

    const hunks = formatSoloFileAsHunks({
      repoUrl: "https://github.com/dev/solo-app",
      commitSha: "sha800",
      filePath: "src/engine.ts",
      content: lines.join("\n"),
      nextHunkIndex: () => {
        seq += 1;
        return seq;
      },
    });

    assert.equal(hunks.length, 3);
    const [top, middle, bottom] = hunks as [IHunkEntry, IHunkEntry, IHunkEntry];

    assert.equal(top.hunkId, "HUNK_01");
    assert.equal(top.minLine, 1);
    assert.equal(top.maxLine, 140);

    assert.equal(middle.hunkId, "HUNK_02");
    assert.equal(middle.minLine >= 141, true);
    assert.equal(middle.maxLine <= 660, true);
    assert.equal(middle.maxLine - middle.minLine + 1, 140);
    assert.equal(middle.minLine <= 400 && middle.maxLine >= 480, true);

    assert.equal(bottom.hunkId, "HUNK_03");
    assert.equal(bottom.minLine, 661);
    assert.equal(bottom.maxLine, 800);
    assert.equal(top.maxLine < middle.minLine, true);
    assert.equal(middle.maxLine < bottom.minLine, true);

    const validated = validateAndScoreRepoExtraction({
      repoName: "solo-app",
      repoUrl: "https://github.com/dev/solo-app",
      hunks,
      canonicalSkills: [
        { id: "sk-ts", name: "TypeScript", aliases: ["TS"], category: "Language" },
      ],
      gitMetrics: {
        candidateCommits: 10,
        totalRepoCommits: 10,
        activeSpanDays: 14,
        lastAuthoredAt: new Date("2026-12-10T00:00:00Z"),
        authoredLinesTotal: 800,
        authoredFilesCount: 1,
        isSoloRepo: true,
      },
      now: new Date("2026-12-15T00:00:00Z"),
      extraction: {
        repoSummary: "Built a multi-stage processing engine.",
        skills: [
          {
            canonicalSkillName: "TypeScript",
            rubric: {
              codeQuality: 8,
              logicalProblemSolving: 8,
              topicDepth: 8,
              engineeringRigor: 8,
              architectureCreativity: 8,
            },
            dossier: {
              qualitySummary: "Strong modular async handlers.",
              architecturalThinking: "Separates engine stages cleanly.",
              logicalDepth: "Transactional error recovery.",
              creativityHighlights: "Clean async finalizers.",
              demonstratedConcepts: ["Transactions", "Async Flows"],
              limitations: [],
            },
            evidences: [
              {
                hunkId: bottom.hunkId,
                startLine: 700,
                endLine: 750,
                title: "Bottom async finalizers",
                reasoning: "Implements promise-based finalizer functions at lines 700-750.",
              },
            ],
          },
        ],
      },
    });

    assert.equal(validated.skills.length, 1);
    assert.equal(
      validated.skills[0]?.evidences[0]?.permalink,
      "https://github.com/dev/solo-app/blob/sha800/src/engine.ts#L700-L750",
    );
  });
});

describe("isLikelyBoilerplateDump", () => {
  it("flags 1-commit tiny dumps", () => {
    assert.equal(
      isLikelyBoilerplateDump({
        candidateCommits: 1,
        totalRepoCommits: 1,
        activeSpanDays: 0,
        lastAuthoredAt: new Date("2026-12-01T00:00:00Z"),
        authoredLinesTotal: 25,
        authoredFilesCount: 1,
        isSoloRepo: true,
      }),
      true,
    );
  });

  it("does NOT flag Squash PRs in multi-commit repos or substantive single-commit repos", () => {
    assert.equal(
      isLikelyBoilerplateDump({
        candidateCommits: 1,
        totalRepoCommits: 14,
        activeSpanDays: 0,
        lastAuthoredAt: new Date("2026-12-01T00:00:00Z"),
        authoredLinesTotal: 40,
        authoredFilesCount: 2,
        isSoloRepo: false,
      }),
      false,
    );

    assert.equal(
      isLikelyBoilerplateDump({
        candidateCommits: 1,
        totalRepoCommits: 1,
        activeSpanDays: 0,
        lastAuthoredAt: new Date("2026-12-01T00:00:00Z"),
        authoredLinesTotal: 220,
        authoredFilesCount: 5,
        isSoloRepo: true,
      }),
      false,
    );
  });
});

describe("validateAndScoreRepoExtraction", () => {
  const canonicalSkills: ICanonicalSkillRecord[] = [
    { id: "sk-ts", name: "TypeScript", aliases: ["TS"], category: "Language" },
    { id: "sk-node", name: "Node.js", aliases: ["NodeJS", "Node"], category: "Backend" },
    { id: "sk-pg", name: "PostgreSQL", aliases: ["Postgres"], category: "Database" },
  ];

  const hunks: IHunkEntry[] = [
    {
      hunkId: "HUNK_01",
      repoUrl: "https://github.com/dev/app",
      commitSha: "sha111",
      filePath: "src/service.ts",
      authoredLines: [12, 13, 14, 15],
      minLine: 10,
      maxLine: 18,
      renderedBlock: "[HUNK_01] FILE: src/service.ts (lines 10-18)",
    },
    {
      hunkId: "HUNK_02",
      repoUrl: "https://github.com/dev/app",
      commitSha: "sha222",
      filePath: "src/worker.ts",
      authoredLines: [20, 21, 22],
      minLine: 19,
      maxLine: 25,
      renderedBlock: "[HUNK_02] FILE: src/worker.ts (lines 19-25)",
    },
  ];

  const gitMetrics: IRepoGitMetricsInput = {
    candidateCommits: 12,
    totalRepoCommits: 15,
    activeSpanDays: 20,
    lastAuthoredAt: new Date("2026-12-10T00:00:00Z"),
    authoredLinesTotal: 450,
    authoredFilesCount: 8,
    isSoloRepo: true,
  };

  it("drops hallucinated hunks, caps 1-evidence skills at 6/10, allows 2+ evidences up to 10/10, drops 0-evidence skills, and resolves aliases", () => {
    const result = validateAndScoreRepoExtraction({
      repoName: "app",
      repoUrl: "https://github.com/dev/app",
      hunks,
      canonicalSkills,
      gitMetrics,
      now: new Date("2026-12-15T00:00:00Z"),
      extraction: {
        repoSummary: "Built a transactional backend worker service.",
        skills: [
          {
            canonicalSkillName: "NodeJS", // alias -> Node.js
            rubric: {
              codeQuality: 9,
              logicalProblemSolving: 10,
              topicDepth: 8,
              engineeringRigor: 9,
              architectureCreativity: 8,
            },
            dossier: {
              qualitySummary: "Strong async worker lifecycle and error recovery.",
              architecturalThinking: "Separates service enqueueing from worker execution.",
              logicalDepth: "Uses atomic claim updates to avoid duplicate processing.",
              creativityHighlights: "Clean checkpointing design.",
              demonstratedConcepts: ["Async Workers", "Atomic Claiming"],
              limitations: [],
            },
            evidences: [
              {
                hunkId: "HUNK_01",
                startLine: 12,
                endLine: 15,
                title: "Service validation",
                reasoning: "Implements repository cap checks.",
              },
              {
                hunkId: "HUNK_02",
                startLine: 20,
                endLine: 22,
                title: "Worker loop",
                reasoning: "Claims pending jobs safely.",
              },
              {
                hunkId: "HUNK_99", // hallucinated hunkId -> dropped
                startLine: 1,
                endLine: 10,
                title: "Hallucinated file",
                reasoning: "Should be filtered out.",
              },
            ],
          },
          {
            canonicalSkillName: "TS", // alias -> TypeScript, only 1 valid evidence -> capped at 6/10
            rubric: {
              codeQuality: 9,
              logicalProblemSolving: 8,
              topicDepth: 7,
              engineeringRigor: 5,
              architectureCreativity: 10,
            },
            dossier: {
              qualitySummary: "Strict TypeScript interfaces across module.",
              architecturalThinking: "Shared domain types.",
              logicalDepth: "Type-safe JSON parsing.",
              creativityHighlights: "Clean discriminated shapes.",
              demonstratedConcepts: ["Strict Typing"],
              limitations: ["Single file evidence"],
            },
            evidences: [
              {
                hunkId: "HUNK_01",
                startLine: 12,
                endLine: 14,
                title: "Typed helper",
                reasoning: "Uses strict interfaces.",
              },
              {
                hunkId: "HUNK_01",
                startLine: 10,
                endLine: 11, // [C] context only, no [A] overlap -> dropped
                title: "Context only",
                reasoning: "Not authored.",
              },
            ],
          },
          {
            canonicalSkillName: "Postgres", // 0 valid evidences -> dropped completely
            rubric: {
              codeQuality: 8,
              logicalProblemSolving: 8,
              topicDepth: 8,
              engineeringRigor: 8,
              architectureCreativity: 8,
            },
            dossier: {
              qualitySummary: "Uses Prisma queries.",
              architecturalThinking: "Relational schema.",
              logicalDepth: "Indexed lookups.",
              creativityHighlights: "Row locks.",
              demonstratedConcepts: ["Transactions"],
              limitations: [],
            },
            evidences: [
              {
                hunkId: "HUNK_404",
                startLine: 1,
                endLine: 5,
                title: "Missing hunk",
                reasoning: "Does not exist.",
              },
            ],
          },
        ],
      },
    });

    assert.equal(result.skills.length, 2);
    assert.deepEqual(result.droppedSkillNames, ["PostgreSQL (0 verified evidences)"]);

    const nodeSkill = result.skills.find((s) => s.skillName === "Node.js");
    assert.ok(nodeSkill);
    assert.equal(nodeSkill.skillId, "sk-node");
    assert.equal(nodeSkill.evidenceCapApplied, 10);
    assert.equal(nodeSkill.evidences.length, 2);
    assert.equal(nodeSkill.rubric.logicalProblemSolving, 10);
    assert.equal(
      nodeSkill.evidences[0]?.permalink,
      "https://github.com/dev/app/blob/sha111/src/service.ts#L12-L15",
    );

    const tsSkill = result.skills.find((s) => s.skillName === "TypeScript");
    assert.ok(tsSkill);
    assert.equal(tsSkill.skillId, "sk-ts");
    assert.equal(tsSkill.evidenceCapApplied, 6);
    assert.equal(tsSkill.evidences.length, 1);
    assert.deepEqual(tsSkill.rubric, {
      codeQuality: 6,
      logicalProblemSolving: 6,
      topicDepth: 6,
      engineeringRigor: 5,
      architectureCreativity: 6,
    });
  });
});

describe("aggregateCandidateSkillsFromDigests", () => {
  const makeDigest = (repoName: string, score: number): IRepoDigest => ({
    rubricVersion: RUBRIC_VERSION,
    repoName,
    repoUrl: `https://github.com/dev/${repoName}`,
    headCommitSha: `sha-${repoName}`,
    analyzedAt: "2026-12-15T00:00:00.000Z",
    scoredByModel: "gemini-test",
    provider: "gemini",
    isFallbackScored: false,
    isSoloRepo: true,
    warnings: [],
    repoSummary: "Summary",
    gitMetrics: {
      candidateCommits: 10,
      totalRepoCommits: 10,
      activeSpanDays: 14,
      lastAuthoredAt: "2026-12-14T00:00:00.000Z",
      authoredLinesTotal: 300,
      authoredFilesCount: 5,
    },
    skills: [
      {
        skillId: "sk-ts",
        skillName: "TypeScript",
        rubric: {
          codeQuality: 8,
          logicalProblemSolving: 8,
          topicDepth: 8,
          engineeringRigor: 8,
          architectureCreativity: 8,
        },
        rubricScore: 60,
        gitMetrics: {
          authoredSubstance: 6,
          iterativeDepth: 5,
          verifiedConceptBreadth: 5,
          recency: 4,
          total: 20,
        },
        repoSkillScore: score,
        evidenceCapApplied: 10,
        qualitySummary: "Clean TypeScript.",
        architecturalThinking: "Modular design.",
        logicalDepth: "Solid edge cases.",
        creativityHighlights: "Good abstractions.",
        demonstratedConcepts: [`Concept-${repoName}`],
        limitations: [],
        evidences: [
          {
            repoName,
            repoUrl: `https://github.com/dev/${repoName}`,
            commitSha: `sha-${repoName}`,
            filePath: "src/index.ts",
            startLine: 1,
            endLine: 20,
            permalink: `https://github.com/dev/${repoName}/blob/sha-${repoName}/src/index.ts#L1-L20`,
            title: "Core logic",
            reasoning: "Typed business logic.",
          },
        ],
      },
    ],
  });

  it("computes Peak + Diminishing Breadth Bonus across multiple repos", () => {
    const aggregated = aggregateCandidateSkillsFromDigests([
      makeDigest("repo-a", 60),
      makeDigest("repo-b", 80),
    ]);

    assert.equal(aggregated.length, 1);
    const ts = aggregated[0]!;
    // Peak = 80, extra repo (60) * 3.5 / 100 = 2.10 -> 82.10
    assert.equal(ts.dossier.multiRepoBonus, 2.1);
    assert.equal(ts.overallScore, 82.1);
    assert.equal(ts.dossier.repoCount, 2);
    assert.equal(ts.dossier.verifiedEvidenceCount, 2);
  });

  it("caps multi-repo diminishing breadth bonus at +8.0", () => {
    const digests = ["r1", "r2", "r3", "r4", "r5", "r6", "r7"].map((name) =>
      makeDigest(name, 90),
    );
    const aggregated = aggregateCandidateSkillsFromDigests(digests);

    assert.equal(aggregated.length, 1);
    const ts = aggregated[0]!;
    // Uncapped extras sum = (3.5 + 2.2 + 1.3 + 1.0 + 0.5 + 0.5) * 0.9 = 8.1 -> clamped to 8.0
    assert.equal(ts.dossier.multiRepoBonus, 8);
    assert.equal(ts.overallScore, 98);
    assert.equal(ts.dossier.repoCount, 7);
  });
});

describe("scoreSoloFilePriority", () => {
  it("accepts .html, .css, and .scss files while ranking core logic files higher", () => {
    assert.equal(RUBRIC_VERSION, "v2");
    assert.equal(DIGEST_PIPELINE_VERSION, "v2.1");

    const htmlScore = scoreSoloFilePriority("public/index.html", 2400);
    const cssScore = scoreSoloFilePriority("styles/main.css", 2400);
    const scssScore = scoreSoloFilePriority("src/styles/theme.scss", 2400);
    const minCssScore = scoreSoloFilePriority("dist/app.min.css", 2400);

    const tsScore = scoreSoloFilePriority("src/services/auth.service.ts", 2400);
    const pyScore = scoreSoloFilePriority("app/workers/pipeline.py", 2400);
    const dartScore = scoreSoloFilePriority("lib/services/sync_provider.dart", 2400);

    assert.equal(htmlScore > 0, true);
    assert.equal(cssScore > 0, true);
    assert.equal(scssScore > 0, true);
    assert.equal(minCssScore, -1);

    assert.equal(tsScore > htmlScore, true);
    assert.equal(pyScore > cssScore, true);
    assert.equal(dartScore > scssScore, true);
  });
});

describe("selectDiverseFiles", () => {
  it("balances files across Backend/, frontend/, and MobileApp/ while respecting max 2 test files", () => {
    const candidates = [
      ...Array.from({ length: 12 }, (_, i) => ({
        path: `Backend/src/services/s${i + 1}.service.ts`,
        score: 110 - i,
      })),
      { path: "Backend/src/services/__tests__/s1.test.ts", score: 109 },
      { path: "Backend/src/services/__tests__/s2.test.ts", score: 108 },
      { path: "frontend/src/components/Dashboard.tsx", score: 92 },
      { path: "frontend/src/hooks/useAuth.ts", score: 90 },
      { path: "frontend/src/components/__tests__/Dashboard.test.tsx", score: 89 },
      { path: "MobileApp/lib/services/api_client.dart", score: 85 },
      { path: "MobileApp/lib/screens/home_screen.dart", score: 83 },
      { path: "MobileApp/test/widget_test.dart", score: 80 },
    ];

    const selected = selectDiverseFiles(candidates, 10, 2);
    assert.equal(selected.length, 10);

    const backendCount = selected.filter((f) => f.path.startsWith("Backend/")).length;
    const frontendCount = selected.filter((f) => f.path.startsWith("frontend/")).length;
    const mobileCount = selected.filter((f) => f.path.startsWith("MobileApp/")).length;
    const testCount = selected.filter((f) =>
      /(__tests__|\.test\.|\.spec\.)/i.test(f.path),
    ).length;

    assert.equal(backendCount < 10, true);
    assert.equal(frontendCount >= 2, true);
    assert.equal(mobileCount >= 2, true);
    assert.equal(testCount <= 2, true);
  });
});

describe("sampleSpreadCommits", () => {
  it("deprioritizes recent noise commits and captures substantive commits spread across 60-commit history", () => {
    const commits = Array.from({ length: 60 }, (_, i) => {
      if (i < 12) {
        const prefixes = [
          "chore: bump deps",
          "docs: update readme",
          "style: prettier formatting",
          "fix typo in comment",
        ];
        return {
          sha: `noise-${i}`,
          index: i,
          commit: { message: prefixes[i % prefixes.length]! },
        };
      }
      return {
        sha: `feat-${i}`,
        index: i,
        commit: { message: `feat(core): implement module ${i}` },
      };
    });

    const sampled = sampleSpreadCommits(commits, 18);
    assert.equal(sampled.length, 18);
    assert.equal(
      sampled.every((c) => c.sha.startsWith("feat-")),
      true,
    );
    // Captures most recent substantive commits (indices 12..21) and earliest historical commit (index 59)
    assert.equal(sampled[0]?.sha, "feat-12");
    assert.equal(sampled[9]?.sha, "feat-21");
    assert.equal(sampled[17]?.sha, "feat-59");

    // Below limit returns input directly
    assert.equal(sampleSpreadCommits(commits.slice(0, 10), 18).length, 10);
  });
});

describe("formatBlameFileAsHunks", () => {
  it("returns [] when authoredLineNumbers is empty and marks only authored lines as [A] on small files", () => {
    let seq = 0;
    const nextHunkIndex = () => {
      seq += 1;
      return seq;
    };

    const emptyResult = formatBlameFileAsHunks({
      repoUrl: "https://github.com/dev/team-app",
      commitSha: "head123",
      filePath: "src/app.ts",
      content: "const a = 1;\nconst b = 2;",
      authoredLineNumbers: new Set(),
      nextHunkIndex,
    });
    assert.deepEqual(emptyResult, []);

    const hunks = formatBlameFileAsHunks({
      repoUrl: "https://github.com/dev/team-app",
      commitSha: "head123",
      filePath: "src/app.ts",
      content: [
        "import { db } from './db';",
        "export async function teammateFn() { return 1; }",
        "export async function candidateFn() {",
        "  return await db.query('SELECT 1');",
        "}",
      ].join("\n"),
      authoredLineNumbers: new Set([3, 4, 5]),
      nextHunkIndex,
    });

    assert.equal(hunks.length, 1);
    const hunk = hunks[0]!;
    assert.deepEqual(hunk.authoredLines, [3, 4, 5]);
    assert.equal(hunk.renderedBlock.includes("1 [C] import { db } from './db';"), true);
    assert.equal(hunk.renderedBlock.includes("2 [C] export async function teammateFn()"), true);
    assert.equal(hunk.renderedBlock.includes("3 [A] export async function candidateFn() {"), true);
    assert.equal(hunk.renderedBlock.includes("4 [A]   return await db.query('SELECT 1');"), true);
    assert.equal(hunk.renderedBlock.includes("5 [A] }"), true);
  });

  it("selects highest candidate-authored [A] logic density windows on a 700-line file, skips teammate-only regions, and validates permalinks", () => {
    let seq = 0;
    const authored = new Set<number>();
    const lines = Array.from({ length: 700 }, (_, i) => {
      const lineNum = i + 1;
      // Region A (lines 50-130): Teammate-only dense async logic -> MUST be skipped
      if (lineNum >= 50 && lineNum <= 130) {
        return `export async function teammateLogic${lineNum}() { await Promise.all([]); if (true) { throw new Error('t'); } }`;
      }
      // Region B (lines 280-360): Candidate-authored dense async logic -> MUST be captured
      if (lineNum >= 280 && lineNum <= 360) {
        authored.add(lineNum);
        return `export async function candidateWorker${lineNum}() { try { await db.transaction(async () => { if (ok) return; }); } catch (err) { throw err; } }`;
      }
      // Region C (lines 560-610): Candidate-authored secondary handler -> MUST be captured
      if (lineNum >= 560 && lineNum <= 610) {
        authored.add(lineNum);
        return `export async function candidateCache${lineNum}() { return await fetch('/api/v1'); }`;
      }
      return `const teammateBoilerplate${lineNum} = ${lineNum};`;
    });

    const hunks = formatBlameFileAsHunks({
      repoUrl: "https://github.com/dev/team-app",
      commitSha: "head700",
      filePath: "Backend/src/worker/engine.ts",
      content: lines.join("\n"),
      authoredLineNumbers: authored,
      nextHunkIndex: () => {
        seq += 1;
        return seq;
      },
    });

    assert.equal(hunks.length, 2);
    const [first, second] = hunks as [IHunkEntry, IHunkEntry];

    // Both windows stay strictly outside teammate-only region 50-130
    assert.equal(first.minLine > 130, true);
    assert.equal(first.maxLine < second.minLine, true);
    assert.equal(first.authoredLines.every((ln) => authored.has(ln)), true);
    assert.equal(second.authoredLines.every((ln) => authored.has(ln)), true);

    // Captures both candidate-authored logic regions
    assert.equal(first.minLine <= 280 && first.maxLine >= 360, true);
    assert.equal(second.minLine <= 560 && second.maxLine >= 610, true);

    const validated = validateAndScoreRepoExtraction({
      repoName: "team-app",
      repoUrl: "https://github.com/dev/team-app",
      hunks,
      canonicalSkills: [
        { id: "sk-ts", name: "TypeScript", aliases: ["TS"], category: "Language" },
      ],
      gitMetrics: {
        candidateCommits: 14,
        totalRepoCommits: 42,
        activeSpanDays: 30,
        lastAuthoredAt: new Date("2026-12-10T00:00:00Z"),
        authoredLinesTotal: authored.size,
        authoredFilesCount: 1,
        isSoloRepo: false,
      },
      now: new Date("2026-12-15T00:00:00Z"),
      extraction: {
        repoSummary: "Contributed transactional worker and cache handler modules.",
        skills: [
          {
            canonicalSkillName: "TypeScript",
            rubric: {
              codeQuality: 8,
              logicalProblemSolving: 8,
              topicDepth: 8,
              engineeringRigor: 8,
              architectureCreativity: 8,
            },
            dossier: {
              qualitySummary: "Clean transactional error recovery.",
              architecturalThinking: "Separates worker stages from cache handlers.",
              logicalDepth: "Transactional guarantees and async error propagation.",
              creativityHighlights: "Structured worker orchestration.",
              demonstratedConcepts: ["Transactions", "Async Orchestration"],
              limitations: [],
            },
            evidences: [
              {
                hunkId: first.hunkId,
                startLine: 285,
                endLine: 320,
                title: "Candidate transactional worker",
                reasoning: "Implements DB transaction wrapper with error propagation.",
              },
              {
                hunkId: second.hunkId,
                startLine: 565,
                endLine: 590,
                title: "Candidate cache handler",
                reasoning: "Implements async API cache fetch.",
              },
              {
                // Citing [C]-only teammate lines inside first hunk must be rejected by overlap gate
                hunkId: first.hunkId,
                startLine: first.minLine,
                endLine: first.minLine + 2,
                title: "Teammate boilerplate line",
                reasoning: "Not candidate-authored.",
              },
            ],
          },
        ],
      },
    });

    assert.equal(validated.skills.length, 1);
    assert.equal(validated.skills[0]!.evidences.length, 2);
    assert.equal(
      validated.skills[0]!.evidences[0]?.permalink,
      "https://github.com/dev/team-app/blob/head700/Backend/src/worker/engine.ts#L285-L320",
    );
    assert.equal(
      validated.skills[0]!.evidences[1]?.permalink,
      "https://github.com/dev/team-app/blob/head700/Backend/src/worker/engine.ts#L565-L590",
    );
  });
});
