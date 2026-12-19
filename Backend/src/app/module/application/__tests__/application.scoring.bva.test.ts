import "../../../../test/setup";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  POOL_RELATIVE_MIN_FLOOR,
  REQUIRED_BELOW_THRESHOLD_MULTIPLIER,
  computeDeterministicMatch,
  computePoolRelativeRanking,
} from "../application.helpers";

describe("Finding 6: Unified application scoring & BVA (threshold, evidence, pool size)", () => {
  const requiredReq = [
    {
      skillId: "s1",
      weight: 100,
      minThreshold: 70,
      isPreferred: false,
      skill: { id: "s1", name: "TypeScript", category: "Language" },
    },
  ];

  it("BVA: score at threshold-1 (69), threshold (70), and threshold+1 (71) enforces 0.5x penalty in BOTH deterministic and pool-relative scoring", () => {
    // Deterministic (/100)
    const detBelow = computeDeterministicMatch(requiredReq, [
      { skillId: "s1", overallScore: 69, evidence: [{ type: "GITHUB_REPO" }] },
    ]);
    const detAt = computeDeterministicMatch(requiredReq, [
      { skillId: "s1", overallScore: 70, evidence: [{ type: "GITHUB_REPO" }] },
    ]);
    const detAbove = computeDeterministicMatch(requiredReq, [
      { skillId: "s1", overallScore: 71, evidence: [{ type: "GITHUB_REPO" }] },
    ]);

    assert.equal(detBelow.matchScore, 34.5); // 69 * 0.5
    assert.equal(detBelow.perSkillBreakdown[0]?.status, "BELOW_THRESHOLD");
    assert.equal(detBelow.perSkillBreakdown[0]?.metThreshold, false);

    assert.equal(detAt.matchScore, 70);
    assert.equal(detAt.perSkillBreakdown[0]?.status, "VERIFIED");
    assert.equal(detAt.perSkillBreakdown[0]?.metThreshold, true);

    assert.equal(detAbove.matchScore, 71);
    assert.equal(detAbove.perSkillBreakdown[0]?.status, "VERIFIED");
    assert.equal(detAbove.perSkillBreakdown[0]?.metThreshold, true);

    // Pool-relative with leader at 100 (denominator = 100) so threshold-1/threshold/+1 compare identically!
    const pool = computePoolRelativeRanking(requiredReq, [
      {
        applicationId: "a-leader",
        candidateId: "c-leader",
        createdAt: new Date("2026-01-01T00:00:00Z"),
        skills: [{ skillId: "s1", overallScore: 100, evidence: [{ type: "GITHUB_REPO" }] }],
      },
      {
        applicationId: "a-above",
        candidateId: "c-above",
        createdAt: new Date("2026-01-02T00:00:00Z"),
        skills: [{ skillId: "s1", overallScore: 71, evidence: [{ type: "GITHUB_REPO" }] }],
      },
      {
        applicationId: "a-at",
        candidateId: "c-at",
        createdAt: new Date("2026-01-03T00:00:00Z"),
        skills: [{ skillId: "s1", overallScore: 70, evidence: [{ type: "GITHUB_REPO" }] }],
      },
      {
        applicationId: "a-below",
        candidateId: "c-below",
        createdAt: new Date("2026-01-04T00:00:00Z"),
        skills: [{ skillId: "s1", overallScore: 69, evidence: [{ type: "GITHUB_REPO" }] }],
      },
    ]);

    const byId = new Map(pool.map((r) => [r.applicationId, r]));
    assert.equal(byId.get("a-below")!.weightedScore, 34.5);
    assert.equal(byId.get("a-below")!.perSkillBreakdown[0]?.status, "BELOW_THRESHOLD");
    assert.equal(byId.get("a-at")!.weightedScore, 70);
    assert.equal(byId.get("a-at")!.perSkillBreakdown[0]?.status, "VERIFIED");
    assert.equal(byId.get("a-above")!.weightedScore, 71);
    assert.equal(byId.get("a-above")!.perSkillBreakdown[0]?.status, "VERIFIED");
  });

  it("BVA: 0 evidence yields UNVERIFIED/0 score while 1 evidence is scored and counted in pool", () => {
    const det0 = computeDeterministicMatch(requiredReq, [
      { skillId: "s1", overallScore: 95, evidence: [] },
    ]);
    const det1 = computeDeterministicMatch(requiredReq, [
      { skillId: "s1", overallScore: 95, evidence: [{ type: "CV_PARSED" }] },
    ]);
    assert.equal(det0.matchScore, 0);
    assert.equal(det0.perSkillBreakdown[0]?.status, "UNVERIFIED");
    assert.equal(det1.matchScore, 95);
    assert.equal(det1.perSkillBreakdown[0]?.status, "VERIFIED");

    const pool = computePoolRelativeRanking(requiredReq, [
      {
        applicationId: "a0",
        candidateId: "c0",
        createdAt: new Date("2026-01-01T00:00:00Z"),
        skills: [{ skillId: "s1", overallScore: 95, evidence: [] }],
      },
      {
        applicationId: "a1",
        candidateId: "c1",
        createdAt: new Date("2026-01-02T00:00:00Z"),
        skills: [{ skillId: "s1", overallScore: 80, evidence: [{ type: "GITHUB_REPO" }] }],
      },
    ]);

    assert.equal(pool[0]?.applicationId, "a1");
    assert.equal(pool[0]?.weightedScore, 100);
    assert.equal(pool[0]?.perSkillBreakdown[0]?.verifiedPoolCount, 1);
    assert.equal(pool[0]?.perSkillBreakdown[0]?.poolMax, 80);

    assert.equal(pool[1]?.applicationId, "a0");
    assert.equal(pool[1]?.weightedScore, 0);
    assert.equal(pool[1]?.perSkillBreakdown[0]?.status, "UNVERIFIED");
  });

  it("BVA: pool of 0, 1, and 2 applicants behaves cleanly with floor and 0.5x penalty", () => {
    // Pool of 0
    const pool0 = computePoolRelativeRanking(requiredReq, []);
    assert.deepEqual(pool0, []);

    // Pool of 1 (below floor 60 and below threshold 70 -> denominator=60 AND 0.5x penalty)
    const pool1 = computePoolRelativeRanking(requiredReq, [
      {
        applicationId: "only-1",
        candidateId: "c1",
        createdAt: new Date("2026-01-01T00:00:00Z"),
        skills: [{ skillId: "s1", overallScore: 30, evidence: [{ type: "GITHUB_REPO" }] }],
      },
    ]);
    assert.equal(pool1.length, 1);
    assert.equal(pool1[0]?.perSkillBreakdown[0]?.denominator, POOL_RELATIVE_MIN_FLOOR);
    assert.equal(
      pool1[0]?.weightedScore,
      Number(((30 / POOL_RELATIVE_MIN_FLOOR) * 100 * REQUIRED_BELOW_THRESHOLD_MULTIPLIER).toFixed(2)),
    ); // 25

    // Pool of 2 (leader at 80 >= threshold 70, runner-up at 40 < threshold 70 -> 0.5x penalty)
    const pool2 = computePoolRelativeRanking(requiredReq, [
      {
        applicationId: "a1",
        candidateId: "c1",
        createdAt: new Date("2026-01-01T00:00:00Z"),
        skills: [{ skillId: "s1", overallScore: 80, evidence: [{ type: "GITHUB_REPO" }] }],
      },
      {
        applicationId: "a2",
        candidateId: "c2",
        createdAt: new Date("2026-01-02T00:00:00Z"),
        skills: [{ skillId: "s1", overallScore: 40, evidence: [{ type: "GITHUB_REPO" }] }],
      },
    ]);
    assert.equal(pool2.length, 2);
    assert.equal(pool2[0]?.applicationId, "a1");
    assert.equal(pool2[0]?.weightedScore, 100);
    assert.equal(pool2[1]?.applicationId, "a2");
    assert.equal(pool2[1]?.weightedScore, 25); // (40 / 80) * 100 * 0.5
  });

  it("does NOT apply 0.5x penalty to preferred skills below threshold in pool-relative ranking", () => {
    const preferredReq = [
      {
        skillId: "s1",
        weight: 100,
        minThreshold: 70,
        isPreferred: true,
        skill: { id: "s1", name: "Docker", category: "DevOps" },
      },
    ];
    const pool = computePoolRelativeRanking(preferredReq, [
      {
        applicationId: "a1",
        candidateId: "c1",
        createdAt: new Date("2026-01-01T00:00:00Z"),
        skills: [{ skillId: "s1", overallScore: 30, evidence: [{ type: "GITHUB_REPO" }] }],
      },
    ]);
    assert.equal(pool[0]?.weightedScore, 50); // 30 / 60 * 100, NO 0.5x penalty
    assert.equal(pool[0]?.perSkillBreakdown[0]?.status, "VERIFIED");
  });
});
