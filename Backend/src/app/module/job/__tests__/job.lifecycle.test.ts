import "../../../../test/setup";
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { prisma } from "../../../lib/prisma";
import { AppError } from "../../../utils/AppError";
import { FakeClock } from "../../../../test/fakes";
import { JobService } from "../job.service";

const ASSESSMENT_A = "11111111-1111-4111-8111-111111111111";
const ASSESSMENT_B = "22222222-2222-4222-8222-222222222222";

describe("Finding 13 (items 1-2): JobService isJobOpen, assessmentId lock, and pagination/search BVA", () => {
  const origRecruiterFind = prisma.recruiterProfile.findUnique;
  const origJobFindMany = prisma.job.findMany;
  const origJobCount = prisma.job.count;
  const origJobFindFirst = prisma.job.findFirst;
  const origJobUpdate = prisma.job.update;
  const origAssessmentFind = prisma.assessmentTemplate.findUnique;
  const origTransaction = prisma.$transaction;

  afterEach(() => {
    (prisma.recruiterProfile as any).findUnique = origRecruiterFind;
    (prisma.job as any).findMany = origJobFindMany;
    (prisma.job as any).count = origJobCount;
    (prisma.job as any).findFirst = origJobFindFirst;
    (prisma.job as any).update = origJobUpdate;
    (prisma.assessmentTemplate as any).findUnique = origAssessmentFind;
    (prisma as any).$transaction = origTransaction;
  });

  it("getPublicJobs filters expired closesAt via DB where clause using injected clock", async () => {
    const now = new Date("2026-06-15T12:00:00.000Z");
    const clock = new FakeClock(now);
    let capturedWhere: any;

    (prisma.job as any).findMany = async ({ where }: any) => {
      capturedWhere = where;
      return [];
    };
    (prisma.job as any).count = async () => 0;

    await JobService.getPublicJobs({}, { clock });

    assert.ok(Array.isArray(capturedWhere?.AND), "Expected AND conditions in public job query");
    const closesAtFilter = capturedWhere.AND.find(
      (cond: any) =>
        Array.isArray(cond?.OR) &&
        cond.OR.some((c: any) => c.closesAt === null) &&
        cond.OR.some((c: any) => c.closesAt?.gt instanceof Date),
    );
    assert.ok(
      closesAtFilter,
      "Expected getPublicJobs where clause to restrict to closesAt IS NULL OR closesAt > now",
    );
    const gtClause = closesAtFilter.OR.find((c: any) => c.closesAt?.gt instanceof Date);
    assert.equal(gtClause.closesAt.gt.getTime(), now.getTime());
  });

  it("BVA: getPublicJobById allows closesAt-1ms and null, rejects closesAt and closesAt+1ms (404)", async () => {
    const closesAt = new Date("2026-06-15T12:00:00.000Z");
    const makeJob = (c: Date | null) => ({
      id: "job-1",
      title: "Backend Engineer",
      status: "ACTIVE",
      closesAt: c,
      company: { id: "c1", name: "Acme", verificationStatus: "VERIFIED" },
    });

    // closesAt - 1ms -> open
    (prisma.job as any).findFirst = async () => makeJob(closesAt);
    const open = await JobService.getPublicJobById("job-1", {
      clock: new FakeClock(closesAt.getTime() - 1),
    });
    assert.equal(open.id, "job-1");

    // null closesAt -> open
    (prisma.job as any).findFirst = async () => makeJob(null);
    const noDeadline = await JobService.getPublicJobById("job-1", {
      clock: new FakeClock(closesAt.getTime() + 999_999),
    });
    assert.equal(noDeadline.id, "job-1");

    // exact closesAt -> closed (404)
    (prisma.job as any).findFirst = async () => makeJob(closesAt);
    await assert.rejects(
      JobService.getPublicJobById("job-1", { clock: new FakeClock(closesAt.getTime()) }),
      (e: unknown) => e instanceof AppError && e.statusCode === 404,
    );

    // closesAt + 1ms -> closed (404)
    await assert.rejects(
      JobService.getPublicJobById("job-1", { clock: new FakeClock(closesAt.getTime() + 1) }),
      (e: unknown) => e instanceof AppError && e.statusCode === 404,
    );
  });

  it("locks assessmentId on updateJob once applications exist (409), while allowing changes when 0 applications exist", async () => {
    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rp1",
      companyId: "c1",
      company: { id: "c1", verificationStatus: "VERIFIED" },
    });
    (prisma.assessmentTemplate as any).findUnique = async ({ where }: any) => ({
      id: where.id,
      companyId: "c1",
    });

    let appCount = 1;
    let lockedAssessmentId: string | null = ASSESSMENT_A;
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        $queryRaw: async () => [
          {
            id: "job-1",
            status: "ACTIVE",
            assessmentId: lockedAssessmentId,
          },
        ],
        jobSkillRequirement: { count: async () => 1 },
        application: { count: async () => appCount },
        job: {
          update: async ({ data }: any) => ({
            id: "job-1",
            assessmentId: data.assessmentId !== undefined ? data.assessmentId : lockedAssessmentId,
            title: data.title ?? "Role",
          }),
        },
      });
    (prisma.job as any).findFirst = async () => ({
      id: "job-1",
      companyId: "c1",
      assessmentId: lockedAssessmentId,
      _count: { requirements: 1, applications: appCount },
    });
    (prisma.job as any).update = async ({ data }: any) => ({
      id: "job-1",
      ...data,
    });

    // 1. Changing assessmentId when applications exist -> 409 Conflict
    await assert.rejects(
      JobService.updateJob("u1", "job-1", { assessmentId: ASSESSMENT_B }),
      (e: unknown) => e instanceof AppError && e.statusCode === 409,
    );

    // 2. Detaching assessmentId (null) when applications exist -> 409 Conflict
    await assert.rejects(
      JobService.updateJob("u1", "job-1", { assessmentId: null }),
      (e: unknown) => e instanceof AppError && e.statusCode === 409,
    );

    // 3. Attaching assessmentId when previously null and applications exist -> 409 Conflict
    lockedAssessmentId = null;
    await assert.rejects(
      JobService.updateJob("u1", "job-1", { assessmentId: ASSESSMENT_A }),
      (e: unknown) => e instanceof AppError && e.statusCode === 409,
    );

    // 4. Sending unchanged assessmentId along with title update -> allowed (200)
    lockedAssessmentId = ASSESSMENT_A;
    const sameRes = await JobService.updateJob("u1", "job-1", {
      title: "Updated Role Title",
      assessmentId: ASSESSMENT_A,
    });
    assert.equal(sameRes.assessmentId, ASSESSMENT_A);

    // 5. Changing assessmentId when 0 applications exist -> allowed (200)
    appCount = 0;
    const changed = await JobService.updateJob("u1", "job-1", {
      assessmentId: ASSESSMENT_B,
    });
    assert.equal(changed.assessmentId, ASSESSMENT_B);
  });

  it("BVA: safely clamps decimal/negative/huge pagination and rejects searchTerm > 100 chars (400)", async () => {
    let capturedTake = 0;
    let capturedSkip = 0;
    (prisma.job as any).findMany = async ({ take, skip }: any) => {
      capturedTake = take;
      capturedSkip = skip;
      return [];
    };
    (prisma.job as any).count = async () => 0;

    const res = await JobService.getPublicJobs({
      page: "9999999999999" as any,
      limit: "2.9" as any,
    });
    assert.equal(Number.isInteger(capturedTake), true);
    assert.equal(Number.isInteger(capturedSkip), true);
    assert.equal(capturedTake, 2);
    assert.ok(res.meta.page <= 10_000, `Expected page clamped <= 10000, got ${res.meta.page}`);

    await assert.rejects(
      JobService.getPublicJobs({ searchTerm: "a".repeat(101) }),
      (e: unknown) => e instanceof AppError && e.statusCode === 400,
    );
  });

  it("consumes a PAY_PER_JOB credit when publishing DRAFT -> ACTIVE and skips when already ACTIVE", async () => {
    let creditDecrements = 0;
    let syncedTier: string | null = null;
    let currentStatus = "DRAFT";

    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rp1",
      companyId: "c-ppj",
      company: {
        id: "c-ppj",
        verificationStatus: "VERIFIED",
        subscriptionTier: "PAY_PER_JOB",
      },
    });
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        $queryRaw: async () => [
          { id: "job-ppj", status: currentStatus, assessmentId: null },
        ],
        jobSkillRequirement: { count: async () => 1 },
        job: {
          update: async ({ data }: any) => ({ id: "job-ppj", ...data }),
        },
        subscription: {
          findFirst: async () => ({ id: "sub-ppj" }),
          updateMany: async (args: any) => {
            if (args.data?.jobSlotCreditsRemaining?.decrement === 1) {
              creditDecrements += 1;
            }
            return { count: 1 };
          },
          findMany: async () => [],
        },
        company: {
          update: async ({ data }: any) => {
            syncedTier = data.subscriptionTier;
            return data;
          },
        },
      });

    await JobService.updateJob("u1", "job-ppj", { status: "ACTIVE" });
    assert.equal(creditDecrements, 1);
    assert.equal(syncedTier, "FREE");

    currentStatus = "ACTIVE";
    await JobService.updateJob("u1", "job-ppj", { status: "ACTIVE", title: "Retitled" });
    assert.equal(creditDecrements, 1);
  });

  it("blocks STARTER ACTIVE publish at 2/2 quota (403) while still allowing DRAFT saves", async () => {
    let createCalled = false;

    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rp-starter",
      companyId: "c-starter",
      company: {
        id: "c-starter",
        verificationStatus: "VERIFIED",
        subscriptionTier: "STARTER",
      },
    });
    (prisma.skill as any).findMany = async () => [{ id: "skill-1" }];
    (prisma.job as any).create = async ({ data }: any) => {
      createCalled = true;
      return { id: "draft-1", ...data };
    };
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        job: {
          count: async () => 2,
          create: async () => {
            createCalled = true;
            return { id: "should-not-create" };
          },
        },
        subscription: {
          findFirst: async () => null,
        },
      });

    await assert.rejects(
      JobService.createJob("u1", {
        title: "Backend Engineer",
        description: "Build reliable distributed APIs and data pipelines.",
        status: "ACTIVE",
        requirements: [{ skillId: "skill-1", weight: 100, minThreshold: 0 }],
      }),
      (e: unknown) =>
        e instanceof AppError &&
        e.statusCode === 403 &&
        e.message.includes("Job posting quota exhausted"),
    );
    assert.equal(createCalled, false);

    const draft = await JobService.createJob("u1", {
      title: "Backend Engineer",
      description: "Build reliable distributed APIs and data pipelines.",
      status: "DRAFT",
      requirements: [{ skillId: "skill-1", weight: 100, minThreshold: 0 }],
    });
    assert.equal(createCalled, true);
    assert.equal(draft.status, "DRAFT");
  });

  it("allows STARTER publish at 2/2 active jobs when a stacked PAY_PER_JOB credit exists", async () => {
    let creditDecrements = 0;

    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rp-starter",
      companyId: "c-starter",
      company: {
        id: "c-starter",
        verificationStatus: "VERIFIED",
        subscriptionTier: "STARTER",
      },
    });
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        $queryRaw: async () => [
          { id: "job-stacked", status: "DRAFT", assessmentId: null },
        ],
        jobSkillRequirement: { count: async () => 1 },
        job: {
          count: async () => 2,
          update: async ({ data }: any) => ({ id: "job-stacked", ...data }),
        },
        subscription: {
          findFirst: async () => ({ id: "sub-stacked-ppj" }),
          updateMany: async (args: any) => {
            if (args.data?.jobSlotCreditsRemaining?.decrement === 1) {
              creditDecrements += 1;
            }
            return { count: 1 };
          },
          findMany: async () => [],
        },
        company: {
          update: async ({ data }: any) => data,
        },
      });

    const updated = await JobService.updateJob("u1", "job-stacked", {
      status: "ACTIVE",
    });
    assert.equal(updated.status, "ACTIVE");
    assert.equal(creditDecrements, 1);
  });

  it("rejects PAY_PER_JOB DRAFT -> ACTIVE publish with 403 when 0 credits remain", async () => {
    let updateCalled = false;

    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rp-ppj",
      companyId: "c-ppj-empty",
      company: {
        id: "c-ppj-empty",
        verificationStatus: "VERIFIED",
        subscriptionTier: "PAY_PER_JOB",
      },
    });
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        $queryRaw: async () => [
          { id: "job-ppj-empty", status: "DRAFT", assessmentId: null },
        ],
        jobSkillRequirement: { count: async () => 1 },
        job: {
          update: async () => {
            updateCalled = true;
            return { id: "job-ppj-empty" };
          },
        },
        subscription: {
          findFirst: async () => null,
        },
      });

    await assert.rejects(
      JobService.updateJob("u1", "job-ppj-empty", { status: "ACTIVE" }),
      (e: unknown) =>
        e instanceof AppError &&
        e.statusCode === 403 &&
        e.message.includes("Job posting quota exhausted"),
    );
    assert.equal(updateCalled, false);
  });
});
