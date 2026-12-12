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
import { AssessmentService } from "../assessment.service";
import { AssessmentValidation } from "../assessment.validation";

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

    (prisma.assessmentTemplate as any).findFirst = async () => ({
      id: "tpl-legacy",
      companyId: "comp-1",
      title: "Legacy",
      description: "",
      overallDurationSecs: 300,
      startsAt: null,
      endsAt: null,
      questions: [{ id: "q1", timeLimitSecs: 60 }],
    });
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        assessmentAnswer: { count: async () => 0 },
        question: { deleteMany: async () => ({}), createMany: async () => ({}) },
        assessmentTemplate: { update: async ({ data }: any) => data },
      });

    await assert.rejects(
      AssessmentService.updateTemplate("user-rec-1", "tpl-legacy", {
        title: "Legacy Updated",
      }),
      (err: AppError) => err.statusCode === 400,
    );

    let updatedData: any;
    (prisma.assessmentTemplate as any).findFirst = async () => ({
      id: "tpl-1",
      companyId: "comp-1",
      title: "Strict",
      description: "",
      overallDurationSecs: 90,
      startsAt: new Date("2026-12-20T10:00:00.000Z"),
      endsAt: new Date("2026-12-20T10:01:30.000Z"),
      questions: [{ id: "q1", timeLimitSecs: 90 }],
    });
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        assessmentAnswer: { count: async () => 0 },
        question: { deleteMany: async () => ({}), createMany: async () => ({}) },
        assessmentTemplate: {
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

  it("listCompanyTemplates exposes startsAt and endsAt", async () => {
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
        _count: { jobs: 1, questions: 1 },
      },
    ];

    const list = await AssessmentService.listCompanyTemplates("user-rec-1");
    assert.equal(list.length, 1);
    assert.equal(list[0]?.startsAt?.toISOString(), startsAt.toISOString());
    assert.equal(list[0]?.endsAt?.toISOString(), endsAt.toISOString());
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
      assessmentAttempts: [],
      job: {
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
        application: { update: async () => ({}) },
        assessmentAttempt: {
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
        application: { update: async () => ({}) },
      });

    const submitted = await AssessmentService.submitAssessment("user-cand-1", "att-1");
    assert.equal(submitted.status, "COMPLETED");
    assert.equal(submitted.applicationStatus, "UNDER_REVIEW");
  });
});
