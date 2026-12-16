import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import { prisma } from "../../app/lib/prisma";
import { ANSWER_SUBMIT_GRACE_MS } from "../../app/module/assessment/assessment.helpers";
import {
  AssessmentService,
  setAssessmentServiceClock,
} from "../../app/module/assessment/assessment.service";
import {
  PROCTORING_LIMITS,
  computeProctoringCaps,
} from "../../app/module/assessment/assessment.stateMachine";
import { systemClock } from "../../app/shared/clock";
import { AppError } from "../../app/utils/AppError";
import { FakeClock, FakeCloudinary } from "../fakes";
import {
  seedAssessmentTemplate,
  seedCandidate,
  seedJob,
  seedRecruiterWithCompany,
  seedSkill,
  startTestServer,
  type TestServerHandle,
} from "./testHarness";

const PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);
const M4A_BYTES = Buffer.from([
  0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70,
  0x4d, 0x34, 0x41, 0x20, 0x00, 0x00, 0x00, 0x00,
]);

const makeFile = (buffer: Buffer, mimetype: string): Express.Multer.File =>
  ({
    fieldname: "file",
    originalname: "upload.bin",
    encoding: "7bit",
    mimetype,
    size: buffer.length,
    buffer,
  }) as Express.Multer.File;

describe("Assessment Concurrency, Stress, Lazy Finalization & BVA Integration (Postgres)", () => {
  let srv: TestServerHandle;
  let fakeCloud: FakeCloudinary;
  let cloudHandle: { restore: () => void };

  before(async () => {
    srv = await startTestServer();
    fakeCloud = new FakeCloudinary();
    cloudHandle = fakeCloud.install();
  });

  beforeEach(async () => {
    setAssessmentServiceClock(systemClock);
    await srv.resetState();
    fakeCloud.reset();
  });

  after(async () => {
    setAssessmentServiceClock(systemClock);
    cloudHandle?.restore();
    await srv?.close();
  });

  it("STRESS: edit vs start race (200 runs) produces ZERO orphaned question IDs", async () => {
    const { user: recUser, recruiter, company } = await seedRecruiterWithCompany();
    const { user: candUser, profile: candidate } = await seedCandidate();
    const skill = await seedSkill("TypeScript");

    const now = new Date();
    const startsAt = new Date(now.getTime() - 60_000);
    const endsAt = new Date(startsAt.getTime() + 300_000);

    let editWonCount = 0;
    let startWonCount = 0;

    for (let run = 0; run < 200; run += 1) {
      const tpl = await seedAssessmentTemplate({
        companyId: company.id,
        recruiterId: recruiter.id,
        startsAt,
        endsAt,
      });

      const job = await seedJob({
        companyId: company.id,
        recruiterId: recruiter.id,
        skillId: skill.id,
        assessmentId: tpl.id,
      });

      const app = await prisma.application.create({
        data: {
          candidateId: candidate.id,
          jobId: job.id,
          status: "ASSESSMENT_PENDING",
        },
      });

      const [editRes, startRes] = await Promise.allSettled([
        AssessmentService.updateTemplate(recUser.id, tpl.id, {
          questions: [
            {
              text: `Updated Q run ${run}`,
              timeLimitSecs: 300,
              options: [
                { text: "Yes", marks: 10 },
                { text: "No", marks: 0 },
              ],
            },
          ],
        }),
        AssessmentService.startAssessment(candUser.id, app.id),
      ]);

      assert.equal(
        startRes.status,
        "fulfilled",
        `Run ${run}: startAssessment must succeed regardless of race order (err=${startRes.status === "rejected" ? startRes.reason : ""})`,
      );

      if (editRes.status === "fulfilled") {
        editWonCount += 1;
      } else {
        startWonCount += 1;
        assert.equal(
          (editRes.reason as AppError)?.statusCode,
          409,
          `Run ${run}: losing edit must fail cleanly with 409 Conflict`,
        );
      }

      // INVARIANT: every questionId in the created attempt's configSnapshot MUST exist in Question!
      const started = startRes.value;
      const snapshotQIds = started.questions.map((q) => q.id);
      assert.ok(snapshotQIds.length > 0);
      const existingQuestions = await prisma.question.findMany({
        where: { id: { in: snapshotQIds } },
        select: { id: true },
      });
      assert.equal(
        existingQuestions.length,
        snapshotQIds.length,
        `Run ${run}: ORPHANED question IDs detected in attempt ${started.attemptId}!`,
      );
    }

    assert.equal(editWonCount + startWonCount, 200);
  });

  it("STRESS: 50 parallel submits produce 1 success (exact score), 49 x 409; also tests 0 answers and all answers", async () => {
    const { recruiter, company } = await seedRecruiterWithCompany();
    const { user: candUser, profile: candidate } = await seedCandidate();
    const skill = await seedSkill("Node.js");

    const startsAt = new Date(Date.now() - 60_000);
    const tpl = await prisma.assessmentTemplate.create({
      data: {
        companyId: company.id,
        createdById: recruiter.id,
        title: "2-Q Scoring Exam",
        description: "Test",
        overallDurationSecs: 300,
        startsAt,
        endsAt: new Date(startsAt.getTime() + 300_000),
        questions: {
          create: [
            {
              text: "Q1",
              type: "MULTIPLE_CHOICE",
              options: [
                { id: "q1_a", text: "Right", marks: 6 },
                { id: "q1_b", text: "Wrong", marks: 0 },
              ],
              correctAnswer: "q1_a",
              points: 6,
              timeLimitSecs: 150,
            },
            {
              text: "Q2",
              type: "MULTIPLE_CHOICE",
              options: [
                { id: "q2_a", text: "Right", marks: 4 },
                { id: "q2_b", text: "Wrong", marks: 0 },
              ],
              correctAnswer: "q2_a",
              points: 4,
              timeLimitSecs: 150,
            },
          ],
        },
      },
      include: { questions: true },
    });

    const job1 = await seedJob({ companyId: company.id, recruiterId: recruiter.id, skillId: skill.id, assessmentId: tpl.id });
    const app1 = await prisma.application.create({
      data: { candidateId: candidate.id, jobId: job1.id, status: "ASSESSMENT_PENDING" },
    });

    // 1. All answers answered -> 50 parallel submits -> 1 x 200 (score 10) + 49 x 409
    const started1 = await AssessmentService.startAssessment(candUser.id, app1.id);
    for (const q of started1.questions) {
      await AssessmentService.submitAnswer(candUser.id, started1.attemptId, {
        questionId: q.id,
        selectedOptionId: q.options[0]!.id,
        timeTakenSecs: 12,
      });
    }

    const results = await Promise.allSettled(
      Array.from({ length: 50 }, () =>
        AssessmentService.submitAssessment(candUser.id, started1.attemptId),
      ),
    );

    const ok = results.filter((r) => r.status === "fulfilled");
    const conflicts = results.filter(
      (r) => r.status === "rejected" && (r.reason as AppError)?.statusCode === 409,
    );
    assert.equal(ok.length, 1, `Expected 1 winning submit, got ${ok.length}`);
    assert.equal(conflicts.length, 49, `Expected 49 x 409 conflicts, got ${conflicts.length}`);

    const persisted1 = await prisma.assessmentAttempt.findUnique({ where: { id: started1.attemptId } });
    assert.equal(persisted1?.status, "COMPLETED");
    assert.equal(persisted1?.totalScore, 10);

    // 2. BVA: 0 answers -> submit succeeds with totalScore === 0
    const job2 = await seedJob({ companyId: company.id, recruiterId: recruiter.id, skillId: skill.id, assessmentId: tpl.id });
    const app2 = await prisma.application.create({
      data: { candidateId: candidate.id, jobId: job2.id, status: "ASSESSMENT_PENDING" },
    });
    const started2 = await AssessmentService.startAssessment(candUser.id, app2.id);
    const zeroSubmit = await AssessmentService.submitAssessment(candUser.id, started2.attemptId);
    assert.equal(zeroSubmit.answeredCount, 0);
    const persisted2 = await prisma.assessmentAttempt.findUnique({ where: { id: started2.attemptId } });
    assert.equal(persisted2?.totalScore, 0);
  });

  it("STRESS & BVA: proctoring upload cap (cap-1, cap, cap+1), file size limit/+1 byte, and 20-upload flood", async () => {
    const { recruiter, company } = await seedRecruiterWithCompany();
    const { user: candUser, profile: candidate } = await seedCandidate();
    const skill = await seedSkill("SQL");

    // overallDurationSecs = 30 -> maxSnapshots = ceil(30/15)+3 = 5, maxAudioSnapshots = ceil(30/30)+2 = 3
    const startsAt = new Date(Date.now() - 5_000);
    const tpl = await prisma.assessmentTemplate.create({
      data: {
        companyId: company.id,
        createdById: recruiter.id,
        title: "30s Proctoring Cap Exam",
        description: "Cap BVA",
        overallDurationSecs: 30,
        startsAt,
        endsAt: new Date(startsAt.getTime() + 30_000),
        questions: {
          create: [
            {
              text: "Q1",
              type: "MULTIPLE_CHOICE",
              options: [{ id: "o1", text: "A", marks: 5 }, { id: "o2", text: "B", marks: 0 }],
              correctAnswer: "o1",
              points: 5,
              timeLimitSecs: 30,
            },
          ],
        },
      },
    });
    const caps = computeProctoringCaps(30);
    assert.equal(caps.maxSnapshots, 5);
    assert.equal(caps.maxAudioSnapshots, 3);

    // 1. Sequential BVA: cap-1 (4th), cap (5th) succeed; cap+1 (6th) -> 429; exact limit vs +1 byte -> 413
    const job1 = await seedJob({ companyId: company.id, recruiterId: recruiter.id, skillId: skill.id, assessmentId: tpl.id });
    const app1 = await prisma.application.create({
      data: { candidateId: candidate.id, jobId: job1.id, status: "ASSESSMENT_PENDING" },
    });
    const started1 = await AssessmentService.startAssessment(candUser.id, app1.id);

    // Exact MAX_SNAPSHOT_BYTES (5 MB) succeeds; +1 byte fails with 413
    const exactLimitPng = Buffer.alloc(PROCTORING_LIMITS.MAX_SNAPSHOT_BYTES);
    PNG_BYTES.copy(exactLimitPng, 0);
    const overLimitPng = Buffer.alloc(PROCTORING_LIMITS.MAX_SNAPSHOT_BYTES + 1);
    PNG_BYTES.copy(overLimitPng, 0);

    await assert.rejects(
      AssessmentService.uploadCameraSnapshot(candUser.id, started1.attemptId, makeFile(overLimitPng, "image/png")),
      (e: AppError) => e.statusCode === 413,
    );

    // Upload 1..cap-1 (4), then cap (5th with exact 5 MB)
    for (let i = 1; i <= caps.maxSnapshots - 1; i += 1) {
      await AssessmentService.uploadCameraSnapshot(candUser.id, started1.attemptId, makeFile(PNG_BYTES, "image/png"), i);
    }
    await AssessmentService.uploadCameraSnapshot(candUser.id, started1.attemptId, makeFile(exactLimitPng, "image/png"), 5);

    // cap + 1 -> 429
    await assert.rejects(
      AssessmentService.uploadCameraSnapshot(candUser.id, started1.attemptId, makeFile(PNG_BYTES, "image/png"), 6),
      (e: AppError) => e.statusCode === 429,
    );

    // Audio BVA: cap-1 (2), cap (3) succeed; cap+1 (4th) -> 429
    for (let i = 1; i <= caps.maxAudioSnapshots; i += 1) {
      await AssessmentService.uploadAudioSnapshot(candUser.id, started1.attemptId, makeFile(M4A_BYTES, "audio/mp4"), i, 15);
    }
    await assert.rejects(
      AssessmentService.uploadAudioSnapshot(candUser.id, started1.attemptId, makeFile(M4A_BYTES, "audio/mp4"), 4, 15),
      (e: AppError) => e.statusCode === 429,
    );

    // 2. STRESS: 20 parallel snapshot uploads on fresh attempt NEVER exceed cap (5)
    const job2 = await seedJob({ companyId: company.id, recruiterId: recruiter.id, skillId: skill.id, assessmentId: tpl.id });
    const app2 = await prisma.application.create({
      data: { candidateId: candidate.id, jobId: job2.id, status: "ASSESSMENT_PENDING" },
    });
    const started2 = await AssessmentService.startAssessment(candUser.id, app2.id);

    const floodResults = await Promise.allSettled(
      Array.from({ length: 20 }, (_, i) =>
        AssessmentService.uploadCameraSnapshot(candUser.id, started2.attemptId, makeFile(PNG_BYTES, "image/png"), i),
      ),
    );
    const floodOk = floodResults.filter((r) => r.status === "fulfilled");
    const floodRejected = floodResults.filter(
      (r) => r.status === "rejected" && (r.reason as AppError)?.statusCode === 429,
    );
    const dbSnapCount = await prisma.assessmentSnapshot.count({ where: { attemptId: started2.attemptId } });

    assert.equal(floodOk.length, caps.maxSnapshots);
    assert.equal(floodRejected.length, 20 - caps.maxSnapshots);
    assert.equal(dbSnapCount, caps.maxSnapshots, "Upload flood must NEVER exceed per-attempt cap in Postgres");
  });

  it("BVA & Lazy Finalization: endsAt+graceMs -1ms/exact/+1ms and lazy finalization on read, review, and publish", async () => {
    const { user: recUser, recruiter, company } = await seedRecruiterWithCompany();
    const { user: candUser, profile: candidate } = await seedCandidate();
    const skill = await seedSkill("Docker");

    const tStart = new Date("2026-12-20T10:00:00.000Z");
    const clock = new FakeClock(new Date("2026-12-20T10:00:10.000Z"));
    setAssessmentServiceClock(clock);

    const tpl = await prisma.assessmentTemplate.create({
      data: {
        companyId: company.id,
        createdById: recruiter.id,
        title: "Deadline BVA Exam",
        description: "Timed",
        overallDurationSecs: 120,
        startsAt: tStart,
        endsAt: new Date(tStart.getTime() + 120_000), // 10:02:00.000Z
        questions: {
          create: [
            {
              text: "Q1",
              type: "MULTIPLE_CHOICE",
              options: [{ id: "o1", text: "A", marks: 5 }, { id: "o2", text: "B", marks: 0 }],
              correctAnswer: "o1",
              points: 5,
              timeLimitSecs: 40,
            },
            {
              text: "Q2",
              type: "MULTIPLE_CHOICE",
              options: [{ id: "o1", text: "A", marks: 5 }, { id: "o2", text: "B", marks: 0 }],
              correctAnswer: "o1",
              points: 5,
              timeLimitSecs: 40,
            },
            {
              text: "Q3",
              type: "MULTIPLE_CHOICE",
              options: [{ id: "o1", text: "A", marks: 5 }, { id: "o2", text: "B", marks: 0 }],
              correctAnswer: "o1",
              points: 5,
              timeLimitSecs: 40,
            },
          ],
        },
      },
    });

    const job = await seedJob({ companyId: company.id, recruiterId: recruiter.id, skillId: skill.id, assessmentId: tpl.id });
    const app = await prisma.application.create({
      data: { candidateId: candidate.id, jobId: job.id, status: "ASSESSMENT_PENDING" },
    });
    const started = await AssessmentService.startAssessment(candUser.id, app.id);
    const deadlineMs = tStart.getTime() + 120_000 + ANSWER_SUBMIT_GRACE_MS;

    // 1. endsAt + graceMs - 1ms -> ACCEPTED
    clock.set(new Date(deadlineMs - 1));
    await AssessmentService.submitAnswer(candUser.id, started.attemptId, {
      questionId: started.questions[0]!.id,
      selectedOptionId: started.questions[0]!.options[0]!.id,
      timeTakenSecs: 999,
    });

    // 2. exact endsAt + graceMs -> ACCEPTED
    clock.set(new Date(deadlineMs));
    await AssessmentService.submitAnswer(candUser.id, started.attemptId, {
      questionId: started.questions[1]!.id,
      selectedOptionId: started.questions[1]!.options[0]!.id,
      timeTakenSecs: 999,
    });

    // 3. endsAt + graceMs + 1ms -> REJECTED (403)
    clock.set(new Date(deadlineMs + 1));
    await assert.rejects(
      AssessmentService.submitAnswer(candUser.id, started.attemptId, {
        questionId: started.questions[2]!.id,
        selectedOptionId: started.questions[2]!.options[0]!.id,
        timeTakenSecs: 10,
      }),
      (e: AppError) => e.statusCode === 403,
    );

    // 4. Candidate never clicked submit: lazy finalization on candidate read transitions STARTED -> COMPLETED
    const readRes = await AssessmentService.getCandidateAttemptResult(candUser.id, started.attemptId);
    assert.equal(readRes.status, "COMPLETED");
    assert.equal(readRes.applicationStatus, "UNDER_REVIEW");

    // 5. Second unsubmitted expired attempt -> lazy finalization works on recruiter review & publish too!
    const { user: candUser2, profile: candidate2 } = await seedCandidate();
    clock.set(new Date("2026-12-20T10:00:15.000Z"));
    const app2 = await prisma.application.create({
      data: { candidateId: candidate2.id, jobId: job.id, status: "ASSESSMENT_PENDING" },
    });
    const started2 = await AssessmentService.startAssessment(candUser2.id, app2.id);
    await AssessmentService.submitAnswer(candUser2.id, started2.attemptId, {
      questionId: started2.questions[0]!.id,
      selectedOptionId: started2.questions[0]!.options[0]!.id,
      timeTakenSecs: 5,
    });

    clock.set(new Date(deadlineMs + 5000));
    const reviewed = await AssessmentService.reviewAttemptIntegrity(recUser.id, started2.attemptId, {
      reviewVerdict: "NO_VIOLATION",
      reviewReason: "Clean expired attempt",
    });
    assert.equal(reviewed.status, "REVIEWED");

    const published = await AssessmentService.publishAttemptScore(recUser.id, started2.attemptId, {
      publish: true,
    });
    assert.equal(published.isScorePublished, true);
    assert.equal(published.totalScore, 5);
  });
});
