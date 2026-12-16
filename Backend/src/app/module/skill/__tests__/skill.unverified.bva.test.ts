import "../../../../test/setup";
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { prisma } from "../../../lib/prisma";
import { ApplicationService } from "../../application/application.service";
import {
  MIN_COHORT_REQUIRED,
  computeAnonymizedPercentile,
} from "../skill.helpers";

describe("Finding 13 (item 4): Unverified skill percentile badge & 0 vs 1 evidence BVA", () => {
  const origUserFind = prisma.user.findUnique;
  const origProfileFind = prisma.candidateProfile.findUnique;
  const origAppFindFirst = prisma.application.findFirst;
  const origCandSkillFindMany = prisma.candidateSkill.findMany;

  afterEach(() => {
    (prisma.user as any).findUnique = origUserFind;
    (prisma.candidateProfile as any).findUnique = origProfileFind;
    (prisma.application as any).findFirst = origAppFindFirst;
    (prisma.candidateSkill as any).findMany = origCandSkillFindMany;
  });

  it("returns badge 'Unverified' (never 'Verified · Building peer pool' or a percentile) when isVerified=false", () => {
    // Small cohort (< 5) + unverified
    const small = computeAnonymizedPercentile(
      "s1",
      "Docker",
      0,
      [70, 80, 90],
      MIN_COHORT_REQUIRED,
      false,
    );
    assert.equal(small.isAvailable, false);
    assert.equal(small.percentile, null);
    assert.equal(small.badge, "Unverified");

    // Large cohort (>= 5) + unverified
    const large = computeAnonymizedPercentile(
      "s1",
      "Docker",
      0,
      [20, 40, 60, 80, 90, 95],
      MIN_COHORT_REQUIRED,
      false,
    );
    assert.equal(large.isAvailable, false);
    assert.equal(large.percentile, null);
    assert.equal(large.badge, "Unverified");

    // Verified + small cohort -> "Verified · Building peer pool"
    const verifiedSmall = computeAnonymizedPercentile(
      "s1",
      "Docker",
      80,
      [70, 80, 90, 95],
      MIN_COHORT_REQUIRED,
      true,
    );
    assert.equal(verifiedSmall.isAvailable, false);
    assert.equal(verifiedSmall.percentile, null);
    assert.equal(verifiedSmall.badge, "Verified · Building peer pool");

    // Verified + cohort == 5 -> computed percentile
    const verifiedLarge = computeAnonymizedPercentile(
      "s1",
      "Docker",
      80,
      [20, 40, 60, 80, 100],
      MIN_COHORT_REQUIRED,
      true,
    );
    assert.equal(verifiedLarge.isAvailable, true);
    assert.equal(verifiedLarge.percentile, 75);
    assert.equal(verifiedLarge.badge, "Ahead of 75% of peers");
  });

  it("ApplicationService.getApplicationPercentiles marks 0-evidence skills as Unverified even when cohort >= 5", async () => {
    (prisma.user as any).findUnique = async () => ({
      id: "u1",
      name: "Candidate",
      isDeleted: false,
    });
    (prisma.candidateProfile as any).findUnique = async () => ({
      id: "cp1",
      name: "Candidate",
      skills: [],
    });
    (prisma.application as any).findFirst = async () => ({
      id: "app-1",
      jobId: "job-1",
      job: {
        id: "job-1",
        title: "Backend Eng",
        requirements: [
          { skillId: "s-unver", skill: { id: "s-unver", name: "Go" } },
          { skillId: "s-ver", skill: { id: "s-ver", name: "TypeScript" } },
        ],
      },
    });

    let call = 0;
    (prisma.candidateSkill as any).findMany = async () => {
      call += 1;
      if (call === 1) {
        return [
          { skillId: "s-unver", overallScore: 90, evidence: [] }, // 0 evidence!
          { skillId: "s-ver", overallScore: 80, evidence: [{ id: "e1" }] }, // 1 evidence!
        ];
      }
      return [
        ...[10, 20, 30, 40, 50, 60].map((s) => ({ skillId: "s-unver", overallScore: s })),
        ...[20, 40, 60, 80, 100].map((s) => ({ skillId: "s-ver", overallScore: s })),
      ];
    };

    const res = await ApplicationService.getApplicationPercentiles("u1", "app-1");
    const goPct = res.percentiles.find((p) => p.skillId === "s-unver")!;
    const tsPct = res.percentiles.find((p) => p.skillId === "s-ver")!;

    assert.equal(goPct.isAvailable, false);
    assert.equal(goPct.percentile, null);
    assert.equal(goPct.badge, "Unverified");

    assert.equal(tsPct.isAvailable, true);
    assert.equal(tsPct.percentile, 75);
    assert.equal(tsPct.badge, "Ahead of 75% of peers");
  });
});
