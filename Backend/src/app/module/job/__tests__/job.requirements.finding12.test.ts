import "../../../../test/setup";
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { prisma } from "../../../lib/prisma";
import { AppError } from "../../../utils/AppError";
import { FakeClock } from "../../../../test/fakes";
import { JobService } from "../job.service";

describe("Finding 12: JobService.getJobRequirements checks user.status and closesAt", () => {
  const origJobFindUnique = prisma.job.findUnique;
  const origRecruiterFindUnique = prisma.recruiterProfile.findUnique;
  const origReqFindMany = prisma.jobSkillRequirement.findMany;

  afterEach(() => {
    (prisma.job as any).findUnique = origJobFindUnique;
    (prisma.recruiterProfile as any).findUnique = origRecruiterFindUnique;
    (prisma.jobSkillRequirement as any).findMany = origReqFindMany;
  });

  it("rejects BLOCKED and DELETED owning recruiters (403) when reading non-public job requirements", async () => {
    (prisma.job as any).findUnique = async () => ({
      id: "job-draft",
      status: "DRAFT",
      closesAt: null,
      companyId: "company-A",
      company: { verificationStatus: "VERIFIED" },
    });
    (prisma.jobSkillRequirement as any).findMany = async () => [
      { id: "req-1", skillId: "s1", weight: 100, minThreshold: 60, isPreferred: false },
    ];

    // BLOCKED owning recruiter -> 403 Forbidden
    (prisma.recruiterProfile as any).findUnique = async () => ({
      companyId: "company-A",
      user: { status: "BLOCKED", isDeleted: false, role: "RECRUITER" },
    });
    await assert.rejects(
      JobService.getJobRequirements("job-draft", "blocked-recruiter-id"),
      (e: unknown) => e instanceof AppError && e.statusCode === 403,
    );

    // DELETED owning recruiter -> 403 Forbidden
    (prisma.recruiterProfile as any).findUnique = async () => ({
      companyId: "company-A",
      user: { status: "DELETED", isDeleted: true, role: "RECRUITER" },
    });
    await assert.rejects(
      JobService.getJobRequirements("job-draft", "deleted-recruiter-id"),
      (e: unknown) => e instanceof AppError && e.statusCode === 403,
    );

    // ACTIVE recruiter from another company -> 404 Not Found
    (prisma.recruiterProfile as any).findUnique = async () => ({
      companyId: "company-B",
      user: { status: "ACTIVE", isDeleted: false, role: "RECRUITER" },
    });
    await assert.rejects(
      JobService.getJobRequirements("job-draft", "other-company-recruiter"),
      (e: unknown) => e instanceof AppError && e.statusCode === 404,
    );

    // ACTIVE owning recruiter -> 200 OK
    (prisma.recruiterProfile as any).findUnique = async () => ({
      companyId: "company-A",
      user: { status: "ACTIVE", isDeleted: false, role: "RECRUITER" },
    });
    const reqs = await JobService.getJobRequirements("job-draft", "active-recruiter-id");
    assert.equal(reqs.length, 1);
  });

  it("hides expired ACTIVE job requirements (closesAt <= now) from public/anonymous viewers while allowing active owning recruiter", async () => {
    const closesAt = new Date("2026-06-15T12:00:00.000Z");
    (prisma.job as any).findUnique = async () => ({
      id: "job-expired",
      status: "ACTIVE",
      closesAt,
      companyId: "company-A",
      company: { verificationStatus: "VERIFIED" },
    });
    (prisma.jobSkillRequirement as any).findMany = async () => [
      { id: "req-1", skillId: "s1", weight: 100, minThreshold: 60, isPreferred: false },
    ];

    // Public viewer at closesAt - 1ms -> allowed
    const openReqs = await JobService.getJobRequirements("job-expired", undefined, {
      clock: new FakeClock(closesAt.getTime() - 1),
    });
    assert.equal(openReqs.length, 1);

    // Public viewer at exact closesAt -> 404
    await assert.rejects(
      JobService.getJobRequirements("job-expired", undefined, {
        clock: new FakeClock(closesAt.getTime()),
      }),
      (e: unknown) => e instanceof AppError && e.statusCode === 404,
    );

    // Active owning recruiter at closesAt -> allowed
    (prisma.recruiterProfile as any).findUnique = async () => ({
      companyId: "company-A",
      user: { status: "ACTIVE", isDeleted: false, role: "SUB_RECRUITER" },
    });
    const ownerReqs = await JobService.getJobRequirements(
      "job-expired",
      "active-sub-recruiter",
      { clock: new FakeClock(closesAt.getTime()) },
    );
    assert.equal(ownerReqs.length, 1);
  });
});
