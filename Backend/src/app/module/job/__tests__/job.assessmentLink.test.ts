import "../../../../test/setup";
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { prisma } from "../../../lib/prisma";
import { AppError } from "../../../utils/AppError";
import { FakeClock } from "../../../../test/fakes";
import { NotificationService } from "../../notification/notification.service";
import { JobService } from "../job.service";
import { JobValidation } from "../job.validation";

const JOB_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OTHER_JOB_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const ASSESSMENT_A = "11111111-1111-4111-8111-111111111111";
const ASSESSMENT_B = "22222222-2222-4222-8222-222222222222";
const COMPANY_A = "company-a";
const COMPANY_B = "company-b";

const makeTemplate = (overrides: Record<string, unknown> = {}) => ({
  id: ASSESSMENT_A,
  companyId: COMPANY_A,
  title: "Backend Technical Assessment",
  description: "MCQ screening covering TypeScript and SQL.",
  overallDurationSecs: 1800,
  startsAt: new Date("2026-06-20T10:00:00.000Z"),
  endsAt: new Date("2026-06-20T10:30:00.000Z"),
  _count: { questions: 5 },
  ...overrides,
});

describe("JobValidation assessment link schemas", () => {
  it("accepts UUID or null for updateJobAssessmentZodSchema and rejects {} or invalid UUID", () => {
    assert.equal(
      JobValidation.updateJobAssessmentZodSchema.safeParse({
        assessmentId: ASSESSMENT_A,
      }).success,
      true,
    );
    assert.equal(
      JobValidation.updateJobAssessmentZodSchema.safeParse({
        assessmentId: null,
      }).success,
      true,
    );
    assert.equal(
      JobValidation.updateJobAssessmentZodSchema.safeParse({}).success,
      false,
    );
    assert.equal(
      JobValidation.updateJobAssessmentZodSchema.safeParse({
        assessmentId: "not-a-uuid",
      }).success,
      false,
    );
  });

  it("validates jobIdParamZodSchema UUID format", () => {
    assert.equal(
      JobValidation.jobIdParamZodSchema.safeParse({ jobId: JOB_ID }).success,
      true,
    );
    assert.equal(
      JobValidation.jobIdParamZodSchema.safeParse({ jobId: "invalid-id" }).success,
      false,
    );
  });
});

