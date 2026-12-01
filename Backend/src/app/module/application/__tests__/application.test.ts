import "../../../../test/setup";
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { prisma } from "../../../lib/prisma";
import { AppError } from "../../../utils/AppError";
import { computeDeterministicMatch } from "../application.helpers";
import { ApplicationService } from "../application.service";
import { ApplicationValidation } from "../application.validation";

describe("ApplicationValidation", () => {
  it("validates UUID jobId and pipeline status enum", () => {
    assert.equal(
      ApplicationValidation.createApplicationZodSchema.safeParse({
        jobId: "11111111-1111-4111-8111-111111111111",
      }).success,
      true,
    );
    assert.equal(
      ApplicationValidation.createApplicationZodSchema.safeParse({
        jobId: "not-a-uuid",
      }).success,
      false,
    );
    assert.equal(
      ApplicationValidation.updateApplicationStatusZodSchema.safeParse({
        status: "SHORTLISTED",
      }).success,
      true,
    );
    assert.equal(
      ApplicationValidation.updateApplicationStatusZodSchema.safeParse({
        status: "APPLIED",
      }).success,
      false,
    );
  });
});

describe("computeDeterministicMatch", () => {
  const reqs = [
    {
      skillId: "s1",
      weight: 3,
      minThreshold: 70,
      isPreferred: false,
      skill: { id: "s1", name: "TypeScript", category: "Language" },
    },
    {
      skillId: "s2",
      weight: 1,
      minThreshold: 60,
      isPreferred: true,
      skill: { id: "s2", name: "Docker", category: "DevOps" },
    },
  ];

  it("ignores CandidateSkill with 0 Evidence rows (Business Rule #1)", () => {
    const res = computeDeterministicMatch(reqs, [
      { skillId: "s1", overallScore: 95, evidence: [] },
    ]);
    assert.equal(res.matchScore, 0);
    assert.equal(res.perSkillBreakdown[0]?.status, "UNVERIFIED");
    assert.equal(res.perSkillBreakdown[0]?.candidateScore, 0);
  });

  it("gives full proportional credit above threshold and 0.5x penalty below required threshold", () => {
    // s1: normalized 75%, score 80 (>= 70) => 0.8 * 75 = 60
    // s2: normalized 25%, score 40 (preferred, no penalty) => 0.4 * 25 = 10 -> total 70
    const passing = computeDeterministicMatch(reqs, [
      { skillId: "s1", overallScore: 80, evidence: [{ type: "GITHUB_REPO" }] },
      { skillId: "s2", overallScore: 40, evidence: [{ type: "CV_PARSED" }] },
    ]);
    assert.equal(passing.matchScore, 70);
    assert.equal(passing.perSkillBreakdown[0]?.metThreshold, true);
    assert.equal(passing.perSkillBreakdown[0]?.status, "VERIFIED");

    // s1: normalized 75%, score 60 (< 70 required!) => 0.6 * 75 * 0.5 = 22.5
    const below = computeDeterministicMatch(reqs, [
      { skillId: "s1", overallScore: 60, evidence: [{ type: "CV_PARSED" }] },
    ]);
    assert.equal(below.matchScore, 22.5);
    assert.equal(below.perSkillBreakdown[0]?.metThreshold, false);
    assert.equal(below.perSkillBreakdown[0]?.status, "BELOW_THRESHOLD");
  });

  it("scores 200 applicants deterministically well under 2 seconds", () => {
    const start = performance.now();
    const scores: number[] = [];
    for (let i = 0; i < 200; i += 1) {
      const res = computeDeterministicMatch(reqs, [
        {
          skillId: "s1",
          overallScore: 50 + (i % 50),
          evidence: [{ type: "GITHUB_REPO" }],
        },
        {
          skillId: "s2",
          overallScore: 30 + (i % 70),
          evidence: [{ type: "CV_PARSED" }],
        },
      ]);
      scores.push(res.matchScore);
    }
    const elapsedMs = performance.now() - start;
    assert.equal(scores.length, 200);
    assert.ok(elapsedMs < 2000, `Expected < 2000ms, got ${elapsedMs}ms`);
  });
});

