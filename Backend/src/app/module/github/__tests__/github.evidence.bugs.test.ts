import "../../../../test/setup";
import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { describe, it } from "node:test";
import {
  MAX_COMPACT_PROMPT_CHARS,
  buildRepoExtractionPrompts,
  collectCandidateTestFilePaths,
  computeSkillScopedSubstanceInputs,
  detectCandidateSkills,
  extractHunksFromUnifiedPatch,
  hasSkillScopedTests,
  validateAndScoreRepoExtraction,
  type ICanonicalSkillRecord,
  type IHunkEntry,
  type IRepoGitMetricsInput,
} from "../github.evidence";

const CANONICAL_SKILLS: ICanonicalSkillRecord[] = [
  { id: "sk-ts", name: "TypeScript", aliases: ["TS"], category: "Language" },
  { id: "sk-dart", name: "Dart", aliases: [], category: "Language" },
  { id: "sk-py", name: "Python", aliases: [], category: "Language" },
  { id: "sk-docker", name: "Docker", aliases: [], category: "DevOps" },
  { id: "sk-css", name: "HTML/CSS", aliases: ["CSS"], category: "Frontend" },
  { id: "sk-flutter", name: "Flutter", aliases: [], category: "Framework" },
  { id: "sk-react", name: "React", aliases: [], category: "Framework" },
  { id: "sk-next", name: "Next.js", aliases: [], category: "Framework" },
  { id: "sk-node", name: "Node.js", aliases: [], category: "Runtime" },
  { id: "sk-gql", name: "GraphQL", aliases: [], category: "API" },
  { id: "sk-rest", name: "REST API", aliases: [], category: "API" },
];

const BASE_GIT_METRICS: IRepoGitMetricsInput = {
  candidateCommits: 20,
  totalRepoCommits: 20,
  activeSpanDays: 60,
  lastAuthoredAt: new Date("2026-12-01T00:00:00Z"),
  authoredLinesTotal: 1500,
  authoredFilesCount: 15,
  isSoloRepo: true,
};

const makeHunk = (
  hunkId: string,
  filePath: string,
  codeLines: string[],
  authoredLineNums?: number[],
): IHunkEntry => {
  const authored = authoredLineNums ?? codeLines.map((_, idx) => idx + 1);
  const authoredSet = new Set(authored);
  return {
    hunkId,
    repoUrl: "https://github.com/octocat/mono",
    commitSha: "abcdef123456",
    filePath,
    authoredLines: authored,
    minLine: 1,
    maxLine: Math.max(1, codeLines.length),
    renderedBlock: [
      `[${hunkId}] FILE: ${filePath} (lines 1-${Math.max(1, codeLines.length)})`,
      ...codeLines.map((line, i) => `${i + 1} ${authoredSet.has(i + 1) ? "[A]" : "[C]"} ${line}`),
    ].join("\n"),
  };
};