describe("JobService.updateJobAssessment", () => {
  const origRecruiterFind = prisma.recruiterProfile.findUnique;
  const origTransaction = prisma.$transaction;
  const origSendMany = NotificationService.sendMany;

  afterEach(() => {
    (prisma.recruiterProfile as any).findUnique = origRecruiterFind;
    (prisma as any).$transaction = origTransaction;
    (NotificationService as any).sendMany = origSendMany;
  });

  const stubRecruiter = (companyId: string | null = COMPANY_A) => {
    (prisma.recruiterProfile as any).findUnique = async () =>
      companyId ? { id: "rp-1", companyId } : null;
  };

  it("attaches assessment to ACTIVE job with APPLIED applicants, promotes them, and sends ASSESSMENT notifications", async () => {
    stubRecruiter(COMPANY_A);
    const now = new Date("2026-06-15T12:00:00.000Z");
    const clock = new FakeClock(now);
    const template = makeTemplate();

    let updatedJobData: any = null;
    let promotedWhere: any = null;
    let promotedData: any = null;
    let sentNotifications: any[] = [];

    (NotificationService as any).sendMany = async (payloads: any[]) => {
      sentNotifications = payloads;
      return { count: payloads.length };
    };

    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        $queryRaw: async () => [
          {
            id: JOB_ID,
            companyId: COMPANY_A,
            title: "Senior Backend Engineer",
            status: "ACTIVE",
            assessmentId: null,
          },
        ],
        assessmentAttempt: { count: async () => 0 },
        assessmentTemplate: { findUnique: async () => template },
        job: {
          update: async ({ data }: any) => {
            updatedJobData = data;
            return { id: JOB_ID, ...data };
          },
        },
        application: {
          findMany: async () => [
            { id: "app-1", status: "APPLIED", candidate: { userId: "cand-u1" } },
            { id: "app-2", status: "APPLIED", candidate: { userId: "cand-u2" } },
          ],
          updateMany: async ({ where, data }: any) => {
            promotedWhere = where;
            promotedData = data;
            return { count: where.id.in.length };
          },
        },
      });

    const result = await JobService.updateJobAssessment(
      "rec-u1",
      JOB_ID,
      { assessmentId: ASSESSMENT_A },
      { clock },
    );

    assert.deepEqual(updatedJobData, { assessmentId: ASSESSMENT_A });
    assert.deepEqual(promotedWhere, {
      id: { in: ["app-1", "app-2"] },
      status: "APPLIED",
    });
    assert.deepEqual(promotedData, { status: "ASSESSMENT_PENDING" });

    assert.equal(result.jobId, JOB_ID);
    assert.equal(result.assessmentId, ASSESSMENT_A);
    assert.equal(result.promotedApplicantCount, 2);
    assert.equal(result.revertedApplicantCount, 0);
    assert.equal(result.notifiedApplicantCount, 2);
    assert.equal(result.assessment?.id, ASSESSMENT_A);
    assert.equal(result.assessment?.questionCount, 5);
    assert.equal(result.assessment?._count.questions, 5);

    assert.equal(sentNotifications.length, 2);
    assert.deepEqual(sentNotifications, [
      {
        userId: "cand-u1",
        category: "ASSESSMENT",
        title: "Assessment Scheduled",
        message:
          "An assessment has been scheduled for Senior Backend Engineer. Check the Assessment Center on web or mobile for schedule details.",
        targetUrl: "/candidate/assessments",
      },
      {
        userId: "cand-u2",
        category: "ASSESSMENT",
        title: "Assessment Scheduled",
        message:
          "An assessment has been scheduled for Senior Backend Engineer. Check the Assessment Center on web or mobile for schedule details.",
        targetUrl: "/candidate/assessments",
      },
    ]);
  });

  it("switches assessment templates when attemptCount === 0 and notifies both APPLIED and ASSESSMENT_PENDING candidates", async () => {
    stubRecruiter(COMPANY_A);
    const clock = new FakeClock("2026-06-15T12:00:00.000Z");
    const templateB = makeTemplate({ id: ASSESSMENT_B, title: "Updated Assessment" });

    let updatedJobData: any = null;
    let promotedIds: string[] = [];
    let sentNotifications: any[] = [];

    (NotificationService as any).sendMany = async (payloads: any[]) => {
      sentNotifications = payloads;
      return { count: payloads.length };
    };

    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        $queryRaw: async () => [
          {
            id: JOB_ID,
            companyId: COMPANY_A,
            title: "Platform Engineer",
            status: "ACTIVE",
            assessmentId: ASSESSMENT_A,
          },
        ],
        assessmentAttempt: { count: async () => 0 },
        assessmentTemplate: { findUnique: async () => templateB },
        job: {
          update: async ({ data }: any) => {
            updatedJobData = data;
            return { id: JOB_ID, ...data };
          },
        },
        application: {
          findMany: async () => [
            { id: "app-pending", status: "ASSESSMENT_PENDING", candidate: { userId: "cand-pending" } },
            { id: "app-applied", status: "APPLIED", candidate: { userId: "cand-applied" } },
          ],
          updateMany: async ({ where }: any) => {
            promotedIds = where.id.in;
            return { count: where.id.in.length };
          },
        },
      });

    const result = await JobService.updateJobAssessment(
      "rec-u1",
      JOB_ID,
      { assessmentId: ASSESSMENT_B },
      { clock },
    );

    assert.deepEqual(updatedJobData, { assessmentId: ASSESSMENT_B });
    assert.deepEqual(promotedIds, ["app-applied"]);
    assert.equal(result.assessmentId, ASSESSMENT_B);
    assert.equal(result.assessment?.title, "Updated Assessment");
    assert.equal(result.promotedApplicantCount, 1);
    assert.equal(result.revertedApplicantCount, 0);
    assert.equal(result.notifiedApplicantCount, 2);
    assert.deepEqual(
      sentNotifications.map((n) => n.userId),
      ["cand-pending", "cand-applied"],
    );
  });

  it("detaches assessment when attemptCount === 0, reverts ASSESSMENT_PENDING -> APPLIED, and skips notifications", async () => {
    stubRecruiter(COMPANY_A);
    let updatedJobData: any = null;
    let revertArgs: any = null;
    let notifyCalled = false;

    (NotificationService as any).sendMany = async () => {
      notifyCalled = true;
      return { count: 0 };
    };

    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        $queryRaw: async () => [
          {
            id: JOB_ID,
            companyId: COMPANY_A,
            title: "Data Engineer",
            status: "ACTIVE",
            assessmentId: ASSESSMENT_A,
          },
        ],
        assessmentAttempt: { count: async () => 0 },
        job: {
          update: async ({ data }: any) => {
            updatedJobData = data;
            return { id: JOB_ID, ...data };
          },
        },
        application: {
          updateMany: async (args: any) => {
            revertArgs = args;
            return { count: 3 };
          },
        },
      });

    const result = await JobService.updateJobAssessment("rec-u1", JOB_ID, {
      assessmentId: null,
    });

    assert.deepEqual(updatedJobData, { assessmentId: null });
    assert.deepEqual(revertArgs, {
      where: { jobId: JOB_ID, status: "ASSESSMENT_PENDING" },
      data: { status: "APPLIED" },
    });
    assert.equal(result.assessmentId, null);
    assert.equal(result.assessment, null);
    assert.equal(result.promotedApplicantCount, 0);
    assert.equal(result.revertedApplicantCount, 3);
    assert.equal(result.notifiedApplicantCount, 0);
    assert.equal(notifyCalled, false);
  });

  it("returns cleanly as a no-op when assessmentId matches current job assessmentId", async () => {
    stubRecruiter(COMPANY_A);
    let updateCalled = false;
    let attemptCountCalled = false;
    let notifyCalled = false;
    const template = makeTemplate();

    (NotificationService as any).sendMany = async () => {
      notifyCalled = true;
      return { count: 0 };
    };

    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        $queryRaw: async () => [
          {
            id: JOB_ID,
            companyId: COMPANY_A,
            title: "Backend Engineer",
            status: "ACTIVE",
            assessmentId: ASSESSMENT_A,
          },
        ],
        assessmentAttempt: {
          count: async () => {
            attemptCountCalled = true;
            return 5;
          },
        },
        assessmentTemplate: { findUnique: async () => template },
        job: {
          update: async () => {
            updateCalled = true;
            return {};
          },
        },
      });

    const result = await JobService.updateJobAssessment("rec-u1", JOB_ID, {
      assessmentId: ASSESSMENT_A,
    });

    assert.equal(attemptCountCalled, false);
    assert.equal(updateCalled, false);
    assert.equal(notifyCalled, false);
    assert.equal(result.assessmentId, ASSESSMENT_A);
    assert.equal(result.assessment?.id, ASSESSMENT_A);
    assert.equal(result.promotedApplicantCount, 0);
    assert.equal(result.revertedApplicantCount, 0);
    assert.equal(result.notifiedApplicantCount, 0);
  });

  it("rejects attach, switch, and detach with 409 Conflict when attemptCount > 0", async () => {
    stubRecruiter(COMPANY_A);

    for (const [currentId, nextId] of [
      [null, ASSESSMENT_A],
      [ASSESSMENT_A, ASSESSMENT_B],
      [ASSESSMENT_A, null],
    ] as Array<[string | null, string | null]>) {
      (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
        fn({
          $queryRaw: async () => [
            {
              id: JOB_ID,
              companyId: COMPANY_A,
              title: "Backend Engineer",
              status: "ACTIVE",
              assessmentId: currentId,
            },
          ],
          assessmentAttempt: { count: async () => 1 },
        });

      await assert.rejects(
        JobService.updateJobAssessment("rec-u1", JOB_ID, { assessmentId: nextId }),
        (e: unknown) =>
          e instanceof AppError &&
          e.statusCode === 409 &&
          e.message ===
            "Cannot change or detach the assessment once candidates have started taking it.",
      );
    }
  });

  it("rejects recruiter without linked companyId (403), missing job (404), and cross-company job (403)", async () => {
    // Missing recruiter profile / companyId
    stubRecruiter(null);
    await assert.rejects(
      JobService.updateJobAssessment("rec-u1", JOB_ID, { assessmentId: ASSESSMENT_A }),
      (e: unknown) => e instanceof AppError && e.statusCode === 403,
    );

    stubRecruiter(COMPANY_A);
    // Missing job
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({ $queryRaw: async () => [] });
    await assert.rejects(
      JobService.updateJobAssessment("rec-u1", JOB_ID, { assessmentId: ASSESSMENT_A }),
      (e: unknown) => e instanceof AppError && e.statusCode === 404,
    );

    // Cross-company job
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        $queryRaw: async () => [
          {
            id: JOB_ID,
            companyId: COMPANY_B,
            title: "Other Company Job",
            status: "ACTIVE",
            assessmentId: null,
          },
        ],
      });
    await assert.rejects(
      JobService.updateJobAssessment("rec-u1", JOB_ID, { assessmentId: ASSESSMENT_A }),
      (e: unknown) => e instanceof AppError && e.statusCode === 403,
    );
  });

  it("rejects closed/archived job (400), missing template (404), cross-company template (403), and 0-question template (400)", async () => {
    stubRecruiter(COMPANY_A);

    for (const badStatus of ["CLOSED", "ARCHIVED"]) {
      (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
        fn({
          $queryRaw: async () => [
            {
              id: JOB_ID,
              companyId: COMPANY_A,
              title: "Closed Role",
              status: badStatus,
              assessmentId: null,
            },
          ],
        });
      await assert.rejects(
        JobService.updateJobAssessment("rec-u1", JOB_ID, { assessmentId: ASSESSMENT_A }),
        (e: unknown) =>
          e instanceof AppError &&
          e.statusCode === 400 &&
          e.message ===
            "Assessments can only be attached or updated on active or draft jobs.",
      );
    }

    const withActiveJobAndTemplate = (template: any) => {
      (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
        fn({
          $queryRaw: async () => [
            {
              id: JOB_ID,
              companyId: COMPANY_A,
              title: "Active Role",
              status: "ACTIVE",
              assessmentId: null,
            },
          ],
          assessmentAttempt: { count: async () => 0 },
          assessmentTemplate: { findUnique: async () => template },
        });
    };

    withActiveJobAndTemplate(null);
    await assert.rejects(
      JobService.updateJobAssessment("rec-u1", JOB_ID, { assessmentId: ASSESSMENT_A }),
      (e: unknown) => e instanceof AppError && e.statusCode === 404,
    );

    withActiveJobAndTemplate(makeTemplate({ companyId: COMPANY_B }));
    await assert.rejects(
      JobService.updateJobAssessment("rec-u1", JOB_ID, { assessmentId: ASSESSMENT_A }),
      (e: unknown) => e instanceof AppError && e.statusCode === 403,
    );

    withActiveJobAndTemplate(makeTemplate({ _count: { questions: 0 } }));
    await assert.rejects(
      JobService.updateJobAssessment("rec-u1", JOB_ID, { assessmentId: ASSESSMENT_A }),
      (e: unknown) => e instanceof AppError && e.statusCode === 400,
    );
  });

  it("rejects expired assessment window on ACTIVE job (including exact endsAt boundary) but allows it on DRAFT job without notifying", async () => {
    stubRecruiter(COMPANY_A);
    const endsAt = new Date("2026-06-20T10:30:00.000Z");
    const expiredTemplate = makeTemplate({ endsAt });

    for (const nowMs of [endsAt.getTime(), endsAt.getTime() + 1]) {
      (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
        fn({
          $queryRaw: async () => [
            {
              id: JOB_ID,
              companyId: COMPANY_A,
              title: "Active Role",
              status: "ACTIVE",
              assessmentId: null,
            },
          ],
          assessmentAttempt: { count: async () => 0 },
          assessmentTemplate: { findUnique: async () => expiredTemplate },
        });

      await assert.rejects(
        JobService.updateJobAssessment(
          "rec-u1",
          JOB_ID,
          { assessmentId: ASSESSMENT_A },
          { clock: new FakeClock(nowMs) },
        ),
        (e: unknown) =>
          e instanceof AppError &&
          e.statusCode === 400 &&
          e.message ===
            "Cannot attach an assessment whose schedule window has already ended. Update its start time or create a new assessment.",
      );
    }

    let notifyCalled = false;
    (NotificationService as any).sendMany = async () => {
      notifyCalled = true;
      return { count: 0 };
    };
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        $queryRaw: async () => [
          {
            id: JOB_ID,
            companyId: COMPANY_A,
            title: "Draft Role",
            status: "DRAFT",
            assessmentId: null,
          },
        ],
        assessmentAttempt: { count: async () => 0 },
        assessmentTemplate: { findUnique: async () => expiredTemplate },
        job: { update: async ({ data }: any) => ({ id: JOB_ID, ...data }) },
      });

    const draftResult = await JobService.updateJobAssessment(
      "rec-u1",
      JOB_ID,
      { assessmentId: ASSESSMENT_A },
      { clock: new FakeClock(endsAt.getTime() + 60_000) },
    );
    assert.equal(draftResult.assessmentId, ASSESSMENT_A);
    assert.equal(draftResult.promotedApplicantCount, 0);
    assert.equal(draftResult.notifiedApplicantCount, 0);
    assert.equal(notifyCalled, false);
  });

  it("does not fail the request when NotificationService.sendMany throws", async () => {
    stubRecruiter(COMPANY_A);
    const clock = new FakeClock("2026-06-15T12:00:00.000Z");

    (NotificationService as any).sendMany = async () => {
      throw new Error("Push service temporarily unavailable");
    };

    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        $queryRaw: async () => [
          {
            id: JOB_ID,
            companyId: COMPANY_A,
            title: "Backend Engineer",
            status: "ACTIVE",
            assessmentId: null,
          },
        ],
        assessmentAttempt: { count: async () => 0 },
        assessmentTemplate: { findUnique: async () => makeTemplate() },
        job: { update: async ({ data }: any) => ({ id: JOB_ID, ...data }) },
        application: {
          findMany: async () => [
            { id: "app-1", status: "APPLIED", candidate: { userId: "cand-u1" } },
          ],
          updateMany: async () => ({ count: 1 }),
        },
      });

    const result = await JobService.updateJobAssessment(
      "rec-u1",
      JOB_ID,
      { assessmentId: ASSESSMENT_A },
      { clock },
    );

    assert.equal(result.assessmentId, ASSESSMENT_A);
    assert.equal(result.promotedApplicantCount, 1);
    assert.equal(result.notifiedApplicantCount, 0);
  });
});

