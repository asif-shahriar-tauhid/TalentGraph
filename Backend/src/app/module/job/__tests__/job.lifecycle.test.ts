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

    // 1. 0 credits -> 403, sync not called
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
    assert.equal(zeroState.syncCalls, 0);

    // 2. 1 credit, currentPeriodEnd = now (expired boundary) -> 403, sync not called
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
    assert.equal(expiredState.syncCalls, 0);
    assert.equal(expiredState.credits, 1);

    // 3. 1 credit, currentPeriodEnd = now + 1ms -> 201, credits=0, tier synced to FREE
    const oneState = { credits: 1, currentPeriodEnd: future, companyTier: "PAY_PER_JOB", syncCalls: 0 };
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn(makeStatefulTx(oneState));
    const created1 = await JobService.createJob("u1", { ...basePayload, status: "ACTIVE" }, { clock });
    assert.equal(created1.status, "ACTIVE");
    assert.equal(oneState.credits, 0);
    assert.equal(oneState.companyTier, "FREE");
    assert.equal(oneState.syncCalls, 1);

    // 4. 2 credits -> 201, credits=1, tier stays PAY_PER_JOB
    const twoState = { credits: 2, currentPeriodEnd: future, companyTier: "PAY_PER_JOB", syncCalls: 0 };
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn(makeStatefulTx(twoState));
    await JobService.createJob("u1", { ...basePayload, status: "ACTIVE" }, { clock });
    assert.equal(twoState.credits, 1);
    assert.equal(twoState.companyTier, "PAY_PER_JOB");
    assert.equal(twoState.syncCalls, 1);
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

    // findFirst returns null -> 403, sync not called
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
    assert.equal(nullState.syncCalls, 0);

    // findFirst returns row, conditional updateMany returns count=0 (race) -> 403, sync not called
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
    assert.equal(raceState.syncCalls, 0);
  });

  it("never consumes PAY_PER_JOB credits for FREE/STARTER/GROWTH/PRO/TEAM tiers", async () => {
    const now = new Date("2026-12-29T09:00:00.000Z");
    const clock = new FakeClock(now);
    let creditDecrements = 0;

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
          updateMany: async () => {
            creditDecrements += 1;
            return { count: 1 };
          },
        },
      });

    for (const tier of ["FREE", "STARTER", "GROWTH", "PRO", "TEAM"]) {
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
