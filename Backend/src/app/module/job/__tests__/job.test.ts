import "../../../../test/setup";
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { prisma } from "../../../lib/prisma";
import { AppError } from "../../../utils/AppError";
import {
  detectExperienceLevel,
  extractSkillsDeterministically,
  normalizeWeightsTo100,
} from "../job.helpers";
import { JobService } from "../job.service";
import { JobValidation } from "../job.validation";

const SKILL_UUID_1 = "11111111-1111-4111-8111-111111111111";
const SKILL_UUID_2 = "22222222-2222-4222-8222-222222222222";

describe("JobValidation", () => {
  it("rejects duplicate skillIds, non-positive weights, and empty PATCH bodies", () => {
    assert.equal(
      JobValidation.setJobRequirementsZodSchema.safeParse({
        requirements: [
          { skillId: SKILL_UUID_1, weight: 50, minThreshold: 60 },
          { skillId: SKILL_UUID_1, weight: 50, minThreshold: 60 },
        ],
      }).success,
      false,
    );

    assert.equal(
      JobValidation.setJobRequirementsZodSchema.safeParse({
        requirements: [{ skillId: SKILL_UUID_1, weight: 0, minThreshold: 60 }],
      }).success,
      false,
    );

    assert.equal(JobValidation.updateJobZodSchema.safeParse({}).success, false);
  });
});

describe("job.helpers JD parser", () => {
  const catalog = [
    { id: SKILL_UUID_1, name: "TypeScript", aliases: ["TS"], category: "Language" },
    { id: SKILL_UUID_2, name: "Node.js", aliases: ["NodeJS"], category: "Backend" },
    {
      id: "33333333-3333-4333-8333-333333333333",
      name: "Docker",
      aliases: ["Dockerfile"],
      category: "DevOps",
    },
  ];

  it("extracts skills via names/aliases, detects preferred skills, and normalizes weights to 100", () => {
    const jd =
      "Senior Backend Engineer (5+ years). Strong NodeJS and TS required. Bonus: Docker experience is preferred.";
    const parsed = extractSkillsDeterministically(jd, catalog);

    assert.equal(parsed.source, "taxonomy");
    assert.equal(parsed.experienceLevel, "Senior");
    assert.equal(parsed.suggestedRequirements.length, 3);

    const docker = parsed.suggestedRequirements.find((r) => r.skillName === "Docker");
    assert.equal(docker?.isPreferred, true);

    const weightSum = parsed.suggestedRequirements.reduce(
      (sum, r) => sum + r.suggestedWeight,
      0,
    );
    assert.equal(Number(weightSum.toFixed(2)), 100);
  });

  it("handles experience level detection and weight normalization edge cases", () => {
    assert.equal(detectExperienceLevel("Looking for a Junior Developer"), "Junior / Entry-Level");
    assert.equal(detectExperienceLevel("Principal Architect role"), "Staff / Principal");
    const norm = normalizeWeightsTo100([
      { suggestedWeight: 1 },
      { suggestedWeight: 1 },
      { suggestedWeight: 1 },
    ]);
    const total = norm.reduce((s, i) => s + i.suggestedWeight, 0);
    assert.equal(Number(total.toFixed(2)), 100);
  });
});

describe("JobService verification gate & lifecycle", () => {
  const origRecruiterFind = prisma.recruiterProfile.findUnique;
  const origJobFindFirst = prisma.job.findFirst;
  const origJobCreate = prisma.job.create;
  const origJobUpdate = prisma.job.update;
  const origSkillFindMany = prisma.skill.findMany;
  const origTransaction = prisma.$transaction;

  afterEach(() => {
    (prisma.recruiterProfile as any).findUnique = origRecruiterFind;
    (prisma.job as any).findFirst = origJobFindFirst;
    (prisma.job as any).create = origJobCreate;
    (prisma.job as any).update = origJobUpdate;
    (prisma.skill as any).findMany = origSkillFindMany;
    (prisma as any).$transaction = origTransaction;
  });

  it("allows DRAFT jobs for unverified companies, but blocks ACTIVE with 403", async () => {
    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rp1",
      companyId: "c1",
      company: { id: "c1", verificationStatus: "PENDING" },
    });
    (prisma.job as any).create = async ({ data }: any) => ({
      id: "job-1",
      status: data.status,
      title: data.title,
    });

    const draft = await JobService.createJob("u1", {
      title: "Backend Engineer",
      description: "Build scalable TypeScript services and APIs for TalentGraph.",
      status: "DRAFT",
    });
    assert.equal(draft.status, "DRAFT");

    await assert.rejects(
      JobService.createJob("u1", {
        title: "Backend Engineer",
        description: "Build scalable TypeScript services and APIs for TalentGraph.",
        status: "ACTIVE",
        requirements: [{ skillId: SKILL_UUID_1, weight: 100, minThreshold: 60 }],
      }),
      (e: AppError) => e.statusCode === 403,
    );
  });

  it("blocks publishing ACTIVE on a VERIFIED company when 0 requirements exist (400)", async () => {
    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rp1",
      companyId: "c1",
      company: { id: "c1", verificationStatus: "VERIFIED" },
    });

    await assert.rejects(
      JobService.createJob("u1", {
        title: "Backend Engineer",
        description: "Build scalable TypeScript services and APIs for TalentGraph.",
        status: "ACTIVE",
      }),
      (e: AppError) => e.statusCode === 400,
    );

    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        $queryRaw: async () => [{ id: "job-1", status: "DRAFT", assessmentId: null }],
        jobSkillRequirement: { count: async () => 0 },
        application: { count: async () => 0 },
      });

    await assert.rejects(
      JobService.updateJob("u1", "job-1", { status: "ACTIVE" }),
      (e: AppError) => e.statusCode === 400,
    );
  });

  it("hard-deletes DRAFT job with 0 applications, and archives ACTIVE/applied jobs", async () => {
    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rp1",
      companyId: "c1",
      company: { id: "c1", verificationStatus: "VERIFIED" },
    });

    let hardDeleted = false;
    (prisma.job as any).findFirst = async () => ({
      id: "job-draft",
      status: "DRAFT",
      _count: { applications: 0 },
    });
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        jobSkillRequirement: { deleteMany: async () => ({ count: 0 }) },
        job: {
          delete: async () => {
            hardDeleted = true;
            return {};
          },
        },
      });

    const delRes = await JobService.deleteOrArchiveJob("u1", "job-draft");
    assert.equal(hardDeleted, true);
    assert.equal(delRes.deleted, true);

    (prisma.job as any).findFirst = async () => ({
      id: "job-active",
      status: "ACTIVE",
      _count: { applications: 3 },
    });
    (prisma.job as any).update = async ({ data }: any) => ({
      id: "job-active",
      status: data.status,
      updatedAt: new Date(),
    });

    const archRes = await JobService.deleteOrArchiveJob("u1", "job-active");
    assert.equal(archRes.archived, true);
    assert.equal(archRes.status, "ARCHIVED");
  });
});