describe("ApplicationService", () => {
  const origUserFind = prisma.user.findUnique;
  const origProfileFind = prisma.candidateProfile.findUnique;
  const origJobFindFirst = prisma.job.findFirst;
  const origAppFindUnique = prisma.application.findUnique;
  const origAppCreate = prisma.application.create;
  const origAppFindFirst = prisma.application.findFirst;
  const origAppUpdate = prisma.application.update;
  const origRecruiterFind = prisma.recruiterProfile.findUnique;
  const origNotifCreate = prisma.notification.create;
  const origNotifCreateMany = prisma.notification.createMany;

  afterEach(() => {
    (prisma.user as any).findUnique = origUserFind;
    (prisma.candidateProfile as any).findUnique = origProfileFind;
    (prisma.job as any).findFirst = origJobFindFirst;
    (prisma.application as any).findUnique = origAppFindUnique;
    (prisma.application as any).create = origAppCreate;
    (prisma.application as any).findFirst = origAppFindFirst;
    (prisma.application as any).update = origAppUpdate;
    (prisma.recruiterProfile as any).findUnique = origRecruiterFind;
    (prisma.notification as any).create = origNotifCreate;
    (prisma.notification as any).createMany = origNotifCreateMany;
  });

  it("rejects duplicate application (409) and missing CV (400)", async () => {
    (prisma.user as any).findUnique = async () => ({
      id: "u1",
      name: "Ayesha",
      isDeleted: false,
    });
    (prisma.candidateProfile as any).findUnique = async () => ({
      id: "cp1",
      name: "Ayesha",
      cvUrl: "",
      skills: [],
    });
    (prisma.job as any).findFirst = async () => ({
      id: "job-1",
      title: "Backend Eng",
      assessmentId: null,
      company: { id: "c1", name: "Acme", logoUrl: "" },
      recruiter: { userId: "rec-1" },
      requirements: [],
    });

    (prisma.application as any).findUnique = async () => ({ id: "existing-app" });
    await assert.rejects(
      ApplicationService.applyToJob("u1", { jobId: "job-1" }),
      (e: AppError) => e.statusCode === 409,
    );

    (prisma.application as any).findUnique = async () => null;
    await assert.rejects(
      ApplicationService.applyToJob("u1", { jobId: "job-1" }),
      (e: AppError) => e.statusCode === 400,
    );
  });

  it("rejects spoofed CV magic bytes on multipart apply (400)", async () => {
    (prisma.user as any).findUnique = async () => ({
      id: "u1",
      name: "Ayesha",
      isDeleted: false,
    });
    (prisma.candidateProfile as any).findUnique = async () => ({
      id: "cp1",
      name: "Ayesha",
      cvUrl: "https://cdn.example.com/cv.pdf",
      skills: [],
    });
    (prisma.job as any).findFirst = async () => ({
      id: "job-1",
      title: "Backend Eng",
      assessmentId: null,
      company: { id: "c1", name: "Acme", logoUrl: "" },
      recruiter: { userId: "rec-1" },
      requirements: [],
    });
    (prisma.application as any).findUnique = async () => null;

    const fakePdf = {
      originalname: "spoof.pdf",
      mimetype: "application/pdf",
      buffer: Buffer.from("<html>fake</html>"),
    } as Express.Multer.File;

    await assert.rejects(
      ApplicationService.applyToJob("u1", { jobId: "job-1" }, fakePdf),
      (e: AppError) => e.statusCode === 400,
    );
  });

  it("snapshots saved CV, computes score, sets ASSESSMENT_PENDING when assessment attached, and notifies", async () => {
    let createdPayload: any;
    let notificationsSent: any[] = [];

    (prisma.user as any).findUnique = async () => ({
      id: "u1",
      name: "Ayesha",
      isDeleted: false,
    });
    (prisma.candidateProfile as any).findUnique = async () => ({
      id: "cp1",
      name: "Ayesha",
      cvUrl: "https://cdn.example.com/saved-cv.pdf",
      skills: [
        {
          skillId: "s1",
          overallScore: 88,
          evidence: [{ type: "GITHUB_REPO" }],
        },
      ],
    });
    (prisma.job as any).findFirst = async () => ({
      id: "job-1",
      title: "Backend Eng",
      assessmentId: "assess-1",
      company: { id: "c1", name: "Acme", logoUrl: "" },
      recruiter: { userId: "rec-1" },
      requirements: [
        {
          skillId: "s1",
          weight: 100,
          minThreshold: 70,
          isPreferred: false,
          skill: { id: "s1", name: "TypeScript", category: "Language" },
        },
      ],
    });
    (prisma.application as any).findUnique = async () => null;
    (prisma.application as any).create = async ({ data }: any) => {
      createdPayload = data;
      return { id: "app-1", ...data };
    };
    (prisma.notification as any).createMany = async ({ data }: any) => {
      notificationsSent = data;
      return { count: data.length };
    };

    const app = await ApplicationService.applyToJob("u1", { jobId: "job-1" });
    assert.equal(app.id, "app-1");
    assert.equal(createdPayload.status, "ASSESSMENT_PENDING");
    assert.equal(createdPayload.cvSnapshotUrl, "https://cdn.example.com/saved-cv.pdf");
    assert.equal(createdPayload.matchScore, 88);
    assert.equal(notificationsSent.length, 2);
  });

  it("enforces company isolation and notifies candidate on status update", async () => {
    let notifiedUserId = "";

    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rp1",
      companyId: "c1",
    });

    (prisma.application as any).findFirst = async () => null;
    await assert.rejects(
      ApplicationService.updateApplicationStatus("rec-1", "other-app", {
        status: "SHORTLISTED",
      }),
      (e: AppError) => e.statusCode === 404,
    );

    (prisma.application as any).findFirst = async () => ({
      id: "app-1",
      job: { title: "Backend Eng", company: { name: "Acme" } },
      candidate: { userId: "cand-1" },
    });
    (prisma.application as any).update = async ({ data }: any) => ({
      id: "app-1",
      status: data.status,
    });
    (prisma.notification as any).create = async ({ data }: any) => {
      notifiedUserId = data.userId;
      return { id: "n1", ...data };
    };

    const updated = await ApplicationService.updateApplicationStatus(
      "rec-1",
      "app-1",
      { status: "SHORTLISTED" },
    );
    assert.equal(updated.status, "SHORTLISTED");
    assert.equal(notifiedUserId, "cand-1");
  });
});
