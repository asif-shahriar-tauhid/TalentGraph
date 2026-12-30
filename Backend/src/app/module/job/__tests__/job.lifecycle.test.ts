import "../../../../test/setup";
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { prisma } from "../../../lib/prisma";
import { AppError } from "../../../utils/AppError";
import { FakeClock } from "../../../../test/fakes";
import { JobService } from "../job.service";

const ASSESSMENT_A = "11111111-1111-4111-8111-111111111111";
const ASSESSMENT_B = "22222222-2222-4222-8222-222222222222";
const SKILL_A = "33333333-3333-4333-8333-333333333333";

describe("Finding 13 (items 1-2): JobService isJobOpen, assessmentId lock, and pagination/search BVA", () => {
  const origRecruiterFind = prisma.recruiterProfile.findUnique;
  const origJobFindMany = prisma.job.findMany;
  const origJobCount = prisma.job.count;
  const origJobFindFirst = prisma.job.findFirst;
  const origJobCreate = prisma.job.create;
  const origJobUpdate = prisma.job.update;
  const origSkillFindMany = prisma.skill.findMany;
  const origAssessmentFind = prisma.assessmentTemplate.findUnique;
  const origTransaction = prisma.$transaction;

  afterEach(() => {
    (prisma.recruiterProfile as any).findUnique = origRecruiterFind;
    (prisma.job as any).findMany = origJobFindMany;
    (prisma.job as any).count = origJobCount;
    (prisma.job as any).findFirst = origJobFindFirst;
    (prisma.job as any).create = origJobCreate;
    (prisma.job as any).update = origJobUpdate;
    (prisma.skill as any).findMany = origSkillFindMany;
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
              return { count: 1 };
            }
            return { count: 0 };
          },
          findMany: async () =>
            creditDecrements === 0
              ? [{ tier: "PAY_PER_JOB", jobSlotCreditsRemaining: 1 }]
              : [],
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
          updateMany: async () => ({ count: 0 }),
          findMany: async () => [{ tier: "STARTER", jobSlotCreditsRemaining: 0 }],
        },
        company: {
          update: async ({ data }: any) => data,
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
              return { count: 1 };
            }
            return { count: 0 };
          },
          findMany: async () => [{ tier: "STARTER", jobSlotCreditsRemaining: 0 }],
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
          updateMany: async () => ({ count: 0 }),
          findMany: async () => [],
        },
        company: {
          update: async ({ data }: any) => data,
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

describe("WS-01: closesAt > now publish guard & date-only normalization", () => {
  const origRecruiterFind = prisma.recruiterProfile.findUnique;
  const origJobCreate = prisma.job.create;
  const origJobFindMany = prisma.job.findMany;
  const origJobCount = prisma.job.count;
  const origSkillFindMany = prisma.skill.findMany;
  const origTransaction = prisma.$transaction;

  const basePayload = {
    title: "Senior Backend Engineer",
    description: "Design and ship reliable backend APIs for TalentGraph.",
    requirements: [{ skillId: SKILL_A, weight: 100, minThreshold: 60 }],
  };

  afterEach(() => {
    (prisma.recruiterProfile as any).findUnique = origRecruiterFind;
    (prisma.job as any).create = origJobCreate;
    (prisma.job as any).findMany = origJobFindMany;
    (prisma.job as any).count = origJobCount;
    (prisma.skill as any).findMany = origSkillFindMany;
    (prisma as any).$transaction = origTransaction;
  });

  it("createJob rejects ACTIVE with closesAt <= now (now-1ms, now) without invoking prisma.job.create", async () => {
    const now = new Date("2026-12-29T09:00:00.000Z");
    const clock = new FakeClock(now);
    let createCalls = 0;

    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rp1",
      companyId: "c1",
      company: {
        id: "c1",
        verificationStatus: "VERIFIED",
        subscriptionTier: "STARTER",
      },
    });
    (prisma.skill as any).findMany = async () => [{ id: SKILL_A }];
    (prisma.job as any).create = async ({ data }: any) => {
      createCalls += 1;
      return { id: "job-created", ...data };
    };
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        job: {
          count: async () => 0,
          create: async ({ data }: any) => {
            createCalls += 1;
            return { id: "job-created", ...data };
          },
        },
        subscription: {
          findFirst: async () => null,
          updateMany: async () => ({ count: 0 }),
          findMany: async () => [{ tier: "STARTER", jobSlotCreditsRemaining: 0 }],
        },
        company: {
          update: async ({ data }: any) => data,
        },
      });

    for (const badClosesAt of [new Date(now.getTime() - 1), now]) {
      await assert.rejects(
        JobService.createJob(
          "u1",
          { ...basePayload, status: "ACTIVE", closesAt: badClosesAt },
          { clock },
        ),
        (err: unknown) => err instanceof AppError && err.statusCode === 400,
      );
    }
    assert.equal(createCalls, 0);

    // closesAt = now + 1ms -> succeeds
    const futureJob = await JobService.createJob(
      "u1",
      { ...basePayload, status: "ACTIVE", closesAt: new Date(now.getTime() + 1) },
      { clock },
    );
    assert.equal(futureJob.closesAt?.getTime(), now.getTime() + 1);

    // closesAt = null / undefined -> succeeds (open-ended)
    const nullJob = await JobService.createJob(
      "u1",
      { ...basePayload, status: "ACTIVE", closesAt: null },
      { clock },
    );
    assert.equal(nullJob.closesAt, null);

    const undefJob = await JobService.createJob(
      "u1",
      { ...basePayload, status: "ACTIVE" },
      { clock },
    );
    assert.equal(undefJob.closesAt, null);

    // DRAFT with past closesAt -> allowed
    const draftJob = await JobService.createJob(
      "u1",
      {
        ...basePayload,
        status: "DRAFT",
        closesAt: new Date(now.getTime() - 86_400_000),
      },
      { clock },
    );
    assert.equal(draftJob.status, "DRAFT");
    assert.equal(createCalls, 4);
  });

  it("createJob normalizes date-only YYYY-MM-DD to 23:59:59.999Z, stays visible in getPublicJobs, and enforces exact ms BVA", async () => {
    const morningClock = new FakeClock("2026-12-29T09:00:00.000Z");
    let persistedJob: any;

    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rp1",
      companyId: "c1",
      company: {
        id: "c1",
        verificationStatus: "VERIFIED",
        subscriptionTier: "GROWTH",
      },
    });
    (prisma.skill as any).findMany = async () => [{ id: SKILL_A }];
    (prisma.job as any).create = async ({ data }: any) => {
      persistedJob = { id: "job-eod", ...data };
      return persistedJob;
    };
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        job: {
          count: async () => 0,
          create: async ({ data }: any) => {
            persistedJob = { id: "job-eod", ...data };
            return persistedJob;
          },
        },
        subscription: {
          findFirst: async () => null,
          updateMany: async () => ({ count: 0 }),
          findMany: async () => [{ tier: "GROWTH", jobSlotCreditsRemaining: 0 }],
        },
        company: {
          update: async ({ data }: any) => data,
        },
      });

    const created = await JobService.createJob(
      "u1",
      { ...basePayload, status: "ACTIVE", closesAt: "2026-12-29" },
      { clock: morningClock },
    );
    assert.equal(created.closesAt?.toISOString(), "2026-12-29T23:59:59.999Z");

    // Immediately visible in getPublicJobs at 2026-12-29T09:00:00Z
    (prisma.job as any).findMany = async () => [persistedJob];
    (prisma.job as any).count = async () => 1;
    const pub = await JobService.getPublicJobs({}, { clock: morningClock });
    assert.deepEqual(
      pub.jobs.map((j) => j.id),
      ["job-eod"],
    );

    // Date-only "2026-12-29" at 23:59:59.998Z -> allowed
    const allowedEnd = await JobService.createJob(
      "u1",
      { ...basePayload, status: "ACTIVE", closesAt: "2026-12-29" },
      { clock: new FakeClock("2026-12-29T23:59:59.998Z") },
    );
    assert.equal(allowedEnd.closesAt?.toISOString(), "2026-12-29T23:59:59.999Z");

    // Date-only "2026-12-29" at 23:59:59.999Z -> 400
    await assert.rejects(
      JobService.createJob(
        "u1",
        { ...basePayload, status: "ACTIVE", closesAt: "2026-12-29" },
        { clock: new FakeClock("2026-12-29T23:59:59.999Z") },
      ),
      (err: unknown) => err instanceof AppError && err.statusCode === 400,
    );
  });

  it("updateJob selects closesAt FOR UPDATE, rejects stale DRAFT->ACTIVE & ACTIVE past closesAt without tx.job.update, and allows non-ACTIVE mutations", async () => {
    const now = new Date("2026-12-29T09:00:00.000Z");
    const clock = new FakeClock(now);
    const past = new Date(now.getTime() - 1000);
    let capturedSql = "";
    let updateCalls = 0;
    let existingRow: {
      id: string;
      status: string;
      assessmentId: string | null;
      closesAt: Date | null;
    } = {
      id: "job-1",
      status: "DRAFT",
      assessmentId: null,
      closesAt: past,
    };

    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rp1",
      companyId: "c1",
      company: {
        id: "c1",
        verificationStatus: "VERIFIED",
        subscriptionTier: "PRO",
      },
    });
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        $queryRaw: async (strings: TemplateStringsArray) => {
          capturedSql = strings.join(" ");
          return [existingRow];
        },
        jobSkillRequirement: { count: async () => 1 },
        application: { count: async () => 0 },
        job: {
          update: async ({ data }: any) => {
            updateCalls += 1;
            return { ...existingRow, ...data };
          },
        },
        subscription: {
          findFirst: async () => null,
          updateMany: async () => ({ count: 0 }),
          findMany: async () => [{ tier: "PRO", jobSlotCreditsRemaining: 0 }],
        },
        company: {
          update: async ({ data }: any) => data,
        },
      });

    // DRAFT -> ACTIVE with stale persisted closesAt -> 400, no update called
    await assert.rejects(
      JobService.updateJob("u1", "job-1", { status: "ACTIVE" }, { clock }),
      (err: unknown) => err instanceof AppError && err.statusCode === 400,
    );
    assert.match(capturedSql, /"closesAt"/);
    assert.match(capturedSql, /FOR UPDATE/);
    assert.equal(updateCalls, 0);

    // Already-ACTIVE job updated with closesAt = now -> 400, no update called
    existingRow = { id: "job-1", status: "ACTIVE", assessmentId: null, closesAt: null };
    await assert.rejects(
      JobService.updateJob("u1", "job-1", { closesAt: now }, { clock }),
      (err: unknown) => err instanceof AppError && err.statusCode === 400,
    );
    assert.equal(updateCalls, 0);

    // DRAFT -> ACTIVE overriding stale closesAt with date-only today -> allowed & normalized
    existingRow = { id: "job-1", status: "DRAFT", assessmentId: null, closesAt: past };
    const republished = await JobService.updateJob(
      "u1",
      "job-1",
      { status: "ACTIVE", closesAt: "2026-12-29" },
      { clock },
    );
    assert.equal(republished.closesAt?.toISOString(), "2026-12-29T23:59:59.999Z");

    // DRAFT -> ACTIVE clearing stale closesAt to null -> allowed
    const cleared = await JobService.updateJob(
      "u1",
      "job-1",
      { status: "ACTIVE", closesAt: null },
      { clock },
    );
    assert.equal(cleared.closesAt, null);

    // DRAFT / CLOSED / ARCHIVED mutations with past closesAt -> allowed
    for (const status of ["DRAFT", "CLOSED", "ARCHIVED"] as const) {
      const res = await JobService.updateJob(
        "u1",
        "job-1",
        { status, closesAt: past },
        { clock },
      );
      assert.equal(res.status, status);
    }
    assert.equal(updateCalls, 5);
  });
});

