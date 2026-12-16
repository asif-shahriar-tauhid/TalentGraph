import "../../../../test/setup";
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { prisma } from "../../../lib/prisma";
import { AppError } from "../../../utils/AppError";
import { FakeCloudinary } from "../../../../test/fakes";
import { ANSWER_SUBMIT_GRACE_MS } from "../assessment.helpers";
import { AssessmentService } from "../assessment.service";
import {
  PROCTORING_LIMITS,
  computeProctoringCaps,
  computeServerElapsedSecs,
  isAttemptExpiredForLazyFinalize,
  isExamWriteOpen,
} from "../assessment.stateMachine";

const PNG_HEADER = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
const M4A_HEADER = Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x4d, 0x34, 0x41, 0x20]);

const makeFile = (buffer: Buffer, mimetype: string): Express.Multer.File =>
  ({
    fieldname: "snapshot",
    originalname: "test.bin",
    encoding: "7bit",
    mimetype,
    size: buffer.length,
    buffer,
  }) as Express.Multer.File;

describe("Findings 3, 5, 12, 13: Assessment Security, Lifecycle, Concurrency & BVA", () => {
  const origCandidateFind = prisma.candidateProfile.findUnique;
  const origRecruiterFind = prisma.recruiterProfile.findUnique;
  const origApplicationFind = prisma.application.findUnique;
  const origTemplateFindFirst = prisma.assessmentTemplate.findFirst;
  const origAttemptFindUnique = prisma.assessmentAttempt.findUnique;
  const origAttemptUpdate = prisma.assessmentAttempt.update;
  const origSnapshotCount = prisma.assessmentSnapshot.count;
  const origAudioCount = prisma.assessmentAudioSnapshot.count;
  const origTransaction = prisma.$transaction;
  let cloudRestore: (() => void) | null = null;

  afterEach(() => {
    (prisma.candidateProfile as any).findUnique = origCandidateFind;
    (prisma.recruiterProfile as any).findUnique = origRecruiterFind;
    (prisma.application as any).findUnique = origApplicationFind;
    (prisma.assessmentTemplate as any).findFirst = origTemplateFindFirst;
    (prisma.assessmentAttempt as any).findUnique = origAttemptFindUnique;
    (prisma.assessmentAttempt as any).update = origAttemptUpdate;
    (prisma.assessmentSnapshot as any).count = origSnapshotCount;
    (prisma.assessmentAudioSnapshot as any).count = origAudioCount;
    (prisma as any).$transaction = origTransaction;
    if (cloudRestore) {
      cloudRestore();
      cloudRestore = null;
    }
  });

  it("Finding 13: startAssessment blocks closed/archived/expired jobs via isJobOpen (403) and empty templates (400)", async () => {
    (prisma.candidateProfile as any).findUnique = async () => ({
      id: "cand-1",
      user: { id: "u-1", isAssessmentBanned: false },
    });

    const activeStart = new Date(Date.now() - 30_000);
    const activeEnd = new Date(Date.now() + 300_000);

    // 1. Job status is CLOSED -> MUST reject with 403
    (prisma.application as any).findUnique = async () => ({
      id: "app-1",
      candidateId: "cand-1",
      status: "ASSESSMENT_PENDING",
      assessmentAttempt: null,
      job: {
        id: "job-1",
        status: "CLOSED",
        closesAt: null,
        assessment: {
          id: "tpl-1",
          title: "Exam",
          description: "",
          overallDurationSecs: 300,
          startsAt: activeStart,
          endsAt: activeEnd,
          questions: [
            { id: "q1", text: "Q1", timeLimitSecs: 300, points: 10, options: [{ id: "o1", text: "A", marks: 10 }] },
          ],
        },
      },
    });

    await assert.rejects(
      AssessmentService.startAssessment("u-1", "app-1"),
      (e: AppError) => e instanceof AppError && e.statusCode === 403,
    );

    // 2. Job status is ACTIVE but closesAt <= now -> MUST reject with 403
    (prisma.application as any).findUnique = async () => ({
      id: "app-1",
      candidateId: "cand-1",
      status: "ASSESSMENT_PENDING",
      assessmentAttempt: null,
      job: {
        id: "job-1",
        status: "ACTIVE",
        closesAt: new Date(Date.now() - 1000),
        assessment: {
          id: "tpl-1",
          title: "Exam",
          description: "",
          overallDurationSecs: 300,
          startsAt: activeStart,
          endsAt: activeEnd,
          questions: [
            { id: "q1", text: "Q1", timeLimitSecs: 300, points: 10, options: [{ id: "o1", text: "A", marks: 10 }] },
          ],
        },
      },
    });

    await assert.rejects(
      AssessmentService.startAssessment("u-1", "app-1"),
      (e: AppError) => e instanceof AppError && e.statusCode === 403,
    );

    // 3. BVA: empty template (0 questions) -> rejects with 400
    (prisma.application as any).findUnique = async () => ({
      id: "app-1",
      candidateId: "cand-1",
      status: "ASSESSMENT_PENDING",
      assessmentAttempt: null,
      job: {
        id: "job-1",
        status: "ACTIVE",
        closesAt: null,
        assessment: {
          id: "tpl-1",
          title: "Empty",
          description: "",
          overallDurationSecs: 0,
          startsAt: activeStart,
          endsAt: activeEnd,
          questions: [],
        },
      },
    });

    await assert.rejects(
      AssessmentService.startAssessment("u-1", "app-1"),
      (e: AppError) => e instanceof AppError && e.statusCode === 400,
    );
  });

  it("Finding 12a: isAssessmentBanned returns 403 on EVERY attempt write (answer, snapshot, audio, flag, submit, exit)", async () => {
    (prisma.candidateProfile as any).findUnique = async () => ({
      id: "cand-1",
      user: { id: "u-banned", isAssessmentBanned: true },
    });

    const activeAttempt = {
      id: "att-1",
      applicationId: "app-1",
      status: "STARTED",
      startedAt: new Date(Date.now() - 20_000),
      application: { id: "app-1", candidateId: "cand-1", jobId: "job-1", status: "ASSESSMENT_PENDING" },
      configSnapshot: {
        templateId: "tpl-1",
        title: "Exam",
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
      },
    };
    (prisma.assessmentAttempt as any).findUnique = async () => activeAttempt;

    await assert.rejects(
      AssessmentService.submitAnswer("u-banned", "att-1", {
        questionId: "11111111-1111-4111-8111-111111111111",
        selectedOptionId: "o1",
        timeTakenSecs: 5,
      }),
      (e: AppError) => e instanceof AppError && e.statusCode === 403,
    );

    await assert.rejects(
      AssessmentService.uploadCameraSnapshot("u-banned", "att-1", makeFile(PNG_HEADER, "image/png"), 10),
      (e: AppError) => e instanceof AppError && e.statusCode === 403,
    );

    await assert.rejects(
      AssessmentService.uploadAudioSnapshot("u-banned", "att-1", makeFile(M4A_HEADER, "audio/mp4"), 10, 30),
      (e: AppError) => e instanceof AppError && e.statusCode === 403,
    );

    await assert.rejects(
      AssessmentService.reportIntegrityFlag("u-banned", "att-1", {
        type: "TAB_SWITCH",
        description: "Switched tab",
      }),
      (e: AppError) => e instanceof AppError && e.statusCode === 403,
    );

    await assert.rejects(
      AssessmentService.submitAssessment("u-banned", "att-1"),
      (e: AppError) => e instanceof AppError && e.statusCode === 403,
    );

    await assert.rejects(
      AssessmentService.exitAssessment("u-banned", "att-1", { reason: "Left" }),
      (e: AppError) => e instanceof AppError && e.statusCode === 403,
    );
  });

  it("Finding 12b: server computes elapsedSecs on snapshots & answers; client values never override server time", async () => {
    const fakeCloud = new FakeCloudinary();
    cloudRestore = fakeCloud.install().restore;

    (prisma.candidateProfile as any).findUnique = async () => ({
      id: "cand-1",
      user: { id: "u-1", isAssessmentBanned: false },
    });

    // Attempt started 45 seconds ago, client tries to spoof elapsedSecs = 99999 (or 0)
    const startedAt = new Date(Date.now() - 45_000);
    (prisma.assessmentAttempt as any).findUnique = async () => ({
      id: "att-1",
      applicationId: "app-1",
      status: "STARTED",
      startedAt,
      application: { id: "app-1", candidateId: "cand-1", jobId: "job-1", status: "ASSESSMENT_PENDING" },
      configSnapshot: {
        templateId: "tpl-1",
        title: "Exam",
        description: "",
        overallDurationSecs: 300,
        startsAt: startedAt.toISOString(),
        endsAt: new Date(startedAt.getTime() + 300_000).toISOString(),
        maxPossibleScore: 10,
        questions: [],
      },
    });
    (prisma.assessmentSnapshot as any).count = async () => 0;

    let savedSnapElapsed: number | undefined;
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        $queryRaw: async () => [
          {
            id: "att-1",
            status: "STARTED",
            applicationId: "app-1",
            applicationStatus: "ASSESSMENT_PENDING",
            isAssessmentBanned: false,
          },
        ],
        assessmentSnapshot: {
          count: async () => 0,
          create: async ({ data }: any) => {
            savedSnapElapsed = data.elapsedSecs;
            return { id: "snap-1", attemptId: "att-1", elapsedSecs: data.elapsedSecs, timestamp: data.timestamp };
          },
        },
      });

    const snap = await AssessmentService.uploadCameraSnapshot(
      "u-1",
      "att-1",
      makeFile(PNG_HEADER, "image/png"),
      99_999, // spoofed client elapsedSecs
    );

    assert.ok(
      savedSnapElapsed !== undefined && savedSnapElapsed >= 44 && savedSnapElapsed <= 47,
      `Server must compute elapsedSecs (~45s), NOT trust client 99999 (got ${savedSnapElapsed})`,
    );
    assert.equal(snap.elapsedSecs, savedSnapElapsed);
    assert.equal((snap as any).clientElapsedSecs, 99_999);
  });

  it("Finding 3: blocks question edit on updateTemplate once ANY attempt exists (even with 0 answers)", async () => {
    (prisma.recruiterProfile as any).findUnique = async () => ({ id: "rec-1", companyId: "comp-1" });
    (prisma.assessmentTemplate as any).findFirst = async () => ({
      id: "tpl-1",
      companyId: "comp-1",
      title: "Exam",
      description: "",
      overallDurationSecs: 60,
      startsAt: new Date("2026-12-20T10:00:00Z"),
      endsAt: new Date("2026-12-20T10:01:00Z"),
      questions: [{ id: "q1", timeLimitSecs: 60 }],
    });

    let deletedQuestions = false;
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        $queryRaw: async () => [{ id: "tpl-1" }],
        assessmentTemplate: {
          findFirst: async () => ({
            id: "tpl-1",
            companyId: "comp-1",
            title: "Exam",
            description: "",
            overallDurationSecs: 60,
            startsAt: new Date("2026-12-20T10:00:00Z"),
            endsAt: new Date("2026-12-20T10:01:00Z"),
            questions: [{ id: "q1", timeLimitSecs: 60 }],
          }),
          update: async () => ({}),
        },
        assessmentAttempt: { count: async () => 1 }, // Attempt exists, 0 answers!
        assessmentAnswer: { count: async () => 0 },
        question: {
          deleteMany: async () => {
            deletedQuestions = true;
            return { count: 1 };
          },
          createMany: async () => ({ count: 1 }),
        },
      });

    await assert.rejects(
      AssessmentService.updateTemplate("u-rec", "tpl-1", {
        questions: [
          {
            text: "Replaced Q",
            timeLimitSecs: 60,
            options: [
              { text: "A", marks: 5 },
              { text: "B", marks: 0 },
            ],
          },
        ],
      }),
      (e: AppError) => e instanceof AppError && e.statusCode === 409,
    );
    assert.equal(deletedQuestions, false, "Must NOT delete questions when an attempt exists");
  });

  it("Finding 5a: proctoring endpoints enforce deadline (endsAt+graceMs), file size (+1 byte -> 413), and per-attempt cap", async () => {
    (prisma.candidateProfile as any).findUnique = async () => ({
      id: "cand-1",
      user: { id: "u-1", isAssessmentBanned: false },
    });

    // 1. Expired attempt (past endsAt + graceMs) -> snapshot, audio, and flag MUST all reject with 403!
    const expiredEndsAt = new Date(Date.now() - ANSWER_SUBMIT_GRACE_MS - 1000).toISOString();
    (prisma.assessmentAttempt as any).findUnique = async () => ({
      id: "att-exp",
      applicationId: "app-1",
      status: "STARTED",
      startedAt: new Date(Date.now() - 120_000),
      application: { id: "app-1", candidateId: "cand-1", jobId: "job-1", status: "ASSESSMENT_PENDING" },
      configSnapshot: {
        templateId: "tpl-1",
        title: "Exam",
        description: "",
        overallDurationSecs: 60,
        startsAt: new Date(Date.now() - 120_000).toISOString(),
        endsAt: expiredEndsAt,
        maxPossibleScore: 10,
        questions: [],
      },
    });

    await assert.rejects(
      AssessmentService.uploadCameraSnapshot("u-1", "att-exp", makeFile(PNG_HEADER, "image/png")),
      (e: AppError) => e instanceof AppError && e.statusCode === 403,
    );
    await assert.rejects(
      AssessmentService.uploadAudioSnapshot("u-1", "att-exp", makeFile(M4A_HEADER, "audio/mp4")),
      (e: AppError) => e instanceof AppError && e.statusCode === 403,
    );
    await assert.rejects(
      AssessmentService.reportIntegrityFlag("u-1", "att-exp", {
        type: "TAB_SWITCH",
        description: "Late flag after deadline",
      }),
      (e: AppError) => e instanceof AppError && e.statusCode === 403,
    );

    // 2. BVA file size limit + 1 byte -> 413 Payload Too Large (never uploads to Cloudinary)
    const oversizedPng = Buffer.alloc(PROCTORING_LIMITS.MAX_SNAPSHOT_BYTES + 1);
    PNG_HEADER.copy(oversizedPng, 0);
    await assert.rejects(
      AssessmentService.uploadCameraSnapshot("u-1", "att-exp", makeFile(oversizedPng, "image/png")),
      (e: AppError) => e instanceof AppError && e.statusCode === 413,
    );

    const oversizedAudio = Buffer.alloc(PROCTORING_LIMITS.MAX_AUDIO_BYTES + 1);
    M4A_HEADER.copy(oversizedAudio, 0);
    await assert.rejects(
      AssessmentService.uploadAudioSnapshot("u-1", "att-exp", makeFile(oversizedAudio, "audio/mp4")),
      (e: AppError) => e instanceof AppError && e.statusCode === 413,
    );

    // 3. BVA proctoring cap: active attempt already at cap -> rejects with 429
    const activeEndsAt = new Date(Date.now() + 60_000).toISOString();
    (prisma.assessmentAttempt as any).findUnique = async () => ({
      id: "att-cap",
      applicationId: "app-1",
      status: "STARTED",
      startedAt: new Date(Date.now() - 10_000),
      application: { id: "app-1", candidateId: "cand-1", jobId: "job-1", status: "ASSESSMENT_PENDING" },
      configSnapshot: {
        templateId: "tpl-1",
        title: "Short Exam",
        description: "",
        overallDurationSecs: 30, // cap = ceil(30/15) + 3 = 5 snapshots, ceil(30/30) + 2 = 3 audio
        startsAt: new Date(Date.now() - 10_000).toISOString(),
        endsAt: activeEndsAt,
        maxPossibleScore: 10,
        questions: [],
      },
    });
    const caps = computeProctoringCaps(30);
    assert.equal(caps.maxSnapshots, 5);
    assert.equal(caps.maxAudioSnapshots, 3);

    (prisma.assessmentSnapshot as any).count = async () => caps.maxSnapshots;
    await assert.rejects(
      AssessmentService.uploadCameraSnapshot("u-1", "att-cap", makeFile(PNG_HEADER, "image/png")),
      (e: AppError) => e instanceof AppError && e.statusCode === 429,
    );
  });

  it("Finding 5b: pure state-machine deadline BVA at endsAt+graceMs -1ms / exact / +1ms", () => {
    const endsAt = new Date("2026-12-20T10:05:00.000Z");
    const deadlineMs = endsAt.getTime() + ANSWER_SUBMIT_GRACE_MS;

    assert.equal(isExamWriteOpen(endsAt.toISOString(), deadlineMs - 1), true);
    assert.equal(isExamWriteOpen(endsAt.toISOString(), deadlineMs), true);
    assert.equal(isExamWriteOpen(endsAt.toISOString(), deadlineMs + 1), false);

    assert.equal(isAttemptExpiredForLazyFinalize("STARTED", endsAt.toISOString(), deadlineMs - 1), false);
    assert.equal(isAttemptExpiredForLazyFinalize("STARTED", endsAt.toISOString(), deadlineMs), false);
    assert.equal(isAttemptExpiredForLazyFinalize("STARTED", endsAt.toISOString(), deadlineMs + 1), true);
    assert.equal(isAttemptExpiredForLazyFinalize("COMPLETED", endsAt.toISOString(), deadlineMs + 1), false);

    const started = new Date("2026-12-20T10:00:00.000Z");
    assert.equal(computeServerElapsedSecs(started, started.getTime() - 5000), 0);
    assert.equal(computeServerElapsedSecs(started, started.getTime() + 42_900), 42);
  });
});
