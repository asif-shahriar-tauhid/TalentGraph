import "../../../../test/setup";
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { prisma } from "../../../lib/prisma";
import { AppError } from "../../../utils/AppError";
import {
  ANSWER_SUBMIT_GRACE_MS,
  assertAnswerSubmitWindow,
  assertAssessmentStartWindow,
  computeAssessmentEndsAt,
  computeAssessmentWindow,
  computeOverallDurationSecs,
} from "../assessment.helpers";
import { systemClock } from "../../../shared/clock";
import { NotificationService } from "../../notification/notification.service";
import {
  AssessmentService,
  setAssessmentServiceClock,
} from "../assessment.service";
import { AssessmentValidation } from "../assessment.validation";
import {
  getCandidateIntegrityHistory,
  getCandidateIntegritySummaryMap,
  summarizeCandidateIntegrity,
} from "../candidateIntegrity.helper";

const sampleQuestions = [
  {
    text: "What is TypeScript?",
    timeLimitSecs: 45,
    options: [
      { text: "Typed superset of JS", marks: 5 },
      { text: "A database", marks: 0 },
    ],
  },
  {
    text: "What is Prisma?",
    timeLimitSecs: 75,
    options: [
      { text: "Type-safe ORM", marks: 5 },
      { text: "A CSS framework", marks: 0 },
    ],
  },
];

describe("AssessmentValidation", () => {
  it("requires startsAt on createTemplateZodSchema and strips manual overallDurationSecs/endsAt", () => {
    const missingStart = AssessmentValidation.createTemplateZodSchema.safeParse({
      title: "Backend Assessment",
      description: "Strict timed test",
      questions: sampleQuestions,
    });
    assert.equal(missingStart.success, false);

    const nullStart = AssessmentValidation.createTemplateZodSchema.safeParse({
      title: "Backend Assessment",
      startsAt: null,
      questions: sampleQuestions,
    });
    assert.equal(nullStart.success, false);

    const invalidStart = AssessmentValidation.createTemplateZodSchema.safeParse({
      title: "Backend Assessment",
      startsAt: "not-a-date",
      questions: sampleQuestions,
    });
    assert.equal(invalidStart.success, false);

    const withZulu = AssessmentValidation.createTemplateZodSchema.safeParse({
      title: "Backend Assessment",
      startsAt: "2026-12-20T10:00:00.000Z",
      overallDurationSecs: 9999,
      endsAt: "2026-12-25T10:00:00.000Z",
      questions: sampleQuestions,
    });
    assert.equal(withZulu.success, true);
    if (withZulu.success) {
      assert.ok(withZulu.data.startsAt instanceof Date);
      assert.equal(withZulu.data.startsAt.toISOString(), "2026-12-20T10:00:00.000Z");
      assert.equal("overallDurationSecs" in withZulu.data, false);
      assert.equal("endsAt" in withZulu.data, false);
    }

    const withOffset = AssessmentValidation.createTemplateZodSchema.safeParse({
      title: "Backend Assessment",
      startsAt: "2026-12-20T16:00:00+06:00",
      questions: sampleQuestions,
    });
    assert.equal(withOffset.success, true);
    if (withOffset.success) {
      assert.equal(withOffset.data.startsAt.toISOString(), "2026-12-20T10:00:00.000Z");
    }

    const withDate = AssessmentValidation.createTemplateZodSchema.safeParse({
      title: "Backend Assessment",
      startsAt: new Date("2026-12-20T10:00:00.000Z"),
      questions: sampleQuestions,
    });
    assert.equal(withDate.success, true);
  });

  it("allows optional startsAt on updateTemplateZodSchema, rejects invalid values, and strips manual duration/endsAt", () => {
    const validEmpty = AssessmentValidation.updateTemplateZodSchema.safeParse({});
    assert.equal(validEmpty.success, true);

    const nullStart = AssessmentValidation.updateTemplateZodSchema.safeParse({
      startsAt: null,
    });
    assert.equal(nullStart.success, false);

    const invalidStart = AssessmentValidation.updateTemplateZodSchema.safeParse({
      startsAt: "bad-date",
    });
    assert.equal(invalidStart.success, false);

    const validUpdate = AssessmentValidation.updateTemplateZodSchema.safeParse({
      startsAt: "2026-12-21T12:00:00.000Z",
      overallDurationSecs: 5000,
      endsAt: "2026-12-22T12:00:00.000Z",
    });
    assert.equal(validUpdate.success, true);
    if (validUpdate.success) {
      assert.ok(validUpdate.data.startsAt instanceof Date);
      assert.equal("overallDurationSecs" in validUpdate.data, false);
      assert.equal("endsAt" in validUpdate.data, false);
    }
  });

  it("validates createRecruiterIntegrityFlagZodSchema with optional evidence UUIDs", () => {
    const validWithEvidence = AssessmentValidation.createRecruiterIntegrityFlagZodSchema.safeParse({
      type: "SUSPICIOUS_SNAPSHOT",
      description: "Second person visible in frame.",
      snapshotId: "11111111-1111-4111-8111-111111111111",
      audioSnapshotId: "22222222-2222-4111-8111-222222222222",
    });
    assert.equal(validWithEvidence.success, true);

    const validMinimal = AssessmentValidation.createRecruiterIntegrityFlagZodSchema.safeParse({
      type: "LOOKING_AWAY",
      description: "Repeatedly looking off-screen.",
    });
    assert.equal(validMinimal.success, true);

    const invalidSnapshotUuid =
      AssessmentValidation.createRecruiterIntegrityFlagZodSchema.safeParse({
        type: "SUSPICIOUS_SNAPSHOT",
        description: "Invalid UUID check",
        snapshotId: "not-a-uuid",
      });
    assert.equal(invalidSnapshotUuid.success, false);

    const shortDesc = AssessmentValidation.createRecruiterIntegrityFlagZodSchema.safeParse({
      type: "OTHER",
      description: "x",
    });
    assert.equal(shortDesc.success, false);
  });
});

describe("Assessment duration & exact window helpers", () => {
  it("computes overallDurationSecs as exact sum of question timeLimitSecs and endsAt = startsAt + duration", () => {
    const questions = [
      { timeLimitSecs: 30 },
      { timeLimitSecs: 45 },
      { timeLimitSecs: 105 },
    ];
    const sum = computeOverallDurationSecs(questions);
    assert.equal(sum, 180);

    const startsAt = new Date("2026-12-20T10:00:00.000Z");
    const endsAt = computeAssessmentEndsAt(startsAt, sum);
    assert.equal(endsAt.getTime(), startsAt.getTime() + 180 * 1000);
    assert.equal(endsAt.toISOString(), "2026-12-20T10:03:00.000Z");

    const computed = computeAssessmentWindow("2026-12-20T10:00:00.000Z", questions);
    assert.equal(computed.overallDurationSecs, 180);
    assert.equal(computed.startsAt.toISOString(), "2026-12-20T10:00:00.000Z");
    assert.equal(computed.endsAt.toISOString(), "2026-12-20T10:03:00.000Z");
  });

  it("enforces assertAssessmentStartWindow across missing, before, inside, sub-second, at, and after window", () => {
    const startsAt = new Date("2026-12-20T10:00:00.000Z");
    const endsAt = new Date("2026-12-20T10:05:00.000Z");

    assert.throws(
      () => assertAssessmentStartWindow({ startsAt: null, endsAt }, startsAt),
      (err: AppError) =>
        err.statusCode === 400 &&
        err.message === "This assessment does not have a scheduled time window configured.",
    );

    assert.throws(
      () => assertAssessmentStartWindow({ startsAt, endsAt: null }, startsAt),
      (err: AppError) =>
        err.statusCode === 400 &&
        err.message === "This assessment does not have a scheduled time window configured.",
    );

    assert.throws(
      () =>
        assertAssessmentStartWindow(
          { startsAt, endsAt },
          new Date(startsAt.getTime() - 1000),
        ),
      (err: AppError) =>
        err.statusCode === 403 && err.message.includes(startsAt.toISOString()),
    );

    const atStart = assertAssessmentStartWindow({ startsAt, endsAt }, startsAt);
    assert.equal(atStart.remainingWindowSecs, 300);
    assert.equal(atStart.serverNow, startsAt.toISOString());

    const midWindow = assertAssessmentStartWindow(
      { startsAt, endsAt },
      new Date("2026-12-20T10:02:30.000Z"),
    );
    assert.equal(midWindow.remainingWindowSecs, 150);

    const subSecond = assertAssessmentStartWindow(
      { startsAt, endsAt },
      new Date(endsAt.getTime() - 500),
    );
    assert.equal(subSecond.remainingWindowSecs, 1);

    assert.throws(
      () => assertAssessmentStartWindow({ startsAt, endsAt }, endsAt),
      (err: AppError) =>
        err.statusCode === 403 &&
        err.message === "This assessment window has closed and can no longer be started.",
    );

    assert.throws(
      () =>
        assertAssessmentStartWindow(
          { startsAt, endsAt },
          new Date(endsAt.getTime() + 60_000),
        ),
      (err: AppError) =>
        err.statusCode === 403 &&
        err.message === "This assessment window has closed and can no longer be started.",
    );
  });

  it("enforces assertAnswerSubmitWindow with 5-second grace period", () => {
    const endsAt = new Date("2026-12-20T10:05:00.000Z");
    const endsAtIso = endsAt.toISOString();

    assert.doesNotThrow(() => assertAnswerSubmitWindow(undefined, endsAt));
    assert.doesNotThrow(() =>
      assertAnswerSubmitWindow(endsAtIso, new Date(endsAt.getTime() - 1000)),
    );
    assert.doesNotThrow(() => assertAnswerSubmitWindow(endsAtIso, endsAt));
    assert.doesNotThrow(() =>
      assertAnswerSubmitWindow(
        endsAtIso,
        new Date(endsAt.getTime() + ANSWER_SUBMIT_GRACE_MS),
      ),
    );

    assert.throws(
      () =>
        assertAnswerSubmitWindow(
          endsAtIso,
          new Date(endsAt.getTime() + ANSWER_SUBMIT_GRACE_MS + 1),
        ),
      (err: AppError) =>
        err.statusCode === 403 &&
        err.message === "The assessment window has closed. No further answers can be submitted.",
    );
  });
});

