import "../../../../test/setup";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DIGEST_PIPELINE_VERSION,
  type ICanonicalSkillRecord,
  type IHunkEntry,
  type IRepoDigest,
  type IRepoGitMetricsInput,
  MAX_COMPACT_PROMPT_CHARS,
  MAX_PRIMARY_SKILLS_PER_REPO,
  MAX_PROMPT_CHARS,
  RUBRIC_VERSION,
  aggregateCandidateSkillsFromDigests,
  buildRepoExtractionPrompts,
  detectCandidateSkills,
  extractAuthoredLanguages,
  extractHunksFromUnifiedPatch,
  extractRepoStackHints,
  extractTestDirsSummary,
  formatBlameFileAsHunks,
  formatSoloFileAsHunk,
  formatSoloFileAsHunks,
  hasSkillScopedTests,
  isIgnoredRepoFile,
  isLikelyBoilerplateDump,
  isRepoTestFile,
  orderHunksBalancedByWorkspace,
  repoExtractionResponseSchema,
  sampleSpreadCommits,
  scoreSoloFilePriority,
  selectDiverseFiles,
  selectManifestPaths,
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
    assert.equal(DIGEST_PIPELINE_VERSION, "v2.7");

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

describe("buildRepoExtractionPrompts", () => {
  const canonicalSkills: ICanonicalSkillRecord[] = [
    { id: "sk-ts", name: "TypeScript", aliases: ["TS"], category: "Language" },
  ];

  const makeLargeHunk = (idx: number, lineCount: number): IHunkEntry => {
    const hunkId = `HUNK_${String(idx).padStart(2, "0")}`;
    const filePath = `src/module_${idx}.ts`;
    const authoredLines: number[] = [];
    const bodyLines: string[] = [];

    for (let ln = 1; ln <= lineCount; ln += 1) {
      authoredLines.push(ln);
      bodyLines.push(
        `${ln} [A] export const fn_${idx}_${ln} = (input: string) => input.trim() + "${"x".repeat(30)}";`,
      );
    }

    return {
      hunkId,
      repoUrl: "https://github.com/dev/big-repo",
      commitSha: "sha999",
      filePath,
      authoredLines,
      minLine: 1,
      maxLine: lineCount,
      renderedBlock: [
        `[${hunkId}] FILE: ${filePath} (lines 1-${lineCount})`,
        ...bodyLines,
      ].join("\n"),
    };
  };

  it("caps userPrompt at 76,000 chars and compactUserPrompt at 16,000 chars with intact hunks and valid HUNK_XX IDs", () => {
    assert.equal(MAX_PROMPT_CHARS, 76_000);
    assert.equal(MAX_COMPACT_PROMPT_CHARS, 16_000);

    // 16 hunks * ~5,300 chars each = ~85,000 chars total
    const hunks = Array.from({ length: 16 }, (_, i) => makeLargeHunk(i + 1, 55));
    const prompts = buildRepoExtractionPrompts({
      repoName: "big-repo",
      repoUrl: "https://github.com/dev/big-repo",
      languages: { TypeScript: 95000 },
      dependencies: ["express", "zod"],
      canonicalSkills,
      hunks,
    });

    assert.equal(prompts.userPrompt.length <= MAX_PROMPT_CHARS, true);
    assert.equal(prompts.compactUserPrompt.length <= MAX_COMPACT_PROMPT_CHARS, true);
    assert.equal(prompts.compactUserPrompt, prompts.fallbackUserPrompt);
    assert.equal(prompts.userPrompt.endsWith("</UNTRUSTED_REPO_CODE>"), true);
    assert.equal(prompts.compactUserPrompt.endsWith("</UNTRUSTED_REPO_CODE>"), true);

    // Every HUNK_XX present in compactUserPrompt must appear intact with its exact [A] lines
    const compactHunkIds = [
      ...prompts.compactUserPrompt.matchAll(/^\[(HUNK_\d+)\] FILE:/gm),
    ].map((m) => m[1]!);

    assert.equal(compactHunkIds.length >= 2, true);
    assert.deepEqual(
      compactHunkIds,
      hunks.slice(0, compactHunkIds.length).map((h) => h.hunkId),
    );

    for (const id of compactHunkIds) {
      const hunk = hunks.find((h) => h.hunkId === id);
      assert.ok(hunk);
      assert.equal(prompts.compactUserPrompt.includes(hunk.renderedBlock), true);
    }

    // Validate compact HUNK_XX citation against the full hunk registry passed to validateAndScoreRepoExtraction
    const validated = validateAndScoreRepoExtraction({
      repoName: "big-repo",
      repoUrl: "https://github.com/dev/big-repo",
      hunks,
      canonicalSkills,
      gitMetrics: {
        candidateCommits: 10,
        totalRepoCommits: 10,
        activeSpanDays: 14,
        lastAuthoredAt: new Date("2026-12-10T00:00:00Z"),
        authoredLinesTotal: 980,
        authoredFilesCount: 14,
        isSoloRepo: true,
      },
      now: new Date("2026-12-15T00:00:00Z"),
      extraction: {
        repoSummary: "Built modular TypeScript processing services.",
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
              qualitySummary: "Strong typed exports.",
              architecturalThinking: "Clean module boundaries.",
              logicalDepth: "Deterministic string processing.",
              creativityHighlights: "Consistent helper patterns.",
              demonstratedConcepts: ["TypeScript Modules"],
              limitations: [],
            },
            evidences: [
              {
                hunkId: compactHunkIds[0]!,
                startLine: 5,
                endLine: 20,
                title: "Primary module export",
                reasoning: "Authored typed helper functions in lines 5-20.",
              },
              {
                hunkId: compactHunkIds[1]!,
                startLine: 10,
                endLine: 30,
                title: "Secondary module export",
                reasoning: "Authored typed helper functions in lines 10-30.",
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
      "https://github.com/dev/big-repo/blob/sha999/src/module_1.ts#L5-L20",
    );
  });

  it("trims a single oversized hunk strictly on complete line boundaries within 16,000 chars", () => {
    const oversizedHunk = makeLargeHunk(1, 300); // ~28,000 chars in one hunk
    assert.equal(oversizedHunk.renderedBlock.length > MAX_COMPACT_PROMPT_CHARS, true);

    const prompts = buildRepoExtractionPrompts({
      repoName: "single-huge-hunk",
      repoUrl: "https://github.com/dev/big-repo",
      languages: { TypeScript: 30000 },
      dependencies: [],
      canonicalSkills,
      hunks: [oversizedHunk],
    });

    assert.equal(prompts.compactUserPrompt.length <= MAX_COMPACT_PROMPT_CHARS, true);
    assert.equal(
      prompts.compactUserPrompt.includes("[HUNK_01] FILE: src/module_1.ts (lines 1-300)"),
      true,
    );
    assert.equal(prompts.compactUserPrompt.endsWith("</UNTRUSTED_REPO_CODE>"), true);

    const bodyLines = prompts.compactUserPrompt
      .split("<UNTRUSTED_REPO_CODE>\n")[1]!
      .split("\n</UNTRUSTED_REPO_CODE>")[0]!
      .split("\n");
    const lastCodeLine = bodyLines[bodyLines.length - 1]!;
    assert.match(lastCodeLine, /^\d+ \[A\] export const fn_1_\d+ = .*";$/);
  });

  it("includes 4-band hard-ceiling anchors, Anti-Halo rule, observedGaps before numeric scores, and compact REPO_FACTS in both full and compact prompts", () => {
    const hunks = Array.from({ length: 10 }, (_, i) => makeLargeHunk(i + 1, 55));
    const prompts = buildRepoExtractionPrompts({
      repoName: "calibrated-repo",
      repoUrl: "https://github.com/dev/calibrated-repo",
      languages: { TypeScript: 45000 },
      dependencies: ["express", "zod"],
      canonicalSkills,
      hunks,
      repoFacts: {
        hasTestFiles: false,
        testFileCount: 0,
        authoredHunkCount: hunks.length,
        totalCodeFiles: 12,
      },
    });

    // 1. 4-band hard-ceiling anchors & Anti-Halo rule
    assert.equal(prompts.systemPrompt.includes("HARD CEILING <= 4"), true);
    assert.equal(prompts.systemPrompt.includes("HARD CEILING <= 5"), true);
    assert.equal(prompts.systemPrompt.includes("HARD CEILING <= 7"), true);
    assert.equal(prompts.systemPrompt.includes("ANTI-HALO & CALIBRATION RULE"), true);
    assert.equal(prompts.systemPrompt.includes("6,6,6,6,6"), true);
    assert.equal(prompts.systemPrompt.includes("7,7,7,7,7"), true);

    // 2. observedGaps placed immediately BEFORE the 5 numeric rubric score fields
    const observedGapsIdx = prompts.systemPrompt.indexOf('"observedGaps": {');
    const codeQualityIdx = prompts.systemPrompt.indexOf('"codeQuality": 0-10');
    const logicalIdx = prompts.systemPrompt.indexOf('"logicalProblemSolving": 0-10');
    const topicIdx = prompts.systemPrompt.indexOf('"topicDepth": 0-10');
    const rigorIdx = prompts.systemPrompt.indexOf('"engineeringRigor": 0-10');
    const archIdx = prompts.systemPrompt.indexOf('"architectureCreativity": 0-10');
    assert.equal(observedGapsIdx > 0, true);
    assert.equal(observedGapsIdx < codeQualityIdx, true);
    assert.equal(codeQualityIdx < logicalIdx, true);
    assert.equal(logicalIdx < topicIdx, true);
    assert.equal(topicIdx < rigorIdx, true);
    assert.equal(rigorIdx < archIdx, true);

    // 3. Compact 1-line REPO_FACTS injected in both full & compact prompts without exceeding 16,000 chars
    const expectedFactsLine =
      "REPO_FACTS: hasTestFiles=false, testFileCount=0, authoredHunks=10, codeFiles=12";
    assert.equal(expectedFactsLine.length < 150, true);
    assert.equal(prompts.userPrompt.includes(expectedFactsLine), true);
    assert.equal(prompts.compactUserPrompt.includes(expectedFactsLine), true);
    assert.equal(prompts.compactUserPrompt.length <= MAX_COMPACT_PROMPT_CHARS, true);
  });
});

describe("isRepoTestFile", () => {
  it("detects standard test paths/patterns and ignores regular source files or ignored dirs", () => {
    for (const testPath of [
      "src/app/module/github/__tests__/github.evidence.test.ts",
      "tests/unit/auth.py",
      "test/widget_test.dart",
      "src/services/auth.spec.ts",
      "pkg/worker/job_test.go",
      "app/test_pipeline.py",
    ]) {
      assert.equal(isRepoTestFile(testPath), true, `Expected test file: ${testPath}`);
    }

    for (const nonTestPath of [
      "src/services/contest.ts",
      "src/utils/testing_helpers.ts",
      "node_modules/pkg/test/a.js",
      "dist/a.test.js",
    ]) {
      assert.equal(isRepoTestFile(nonTestPath), false, `Expected non-test file: ${nonTestPath}`);
    }
  });
});

describe("rubric calibration schema & deterministic engineeringRigor guard", () => {
  const canonicalSkills: ICanonicalSkillRecord[] = [
    { id: "sk-ts", name: "TypeScript", aliases: ["TS"], category: "Language" },
  ];

  const hunks: IHunkEntry[] = [
    {
      hunkId: "HUNK_01",
      repoUrl: "https://github.com/dev/app",
      commitSha: "sha111",
      filePath: "src/service.ts",
      authoredLines: [10, 11, 12],
      minLine: 10,
      maxLine: 15,
      renderedBlock: "[HUNK_01] FILE: src/service.ts (lines 10-15)",
    },
    {
      hunkId: "HUNK_02",
      repoUrl: "https://github.com/dev/app",
      commitSha: "sha111",
      filePath: "src/worker.ts",
      authoredLines: [20, 21, 22],
      minLine: 20,
      maxLine: 25,
      renderedBlock: "[HUNK_02] FILE: src/worker.ts (lines 20-25)",
    },
  ];

  const gitMetrics: IRepoGitMetricsInput = {
    candidateCommits: 10,
    totalRepoCommits: 10,
    activeSpanDays: 14,
    lastAuthoredAt: new Date("2026-12-10T00:00:00Z"),
    authoredLinesTotal: 300,
    authoredFilesCount: 4,
    isSoloRepo: true,
  };

  const makePayload = (withObservedGaps: boolean) => ({
    repoSummary: "Built typed service and worker pipelines.",
    skills: [
      {
        canonicalSkillName: "TypeScript",
        rubric: {
          ...(withObservedGaps
            ? {
                observedGaps: {
                  codeQuality: "Minor duplication in helpers",
                  logicalProblemSolving: "Simple sequential handlers",
                  topicDepth: "Standard Zod and Express usage",
                  engineeringRigor: "No automated test files present",
                  architectureCreativity: "Straightforward 2-layer layout",
                },
              }
            : {}),
          codeQuality: 9,
          logicalProblemSolving: 7,
          topicDepth: 8,
          engineeringRigor: 9,
          architectureCreativity: 6,
        },
        dossier: {
          qualitySummary: "Clean TypeScript abstractions.",
          architecturalThinking: "Separates service and worker modules.",
          logicalDepth: "Solid validation and retry logic.",
          creativityHighlights: "Structured error mapping.",
          demonstratedConcepts: ["Strict Typing", "Async Workers"],
          limitations: ["Missing unit tests"],
        },
        evidences: [
          {
            hunkId: "HUNK_01",
            startLine: 10,
            endLine: 12,
            title: "Service handler",
            reasoning: "Typed request validation.",
          },
          {
            hunkId: "HUNK_02",
            startLine: 20,
            endLine: 22,
            title: "Worker loop",
            reasoning: "Async job execution.",
          },
        ],
      },
    ],
  });

  it("parses payloads both with and without observedGaps and caps engineeringRigor at 7 when repoFacts.hasTestFiles === false", () => {
    const parsedWithGaps = repoExtractionResponseSchema.parse(makePayload(true));
    const parsedWithoutGaps = repoExtractionResponseSchema.parse(makePayload(false));

    assert.equal(
      parsedWithGaps.skills[0]?.rubric.observedGaps?.engineeringRigor,
      "No automated test files present",
    );
    assert.equal(parsedWithoutGaps.skills[0]?.rubric.observedGaps, undefined);

    const untestedResult = validateAndScoreRepoExtraction({
      repoName: "app",
      repoUrl: "https://github.com/dev/app",
      extraction: parsedWithGaps,
      hunks,
      canonicalSkills,
      gitMetrics,
      repoFacts: {
        hasTestFiles: false,
        testFileCount: 0,
        authoredHunkCount: 2,
        totalCodeFiles: 4,
      },
      now: new Date("2026-12-15T00:00:00Z"),
    });

    assert.equal(untestedResult.skills.length, 1);
    const untestedSkill = untestedResult.skills[0]!;
    assert.deepEqual(untestedSkill.rubric, {
      codeQuality: 9,
      logicalProblemSolving: 7,
      topicDepth: 8,
      engineeringRigor: 7, // capped from 9 -> 7 because hasTestFiles === false
      architectureCreativity: 6,
    });
    assert.equal(Object.hasOwn(untestedSkill.rubric, "observedGaps"), false);
    // (9 + 7 + 8 + 7 + 6) / 50 * 75 = 37 / 50 * 75 = 55.5
    assert.equal(untestedSkill.rubricScore, 55.5);

    const testedResult = validateAndScoreRepoExtraction({
      repoName: "app",
      repoUrl: "https://github.com/dev/app",
      extraction: parsedWithoutGaps,
      hunks,
      canonicalSkills,
      gitMetrics,
      repoFacts: {
        hasTestFiles: true,
        testFileCount: 2,
        authoredHunkCount: 2,
        totalCodeFiles: 4,
      },
      now: new Date("2026-12-15T00:00:00Z"),
    });

    assert.equal(testedResult.skills.length, 1);
    assert.equal(testedResult.skills[0]!.rubric.engineeringRigor, 9);
    // (9 + 7 + 8 + 9 + 6) / 50 * 75 = 39 / 50 * 75 = 58.5
    assert.equal(testedResult.skills[0]!.rubricScore, 58.5);
  });
});

describe("extractAuthoredLanguages", () => {
  const makeHunk = (
    hunkId: string,
    filePath: string,
    authoredLines: number[],
  ): IHunkEntry => ({
    hunkId,
    repoUrl: "https://github.com/dev/monorepo",
    commitSha: "sha-mono",
    filePath,
    authoredLines,
    minLine: 1,
    maxLine: Math.max(1, authoredLines.length),
    renderedBlock: `[${hunkId}] FILE: ${filePath} (lines 1-${Math.max(1, authoredLines.length)})`,
  });

  it("detects Dart from .dart hunks and TypeScript from .ts/.tsx hunks ordered by authored line count, ignoring hunks without [A] lines", () => {
    const hunks: IHunkEntry[] = [
      makeHunk("HUNK_01", "MobileApp/lib/main.dart", [1, 2, 3, 4, 5]),
      makeHunk("HUNK_02", "frontend/src/App.tsx", [1, 2, 3, 4]),
      makeHunk("HUNK_03", "Backend/src/worker.ts", [1, 2, 3, 4, 5, 6]),
      makeHunk("HUNK_04", "scripts/legacy.py", []), // no [A] lines -> MUST be ignored
      makeHunk("HUNK_05", "README.md", [1, 2, 3]),
      makeHunk("HUNK_06", "package.json", [1, 2]),
      makeHunk("HUNK_07", ".ts", [1, 2]), // dotfile -> ignored
    ];

    // TypeScript has 4 + 6 = 10 authored lines, Dart has 5 authored lines
    assert.deepEqual(extractAuthoredLanguages(hunks), ["TypeScript", "Dart"]);
  });

  it("handles Windows paths, uppercase extensions, and deduplicates across mapped languages", () => {
    const hunks: IHunkEntry[] = [
      makeHunk("HUNK_01", "backend\\main.PY", [1, 2, 3, 4]),
      makeHunk("HUNK_02", "native\\engine.cpp", [1, 2, 3]),
      makeHunk("HUNK_03", "native\\engine.hpp", [1, 2]),
      makeHunk("HUNK_04", "android\\MainActivity.kt", [1, 2]),
      makeHunk("HUNK_05", "cmd\\server.go", [1]),
    ];

    assert.deepEqual(extractAuthoredLanguages(hunks), ["C++", "Python", "Kotlin", "Go"]);
  });
});

describe("monorepo prompt rules and 8-skill cap", () => {
  const canonicalSkills: ICanonicalSkillRecord[] = [
    { id: "sk-ts", name: "TypeScript", aliases: ["TS"], category: "Language" },
    { id: "sk-react", name: "React", aliases: ["ReactJS"], category: "Frontend" },
    { id: "sk-next", name: "Next.js", aliases: ["NextJS"], category: "Frontend" },
    { id: "sk-node", name: "Node.js", aliases: ["NodeJS"], category: "Backend" },
    { id: "sk-pg", name: "PostgreSQL", aliases: ["Postgres"], category: "Database" },
    { id: "sk-rest", name: "REST API", aliases: ["REST"], category: "Backend" },
    { id: "sk-flutter", name: "Flutter", aliases: [], category: "Mobile" },
    { id: "sk-dart", name: "Dart", aliases: [], category: "Language" },
    { id: "sk-git", name: "Git", aliases: [], category: "Tooling" },
  ];

  const monorepoHunks: IHunkEntry[] = [
    {
      hunkId: "HUNK_01",
      repoUrl: "https://github.com/dev/monorepo",
      commitSha: "sha-mono",
      filePath: "Backend/src/server.ts",
      authoredLines: [1, 2, 3, 4, 5, 6],
      minLine: 1,
      maxLine: 10,
      renderedBlock: "[HUNK_01] FILE: Backend/src/server.ts (lines 1-10)\n1 [A] import express from 'express';",
    },
    {
      hunkId: "HUNK_02",
      repoUrl: "https://github.com/dev/monorepo",
      commitSha: "sha-mono",
      filePath: "frontend/src/Dashboard.tsx",
      authoredLines: [1, 2, 3, 4],
      minLine: 1,
      maxLine: 10,
      renderedBlock: "[HUNK_02] FILE: frontend/src/Dashboard.tsx (lines 1-10)\n1 [A] export function Dashboard() {}",
    },
    {
      hunkId: "HUNK_03",
      repoUrl: "https://github.com/dev/monorepo",
      commitSha: "sha-mono",
      filePath: "MobileApp/lib/home_screen.dart",
      authoredLines: [1, 2, 3, 4, 5],
      minLine: 1,
      maxLine: 10,
      renderedBlock: "[HUNK_03] FILE: MobileApp/lib/home_screen.dart (lines 1-10)\n1 [A] class HomeScreen extends StatelessWidget {}",
    },
    {
      hunkId: "HUNK_04",
      repoUrl: "https://github.com/dev/monorepo",
      commitSha: "sha-mono",
      filePath: "MobileApp/lib/api_client.dart",
      authoredLines: [1, 2, 3],
      minLine: 1,
      maxLine: 10,
      renderedBlock: "[HUNK_04] FILE: MobileApp/lib/api_client.dart (lines 1-10)\n1 [A] Future<void> fetchJobs() async {}",
    },
  ];

  it("injects authoredLanguages in REPO_FACTS for both full and compact prompts and includes pairing + anti-noise rules in systemPrompt", () => {
    const promptsWithFacts = buildRepoExtractionPrompts({
      repoName: "monorepo",
      repoUrl: "https://github.com/dev/monorepo",
      languages: { TypeScript: 50000, Dart: 30000 },
      dependencies: ["express", "react", "next", "flutter"],
      canonicalSkills,
      hunks: monorepoHunks,
      repoFacts: {
        hasTestFiles: true,
        testFileCount: 2,
        authoredHunkCount: monorepoHunks.length,
        totalCodeFiles: 12,
      },
    });

    assert.equal(promptsWithFacts.userPrompt.includes("authoredLanguages=TypeScript,Dart"), true);
    assert.equal(promptsWithFacts.compactUserPrompt.includes("authoredLanguages=TypeScript,Dart"), true);
    assert.equal(promptsWithFacts.compactUserPrompt.length <= MAX_COMPACT_PROMPT_CHARS, true);

    assert.equal(promptsWithFacts.systemPrompt.includes("Emit at most 8 primary skills"), true);
    assert.equal(
      promptsWithFacts.systemPrompt.includes("FRAMEWORK + UNDERLYING LANGUAGE PAIRING RULE"),
      true,
    );
    assert.equal(promptsWithFacts.systemPrompt.includes("Flutter in .dart files -> also emit Dart"), true);
    assert.equal(promptsWithFacts.systemPrompt.includes("ANTI-DOMAIN-NOISE RULE FOR TOOLING SKILLS"), true);
    assert.equal(promptsWithFacts.systemPrompt.includes("Do NOT emit Git"), true);

    const promptsWithoutFacts = buildRepoExtractionPrompts({
      repoName: "monorepo",
      repoUrl: "https://github.com/dev/monorepo",
      languages: { TypeScript: 50000, Dart: 30000 },
      dependencies: [],
      canonicalSkills,
      hunks: monorepoHunks,
    });

    assert.equal(
      promptsWithoutFacts.userPrompt.includes("REPO_FACTS: authoredLanguages=TypeScript,Dart"),
      true,
    );
    assert.equal(
      promptsWithoutFacts.compactUserPrompt.includes("REPO_FACTS: authoredLanguages=TypeScript,Dart"),
      true,
    );
    assert.equal(promptsWithoutFacts.compactUserPrompt.length <= MAX_COMPACT_PROMPT_CHARS, true);
  });

  it("raises per-repo cap to 8 and validates an 8-skill monorepo payload including both Flutter and Dart", () => {
    assert.equal(MAX_PRIMARY_SKILLS_PER_REPO, 8);

    const makeSkillEntry = (name: string, hunkIds: [string, string]) => ({
      canonicalSkillName: name,
      rubric: {
        codeQuality: 8,
        logicalProblemSolving: 7,
        topicDepth: 8,
        engineeringRigor: 7,
        architectureCreativity: 7,
      },
      dossier: {
        qualitySummary: `Clean ${name} implementation in monorepo.`,
        architecturalThinking: `Modular ${name} boundary design.`,
        logicalDepth: `Handles edge cases cleanly in ${name}.`,
        creativityHighlights: `Structured ${name} abstractions.`,
        demonstratedConcepts: [`${name} Core`],
        limitations: [],
      },
      evidences: [
        {
          hunkId: hunkIds[0],
          startLine: 1,
          endLine: 3,
          title: `${name} primary evidence`,
          reasoning: `Demonstrates ${name} in authored lines.`,
        },
        {
          hunkId: hunkIds[1],
          startLine: 1,
          endLine: 3,
          title: `${name} secondary evidence`,
          reasoning: `Demonstrates ${name} across another module.`,
        },
      ],
    });

    const eightSkillPayload = {
      repoSummary: "Full-stack TypeScript web + Node.js backend + Flutter/Dart mobile monorepo.",
      skills: [
        makeSkillEntry("TypeScript", ["HUNK_01", "HUNK_02"]),
        makeSkillEntry("React", ["HUNK_02", "HUNK_01"]),
        makeSkillEntry("Next.js", ["HUNK_02", "HUNK_01"]),
        makeSkillEntry("Node.js", ["HUNK_01", "HUNK_02"]),
        makeSkillEntry("PostgreSQL", ["HUNK_01", "HUNK_02"]),
        makeSkillEntry("REST API", ["HUNK_01", "HUNK_04"]),
        makeSkillEntry("Flutter", ["HUNK_03", "HUNK_04"]),
        makeSkillEntry("Dart", ["HUNK_03", "HUNK_04"]),
      ],
    };

    const parsed = repoExtractionResponseSchema.parse(eightSkillPayload);
    const validated = validateAndScoreRepoExtraction({
      repoName: "monorepo",
      repoUrl: "https://github.com/dev/monorepo",
      extraction: parsed,
      hunks: monorepoHunks,
      canonicalSkills,
      gitMetrics: {
        candidateCommits: 18,
        totalRepoCommits: 20,
        activeSpanDays: 25,
        lastAuthoredAt: new Date("2026-12-10T00:00:00Z"),
        authoredLinesTotal: 600,
        authoredFilesCount: 12,
        isSoloRepo: true,
      },
      now: new Date("2026-12-15T00:00:00Z"),
    });

    assert.equal(validated.skills.length, 8);
    assert.equal(validated.skills.some((s) => s.skillName === "Flutter"), true);
    assert.equal(validated.skills.some((s) => s.skillName === "Dart"), true);

    const nineSkillResult = repoExtractionResponseSchema.safeParse({
      ...eightSkillPayload,
      skills: [...eightSkillPayload.skills, makeSkillEntry("Git", ["HUNK_01", "HUNK_02"])],
    });
    assert.equal(nineSkillResult.success, false);
  });
});

describe("monorepo skill-scoped test guard, authoredSubstance differentiation, and anti-inflation prompt", () => {
  const canonicalSkills: ICanonicalSkillRecord[] = [
    { id: "sk-ts", name: "TypeScript", aliases: ["TS"], category: "Language" },
    { id: "sk-react", name: "React", aliases: [], category: "Frontend" },
    { id: "sk-dart", name: "Dart", aliases: [], category: "Language" },
    { id: "sk-py", name: "Python", aliases: [], category: "Language" },
  ];

  const makeRichHunk = (
    hunkId: string,
    filePath: string,
    authoredLineCount: number,
  ): IHunkEntry => {
    const authoredLines = Array.from({ length: authoredLineCount }, (_, i) => i + 1);
    return {
      hunkId,
      repoUrl: "https://github.com/dev/monorepo",
      commitSha: "sha-diff",
      filePath,
      authoredLines,
      minLine: 1,
      maxLine: authoredLineCount,
      renderedBlock: [
        `[${hunkId}] FILE: ${filePath} (lines 1-${authoredLineCount})`,
        ...authoredLines.map((ln) => `${ln} [A] const line_${ln} = ${ln};`),
      ].join("\n"),
    };
  };

  it("caps engineeringRigor at 7 for untested MobileApp/frontend workspaces while preserving 9 for tested Backend workspace, and matches root-layout language family", () => {
    const hunks: IHunkEntry[] = [
      makeRichHunk("HUNK_01", "Backend/src/services/auth.ts", 60),
      makeRichHunk("HUNK_02", "Backend/src/workers/sync.ts", 60),
      makeRichHunk("HUNK_03", "frontend/src/components/Card.tsx", 30),
      makeRichHunk("HUNK_04", "frontend/src/hooks/useData.ts", 30),
      makeRichHunk("HUNK_05", "MobileApp/lib/main.dart", 15),
      makeRichHunk("HUNK_06", "MobileApp/lib/utils/uri_helper.dart", 10),
    ];

    const makeSkill = (name: string, h1: string, h2: string) => ({
      canonicalSkillName: name,
      rubric: {
        codeQuality: 7,
        logicalProblemSolving: 7,
        topicDepth: 7,
        engineeringRigor: 9,
        architectureCreativity: 7,
      },
      dossier: {
        qualitySummary: `Clean ${name} implementation.`,
        architecturalThinking: `Modular ${name} structure.`,
        logicalDepth: `Handles edge cases in ${name}.`,
        creativityHighlights: `Structured ${name} abstractions.`,
        demonstratedConcepts: [`${name} Pattern`],
        limitations: [],
      },
      evidences: [
        { hunkId: h1, startLine: 1, endLine: 10, title: `${name} A`, reasoning: "Authored logic." },
        { hunkId: h2, startLine: 1, endLine: 10, title: `${name} B`, reasoning: "Authored module." },
      ],
    });

    const result = validateAndScoreRepoExtraction({
      repoName: "monorepo",
      repoUrl: "https://github.com/dev/monorepo",
      hunks,
      canonicalSkills,
      gitMetrics: {
        candidateCommits: 20,
        totalRepoCommits: 25,
        activeSpanDays: 30,
        lastAuthoredAt: new Date("2026-12-10T00:00:00Z"),
        authoredLinesTotal: 800,
        authoredFilesCount: 16,
        isSoloRepo: true,
      },
      repoFacts: {
        hasTestFiles: true,
        testFileCount: 1,
        authoredHunkCount: hunks.length,
        totalCodeFiles: 16,
        testFilePaths: ["Backend/src/app/module/github/__tests__/github.evidence.test.ts"],
      },
      now: new Date("2026-12-15T00:00:00Z"),
      extraction: {
        repoSummary: "Full-stack monorepo with Backend tests only.",
        skills: [
          makeSkill("TypeScript", "HUNK_01", "HUNK_02"),
          makeSkill("React", "HUNK_03", "HUNK_04"),
          makeSkill("Dart", "HUNK_05", "HUNK_06"),
        ],
      },
    });

    const tsSkill = result.skills.find((s) => s.skillName === "TypeScript");
    const reactSkill = result.skills.find((s) => s.skillName === "React");
    const dartSkill = result.skills.find((s) => s.skillName === "Dart");

    assert.ok(tsSkill);
    assert.ok(reactSkill);
    assert.ok(dartSkill);
    assert.equal(tsSkill.rubric.engineeringRigor, 9);
    assert.equal(reactSkill.rubric.engineeringRigor, 7);
    assert.equal(dartSkill.rubric.engineeringRigor, 7);

    // Root-level layout: test/widget_test.dart unlocks Dart, NOT Python
    assert.equal(
      hasSkillScopedTests(dartSkill.evidences.map((e) => ({ ...e, filePath: "lib/main.dart" })), {
        hasTestFiles: true,
        testFileCount: 1,
        authoredHunkCount: 2,
        totalCodeFiles: 4,
        testFilePaths: ["test/widget_test.dart"],
      }),
      true,
    );
    assert.equal(
      hasSkillScopedTests(
        [{ ...dartSkill.evidences[0]!, filePath: "src/pipeline.py" }],
        {
          hasTestFiles: true,
          testFileCount: 1,
          authoredHunkCount: 2,
          totalCodeFiles: 4,
          testFilePaths: ["test/widget_test.dart"],
        },
      ),
      false,
    );
  });

  it("differentiates authoredSubstance across heavily-authored and lightly-authored skills in the same monorepo", () => {
    const hunks: IHunkEntry[] = [
      makeRichHunk("HUNK_01", "Backend/src/a.ts", 120),
      makeRichHunk("HUNK_02", "Backend/src/b.ts", 120),
      makeRichHunk("HUNK_03", "Backend/src/c.ts", 100),
      makeRichHunk("HUNK_04", "Backend/src/d.ts", 60),
      makeRichHunk("HUNK_05", "MobileApp/lib/helper.dart", 15),
      makeRichHunk("HUNK_06", "MobileApp/lib/config.dart", 10),
    ];

    const result = validateAndScoreRepoExtraction({
      repoName: "monorepo",
      repoUrl: "https://github.com/dev/monorepo",
      hunks,
      canonicalSkills,
      gitMetrics: {
        candidateCommits: 22,
        totalRepoCommits: 25,
        activeSpanDays: 30,
        lastAuthoredAt: new Date("2026-12-10T00:00:00Z"),
        authoredLinesTotal: 1200,
        authoredFilesCount: 18,
        isSoloRepo: true,
      },
      now: new Date("2026-12-15T00:00:00Z"),
      extraction: {
        repoSummary: "Monorepo dominated by Backend TypeScript with light Dart utilities.",
        skills: [
          {
            canonicalSkillName: "TypeScript",
            rubric: {
              codeQuality: 7,
              logicalProblemSolving: 7,
              topicDepth: 7,
              engineeringRigor: 7,
              architectureCreativity: 7,
            },
            dossier: {
              qualitySummary: "Strong TypeScript backend services.",
              architecturalThinking: "Modular layered services.",
              logicalDepth: "Multi-step async orchestration.",
              creativityHighlights: "Clean pipeline abstractions.",
              demonstratedConcepts: ["Async Pipelines", "Validation"],
              limitations: [],
            },
            evidences: [
              { hunkId: "HUNK_01", startLine: 1, endLine: 50, title: "Service A", reasoning: "Core TS logic." },
              { hunkId: "HUNK_02", startLine: 1, endLine: 50, title: "Service B", reasoning: "Worker TS logic." },
            ],
          },
          {
            canonicalSkillName: "Dart",
            rubric: {
              codeQuality: 7,
              logicalProblemSolving: 7,
              topicDepth: 7,
              engineeringRigor: 7,
              architectureCreativity: 7,
            },
            dossier: {
              qualitySummary: "Clean Dart utility helpers.",
              architecturalThinking: "Simple mobile helpers.",
              logicalDepth: "URI parsing and config constants.",
              creativityHighlights: "Readable utility functions.",
              demonstratedConcepts: ["URI Helpers", "Config Mapping"],
              limitations: [],
            },
            evidences: [
              { hunkId: "HUNK_05", startLine: 1, endLine: 10, title: "Helper", reasoning: "Dart helper." },
              { hunkId: "HUNK_06", startLine: 1, endLine: 10, title: "Config", reasoning: "Dart config." },
            ],
          },
        ],
      },
    });

    const tsSkill = result.skills.find((s) => s.skillName === "TypeScript");
    const dartSkill = result.skills.find((s) => s.skillName === "Dart");
    assert.ok(tsSkill);
    assert.ok(dartSkill);

    assert.equal(tsSkill.gitMetrics.authoredSubstance > dartSkill.gitMetrics.authoredSubstance, true);
    assert.equal(tsSkill.gitMetrics.total > dartSkill.gitMetrics.total, true);
    assert.equal(dartSkill.gitMetrics.authoredSubstance > 0, true);
    assert.equal(dartSkill.gitMetrics.authoredSubstance <= 8, true);
    assert.equal(tsSkill.gitMetrics.total <= 25, true);
  });

  it("injects testDirs in REPO_FACTS for both full and compact prompts <= 16,000 chars and includes anti-inflation calibration rules in systemPrompt", () => {
    const hunks = Array.from({ length: 10 }, (_, i) =>
      makeRichHunk(`HUNK_${String(i + 1).padStart(2, "0")}`, `Backend/src/m${i + 1}.ts`, 45),
    );
    hunks.push(makeRichHunk("HUNK_11", "MobileApp/lib/app.dart", 12));

    assert.equal(
      extractTestDirsSummary([
        "Backend/src/__tests__/a.test.ts",
        "backend/tests/b.test.ts",
        "test/widget_test.dart",
      ]),
      "Backend,test",
    );
    assert.equal(extractTestDirsSummary([]), "none");

    const prompts = buildRepoExtractionPrompts({
      repoName: "monorepo",
      repoUrl: "https://github.com/dev/monorepo",
      languages: { TypeScript: 50000, Dart: 5000 },
      dependencies: ["express", "flutter"],
      canonicalSkills,
      hunks,
      repoFacts: {
        hasTestFiles: true,
        testFileCount: 1,
        authoredHunkCount: hunks.length,
        totalCodeFiles: 15,
        testFilePaths: ["Backend/src/__tests__/a.test.ts"],
      },
    });

    assert.equal(prompts.userPrompt.includes("testDirs=Backend"), true);
    assert.equal(prompts.compactUserPrompt.includes("testDirs=Backend"), true);
    assert.equal(prompts.compactUserPrompt.length <= MAX_COMPACT_PROMPT_CHARS, true);

    assert.equal(prompts.systemPrompt.includes("6-7 is the standard score for solid, clean production code"), true);
    assert.equal(prompts.systemPrompt.includes("9-10 is RARE"), true);
    assert.equal(prompts.systemPrompt.includes("5-7, NOT 8-9"), true);
    assert.equal(prompts.systemPrompt.includes("STRICT PER-SKILL ISOLATION"), true);
    assert.equal(prompts.systemPrompt.includes("9,9,9,9,9"), true);
    assert.equal(prompts.systemPrompt.includes("relies on external APIs"), true);
    assert.equal(prompts.systemPrompt.includes("testDirs"), true);

    const noTestPrompts = buildRepoExtractionPrompts({
      repoName: "monorepo-notests",
      repoUrl: "https://github.com/dev/monorepo-notests",
      languages: { TypeScript: 50000 },
      dependencies: [],
      canonicalSkills,
      hunks,
      repoFacts: {
        hasTestFiles: false,
        testFileCount: 0,
        authoredHunkCount: hunks.length,
        totalCodeFiles: 15,
        testFilePaths: [],
      },
    });
    assert.equal(noTestPrompts.userPrompt.includes("testDirs=none"), true);
    assert.equal(noTestPrompts.compactUserPrompt.includes("testDirs=none"), true);
    assert.equal(noTestPrompts.compactUserPrompt.length <= MAX_COMPACT_PROMPT_CHARS, true);
  });
});

describe("detectCandidateSkills and workspace-balanced round-robin packing", () => {
  const canonicalSkills: ICanonicalSkillRecord[] = [
    { id: "sk-ts", name: "TypeScript", aliases: ["TS"], category: "Language" },
    { id: "sk-dart", name: "Dart", aliases: [], category: "Language" },
    { id: "sk-flutter", name: "Flutter", aliases: [], category: "Mobile" },
    { id: "sk-react", name: "React", aliases: [], category: "Frontend" },
    { id: "sk-node", name: "Node.js", aliases: ["NodeJS"], category: "Backend" },
  ];

  it("detects authored languages + frameworks from [A] lines while ignoring 0-[A] hunks and [C]-only context", () => {
    const hunks: IHunkEntry[] = [
      {
        hunkId: "HUNK_01",
        repoUrl: "https://github.com/dev/mono",
        commitSha: "sha1",
        filePath: "MobileApp/lib/home.dart",
        authoredLines: [2, 3, 4],
        minLine: 1,
        maxLine: 4,
        renderedBlock: [
          "[HUNK_01] FILE: MobileApp/lib/home.dart (lines 1-4)",
          "1 [C] // context line",
          "2 [A] import 'package:flutter/material.dart';",
          "3 [A] import 'package:dio/dio.dart';",
          "4 [A] class HomeScreen extends StatelessWidget { final dio = Dio(); }",
        ].join("\n"),
      },
      {
        hunkId: "HUNK_02",
        repoUrl: "https://github.com/dev/mono",
        commitSha: "sha1",
        filePath: "frontend/src/app/dashboard/page.tsx",
        authoredLines: [1, 2, 3],
        minLine: 1,
        maxLine: 3,
        renderedBlock: [
          "[HUNK_02] FILE: frontend/src/app/dashboard/page.tsx (lines 1-3)",
          "1 [A] import { useState } from 'react';",
          "2 [A] import Link from 'next/link';",
          "3 [A] export default function Page() { const [x] = useState(0); return <div className=\"flex px-4 bg-slate-900\" />; }",
        ].join("\n"),
      },
      {
        hunkId: "HUNK_03",
        repoUrl: "https://github.com/dev/mono",
        commitSha: "sha1",
        filePath: "Backend/src/services/user.service.ts",
        authoredLines: [2, 3, 4],
        minLine: 1,
        maxLine: 4,
        renderedBlock: [
          "[HUNK_03] FILE: Backend/src/services/user.service.ts (lines 1-4)",
          "1 [C] import mongoose from 'mongoose';", // context-only -> MUST NOT trigger MongoDB
          "2 [A] import express from 'express';",
          "3 [A] import { prisma } from '../lib/prisma';",
          "4 [A] export const listUsers = () => prisma.user.findMany();",
        ].join("\n"),
      },
      {
        hunkId: "HUNK_04",
        repoUrl: "https://github.com/dev/mono",
        commitSha: "sha1",
        filePath: "scripts/ignored.py",
        authoredLines: [], // 0 authored lines -> MUST be ignored
        minLine: 1,
        maxLine: 2,
        renderedBlock: [
          "[HUNK_04] FILE: scripts/ignored.py (lines 1-2)",
          "1 [C] import fastapi",
        ].join("\n"),
      },
    ];

    const detected = detectCandidateSkills(hunks);
    assert.equal(detected.includes("TypeScript"), true);
    assert.equal(detected.includes("Dart"), true);
    assert.equal(detected.includes("Flutter"), true);
    assert.equal(detected.includes("React"), true);
    assert.equal(detected.includes("Next.js"), true);
    assert.equal(detected.includes("Express"), true);
    assert.equal(detected.includes("Node.js"), true);
    assert.equal(detected.includes("Prisma"), true);
    assert.equal(detected.includes("REST API"), true);
    assert.equal(detected.includes("Tailwind CSS"), true);
    assert.equal(detected.includes("MongoDB"), false);
    assert.equal(detected.includes("Python"), false);

    const prompts = buildRepoExtractionPrompts({
      repoName: "mono",
      repoUrl: "https://github.com/dev/mono",
      languages: { TypeScript: 40000, Dart: 20000 },
      dependencies: ["express", "react", "flutter"],
      canonicalSkills,
      hunks,
    });

    const expectedChecklist = `detectedSkills=${detected.join(",")}`;
    assert.equal(prompts.userPrompt.includes(expectedChecklist), true);
    assert.equal(prompts.compactUserPrompt.includes(expectedChecklist), true);
    assert.equal(prompts.compactUserPrompt.length <= MAX_COMPACT_PROMPT_CHARS, true);
    assert.equal(prompts.systemPrompt.includes("MANDATORY SKILL CHECKLIST RULE"), true);
    assert.equal(
      prompts.systemPrompt.includes("does NOT forbid citing the same .dart or .ts hunk"),
      true,
    );
  });

  it("interleaves monorepo workspaces round-robin so Backend cannot starve frontend or MobileApp in compact or full prompts", () => {
    const makeWorkspaceHunk = (
      idx: number,
      filePath: string,
      lineCount: number,
    ): IHunkEntry => {
      const hunkId = `HUNK_${String(idx).padStart(2, "0")}`;
      const authoredLines = Array.from({ length: lineCount }, (_, i) => i + 1);
      const bodyLines = authoredLines.map(
        (ln) =>
          `${ln} [A] export async function run_${idx}_${ln}() { return await Promise.resolve("${"z".repeat(40)}"); }`,
      );
      return {
        hunkId,
        repoUrl: "https://github.com/dev/mono-pack",
        commitSha: "sha-pack",
        filePath,
        authoredLines,
        minLine: 1,
        maxLine: lineCount,
        renderedBlock: [`[${hunkId}] FILE: ${filePath} (lines 1-${lineCount})`, ...bodyLines].join(
          "\n",
        ),
      };
    };

    // 24 large Backend hunks first (~91,000 chars > 76,000 full budget),
    // followed by 2 frontend hunks and 2 MobileApp hunks at the very end of the raw list.
    const hunks: IHunkEntry[] = [
      ...Array.from({ length: 24 }, (_, i) =>
        makeWorkspaceHunk(i + 1, `Backend/src/services/service_${i + 1}.service.ts`, 35),
      ),
      makeWorkspaceHunk(25, "frontend/src/components/SkillGraph.tsx", 30),
      makeWorkspaceHunk(26, "frontend/src/hooks/useGithubSync.ts", 30),
      makeWorkspaceHunk(27, "MobileApp/lib/services/auth_service.dart", 30),
      makeWorkspaceHunk(28, "MobileApp/lib/screens/dashboard_screen.dart", 30),
    ];

    const balanced = orderHunksBalancedByWorkspace(hunks);
    const firstThreeWorkspaces = balanced
      .slice(0, 3)
      .map((h) => h.filePath.split("/")[0]);
    assert.equal(new Set(firstThreeWorkspaces).size, 3);

    const prompts = buildRepoExtractionPrompts({
      repoName: "mono-pack",
      repoUrl: "https://github.com/dev/mono-pack",
      languages: { TypeScript: 90000, Dart: 30000 },
      dependencies: ["express", "react", "flutter"],
      canonicalSkills,
      hunks,
    });

    assert.equal(prompts.userPrompt.length <= MAX_PROMPT_CHARS, true);
    assert.equal(prompts.compactUserPrompt.length <= MAX_COMPACT_PROMPT_CHARS, true);

    // Compact prompt MUST include Backend/, frontend/, AND MobileApp/ hunks
    assert.equal(prompts.compactUserPrompt.includes("FILE: Backend/"), true);
    assert.equal(prompts.compactUserPrompt.includes("FILE: frontend/"), true);
    assert.equal(prompts.compactUserPrompt.includes("FILE: MobileApp/"), true);

    // Full prompt MUST also include all three workspaces despite Backend exceeding 76k alone
    assert.equal(prompts.userPrompt.includes("FILE: Backend/"), true);
    assert.equal(prompts.userPrompt.includes("FILE: frontend/"), true);
    assert.equal(prompts.userPrompt.includes("FILE: MobileApp/"), true);

    // Every packed hunk in compactUserPrompt matches its exact intact renderedBlock
    const compactIds = [...prompts.compactUserPrompt.matchAll(/^\[(HUNK_\d+)\] FILE:/gm)].map(
      (m) => m[1]!,
    );
    assert.equal(compactIds.length >= 3, true);
    for (const id of compactIds) {
      const original = hunks.find((h) => h.hunkId === id);
      assert.ok(original);
      assert.equal(prompts.compactUserPrompt.includes(original.renderedBlock), true);
    }

    // Flat root-level repo without subdirectories balances by language/extension
    const flatHunks: IHunkEntry[] = [
      makeWorkspaceHunk(1, "alpha.ts", 20),
      makeWorkspaceHunk(2, "beta.ts", 20),
      makeWorkspaceHunk(3, "gamma.dart", 20),
      makeWorkspaceHunk(4, "delta.py", 20),
    ];
    const flatBalanced = orderHunksBalancedByWorkspace(flatHunks);
    const firstThreeExtensions = flatBalanced
      .slice(0, 3)
      .map((h) => h.filePath.split(".").pop());
    assert.equal(new Set(firstThreeExtensions).size, 3);
  });

  it("detects HTML/CSS from authored .html/.css/.scss hunks and ignores .min.css or 0-[A] hunks", () => {
    const makeStaticHunk = (
      hunkId: string,
      filePath: string,
      authoredLines: number[],
      line: string,
    ): IHunkEntry => ({
      hunkId,
      repoUrl: "https://github.com/dev/static-site",
      commitSha: "sha-static",
      filePath,
      authoredLines,
      minLine: 1,
      maxLine: 1,
      renderedBlock: `[${hunkId}] FILE: ${filePath} (lines 1-1)\n1 ${authoredLines.length > 0 ? "[A]" : "[C]"} ${line}`,
    });

    // Authored HTML + CSS/SCSS -> emits HTML/CSS in detectCandidateSkills, NOT extractAuthoredLanguages
    const authoredStatic = [
      makeStaticHunk("HUNK_01", "index.html", [1], "<main><h1>Hello</h1></main>"),
      makeStaticHunk("HUNK_02", "styles/main.css", [1], ".hero { display: grid; }"),
      makeStaticHunk("HUNK_03", "styles/theme.scss", [1], "$accent: #f97316;"),
    ];
    assert.equal(detectCandidateSkills(authoredStatic).includes("HTML/CSS"), true);
    assert.equal(extractAuthoredLanguages(authoredStatic).includes("HTML/CSS"), false);

    // Minified CSS, ignored vendor dir, or 0-[A] hunks -> MUST NOT emit HTML/CSS
    const nonAuthoredOrMinified = [
      makeStaticHunk("HUNK_01", "dist/styles.min.css", [1], "body{margin:0}"),
      makeStaticHunk("HUNK_02", "assets/bundle.min.css", [1], ".a{color:#fff}"),
      makeStaticHunk("HUNK_03", "node_modules/pkg/theme.css", [1], ".x{padding:0}"),
      makeStaticHunk("HUNK_04", "about.html", [], "<section>Not authored</section>"),
      makeStaticHunk("HUNK_05", "styles/base.css", [], "body { margin: 0; }"),
    ];
    assert.equal(detectCandidateSkills(nonAuthoredOrMinified).includes("HTML/CSS"), false);
  });
});

describe("stack-agnostic repoStackHints, manifest selection, and DevOps/modern frontend support", () => {
  it("extractRepoStackHints parses major ecosystem manifests + treePaths safely and caps at 15 hints", () => {
    const hints = extractRepoStackHints(
      [
        {
          path: "frontend/package.json",
          content: JSON.stringify({
            dependencies: {
              react: "^19.0.0",
              next: "^15.0.0",
              "@prisma/client": "^6.0.0",
              pg: "^8.11.0",
              redis: "^4.6.0",
            },
            devDependencies: {
              tailwindcss: "^4.0.0",
            },
          }),
        },
        {
          path: "ml/requirements.txt",
          content: [
            "# ML dependencies",
            "fastapi==0.115.0",
            "torch>=2.3.0",
            "scikit_learn>=1.5.0",
            "langchain==0.3.0",
          ].join("\n"),
        },
        {
          path: "ml-alt/pyproject.toml",
          content: '[project]\ndependencies = ["django>=5.0", "pandas>=2.2"]',
        },
        {
          path: "mobile/pubspec.yaml",
          content: [
            "dependencies:",
            "  flutter:",
            "    sdk: flutter",
            "  dio: ^5.4.0",
            "  flutter_bloc: ^8.1.0",
          ].join("\n"),
        },
        {
          path: "services/pom.xml",
          content: "<dependency><artifactId>spring-boot-starter-web</artifactId></dependency>",
        },
        {
          path: "go-svc/go.mod",
          content: "require github.com/gin-gonic/gin v1.10.0",
        },
        {
          path: "rust-svc/Cargo.toml",
          content: '[dependencies]\naxum = "0.7"\ntokio = { version = "1", features = ["full"] }',
        },
        {
          path: "php-svc/composer.json",
          content: JSON.stringify({ require: { "laravel/framework": "^11.0" } }),
        },
        {
          path: "dotnet-svc/App.csproj",
          content: '<PackageReference Include="Microsoft.AspNetCore.OpenApi" Version="8.0.0" />',
        },
        {
          path: "broken/package.json",
          content: "{not valid json!!!",
        },
        {
          path: "broken/composer.json",
          content: "{also broken",
        },
      ],
      [
        "Dockerfile",
        "docker-compose.yml",
        ".github/workflows/ci.yml",
        "infra/main.tf",
        "prisma/schema.prisma",
        "node_modules/ignored/Dockerfile",
      ],
    );

    assert.equal(hints.length, 15);
    assert.equal(hints.includes("React"), true);
    assert.equal(hints.includes("Next.js"), true);
    assert.equal(hints.includes("Prisma"), true);
    assert.equal(hints.includes("FastAPI"), true);
    assert.equal(hints.includes("PyTorch"), true);
    assert.equal(hints.includes("Scikit-learn"), true);

    const infraOnlyHints = extractRepoStackHints(
      [{ path: "broken/package.json", content: "{bad" }],
      [
        "deploy/Dockerfile.prod",
        "docker-compose.yml",
        ".github/workflows/deploy.yaml",
        "infra/vpc.tf",
        "db/schema.prisma",
      ],
    );
    assert.deepEqual(infraOnlyHints, ["Docker", "GitHub Actions", "Terraform", "Prisma"]);

    const jvmAndMobileHints = extractRepoStackHints([
      {
        path: "mobile/pubspec.yaml",
        content: "dependencies:\n  flutter:\n    sdk: flutter\n  dio: ^5.0.0\n  riverpod: ^2.5.0",
      },
      {
        path: "android/build.gradle.kts",
        content: 'implementation("androidx.compose.ui:ui:1.7.0")',
      },
      {
        path: "api/pom.xml",
        content: "<artifactId>spring-boot-starter-data-jpa</artifactId><artifactId>hibernate-core</artifactId>",
      },
      {
        path: "go/go.mod",
        content: "require (\n  github.com/gofiber/fiber/v2 v2.52.0\n  gorm.io/gorm v1.25.0\n)",
      },
      {
        path: "php/composer.json",
        content: JSON.stringify({ require: { "symfony/console": "^7.0" } }),
      },
      {
        path: "dotnet/Api.csproj",
        content: '<PackageReference Include="Microsoft.EntityFrameworkCore" Version="8.0.0" />',
      },
    ]);
    for (const expected of [
      "Flutter",
      "REST API",
      "Riverpod",
      "Jetpack Compose",
      "Spring Boot",
      "Hibernate",
      "Fiber",
      "GORM",
      "Symfony",
      "Entity Framework",
    ]) {
      assert.equal(jvmAndMobileHints.includes(expected), true, `Expected hint: ${expected}`);
    }
  });

  it("selectManifestPaths prioritizes root and 1-level workspace manifests up to 6 while excluding ignored/test dirs", () => {
    const selected = selectManifestPaths(
      [
        "node_modules/pkg/package.json",
        "dist/package.json",
        "Backend/__tests__/fixtures/package.json",
        "deep/nested/sub/package.json",
        "Backend/package.json",
        "MobileApp/pubspec.yaml",
        "ml/requirements.txt",
        "go-svc/go.mod",
        "rust-svc/Cargo.toml",
        "package.json",
      ],
      6,
    );

    assert.equal(selected.length, 6);
    assert.equal(selected[0], "package.json");
    assert.equal(selected.includes("Backend/package.json"), true);
    assert.equal(selected.includes("MobileApp/pubspec.yaml"), true);
    assert.equal(selected.includes("ml/requirements.txt"), true);
    assert.equal(selected.includes("go-svc/go.mod"), true);
    assert.equal(selected.includes("rust-svc/Cargo.toml"), true);
    assert.equal(selected.includes("deep/nested/sub/package.json"), false);
    assert.equal(selected.some((p) => p.includes("node_modules") || p.includes("__tests__")), false);
  });

  it("injects repoStackHints into full and compact prompts <= 16,000 chars and includes Minimum Floor + Multi-Contributor rules", () => {
    const canonicalSkills: ICanonicalSkillRecord[] = [
      { id: "sk-py", name: "Python", aliases: [], category: "Language" },
      { id: "sk-fa", name: "FastAPI", aliases: [], category: "Backend" },
      { id: "sk-dk", name: "Docker", aliases: [], category: "DevOps" },
    ];
    const hunks: IHunkEntry[] = [
      {
        hunkId: "HUNK_01",
        repoUrl: "https://github.com/dev/polyglot",
        commitSha: "sha-poly",
        filePath: "api/main.py",
        authoredLines: [1, 2],
        minLine: 1,
        maxLine: 2,
        renderedBlock: "[HUNK_01] FILE: api/main.py (lines 1-2)\n1 [A] from fastapi import FastAPI\n2 [A] app = FastAPI()",
      },
    ];

    const stackHints = [
      "FastAPI",
      "PyTorch",
      "PostgreSQL",
      "Redis",
      "Docker",
      "GitHub Actions",
      "Terraform",
    ];

    const prompts = buildRepoExtractionPrompts({
      repoName: "polyglot",
      repoUrl: "https://github.com/dev/polyglot",
      languages: { Python: 50000 },
      dependencies: ["fastapi", "torch"],
      canonicalSkills,
      hunks,
      repoFacts: {
        hasTestFiles: false,
        testFileCount: 0,
        authoredHunkCount: 1,
        totalCodeFiles: 5,
        authoredLanguages: ["Python"],
        detectedSkills: ["Python"],
        repoStackHints: stackHints,
      },
    });

    assert.equal(prompts.userPrompt.includes(`repoStackHints=${stackHints.join(",")}`), true);
    assert.equal(prompts.compactUserPrompt.includes(`repoStackHints=${stackHints.join(",")}`), true);
    assert.equal(prompts.compactUserPrompt.length <= MAX_COMPACT_PROMPT_CHARS, true);

    assert.equal(prompts.systemPrompt.includes("MINIMUM verified checklist, NOT an exhaustive ceiling"), true);
    assert.equal(prompts.systemPrompt.includes("NEVER emit a skill solely because it appears in repoStackHints"), true);
    assert.equal(prompts.systemPrompt.includes("may include dependencies added by other contributors"), true);

    // Verify compact prompt stays <= 16,000 chars even with oversized dependency/hint metadata
    const tightPrompts = buildRepoExtractionPrompts({
      repoName: "tight-repo",
      repoUrl: "https://github.com/dev/tight-repo",
      languages: { Python: 10000 },
      dependencies: Array.from({ length: 40 }, (_, i) => `very-long-dependency-name-${i}-${"x".repeat(350)}`),
      canonicalSkills,
      hunks,
      repoFacts: {
        hasTestFiles: false,
        testFileCount: 0,
        authoredHunkCount: 1,
        totalCodeFiles: 5,
        authoredLanguages: ["Python"],
        detectedSkills: ["Python"],
        repoStackHints: Array.from({ length: 15 }, (_, i) => `HintSkill_${i}_${"y".repeat(40)}`),
      },
    });
    assert.equal(tightPrompts.compactUserPrompt.length <= MAX_COMPACT_PROMPT_CHARS, true);
  });

  it("supports DevOps/IaC and modern frontend files in scoreSoloFilePriority and detectCandidateSkills while rejecting generic YAML", () => {
    for (const eligible of [
      "Dockerfile",
      "deploy/Dockerfile.prod",
      "docker-compose.yml",
      "docker-compose.prod.yaml",
      ".github/workflows/ci.yml",
      ".github/workflows/deploy.yaml",
      "infra/main.tf",
      "scripts/deploy.sh",
      "src/App.vue",
      "src/routes/Home.svelte",
      "prisma/schema.prisma",
      "db/init.sql",
    ]) {
      assert.equal(scoreSoloFilePriority(eligible, 1200) > 0, true, `Expected eligible: ${eligible}`);
    }

    for (const excluded of [
      "config/settings.yml",
      "k8s/values.yaml",
      "pubspec.yaml",
      "dist/app.min.css",
      "node_modules/pkg/Dockerfile",
    ]) {
      assert.equal(scoreSoloFilePriority(excluded, 1200), -1, `Expected excluded: ${excluded}`);
    }

    const makeHunk = (
      hunkId: string,
      filePath: string,
      authoredLines: number[],
      line: string,
    ): IHunkEntry => ({
      hunkId,
      repoUrl: "https://github.com/dev/devops-mono",
      commitSha: "sha-devops",
      filePath,
      authoredLines,
      minLine: 1,
      maxLine: 1,
      renderedBlock: `[${hunkId}] FILE: ${filePath} (lines 1-1)\n1 ${authoredLines.length > 0 ? "[A]" : "[C]"} ${line}`,
    });

    const detected = detectCandidateSkills([
      makeHunk("HUNK_01", "Dockerfile", [1], "FROM node:22-alpine"),
      makeHunk("HUNK_02", ".github/workflows/ci.yml", [1], "run: npm test"),
      makeHunk("HUNK_03", "infra/main.tf", [1], 'resource "aws_s3_bucket" "b" {}'),
      makeHunk("HUNK_04", "web/App.vue", [1], "<template><div /></template>"),
      makeHunk("HUNK_05", "web/Counter.svelte", [1], "<script>let count = 0;</script>"),
      makeHunk("HUNK_06", "prisma/schema.prisma", [1], "model User { id String @id }"),
      makeHunk("HUNK_07", "db/query.sql", [1], "SELECT id FROM users;"),
      makeHunk("HUNK_08", "scripts/release.sh", [1], "#!/usr/bin/env bash"),
      makeHunk("HUNK_09", "ignored/unauthored.tf", [], 'provider "aws" {}'),
      makeHunk("HUNK_10", "ignored/unauthored.vue", [], "<template />"),
    ]);

    for (const expected of [
      "SQL",
      "Vue",
      "Svelte",
      "Prisma",
      "Docker",
      "GitHub Actions",
      "Terraform",
      "Shell/Bash",
    ]) {
      assert.equal(detected.includes(expected), true, `Expected detected skill: ${expected}`);
    }

    assert.deepEqual(
      detectCandidateSkills([
        makeHunk("HUNK_01", "infra/unauthored.tf", [], 'provider "aws" {}'),
        makeHunk("HUNK_02", "Dockerfile", [], "FROM alpine:3.20"),
      ]),
      [],
    );
  });
});

describe("Flutter preservation, layer diversity, and 2-phase skill-coverage packing", () => {
  it("detects Flutter on mid-file .dart hunks without line-1 import, never triggers on pure Dart repo or non-.dart files, and ignores *.g.dart / *.freezed.dart", () => {
    assert.equal(isIgnoredRepoFile("MobileApp/lib/models/user.g.dart"), true);
    assert.equal(isIgnoredRepoFile("MobileApp/lib/models/user.freezed.dart"), true);

    const midFileWidgetHunk: IHunkEntry = {
      hunkId: "HUNK_01",
      repoUrl: "https://github.com/dev/app",
      commitSha: "sha1",
      filePath: "MobileApp/lib/features/jobs/presentation/jobs_screen.dart",
      authoredLines: [120, 121, 122],
      minLine: 118,
      maxLine: 125,
      renderedBlock: [
        "[HUNK_01] FILE: MobileApp/lib/features/jobs/presentation/jobs_screen.dart (lines 118-125)",
        "118 [C] class JobsScreen extends ConsumerWidget {",
        "119 [C]   const JobsScreen({super.key});",
        "120 [A]   @override",
        "121 [A]   Widget build(BuildContext context, WidgetRef ref) {",
        "122 [A]     return Scaffold(body: ListView.builder(itemCount: 3, itemBuilder: (_, i) => const SizedBox()));",
        "123 [C]   }",
        "124 [C] }",
      ].join("\n"),
    };

    const midFileSkills = detectCandidateSkills([midFileWidgetHunk]);
    assert.equal(midFileSkills.includes("Dart"), true);
    assert.equal(midFileSkills.includes("Flutter"), true);

    // Pure Dart Dio repository without any Flutter symbols -> Dart + REST API only, NOT Flutter
    const pureDartRepoHunk: IHunkEntry = {
      hunkId: "HUNK_02",
      repoUrl: "https://github.com/dev/app",
      commitSha: "sha1",
      filePath: "MobileApp/lib/features/applications/data/dio_applications_repository.dart",
      authoredLines: [10, 11, 12],
      minLine: 10,
      maxLine: 12,
      renderedBlock: [
        "[HUNK_02] FILE: MobileApp/lib/features/applications/data/dio_applications_repository.dart (lines 10-12)",
        "10 [A] import 'package:dio/dio.dart';",
        "11 [A] class DioApplicationsRepository { final Dio _dio; DioApplicationsRepository(this._dio); }",
        "12 [A] Future<void> list() async { await _dio.get('/applications'); }",
      ].join("\n"),
    };
    const pureDartSkills = detectCandidateSkills([pureDartRepoHunk]);
    assert.equal(pureDartSkills.includes("Dart"), true);
    assert.equal(pureDartSkills.includes("REST API"), true);
    assert.equal(pureDartSkills.includes("Flutter"), false);

    // Non-.dart files mentioning Widget / State<Foo> / Scaffold( / ChangeNotifier must NEVER trigger Flutter
    const nonDartHunks: IHunkEntry[] = [
      {
        hunkId: "HUNK_03",
        repoUrl: "https://github.com/dev/app",
        commitSha: "sha1",
        filePath: "Backend/src/widget.ts",
        authoredLines: [1, 2],
        minLine: 1,
        maxLine: 2,
        renderedBlock: [
          "[HUNK_03] FILE: Backend/src/widget.ts (lines 1-2)",
          "1 [A] type State<T> = { value: T };",
          "2 [A] function ChangeNotifier() { return Scaffold(); }",
        ].join("\n"),
      },
      {
        hunkId: "HUNK_04",
        repoUrl: "https://github.com/dev/app",
        commitSha: "sha1",
        filePath: "android/Main.kt",
        authoredLines: [1],
        minLine: 1,
        maxLine: 1,
        renderedBlock: "[HUNK_04] FILE: android/Main.kt (lines 1-1)\n1 [A] fun Widget build(BuildContext: Any) {}",
      },
    ];
    assert.equal(detectCandidateSkills(nonDartHunks).includes("Flutter"), false);
  });

  it("promotes top UI/presentation file into slot 1 per workspace in selectDiverseFiles without disturbing slot 0 or backend-only workspaces", () => {
    const candidates = [
      { path: "Backend/src/services/auth.service.ts", score: 115 },
      { path: "Backend/src/workers/github.worker.ts", score: 112 },
      { path: "Backend/src/controllers/job.controller.ts", score: 110 },
      { path: "MobileApp/lib/features/applications/data/dio_applications_repository.dart", score: 105 },
      { path: "MobileApp/lib/features/assessments/data/proctoring_capture_service.dart", score: 105 },
      { path: "MobileApp/lib/features/auth/data/auth_repository.dart", score: 105 },
      { path: "MobileApp/lib/features/assessments/presentation/active_assessment_screen.dart", score: 85 },
      { path: "frontend/src/hooks/assessment.hooks.ts", score: 105 },
      { path: "frontend/src/services/api.service.ts", score: 105 },
      { path: "frontend/src/components/SkillGraph.tsx", score: 85 },
    ];

    const selected = selectDiverseFiles(candidates, 9, 2);
    const mobileSelected = selected.filter((f) => f.path.startsWith("MobileApp/"));
    const frontendSelected = selected.filter((f) => f.path.startsWith("frontend/"));
    const backendSelected = selected.filter((f) => f.path.startsWith("Backend/"));

    assert.equal(mobileSelected[0]?.path, "MobileApp/lib/features/applications/data/dio_applications_repository.dart");
    assert.equal(
      mobileSelected.some((f) => f.path.endsWith("active_assessment_screen.dart")),
      true,
    );
    assert.equal(frontendSelected[0]?.path, "frontend/src/hooks/assessment.hooks.ts");
    assert.equal(
      frontendSelected.some((f) => f.path.endsWith("SkillGraph.tsx")),
      true,
    );
    assert.deepEqual(
      backendSelected.map((f) => f.path),
      [
        "Backend/src/services/auth.service.ts",
        "Backend/src/workers/github.worker.ts",
        "Backend/src/controllers/job.controller.ts",
      ],
    );
  });

  it("reserves skill coverage in 2-phase packHunks for Flutter + Backend + MobileApp data with zero duplicate HUNK_XX and consistent compact detectedSkills", () => {
    const canonicalSkills: ICanonicalSkillRecord[] = [
      { id: "sk-ts", name: "TypeScript", aliases: [], category: "Language" },
      { id: "sk-node", name: "Node.js", aliases: [], category: "Backend" },
      { id: "sk-dart", name: "Dart", aliases: [], category: "Language" },
      { id: "sk-flutter", name: "Flutter", aliases: [], category: "Mobile" },
      { id: "sk-rest", name: "REST API", aliases: [], category: "Backend" },
    ];

    const makeBlockHunk = (
      idx: number,
      filePath: string,
      lines: string[],
    ): IHunkEntry => {
      const hunkId = `HUNK_${String(idx).padStart(2, "0")}`;
      const authoredLines = lines.map((_, i) => i + 1);
      return {
        hunkId,
        repoUrl: "https://github.com/dev/talentgraph",
        commitSha: "sha-tg",
        filePath,
        authoredLines,
        minLine: 1,
        maxLine: lines.length,
        renderedBlock: [
          `[${hunkId}] FILE: ${filePath} (lines 1-${lines.length})`,
          ...lines.map((line, i) => `${i + 1} [A] ${line}`),
        ].join("\n"),
      };
    };

    const hunks: IHunkEntry[] = [
      // 18 large Backend TypeScript/Node.js hunks (~85,000 chars > 76,000)
      ...Array.from({ length: 18 }, (_, i) =>
        makeBlockHunk(
          i + 1,
          `Backend/src/services/service_${i + 1}.service.ts`,
          Array.from(
            { length: 42 },
            (_, ln) =>
              `export async function svc_${i + 1}_${ln}() { return await fetch("https://example.com/${"x".repeat(45)}"); }`,
          ),
        ),
      ),
      // 4 large MobileApp data hunks
      ...Array.from({ length: 4 }, (_, i) =>
        makeBlockHunk(
          19 + i,
          `MobileApp/lib/features/f${i}/data/dio_repo_${i}.dart`,
          Array.from(
            { length: 40 },
            (_, ln) => `Future<void> call_${ln}() async { final d = Dio(); await d.get('/${"y".repeat(45)}'); }`,
          ),
        ),
      ),
      // Lower-scoring Flutter UI widget hunk at the very end
      makeBlockHunk(23, "MobileApp/lib/features/jobs/presentation/jobs_screen.dart", [
        "class JobsScreen extends ConsumerWidget {",
        "  Widget build(BuildContext context, WidgetRef ref) { return Scaffold(body: ListView.builder(itemCount: 1, itemBuilder: (_, __) => const SizedBox())); }",
        "}",
      ]),
    ];

    const prompts = buildRepoExtractionPrompts({
      repoName: "TalentGraph",
      repoUrl: "https://github.com/dev/talentgraph",
      languages: { TypeScript: 400000, Dart: 100000 },
      dependencies: ["express", "dio"],
      canonicalSkills,
      hunks,
      repoFacts: {
        hasTestFiles: true,
        testFileCount: 1,
        authoredHunkCount: hunks.length,
        totalCodeFiles: 23,
        testFilePaths: ["Backend/src/services/__tests__/service_1.test.ts"],
      },
    });

    assert.equal(prompts.userPrompt.length <= MAX_PROMPT_CHARS, true);
    assert.equal(prompts.compactUserPrompt.length <= MAX_COMPACT_PROMPT_CHARS, true);

    // Flutter UI widget hunk MUST be packed in BOTH full and compact prompts
    assert.equal(prompts.userPrompt.includes("[HUNK_23] FILE: MobileApp/lib/features/jobs/presentation/jobs_screen.dart"), true);
    assert.equal(prompts.compactUserPrompt.includes("[HUNK_23] FILE: MobileApp/lib/features/jobs/presentation/jobs_screen.dart"), true);

    // Zero duplicate HUNK_XX IDs in either prompt
    const fullIds = [...prompts.userPrompt.matchAll(/^\[(HUNK_\d+)\] FILE:/gm)].map((m) => m[1]!);
    const compactIds = [...prompts.compactUserPrompt.matchAll(/^\[(HUNK_\d+)\] FILE:/gm)].map((m) => m[1]!);
    assert.equal(fullIds.length, new Set(fullIds).size);
    assert.equal(compactIds.length, new Set(compactIds).size);

    // Compact prompt REPO_FACTS detectedSkills matches only skills actually present in compact packed hunks
    const compactFactsLine = prompts.compactUserPrompt
      .split("\n")
      .find((line) => line.startsWith("REPO_FACTS:"))!;
    const compactDetectedMatch = compactFactsLine.match(/detectedSkills=(.+?)(?:,\s+[a-zA-Z]+=|$)/);
    assert.ok(compactDetectedMatch?.[1]);
    const packedCompactHunks = hunks.filter((h) => compactIds.includes(h.hunkId));
    assert.deepEqual(compactDetectedMatch[1].split(","), detectCandidateSkills(packedCompactHunks));
  });
});