describe("Recruiter job reads expose assessmentAttemptCount", () => {
  const origRecruiterFind = prisma.recruiterProfile.findUnique;
  const origJobFindFirst = prisma.job.findFirst;
  const origJobFindMany = prisma.job.findMany;
  const origJobCount = prisma.job.count;
  const origAttemptCount = prisma.assessmentAttempt.count;
  const origAttemptFindMany = prisma.assessmentAttempt.findMany;

  afterEach(() => {
    (prisma.recruiterProfile as any).findUnique = origRecruiterFind;
    (prisma.job as any).findFirst = origJobFindFirst;
    (prisma.job as any).findMany = origJobFindMany;
    (prisma.job as any).count = origJobCount;
    (prisma.assessmentAttempt as any).count = origAttemptCount;
    (prisma.assessmentAttempt as any).findMany = origAttemptFindMany;
  });

  it("getRecruiterJobById returns assessment summary and assessmentAttemptCount", async () => {
    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rp-1",
      companyId: COMPANY_A,
      company: { id: COMPANY_A, verificationStatus: "VERIFIED" },
    });
    (prisma.job as any).findFirst = async () => ({
      id: JOB_ID,
      companyId: COMPANY_A,
      assessmentId: ASSESSMENT_A,
      assessment: {
        id: ASSESSMENT_A,
        title: "Backend Assessment",
        description: "MCQ",
        overallDurationSecs: 1800,
        startsAt: new Date("2026-06-20T10:00:00.000Z"),
        endsAt: new Date("2026-06-20T10:30:00.000Z"),
        _count: { questions: 5 },
      },
    });
    (prisma.assessmentAttempt as any).count = async ({ where }: any) => {
      assert.deepEqual(where, { application: { jobId: JOB_ID } });
      return 4;
    };

    const job = await JobService.getRecruiterJobById("rec-u1", JOB_ID);
    assert.equal(job.assessmentId, ASSESSMENT_A);
    assert.equal(job.assessment?.id, ASSESSMENT_A);
    assert.equal(job.assessmentAttemptCount, 4);
  });

  it("getRecruiterJobs aggregates assessmentAttemptCount per job", async () => {
    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rp-1",
      companyId: COMPANY_A,
      company: { id: COMPANY_A, verificationStatus: "VERIFIED" },
    });
    (prisma.job as any).findMany = async () => [
      { id: JOB_ID, assessmentId: ASSESSMENT_A, assessment: makeTemplate() },
      { id: OTHER_JOB_ID, assessmentId: null, assessment: null },
    ];
    (prisma.job as any).count = async () => 2;
    (prisma.assessmentAttempt as any).findMany = async ({ where }: any) => {
      assert.deepEqual(where, {
        application: { jobId: { in: [JOB_ID, OTHER_JOB_ID] } },
      });
      return [
        { application: { jobId: JOB_ID } },
        { application: { jobId: JOB_ID } },
      ];
    };

    const res = await JobService.getRecruiterJobs("rec-u1", {});
    assert.equal(res.jobs[0]?.assessmentAttemptCount, 2);
    assert.equal(res.jobs[1]?.assessmentAttemptCount, 0);
  });
});