describe("WS-02: Fail-closed atomic PAY_PER_JOB credit enforcement", () => {
  const origRecruiterFind = prisma.recruiterProfile.findUnique;
  const origSkillFindMany = prisma.skill.findMany;
  const origJobCreate = prisma.job.create;
  const origTransaction = prisma.$transaction;

  const basePayload = {
    title: "Platform Engineer",
    description: "Build and scale distributed backend infrastructure at Acme.",
    requirements: [{ skillId: SKILL_A, weight: 100, minThreshold: 60 }],
  };

  afterEach(() => {
    (prisma.recruiterProfile as any).findUnique = origRecruiterFind;
    (prisma.skill as any).findMany = origSkillFindMany;
    (prisma.job as any).create = origJobCreate;
    (prisma as any).$transaction = origTransaction;
  });

  const makeStatefulTx = (state: {
    credits: number;
    currentPeriodEnd: Date;
    companyTier: string;
    syncCalls: number;
    forceDecrementZero?: boolean;
    findFirstCalls?: number;
  }) => ({
    $queryRaw: async () => [
      { id: "job-ppj", status: "DRAFT", assessmentId: null, closesAt: null },
    ],
    jobSkillRequirement: { count: async () => 1 },
    job: {
      create: async ({ data }: any) => ({ id: "job-new", ...data }),
      update: async ({ data }: any) => ({ id: "job-ppj", ...data }),
    },
    subscription: {
      findFirst: async ({ where }: any) => {
        state.findFirstCalls = (state.findFirstCalls ?? 0) + 1;
        const gtDate: Date | undefined = where?.currentPeriodEnd?.gt;
        if (
          state.credits > 0 &&
          gtDate instanceof Date &&
          state.currentPeriodEnd.getTime() > gtDate.getTime()
        ) {
          return { id: "sub-ppj" };
        }
        return null;
      },
      updateMany: async (args: any) => {
        if (args.data?.jobSlotCreditsRemaining?.decrement === 1) {
          if (state.forceDecrementZero) {
            return { count: 0 };
          }
          const gtDate: Date | undefined = args.where?.currentPeriodEnd?.gt;
          if (
            state.credits > 0 &&
            gtDate instanceof Date &&
            state.currentPeriodEnd.getTime() > gtDate.getTime()
          ) {
            state.credits -= 1;
            return { count: 1 };
          }
          return { count: 0 };
        }
        // Expiration sweep from syncExpiredSubscriptionsForCompany
        return { count: 0 };
      },
      findMany: async ({ where }: any) => {
        const gtDate: Date | undefined = where?.currentPeriodEnd?.gt;
        if (
          state.credits > 0 &&
          gtDate instanceof Date &&
          state.currentPeriodEnd.getTime() > gtDate.getTime()
        ) {
          return [{ tier: "PAY_PER_JOB", jobSlotCreditsRemaining: state.credits }];
        }
        return [];
      },
    },
    company: {
      update: async ({ data }: any) => {
        state.syncCalls += 1;
        state.companyTier = data.subscriptionTier;
        return data;
      },
    },
  });

  it("handles BVA credits (0 -> 403, 1 -> 0 & FREE, 2 -> 1 & PAY_PER_JOB) and period end boundaries on createJob", async () => {
    const now = new Date("2026-12-29T09:00:00.000Z");
    const clock = new FakeClock(now);
    const future = new Date(now.getTime() + 1);

    (prisma.skill as any).findMany = async () => [{ id: SKILL_A }];
    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rp1",
      companyId: "c-ppj",
      company: {
        id: "c-ppj",
        verificationStatus: "VERIFIED",
        subscriptionTier: "PAY_PER_JOB",
      },
    });

    // 1. 0 credits -> 403, pre-check sync ran once (never downgraded past credit gate)
    const zeroState = { credits: 0, currentPeriodEnd: future, companyTier: "PAY_PER_JOB", syncCalls: 0 };
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn(makeStatefulTx(zeroState));
    await assert.rejects(
      JobService.createJob("u1", { ...basePayload, status: "ACTIVE" }, { clock }),
      (err: unknown) =>
        err instanceof AppError &&
        err.statusCode === 403 &&
        err.message.includes("Job posting quota exhausted"),
    );
    assert.equal(zeroState.syncCalls, 1);
    assert.equal(zeroState.companyTier, "FREE");

    // 2. 1 credit, currentPeriodEnd = now (expired boundary) -> 403, pre-check sync ran once
    const expiredState = { credits: 1, currentPeriodEnd: now, companyTier: "PAY_PER_JOB", syncCalls: 0 };
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn(makeStatefulTx(expiredState));
    await assert.rejects(
      JobService.createJob("u1", { ...basePayload, status: "ACTIVE" }, { clock }),
      (err: unknown) =>
        err instanceof AppError &&
        err.statusCode === 403 &&
        err.message.includes("Job posting quota exhausted"),
    );
    assert.equal(expiredState.syncCalls, 1);
    assert.equal(expiredState.credits, 1);

    // 3. 1 credit, currentPeriodEnd = now + 1ms -> 201, credits=0, tier synced to FREE (pre-check + post-decrement)
    const oneState = { credits: 1, currentPeriodEnd: future, companyTier: "PAY_PER_JOB", syncCalls: 0 };
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn(makeStatefulTx(oneState));
    const created1 = await JobService.createJob("u1", { ...basePayload, status: "ACTIVE" }, { clock });
    assert.equal(created1.status, "ACTIVE");
    assert.equal(oneState.credits, 0);
    assert.equal(oneState.companyTier, "FREE");
    assert.equal(oneState.syncCalls, 2);

    // 4. 2 credits -> 201, credits=1, tier stays PAY_PER_JOB (pre-check + post-decrement)
    const twoState = { credits: 2, currentPeriodEnd: future, companyTier: "PAY_PER_JOB", syncCalls: 0 };
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn(makeStatefulTx(twoState));
    await JobService.createJob("u1", { ...basePayload, status: "ACTIVE" }, { clock });
    assert.equal(twoState.credits, 1);
    assert.equal(twoState.companyTier, "PAY_PER_JOB");
    assert.equal(twoState.syncCalls, 2);
  });

  it("throws 403 on updateJob DRAFT->ACTIVE when findFirst returns null or updateMany race returns count=0", async () => {
    const now = new Date("2026-12-29T09:00:00.000Z");
    const clock = new FakeClock(now);
    const future = new Date(now.getTime() + 60_000);

    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rp1",
      companyId: "c-ppj",
      company: {
        id: "c-ppj",
        verificationStatus: "VERIFIED",
        subscriptionTier: "PAY_PER_JOB",
      },
    });

    // findFirst returns null -> 403, pre-check sync ran once
    const nullState = { credits: 0, currentPeriodEnd: future, companyTier: "PAY_PER_JOB", syncCalls: 0 };
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn(makeStatefulTx(nullState));
    await assert.rejects(
      JobService.updateJob("u1", "job-ppj", { status: "ACTIVE" }, { clock }),
      (err: unknown) =>
        err instanceof AppError &&
        err.statusCode === 403 &&
        err.message.includes("Job posting quota exhausted"),
    );
    assert.equal(nullState.syncCalls, 1);

    // findFirst returns row, conditional updateMany returns count=0 (race) -> 403, post-decrement sync NOT called
    const raceState = {
      credits: 1,
      currentPeriodEnd: future,
      companyTier: "PAY_PER_JOB",
      syncCalls: 0,
      forceDecrementZero: true,
    };
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn(makeStatefulTx(raceState));
    await assert.rejects(
      JobService.updateJob("u1", "job-ppj", { status: "ACTIVE" }, { clock }),
      (err: unknown) =>
        err instanceof AppError &&
        err.statusCode === 403 &&
        err.message.includes("Job posting quota exhausted"),
    );
    assert.equal(raceState.syncCalls, 1);
    assert.equal(raceState.credits, 1);
  });

  it("never consumes PAY_PER_JOB credits for FREE/STARTER/GROWTH/PRO/TEAM tiers", async () => {
    const now = new Date("2026-12-29T09:00:00.000Z");
    const clock = new FakeClock(now);
    let creditDecrements = 0;

    let currentTier = "FREE";
    (prisma.skill as any).findMany = async () => [{ id: SKILL_A }];
    (prisma.job as any).create = async ({ data }: any) => ({ id: "job-tier", ...data });
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        job: {
          count: async () => 0,
          create: async ({ data }: any) => ({ id: "job-tier", ...data }),
        },
        subscription: {
          findFirst: async () => {
            throw new Error("Should not look up PAY_PER_JOB credits when under tier limit");
          },
          updateMany: async (args: any) => {
            if (args.data?.jobSlotCreditsRemaining?.decrement === 1) {
              creditDecrements += 1;
            }
            return { count: 0 };
          },
          findMany: async () =>
            currentTier === "FREE"
              ? []
              : [{ tier: currentTier, jobSlotCreditsRemaining: 0 }],
        },
        company: { update: async ({ data }: any) => data },
      });

    for (const tier of ["FREE", "STARTER", "GROWTH", "PRO", "TEAM"]) {
      currentTier = tier;
      (prisma.recruiterProfile as any).findUnique = async () => ({
        id: "rp1",
        companyId: "c1",
        company: {
          id: "c1",
          verificationStatus: "VERIFIED",
          subscriptionTier: tier,
        },
      });
      const res = await JobService.createJob("u1", { ...basePayload, status: "ACTIVE" }, { clock });
      assert.equal(res.status, "ACTIVE");
    }
    assert.equal(creditDecrements, 0);
  });
});

