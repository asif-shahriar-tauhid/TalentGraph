import "../../../../test/setup";
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { LlmAdapter } from "../../../lib/llmAdapter";
import { prisma } from "../../../lib/prisma";
import { AppError } from "../../../utils/AppError";
import {
  POOL_RELATIVE_MIN_FLOOR,
  buildComparisonCacheContext,
  computeDeterministicMatch,
  computePoolRelativeRanking,
  orientVerdictForCaller,
  sanitizeVerdictPermalinks,
} from "../application.helpers";
import type { ICandidateComparisonVerdict } from "../application.interface";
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

  it("validates compareCandidatesZodSchema distinct UUID pair", () => {
    const uuidA = "11111111-1111-4111-8111-111111111111";
    const uuidB = "22222222-2222-4222-8222-222222222222";

    assert.equal(
      ApplicationValidation.compareCandidatesZodSchema.safeParse({
        candidateAId: uuidA,
        candidateBId: uuidB,
      }).success,
      true,
    );

    const samePair = ApplicationValidation.compareCandidatesZodSchema.safeParse({
      candidateAId: uuidA,
      candidateBId: uuidA,
    });
    assert.equal(samePair.success, false);

    assert.equal(
      ApplicationValidation.compareCandidatesZodSchema.safeParse({
        candidateAId: "bad-id",
        candidateBId: uuidB,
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

describe("computePoolRelativeRanking", () => {
  const reqs = [
    {
      skillId: "s1",
      weight: 40,
      minThreshold: 70,
      isPreferred: false,
      skill: { id: "s1", name: "TypeScript", category: "Language" },
    },
    {
      skillId: "s2",
      weight: 60,
      minThreshold: 70,
      isPreferred: false,
      skill: { id: "s2", name: "Node.js", category: "Backend" },
    },
  ];

  it("caps weak pool denominator at POOL_RELATIVE_MIN_FLOOR (60.0) so weak leaders cannot earn full weight", () => {
    assert.equal(POOL_RELATIVE_MIN_FLOOR, 60.0);

    const ranked = computePoolRelativeRanking(reqs, [
      {
        applicationId: "a1",
        candidateId: "c1",
        createdAt: new Date("2026-01-01T00:00:00Z"),
        skills: [
          { skillId: "s1", overallScore: 20, evidence: [{ type: "GITHUB_REPO" }] },
        ],
      },
      {
        applicationId: "a2",
        candidateId: "c2",
        createdAt: new Date("2026-01-02T00:00:00Z"),
        skills: [
          { skillId: "s1", overallScore: 10, evidence: [{ type: "CV_PARSED" }] },
        ],
      },
    ]);

    assert.equal(ranked[0]?.applicationId, "a1");
    assert.equal(ranked[0]?.weightedScore, 6.67);
    const s1 = ranked[0]!.perSkillBreakdown.find((b) => b.skillId === "s1")!;
    assert.equal(s1.poolMax, 20);
    assert.equal(s1.denominator, 60);
    assert.equal(s1.verifiedPoolCount, 2);
    assert.equal(s1.weightedContribution, 6.67);
    assert.equal(ranked[1]?.weightedScore, 3.33);
  });

  it("prevents single weak applicant (N=1, raw 15/100) from receiving 100.0", () => {
    const singleSkillReqs = [
      {
        skillId: "s1",
        weight: 100,
        minThreshold: 50,
        isPreferred: false,
        skill: { id: "s1", name: "TypeScript", category: "Language" },
      },
    ];

    const ranked = computePoolRelativeRanking(singleSkillReqs, [
      {
        applicationId: "a1",
        candidateId: "c1",
        createdAt: new Date("2026-01-01T00:00:00Z"),
        skills: [
          { skillId: "s1", overallScore: 15, evidence: [{ type: "CV_PARSED" }] },
        ],
      },
    ]);

    assert.equal(ranked[0]?.weightedScore, 12.5);
    assert.equal(ranked[0]?.perSkillBreakdown[0]?.poolMax, 15);
    assert.equal(ranked[0]?.perSkillBreakdown[0]?.denominator, 60);
  });

  it("awards full normalized weight to the pool leader when M_k >= 60", () => {
    const singleSkillReqs = [
      {
        skillId: "s1",
        weight: 100,
        minThreshold: 70,
        isPreferred: false,
        skill: { id: "s1", name: "TypeScript", category: "Language" },
      },
    ];

    const ranked = computePoolRelativeRanking(singleSkillReqs, [
      {
        applicationId: "a1",
        candidateId: "c1",
        createdAt: new Date("2026-01-01T00:00:00Z"),
        skills: [
          { skillId: "s1", overallScore: 90, evidence: [{ type: "GITHUB_REPO" }] },
        ],
      },
      {
        applicationId: "a2",
        candidateId: "c2",
        createdAt: new Date("2026-01-02T00:00:00Z"),
        skills: [
          { skillId: "s1", overallScore: 45, evidence: [{ type: "GITHUB_REPO" }] },
        ],
      },
    ]);

    assert.equal(ranked[0]?.applicationId, "a1");
    assert.equal(ranked[0]?.weightedScore, 100);
    assert.equal(ranked[0]?.perSkillBreakdown[0]?.poolMax, 90);
    assert.equal(ranked[0]?.perSkillBreakdown[0]?.denominator, 90);
    assert.equal(ranked[1]?.weightedScore, 25);
  });

  it("handles zero pool (M_k = 0) safely without NaN or division by zero", () => {
    const ranked = computePoolRelativeRanking(reqs, [
      {
        applicationId: "a1",
        candidateId: "c1",
        createdAt: new Date("2026-01-02T00:00:00Z"),
        skills: [{ skillId: "s1", overallScore: 90, evidence: [] }],
      },
      {
        applicationId: "a2",
        candidateId: "c2",
        createdAt: new Date("2026-01-01T00:00:00Z"),
        skills: [],
      },
    ]);

    assert.equal(ranked[0]?.applicationId, "a2");
    assert.equal(ranked[0]?.weightedScore, 0);
    assert.equal(ranked[1]?.weightedScore, 0);
    assert.equal(Number.isNaN(ranked[0]!.weightedScore), false);
    assert.equal(ranked[0]?.perSkillBreakdown[0]?.poolMax, 0);
    assert.equal(ranked[0]?.perSkillBreakdown[0]?.denominator, 60);
    assert.equal(ranked[0]?.perSkillBreakdown[0]?.verifiedPoolCount, 0);
  });

  it("supports sorting by a specific skillId vs overall weightedScore", () => {
    const applicants = [
      {
        applicationId: "a-overall",
        candidateId: "c1",
        createdAt: new Date("2026-01-01T00:00:00Z"),
        skills: [
          { skillId: "s1", overallScore: 40, evidence: [{ type: "GITHUB_REPO" as const }] },
          { skillId: "s2", overallScore: 90, evidence: [{ type: "GITHUB_REPO" as const }] },
        ],
      },
      {
        applicationId: "a-s1-specialist",
        candidateId: "c2",
        createdAt: new Date("2026-01-02T00:00:00Z"),
        skills: [
          { skillId: "s1", overallScore: 80, evidence: [{ type: "GITHUB_REPO" as const }] },
          { skillId: "s2", overallScore: 20, evidence: [{ type: "GITHUB_REPO" as const }] },
        ],
      },
    ];

    const byOverall = computePoolRelativeRanking(reqs, applicants, "overall");
    assert.equal(byOverall[0]?.applicationId, "a-overall");
    assert.equal(byOverall[1]?.applicationId, "a-s1-specialist");

    const bySkillS1 = computePoolRelativeRanking(reqs, applicants, "s1");
    assert.equal(bySkillS1[0]?.applicationId, "a-s1-specialist");
    assert.equal(bySkillS1[1]?.applicationId, "a-overall");
  });
});

describe("ApplicationService", () => {
  const origUserFind = prisma.user.findUnique;
  const origProfileFind = prisma.candidateProfile.findUnique;
  const origJobFindFirst = prisma.job.findFirst;
  const origAppFindUnique = prisma.application.findUnique;
  const origAppCreate = prisma.application.create;
  const origAppFindFirst = prisma.application.findFirst;
  const origAppFindMany = prisma.application.findMany;
  const origAppUpdate = prisma.application.update;
  const origAssessmentAttemptFindMany = prisma.assessmentAttempt.findMany;
  const origRecruiterFind = prisma.recruiterProfile.findUnique;
  const origNotifCreate = prisma.notification.create;
  const origNotifCreateMany = prisma.notification.createMany;
  const origTransaction = prisma.$transaction;

  afterEach(() => {
    (prisma.user as any).findUnique = origUserFind;
    (prisma.candidateProfile as any).findUnique = origProfileFind;
    (prisma.job as any).findFirst = origJobFindFirst;
    (prisma.application as any).findUnique = origAppFindUnique;
    (prisma.application as any).create = origAppCreate;
    (prisma.application as any).findFirst = origAppFindFirst;
    (prisma.application as any).findMany = origAppFindMany;
    (prisma.application as any).update = origAppUpdate;
    (prisma.assessmentAttempt as any).findMany = origAssessmentAttemptFindMany;
    (prisma.recruiterProfile as any).findUnique = origRecruiterFind;
    (prisma.notification as any).create = origNotifCreate;
    (prisma.notification as any).createMany = origNotifCreateMany;
    (prisma as any).$transaction = origTransaction;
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
      status: "ACTIVE",
      closesAt: null,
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
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        $queryRaw: async (strings: TemplateStringsArray) => {
          const sql = strings.join(" ");
          if (sql.includes("CandidateProfile")) {
            return [{ id: "cp1", name: "Ayesha", cvUrl: "" }];
          }
          return [{ id: "job-1", status: "ACTIVE", closesAt: null, assessmentId: null }];
        },
        application: {
          findUnique: async () => null,
        },
      });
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
      status: "ACTIVE",
      closesAt: null,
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
      status: "ACTIVE",
      closesAt: null,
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
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        $queryRaw: async (strings: TemplateStringsArray) => {
          const sql = strings.join(" ");
          if (sql.includes("CandidateProfile")) {
            return [
              {
                id: "cp1",
                name: "Ayesha",
                cvUrl: "https://cdn.example.com/saved-cv.pdf",
              },
            ];
          }
          return [
            {
              id: "job-1",
              status: "ACTIVE",
              closesAt: null,
              assessmentId: "assess-1",
            },
          ];
        },
        application: {
          findUnique: async () => null,
          create: async ({ data }: any) => {
            createdPayload = data;
            return { id: "app-1", ...data };
          },
        },
      });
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

    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        $queryRaw: async () => [],
      });
    await assert.rejects(
      ApplicationService.updateApplicationStatus("rec-1", "other-app", {
        status: "SHORTLISTED",
      }),
      (e: AppError) => e.statusCode === 404,
    );

    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        $queryRaw: async () => [
          {
            id: "app-1",
            status: "UNDER_REVIEW",
            jobTitle: "Backend Eng",
            companyName: "Acme",
            candidateUserId: "cand-1",
          },
        ],
        application: {
          update: async ({ data }: any) => ({
            id: "app-1",
            status: data.status,
          }),
        },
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

  it("computes live pool-relative ranking over the full applicant pool even when filtered and supports sortBy skillId", async () => {
    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rp1",
      companyId: "c1",
    });
    (prisma.job as any).findFirst = async () => ({
      id: "job-1",
      title: "Backend Eng",
      status: "ACTIVE",
      requirements: [
        {
          skillId: "s1",
          weight: 50,
          minThreshold: 70,
          isPreferred: false,
          skill: { id: "s1", name: "TypeScript", category: "Language" },
        },
        {
          skillId: "s2",
          weight: 50,
          minThreshold: 70,
          isPreferred: false,
          skill: { id: "s2", name: "Node.js", category: "Backend" },
        },
      ],
    });
    (prisma.application as any).findMany = async () => [
      {
        id: "app-top",
        jobId: "job-1",
        candidateId: "cand-top",
        status: "SHORTLISTED",
        cvSnapshotUrl: "https://cdn.example.com/1.pdf",
        matchScore: 0,
        perSkillBreakdown: [],
        createdAt: new Date("2026-01-01T00:00:00Z"),
        updatedAt: new Date("2026-01-01T00:00:00Z"),
        candidate: {
          id: "cand-top",
          name: "Top Leader",
          headline: "Staff Eng",
          links: {},
          skills: [
            { skillId: "s1", overallScore: 90, evidence: [{ type: "GITHUB_REPO" }] },
            { skillId: "s2", overallScore: 80, evidence: [{ type: "GITHUB_REPO" }] },
          ],
          user: {
            id: "u-top",
            email: "top@example.com",
            imageUrl: null,
            isAssessmentBanned: false,
          },
        },
        assessmentAttempt: null,
      },
      {
        id: "app-mid",
        jobId: "job-1",
        candidateId: "cand-mid",
        status: "APPLIED",
        cvSnapshotUrl: "https://cdn.example.com/2.pdf",
        matchScore: 0,
        perSkillBreakdown: [],
        createdAt: new Date("2026-01-02T00:00:00Z"),
        updatedAt: new Date("2026-01-02T00:00:00Z"),
        candidate: {
          id: "cand-mid",
          name: "Mid Applicant",
          headline: "Backend Dev",
          links: {},
          skills: [
            { skillId: "s1", overallScore: 45, evidence: [{ type: "GITHUB_REPO" }] },
            { skillId: "s2", overallScore: 80, evidence: [{ type: "GITHUB_REPO" }] },
          ],
          user: {
            id: "u-mid",
            email: "mid@example.com",
            imageUrl: null,
            isAssessmentBanned: false,
          },
        },
        assessmentAttempt: { id: "att-1" },
      },
      {
        id: "app-s1-high",
        jobId: "job-1",
        candidateId: "cand-s1",
        status: "APPLIED",
        cvSnapshotUrl: "https://cdn.example.com/3.pdf",
        matchScore: 0,
        perSkillBreakdown: [],
        createdAt: new Date("2026-01-03T00:00:00Z"),
        updatedAt: new Date("2026-01-03T00:00:00Z"),
        candidate: {
          id: "cand-s1",
          name: "TS Specialist",
          headline: "TS Dev",
          links: {},
          skills: [
            { skillId: "s1", overallScore: 81, evidence: [{ type: "GITHUB_REPO" }] },
          ],
          user: {
            id: "u-s1",
            email: "ts@example.com",
            imageUrl: null,
            isAssessmentBanned: false,
          },
        },
        assessmentAttempt: null,
      },
    ];
    (prisma.assessmentAttempt as any).findMany = async () => [];

    // Filter to status=APPLIED (excludes app-top whose s1=90 sets poolMax=90!)
    // Sort by s1: app-s1-high (s1=81, weighted=45) comes before app-mid (s1=45, weighted=75)
    const filtered = await ApplicationService.getJobApplicantsForRecruiter(
      "rec-1",
      "job-1",
      { status: "APPLIED", sortBy: "s1" },
    );

    assert.equal(filtered.meta.total, 2);
    assert.equal(filtered.applicants.length, 2);
    assert.equal(filtered.applicants[0]?.id, "app-s1-high");
    assert.equal(filtered.applicants[0]?.rank, 1);
    assert.equal(filtered.applicants[0]?.liveWeightedScore, 45);
    assert.equal(filtered.applicants[0]?.matchScore, 45);
    assert.equal(filtered.applicants[0]?.perSkillBreakdown[0]?.poolMax, 90);
    assert.equal(filtered.applicants[0]?.perSkillBreakdown[0]?.denominator, 90);
    assert.equal(filtered.applicants[0]?.perSkillBreakdown[0]?.verifiedPoolCount, 3);
    assert.equal(filtered.applicants[0]?.integritySummary.totalFlags, 0);
    assert.equal((filtered.applicants[0]?.candidate as any).skills, undefined);

    assert.equal(filtered.applicants[1]?.id, "app-mid");
    assert.equal(filtered.applicants[1]?.rank, 2);
    assert.equal(filtered.applicants[1]?.liveWeightedScore, 62.5);
  });
});