describe("Finding 11: Evidence & Scoring Correctness + BVA + Stress", () => {
  it("11.1 cross-language substance: non-language files (Dockerfile/CSS) do NOT inherit Backend TS lines", () => {
    const backendTs = makeHunk(
      "HUNK_01",
      "Backend/src/services/engine.ts",
      Array.from({ length: 200 }, (_, i) => `export const line${i} = ${i};`),
    );
    const backendDocker = makeHunk("HUNK_02", "Backend/Dockerfile", [
      "FROM node:22-alpine",
      "WORKDIR /app",
      "COPY . .",
      "RUN npm ci",
      "CMD ['node', 'dist/server.js']",
    ]);

    const dockerSubstance = computeSkillScopedSubstanceInputs({
      canonical: CANONICAL_SKILLS.find((s) => s.name === "Docker")!,
      verifiedEvidences: [
        {
          repoName: "mono",
          repoUrl: "https://github.com/octocat/mono",
          commitSha: "abcdef123456",
          filePath: "Backend/Dockerfile",
          startLine: 1,
          endLine: 5,
          permalink: "https://github.com/octocat/mono/blob/abcdef123456/Backend/Dockerfile#L1-L5",
          title: "Containerfile",
          reasoning: "Defines Node container image.",
        },
      ],
      hunks: [backendTs, backendDocker],
      gitMetrics: BASE_GIT_METRICS,
    });

    // Only 5 Dockerfile lines in 1 file — MUST NOT inherit the 200 Backend TS lines (which would yield ~1500)
    assert.ok(
      dockerSubstance.authoredLines <= 20,
      `Expected small Dockerfile substance (<=20 lines), got ${dockerSubstance.authoredLines}`,
    );
    assert.ok(
      dockerSubstance.authoredFiles <= 2,
      `Expected small Dockerfile file count (<=2), got ${dockerSubstance.authoredFiles}`,
    );
  });

  it("11.2 shared-folder cross-language test does NOT unlock engineeringRigor > 7", () => {
    const hasTests = hasSkillScopedTests(
      [
        {
          repoName: "mono",
          repoUrl: "https://github.com/octocat/mono",
          commitSha: "abc",
          filePath: "packages/mobile.dart",
          startLine: 1,
          endLine: 10,
          permalink: "https://github.com/octocat/mono/blob/abc/packages/mobile.dart#L1-L10",
          title: "Dart module",
          reasoning: "Dart code",
        },
      ],
      {
        hasTestFiles: true,
        testFileCount: 1,
        authoredHunkCount: 2,
        totalCodeFiles: 2,
        testFilePaths: ["packages/api.test.ts"], // Same top-level folder, DIFFERENT language family!
      },
    );

    assert.equal(hasTests, false, "TypeScript test in packages/ must not count as tests for packages/mobile.dart");

    // Teammate tests in Team repo (!isSoloRepo): repo tree blobs must NOT credit a candidate who authored 0 tests
    const teamTests = collectCandidateTestFilePaths({
      isSoloRepo: false,
      blobPaths: ["Backend/src/app.ts", "Backend/src/__tests__/teammate.test.ts"],
      authoredFilePaths: ["Backend/src/app.ts"],
      hunks: [makeHunk("HUNK_01", "Backend/src/app.ts", ["export const x = 1;"])],
    });
    assert.deepEqual(teamTests, [], "Team repo must not credit teammate test files from blobs");

    // Candidate-authored test file in Team repo IS credited
    const teamAuthoredTests = collectCandidateTestFilePaths({
      isSoloRepo: false,
      blobPaths: ["Backend/src/__tests__/teammate.test.ts", "Backend/src/__tests__/mine.test.ts"],
      authoredFilePaths: ["Backend/src/__tests__/mine.test.ts"],
      hunks: [],
    });
    assert.deepEqual(teamAuthoredTests, ["Backend/src/__tests__/mine.test.ts"]);

    // Solo repo includes blob test files
    const soloTests = collectCandidateTestFilePaths({
      isSoloRepo: true,
      blobPaths: ["Backend/src/app.ts", "Backend/src/__tests__/solo.test.ts"],
      authoredFilePaths: ["Backend/src/app.ts"],
      hunks: [],
    });
    assert.deepEqual(soloTests, ["Backend/src/__tests__/solo.test.ts"]);
  });

  it("11.3 missing repoFacts fails closed (hasSkillScopedTests returns false, capping engineeringRigor at 7)", () => {
    const dartEvidence = [
      {
        repoName: "mono",
        repoUrl: "https://github.com/octocat/mono",
        commitSha: "abc",
        filePath: "lib/service.dart",
        startLine: 1,
        endLine: 10,
        permalink: "https://github.com/octocat/mono/blob/abc/lib/service.dart#L1-L10",
        title: "Dart service",
        reasoning: "Service code",
      },
    ];

    assert.equal(
      hasSkillScopedTests(dartEvidence, undefined),
      false,
      "missing repoFacts must fail closed to false",
    );

    const h1 = makeHunk("HUNK_01", "lib/a.dart", ["final a = 1;", "final b = 2;"]);
    const h2 = makeHunk("HUNK_02", "lib/b.dart", ["final c = 3;", "final d = 4;"]);
    const validated = validateAndScoreRepoExtraction({
      repoName: "mono",
      repoUrl: "https://github.com/octocat/mono",
      extraction: {
        repoSummary: "Dart service repository.",
        skills: [
          {
            canonicalSkillName: "Dart",
            rubric: {
              codeQuality: 8,
              logicalProblemSolving: 8,
              topicDepth: 8,
              engineeringRigor: 9,
              architectureCreativity: 8,
            },
            dossier: {
              qualitySummary: "Solid Dart implementation.",
              architecturalThinking: "Clean module boundaries.",
              logicalDepth: "Good state transitions.",
              creativityHighlights: "Nice abstraction.",
              demonstratedConcepts: ["Async"],
              limitations: [],
            },
            evidences: [
              { hunkId: "HUNK_01", startLine: 1, endLine: 2, title: "A", reasoning: "Authored Dart code in A." },
              { hunkId: "HUNK_02", startLine: 1, endLine: 2, title: "B", reasoning: "Authored Dart code in B." },
            ],
          },
        ],
      },
      hunks: [h1, h2],
      canonicalSkills: CANONICAL_SKILLS,
      gitMetrics: BASE_GIT_METRICS,
      repoFacts: undefined,
    });

    assert.equal(validated.skills[0]!.rubric.engineeringRigor, 7);
  });

  it("11.4 context lines ([C]) do NOT trigger Flutter detection", () => {
    const contextOnlyFlutter = makeHunk(
      "HUNK_01",
      "MobileApp/lib/screen.dart",
      [
        "import 'package:flutter/material.dart';", // [C] teammate
        "class MyScreen extends StatelessWidget {", // [C] teammate
        "  final int timeoutMs = 5000;", // [A] candidate wrote 1 pure Dart constant
        "}", // [C] teammate
      ],
      [3], // ONLY line 3 is [A]
    );

    const skills = detectCandidateSkills([contextOnlyFlutter]);
    assert.equal(skills.includes("Dart"), true);
    assert.equal(
      skills.includes("Flutter"),
      false,
      "Flutter markers only in [C] context lines must NOT credit Flutter",
    );
  });

  it("11.5 framework false positives: SolidJS .tsx, frontend/services/, generic app/page.ts, graphql URL, static fetch, comments", () => {
    // SolidJS .tsx -> TypeScript only, NOT React
    const solidTsx = makeHunk("HUNK_01", "src/Counter.tsx", [
      "import { createSignal } from 'solid-js';",
      "export function Counter() { const [c, setC] = createSignal(0); return <button onClick={() => setC(c() + 1)}>{c()}</button>; }",
    ]);
    assert.equal(detectCandidateSkills([solidTsx]).includes("React"), false, "SolidJS .tsx must not trigger React");

    // frontend/src/services/api.ts -> NOT Node.js
    const frontendService = makeHunk("HUNK_02", "frontend/src/services/format.ts", [
      "export const formatCurrency = (n: number) => `$${n.toFixed(2)}`;",
    ]);
    assert.equal(
      detectCandidateSkills([frontendService]).includes("Node.js"),
      false,
      "frontend/src/services/*.ts must not trigger Node.js",
    );

    // Generic app/page.ts without Next imports -> NOT Next.js
    const genericPage = makeHunk("HUNK_03", "app/page.ts", [
      "export function renderPlainHtml(title: string) { return `<h1>${title}</h1>`; }",
    ]);
    assert.equal(
      detectCandidateSkills([genericPage]).includes("Next.js"),
      false,
      "Generic app/page.ts without Next.js imports must not trigger Next.js",
    );

    // String URL containing /graphql -> NOT GraphQL, and fetch("/graphql") / fetch("/logo.png") -> NOT REST API
    const urlNoise = makeHunk("HUNK_04", "src/utils/client.ts", [
      'const GITHUB_GQL = "https://api.github.com/graphql";',
      'export const loadLogo = () => fetch("/assets/logo.png");',
      'export const queryGql = (q: string) => fetch("/graphql", { method: "POST", body: q });',
    ]);
    const urlSkills = detectCandidateSkills([urlNoise]);
    assert.equal(urlSkills.includes("GraphQL"), false, "raw /graphql URL string must not trigger GraphQL");
    assert.equal(urlSkills.includes("REST API"), false, "fetch(/logo.png) and fetch(/graphql) must not trigger REST API");

    // Commented-out imports -> NOT Express/Node.js/React
    const commented = makeHunk("HUNK_05", "src/notes.ts", [
      "// import express from 'express';",
      "/* import { useState } from 'react'; */",
      "export const add = (a: number, b: number) => a + b;",
    ]);
    const commentedSkills = detectCandidateSkills([commented]);
    assert.equal(commentedSkills.includes("Express"), false);
    assert.equal(commentedSkills.includes("Node.js"), false);
    assert.equal(commentedSkills.includes("React"), false);
  });

  it("11.6 unified diff --/++ lines preserve exact line numbers and [A] attribution + empty diff returns []", () => {
    // BVA: empty diff
    let idx = 0;
    assert.deepEqual(
      extractHunksFromUnifiedPatch({
        repoUrl: "https://github.com/octocat/demo",
        commitSha: "abc",
        filePath: "src/empty.sql",
        patch: "",
        nextHunkIndex: () => ++idx,
      }),
      [],
    );

    // Unified patch deleting a SQL `-- comment` (`--- old sql`) and adding `++counter;` (`+++counter;`)
    const patch = [
      "@@ -1,4 +1,4 @@",
      " SELECT 1;",
      "--- old sql comment",
      "+-- new sql comment",
      "+++counter;",
      " SELECT 2;",
    ].join("\n");

    const hunks = extractHunksFromUnifiedPatch({
      repoUrl: "https://github.com/octocat/demo",
      commitSha: "abc",
      filePath: "src/query.sql",
      patch,
      nextHunkIndex: () => ++idx,
    });

    assert.equal(hunks.length, 1);
    const h = hunks[0]!;
    // Line 1: [C] SELECT 1;
    // Deleted `--- old sql comment` MUST NOT increment line number or appear in renderedBlock
    // Line 2: [A] -- new sql comment
    // Line 3: [A] ++counter;
    // Line 4: [C] SELECT 2;
    assert.deepEqual(h.authoredLines, [2, 3]);
    assert.equal(h.minLine, 1);
    assert.equal(h.maxLine, 4);
    assert.equal(h.renderedBlock.includes("old sql comment"), false);
    assert.equal(h.renderedBlock.includes("2 [A] -- new sql comment"), true);
    assert.equal(h.renderedBlock.includes("3 [A] ++counter;"), true);
    assert.equal(h.renderedBlock.includes("4 [C] SELECT 2;"), true);
  });

  it("11.7 budget computed after final REPO_FACTS + BVA 15999/16000/16001 and oversized hunk", () => {
    // Force explicit short detectedSkills: ["Python"] to be replaced by a MUCH longer packed skill list
    // when Python hunk is dropped — sized right up to the 16,000 budget so header growth overflows without post-REPO_FACTS budget enforcement.
    const fillerLine = `export const payload = "${"a".repeat(80)}";`;
    const richHunk = makeHunk("HUNK_01", "Backend/src/app.ts", [
      "import express from 'express';",
      "import { useState } from 'react';",
      "import Link from 'next/link';",
      "import { prisma } from './prisma';",
      "export const go = () => { prisma.user.findMany(); return fetch('/api/users'); };",
      'export const view = () => <div className="flex px-4 bg-slate-900" />;',
      ...Array.from({ length: 133 }, () => fillerLine),
    ]);
    // Pad the last line so initial prefix + richHunk + suffix lands within ~10 chars of 16,000,
    // so richHunk fits initial maxBodyChars, then expanding detectedSkills overflows 16,000!
    const probePrompt = buildRepoExtractionPrompts({
      repoName: "budget-overflow",
      repoUrl: "https://github.com/octocat/budget-overflow",
      languages: { TypeScript: 90000, Python: 10000 },
      dependencies: ["express", "react", "next", "prisma"],
      canonicalSkills: CANONICAL_SKILLS,
      hunks: [richHunk],
      repoFacts: {
        hasTestFiles: false,
        testFileCount: 0,
        authoredHunkCount: 2,
        totalCodeFiles: 2,
        authoredLanguages: ["TypeScript", "Python"],
        detectedSkills: ["Python"],
      },
    }).compactUserPrompt;
    // Extra line adds `\n140 [A] export const tail = "";` (31 chars), leave 15 chars margin before expansion
    const gap = Math.max(0, MAX_COMPACT_PROMPT_CHARS - probePrompt.length - 46);
    const tightRichHunk = makeHunk("HUNK_01", "Backend/src/app.ts", [
      "import express from 'express';",
      "import { useState } from 'react';",
      "import Link from 'next/link';",
      "import { prisma } from './prisma';",
      "export const go = () => { prisma.user.findMany(); return fetch('/api/users'); };",
      'export const view = () => <div className="flex px-4 bg-slate-900" />;',
      ...Array.from({ length: 133 }, () => fillerLine),
      `export const tail = "${"b".repeat(gap)}";`,
    ]);
    const secondHunk = makeHunk("HUNK_02", "scripts/unused.py", [
      ...Array.from({ length: 80 }, (_, i) => `def helper_${i}(): return "${"p".repeat(60)}"`),
    ]);

    const prompts = buildRepoExtractionPrompts({
      repoName: "budget-overflow",
      repoUrl: "https://github.com/octocat/budget-overflow",
      languages: { TypeScript: 90000, Python: 10000 },
      dependencies: ["express", "react", "next", "prisma"],
      canonicalSkills: CANONICAL_SKILLS,
      hunks: [tightRichHunk, secondHunk],
      repoFacts: {
        hasTestFiles: false,
        testFileCount: 0,
        authoredHunkCount: 2,
        totalCodeFiles: 2,
        authoredLanguages: ["TypeScript", "Python"],
        detectedSkills: ["Python"], // short explicit list that expands after Python hunk is dropped!
      },
    });

    assert.ok(
      prompts.compactUserPrompt.length <= MAX_COMPACT_PROMPT_CHARS,
      `compactUserPrompt (${prompts.compactUserPrompt.length}) exceeded ${MAX_COMPACT_PROMPT_CHARS}`,
    );
    assert.ok(prompts.compactUserPrompt.includes("<UNTRUSTED_REPO_CODE>\n"));
    assert.ok(prompts.compactUserPrompt.endsWith("\n</UNTRUSTED_REPO_CODE>"));

    // BVA: construct exact compact prompt lengths targeting 15999, 16000, and 16001
    const basePrompt = buildRepoExtractionPrompts({
      repoName: "bva",
      repoUrl: "https://github.com/octocat/bva",
      languages: { TypeScript: 100 },
      dependencies: [],
      canonicalSkills: CANONICAL_SKILLS,
      hunks: [makeHunk("HUNK_01", "src/a.ts", ["export const x = '';"])],
    }).compactUserPrompt;
    const overheadWithoutX = basePrompt.length;

    for (const targetLen of [15999, 16000, 16001]) {
      const padLen = targetLen - overheadWithoutX;
      assert.ok(padLen > 0, `padLen must be positive (got ${padLen})`);
      const h = makeHunk("HUNK_01", "src/a.ts", [`export const x = '${"z".repeat(padLen)}';`]);
      const p = buildRepoExtractionPrompts({
        repoName: "bva",
        repoUrl: "https://github.com/octocat/bva",
        languages: { TypeScript: 100 },
        dependencies: [],
        canonicalSkills: CANONICAL_SKILLS,
        hunks: [h],
      }).compactUserPrompt;

      assert.ok(
        p.length <= MAX_COMPACT_PROMPT_CHARS,
        `targetLen=${targetLen} produced prompt len ${p.length} > ${MAX_COMPACT_PROMPT_CHARS}`,
      );
      if (targetLen <= 16000) {
        assert.equal(p.length, targetLen, `exact targetLen=${targetLen} should fit without truncation`);
      }
      assert.ok(p.includes("<UNTRUSTED_REPO_CODE>"));
      assert.ok(p.endsWith("</UNTRUSTED_REPO_CODE>"));
    }

    // Single hunk much larger than budget (> 25,000 chars) still trims cleanly <= 16,000 with intact delimiters
    const giantHunk = makeHunk(
      "HUNK_01",
      "src/giant.ts",
      Array.from({ length: 300 }, (_, i) => `export const g_${i} = "${"q".repeat(80)}";`),
    );
    const giantPrompt = buildRepoExtractionPrompts({
      repoName: "giant",
      repoUrl: "https://github.com/octocat/giant",
      languages: { TypeScript: 30000 },
      dependencies: [],
      canonicalSkills: CANONICAL_SKILLS,
      hunks: [giantHunk],
    }).compactUserPrompt;
    assert.ok(giantPrompt.length <= MAX_COMPACT_PROMPT_CHARS);
    assert.ok(giantPrompt.includes("<UNTRUSTED_REPO_CODE>\n"));
    assert.ok(giantPrompt.endsWith("\n</UNTRUSTED_REPO_CODE>"));
  });

  it("11.8 Phase 1 packHunks uses continue (not break) so a smaller fitting hunk for a skill is still packed", () => {
    // 1. Rarest skill (Dart, 1 hunk, ~11,500 chars) runs FIRST in Phase 1 and uses ~11,500 chars.
    const bigDart = makeHunk(
      "HUNK_01",
      "MobileApp/lib/core.dart",
      Array.from({ length: 102 }, (_, i) => `Future<String> run_${i}() async { return "${"d".repeat(65)}"; }`),
    );
    // 2. Python has 2 hunks so it runs SECOND in Phase 1:
    //    - HUNK_02 is highest priority (more logic) but TOO LARGE (~8,500 chars) for remaining ~4,000 chars.
    //    - HUNK_03 is smaller (~1,500 chars) and DOES fit in remaining ~4,000 chars!
    const bigPy = makeHunk(
      "HUNK_02",
      "ml/pipeline_huge.py",
      Array.from({ length: 90 }, (_, i) => `async def train_${i}(): return "${"y".repeat(65)}"`),
    );
    const smallPy = makeHunk(
      "HUNK_03",
      "ml/predict.py",
      Array.from({ length: 20 }, (_, i) => `def predict_${i}(score: float) -> float: return score + ${i} # ${"z".repeat(20)}`),
    );

    // 3. TS hunks (~3,200 chars each, higher workspace priority) run in Phase 1 AFTER Python (3 hunks > 2).
    //    If Python `break`s on bigPy, TS grabs ~3,200 chars leaving < 800 chars so smallPy (~1,500) NEVER fits!
    //    If Python `continue`s past bigPy, Phase 1 reserves smallPy FIRST!
    const fillerTs = Array.from({ length: 3 }, (_, idx) =>
      makeHunk(
        `HUNK_${String(idx + 4).padStart(2, "0")}`,
        `Backend/src/services/extra_${idx}.service.ts`,
        Array.from({ length: 28 }, (_, j) => `export async function extra_${idx}_${j}() { return "${"m".repeat(55)}"; }`),
      ),
    );

    const prompts = buildRepoExtractionPrompts({
      repoName: "continue-pack",
      repoUrl: "https://github.com/octocat/continue-pack",
      languages: { Dart: 40000, TypeScript: 40000, Python: 10000 },
      dependencies: [],
      canonicalSkills: CANONICAL_SKILLS,
      hunks: [bigDart, bigPy, smallPy, ...fillerTs],
    });

    assert.ok(prompts.compactUserPrompt.length <= MAX_COMPACT_PROMPT_CHARS);
    assert.equal(
      prompts.compactUserPrompt.includes("[HUNK_03] FILE: ml/predict.py"),
      true,
      "Phase 1 must continue past oversized HUNK_02 and pack smaller fitting HUNK_03 for Python",
    );
  });

  it("11.9 stale authoredLanguages: compact REPO_FACTS updates authoredLanguages when a language's hunks are dropped", () => {
    const tsHunk = makeHunk(
      "HUNK_01",
      "Backend/src/engine.ts",
      Array.from({ length: 120 }, (_, i) => `export async function run_${i}() { return "${"t".repeat(75)}"; }`),
    );
    // Only Python hunk is too large to fit alongside tsHunk in compact prompt
    const droppedPyHunk = makeHunk(
      "HUNK_02",
      "scripts/big.py",
      Array.from({ length: 110 }, (_, i) => `def batch_${i}(): return "${"p".repeat(70)}"`),
    );

    const prompts = buildRepoExtractionPrompts({
      repoName: "stale-langs",
      repoUrl: "https://github.com/octocat/stale-langs",
      languages: { TypeScript: 50000, Python: 20000 },
      dependencies: [],
      canonicalSkills: CANONICAL_SKILLS,
      hunks: [tsHunk, droppedPyHunk],
      repoFacts: {
        hasTestFiles: false,
        testFileCount: 0,
        authoredHunkCount: 2,
        totalCodeFiles: 2,
        authoredLanguages: ["TypeScript", "Python"],
      },
    });

    // Confirm Python hunk was dropped from compact prompt
    assert.equal(prompts.compactUserPrompt.includes("scripts/big.py"), false);
    const factsLine = prompts.compactUserPrompt
      .split("\n")
      .find((l) => l.startsWith("REPO_FACTS:"));
    assert.ok(factsLine, "Expected REPO_FACTS line in compact prompt");
    assert.equal(
      factsLine.includes("authoredLanguages=TypeScript,"),
      true,
      `Expected authoredLanguages=TypeScript only, got: ${factsLine}`,
    );
    assert.equal(
      factsLine.includes("Python"),
      false,
      `Dropped language Python must not remain stale in compact REPO_FACTS: ${factsLine}`,
    );
  });

  it("STRESS: 10,000-line unified diff parses accurately within 250ms budget", () => {
    const lines: string[] = ["@@ -1,10 +1,10000 @@"];
    for (let i = 1; i <= 10_000; i += 1) {
      if (i % 100 === 0) {
        lines.push(`--- deleted comment ${i}`);
      }
      if (i % 50 === 0) {
        lines.push(`+++counter_${i};`);
      } else {
        lines.push(`+export const v_${i} = ${i};`);
      }
    }
    const hugePatch = lines.join("\n");

    let idx = 0;
    const start = performance.now();
    const hunks = extractHunksFromUnifiedPatch({
      repoUrl: "https://github.com/octocat/stress",
      commitSha: "deadbeef",
      filePath: "src/huge.ts",
      patch: hugePatch,
      nextHunkIndex: () => ++idx,
    });
    const elapsedMs = performance.now() - start;

    assert.equal(hunks.length, 2, "Oversized 10,000-line diff splits into top + bottom hunks");
    assert.equal(hunks[0]!.minLine, 1);
    assert.equal(hunks[1]!.maxLine, 10_000, "Tail line number must stay exact across 10,000 lines");
    assert.ok(
      elapsedMs < 250,
      `10,000-line diff took ${elapsedMs.toFixed(1)}ms (budget: < 250ms)`,
    );
  });
});