describe("Batch 1 intensive verification: WS-01 & WS-02 BVA, White-Box & Stress", () => {
  const origRecruiterFind = prisma.recruiterProfile.findUnique;
  const origSkillFindMany = prisma.skill.findMany;
  const origJobCreate = prisma.job.create;
  const origTransaction = prisma.$transaction;

  const basePayload = {
    title: "Staff Backend Engineer",
    description: "Build reliable distributed hiring infrastructure at TalentGraph.",
    requirements: [{ skillId: SKILL_A, weight: 100, minThreshold: 60 }],
  };

  afterEach(() => {
    (prisma.recruiterProfile as any).findUnique = origRecruiterFind;
    (prisma.skill as any).findMany = origSkillFindMany;
    (prisma.job as any).create = origJobCreate;
    (prisma as any).$transaction = origTransaction;
  });

  it("WS-01 White-Box: invalid/impossible closesAt throws 400 on every status with 0 DB/sync/credit writes", async () => {
    const now = new Date("2026-12-29T09:00:00.000Z");
    const clock = new FakeClock(now);
    let createCalls = 0;
    let txCreateCalls = 0;
    let txUpdateCalls = 0;
    let syncCalls = 0;
    let creditDecrements = 0;

    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rp1",
      companyId: "c1",
      company: {
        id: "c1",
        verificationStatus: "VERIFIED",
        subscriptionTier: "PAY_PER_JOB",
      },
    });
    (prisma.skill as any).findMany = async () => [{ id: SKILL_A }];
    (prisma.job as any).create = async () => {
      createCalls += 1;
      return {};
    };
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        $queryRaw: async () => [{ id: "j1", status: "DRAFT", assessmentId: null, closesAt: null }],
        jobSkillRequirement: { count: async () => 1 },
        job: {
          create: async () => {
            txCreateCalls += 1;
            return {};
          },
          update: async () => {
            txUpdateCalls += 1;
            return {};
          },
        },
        subscription: {
          updateMany: async (args: any) => {
            if (args.data?.jobSlotCreditsRemaining?.decrement === 1) creditDecrements += 1;
            else syncCalls += 1;
            return { count: 0 };
          },
          findMany: async () => [],
        },
        company: {
          update: async ({ data }: any) => {
            syncCalls += 1;
            return data;
          },
        },
      });

    for (const bad of ["2026-02-29", "2026-02-31", "2028-02-30", "2026-13-01", "not-a-date", "2026-12-29T25:00:00Z", "NaN"]) {
      for (const status of ["DRAFT", "ACTIVE"] as const) {
        await assert.rejects(
          JobService.createJob("u1", { ...basePayload, status, closesAt: bad }, { clock }),
          (err: unknown) =>
            err instanceof AppError &&
            err.statusCode === 400 &&
            err.message === "closesAt must be a valid date.",
        );
      }
      for (const status of ["DRAFT", "ACTIVE", "CLOSED", "ARCHIVED"] as const) {
        await assert.rejects(
          JobService.updateJob("u1", "j1", { status, closesAt: bad }, { clock }),
          (err: unknown) =>
            err instanceof AppError &&
            err.statusCode === 400 &&
            err.message === "closesAt must be a valid date.",
        );
      }
    }

    for (const expired of [new Date(now.getTime() - 1), now]) {
      await assert.rejects(
        JobService.createJob("u1", { ...basePayload, status: "ACTIVE", closesAt: expired }, { clock }),
        (err: unknown) => err instanceof AppError && err.statusCode === 400,
      );
      await assert.rejects(
        JobService.updateJob("u1", "j1", { status: "ACTIVE", closesAt: expired }, { clock }),
        (err: unknown) => err instanceof AppError && err.statusCode === 400,
      );
    }

    assert.equal(createCalls, 0);
    assert.equal(txCreateCalls, 0);
    assert.equal(txUpdateCalls, 0);
    assert.equal(syncCalls, 0);
    assert.equal(creditDecrements, 0);
  });

  it("WS-01 Functional & BVA: expired ACTIVE edit fails 400 unless extended/cleared/left ACTIVE; undefined preserves closesAt", async () => {
    const now = new Date("2026-12-29T09:00:00.000Z");
    const clock = new FakeClock(now);
    const expired = new Date(now.getTime() - 1);
    let capturedSql = "";
    let row = { id: "j-exp", status: "ACTIVE", assessmentId: null as string | null, closesAt: expired as Date | null };
    let updateCalls = 0;

    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rp1",
      companyId: "c1",
      company: {
        id: "c1",
        verificationStatus: "VERIFIED",
        subscriptionTier: "PRO",
      },
    });
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        $queryRaw: async (strings: TemplateStringsArray) => {
          capturedSql = strings.join(" ");
          return [row];
        },
        jobSkillRequirement: { count: async () => 1 },
        job: {
          update: async ({ data }: any) => {
            updateCalls += 1;
            row = { ...row, ...data };
            return row;
          },
        },
        subscription: {
          updateMany: async () => ({ count: 0 }),
          findMany: async () => [{ tier: "PRO", jobSlotCreditsRemaining: 0 }],
        },
        company: { update: async ({ data }: any) => data },
      });

    // Editing title on already-expired ACTIVE job without extending/clearing closesAt -> 400
    await assert.rejects(
      JobService.updateJob("u1", "j-exp", { title: "New Title" }, { clock }),
      (err: unknown) => err instanceof AppError && err.statusCode === 400,
    );
    assert.match(capturedSql, /"closesAt"/);
    assert.equal(updateCalls, 0);

    // Extending closesAt to now + 1ms -> succeeds
    const extended = await JobService.updateJob(
      "u1",
      "j-exp",
      { closesAt: new Date(now.getTime() + 1) },
      { clock },
    );
    assert.equal(extended.closesAt?.getTime(), now.getTime() + 1);

    // Updating title with closesAt: undefined preserves existing closesAt
    const preserved = await JobService.updateJob("u1", "j-exp", { title: "Retitled" }, { clock });
    assert.equal(preserved.closesAt?.getTime(), now.getTime() + 1);

    // Transitioning expired ACTIVE -> CLOSED and ARCHIVED succeeds
    row.closesAt = expired;
    const closed = await JobService.updateJob("u1", "j-exp", { status: "CLOSED" }, { clock });
    assert.equal(closed.status, "CLOSED");
    row.status = "ACTIVE";
    const archived = await JobService.updateJob("u1", "j-exp", { status: "ARCHIVED" }, { clock });
    assert.equal(archived.status, "ARCHIVED");

    // Direct service calls normalize "" and "   " to null (Zod rejects them at HTTP boundary)
    const clearedEmpty = await JobService.updateJob(
      "u1",
      "j-exp",
      { status: "DRAFT", closesAt: "" },
      { clock },
    );
    assert.equal(clearedEmpty.closesAt, null);
    const clearedWhitespace = await JobService.updateJob(
      "u1",
      "j-exp",
      { status: "DRAFT", closesAt: "   " },
      { clock },
    );
    assert.equal(clearedWhitespace.closesAt, null);
    assert.equal(updateCalls, 6);
  });

  it("WS-01 Stress: 50 concurrent createJob/updateJob calls across now-1ms/now+1ms boundary", async () => {
    const now = new Date("2026-12-29T09:00:00.000Z");
    const clock = new FakeClock(now);
    const committed: string[] = [];

    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rp1",
      companyId: "c1",
      company: {
        id: "c1",
        verificationStatus: "VERIFIED",
        subscriptionTier: "PRO",
      },
    });
    (prisma.skill as any).findMany = async () => [{ id: SKILL_A }];
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) => {
      const staged: string[] = [];
      const res = await fn({
        $queryRaw: async () => [{ id: "j-upd", status: "DRAFT", assessmentId: null, closesAt: null }],
        jobSkillRequirement: { count: async () => 1 },
        job: {
          create: async ({ data }: any) => {
            staged.push(`create:${data.title}`);
            return { id: `c-${data.title}`, ...data };
          },
          update: async ({ data }: any) => {
            staged.push(`update:${data.title}`);
            return { id: "j-upd", ...data };
          },
        },
        subscription: {
          updateMany: async () => ({ count: 0 }),
          findMany: async () => [{ tier: "PRO", jobSlotCreditsRemaining: 0 }],
        },
        company: { update: async ({ data }: any) => data },
      });
      committed.push(...staged);
      return res;
    };

    const tasks = Array.from({ length: 50 }, (_, i) => {
      const closesAt = i % 2 === 0 ? new Date(now.getTime() - 1) : new Date(now.getTime() + 1);
      if (i < 25) {
        return JobService.createJob(
          "u1",
          { ...basePayload, title: `Job-${i}`, status: "ACTIVE", closesAt },
          { clock },
        );
      }
      return JobService.updateJob(
        "u1",
        "j-upd",
        { title: `Job-${i}`, status: "ACTIVE", closesAt },
        { clock },
      );
    });

    const settled = await Promise.allSettled(tasks);
    const fulfilled = settled.filter((r) => r.status === "fulfilled");
    const rejected = settled.filter((r) => r.status === "rejected");

    assert.equal(fulfilled.length, 25);
    assert.equal(rejected.length, 25);
    for (const rej of rejected) {
      assert.ok(rej.reason instanceof AppError && rej.reason.statusCode === 400);
    }
    assert.equal(committed.length, 25);
  });

  it("WS-02 Functional, BVA & White-Box: unconditional stale-tier sync, exact sequence/identity, ARCHIVED/CLOSED re-publish, DRAFT skip", async () => {
    const now = new Date("2026-12-29T09:00:00.000Z");
    const clock = new FakeClock(now);
    const future = new Date(now.getTime() + 1);

    (prisma.skill as any).findMany = async () => [{ id: SKILL_A }];

    // 1. Stale PRO -> expired, active STARTER at 2/2 -> sync runs first inside tx, quota fails 403
    const seq: string[] = [];
    let txRefSeenBySync: unknown = null;
    let txRefSeenByCount: unknown = null;
    let nowSeenBySync: Date | null = null;
    let nowSeenByFindMany: Date | null = null;

    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rp1",
      companyId: "c-stale",
      company: {
        id: "c-stale",
        verificationStatus: "VERIFIED",
        subscriptionTier: "PRO",
      },
    });

    let companyTier = "PRO";
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) => {
      const txObj = {
        job: {
          count: async () => {
            txRefSeenByCount = txObj;
            seq.push("enforceActiveJobQuota:job.count");
            return 2;
          },
          create: async ({ data }: any) => {
            seq.push("tx.job.create");
            return { id: "should-not-create", ...data };
          },
        },
        subscription: {
          updateMany: async (args: any) => {
            txRefSeenBySync = txObj;
            nowSeenBySync = args.where?.currentPeriodEnd?.lte;
            seq.push("syncExpiredSubscriptionsForCompany");
            return { count: 1 };
          },
          findMany: async (args: any) => {
            nowSeenByFindMany = args.where?.currentPeriodEnd?.gt;
            return [{ tier: "STARTER", jobSlotCreditsRemaining: 0 }];
          },
          findFirst: async () => null,
        },
        company: {
          update: async ({ data }: any) => {
            companyTier = data.subscriptionTier;
            return data;
          },
        },
      };
      return fn(txObj);
    };

    await assert.rejects(
      JobService.createJob("u1", { ...basePayload, status: "ACTIVE" }, { clock }),
      (err: unknown) => err instanceof AppError && err.statusCode === 403 && err.message.includes("STARTER"),
    );
    assert.equal(companyTier, "STARTER");
    assert.equal(txRefSeenBySync, txRefSeenByCount);
    assert.equal(nowSeenBySync, nowSeenByFindMany);
    assert.equal((nowSeenBySync as Date | null)?.getTime(), now.getTime());
    assert.deepEqual(seq, ["syncExpiredSubscriptionsForCompany", "enforceActiveJobQuota:job.count"]);

    // 2. Execution sequence on PAY_PER_JOB createJob + negative credit (-1) BVA
    const ppjSeq: string[] = [];
    const negCreditsTx = {
      job: {
        create: async ({ data }: any) => {
          ppjSeq.push("tx.job.create");
          return { id: "j-neg", ...data };
        },
      },
      subscription: {
        updateMany: async (args: any) => {
          if (args.data?.jobSlotCreditsRemaining?.decrement === 1) {
            ppjSeq.push("consumePayPerJobCreditById");
            return { count: 0 };
          }
          ppjSeq.push("syncExpiredSubscriptionsForCompany");
          return { count: 0 };
        },
        findMany: async () => [{ tier: "PAY_PER_JOB", jobSlotCreditsRemaining: -1 }],
        findFirst: async () => {
          ppjSeq.push("enforceActiveJobQuota:findFirst");
          return null;
        },
      },
      company: { update: async ({ data }: any) => data },
    };
    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rp1",
      companyId: "c-ppj",
      company: { id: "c-ppj", verificationStatus: "VERIFIED", subscriptionTier: "PAY_PER_JOB" },
    });
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) => fn(negCreditsTx);
    await assert.rejects(
      JobService.createJob("u1", { ...basePayload, status: "ACTIVE" }, { clock }),
      (err: unknown) => err instanceof AppError && err.statusCode === 403,
    );
    assert.deepEqual(ppjSeq, ["syncExpiredSubscriptionsForCompany", "enforceActiveJobQuota:findFirst"]);

    // 3. DRAFT create with 0 credits skips sync and credit decrement
    let draftSyncCalls = 0;
    (prisma.job as any).create = async ({ data }: any) => ({ id: "j-draft", ...data });
    (prisma as any).$transaction = async () => {
      draftSyncCalls += 1;
      throw new Error("DRAFT create should not enter quota/sync transaction");
    };
    const draft = await JobService.createJob("u1", { ...basePayload, status: "DRAFT" }, { clock });
    assert.equal(draft.status, "DRAFT");
    assert.equal(draftSyncCalls, 0);

    // 4. ARCHIVED -> ACTIVE and CLOSED -> ACTIVE re-publish enforce sync + quota + credit charge
    //    Multiple subscription rows: one expired, two active with credits
    const subs = [
      { id: "sub-exp", tier: "PAY_PER_JOB", status: "ACTIVE", currentPeriodEnd: new Date(now.getTime() - 1), jobSlotCreditsRemaining: 5 },
      { id: "sub-a", tier: "PAY_PER_JOB", status: "ACTIVE", currentPeriodEnd: future, jobSlotCreditsRemaining: 1 },
      { id: "sub-b", tier: "PAY_PER_JOB", status: "ACTIVE", currentPeriodEnd: new Date(now.getTime() + 5000), jobSlotCreditsRemaining: 1 },
    ];
    for (const prevStatus of ["ARCHIVED", "CLOSED"] as const) {
      let existingStatus: string = prevStatus;
      (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
        fn({
          $queryRaw: async () => [{ id: "j-repub", status: existingStatus, assessmentId: null, closesAt: null }],
          jobSkillRequirement: { count: async () => 1 },
          job: {
            update: async ({ data }: any) => {
              existingStatus = data.status ?? existingStatus;
              return { id: "j-repub", status: existingStatus, ...data };
            },
          },
          subscription: {
            updateMany: async (args: any) => {
              if (args.data?.jobSlotCreditsRemaining?.decrement === 1) {
                const target = subs.find(
                  (s) =>
                    s.id === args.where.id &&
                    s.status === "ACTIVE" &&
                    s.currentPeriodEnd.getTime() > args.where.currentPeriodEnd.gt.getTime() &&
                    s.jobSlotCreditsRemaining > 0,
                );
                if (!target) return { count: 0 };
                target.jobSlotCreditsRemaining -= 1;
                return { count: 1 };
              }
              let count = 0;
              for (const s of subs) {
                if (s.status === "ACTIVE" && s.currentPeriodEnd.getTime() <= args.where.currentPeriodEnd.lte.getTime()) {
                  s.status = "CANCELED";
                  s.jobSlotCreditsRemaining = 0;
                  count += 1;
                }
              }
              return { count };
            },
            findMany: async ({ where }: any) =>
              subs
                .filter((s) => s.status === "ACTIVE" && s.currentPeriodEnd.getTime() > where.currentPeriodEnd.gt.getTime())
                .map((s) => ({ tier: s.tier, jobSlotCreditsRemaining: s.jobSlotCreditsRemaining })),
            findFirst: async ({ where }: any) => {
              const found = subs
                .filter(
                  (s) =>
                    s.tier === "PAY_PER_JOB" &&
                    s.status === "ACTIVE" &&
                    s.currentPeriodEnd.getTime() > where.currentPeriodEnd.gt.getTime() &&
                    s.jobSlotCreditsRemaining > 0,
                )
                .sort((a, b) => a.currentPeriodEnd.getTime() - b.currentPeriodEnd.getTime())[0];
              return found ? { id: found.id } : null;
            },
          },
          company: { update: async ({ data }: any) => data },
        });
      const republished = await JobService.updateJob("u1", "j-repub", { status: "ACTIVE" }, { clock });
      assert.equal(republished.status, "ACTIVE");
    }
    assert.equal(subs[0]!.status, "CANCELED");
    assert.equal(subs[1]!.jobSlotCreditsRemaining, 0);
    assert.equal(subs[2]!.jobSlotCreditsRemaining, 0);
  });

  it("WS-02 Happy-path sequence, tx/now identity, quota BVA, period-end BVA & rollback on count=0", async () => {
    const now = new Date("2026-12-29T09:00:00.000Z");
    const clock = new FakeClock(now);
    const future = new Date(now.getTime() + 1);

    (prisma.skill as any).findMany = async () => [{ id: SKILL_A }];

    // 1. Happy-path exact execution sequence & tx/now reference identity (===) on createJob & updateJob
    for (const mode of ["create", "update"] as const) {
      const seq: string[] = [];
      const txRefs: unknown[] = [];
      const nowRefs: unknown[] = [];
      let credits = 1;
      let syncPhase = 0;

      (prisma.recruiterProfile as any).findUnique = async () => ({
        id: "rp1",
        companyId: "c-seq",
        company: {
          id: "c-seq",
          verificationStatus: "VERIFIED",
          subscriptionTier: "PAY_PER_JOB",
        },
      });
      (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) => {
        const txObj = {
          $queryRaw: async () => [{ id: "j-seq", status: "DRAFT", assessmentId: null, closesAt: null }],
          jobSkillRequirement: { count: async () => 1 },
          job: {
            create: async ({ data }: any) => {
              seq.push("tx.job.create");
              txRefs.push(txObj);
              return { id: "j-seq-new", ...data };
            },
            update: async ({ data }: any) => {
              seq.push("tx.job.update");
              txRefs.push(txObj);
              return { id: "j-seq", ...data };
            },
          },
          subscription: {
            updateMany: async (args: any) => {
              txRefs.push(txObj);
              if (args.data?.jobSlotCreditsRemaining?.decrement === 1) {
                seq.push("consumePayPerJobCreditById");
                nowRefs.push(args.where?.currentPeriodEnd?.gt);
                credits -= 1;
                return { count: 1 };
              }
              syncPhase += 1;
              seq.push(
                syncPhase === 1
                  ? "syncExpiredSubscriptionsForCompany"
                  : "syncExpiredSubscriptionsForCompany:post",
              );
              nowRefs.push(args.where?.currentPeriodEnd?.lte);
              return { count: 0 };
            },
            findMany: async (args: any) => {
              txRefs.push(txObj);
              nowRefs.push(args.where?.currentPeriodEnd?.gt);
              return credits > 0
                ? [{ tier: "PAY_PER_JOB", jobSlotCreditsRemaining: credits }]
                : [];
            },
            findFirst: async (args: any) => {
              seq.push("enforceActiveJobQuota");
              txRefs.push(txObj);
              nowRefs.push(args.where?.currentPeriodEnd?.gt);
              return credits > 0 ? { id: "sub-seq" } : null;
            },
          },
          company: { update: async ({ data }: any) => data },
        };
        return fn(txObj);
      };

      if (mode === "create") {
        await JobService.createJob("u1", { ...basePayload, status: "ACTIVE" }, { clock });
        assert.deepEqual(seq, [
          "syncExpiredSubscriptionsForCompany",
          "enforceActiveJobQuota",
          "tx.job.create",
          "consumePayPerJobCreditById",
          "syncExpiredSubscriptionsForCompany:post",
        ]);
      } else {
        await JobService.updateJob("u1", "j-seq", { status: "ACTIVE" }, { clock });
        assert.deepEqual(seq, [
          "syncExpiredSubscriptionsForCompany",
          "enforceActiveJobQuota",
          "tx.job.update",
          "consumePayPerJobCreditById",
          "syncExpiredSubscriptionsForCompany:post",
        ]);
      }
      assert.ok(txRefs.length >= 5);
      for (const ref of txRefs) {
        assert.equal(ref, txRefs[0], `Expected identical tx reference on ${mode}`);
      }
      assert.ok(nowRefs.length >= 5);
      for (const ref of nowRefs) {
        assert.equal(ref, nowRefs[0], `Expected identical now Date instance on ${mode}`);
        assert.equal((ref as Date).getTime(), now.getTime());
      }
    }

    // 2. Active job quota BVA for STARTER (limit = 2): 1 (pass), 2 (403), 3 (403)
    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rp1",
      companyId: "c-starter",
      company: {
        id: "c-starter",
        verificationStatus: "VERIFIED",
        subscriptionTier: "STARTER",
      },
    });
    for (const [activeCount, shouldPass] of [
      [1, true],
      [2, false],
      [3, false],
    ] as const) {
      (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
        fn({
          job: {
            count: async () => activeCount,
            create: async ({ data }: any) => ({ id: `j-${activeCount}`, ...data }),
          },
          subscription: {
            updateMany: async () => ({ count: 0 }),
            findMany: async () => [{ tier: "STARTER", jobSlotCreditsRemaining: 0 }],
            findFirst: async () => null,
          },
          company: { update: async ({ data }: any) => data },
        });
      if (shouldPass) {
        const created = await JobService.createJob(
          "u1",
          { ...basePayload, status: "ACTIVE" },
          { clock },
        );
        assert.equal(created.status, "ACTIVE");
      } else {
        await assert.rejects(
          JobService.createJob("u1", { ...basePayload, status: "ACTIVE" }, { clock }),
          (err: unknown) => err instanceof AppError && err.statusCode === 403,
        );
      }
    }

    // 3. Single-row PAY_PER_JOB currentPeriodEnd BVA: now - 1ms (403), now (403), now + 1ms (pass)
    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rp1",
      companyId: "c-period",
      company: {
        id: "c-period",
        verificationStatus: "VERIFIED",
        subscriptionTier: "PAY_PER_JOB",
      },
    });
    for (const [periodEnd, shouldPass] of [
      [new Date(now.getTime() - 1), false],
      [now, false],
      [future, true],
    ] as const) {
      let subStatus = "ACTIVE";
      let subCredits = 1;
      let companyTier = "PAY_PER_JOB";
      (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
        fn({
          job: {
            create: async ({ data }: any) => ({ id: "j-period", ...data }),
          },
          subscription: {
            updateMany: async (args: any) => {
              if (args.data?.jobSlotCreditsRemaining?.decrement === 1) {
                if (
                  subStatus === "ACTIVE" &&
                  periodEnd.getTime() > args.where.currentPeriodEnd.gt.getTime() &&
                  subCredits > 0
                ) {
                  subCredits -= 1;
                  return { count: 1 };
                }
                return { count: 0 };
              }
              if (
                subStatus === "ACTIVE" &&
                periodEnd.getTime() <= args.where.currentPeriodEnd.lte.getTime()
              ) {
                subStatus = "CANCELED";
                subCredits = 0;
                return { count: 1 };
              }
              return { count: 0 };
            },
            findMany: async ({ where }: any) =>
              subStatus === "ACTIVE" && periodEnd.getTime() > where.currentPeriodEnd.gt.getTime()
                ? [{ tier: "PAY_PER_JOB", jobSlotCreditsRemaining: subCredits }]
                : [],
            findFirst: async ({ where }: any) =>
              subStatus === "ACTIVE" &&
              periodEnd.getTime() > where.currentPeriodEnd.gt.getTime() &&
              subCredits > 0
                ? { id: "sub-period" }
                : null,
          },
          company: {
            update: async ({ data }: any) => {
              companyTier = data.subscriptionTier;
              return data;
            },
          },
        });

      if (shouldPass) {
        const res = await JobService.createJob("u1", { ...basePayload, status: "ACTIVE" }, { clock });
        assert.equal(res.status, "ACTIVE");
        assert.equal(subCredits, 0);
        assert.equal(companyTier, "FREE");
      } else {
        await assert.rejects(
          JobService.createJob("u1", { ...basePayload, status: "ACTIVE" }, { clock }),
          (err: unknown) => err instanceof AppError && err.statusCode === 403,
        );
        assert.equal(subStatus, "CANCELED");
        assert.equal(subCredits, 0);
        assert.equal(companyTier, "FREE");
      }
    }

    // 4. Explicit $transaction rollback on updateMany returning count: 0 for both createJob & updateJob
    for (const mode of ["create", "update"] as const) {
      let committedCredits = 1;
      const committedJobs: string[] = [];
      (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) => {
        const txCredits = committedCredits;
        const txJobs: string[] = [];
        const res = await fn({
          $queryRaw: async () => [{ id: "j-rb", status: "DRAFT", assessmentId: null, closesAt: null }],
          jobSkillRequirement: { count: async () => 1 },
          job: {
            create: async ({ data }: any) => {
              txJobs.push(`create:${data.title}`);
              return { id: "j-rb-new", ...data };
            },
            update: async ({ data }: any) => {
              txJobs.push(`update:${data.status}`);
              return { id: "j-rb", ...data };
            },
          },
          subscription: {
            updateMany: async (args: any) => {
              if (args.data?.jobSlotCreditsRemaining?.decrement === 1) {
                return { count: 0 };
              }
              return { count: 0 };
            },
            findMany: async () => [{ tier: "PAY_PER_JOB", jobSlotCreditsRemaining: txCredits }],
            findFirst: async () => ({ id: "sub-rb" }),
          },
          company: { update: async ({ data }: any) => data },
        });
        committedCredits = txCredits;
        committedJobs.push(...txJobs);
        return res;
      };

      await assert.rejects(
        mode === "create"
          ? JobService.createJob("u1", { ...basePayload, status: "ACTIVE" }, { clock })
          : JobService.updateJob("u1", "j-rb", { status: "ACTIVE" }, { clock }),
        (err: unknown) => err instanceof AppError && err.statusCode === 403,
      );
      assert.equal(committedJobs.length, 0);
      assert.equal(committedCredits, 1);
    }
  });

  it("WS-02 Stress: double-spend / thundering herd (20 concurrent with 1 credit; 25 concurrent with 3 credits) & mid-tx crash rollback", async () => {
    const now = new Date("2026-12-29T09:00:00.000Z");
    const clock = new FakeClock(now);
    const future = new Date(now.getTime() + 60_000);

    (prisma.skill as any).findMany = async () => [{ id: SKILL_A }];
    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rp1",
      companyId: "c-herd",
      company: { id: "c-herd", verificationStatus: "VERIFIED", subscriptionTier: "PAY_PER_JOB" },
    });

    const runHerd = async (totalPublishers: number, initialCredits: number) => {
      let committedCredits = initialCredits;
      let committedTier = "PAY_PER_JOB";
      const committedJobs: string[] = [];
      let arrivedAtBarrier = 0;
      let releaseBarrier!: () => void;
      const barrier = new Promise<void>((resolve) => {
        releaseBarrier = resolve;
      });

      (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) => {
        let txCredits = committedCredits;
        let txTier = committedTier;
        const txJobs: string[] = [];

        const res = await fn({
          job: {
            create: async ({ data }: any) => {
              txJobs.push(data.title);
              return { id: data.title, ...data };
            },
          },
          subscription: {
            findFirst: async () => {
              // Hold all publishers until everyone passed initial lookup to force concurrent decrement contention.
              arrivedAtBarrier += 1;
              if (arrivedAtBarrier === totalPublishers) {
                releaseBarrier();
              }
              await barrier;
              return committedCredits > 0 ? { id: "sub-herd" } : null;
            },
            updateMany: async (args: any) => {
              if (args.data?.jobSlotCreditsRemaining?.decrement === 1) {
                if (committedCredits > 0) {
                  committedCredits -= 1;
                  txCredits = committedCredits;
                  return { count: 1 };
                }
                return { count: 0 };
              }
              return { count: 0 };
            },
            findMany: async () =>
              txCredits > 0
                ? [{ tier: "PAY_PER_JOB", jobSlotCreditsRemaining: txCredits }]
                : [],
          },
          company: {
            update: async ({ data }: any) => {
              txTier = data.subscriptionTier;
              return data;
            },
          },
        });

        committedTier = txTier;
        committedJobs.push(...txJobs);
        return res;
      };

      const settled = await Promise.allSettled(
        Array.from({ length: totalPublishers }, (_, i) =>
          JobService.createJob(
            "u1",
            { ...basePayload, title: `Herd-${i}`, status: "ACTIVE", closesAt: future },
            { clock },
          ),
        ),
      );
      const fulfilled = settled.filter((r) => r.status === "fulfilled");
      const rejected = settled.filter((r) => r.status === "rejected");

      assert.equal(fulfilled.length, initialCredits);
      assert.equal(rejected.length, totalPublishers - initialCredits);
      for (const r of rejected) {
        assert.ok(r.reason instanceof AppError && r.reason.statusCode === 403);
      }
      assert.equal(committedCredits, 0);
      assert.equal(committedTier, "FREE");
      assert.equal(committedJobs.length, initialCredits);
    };

    await runHerd(20, 1);
    await runHerd(25, 3);

    // Mid-transaction crash right after tx.job.create leaves committed state unchanged.
    let dbCredits = 1;
    let dbTier = "PAY_PER_JOB";
    let dbJobs = 0;
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) => {
      let stagedCredits = dbCredits;
      let stagedTier = dbTier;
      let stagedJobs = dbJobs;
      const res = await fn({
        job: {
          create: async ({ data }: any) => {
            stagedJobs += 1;
            return { id: "crash-job", ...data };
          },
        },
        subscription: {
          findFirst: async () => ({ id: "sub-crash" }),
          updateMany: async (args: any) => {
            if (args.data?.jobSlotCreditsRemaining?.decrement === 1) {
              throw new Error("Simulated mid-transaction DB crash");
            }
            return { count: 0 };
          },
          findMany: async () => [{ tier: "PAY_PER_JOB", jobSlotCreditsRemaining: stagedCredits }],
        },
        company: {
          update: async ({ data }: any) => {
            stagedTier = data.subscriptionTier;
            return data;
          },
        },
      });
      dbCredits = stagedCredits;
      dbTier = stagedTier;
      dbJobs = stagedJobs;
      return res;
    };

    await assert.rejects(
      JobService.createJob("u1", { ...basePayload, status: "ACTIVE" }, { clock }),
      /Simulated mid-transaction DB crash/,
    );
    assert.equal(dbCredits, 1);
    assert.equal(dbTier, "PAY_PER_JOB");
    assert.equal(dbJobs, 0);

    // Mid-transaction crash right after syncExpiredSubscriptionsForCompany (before tx.job.create).
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) => {
      let stagedCredits = dbCredits;
      let stagedTier = dbTier;
      let stagedJobs = dbJobs;
      const res = await fn({
        job: {
          create: async ({ data }: any) => {
            stagedJobs += 1;
            return { id: "crash-job-sync", ...data };
          },
        },
        subscription: {
          findFirst: async () => ({ id: "sub-crash" }),
          updateMany: async () => ({ count: 0 }),
          findMany: async () => [{ tier: "PAY_PER_JOB", jobSlotCreditsRemaining: stagedCredits }],
        },
        company: {
          update: async ({ data }: any) => {
            stagedTier = data.subscriptionTier;
            throw new Error("Simulated mid-tx crash after sync");
          },
        },
      });
      dbCredits = stagedCredits;
      dbTier = stagedTier;
      dbJobs = stagedJobs;
      return res;
    };

    await assert.rejects(
      JobService.createJob("u1", { ...basePayload, status: "ACTIVE" }, { clock }),
      /Simulated mid-tx crash after sync/,
    );
    assert.equal(dbCredits, 1);
    assert.equal(dbTier, "PAY_PER_JOB");
    assert.equal(dbJobs, 0);
  });
});