describe("AssessmentService schedule window enforcement", () => {
  const origRecruiterFind = prisma.recruiterProfile.findUnique;
  const origTemplateCreate = prisma.assessmentTemplate.create;
  const origTemplateFindMany = prisma.assessmentTemplate.findMany;
  const origTemplateFindFirst = prisma.assessmentTemplate.findFirst;
  const origCandidateFind = prisma.candidateProfile.findUnique;
  const origApplicationFindUnique = prisma.application.findUnique;
  const origAttemptFindUnique = prisma.assessmentAttempt.findUnique;
  const origAttemptFindMany = prisma.assessmentAttempt.findMany;
  const origAttemptUpdate = prisma.assessmentAttempt.update;
  const origSnapshotFindFirst = prisma.assessmentSnapshot.findFirst;
  const origAudioFindFirst = prisma.assessmentAudioSnapshot.findFirst;
  const origFlagCreate = prisma.integrityFlag.create;
  const origFlagFindFirst = prisma.integrityFlag.findFirst;
  const origFlagDelete = prisma.integrityFlag.delete;
  const origAnswerFindUnique = prisma.assessmentAnswer.findUnique;
  const origAnswerCreate = prisma.assessmentAnswer.create;
  const origTransaction = prisma.$transaction;

  afterEach(() => {
    (prisma.recruiterProfile as any).findUnique = origRecruiterFind;
    (prisma.assessmentTemplate as any).create = origTemplateCreate;
    (prisma.assessmentTemplate as any).findMany = origTemplateFindMany;
    (prisma.assessmentTemplate as any).findFirst = origTemplateFindFirst;
    (prisma.candidateProfile as any).findUnique = origCandidateFind;
    (prisma.application as any).findUnique = origApplicationFindUnique;
    (prisma.assessmentAttempt as any).findUnique = origAttemptFindUnique;
    (prisma.assessmentAttempt as any).findMany = origAttemptFindMany;
    (prisma.assessmentAttempt as any).update = origAttemptUpdate;
    (prisma.assessmentSnapshot as any).findFirst = origSnapshotFindFirst;
    (prisma.assessmentAudioSnapshot as any).findFirst = origAudioFindFirst;
    (prisma.integrityFlag as any).create = origFlagCreate;
    (prisma.integrityFlag as any).findFirst = origFlagFindFirst;
    (prisma.integrityFlag as any).delete = origFlagDelete;
    (prisma.assessmentAnswer as any).findUnique = origAnswerFindUnique;
    (prisma.assessmentAnswer as any).create = origAnswerCreate;
    (prisma as any).$transaction = origTransaction;
  });

  it("createTemplate computes exact overallDurationSecs and endsAt from startsAt + questions", async () => {
    let createdData: any;
    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rec-1",
      companyId: "comp-1",
    });
    (prisma.assessmentTemplate as any).create = async ({ data }: any) => {
      createdData = data;
      return {
        id: "tpl-1",
        ...data,
        questions: [],
      };
    };

    const startsAt = "2026-12-20T10:00:00.000Z";
    const result = await AssessmentService.createTemplate("user-rec-1", {
      title: "Strict Assessment",
      description: "Timed",
      startsAt,
      questions: sampleQuestions,
    });

    assert.equal(createdData.overallDurationSecs, 120);
    assert.equal(createdData.startsAt.toISOString(), "2026-12-20T10:00:00.000Z");
    assert.equal(createdData.endsAt.toISOString(), "2026-12-20T10:02:00.000Z");
    assert.equal(result.endsAt?.toISOString(), "2026-12-20T10:02:00.000Z");
  });

  it("updateTemplate recomputes overallDurationSecs and endsAt, and rejects legacy templates missing startsAt", async () => {
    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rec-1",
      companyId: "comp-1",
    });

    const legacyTpl = {
      id: "tpl-legacy",
      companyId: "comp-1",
      title: "Legacy",
      description: "",
      overallDurationSecs: 300,
      startsAt: null,
      endsAt: null,
      questions: [{ id: "q1", timeLimitSecs: 60 }],
    };
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        $queryRaw: async () => [{ id: "tpl-legacy" }],
        assessmentAttempt: { count: async () => 0 },
        assessmentAnswer: { count: async () => 0 },
        question: { deleteMany: async () => ({}), createMany: async () => ({}) },
        assessmentTemplate: {
          findFirst: async () => legacyTpl,
          update: async ({ data }: any) => data,
        },
      });

    await assert.rejects(
      AssessmentService.updateTemplate("user-rec-1", "tpl-legacy", {
        title: "Legacy Updated",
      }),
      (err: AppError) => err.statusCode === 400,
    );

    let updatedData: any;
    const strictTpl = {
      id: "tpl-1",
      companyId: "comp-1",
      title: "Strict",
      description: "",
      overallDurationSecs: 90,
      startsAt: new Date("2026-12-20T10:00:00.000Z"),
      endsAt: new Date("2026-12-20T10:01:30.000Z"),
      questions: [{ id: "q1", timeLimitSecs: 90 }],
    };
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        $queryRaw: async () => [{ id: "tpl-1" }],
        assessmentAttempt: { count: async () => 0 },
        assessmentAnswer: { count: async () => 0 },
        question: { deleteMany: async () => ({}), createMany: async () => ({}) },
        assessmentTemplate: {
          findFirst: async () => strictTpl,
          update: async ({ data }: any) => {
            updatedData = data;
            return { id: "tpl-1", ...data, questions: [] };
          },
        },
      });

    const updated = await AssessmentService.updateTemplate("user-rec-1", "tpl-1", {
      startsAt: "2026-12-21T10:00:00.000Z",
      questions: sampleQuestions,
    });

    assert.equal(updatedData.overallDurationSecs, 120);
    assert.equal(updatedData.startsAt.toISOString(), "2026-12-21T10:00:00.000Z");
    assert.equal(updatedData.endsAt.toISOString(), "2026-12-21T10:02:00.000Z");
    assert.equal(updated.endsAt?.toISOString(), "2026-12-21T10:02:00.000Z");
  });

  it("listCompanyTemplates exposes startsAt, endsAt, jobs, and review counts", async () => {
    const startsAt = new Date("2026-12-20T10:00:00.000Z");
    const endsAt = new Date("2026-12-20T10:02:00.000Z");

    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rec-1",
      companyId: "comp-1",
    });
    (prisma.assessmentTemplate as any).findMany = async () => [
      {
        id: "tpl-1",
        title: "Backend Test",
        description: "Timed",
        overallDurationSecs: 120,
        startsAt,
        endsAt,
        questions: [{ id: "q1", points: 5, timeLimitSecs: 120 }],
        jobs: [
          {
            id: "job-1",
            title: "Backend Engineer",
            status: "ACTIVE",
            applications: [
              {
                assessmentAttempt: {
                  id: "att-1",
                  status: "COMPLETED",
                  isScorePublished: true,
                  reviewVerdict: "PENDING",
                  _count: { integrityFlags: 2, snapshots: 4 },
                },
              },
              {
                assessmentAttempt: {
                  id: "att-2",
                  status: "STARTED",
                  isScorePublished: false,
                  reviewVerdict: "PENDING",
                  _count: { integrityFlags: 0, snapshots: 1 },
                },
              },
              {
                assessmentAttempt: {
                  id: "att-3",
                  status: "REVIEWED",
                  isScorePublished: false,
                  reviewVerdict: "NO_VIOLATION",
                  _count: { integrityFlags: 1, snapshots: 3 },
                },
              },
            ],
          },
        ],
        _count: { jobs: 1, questions: 1 },
      },
    ];

    const list = await AssessmentService.listCompanyTemplates("user-rec-1");
    assert.equal(list.length, 1);
    assert.equal(list[0]?.startsAt?.toISOString(), startsAt.toISOString());
    assert.equal(list[0]?.endsAt?.toISOString(), endsAt.toISOString());
    assert.deepEqual(list[0]?.jobs, [
      { id: "job-1", title: "Backend Engineer", status: "ACTIVE" },
    ]);
    assert.equal(list[0]?.attemptCount, 3);
    assert.equal(list[0]?.completedAttemptCount, 2);
    assert.equal(list[0]?.publishedScoreCount, 1);
    assert.equal(list[0]?.pendingReviewCount, 1);
    assert.equal(list[0]?.flagCount, 3);
    assert.equal(list[0]?.snapshotCount, 8);
  });

  it("startAssessment enforces schedule window, stores startsAt/endsAt in configSnapshot, and returns countdown metadata", async () => {
    (prisma.candidateProfile as any).findUnique = async () => ({
      id: "cand-1",
      user: { id: "user-cand-1", isAssessmentBanned: false },
    });

    const makeApplication = (startsAt: Date | null, endsAt: Date | null) => ({
      id: "app-1",
      candidateId: "cand-1",
      status: "ASSESSMENT_PENDING",
      assessmentAttempt: null,
      job: {
        status: "ACTIVE",
        closesAt: null,
        assessment: {
          id: "tpl-1",
          title: "Strict Exam",
          description: "Timed",
          overallDurationSecs: 120,
          startsAt,
          endsAt,
          questions: [
            {
              id: "q1",
              text: "Q1",
              timeLimitSecs: 120,
              points: 10,
              options: [
                { id: "o1", text: "A", marks: 10 },
                { id: "o2", text: "B", marks: 0 },
              ],
            },
          ],
        },
      },
    });

    (prisma.application as any).findUnique = async () => makeApplication(null, null);
    await assert.rejects(
      AssessmentService.startAssessment("user-cand-1", "app-1"),
      (err: AppError) => err.statusCode === 400,
    );

    const futureStart = new Date(Date.now() + 60_000);
    const futureEnd = new Date(futureStart.getTime() + 120_000);
    (prisma.application as any).findUnique = async () =>
      makeApplication(futureStart, futureEnd);
    await assert.rejects(
      AssessmentService.startAssessment("user-cand-1", "app-1"),
      (err: AppError) => err.statusCode === 403,
    );

    const pastStart = new Date(Date.now() - 180_000);
    const pastEnd = new Date(Date.now() - 60_000);
    (prisma.application as any).findUnique = async () =>
      makeApplication(pastStart, pastEnd);
    await assert.rejects(
      AssessmentService.startAssessment("user-cand-1", "app-1"),
      (err: AppError) => err.statusCode === 403,
    );

    const activeStart = new Date(Date.now() - 30_000);
    const activeEnd = new Date(Date.now() + 90_000);
    let savedSnapshot: any;
    (prisma.application as any).findUnique = async () =>
      makeApplication(activeStart, activeEnd);
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        $queryRaw: async () => [{ id: "app-1", status: "ASSESSMENT_PENDING" }],
        application: { update: async () => ({}) },
        assessmentAttempt: {
          findUnique: async () => null,
          create: async ({ data }: any) => {
            savedSnapshot = data.configSnapshot;
            return {
              id: "att-1",
              applicationId: "app-1",
              status: "STARTED",
              startedAt: new Date(),
            };
          },
        },
      });

    const started = await AssessmentService.startAssessment("user-cand-1", "app-1");
    assert.equal(savedSnapshot.startsAt, activeStart.toISOString());
    assert.equal(savedSnapshot.endsAt, activeEnd.toISOString());
    assert.equal(started.startsAt, activeStart.toISOString());
    assert.equal(started.endsAt, activeEnd.toISOString());
    assert.ok(typeof started.serverNow === "string");
    assert.ok(started.remainingWindowSecs >= 88 && started.remainingWindowSecs <= 90);
  });

  it("submitAnswer rejects after endsAt + 5s grace, while submitAssessment succeeds after endsAt", async () => {
    (prisma.candidateProfile as any).findUnique = async () => ({
      id: "cand-1",
      user: { id: "user-cand-1", isAssessmentBanned: false },
    });

    const expiredEndsAt = new Date(Date.now() - 10_000).toISOString();
    (prisma.assessmentAttempt as any).findUnique = async () => ({
      id: "att-1",
      applicationId: "app-1",
      status: "STARTED",
      application: {
        id: "app-1",
        candidateId: "cand-1",
        jobId: "job-1",
        status: "ASSESSMENT_PENDING",
      },
      configSnapshot: {
        templateId: "tpl-1",
        title: "Strict Exam",
        description: "",
        overallDurationSecs: 120,
        startsAt: new Date(Date.now() - 130_000).toISOString(),
        endsAt: expiredEndsAt,
        maxPossibleScore: 10,
        questions: [
          {
            id: "11111111-1111-4111-8111-111111111111",
            text: "Q1",
            timeLimitSecs: 120,
            maxMarks: 10,
            options: [{ id: "o1", text: "A", marks: 10 }],
          },
        ],
      },
    });

    await assert.rejects(
      AssessmentService.submitAnswer("user-cand-1", "att-1", {
        questionId: "11111111-1111-4111-8111-111111111111",
        selectedOptionId: "o1",
        timeTakenSecs: 10,
      }),
      (err: AppError) => err.statusCode === 403,
    );

    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        $queryRaw: async () => [
          {
            id: "att-1",
            status: "STARTED",
            applicationId: "app-1",
            applicationStatus: "ASSESSMENT_PENDING",
          },
        ],
        assessmentAnswer: { findMany: async () => [{ score: 10 }] },
        assessmentAttempt: {
          update: async () => ({
            id: "att-1",
            applicationId: "app-1",
            status: "COMPLETED",
            completedAt: new Date(),
            isScorePublished: false,
          }),
        },
        application: {
          updateMany: async () => ({ count: 1 }),
        },
      });

    const submitted = await AssessmentService.submitAssessment("user-cand-1", "att-1");
    assert.equal(submitted.status, "COMPLETED");
    assert.equal(submitted.applicationStatus, "UNDER_REVIEW");
  });

  it("listTemplateAttempts returns template metadata and attempts across attached jobs", async () => {
    const startsAt = new Date("2026-12-20T10:00:00.000Z");
    const endsAt = new Date("2026-12-20T10:05:00.000Z");

    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rec-1",
      companyId: "comp-1",
      name: "Alice Recruiter",
    });
    (prisma.assessmentTemplate as any).findFirst = async () => ({
      id: "tpl-1",
      title: "Backend Exam",
      description: "Core skills",
      overallDurationSecs: 300,
      startsAt,
      endsAt,
      questions: [
        { id: "q1", points: 10 },
        { id: "q2", points: 5 },
      ],
      jobs: [{ id: "job-1", title: "Backend Engineer", status: "ACTIVE" }],
    });
    (prisma.assessmentAttempt as any).findMany = async ({ where }: any) => {
      if (where?.application?.candidateId) {
        return [
          {
            id: "att-1",
            reviewVerdict: "PENDING",
            application: { candidateId: "cand-1" },
            _count: { integrityFlags: 1 },
          },
          {
            id: "att-other-company",
            reviewVerdict: "CONFIRMED_VIOLATION",
            application: { candidateId: "cand-1" },
            _count: { integrityFlags: 2 },
          },
        ];
      }
      return [
        {
          id: "att-1",
          applicationId: "app-1",
          status: "COMPLETED",
          totalScore: 12,
          isScorePublished: false,
          reviewVerdict: "PENDING",
          startedAt: new Date("2026-12-20T10:00:05.000Z"),
          completedAt: new Date("2026-12-20T10:04:00.000Z"),
          configSnapshot: { maxPossibleScore: 15, questions: [] },
          application: {
            id: "app-1",
            status: "UNDER_REVIEW",
            job: { id: "job-1", title: "Backend Engineer" },
            candidate: {
              id: "cand-1",
              name: "Bob Candidate",
              headline: "Node.js Dev",
              user: { id: "user-cand-1", email: "bob@example.com" },
            },
          },
          _count: {
            answers: 2,
            snapshots: 5,
            audioSnapshots: 2,
            integrityFlags: 1,
          },
        },
      ];
    };

    const res = await AssessmentService.listTemplateAttempts("user-rec-1", "tpl-1");
    assert.equal(res.template.id, "tpl-1");
    assert.equal(res.template.questionCount, 2);
    assert.equal(res.template.maxPossibleScore, 15);
    assert.equal(res.attempts.length, 1);
    assert.equal(res.attempts[0]?.attemptId, "att-1");
    assert.equal(res.attempts[0]?.job.title, "Backend Engineer");
    assert.equal(res.attempts[0]?.candidate.email, "bob@example.com");
    assert.equal(res.attempts[0]?.counts.snapshots, 5);
    assert.deepEqual(res.attempts[0]?.priorIntegrity, {
      totalFlags: 2,
      confirmedViolations: 1,
      flaggedAttemptsCount: 1,
    });
  });

  it("createRecruiterIntegrityFlag validates snapshot/audio ownership and returns linked evidence", async () => {
    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rec-1",
      companyId: "comp-1",
      name: "Alice Recruiter",
    });
    (prisma.assessmentAttempt as any).findUnique = async () => ({
      id: "att-1",
      application: { job: { companyId: "comp-1" } },
    });

    (prisma.assessmentSnapshot as any).findFirst = async () => null;
    await assert.rejects(
      AssessmentService.createRecruiterIntegrityFlag("user-rec-1", "att-1", {
        type: "SUSPICIOUS_SNAPSHOT",
        description: "Mismatched snapshot",
        snapshotId: "11111111-1111-4111-8111-111111111111",
      }),
      (err: AppError) => err.statusCode === 400,
    );

    (prisma.assessmentSnapshot as any).findFirst = async () => ({ id: "snap-1" });
    (prisma.assessmentAudioSnapshot as any).findFirst = async () => null;
    await assert.rejects(
      AssessmentService.createRecruiterIntegrityFlag("user-rec-1", "att-1", {
        type: "SUSPICIOUS_AUDIO",
        description: "Mismatched audio",
        snapshotId: "11111111-1111-4111-8111-111111111111",
        audioSnapshotId: "22222222-2222-4111-8111-222222222222",
      }),
      (err: AppError) => err.statusCode === 400,
    );

    const now = new Date();
    (prisma.assessmentAudioSnapshot as any).findFirst = async () => ({ id: "audio-1" });
    (prisma.integrityFlag as any).create = async ({ data }: any) => ({
      id: "flag-1",
      type: data.type,
      description: data.description,
      timestamp: now,
      snapshotId: data.snapshotId,
      audioSnapshotId: data.audioSnapshotId,
      snapshot: {
        id: "snap-1",
        imageUrl: "https://res.cloudinary.com/demo/image/upload/v1/snap.jpg",
        elapsedSecs: 45,
        timestamp: now,
      },
      audioSnapshot: {
        id: "audio-1",
        audioUrl: "https://res.cloudinary.com/demo/video/upload/v1/clip.m4a",
        durationSecs: 30,
        elapsedSecs: 60,
        timestamp: now,
      },
      flaggedByRecruiter: {
        id: "rec-1",
        name: "Alice Recruiter",
      },
    });

    const created = await AssessmentService.createRecruiterIntegrityFlag("user-rec-1", "att-1", {
      type: "MULTIPLE_FACES",
      description: "Two faces visible during question 2.",
      snapshotId: "11111111-1111-4111-8111-111111111111",
      audioSnapshotId: "22222222-2222-4111-8111-222222222222",
    });

    assert.equal(created.id, "flag-1");
    assert.equal(created.snapshot?.id, "snap-1");
    assert.equal(created.audioSnapshot?.id, "audio-1");
    assert.deepEqual(created.flaggedBy, {
      recruiterProfileId: "rec-1",
      name: "Alice Recruiter",
    });
  });

  it("deleteRecruiterIntegrityFlag deletes recruiter flags and forbids deleting candidate/system flags", async () => {
    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rec-1",
      companyId: "comp-1",
      name: "Alice Recruiter",
    });
    (prisma.assessmentAttempt as any).findUnique = async () => ({
      id: "att-1",
      application: { job: { companyId: "comp-1" } },
    });

    (prisma.integrityFlag as any).findFirst = async () => ({
      id: "flag-sys",
      flaggedByRecruiterId: null,
    });
    await assert.rejects(
      AssessmentService.deleteRecruiterIntegrityFlag("user-rec-1", "att-1", "flag-sys"),
      (err: AppError) => err.statusCode === 403,
    );

    let deletedId = "";
    (prisma.integrityFlag as any).findFirst = async () => ({
      id: "flag-rec",
      flaggedByRecruiterId: "rec-1",
    });
    (prisma.integrityFlag as any).delete = async ({ where }: any) => {
      deletedId = where.id;
      return { id: where.id };
    };

    const res = await AssessmentService.deleteRecruiterIntegrityFlag(
      "user-rec-1",
      "att-1",
      "flag-rec",
    );
    assert.equal(deletedId, "flag-rec");
    assert.deepEqual(res, { deleted: true, id: "flag-rec", attemptId: "att-1" });
  });

  it("getRecruiterAttemptDetail returns evidence-linked snapshot, audioSnapshot, and flaggedBy", async () => {
    const now = new Date("2026-12-20T10:01:00.000Z");
    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rec-1",
      companyId: "comp-1",
    });
    (prisma.assessmentAttempt as any).findUnique = async () => ({
      id: "att-1",
      applicationId: "app-1",
      status: "COMPLETED",
      totalScore: 10,
      isScorePublished: false,
      scorePublishedAt: null,
      reviewVerdict: "PENDING",
      reviewerId: null,
      reviewReason: null,
      reviewedAt: null,
      startedAt: now,
      completedAt: now,
      configSnapshot: { maxPossibleScore: 10, questions: [] },
      application: {
        status: "UNDER_REVIEW",
        job: { id: "job-1", title: "Backend Engineer", companyId: "comp-1" },
        candidate: {
          id: "cand-1",
          name: "Bob",
          headline: "Dev",
          user: { id: "u-1", email: "bob@example.com" },
        },
      },
      answers: [],
      snapshots: [{ id: "snap-1", imageUrl: "https://img/1.jpg", elapsedSecs: 15, timestamp: now }],
      audioSnapshots: [
        {
          id: "audio-1",
          audioUrl: "https://aud/1.m4a",
          durationSecs: 30,
          elapsedSecs: 30,
          timestamp: now,
        },
      ],
      integrityFlags: [
        {
          id: "flag-sys",
          type: "TAB_SWITCH",
          description: "Left window",
          timestamp: now,
          snapshotId: null,
          audioSnapshotId: null,
          snapshot: null,
          audioSnapshot: null,
          flaggedByRecruiter: null,
        },
        {
          id: "flag-rec",
          type: "SUSPICIOUS_SNAPSHOT",
          description: "Extra person",
          timestamp: now,
          snapshotId: "snap-1",
          audioSnapshotId: "audio-1",
          snapshot: { id: "snap-1", imageUrl: "https://img/1.jpg", elapsedSecs: 15, timestamp: now },
          audioSnapshot: {
            id: "audio-1",
            audioUrl: "https://aud/1.m4a",
            durationSecs: 30,
            elapsedSecs: 30,
            timestamp: now,
          },
          flaggedByRecruiter: { id: "rec-1", name: "Alice Recruiter" },
        },
      ],
    });

    (prisma.assessmentAttempt as any).findMany = async () => [];

    const detail = await AssessmentService.getRecruiterAttemptDetail("user-rec-1", "att-1");
    assert.equal(detail.proctoring.integrityFlags.length, 2);
    assert.equal(detail.proctoring.integrityFlags[0]?.flaggedBy, null);
    assert.equal(detail.proctoring.integrityFlags[0]?.snapshot, null);
    assert.equal(detail.proctoring.integrityFlags[1]?.snapshot?.id, "snap-1");
    assert.equal(detail.proctoring.integrityFlags[1]?.audioSnapshot?.id, "audio-1");
    assert.deepEqual(detail.proctoring.integrityFlags[1]?.flaggedBy, {
      recruiterProfileId: "rec-1",
      name: "Alice Recruiter",
    });
    assert.deepEqual(detail.crossAssessmentIntegrity, {
      summary: {
        totalFlags: 0,
        confirmedViolations: 0,
        flaggedAttemptsCount: 0,
      },
      incidents: [],
    });
  });

  it("reviewAttemptIntegrity rejects CONFIRMED_VIOLATION when integrityFlags count is 0 and allows when >= 1 or NO_VIOLATION", async () => {
    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rec-1",
      companyId: "comp-1",
      name: "Alice Recruiter",
    });

    (prisma.assessmentAttempt as any).findUnique = async () => ({
      id: "att-1",
      status: "COMPLETED",
      application: { job: { companyId: "comp-1" } },
      _count: { integrityFlags: 0 },
    });

    await assert.rejects(
      AssessmentService.reviewAttemptIntegrity("user-rec-1", "att-1", {
        reviewVerdict: "CONFIRMED_VIOLATION",
        reviewReason: "Cheating suspected",
      }),
      (err: AppError) =>
        err.statusCode === 400 &&
        err.message === "Raise at least one integrity flag with evidence before confirming a violation.",
    );

    (prisma.assessmentAttempt as any).update = async ({ data }: any) => ({
      id: "att-1",
      status: data.status,
      reviewVerdict: data.reviewVerdict,
      reviewReason: data.reviewReason,
      reviewerId: data.reviewerId,
      reviewedAt: data.reviewedAt,
    });

    const cleared = await AssessmentService.reviewAttemptIntegrity("user-rec-1", "att-1", {
      reviewVerdict: "NO_VIOLATION",
      reviewReason: "Clean attempt",
    });
    assert.equal(cleared.reviewVerdict, "NO_VIOLATION");

    (prisma.assessmentAttempt as any).findUnique = async () => ({
      id: "att-1",
      status: "COMPLETED",
      application: { job: { companyId: "comp-1" } },
      _count: { integrityFlags: 1 },
    });

    const confirmed = await AssessmentService.reviewAttemptIntegrity("user-rec-1", "att-1", {
      reviewVerdict: "CONFIRMED_VIOLATION",
      reviewReason: "Verified secondary person in frame",
    });
    assert.equal(confirmed.reviewVerdict, "CONFIRMED_VIOLATION");
  });

  it("deleteRecruiterIntegrityFlag forbids removing the last flag on a CONFIRMED_VIOLATION attempt", async () => {
    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rec-1",
      companyId: "comp-1",
      name: "Alice Recruiter",
    });
    (prisma.integrityFlag as any).findFirst = async () => ({
      id: "flag-rec",
      flaggedByRecruiterId: "rec-1",
    });
    (prisma.integrityFlag as any).delete = async ({ where }: any) => ({ id: where.id });

    (prisma.assessmentAttempt as any).findUnique = async () => ({
      id: "att-1",
      reviewVerdict: "CONFIRMED_VIOLATION",
      application: { job: { companyId: "comp-1" } },
      _count: { integrityFlags: 1 },
    });

    await assert.rejects(
      AssessmentService.deleteRecruiterIntegrityFlag("user-rec-1", "att-1", "flag-rec"),
      (err: AppError) =>
        err.statusCode === 400 &&
        err.message ===
          "Cannot remove the last integrity flag while this attempt has a Confirmed Violation verdict. Update the review verdict first.",
    );

    (prisma.assessmentAttempt as any).findUnique = async () => ({
      id: "att-1",
      reviewVerdict: "CONFIRMED_VIOLATION",
      application: { job: { companyId: "comp-1" } },
      _count: { integrityFlags: 2 },
    });
    const resMultiple = await AssessmentService.deleteRecruiterIntegrityFlag(
      "user-rec-1",
      "att-1",
      "flag-rec",
    );
    assert.equal(resMultiple.deleted, true);

    (prisma.assessmentAttempt as any).findUnique = async () => ({
      id: "att-1",
      reviewVerdict: "PENDING",
      application: { job: { companyId: "comp-1" } },
      _count: { integrityFlags: 1 },
    });
    const resPending = await AssessmentService.deleteRecruiterIntegrityFlag(
      "user-rec-1",
      "att-1",
      "flag-rec",
    );
    assert.equal(resPending.deleted, true);
  });

  it("candidateIntegrity helpers summarize batched stats and return cross-company evidence with excludeAttemptId", async () => {
    let findManyCalled = false;
    (prisma.assessmentAttempt as any).findMany = async () => {
      findManyCalled = true;
      return [];
    };

    const emptyMap = await getCandidateIntegritySummaryMap([]);
    assert.equal(emptyMap.size, 0);
    assert.equal(findManyCalled, false);

    let capturedWhere: any;
    (prisma.assessmentAttempt as any).findMany = async ({ where }: any) => {
      capturedWhere = where;
      return [
        {
          id: "att-1",
          reviewVerdict: "PENDING",
          application: { candidateId: "cand-1", job: { companyId: "comp-viewer" } },
          _count: { integrityFlags: 1 },
        },
        {
          id: "att-2",
          reviewVerdict: "CONFIRMED_VIOLATION",
          application: { candidateId: "cand-1", job: { companyId: "comp-other" } },
          _count: { integrityFlags: 3 },
        },
      ];
    };

    const summaryMap = await getCandidateIntegritySummaryMap(
      ["cand-1", "cand-1", ""],
      { viewerCompanyId: "comp-viewer" },
    );
    assert.deepEqual(capturedWhere.application.candidateId.in, ["cand-1"]);
    const candEntry = summaryMap.get("cand-1");
    assert.deepEqual(summarizeCandidateIntegrity(candEntry), {
      totalFlags: 4,
      confirmedViolations: 1,
      flaggedAttemptsCount: 2,
    });
    assert.deepEqual(summarizeCandidateIntegrity(candEntry, "att-1"), {
      totalFlags: 3,
      confirmedViolations: 1,
      flaggedAttemptsCount: 1,
    });
    assert.deepEqual(summarizeCandidateIntegrity(undefined), {
      totalFlags: 0,
      confirmedViolations: 0,
      flaggedAttemptsCount: 0,
    });

    const t1 = new Date("2026-12-10T10:00:00.000Z");
    const t2 = new Date("2026-12-05T10:00:00.000Z");
    let historyWhere: any;
    (prisma.assessmentAttempt as any).findMany = async ({ where }: any) => {
      historyWhere = where;
      return [
        {
          id: "att-other-co",
          startedAt: t1,
          completedAt: t1,
          reviewVerdict: "CONFIRMED_VIOLATION",
          reviewReason: "Second voice detected on audio",
          reviewedAt: t1,
          configSnapshot: { title: "Snapshot Exam Title" },
          application: {
            job: {
              id: "job-x",
              title: "Senior Node Dev",
              companyId: "comp-other",
              company: { id: "comp-other", name: "Company X" },
              assessment: null,
            },
          },
          integrityFlags: [
            {
              id: "f1",
              type: "SUSPICIOUS_AUDIO",
              description: "Multiple speakers",
              timestamp: t1,
              snapshotId: "snap-x",
              audioSnapshotId: "aud-x",
              snapshot: {
                id: "snap-x",
                imageUrl: "https://cdn.example.com/snap-x.jpg",
                elapsedSecs: 40,
                timestamp: t1,
              },
              audioSnapshot: {
                id: "aud-x",
                audioUrl: "https://cdn.example.com/aud-x.m4a",
                durationSecs: 30,
                elapsedSecs: 45,
                timestamp: t1,
              },
              flaggedByRecruiter: { id: "rec-x", name: "Other Recruiter" },
            },
          ],
        },
        {
          id: "att-same-co",
          startedAt: t2,
          completedAt: t2,
          reviewVerdict: "NO_VIOLATION",
          reviewReason: "Cleared",
          reviewedAt: t2,
          configSnapshot: {},
          application: {
            job: {
              id: "job-y",
              title: "Frontend Dev",
              companyId: "comp-viewer",
              company: { id: "comp-viewer", name: "Viewer Co" },
              assessment: { id: "tpl-y", title: "React Coding Test" },
            },
          },
          integrityFlags: [
            {
              id: "f2",
              type: "TAB_SWITCH",
              description: "Brief tab switch",
              timestamp: t2,
              snapshotId: null,
              audioSnapshotId: null,
              snapshot: null,
              audioSnapshot: null,
              flaggedByRecruiter: null,
            },
          ],
        },
      ];
    };

    const history = await getCandidateIntegrityHistory("cand-1", {
      viewerCompanyId: "comp-viewer",
      excludeAttemptId: "att-current",
    });

    assert.deepEqual(historyWhere.id, { not: "att-current" });
    assert.deepEqual(history.summary, {
      totalFlags: 2,
      confirmedViolations: 1,
      flaggedAttemptsCount: 2,
    });
    assert.equal(history.incidents.length, 2);

    // Cross-company CONFIRMED_VIOLATION is redacted (no company name, titles, media, or recruiter names)
    assert.equal(history.incidents[0]?.companyName, "Another company");
    assert.equal(history.incidents[0]?.isSameCompany, false);
    assert.equal(history.incidents[0]?.assessmentTitle, "External assessment");
    assert.equal(history.incidents[0]?.reviewReason, null);
    assert.equal(history.incidents[0]?.flags[0]?.snapshot, null);
    assert.equal(history.incidents[0]?.flags[0]?.audioSnapshot, null);
    assert.equal(history.incidents[0]?.flags[0]?.snapshotId, null);
    assert.equal(history.incidents[0]?.flags[0]?.audioSnapshotId, null);
    assert.equal(history.incidents[0]?.flags[0]?.flaggedBy, null);

    // Same-company incident retains full details
    assert.equal(history.incidents[1]?.companyName, "Viewer Co");
    assert.equal(history.incidents[1]?.isSameCompany, true);
    assert.equal(history.incidents[1]?.assessmentTitle, "React Coding Test");
    assert.equal(history.incidents[1]?.flags[0]?.flaggedBy, null);
  });

  it("startAssessment rejects concurrent duplicate starts (tx check + P2002) and concurrent REJECTED flip", async () => {
    (prisma.candidateProfile as any).findUnique = async () => ({
      id: "cand-1",
      user: { id: "user-cand-1", isAssessmentBanned: false },
    });

    const activeStart = new Date(Date.now() - 30_000);
    const activeEnd = new Date(Date.now() + 90_000);
    (prisma.application as any).findUnique = async () => ({
      id: "app-1",
      candidateId: "cand-1",
      status: "ASSESSMENT_PENDING",
      assessmentAttempt: null,
      job: {
        status: "ACTIVE",
        closesAt: null,
        assessment: {
          id: "tpl-1",
          title: "Strict Exam",
          description: "Timed",
          overallDurationSecs: 120,
          startsAt: activeStart,
          endsAt: activeEnd,
          questions: [
            {
              id: "q1",
              text: "Q1",
              timeLimitSecs: 120,
              points: 10,
              options: [{ id: "o1", text: "A", marks: 10 }],
            },
          ],
        },
      },
    });

    // 1. Inside-tx check finds existing attempt created by racing request
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        $queryRaw: async () => [{ id: "app-1", status: "ASSESSMENT_PENDING" }],
        assessmentAttempt: {
          findUnique: async () => ({ id: "att-existing" }),
          create: async () => {
            throw new Error("should not create");
          },
        },
      });

    await assert.rejects(
      AssessmentService.startAssessment("user-cand-1", "app-1"),
      (err: AppError) => err.statusCode === 409,
    );

    // 2. Database unique constraint P2002 maps cleanly to 409 Conflict
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        $queryRaw: async () => [{ id: "app-1", status: "ASSESSMENT_PENDING" }],
        assessmentAttempt: {
          findUnique: async () => null,
          create: async () => {
            throw Object.assign(new Error("Unique constraint failed"), { code: "P2002" });
          },
        },
      });

    await assert.rejects(
      AssessmentService.startAssessment("user-cand-1", "app-1"),
      (err: AppError) =>
        err.statusCode === 409 &&
        err.message ===
          "You have already started or completed this assessment. Each assessment can only be attempted once.",
    );

    // 3. Concurrent recruiter rejection before tx lock blocks start with 400
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        $queryRaw: async () => [{ id: "app-1", status: "REJECTED" }],
        assessmentAttempt: {
          findUnique: async () => null,
          create: async () => {
            throw new Error("should not create");
          },
        },
      });

    await assert.rejects(
      AssessmentService.startAssessment("user-cand-1", "app-1"),
      (err: AppError) => err.statusCode === 400 && err.message.includes("REJECTED"),
    );
  });

  it("submitAnswer rejects when locked attempt is COMPLETED or REJECTED, and maps P2002 duplicate answer to 409", async () => {
    (prisma.candidateProfile as any).findUnique = async () => ({
      id: "cand-1",
      user: { id: "user-cand-1", isAssessmentBanned: false },
    });

    const activeSnapshot = {
      templateId: "tpl-1",
      title: "Strict Exam",
      description: "",
      overallDurationSecs: 120,
      startsAt: new Date(Date.now() - 30_000).toISOString(),
      endsAt: new Date(Date.now() + 90_000).toISOString(),
      maxPossibleScore: 10,
      questions: [
        {
          id: "11111111-1111-4111-8111-111111111111",
          text: "Q1",
          timeLimitSecs: 120,
          maxMarks: 10,
          options: [{ id: "o1", text: "A", marks: 10 }],
        },
      ],
    };

    (prisma.assessmentAttempt as any).findUnique = async () => ({
      id: "att-1",
      applicationId: "app-1",
      status: "STARTED",
      application: {
        id: "app-1",
        candidateId: "cand-1",
        jobId: "job-1",
        status: "ASSESSMENT_PENDING",
      },
      configSnapshot: activeSnapshot,
    });

    let answerCreated = false;
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        $queryRaw: async () => [
          {
            id: "att-1",
            status: "COMPLETED",
            applicationId: "app-1",
            applicationStatus: "UNDER_REVIEW",
          },
        ],
        assessmentAnswer: {
          findUnique: async () => null,
          create: async () => {
            answerCreated = true;
            return {};
          },
        },
      });

    await assert.rejects(
      AssessmentService.submitAnswer("user-cand-1", "att-1", {
        questionId: "11111111-1111-4111-8111-111111111111",
        selectedOptionId: "o1",
        timeTakenSecs: 10,
      }),
      (err: AppError) => err.statusCode === 409,
    );
    assert.equal(answerCreated, false);

    // Recruiter rejected mid-exam (detected inside lock)
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        $queryRaw: async () => [
          {
            id: "att-1",
            status: "STARTED",
            applicationId: "app-1",
            applicationStatus: "REJECTED",
          },
        ],
        assessmentAnswer: {
          findUnique: async () => null,
          create: async () => {
            answerCreated = true;
            return {};
          },
        },
      });

    await assert.rejects(
      AssessmentService.submitAnswer("user-cand-1", "att-1", {
        questionId: "11111111-1111-4111-8111-111111111111",
        selectedOptionId: "o1",
        timeTakenSecs: 10,
      }),
      (err: AppError) => err.statusCode === 409 && err.message.includes("rejected"),
    );
    assert.equal(answerCreated, false);

    // Concurrent same-question insert hitting P2002 maps to 409 Conflict
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        $queryRaw: async () => [
          {
            id: "att-1",
            status: "STARTED",
            applicationId: "app-1",
            applicationStatus: "ASSESSMENT_PENDING",
          },
        ],
        assessmentAnswer: {
          findUnique: async () => null,
          create: async () => {
            throw Object.assign(new Error("Unique constraint failed"), { code: "P2002" });
          },
        },
      });

    await assert.rejects(
      AssessmentService.submitAnswer("user-cand-1", "att-1", {
        questionId: "11111111-1111-4111-8111-111111111111",
        selectedOptionId: "o1",
        timeTakenSecs: 10,
      }),
      (err: AppError) =>
        err.statusCode === 409 &&
        err.message === "This question has already been answered and cannot be changed.",
    );
  });

  it("submitAssessment and exitAssessment reject racing finalizations without duplicate exit flags, preserve SHORTLISTED/INTERVIEW, and block REJECTED", async () => {
    (prisma.candidateProfile as any).findUnique = async () => ({
      id: "cand-1",
      user: { id: "user-cand-1", isAssessmentBanned: false },
    });

    (prisma.assessmentAttempt as any).findUnique = async () => ({
      id: "att-1",
      applicationId: "app-1",
      status: "STARTED",
      application: {
        id: "app-1",
        candidateId: "cand-1",
        jobId: "job-1",
        status: "ASSESSMENT_PENDING",
      },
      configSnapshot: {
        templateId: "tpl-1",
        title: "Strict Exam",
        description: "",
        overallDurationSecs: 120,
        startsAt: new Date(Date.now() - 30_000).toISOString(),
        endsAt: new Date(Date.now() + 90_000).toISOString(),
        maxPossibleScore: 10,
        questions: [],
      },
    });

    // 1. Racing /exit after /submit already completed does not create exit flag or update application
    let exitFlagCreated = false;
    let attemptUpdated = false;
    let appUpdated = false;
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        $queryRaw: async () => [
          {
            id: "att-1",
            status: "COMPLETED",
            applicationId: "app-1",
            applicationStatus: "UNDER_REVIEW",
          },
        ],
        integrityFlag: {
          create: async () => {
            exitFlagCreated = true;
            return {};
          },
        },
        assessmentAnswer: { findMany: async () => [] },
        assessmentAttempt: {
          update: async () => {
            attemptUpdated = true;
            return {};
          },
        },
        application: {
          updateMany: async () => {
            appUpdated = true;
            return { count: 0 };
          },
        },
      });

    await assert.rejects(
      AssessmentService.exitAssessment("user-cand-1", "att-1", {
        reason: "Left tab",
      }),
      (err: AppError) => err.statusCode === 409,
    );
    assert.equal(exitFlagCreated, false);
    assert.equal(attemptUpdated, false);
    assert.equal(appUpdated, false);

    // 2. Preserves SHORTLISTED/INTERVIEW when updateMany updates 0 rows and returns actual applicationStatus
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        $queryRaw: async () => [
          {
            id: "att-1",
            status: "STARTED",
            applicationId: "app-1",
            applicationStatus: "SHORTLISTED",
          },
        ],
        integrityFlag: { create: async () => ({}) },
        assessmentAnswer: { findMany: async () => [{ score: 8 }] },
        assessmentAttempt: {
          update: async () => ({
            id: "att-1",
            applicationId: "app-1",
            status: "COMPLETED",
            completedAt: new Date(),
            isScorePublished: false,
          }),
        },
        application: {
          updateMany: async () => ({ count: 0 }),
          findUnique: async () => ({ status: "SHORTLISTED" }),
        },
      });

    const submittedShortlisted = await AssessmentService.submitAssessment(
      "user-cand-1",
      "att-1",
    );
    assert.equal(submittedShortlisted.applicationStatus, "SHORTLISTED");

    // 3. Rejects finalization with 409 if application was rejected mid-exam
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        $queryRaw: async () => [
          {
            id: "att-1",
            status: "STARTED",
            applicationId: "app-1",
            applicationStatus: "REJECTED",
          },
        ],
      });

    await assert.rejects(
      AssessmentService.submitAssessment("user-cand-1", "att-1"),
      (err: AppError) => err.statusCode === 409 && err.message.includes("rejected"),
    );

    // 4. Also rejects early at getOwnedActiveAttemptOrThrow when application is already REJECTED
    (prisma.assessmentAttempt as any).findUnique = async () => ({
      id: "att-1",
      applicationId: "app-1",
      status: "STARTED",
      application: {
        id: "app-1",
        candidateId: "cand-1",
        jobId: "job-1",
        status: "REJECTED",
      },
      configSnapshot: {},
    });

    await assert.rejects(
      AssessmentService.exitAssessment("user-cand-1", "att-1", {}),
      (err: AppError) => err.statusCode === 409 && err.message.includes("rejected"),
    );
  });

  it("reportIntegrityFlag rejects when locked attempt is COMPLETED or application is REJECTED", async () => {
    (prisma.candidateProfile as any).findUnique = async () => ({
      id: "cand-1",
      user: { id: "user-cand-1", isAssessmentBanned: false },
    });

    (prisma.assessmentAttempt as any).findUnique = async () => ({
      id: "att-1",
      applicationId: "app-1",
      status: "STARTED",
      application: {
        id: "app-1",
        candidateId: "cand-1",
        jobId: "job-1",
        status: "ASSESSMENT_PENDING",
      },
      configSnapshot: {},
    });

    let flagCreated = false;
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        $queryRaw: async () => [
          {
            id: "att-1",
            status: "COMPLETED",
            applicationId: "app-1",
            applicationStatus: "UNDER_REVIEW",
          },
        ],
        integrityFlag: {
          create: async () => {
            flagCreated = true;
            return {};
          },
        },
      });

    await assert.rejects(
      AssessmentService.reportIntegrityFlag("user-cand-1", "att-1", {
        type: "TAB_SWITCH",
        description: "Switched tab",
      }),
      (err: AppError) => err.statusCode === 409,
    );
    assert.equal(flagCreated, false);

    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        $queryRaw: async () => [
          {
            id: "att-1",
            status: "STARTED",
            applicationId: "app-1",
            applicationStatus: "REJECTED",
          },
        ],
        integrityFlag: {
          create: async () => {
            flagCreated = true;
            return {};
          },
        },
      });

    await assert.rejects(
      AssessmentService.reportIntegrityFlag("user-cand-1", "att-1", {
        type: "TAB_SWITCH",
        description: "Switched tab",
      }),
      (err: AppError) => err.statusCode === 409 && err.message.includes("rejected"),
    );
    assert.equal(flagCreated, false);
  });
});

