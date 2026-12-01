import "../../../../test/setup";
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { prisma } from "../../../lib/prisma";
import { AppError } from "../../../utils/AppError";
import {
  MIN_COHORT_REQUIRED,
  buildEvidenceBreakdown,
  computeAnonymizedPercentile,
} from "../skill.helpers";
import { SkillService } from "../skill.service";

describe("skill.helpers", () => {
  it("withholds percentile when cohort size < MIN_COHORT_REQUIRED (10)", () => {
    const res = computeAnonymizedPercentile("s1", "TypeScript", 85, [70, 80, 90]);
    assert.equal(res.isAvailable, false);
    assert.equal(res.percentile, null);
    assert.equal(res.eligibleCohortSize, 3);
    assert.equal(res.minCohortRequired, MIN_COHORT_REQUIRED);
  });

  it("computes anonymized percentile when cohort size >= 10", () => {
    const cohort = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
    const res = computeAnonymizedPercentile("s1", "TypeScript", 80, cohort);
    assert.equal(res.isAvailable, true);
    assert.equal(res.percentile, 80);
    assert.equal(res.eligibleCohortSize, 10);
  });

  it("counts evidence by EvidenceType", () => {
    const breakdown = buildEvidenceBreakdown([
      { type: "CV_PARSED" },
      { type: "GITHUB_REPO" },
      { type: "GITHUB_REPO" },
      { type: "ASSESSMENT_RESULT" },
    ]);
    assert.deepEqual(breakdown, {
      total: 4,
      CV_PARSED: 1,
      GITHUB_REPO: 2,
      ASSESSMENT_RESULT: 1,
    });
  });
});

describe("SkillService", () => {
  const origSkillFindMany = prisma.skill.findMany;
  const origSkillFindUnique = prisma.skill.findUnique;
  const origUserFindUnique = prisma.user.findUnique;
  const origProfileFindUnique = prisma.candidateProfile.findUnique;
  const origCandidateSkillFindMany = prisma.candidateSkill.findMany;
  const origJobFindFirst = prisma.job.findFirst;

  afterEach(() => {
    (prisma.skill as any).findMany = origSkillFindMany;
    (prisma.skill as any).findUnique = origSkillFindUnique;
    (prisma.user as any).findUnique = origUserFindUnique;
    (prisma.candidateProfile as any).findUnique = origProfileFindUnique;
    (prisma.candidateSkill as any).findMany = origCandidateSkillFindMany;
    (prisma.job as any).findFirst = origJobFindFirst;
  });

  it("matches canonical skills and aliases case-insensitively", async () => {
    (prisma.skill as any).findMany = async () => [
      { id: "1", name: "TypeScript", aliases: ["TS"], category: "Language" },
      { id: "2", name: "PostgreSQL", aliases: ["Postgres", "pg"], category: "Database" },
      { id: "3", name: "Node.js", aliases: ["NodeJS"], category: "Backend" },
    ];

    const byAlias = await SkillService.searchSkills({ searchTerm: "ts" });
    assert.equal(byAlias[0]?.name, "TypeScript");

    const byPartial = await SkillService.searchSkills({ q: "postgres" });
    assert.equal(byPartial[0]?.name, "PostgreSQL");
  });

  it("enforces Business Rule #1 in SkillGraph: 0-evidence skill has score 0 & isVerified=false", async () => {
    (prisma.user as any).findUnique = async () => ({
      id: "u1",
      name: "Candidate",
      isDeleted: false,
    });
    (prisma.candidateProfile as any).findUnique = async () => ({ id: "cp1" });
    (prisma.candidateSkill as any).findMany = async () => [
      {
        skillId: "s1",
        overallScore: 90,
        skill: { id: "s1", name: "TypeScript", category: "Language", aliases: ["TS"] },
        evidence: [
          { id: "e1", type: "GITHUB_REPO", extractedScore: 90, createdAt: new Date() },
        ],
      },
      {
        skillId: "s2",
        overallScore: 75,
        skill: { id: "s2", name: "Docker", category: "DevOps", aliases: [] },
        evidence: [],
      },
    ];

    const graph = await SkillService.getCandidateSkillGraph("u1");
    assert.equal(graph.totalSkills, 2);
    assert.equal(graph.verifiedSkillsCount, 1);

    const ts = graph.nodes.find((n) => n.skillId === "s1");
    const docker = graph.nodes.find((n) => n.skillId === "s2");
    assert.equal(ts?.isVerified, true);
    assert.equal(ts?.overallScore, 90);
    assert.equal(docker?.isVerified, false);
    assert.equal(docker?.overallScore, 0);
  });

  it("computes skill gaps & anonymized percentiles for an ACTIVE job", async () => {
    (prisma.user as any).findUnique = async () => ({
      id: "u1",
      name: "Candidate",
      isDeleted: false,
    });
    (prisma.candidateProfile as any).findUnique = async () => ({ id: "cp1" });
    (prisma.job as any).findFirst = async () => ({
      id: "job-1",
      title: "Backend Engineer",
      company: { name: "TalentGraph Labs" },
      requirements: [
        {
          skillId: "s1",
          weight: 60,
          minThreshold: 70,
          isPreferred: false,
          skill: { id: "s1", name: "TypeScript", category: "Language" },
        },
        {
          skillId: "s2",
          weight: 40,
          minThreshold: 50,
          isPreferred: true,
          skill: { id: "s2", name: "Docker", category: "DevOps" },
        },
      ],
    });

    let callIdx = 0;
    (prisma.candidateSkill as any).findMany = async () => {
      callIdx += 1;
      if (callIdx === 1) {
        return [
          { skillId: "s1", overallScore: 85, evidence: [{ id: "e1" }] },
        ];
      }
      // 10 cohort scores for s1, only 2 for s2
      return [
        ...Array.from({ length: 10 }, (_, i) => ({
          skillId: "s1",
          overallScore: (i + 1) * 10,
        })),
        { skillId: "s2", overallScore: 60 },
        { skillId: "s2", overallScore: 80 },
      ];
    };

    const result = await SkillService.getSkillGapsForJob("u1", "job-1");
    assert.equal(result.summary.totalRequirements, 2);
    assert.equal(result.summary.metRequirements, 1);
    assert.equal(result.summary.missingEvidenceCount, 1);
    assert.equal(result.summary.hasEnoughCohortData, true);

    const tsGap = result.gaps.find((g) => g.skillId === "s1")!;
    assert.equal(tsGap.metThreshold, true);
    assert.equal(tsGap.gap, 0);
    assert.equal(tsGap.percentile.isAvailable, true);
    assert.equal(tsGap.percentile.percentile, 80);

    const dockerGap = result.gaps.find((g) => g.skillId === "s2")!;
    assert.equal(dockerGap.isVerified, false);
    assert.equal(dockerGap.gap, 50);
    assert.equal(dockerGap.percentile.isAvailable, false);
    assert.equal(dockerGap.percentile.percentile, null);
  });

  it("throws 404 for unknown skill or inactive job", async () => {
    (prisma.user as any).findUnique = async () => ({
      id: "u1",
      name: "Candidate",
      isDeleted: false,
    });
    (prisma.candidateProfile as any).findUnique = async () => ({ id: "cp1" });
    (prisma.skill as any).findUnique = async () => null;
    (prisma.job as any).findFirst = async () => null;

    await assert.rejects(
      SkillService.getCandidateSkillEvidence("u1", "missing-skill"),
      (e: AppError) => e.statusCode === 404,
    );
    await assert.rejects(
      SkillService.getSkillGapsForJob("u1", "missing-job"),
      (e: AppError) => e.statusCode === 404,
    );
  });
});
