import "../../../../test/setup";
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { prisma } from "../../../lib/prisma";
import { buildRecruiterThroughput } from "../application.helpers";
import { ApplicationService } from "../application.service";

describe("buildRecruiterThroughput", () => {
  it("buckets 7D, 30D, and 90D approved vs flagged records and excludes >90d rows", () => {
    const now = new Date("2026-12-18T12:00:00.000Z");
    const records = [
      { createdAt: new Date("2026-12-18T08:00:00.000Z"), isFlagged: false },
      { createdAt: new Date("2026-12-17T08:00:00.000Z"), isFlagged: false },
      {
        createdAt: new Date("2026-12-12T08:00:00.000Z"),
        isFlagged: true,
        flaggedAt: new Date("2026-12-12T09:00:00.000Z"),
      },
      { createdAt: new Date("2026-11-23T08:00:00.000Z"), isFlagged: false },
      { createdAt: new Date("2026-09-20T08:00:00.000Z"), isFlagged: true },
      { createdAt: new Date("2026-08-01T08:00:00.000Z"), isFlagged: false },
    ];

    const series = buildRecruiterThroughput(records, now);

    assert.equal(series["7D"].approvedTotal, 2);
    assert.equal(series["7D"].flaggedTotal, 1);
    assert.equal(series["7D"].approved[6], 1);
    assert.equal(series["7D"].approved[5], 1);
    assert.equal(series["7D"].flagged[0], 1);

    assert.equal(series["30D"].approvedTotal, 3);
    assert.equal(series["30D"].flaggedTotal, 1);

    assert.equal(series["90D"].approvedTotal, 3);
    assert.equal(series["90D"].flaggedTotal, 2);
  });
});

describe("ApplicationService.getRecruiterDashboard", () => {
  const origRecruiterFind = prisma.recruiterProfile.findUnique;
  const origJobGroupBy = prisma.job.groupBy;
  const origAppGroupBy = prisma.application.groupBy;
  const origAppFindMany = prisma.application.findMany;
  const origAttemptCount = prisma.assessmentAttempt.count;
  const origAttemptFindMany = prisma.assessmentAttempt.findMany;

  afterEach(() => {
    (prisma.recruiterProfile as any).findUnique = origRecruiterFind;
    (prisma.job as any).groupBy = origJobGroupBy;
    (prisma.application as any).groupBy = origAppGroupBy;
    (prisma.application as any).findMany = origAppFindMany;
    (prisma.assessmentAttempt as any).count = origAttemptCount;
    (prisma.assessmentAttempt as any).findMany = origAttemptFindMany;
  });

  it("aggregates summary, real ApplicationStatus pipeline stages, throughput, and sorted events", async () => {
    const fixedNow = new Date("2026-12-18T12:00:00.000Z");

    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rec-1",
      companyId: "comp-1",
    });

    (prisma.job as any).groupBy = async () => [
      { status: "ACTIVE", _count: { _all: 120 } },
      { status: "ARCHIVED", _count: { _all: 30 } },
    ];

    (prisma.application as any).groupBy = async () => [
      { status: "APPLIED", _count: { _all: 4 } },
      { status: "ASSESSMENT_PENDING", _count: { _all: 2 } },
      { status: "UNDER_REVIEW", _count: { _all: 1 } },
      { status: "SHORTLISTED", _count: { _all: 3 } },
      { status: "INTERVIEW", _count: { _all: 2 } },
      { status: "REJECTED", _count: { _all: 2 } },
    ];

    (prisma.assessmentAttempt as any).count = async () => 5;

    let findManyCall = 0;
    (prisma.application as any).findMany = async () => {
      findManyCall += 1;
      if (findManyCall === 1) {
        return [
          {
            createdAt: new Date("2026-12-18T09:00:00.000Z"),
            assessmentAttempt: null,
          },
          {
            createdAt: new Date("2026-12-17T09:00:00.000Z"),
            assessmentAttempt: {
              reviewVerdict: "PENDING",
              completedAt: new Date("2026-12-17T10:00:00.000Z"),
              startedAt: new Date("2026-12-17T09:30:00.000Z"),
              _count: { integrityFlags: 2 },
            },
          },
        ];
      }
      return [
        {
          id: "app-1",
          jobId: "job-1",
          status: "SHORTLISTED",
          matchScore: 87.6,
          createdAt: new Date("2026-12-18T08:00:00.000Z"),
          updatedAt: new Date("2026-12-18T10:00:00.000Z"),
          candidate: { name: "Nadia Rahman" },
          job: { title: "Backend Engineer" },
        },
        {
          id: "app-2",
          jobId: "job-2",
          status: "APPLIED",
          matchScore: 72.1,
          createdAt: new Date("2026-12-18T07:00:00.000Z"),
          updatedAt: new Date("2026-12-18T07:00:00.000Z"),
          candidate: { name: "Tariq Hasan" },
          job: { title: "Frontend Engineer" },
        },
      ];
    };

    (prisma.assessmentAttempt as any).findMany = async () => [
      {
        id: "att-1",
        status: "COMPLETED",
        reviewVerdict: "PENDING",
        totalScore: 85,
        startedAt: new Date("2026-12-18T09:00:00.000Z"),
        completedAt: new Date("2026-12-18T11:00:00.000Z"),
        reviewedAt: null,
        _count: { integrityFlags: 2 },
        application: {
          candidate: { name: "Tariq Hasan" },
          job: { title: "Frontend Engineer" },
        },
      },
    ];

    const res = await ApplicationService.getRecruiterDashboard("user-1", {
      clock: { now: () => fixedNow, nowMs: () => fixedNow.getTime() },
    });

    assert.deepEqual(res.summary, {
      activeJobs: 120,
      totalJobs: 150,
      totalApplicants: 14,
      pendingReviews: 5,
      shortlistedCount: 3,
      inPipelineCount: 5,
    });
    assert.deepEqual(res.pipeline, {
      underReview: 7,
      shortlisted: 3,
      interview: 2,
      rejected: 2,
    });
    assert.equal(res.throughput["7D"].approvedTotal, 1);
    assert.equal(res.throughput["7D"].flaggedTotal, 1);
    assert.equal(res.recentEvents.length, 3);
    assert.equal(res.recentEvents[0]?.id, "attempt-att-1");
    assert.equal(res.recentEvents[0]?.tone, "warning");
    assert.equal(
      res.recentEvents[0]?.href,
      "/recruiter/assessments/att-1/review",
    );
    assert.equal(res.recentEvents[1]?.id, "app-app-1");
    assert.equal(res.recentEvents[1]?.tone, "success");
    assert.equal(res.recentEvents[1]?.href, "/recruiter/jobs/job-1/applicants");
    assert.equal(res.recentEvents[2]?.id, "app-app-2");
    assert.equal(res.recentEvents[2]?.kind, "APPLICATION");
  });
});