describe("WS-10: End-to-End Job Lifecycle Chain (Mocked Prisma)", () => {
  const origRecruiterFind = prisma.recruiterProfile.findUnique;
  const origSkillFindMany = prisma.skill.findMany;
  const origJobCreate = prisma.job.create;
  const origJobFindMany = prisma.job.findMany;
  const origJobCount = prisma.job.count;
  const origJobFindFirst = prisma.job.findFirst;
  const origJobUpdate = prisma.job.update;
  const origAttemptFindMany = prisma.assessmentAttempt.findMany;
  const origTransaction = prisma.$transaction;

  afterEach(() => {
    (prisma.recruiterProfile as any).findUnique = origRecruiterFind;
    (prisma.skill as any).findMany = origSkillFindMany;
    (prisma.job as any).create = origJobCreate;
    (prisma.job as any).findMany = origJobFindMany;
    (prisma.job as any).count = origJobCount;
    (prisma.job as any).findFirst = origJobFindFirst;
    (prisma.job as any).update = origJobUpdate;
    (prisma.assessmentAttempt as any).findMany = origAttemptFindMany;
    (prisma as any).$transaction = origTransaction;
  });

  it("DRAFT(0 credits) -> hidden publicly -> past closesAt(400) -> 0 credits(403) -> grant 1 credit & publish(200) -> public skill search -> archive -> recruiter ARCHIVED & hidden publicly -> permanent delete(200)", async () => {
    const now = new Date("2026-12-29T09:00:00.000Z");
    const clock = new FakeClock(now);
    const userId = "u-e2e";
    const companyId = "c-e2e";
    const recruiterId = "rp-e2e";

    const skillCatalog = [
      { id: SKILL_A, name: "PostgreSQL", category: "Database", aliases: ["Postgres"] },
    ];

    type StoredJob = {
      id: string;
      companyId: string;
      recruiterId: string;
      title: string;
      description: string;
      status: string;
      assessmentId: string | null;
      closesAt: Date | null;
      createdAt: Date;
      updatedAt: Date;
    };
    type StoredReq = {
      jobId: string;
      skillId: string;
      weight: number;
      minThreshold: number;
      isPreferred: boolean;
    };
    type StoredSub = {
      id: string;
      tier: string;
      status: string;
      currentPeriodEnd: Date;
      jobSlotCreditsRemaining: number;
    };

    const company = {
      id: companyId,
      name: "Acme Data",
      verificationStatus: "PENDING",
      subscriptionTier: "PAY_PER_JOB",
    };
    const jobs = new Map<string, StoredJob>();
    let reqs: StoredReq[] = [];
    const subs: StoredSub[] = [];
    let nextJobSeq = 1;

    const hydrateJob = (job: StoredJob) => ({
      ...job,
      company: {
        id: company.id,
        name: company.name,
        verificationStatus: company.verificationStatus,
      },
      requirements: reqs
        .filter((r) => r.jobId === job.id)
        .map((r) => ({
          ...r,
          skill: skillCatalog.find((s) => s.id === r.skillId)!,
        })),
      _count: {
        applications: 0,
        requirements: reqs.filter((r) => r.jobId === job.id).length,
      },
    });

    const matchesWhere = (job: StoredJob, where: any): boolean => {
      const hydrated = hydrateJob(job);
      return (where.AND as any[]).every((cond) => {
        if (cond.companyId && hydrated.companyId !== cond.companyId) return false;
        if (cond.status && hydrated.status !== cond.status) return false;
        if (
          cond.company?.verificationStatus &&
          hydrated.company.verificationStatus !== cond.company.verificationStatus
        ) {
          return false;
        }
        if (Array.isArray(cond.OR)) {
          return cond.OR.some((clause: any) => {
            if ("closesAt" in clause) {
              if (clause.closesAt === null) return hydrated.closesAt === null;
              if (clause.closesAt?.gt instanceof Date) {
                return (
                  hydrated.closesAt !== null &&
                  hydrated.closesAt.getTime() > clause.closesAt.gt.getTime()
                );
              }
            }
            if (clause.title?.contains) {
              return hydrated.title
                .toLowerCase()
                .includes(String(clause.title.contains).toLowerCase());
            }
            if (clause.description?.contains) {
              return hydrated.description
                .toLowerCase()
                .includes(String(clause.description.contains).toLowerCase());
            }
            if (clause.company?.name?.contains) {
              return hydrated.company.name
                .toLowerCase()
                .includes(String(clause.company.name.contains).toLowerCase());
            }
            if (clause.requirements?.some?.skill?.name?.contains) {
              const needle = String(
                clause.requirements.some.skill.name.contains,
              ).toLowerCase();
              return hydrated.requirements.some((r) =>
                r.skill.name.toLowerCase().includes(needle),
              );
            }
            return false;
          });
        }
        return true;
      });
    };

    const makeJobDelegate = (store: Map<string, StoredJob>, getReqs: () => StoredReq[], setReqs: (next: StoredReq[]) => void) => ({
      create: async ({ data }: any) => {
        const id = `job-e2e-${nextJobSeq++}`;
        const row: StoredJob = {
          id,
          companyId: data.companyId,
          recruiterId: data.recruiterId,
          title: data.title,
          description: data.description,
          status: data.status,
          assessmentId: data.assessmentId ?? null,
          closesAt: data.closesAt ?? null,
          createdAt: now,
          updatedAt: now,
        };
        store.set(id, row);
        if (data.requirements?.create) {
          setReqs([
            ...getReqs(),
            ...data.requirements.create.map((r: any) => ({ jobId: id, ...r })),
          ]);
        }
        return hydrateJob(row);
      },
      findMany: async ({ where, skip = 0, take = 10 }: any) =>
        [...store.values()]
          .filter((j) => matchesWhere(j, where))
          .slice(skip, skip + take)
          .map(hydrateJob),
      count: async ({ where }: any) =>
        [...store.values()].filter((j) => matchesWhere(j, where)).length,
      findFirst: async ({ where }: any) => {
        const found = [...store.values()].find(
          (j) =>
            j.id === where.id &&
            (!where.companyId || j.companyId === where.companyId),
        );
        return found ? hydrateJob(found) : null;
      },
      update: async ({ where, data }: any) => {
        const existing = store.get(where.id);
        if (!existing) throw new Error(`Job ${where.id} not found`);
        const updated: StoredJob = {
          ...existing,
          ...(data.status !== undefined ? { status: data.status } : {}),
          ...(data.closesAt !== undefined ? { closesAt: data.closesAt } : {}),
          ...(data.title !== undefined ? { title: data.title } : {}),
          updatedAt: now,
        };
        store.set(where.id, updated);
        return hydrateJob(updated);
      },
      delete: async ({ where }: any) => {
        const existing = store.get(where.id);
        if (!existing) {
          throw Object.assign(new Error("Not found"), { code: "P2025" });
        }
        store.delete(where.id);
        return existing;
      },
    });

    const jobDelegate = makeJobDelegate(
      jobs,
      () => reqs,
      (next) => {
        reqs = next;
      },
    );

    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: recruiterId,
      companyId,
      company: { ...company },
    });
    (prisma.skill as any).findMany = async () => skillCatalog.map((s) => ({ id: s.id }));
    (prisma.job as any).create = jobDelegate.create;
    (prisma.job as any).findMany = jobDelegate.findMany;
    (prisma.job as any).count = jobDelegate.count;
    (prisma.job as any).findFirst = jobDelegate.findFirst;
    (prisma.job as any).update = jobDelegate.update;
    (prisma.assessmentAttempt as any).findMany = async () => [];

    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        $queryRaw: async (_strings: TemplateStringsArray, ...values: unknown[]) => {
          const targetId = values[0] as string;
          const targetCompanyId = values[1] as string;
          const row = jobs.get(targetId);
          if (!row || row.companyId !== targetCompanyId) return [];
          return [
            {
              id: row.id,
              status: row.status,
              assessmentId: row.assessmentId,
              closesAt: row.closesAt,
            },
          ];
        },
        jobSkillRequirement: {
          count: async ({ where }: any) => reqs.filter((r) => r.jobId === where.jobId).length,
          deleteMany: async ({ where }: any) => {
            const before = reqs.length;
            reqs = reqs.filter((r) => r.jobId !== where.jobId);
            return { count: before - reqs.length };
          },
        },
        application: {
          count: async () => 0,
        },
        job: jobDelegate,
        subscription: {
          findFirst: async ({ where }: any) => {
            const found = subs
              .filter(
                (s) =>
                  s.tier === "PAY_PER_JOB" &&
                  s.status === "ACTIVE" &&
                  s.currentPeriodEnd.getTime() > where.currentPeriodEnd.gt.getTime() &&
                  s.jobSlotCreditsRemaining > 0,
              )
              .sort((a, b) => a.currentPeriodEnd.getTime() - b.currentPeriodEnd.getTime())[0];
            return found ? { id: found.id } : null;
          },
          findMany: async ({ where }: any) =>
            subs
              .filter(
                (s) =>
                  s.status === "ACTIVE" &&
                  s.currentPeriodEnd.getTime() > where.currentPeriodEnd.gt.getTime(),
              )
              .map((s) => ({
                tier: s.tier,
                jobSlotCreditsRemaining: s.jobSlotCreditsRemaining,
              })),
          updateMany: async (args: any) => {
            if (args.data?.jobSlotCreditsRemaining?.decrement === 1) {
              const target = subs.find(
                (s) =>
                  s.id === args.where.id &&
                  s.status === "ACTIVE" &&
                  s.currentPeriodEnd.getTime() > args.where.currentPeriodEnd.gt.getTime() &&
                  s.jobSlotCreditsRemaining > 0,
              );
              if (!target) return { count: 0 };
              target.jobSlotCreditsRemaining -= 1;
              return { count: 1 };
            }
            let expiredCount = 0;
            for (const s of subs) {
              if (
                s.status === "ACTIVE" &&
                s.currentPeriodEnd.getTime() <= args.where.currentPeriodEnd.lte.getTime()
              ) {
                s.status = "CANCELED";
                s.jobSlotCreditsRemaining = 0;
                expiredCount += 1;
              }
            }
            return { count: expiredCount };
          },
        },
        company: {
          update: async ({ data }: any) => {
            company.subscriptionTier = data.subscriptionTier;
            return { ...company };
          },
        },
      });

    // 1. DRAFT create allowed with 0 credits and PENDING company
    const draft = await JobService.createJob(
      userId,
      {
        title: "Distributed Systems Engineer",
        description: "Architect resilient PostgreSQL storage and replication pipelines.",
        status: "DRAFT",
        requirements: [{ skillId: SKILL_A, weight: 100, minThreshold: 60 }],
      },
      { clock },
    );
    assert.equal(draft.status, "DRAFT");
    assert.equal(subs.length, 0);

    // 2. Hidden from getPublicJobs
    const pubDraft = await JobService.getPublicJobs({ searchTerm: "PostgreSQL" }, { clock });
    assert.equal(pubDraft.jobs.length, 0);
    assert.equal(pubDraft.meta.total, 0);

    // 3. Verify company; publish with past closesAt -> 400, job stays DRAFT
    company.verificationStatus = "VERIFIED";
    await assert.rejects(
      JobService.updateJob(
        userId,
        draft.id,
        { status: "ACTIVE", closesAt: new Date(now.getTime() - 1) },
        { clock },
      ),
      (err: unknown) => err instanceof AppError && err.statusCode === 400,
    );
    assert.equal(jobs.get(draft.id)?.status, "DRAFT");

    // 4. Publish with future closesAt and 0 credits -> 403, job stays DRAFT
    const futureClosesAt = new Date(now.getTime() + 86_400_000);
    await assert.rejects(
      JobService.updateJob(
        userId,
        draft.id,
        { status: "ACTIVE", closesAt: futureClosesAt },
        { clock },
      ),
      (err: unknown) => err instanceof AppError && err.statusCode === 403,
    );
    assert.equal(jobs.get(draft.id)?.status, "DRAFT");

    // 5. Grant 1 PAY_PER_JOB credit + future closesAt + VERIFIED company -> publish (200), credit -> 0, tier -> FREE
    company.subscriptionTier = "PAY_PER_JOB";
    subs.push({
      id: "sub-e2e-1",
      tier: "PAY_PER_JOB",
      status: "ACTIVE",
      currentPeriodEnd: new Date(now.getTime() + 30 * 86_400_000),
      jobSlotCreditsRemaining: 1,
    });
    const published = await JobService.updateJob(
      userId,
      draft.id,
      { status: "ACTIVE", closesAt: futureClosesAt },
      { clock },
    );
    assert.equal(published.status, "ACTIVE");
    assert.equal(subs[0]?.jobSlotCreditsRemaining, 0);
    assert.equal(company.subscriptionTier, "FREE");

    // 6. Found via getPublicJobs skill-name search
    const pubActive = await JobService.getPublicJobs({ searchTerm: "PostgreSQL" }, { clock });
    assert.deepEqual(pubActive.jobs.map((j) => j.id), [draft.id]);
    assert.equal(pubActive.meta.total, 1);

    // 7. Archive job
    const archived = await JobService.deleteOrArchiveJob(userId, draft.id);
    assert.deepEqual(archived, {
      id: draft.id,
      status: "ARCHIVED",
      deleted: false,
      archived: true,
    });

    // 8. Visible in getRecruiterJobs?status=ARCHIVED & hidden publicly
    const recArchived = await JobService.getRecruiterJobs(userId, {
      status: "ARCHIVED",
      searchTerm: "PostgreSQL",
    });
    assert.deepEqual(recArchived.jobs.map((j) => j.id), [draft.id]);
    assert.equal(recArchived.meta.total, 1);

    const pubArchived = await JobService.getPublicJobs({ searchTerm: "PostgreSQL" }, { clock });
    assert.equal(pubArchived.jobs.length, 0);
    assert.equal(pubArchived.meta.total, 0);

    // 9. Permanent delete removes row and requirements cleanly (200)
    const deleted = await JobService.deleteOrArchiveJob(userId, draft.id, { permanent: true });
    assert.deepEqual(deleted, {
      id: draft.id,
      deleted: true,
      archived: false,
    });
    assert.equal(jobs.has(draft.id), false);
    assert.equal(reqs.length, 0);

    const recAfterDelete = await JobService.getRecruiterJobs(userId, { status: "ARCHIVED" });
    assert.equal(recAfterDelete.jobs.length, 0);
    assert.equal(recAfterDelete.meta.total, 0);
  });
});
