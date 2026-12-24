import "../../../../test/setup";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CandidateProfileValidation } from "../../candidateProfile/candidateProfile.validation";
import {
  FREE_MONTHLY_CV_LIMIT,
  MAX_CV_REPOS,
  PREMIUM_MONTHLY_CV_LIMIT,
  getMonthlyCvGenerationLimit,
} from "../cvBuilder.interface";
import {
  buildDeterministicCvDraft,
  extractSyncedRepoFacts,
  extractSyncedSkillsForCv,
  sanitizeCvDraft,
  stripTalentGraphScores,
} from "../cvBuilder.mapper";
import {
  cvDraftSchema,
  cvExportRequestSchema,
  cvGenerateRequestSchema,
} from "../cvBuilder.validation";

describe("cvBuilder foundation (limits, validation, score-free mapper)", () => {
  it("computes monthly CV generation limits by subscription tier", () => {
    assert.equal(FREE_MONTHLY_CV_LIMIT, 3);
    assert.equal(PREMIUM_MONTHLY_CV_LIMIT, 6);
    assert.equal(MAX_CV_REPOS, 30);

    assert.equal(getMonthlyCvGenerationLimit("FREE"), 3);
    assert.equal(getMonthlyCvGenerationLimit(null), 3);
    assert.equal(getMonthlyCvGenerationLimit(undefined), 3);

    for (const tier of ["PREMIUM", "PRO", "TEAM", "STARTER", "GROWTH", "PAY_PER_JOB"] as const) {
      assert.equal(getMonthlyCvGenerationLimit(tier), 6, `Expected 6 for tier ${tier}`);
    }
  });

  it("accepts multiple education entries with optional result in CandidateProfileValidation", () => {
    const parsed = CandidateProfileValidation.updateCandidateProfileZodSchema.safeParse({
      education: [
        {
          institution: "BUET",
          degree: "B.Sc.",
          fieldOfStudy: "Computer Science and Engineering",
          startDate: "2020-01",
          endDate: "2024-05",
          result: "CGPA 3.88 / 4.00",
        },
        {
          institution: "Notre Dame College",
          degree: "HSC",
          fieldOfStudy: "Science",
          result: "GPA 5.00 / 5.00",
        },
        {
          institution: "St. Joseph School",
          degree: "SSC",
        },
      ],
    });

    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.education?.length, 3);
      assert.equal(parsed.data.education?.[0]?.result, "CGPA 3.88 / 4.00");
      assert.equal(parsed.data.education?.[1]?.result, "GPA 5.00 / 5.00");
      assert.equal(parsed.data.education?.[2]?.result, undefined);
    }

    const tooLong = CandidateProfileValidation.updateCandidateProfileZodSchema.safeParse({
      education: [{ institution: "BUET", result: "A".repeat(101) }],
    });
    assert.equal(tooLong.success, false);
  });

  it("strips all rubric/score/metrics fields from synced repo facts and candidate skills", () => {
    const repoFact = extractSyncedRepoFacts({
      repoName: "talentgraph-api",
      repoUrl: "https://github.com/dev/talentgraph-api",
      languages: { TypeScript: 82000, SQL: 14000 },
      dependencies: ["express", "prisma", "zod"],
      stargazers: 12,
      lastSyncedAt: new Date("2026-12-01T10:00:00.000Z"),
      repoDigest: {
        repoSummary: "Modular REST API with transactional persistence (Score: 88/100).",
        warnings: ["Low test count warning"],
        gitMetrics: {
          candidateCommits: 42,
          totalRepoCommits: 50,
          activeSpanDays: 30,
          authoredLinesTotal: 4200,
        },
        skills: [
          {
            skillName: "TypeScript (92%)",
            rubric: {
              codeQuality: 14,
              logicalProblemSolving: 14,
              topicDepth: 13,
              engineeringRigor: 13,
              architectureCreativity: 12,
            },
            rubricScore: 66,
            gitMetrics: { total: 22 },
            repoSkillScore: 88,
            finalScore: 91,
            overallScore: 90,
            extractedScore: 89,
            multiRepoBonus: 4,
            qualitySummary: "Strong typing and validation across controllers.",
            architecturalThinking: "Separates validation, service, and repository layers.",
            demonstratedConcepts: ["Generics", "Zod schemas", "Error middleware"],
            limitations: ["Needs more integration tests"],
            evidences: [
              {
                title: "Implemented transactional quota reservation",
                extractedScore: 95,
                permalink: "https://github.com/dev/talentgraph-api/blob/abc/src/quota.ts#L10-L40",
              },
            ],
          },
        ],
      },
    });

    assert.equal(repoFact.hasSyncedAnalysis, true);
    assert.deepEqual(repoFact.languages, ["TypeScript", "SQL"]);
    assert.deepEqual(repoFact.dependencies, ["express", "prisma", "zod"]);
    assert.equal(repoFact.skills.length, 1);
    assert.equal(repoFact.skills[0]!.skillName, "TypeScript");
    assert.equal(
      repoFact.skills[0]!.architecturalThinking,
      "Separates validation, service, and repository layers.",
    );
    assert.deepEqual(repoFact.skills[0]!.demonstratedConcepts, [
      "Generics",
      "Zod schemas",
      "Error middleware",
    ]);
    assert.deepEqual(repoFact.skills[0]!.evidenceTitles, [
      "Implemented transactional quota reservation",
    ]);
    assert.equal(repoFact.repoSummary, "Modular REST API with transactional persistence.");

    const serializedRepo = JSON.stringify(repoFact);
    for (const forbidden of [
      "rubric",
      "rubricScore",
      "gitMetrics",
      "repoSkillScore",
      "finalScore",
      "overallScore",
      "extractedScore",
      "multiRepoBonus",
      "limitations",
      "warnings",
      "88/100",
      "92%",
    ]) {
      assert.equal(serializedRepo.includes(forbidden), false, `Must exclude ${forbidden}`);
    }

    const skills = extractSyncedSkillsForCv([
      {
        skill: { name: "TypeScript (94%)", category: "Languages" },
        overallScore: 94,
        extractedScore: 92,
        dossier: { finalScore: 94, rubricScore: 70 },
        evidence: [{ extractedScore: 95 }],
      },
      {
        skill: { name: "PostgreSQL", category: "Databases" },
        overallScore: 81,
        dossier: { finalScore: 81 },
      },
      {
        skill: { name: "typescript", category: "Languages" },
        overallScore: 50,
      },
    ]);

    assert.deepEqual(skills, [
      { name: "TypeScript", category: "Languages" },
      { name: "PostgreSQL", category: "Databases" },
    ]);
    for (const skill of skills) {
      assert.deepEqual(Object.keys(skill).sort(), ["category", "name"]);
    }
  });

  it("distinguishes synced vs unsynced repos and supports more than 6 attached repos", () => {
    const repos = Array.from({ length: 10 }, (_, idx) => {
      const isSynced = idx % 2 === 0;
      return extractSyncedRepoFacts({
        repoName: `repo-${idx + 1}`,
        repoUrl: `https://github.com/dev/repo-${idx + 1}`,
        languages: ["TypeScript"],
        dependencies: ["zod"],
        stargazers: idx,
        lastSyncedAt: isSynced ? "2026-12-01T00:00:00.000Z" : null,
        repoDigest: isSynced
          ? {
              repoSummary: `Synced summary for repo-${idx + 1}.`,
              skills: [
                {
                  skillName: "Node.js",
                  qualitySummary: "Clean service design.",
                  demonstratedConcepts: ["Async IO"],
                  evidences: [],
                },
              ],
            }
          : null,
      });
    });

    assert.equal(repos.length, 10);
    assert.equal(repos.filter((r) => r.hasSyncedAnalysis).length, 5);
    assert.equal(repos.filter((r) => !r.hasSyncedAnalysis).length, 5);

    const request = cvGenerateRequestSchema.parse({
      selectedRepoUrls: repos.map((r) => r.repoUrl),
    });
    assert.equal(request.selectedRepoUrls.length, 10);

    const draft = buildDeterministicCvDraft({
      profile: { fullName: "Ada Lovelace", email: "ada@example.com" },
      syncedSkills: [{ name: "Node.js", category: "Backend" }],
      syncedRepos: repos,
      request,
    });

    assert.equal(draft.projects.length, 10);
    assert.match(draft.projects[0]!.highlights.join(" "), /Synced summary for repo-1/);
    assert.equal(
      draft.projects[1]!.highlights.some((h) => /Synced summary/i.test(h)),
      false,
    );
    assert.match(draft.projects[1]!.highlights.join(" "), /Built with TypeScript/);
  });

  it("preserves demo links, proof links, and education results while stripping leaked scores", () => {
    assert.equal(
      stripTalentGraphScores("Built GraphQL API (85%) with TalentGraph score: 88/100 and git metrics"),
      "Built GraphQL API",
    );

    const draft = buildDeterministicCvDraft({
      profile: {
        fullName: "Grace Hopper",
        headline: "Staff Backend Engineer (Score: 91/100)",
        email: "grace@example.com",
        education: [
          {
            institution: "BUET",
            degree: "B.Sc.",
            fieldOfStudy: "CSE",
            result: "CGPA 3.92 / 4.00",
          },
          {
            institution: "Viqarunnisa Noon College",
            degree: "HSC",
            result: "GPA 5.00 / 5.00",
          },
        ],
        links: {
          github: "https://github.com/grace",
          unsafe: "javascript:alert(1)",
        },
      },
      syncedSkills: [
        { name: "TypeScript (91%)", category: "Languages" },
        { name: "Redis", category: "Databases" },
      ],
      syncedRepos: [
        extractSyncedRepoFacts({
          repoName: "compiler-x",
          repoUrl: "https://github.com/grace/compiler-x",
          languages: ["TypeScript"],
          dependencies: ["express"],
          stargazers: 20,
          lastSyncedAt: "2026-12-01T00:00:00.000Z",
          repoDigest: {
            repoSummary: "Fast compiler backend with rubric score: 70/75.",
            skills: [],
          },
        }),
      ],
      request: {
        targetRole: "Backend Engineer",
        phone: "+8801700000000",
        location: "Dhaka, Bangladesh",
        customSummaryNote: "Passionate about compilers (94%) and clean APIs.",
        selectedRepoUrls: ["https://github.com/grace/compiler-x"],
        repoOverrides: {
          "https://github.com/grace/compiler-x": {
            liveDemoUrl: "https://compiler-x.example.com",
            customNote: "Handled 10k req/s in load tests.",
          },
        },
        extraProjects: [
          {
            repoName: "portfolio-site",
            liveDemoUrl: "https://grace.dev",
            techStack: ["Next.js", "Tailwind"],
            customNote: "Personal showcase site.",
          },
        ],
        experience: [
          {
            company: "Acme Labs",
            role: "Software Engineer",
            startDate: "2024-01",
            current: true,
            bullets: ["Reduced p95 latency (TalentGraph score: 87/100) by optimizing SQL queries."],
          },
        ],
        extraSkills: ["Docker", "GraphQL (82%)"],
        achievements: [
          {
            title: "ICPC Regional Finalist",
            issuer: "ICPC",
            date: "2023",
            proofUrl: "https://drive.google.com/file/d/abc123/view",
          },
        ],
        extraLinks: [{ label: "Portfolio", url: "https://grace.dev" }],
      },
    });

    assert.equal(draft.projects[0]?.liveDemoUrl, "https://compiler-x.example.com");
    assert.equal(draft.projects[1]?.liveDemoUrl, "https://grace.dev");
    assert.equal(
      draft.achievements[0]?.proofUrl,
      "https://drive.google.com/file/d/abc123/view",
    );
    assert.equal(draft.education.length, 2);
    assert.equal(draft.education[0]?.result, "CGPA 3.92 / 4.00");
    assert.equal(draft.education[1]?.result, "GPA 5.00 / 5.00");
    assert.deepEqual(draft.header.links, [{ label: "Github", url: "https://github.com/grace" }]);

    // Verify no percentages or TalentGraph score terms leak anywhere outside education.result
    const draftWithoutEducationResults = {
      ...draft,
      education: draft.education.map(({ result: _result, ...rest }) => rest),
    };
    const serialized = JSON.stringify(draftWithoutEducationResults);
    for (const leaked of ["%", "TalentGraph score", "rubric score", "Score:", "91/100", "87/100"]) {
      assert.equal(serialized.includes(leaked), false, `Found leaked token: ${leaked}`);
    }

    // Double-check sanitizeCvDraft handles raw unsafe inputs directly too
    const sanitized = sanitizeCvDraft({
      ...draft,
      skillGroups: [{ category: "Core", skills: ["Go (88%)", "go", "Rust 79%"] }],
      achievements: [
        {
          title: "Hackathon Winner",
          proofUrl: "javascript:alert(1)",
        },
      ],
    });
    assert.deepEqual(sanitized.skillGroups[0]?.skills, ["Go", "Rust"]);
    assert.equal(sanitized.achievements[0]?.proofUrl, undefined);

    const validatedDraft = cvDraftSchema.safeParse(draft);
    assert.equal(validatedDraft.success, true);

    const validatedExport = cvExportRequestSchema.safeParse({
      draft,
      fileName: "grace-hopper-cv.pdf",
    });
    assert.equal(validatedExport.success, true);
  });

  it("rejects unsafe javascript: and data: URLs in Zod validation", () => {
    assert.equal(
      cvGenerateRequestSchema.safeParse({
        extraProjects: [
          {
            repoName: "bad-demo",
            liveDemoUrl: "javascript:alert(1)",
          },
        ],
      }).success,
      false,
    );

    assert.equal(
      cvGenerateRequestSchema.safeParse({
        extraProjects: [
          {
            repoName: "bad-repo",
            repoUrl: "data:text/html,<script>alert(1)</script>",
          },
        ],
      }).success,
      false,
    );

    assert.equal(
      cvGenerateRequestSchema.safeParse({
        achievements: [
          {
            title: "Certificate",
            proofUrl: "javascript:void(0)",
          },
        ],
      }).success,
      false,
    );

    assert.equal(
      cvGenerateRequestSchema.safeParse({
        extraLinks: [{ label: "Bad", url: "javascript:alert(2)" }],
      }).success,
      false,
    );

    assert.equal(
      cvGenerateRequestSchema.safeParse({
        selectedRepoUrls: ["data:text/plain,evil"],
      }).success,
      false,
    );

    assert.equal(
      cvGenerateRequestSchema.safeParse({
        repoOverrides: {
          "https://github.com/dev/a": {
            liveDemoUrl: "javascript:alert(3)",
          },
        },
      }).success,
      false,
    );
  });
});
