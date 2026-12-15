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
  it("withholds percentile and returns building-pool badge when cohort size < MIN_COHORT_REQUIRED (5)", () => {
    assert.equal(MIN_COHORT_REQUIRED, 5);
    const res = computeAnonymizedPercentile("s1", "TypeScript", 85, [70, 80, 90, 95]);
    assert.equal(res.isAvailable, false);
    assert.equal(res.percentile, null);
    assert.equal(res.eligibleCohortSize, 4);
    assert.equal(res.minCohortRequired, MIN_COHORT_REQUIRED);
    assert.equal(res.badge, "Verified · Building peer pool");
  });

  it("computes strictly-lower peer percentile capped at 99 when cohort size >= 5", () => {
    const smallCohort = [20, 40, 60, 80, 100];
    const mid = computeAnonymizedPercentile("s1", "TypeScript", 80, smallCohort);
    assert.equal(mid.isAvailable, true);
    assert.equal(mid.percentile, 75);
    assert.equal(mid.eligibleCohortSize, 5);
    assert.equal(mid.badge, "Ahead of 75% of peers");

    const top = computeAnonymizedPercentile("s1", "TypeScript", 100, smallCohort);
    assert.equal(top.isAvailable, true);
    assert.equal(top.percentile, 99);
    assert.equal(top.badge, "Ahead of 99% of peers");

    const cohort10 = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
    const res = computeAnonymizedPercentile("s1", "TypeScript", 80, cohort10);
    assert.equal(res.isAvailable, true);
    assert.equal(res.percentile, 77);
    assert.equal(res.eligibleCohortSize, 10);
    assert.equal(res.badge, "Ahead of 77% of peers");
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
  const origCandidateSkillFindUnique = prisma.candidateSkill.findUnique;
  const origJobFindFirst = prisma.job.findFirst;

  afterEach(() => {
    (prisma.skill as any).findMany = origSkillFindMany;
    (prisma.skill as any).findUnique = origSkillFindUnique;
    (prisma.user as any).findUnique = origUserFindUnique;
    (prisma.candidateProfile as any).findUnique = origProfileFindUnique;
    (prisma.candidateSkill as any).findMany = origCandidateSkillFindMany;
    (prisma.candidateSkill as any).findUnique = origCandidateSkillFindUnique;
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
    const syncedAt = new Date("2026-12-01T00:00:00.000Z");
    const sampleDossier = { summary: "Strong async TS patterns" };
    (prisma.candidateSkill as any).findMany = async () => [
      {
        skillId: "s1",
        overallScore: 90,
        dossier: sampleDossier,
        scoredByModel: "gemini-2.5-flash",
        isFallbackScored: false,
        rubricVersion: "v2",
        lastSyncedAt: syncedAt,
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
    assert.deepEqual(ts?.dossier, sampleDossier);
    assert.equal(ts?.scoredByModel, "gemini-2.5-flash");
    assert.equal(ts?.isFallbackScored, false);
    assert.equal(ts?.rubricVersion, "v2");
    assert.deepEqual(ts?.lastSyncedAt, syncedAt);
    assert.equal(docker?.isVerified, false);
    assert.equal(docker?.overallScore, 0);
    assert.equal(docker?.dossier, null);
    assert.equal(docker?.scoredByModel, null);
    assert.equal(docker?.isFallbackScored, false);
    assert.equal(docker?.rubricVersion, null);
    assert.equal(docker?.lastSyncedAt, null);

    (prisma.skill as any).findUnique = async () => ({
      id: "s1",
      name: "TypeScript",
      category: "Language",
      aliases: ["TS"],
    });
    (prisma.candidateSkill as any).findUnique = async () => ({
      overallScore: 90,
      dossier: sampleDossier,
      scoredByModel: "gemini-2.5-flash",
      isFallbackScored: true,
      rubricVersion: "v2",
      lastSyncedAt: syncedAt,
      evidence: [],
    });
    const evRes = await SkillService.getCandidateSkillEvidence("u1", "s1");
    assert.deepEqual(evRes.dossier, sampleDossier);
    assert.equal(evRes.scoredByModel, "gemini-2.5-flash");
    assert.equal(evRes.isFallbackScored, true);
    assert.equal(evRes.rubricVersion, "v2");
    assert.deepEqual(evRes.lastSyncedAt, syncedAt);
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
    assert.equal(tsGap.percentile.percentile, 88);
    assert.equal(tsGap.percentile.badge, "Ahead of 88% of peers");

    const dockerGap = result.gaps.find((g) => g.skillId === "s2")!;
    assert.equal(dockerGap.isVerified, false);
    assert.equal(dockerGap.gap, 50);
    assert.equal(dockerGap.percentile.isAvailable, false);
    assert.equal(dockerGap.percentile.percentile, null);
    assert.equal(dockerGap.percentile.badge, "Verified · Building peer pool");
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
