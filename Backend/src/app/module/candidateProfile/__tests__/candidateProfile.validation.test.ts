import "../../../../test/setup";
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { prisma } from "../../../lib/prisma";
import { AppError } from "../../../utils/AppError";
import { CandidateProfileService } from "../candidateProfile.service";
import { CandidateProfileValidation } from "../candidateProfile.validation";

describe("CandidateProfileValidation.updateCandidateProfileZodSchema", () => {
  it("accepts valid http/https links and strips empty cleared links", () => {
    const res = CandidateProfileValidation.updateCandidateProfileZodSchema.safeParse({
      links: {
        github: "https://github.com/octocat",
        website: "http://example.com",
        linkedin: "",
      },
    });
    assert.equal(res.success, true);
    if (res.success) {
      assert.deepEqual(res.data.links, {
        github: "https://github.com/octocat",
        website: "http://example.com",
      });
    }
  });

  it("accepts custom platform link names (e.g. Facebook, Codeforces, LeetCode)", () => {
    const res = CandidateProfileValidation.updateCandidateProfileZodSchema.safeParse({
      links: {
        GitHub: "https://github.com/octocat",
        Facebook: "https://facebook.com/octocat",
        Codeforces: "https://codeforces.com/profile/octocat",
        "X / Twitter": "https://x.com/octocat",
        "  LeetCode  ": "https://leetcode.com/octocat",
      },
    });
    assert.equal(res.success, true);
    if (res.success) {
      assert.deepEqual(res.data.links, {
        GitHub: "https://github.com/octocat",
        Facebook: "https://facebook.com/octocat",
        Codeforces: "https://codeforces.com/profile/octocat",
        "X / Twitter": "https://x.com/octocat",
        LeetCode: "https://leetcode.com/octocat",
      });
    }
  });

  it("rejects case-insensitive duplicate platform keys and forbidden prototype keys", () => {
    const dup = CandidateProfileValidation.updateCandidateProfileZodSchema.safeParse({
      links: {
        Facebook: "https://facebook.com/one",
        facebook: "https://facebook.com/two",
      },
    });
    assert.equal(dup.success, false);

    const protoKey = JSON.parse(
      '{"links":{"__proto__":"https://example.com"}}',
    ) as unknown;
    assert.equal(
      CandidateProfileValidation.updateCandidateProfileZodSchema.safeParse(protoKey).success,
      false,
    );
    assert.equal(
      CandidateProfileValidation.updateCandidateProfileZodSchema.safeParse({
        links: { constructor: "https://example.com" },
      }).success,
      false,
    );
  });

  it("rejects javascript: or malformed URLs in links", () => {
    for (const bad of [
      "javascript:alert(1)",
      "ftp://example.com",
      "not-a-url",
      "https://notahost",
      "https://example.com/with space",
    ]) {
      const res = CandidateProfileValidation.updateCandidateProfileZodSchema.safeParse({
        links: { website: bad },
      });
      assert.equal(res.success, false, `Expected rejection for ${bad}`);
    }
  });

  it("rejects empty PATCH {} payloads", () => {
    const res = CandidateProfileValidation.updateCandidateProfileZodSchema.safeParse({});
    assert.equal(res.success, false);
  });
});

describe("CandidateProfileService.updateCandidateProfile", () => {
  const origUserFind = prisma.user.findUnique;
  const origProfileFind = prisma.candidateProfile.findUnique;
  const origProfileUpdate = prisma.candidateProfile.update;

  afterEach(() => {
    (prisma.user as any).findUnique = origUserFind;
    (prisma.candidateProfile as any).findUnique = origProfileFind;
    (prisma.candidateProfile as any).update = origProfileUpdate;
  });

  it("returns full ICandidateProfileResponse including email and imageUrl", async () => {
    (prisma.user as any).findUnique = async () => ({
      id: "u1",
      name: "Ayesha",
      email: "ayesha@example.com",
      imageUrl: "https://cdn.example.com/avatar.png",
      isDeleted: false,
    });
    (prisma.candidateProfile as any).findUnique = async () => ({ id: "cp1" });
    (prisma.candidateProfile as any).update = async () => ({
      id: "cp1",
      name: "Ayesha",
      headline: "Backend Engineer",
      education: [],
      links: { github: "https://github.com/ayesha" },
      cvUrl: "",
      subscriptionTier: "FREE",
      githubSyncCount: 1,
      githubSyncResetAt: new Date(Date.now() + 86_400_000),
      skills: [],
    });

    const result = await CandidateProfileService.updateCandidateProfile("u1", {
      headline: "Backend Engineer",
    });

    assert.equal(result.email, "ayesha@example.com");
    assert.equal(result.imageUrl, "https://cdn.example.com/avatar.png");
    assert.equal(result.headline, "Backend Engineer");
    assert.equal(result.syncQuota.remaining, 2);
  });

  it("throws 404 when user is deleted or missing", async () => {
    (prisma.user as any).findUnique = async () => null;
    await assert.rejects(
      CandidateProfileService.updateCandidateProfile("missing", { headline: "x" }),
      (e: AppError) => e.statusCode === 404,
    );
  });
});