describe("Score Publishing, Assessment Window Guard & Notifications", () => {
  const origRecruiterFind = prisma.recruiterProfile.findUnique;
  const origCandidateFind = prisma.candidateProfile.findUnique;
  const origTemplateFindUnique = prisma.assessmentTemplate.findUnique;
  const origJobFindFirst = prisma.job.findFirst;
  const origAttemptFindUnique = prisma.assessmentAttempt.findUnique;
  const origAttemptFindMany = prisma.assessmentAttempt.findMany;
  const origAttemptUpdate = prisma.assessmentAttempt.update;
  const origAttemptUpdateMany = prisma.assessmentAttempt.updateMany;
  const origTransaction = prisma.$transaction;
  const origNotifSend = NotificationService.send;
  const origNotifSendMany = NotificationService.sendMany;

  afterEach(() => {
    setAssessmentServiceClock(systemClock);
    (prisma.recruiterProfile as any).findUnique = origRecruiterFind;
    (prisma.candidateProfile as any).findUnique = origCandidateFind;
    (prisma.assessmentTemplate as any).findUnique = origTemplateFindUnique;
    (prisma.job as any).findFirst = origJobFindFirst;
    (prisma.assessmentAttempt as any).findUnique = origAttemptFindUnique;
    (prisma.assessmentAttempt as any).findMany = origAttemptFindMany;
    (prisma.assessmentAttempt as any).update = origAttemptUpdate;
    (prisma.assessmentAttempt as any).updateMany = origAttemptUpdateMany;
    (prisma as any).$transaction = origTransaction;
    (NotificationService as any).send = origNotifSend;
    (NotificationService as any).sendMany = origNotifSendMany;
  });

  const pinClock = (iso: string) => {
    const fixed = new Date(iso);
    setAssessmentServiceClock({
      now: () => fixed,
      nowMs: () => fixed.getTime(),
    });
  };

  it("publishTemplateScores throws 404 when missing and 403 for another company", async () => {
    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rec-1",
      companyId: "comp-1",
    });

    (prisma.assessmentTemplate as any).findUnique = async () => null;
    await assert.rejects(
      AssessmentService.publishTemplateScores("user-rec-1", "tpl-missing", {
        publish: true,
      }),
      (err: AppError) => err.statusCode === 404,
    );

    (prisma.assessmentTemplate as any).findUnique = async () => ({
      id: "tpl-other",
      companyId: "comp-2",
      endsAt: new Date("2026-12-20T12:00:00.000Z"),
      jobs: [{ id: "job-9", title: "Other Role" }],
    });
    await assert.rejects(
      AssessmentService.publishTemplateScores("user-rec-1", "tpl-other", {
        publish: true,
      }),
      (err: AppError) => err.statusCode === 403,
    );
  });

  it("publishTemplateScores rejects publish before endsAt with 400", async () => {
    pinClock("2026-12-20T11:59:59.000Z");
    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rec-1",
      companyId: "comp-1",
    });
    (prisma.assessmentTemplate as any).findUnique = async () => ({
      id: "tpl-1",
      companyId: "comp-1",
      endsAt: new Date("2026-12-20T12:00:00.000Z"),
      jobs: [{ id: "job-1", title: "Backend Engineer" }],
    });

    await assert.rejects(
      AssessmentService.publishTemplateScores("user-rec-1", "tpl-1", {
        publish: true,
      }),
      (err: AppError) =>
        err.statusCode === 400 &&
        err.message.includes("before the assessment window ends"),
    );
  });

  it("publishTemplateScores lazily finalizes expired attempts, publishes transitions only, prevents duplicate notifications, and unpublishes silently", async () => {
    pinClock("2026-12-20T12:05:00.000Z");
    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rec-1",
      companyId: "comp-1",
    });
    (prisma.assessmentTemplate as any).findUnique = async () => ({
      id: "tpl-1",
      companyId: "comp-1",
      endsAt: new Date("2026-12-20T12:00:00.000Z"),
      jobs: [
        { id: "job-1", title: "Backend Engineer" },
        { id: "job-2", title: "Platform Engineer" },
      ],
    });

    let finalizedAttemptId: string | null = null;
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        $queryRaw: async () => [
          {
            id: "att-expired",
            status: "STARTED",
            applicationId: "app-expired",
            applicationStatus: "ASSESSMENT_PENDING",
          },
        ],
        assessmentAnswer: { findMany: async () => [{ score: 10 }] },
        assessmentAttempt: {
          update: async ({ where }: any) => {
            finalizedAttemptId = where.id;
            return {
              id: where.id,
              status: "COMPLETED",
              totalScore: 10,
              completedAt: new Date("2026-12-20T12:05:00.000Z"),
            };
          },
        },
        application: {
          updateMany: async () => ({ count: 1 }),
        },
      });

    const dbAttempts = [
      {
        id: "att-1",
        applicationId: "app-1",
        status: "COMPLETED",
        isScorePublished: false,
        scorePublishedAt: null,
        configSnapshot: { endsAt: "2026-12-20T12:00:00.000Z", questions: [] },
        application: {
          jobId: "job-1",
          job: { title: "Backend Engineer" },
          candidate: { userId: "u-cand-1" },
        },
      },
      {
        id: "att-2",
        applicationId: "app-2",
        status: "REVIEWED",
        isScorePublished: true,
        scorePublishedAt: new Date("2026-12-20T12:01:00.000Z"),
        configSnapshot: { endsAt: "2026-12-20T12:00:00.000Z", questions: [] },
        application: {
          jobId: "job-1",
          job: { title: "Backend Engineer" },
          candidate: { userId: "u-cand-2" },
        },
      },
      {
        id: "att-expired",
        applicationId: "app-expired",
        status: "STARTED",
        isScorePublished: false,
        scorePublishedAt: null,
        configSnapshot: { endsAt: "2026-12-20T12:00:00.000Z", questions: [] },
        application: {
          jobId: "job-2",
          job: { title: "Platform Engineer" },
          candidate: { userId: "u-cand-3" },
        },
      },
    ];

    (prisma.assessmentAttempt as any).findMany = async ({ where }: any) => {
      if (where?.status === "STARTED") {
        return dbAttempts.filter((a) => a.status === "STARTED");
      }
      return dbAttempts.filter((a) => {
        const statusOk =
          where?.status?.in?.includes(a.status) ?? true;
        const pubOk =
          where?.isScorePublished === undefined
            ? true
            : a.isScorePublished === where.isScorePublished;
        return statusOk && pubOk;
      });
    };

    (prisma.assessmentAttempt as any).updateMany = async ({ where, data }: any) => {
      const ids: string[] = where?.id?.in ?? [];
      let count = 0;
      for (const att of dbAttempts) {
        if (
          ids.includes(att.id) &&
          att.isScorePublished === where.isScorePublished
        ) {
          att.isScorePublished = data.isScorePublished;
          att.scorePublishedAt = data.scorePublishedAt;
          count += 1;
        }
      }
      return { count };
    };

    const sentManyPayloads: Array<Array<Record<string, unknown>>> = [];
    (NotificationService as any).sendMany = async (payloads: Array<Record<string, unknown>>) => {
      sentManyPayloads.push(payloads);
      return { count: payloads.length };
    };

    // Simulate lazy finalize updating in-memory status
    const origUpdateMany = (prisma.assessmentAttempt as any).updateMany;
    const prevTx = (prisma as any).$transaction;
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) => {
      const res = await prevTx(fn);
      const expired = dbAttempts.find((a) => a.id === "att-expired");
      if (expired) expired.status = "COMPLETED";
      return res;
    };
    (prisma.assessmentAttempt as any).updateMany = origUpdateMany;

    const firstPublish = await AssessmentService.publishTemplateScores(
      "user-rec-1",
      "tpl-1",
      { publish: true },
    );
    assert.equal(finalizedAttemptId, "att-expired");
    assert.deepEqual(firstPublish, {
      templateId: "tpl-1",
      published: true,
      updatedCount: 2,
    });
    assert.equal(sentManyPayloads.length, 1);
    assert.deepEqual(
      sentManyPayloads[0]?.map((n) => ({
        userId: n.userId,
        category: n.category,
        title: n.title,
        targetUrl: n.targetUrl,
      })),
      [
        {
          userId: "u-cand-1",
          category: "ASSESSMENT",
          title: "Assessment Marks Published",
          targetUrl: "/candidate/assessments",
        },
        {
          userId: "u-cand-3",
          category: "ASSESSMENT",
          title: "Assessment Marks Published",
          targetUrl: "/candidate/assessments",
        },
      ],
    );

    // Second publish -> 0 updates, 0 duplicate notifications
    const secondPublish = await AssessmentService.publishTemplateScores(
      "user-rec-1",
      "tpl-1",
      { publish: true },
    );
    assert.deepEqual(secondPublish, {
      templateId: "tpl-1",
      published: true,
      updatedCount: 0,
    });
    assert.equal(sentManyPayloads.length, 1);

    // Unpublish -> resets scorePublishedAt to null, sends 0 notifications
    const unpublished = await AssessmentService.publishTemplateScores(
      "user-rec-1",
      "tpl-1",
      { publish: false },
    );
    assert.deepEqual(unpublished, {
      templateId: "tpl-1",
      published: false,
      updatedCount: 3,
    });
    assert.equal(
      dbAttempts.every((a) => !a.isScorePublished && a.scorePublishedAt === null),
      true,
    );
    assert.equal(sentManyPayloads.length, 1);
  });

  it("publishAttemptScore & publishJobScores enforce endsAt guard and notify safely without rolling back on error", async () => {
    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rec-1",
      companyId: "comp-1",
    });

    // Before endsAt -> 400 for both attempt and job
    pinClock("2026-12-20T11:30:00.000Z");
    (prisma.assessmentAttempt as any).findUnique = async () => ({
      id: "att-1",
      applicationId: "app-1",
      status: "COMPLETED",
      isScorePublished: false,
      configSnapshot: { endsAt: "2026-12-20T12:00:00.000Z", questions: [] },
      application: {
        job: {
          companyId: "comp-1",
          title: "Backend Engineer",
          assessment: { endsAt: new Date("2026-12-20T12:00:00.000Z") },
        },
        candidate: { userId: "u-cand-1" },
      },
    });
    await assert.rejects(
      AssessmentService.publishAttemptScore("user-rec-1", "att-1", {
        publish: true,
      }),
      (err: AppError) => err.statusCode === 400,
    );

    (prisma.job as any).findFirst = async () => ({
      id: "job-1",
      title: "Backend Engineer",
      assessment: { endsAt: new Date("2026-12-20T12:00:00.000Z") },
    });
    await assert.rejects(
      AssessmentService.publishJobScores("user-rec-1", "job-1", {
        publish: true,
      }),
      (err: AppError) => err.statusCode === 400,
    );

    // After endsAt -> succeeds even when NotificationService.send throws
    pinClock("2026-12-20T12:10:00.000Z");
    let sendCalls = 0;
    (NotificationService as any).send = async () => {
      sendCalls += 1;
      throw new Error("notification down");
    };
    (prisma.assessmentAttempt as any).update = async () => ({
      id: "att-1",
      totalScore: 15,
      isScorePublished: true,
      scorePublishedAt: new Date("2026-12-20T12:10:00.000Z"),
    });

    const origConsoleError = console.error;
    console.error = () => {};
    try {
      const publishedAttempt = await AssessmentService.publishAttemptScore(
        "user-rec-1",
        "att-1",
        { publish: true },
      );
      assert.equal(publishedAttempt.isScorePublished, true);
      assert.equal(sendCalls, 1);

      // Re-publishing already published attempt does not notify again
      (prisma.assessmentAttempt as any).findUnique = async () => ({
        id: "att-1",
        applicationId: "app-1",
        status: "COMPLETED",
        isScorePublished: true,
        configSnapshot: { endsAt: "2026-12-20T12:00:00.000Z", questions: [] },
        application: {
          job: {
            companyId: "comp-1",
            title: "Backend Engineer",
            assessment: { endsAt: new Date("2026-12-20T12:00:00.000Z") },
          },
          candidate: { userId: "u-cand-1" },
        },
      });
      await AssessmentService.publishAttemptScore("user-rec-1", "att-1", {
        publish: true,
      });
      assert.equal(sendCalls, 1);

      // publishJobScores after endsAt transitions unpublished attempt & survives notification failure
      (prisma.assessmentAttempt as any).findMany = async ({ where }: any) => {
        if (where?.status === "STARTED") return [];
        return [
          {
            id: "att-job-1",
            application: { candidate: { userId: "u-cand-9" } },
          },
        ];
      };
      (prisma.assessmentAttempt as any).updateMany = async () => ({ count: 1 });
      const jobRes = await AssessmentService.publishJobScores(
        "user-rec-1",
        "job-1",
        { publish: true },
      );
      assert.deepEqual(jobRes, {
        jobId: "job-1",
        published: true,
        updatedCount: 1,
      });
      assert.equal(sendCalls, 2);
    } finally {
      console.error = origConsoleError;
    }
  });

  it("getCandidateAttemptResult strictly gates score fields until isScorePublished is true", async () => {
    (prisma.candidateProfile as any).findUnique = async () => ({
      id: "cand-1",
      user: { id: "user-cand-1", isAssessmentBanned: false },
    });

    const baseAttempt = {
      id: "att-1",
      applicationId: "app-1",
      status: "COMPLETED",
      totalScore: 8,
      scorePublishedAt: new Date("2026-12-20T12:15:00.000Z"),
      startedAt: new Date("2026-12-20T11:50:00.000Z"),
      completedAt: new Date("2026-12-20T11:58:00.000Z"),
      configSnapshot: {
        maxPossibleScore: 10,
        endsAt: "2026-12-20T12:00:00.000Z",
        questions: [
          {
            id: "q-1",
            text: "What is TypeScript?",
            timeLimitSecs: 60,
            maxMarks: 10,
            options: [
              { id: "o-1", text: "Typed JS", marks: 10 },
              { id: "o-2", text: "DB", marks: 0 },
            ],
          },
        ],
      },
      application: {
        id: "app-1",
        candidateId: "cand-1",
        status: "UNDER_REVIEW",
        job: { id: "job-1", title: "Frontend Engineer" },
      },
      answers: [
        {
          questionId: "q-1",
          providedAnswer: "o-1",
          score: 8,
          timeTakenSecs: 25,
        },
      ],
    };

    (prisma.assessmentAttempt as any).findUnique = async () => ({
      ...baseAttempt,
      isScorePublished: false,
    });
    const hidden = await AssessmentService.getCandidateAttemptResult(
      "user-cand-1",
      "att-1",
    );
    assert.equal(hidden.isScorePublished, false);
    assert.equal(hidden.totalScore, null);
    assert.equal(hidden.maxPossibleScore, null);
    assert.equal(hidden.scorePublishedAt, null);
    assert.equal(hidden.answers[0]?.score, null);
    assert.equal(hidden.answers[0]?.maxMarks, null);
    assert.equal("marks" in (hidden.answers[0]?.options[0] ?? {}), false);

    (prisma.assessmentAttempt as any).findUnique = async () => ({
      ...baseAttempt,
      isScorePublished: true,
    });
    const revealed = await AssessmentService.getCandidateAttemptResult(
      "user-cand-1",
      "att-1",
    );
    assert.equal(revealed.isScorePublished, true);
    assert.equal(revealed.totalScore, 8);
    assert.equal(revealed.maxPossibleScore, 10);
    assert.ok(revealed.scorePublishedAt);
    assert.equal(revealed.answers[0]?.score, 8);
    assert.equal(revealed.answers[0]?.maxMarks, 10);
    assert.equal(
      (revealed.answers[0]?.options[0] as { marks?: number })?.marks,
      10,
    );
  });
});