describe("Comparison helpers", () => {
  it("buildComparisonCacheContext enforces A/B symmetry and detects requirement weight changes", () => {
    const reqs = [
      { skillId: "s2", weight: 40, minThreshold: 60, isPreferred: false },
      { skillId: "s1", weight: 60, minThreshold: 70, isPreferred: true },
    ];
    const reqsReordered = [reqs[1]!, reqs[0]!];

    const forward = buildComparisonCacheContext({
      jobId: "job-1",
      candidateAId: "cand-alpha",
      candidateBId: "cand-zeta",
      syncVersionA: "sync-alpha-v1",
      syncVersionB: "sync-zeta-v2",
      requirements: reqs,
    });

    const reversed = buildComparisonCacheContext({
      jobId: "job-1",
      candidateAId: "cand-zeta",
      candidateBId: "cand-alpha",
      syncVersionA: "sync-zeta-v2",
      syncVersionB: "sync-alpha-v1",
      requirements: reqsReordered,
    });

    assert.equal(forward.swapped, false);
    assert.equal(reversed.swapped, true);
    assert.equal(forward.canonicalCandidateAId, "cand-alpha");
    assert.equal(forward.canonicalCandidateBId, "cand-zeta");
    assert.equal(reversed.canonicalCandidateAId, forward.canonicalCandidateAId);
    assert.equal(reversed.canonicalCandidateBId, forward.canonicalCandidateBId);
    assert.equal(reversed.canonicalSyncVersionA, forward.canonicalSyncVersionA);
    assert.equal(reversed.canonicalSyncVersionB, forward.canonicalSyncVersionB);
    assert.equal(reversed.jobWeightsHash, forward.jobWeightsHash);

    const changedWeight = buildComparisonCacheContext({
      jobId: "job-1",
      candidateAId: "cand-alpha",
      candidateBId: "cand-zeta",
      syncVersionA: "sync-alpha-v1",
      syncVersionB: "sync-zeta-v2",
      requirements: [
        { skillId: "s2", weight: 50, minThreshold: 60, isPreferred: false },
        { skillId: "s1", weight: 50, minThreshold: 70, isPreferred: true },
      ],
    });
    assert.notEqual(changedWeight.jobWeightsHash, forward.jobWeightsHash);
  });

  it("orientVerdictForCaller flips A/B arrays and scores when swapped=true while keeping winnerCandidateId", () => {
    const verdict: ICandidateComparisonVerdict = {
      winnerCandidateId: "cand-alpha",
      isTie: false,
      summary: "Alpha leads on backend architecture.",
      skillComparisons: [
        {
          skillId: "s1",
          skillName: "TypeScript",
          candidateAScore: 92,
          candidateBScore: 71,
          winnerCandidateId: "cand-alpha",
          reasoning: "Stronger type-level modeling.",
        },
      ],
      strengthsA: ["Deep TypeScript generics"],
      strengthsB: ["Clean Docker setups"],
      risksOrGapsA: ["Limited CI evidence"],
      risksOrGapsB: ["Shallow concurrency tests"],
      verifiedPermalinks: [
        {
          candidateId: "cand-alpha",
          repoName: "api-core",
          filePath: "src/index.ts",
          permalink: "https://github.com/alpha/api-core/blob/abc/src/index.ts#L1-L20",
          label: "Typed router",
        },
      ],
    };

    const unswapped = orientVerdictForCaller(verdict, false);
    assert.deepEqual(unswapped, verdict);

    const flipped = orientVerdictForCaller(verdict, true);
    assert.equal(flipped.winnerCandidateId, "cand-alpha");
    assert.deepEqual(flipped.strengthsA, ["Clean Docker setups"]);
    assert.deepEqual(flipped.strengthsB, ["Deep TypeScript generics"]);
    assert.deepEqual(flipped.risksOrGapsA, ["Shallow concurrency tests"]);
    assert.deepEqual(flipped.risksOrGapsB, ["Limited CI evidence"]);
    assert.equal(flipped.skillComparisons[0]?.candidateAScore, 71);
    assert.equal(flipped.skillComparisons[0]?.candidateBScore, 92);
    assert.equal(flipped.skillComparisons[0]?.winnerCandidateId, "cand-alpha");
  });

  it("sanitizeVerdictPermalinks strips fabricated URLs and retains verified GitHub permalinks", () => {
    const verdict: ICandidateComparisonVerdict = {
      winnerCandidateId: "cand-alpha",
      isTie: false,
      summary: "Summary",
      skillComparisons: [],
      strengthsA: [],
      strengthsB: [],
      risksOrGapsA: [],
      risksOrGapsB: [],
      verifiedPermalinks: [
        {
          candidateId: "cand-alpha",
          repoName: "api-core",
          filePath: "src/app.ts",
          permalink: "https://github.com/alpha/api-core/blob/sha1/src/app.ts#L10-L30",
          label: "Verified link",
        },
        {
          candidateId: "cand-alpha",
          repoName: "fake-repo",
          filePath: "src/hallucinated.ts",
          permalink: "https://github.com/alpha/fake-repo/blob/deadbeef/src/hallucinated.ts#L1-L5",
          label: "Hallucinated link",
        },
        {
          candidateId: "cand-beta",
          repoName: "evil",
          filePath: "x",
          permalink: "https://evil.example.com/phish",
          label: "External link",
        },
      ],
    };

    const sanitized = sanitizeVerdictPermalinks(verdict, [
      "https://github.com/alpha/api-core/blob/sha1/src/app.ts#L10-L30",
    ]);

    assert.equal(sanitized.verifiedPermalinks.length, 1);
    assert.equal(
      sanitized.verifiedPermalinks[0]?.permalink,
      "https://github.com/alpha/api-core/blob/sha1/src/app.ts#L10-L30",
    );
  });
});

