import "../../../../test/setup";
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { prisma } from "../../../lib/prisma";
import { FakeClock } from "../../../../test/fakes";
import { CandidateProfileService } from "../candidateProfile.service";
import { CandidateProfileValidation } from "../candidateProfile.validation";

describe("Finding 13 (item 3): CandidateProfile verifiedSkills evidence gating, quota window, and validation limits", () => {
  const origUserFind = prisma.user.findUnique;

  afterEach(() => {
    (prisma.user as any).findUnique = origUserFind;
  });

  it("BVA: includes 1-evidence skills in verifiedSkills and excludes 0-evidence skills", async () => {
    const resetAt = new Date("2027-01-01T00:00:00.000Z");
    const clock = new FakeClock(resetAt.getTime() - 10_000);

    (prisma.user as any).findUnique = async () => ({
      id: "u1",
      name: "Candidate One",
      email: "cand@example.com",
      imageUrl: "",
      isDeleted: false,
      candidateProfile: {
        id: "cp1",
        userId: "u1",
        name: "Candidate One",
        headline: "Engineer",
        education: [],
        links: {},
        cvUrl: "",
        subscriptionTier: "FREE",
        githubSyncCount: 1,
        githubSyncResetAt: resetAt,
        skills: [
          {
            skillId: "s-unverified",
            overallScore: 92,
            skill: { name: "Rust", category: "Language" },
            evidence: [],
          },
          {
            skillId: "s-verified",
            overallScore: 81,
            skill: { name: "TypeScript", category: "Language" },
            evidence: [{ id: "ev-1" }],
          },
        ],
      },
    });

    const profile = await CandidateProfileService.getCandidateProfile("u1", { clock });
    assert.equal(profile.verifiedSkills.length, 1);
    assert.equal(profile.verifiedSkills[0]?.id, "s-verified");
    assert.equal(profile.verifiedSkills[0]?.evidenceCount, 1);
    assert.equal(profile.verifiedSkills[0]?.overallScore, 81);
  });

  it("BVA: computes syncQuota against current Dhaka window at resetAt-1ms, resetAt, resetAt+1ms, and null", async () => {
    const resetAt = new Date("2026-11-30T18:00:00.000Z"); // 2026-12-01 00:00:00 Asia/Dhaka

    const mockUserWithQuota = (count: number, reset: Date | null) => {
      (prisma.user as any).findUnique = async () => ({
        id: "u1",
        name: "Candidate One",
        email: "cand@example.com",
        imageUrl: "",
        isDeleted: false,
        candidateProfile: {
          id: "cp1",
          userId: "u1",
          name: "Candidate One",
          headline: "",
          education: [],
          links: {},
          cvUrl: "",
          subscriptionTier: "FREE",
          githubSyncCount: count,
          githubSyncResetAt: reset,
          skills: [],
        },
      });
    };

    // resetAt - 1ms -> still in active window
    mockUserWithQuota(3, resetAt);
    const active = await CandidateProfileService.getCandidateProfile("u1", {
      clock: new FakeClock(resetAt.getTime() - 1),
    });
    assert.equal(active.syncQuota.used, 3);
    assert.equal(active.syncQuota.remaining, 0);
    assert.equal(active.syncQuota.resetAt?.getTime(), resetAt.getTime());

    // exact resetAt -> expired, resets to 0 used / 3 remaining and advances resetAt
    mockUserWithQuota(3, resetAt);
    const atBoundary = await CandidateProfileService.getCandidateProfile("u1", {
      clock: new FakeClock(resetAt.getTime()),
    });
    assert.equal(atBoundary.syncQuota.used, 0);
    assert.equal(atBoundary.syncQuota.remaining, 3);
    assert.ok(
      atBoundary.syncQuota.resetAt &&
        atBoundary.syncQuota.resetAt.getTime() > resetAt.getTime(),
      "Expected resetAt to advance to next Dhaka month boundary",
    );

    // resetAt + 1ms -> expired
    mockUserWithQuota(2, resetAt);
    const afterBoundary = await CandidateProfileService.getCandidateProfile("u1", {
      clock: new FakeClock(resetAt.getTime() + 1),
    });
    assert.equal(afterBoundary.syncQuota.used, 0);
    assert.equal(afterBoundary.syncQuota.remaining, 3);

    // null resetAt -> expired
    mockUserWithQuota(2, null);
    const nullReset = await CandidateProfileService.getCandidateProfile("u1", {
      clock: new FakeClock(resetAt.getTime()),
    });
    assert.equal(nullReset.syncQuota.used, 0);
    assert.equal(nullReset.syncQuota.remaining, 3);
  });

  it("BVA: enforces MAX_EDUCATION_ITEMS (30), MAX_EDUCATION_INSTITUTION_LENGTH (200), and MAX_PROFILE_LINKS (20)", () => {
    const valid30 = Array.from({ length: 30 }, (_, i) => ({
      institution: `University ${i + 1}`,
    }));
    const invalid31 = [...valid30, { institution: "University 31" }];

    assert.equal(
      CandidateProfileValidation.updateCandidateProfileZodSchema.safeParse({
        education: valid30,
      }).success,
      true,
    );
    assert.equal(
      CandidateProfileValidation.updateCandidateProfileZodSchema.safeParse({
        education: invalid31,
      }).success,
      false,
    );

    assert.equal(
      CandidateProfileValidation.updateCandidateProfileZodSchema.safeParse({
        education: [{ institution: "A".repeat(200) }],
      }).success,
      true,
    );
    assert.equal(
      CandidateProfileValidation.updateCandidateProfileZodSchema.safeParse({
        education: [{ institution: "A".repeat(201) }],
      }).success,
      false,
    );

    const valid20Links = Object.fromEntries(
      Array.from({ length: 20 }, (_, i) => [`link${i}`, `https://example.com/${i}`]),
    );
    const invalid21Links = { ...valid20Links, link20: "https://example.com/20" };

    assert.equal(
      CandidateProfileValidation.updateCandidateProfileZodSchema.safeParse({
        links: valid20Links,
      }).success,
      true,
    );
    assert.equal(
      CandidateProfileValidation.updateCandidateProfileZodSchema.safeParse({
        links: invalid21Links,
      }).success,
      false,
    );

    // Unicode allowed in headline and institution
    assert.equal(
      CandidateProfileValidation.updateCandidateProfileZodSchema.safeParse({
        headline: "প্রকৌশলী · Senior Engineer 🚀",
        education: [{ institution: "ঢাকা বিশ্ববিদ্যালয়" }],
      }).success,
      true,
    );
  });
});