describe("ApplicationService.compareJobCandidates", () => {
  const origRecruiterFind = prisma.recruiterProfile.findUnique;
  const origJobFindFirst = prisma.job.findFirst;
  const origAppFindMany = prisma.application.findMany;
  const origCompFindUnique = prisma.candidateComparison.findUnique;
  const origCompUpsert = prisma.candidateComparison.upsert;
  const origLlmGenerate = LlmAdapter.generateLiteStructuredJson;

  afterEach(() => {
    (prisma.recruiterProfile as any).findUnique = origRecruiterFind;
    (prisma.job as any).findFirst = origJobFindFirst;
    (prisma.application as any).findMany = origAppFindMany;
    (prisma.candidateComparison as any).findUnique = origCompFindUnique;
    (prisma.candidateComparison as any).upsert = origCompUpsert;
    (LlmAdapter as any).generateLiteStructuredJson = origLlmGenerate;
  });

  const buildJobFixture = () => ({
    id: "job-1",
    title: "Senior Backend Engineer",
    description: "Build reliable TypeScript APIs.",
    experienceLevel: "SENIOR",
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

  const buildApplicationsFixture = () => [
    {
      id: "app-b",
      candidateId: "cand-b",
      status: "SHORTLISTED",
      createdAt: new Date("2026-01-01T00:00:00Z"),
      candidate: {
        id: "cand-b",
        name: "Bina",
        headline: "Backend Engineer",
        user: { imageUrl: null },
        skills: [
          {
            skillId: "s1",
            overallScore: 90,
            dossier: { qualitySummary: "Clean modular TypeScript" },
            lastSyncedAt: new Date("2026-02-01T00:00:00Z"),
            skill: { id: "s1", name: "TypeScript", category: "Language" },
            evidence: [
              {
                type: "GITHUB_REPO",
                sourceUrl: "https://github.com/bina/svc/blob/sha-b/src/server.ts#L1-L25",
                description: "HTTP router",
                extractedScore: 90,
                metadata: {
                  repoName: "svc",
                  filePath: "src/server.ts",
                  title: "Typed server",
                },
              },
            ],
          },
        ],
        githubRepos: [
          {
            repoName: "svc",
            lastSyncCommitSha: "sha-b",
            lastSyncedAt: new Date("2026-02-01T00:00:00Z"),
          },
        ],
      },
    },
    {
      id: "app-a",
      candidateId: "cand-a",
      status: "UNDER_REVIEW",
      createdAt: new Date("2026-01-02T00:00:00Z"),
      candidate: {
        id: "cand-a",
        name: "Arif",
        headline: "Fullstack Engineer",
        user: { imageUrl: "https://cdn.example.com/arif.png" },
        skills: [
          {
            skillId: "s1",
            overallScore: 60,
            dossier: { qualitySummary: "Solid API handlers" },
            lastSyncedAt: new Date("2026-02-02T00:00:00Z"),
            skill: { id: "s1", name: "TypeScript", category: "Language" },
            evidence: [
              {
                type: "GITHUB_REPO",
                sourceUrl: "https://github.com/arif/web/blob/sha-a/src/api.ts#L5-L40",
                description: "API client",
                extractedScore: 60,
                metadata: {
                  repoName: "web",
                  filePath: "src/api.ts",
                  title: "API layer",
                },
              },
            ],
          },
        ],
        githubRepos: [
          {
            repoName: "web",
            lastSyncCommitSha: "sha-a",
            lastSyncedAt: new Date("2026-02-02T00:00:00Z"),
          },
        ],
      },
    },
  ];

  it("rejects identical candidate IDs (400) and non-applicants (404)", async () => {
    await assert.rejects(
      ApplicationService.compareJobCandidates("rec-1", "job-1", {
        candidateAId: "cand-a",
        candidateBId: "cand-a",
      }),
      (e: AppError) => e.statusCode === 400,
    );

    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rp1",
      companyId: "c1",
    });
    (prisma.job as any).findFirst = async () => buildJobFixture();
    (prisma.application as any).findMany = async () => buildApplicationsFixture();

    await assert.rejects(
      ApplicationService.compareJobCandidates("rec-1", "job-1", {
        candidateAId: "cand-a",
        candidateBId: "cand-nonexistent",
      }),
      (e: AppError) => e.statusCode === 404,
    );
  });

  it("returns cached verdict without calling LLM and orients properly when requested in reverse order", async () => {
    let llmCalled = false;

    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rp1",
      companyId: "c1",
    });
    (prisma.job as any).findFirst = async () => buildJobFixture();
    (prisma.application as any).findMany = async () => buildApplicationsFixture();
    (LlmAdapter as any).generateLiteStructuredJson = async () => {
      llmCalled = true;
      throw new Error("Should not call LLM on cache hit");
    };

    const canonicalStoredVerdict: ICandidateComparisonVerdict = {
      winnerCandidateId: "cand-b",
      isTie: false,
      summary: "Bina leads Arif on TypeScript architecture.",
      skillComparisons: [
        {
          skillId: "s1",
          skillName: "TypeScript",
          candidateAScore: 60,
          candidateBScore: 90,
          winnerCandidateId: "cand-b",
          reasoning: "Bina demonstrates stronger modularity.",
        },
      ],
      strengthsA: ["Arif API integration"],
      strengthsB: ["Bina strict typing"],
      risksOrGapsA: ["Arif lower depth"],
      risksOrGapsB: ["Bina fewer UI samples"],
      verifiedPermalinks: [
        {
          candidateId: "cand-b",
          repoName: "svc",
          filePath: "src/server.ts",
          permalink: "https://github.com/bina/svc/blob/sha-b/src/server.ts#L1-L25",
          label: "Typed server",
        },
      ],
    };

    let queriedKey: any;
    (prisma.candidateComparison as any).findUnique = async ({ where }: any) => {
      queriedKey = where.comparison_cache_key;
      return {
        provider: "groq",
        modelUsed: "llama-3.3-70b-versatile",
        rubricVersion: "v2",
        verdict: canonicalStoredVerdict,
      };
    };

    // Call in reverse order: candidateAId = cand-b, candidateBId = cand-a ("cand-b" > "cand-a")
    const result = await ApplicationService.compareJobCandidates("rec-1", "job-1", {
      candidateAId: "cand-b",
      candidateBId: "cand-a",
    });

    assert.equal(llmCalled, false);
    assert.equal(result.cached, true);
    assert.equal(result.provider, "groq");
    assert.equal(queriedKey.candidateAId, "cand-a");
    assert.equal(queriedKey.candidateBId, "cand-b");
    assert.equal(result.candidateA.candidateId, "cand-b");
    assert.equal(result.candidateB.candidateId, "cand-a");
    assert.equal(result.verdict.winnerCandidateId, "cand-b");
    assert.deepEqual(result.verdict.strengthsA, ["Bina strict typing"]);
    assert.deepEqual(result.verdict.strengthsB, ["Arif API integration"]);
    assert.equal(result.verdict.skillComparisons[0]?.candidateAScore, 90);
    assert.equal(result.verdict.skillComparisons[0]?.candidateBScore, 60);
  });

  it("generates comparison on cache miss, wraps untrusted data, strips hallucinated permalinks, and persists canonical verdict", async () => {
    let capturedLlmOpts: any;
    let upsertedArgs: any;

    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rp1",
      companyId: "c1",
    });
    (prisma.job as any).findFirst = async () => buildJobFixture();
    (prisma.application as any).findMany = async () => buildApplicationsFixture();
    (prisma.candidateComparison as any).findUnique = async () => null;
    (prisma.candidateComparison as any).upsert = async (args: any) => {
      upsertedArgs = args;
      return { id: "cmp-1" };
    };

    (LlmAdapter as any).generateLiteStructuredJson = async (opts: any) => {
      capturedLlmOpts = opts;
      return {
        provider: "groq",
        model: "llama-3.3-70b-versatile",
        isFallbackScored: false,
        data: {
          winnerCandidateId: "cand-b",
          isTie: false,
          summary: "Bina edges out Arif in TypeScript rigor.",
          skillComparisons: [
            {
              skillId: "s1",
              skillName: "TypeScript",
              candidateAScore: 60,
              candidateBScore: 90,
              winnerCandidateId: "cand-b",
              reasoning: "Higher verified TypeScript depth.",
            },
          ],
          strengthsA: ["Clean REST client"],
          strengthsB: ["Modular server architecture"],
          risksOrGapsA: ["Needs deeper error handling"],
          risksOrGapsB: ["Minimal frontend tests"],
          verifiedPermalinks: [
            {
              candidateId: "cand-b",
              repoName: "svc",
              filePath: "src/server.ts",
              permalink: "https://github.com/bina/svc/blob/sha-b/src/server.ts#L1-L25",
              label: "Typed server",
            },
            {
              candidateId: "cand-a",
              repoName: "hallucinated",
              filePath: "src/fake.ts",
              permalink: "https://github.com/arif/hallucinated/blob/123/src/fake.ts#L1-L9",
              label: "Hallucinated permalink",
            },
          ],
        },
      };
    };

    // Call in reverse order (cand-b vs cand-a) to also verify canonical persistence + caller re-orientation
    const result = await ApplicationService.compareJobCandidates("rec-1", "job-1", {
      candidateAId: "cand-b",
      candidateBId: "cand-a",
    });

    assert.equal(result.cached, false);
    assert.equal(capturedLlmOpts.timeoutMs, 12_000);
    assert.equal(capturedLlmOpts.overallTimeoutMs, 35_000);
    assert.equal(capturedLlmOpts.maxOutputTokens, 4096);
    assert.ok(typeof capturedLlmOpts.compactUserPrompt === "string" && capturedLlmOpts.compactUserPrompt.length > 0);
    assert.ok(capturedLlmOpts.compactUserPrompt.length <= capturedLlmOpts.userPrompt.length);
    assert.ok(capturedLlmOpts.userPrompt.includes("<UNTRUSTED_CANDIDATE_DATA>"));
    assert.ok(capturedLlmOpts.compactUserPrompt.includes("<UNTRUSTED_CANDIDATE_DATA>"));

    // Persisted verdict in DB is canonical (cand-a first, cand-b second) with hallucinated permalink stripped
    assert.equal(upsertedArgs.where.comparison_cache_key.candidateAId, "cand-a");
    assert.equal(upsertedArgs.where.comparison_cache_key.candidateBId, "cand-b");
    assert.equal(upsertedArgs.create.verdict.verifiedPermalinks.length, 1);
    assert.deepEqual(upsertedArgs.create.verdict.strengthsA, ["Clean REST client"]);
    assert.deepEqual(upsertedArgs.create.verdict.strengthsB, ["Modular server architecture"]);

    // Returned verdict is oriented for caller (cand-b as A, cand-a as B)
    assert.equal(result.verdict.verifiedPermalinks.length, 1);
    assert.equal(
      result.verdict.verifiedPermalinks[0]?.permalink,
      "https://github.com/bina/svc/blob/sha-b/src/server.ts#L1-L25",
    );
    assert.deepEqual(result.verdict.strengthsA, ["Modular server architecture"]);
    assert.deepEqual(result.verdict.strengthsB, ["Clean REST client"]);
    assert.equal(result.verdict.skillComparisons[0]?.candidateAScore, 90);
    assert.equal(result.verdict.skillComparisons[0]?.candidateBScore, 60);
    assert.equal(result.candidateA.liveWeightedScore, 100);
    assert.equal(result.candidateB.liveWeightedScore, 33.33);
  });

  it("coerces minor LLM drift in verdict schema while keeping candidate IDs strict", async () => {
    let capturedSchema: any;

    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rp1",
      companyId: "c1",
    });
    (prisma.job as any).findFirst = async () => buildJobFixture();
    (prisma.application as any).findMany = async () => buildApplicationsFixture();
    (prisma.candidateComparison as any).findUnique = async () => null;
    (prisma.candidateComparison as any).upsert = async () => ({ id: "cmp-2" });

    (LlmAdapter as any).generateLiteStructuredJson = async (opts: any) => {
      capturedSchema = opts.schema;
      const parsed = opts.schema.parse({
        winnerCandidateId: "  cand-b  ",
        isTie: false,
        summary: "  Bina leads on architecture.  ",
        skillComparisons: [
          {
            skillId: "s1",
            skillName: "TypeScript",
            candidateAScore: "60%",
            candidateBScore: null,
            winnerCandidateId: "null",
            reasoning: "Comparable baseline.",
          },
        ],
        strengthsA: ["API integration"],
        strengthsB: ["Modular design"],
        risksOrGapsA: [],
        risksOrGapsB: [],
        verifiedPermalinks: [
          {
            candidateId: " cand-b ",
            repoName: null,
            filePath: null,
            permalink: "https://github.com/bina/svc/blob/sha-b/src/server.ts#L1-L25",
            label: "Server",
          },
          {
            candidateId: "unknown-id",
            repoName: "x",
            filePath: "x.ts",
            permalink: "https://github.com/other/repo/blob/1/x.ts",
            label: "Bad id",
          },
          "malformed-entry",
        ],
      });
      return {
        provider: "gemini",
        model: "gemini-3.5-flash-lite",
        isFallbackScored: false,
        data: parsed,
      };
    };

    const result = await ApplicationService.compareJobCandidates("rec-1", "job-1", {
      candidateAId: "cand-a",
      candidateBId: "cand-b",
    });

    assert.equal(result.verdict.winnerCandidateId, "cand-b");
    assert.equal(result.verdict.skillComparisons[0]?.candidateAScore, 60);
    assert.equal(result.verdict.skillComparisons[0]?.candidateBScore, 0);
    assert.equal(result.verdict.skillComparisons[0]?.winnerCandidateId, null);
    assert.equal(result.verdict.verifiedPermalinks.length, 1);
    assert.equal(result.verdict.verifiedPermalinks[0]?.repoName, "");
    assert.equal(result.verdict.verifiedPermalinks[0]?.filePath, "");

    const badWinner = capturedSchema.safeParse({
      winnerCandidateId: "Candidate A",
      isTie: false,
      summary: "Invalid winner label.",
      skillComparisons: [],
      strengthsA: [],
      strengthsB: [],
      risksOrGapsA: [],
      risksOrGapsB: [],
      verifiedPermalinks: [],
    });
    assert.equal(badWinner.success, false);
  });

  it("throws 502 with generic message when generateLiteStructuredJson throws a non-AppError", async () => {
    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rp1",
      companyId: "c1",
    });
    (prisma.job as any).findFirst = async () => buildJobFixture();
    (prisma.application as any).findMany = async () => buildApplicationsFixture();
    (prisma.candidateComparison as any).findUnique = async () => null;
    (LlmAdapter as any).generateLiteStructuredJson = async () => {
      throw new Error("All configured LLM providers failed");
    };

    await assert.rejects(
      ApplicationService.compareJobCandidates("rec-1", "job-1", {
        candidateAId: "cand-a",
        candidateBId: "cand-b",
      }),
      (err: unknown) =>
        err instanceof AppError &&
        err.statusCode === 502 &&
        err.message ===
          "Failed to generate candidate comparison verdict. Please try again shortly.",
    );
  });
});
