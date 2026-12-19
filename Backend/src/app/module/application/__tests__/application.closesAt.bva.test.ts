import "../../../../test/setup";
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { prisma } from "../../../lib/prisma";
import { AppError } from "../../../utils/AppError";
import { FakeClock } from "../../../../test/fakes";
import { ApplicationService } from "../application.service";

describe("Finding 13 (item 1): applyToJob closesAt BVA & pagination/search boundaries", () => {
  const origUserFind = prisma.user.findUnique;
  const origProfileFind = prisma.candidateProfile.findUnique;
  const origJobFindFirst = prisma.job.findFirst;
  const origAppFindUnique = prisma.application.findUnique;
  const origNotifCreateMany = prisma.notification.createMany;
  const origTransaction = prisma.$transaction;
  const origRecruiterFind = prisma.recruiterProfile.findUnique;
  const origAppFindMany = prisma.application.findMany;
  const origAppCount = prisma.application.count;

  afterEach(() => {
    (prisma.user as any).findUnique = origUserFind;
    (prisma.candidateProfile as any).findUnique = origProfileFind;
    (prisma.job as any).findFirst = origJobFindFirst;
    (prisma.application as any).findUnique = origAppFindUnique;
    (prisma.notification as any).createMany = origNotifCreateMany;
    (prisma as any).$transaction = origTransaction;
    (prisma.recruiterProfile as any).findUnique = origRecruiterFind;
    (prisma.application as any).findMany = origAppFindMany;
    (prisma.application as any).count = origAppCount;
  });

  const setupApplyMocks = (closesAt: Date | null) => {
    (prisma.user as any).findUnique = async () => ({
      id: "u1",
      name: "Candidate",
      isDeleted: false,
    });
    (prisma.candidateProfile as any).findUnique = async () => ({
      id: "cp1",
      name: "Candidate",
      cvUrl: "https://cdn.example.com/cv.pdf",
      skills: [],
    });
    (prisma.job as any).findFirst = async () => ({
      id: "job-1",
      title: "Backend Eng",
      status: "ACTIVE",
      closesAt,
      assessmentId: null,
      company: { id: "c1", name: "Acme", logoUrl: "" },
      recruiter: { userId: "rec-1" },
      requirements: [],
    });
    (prisma.application as any).findUnique = async () => null;
    (prisma.notification as any).createMany = async () => ({ count: 2 });
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        $queryRaw: async (strings: TemplateStringsArray) => {
          const sql = strings.join(" ");
          if (sql.includes("CandidateProfile")) {
            return [{ id: "cp1", name: "Candidate", cvUrl: "https://cdn.example.com/cv.pdf" }];
          }
          return [{ id: "job-1", status: "ACTIVE", closesAt, assessmentId: null }];
        },
        application: {
          findUnique: async () => null,
          create: async ({ data }: any) => ({ id: "app-1", ...data }),
        },
      });
  };

  it("BVA: applyToJob succeeds at closesAt-1ms and rejects at closesAt and closesAt+1ms", async () => {
    const closesAt = new Date("2026-06-15T12:00:00.000Z");
    setupApplyMocks(closesAt);

    // closesAt - 1ms -> OPEN (201)
    const ok = await ApplicationService.applyToJob("u1", { jobId: "job-1" }, undefined, {
      clock: new FakeClock(closesAt.getTime() - 1),
    });
    assert.equal(ok.id, "app-1");

    // exact closesAt -> CLOSED (400)
    await assert.rejects(
      ApplicationService.applyToJob("u1", { jobId: "job-1" }, undefined, {
        clock: new FakeClock(closesAt.getTime()),
      }),
      (e: unknown) => e instanceof AppError && e.statusCode === 400,
    );

    // closesAt + 1ms -> CLOSED (400)
    await assert.rejects(
      ApplicationService.applyToJob("u1", { jobId: "job-1" }, undefined, {
        clock: new FakeClock(closesAt.getTime() + 1),
      }),
      (e: unknown) => e instanceof AppError && e.statusCode === 400,
    );
  });

  it("BVA: clamps decimal/huge pagination in getCandidateApplications and rejects searchTerm > 100 in recruiter applicants", async () => {
    (prisma.user as any).findUnique = async () => ({
      id: "u1",
      name: "Candidate",
      isDeleted: false,
    });
    (prisma.candidateProfile as any).findUnique = async () => ({
      id: "cp1",
      name: "Candidate",
      cvUrl: "",
      skills: [],
    });

    let capturedTake = 0;
    let capturedSkip = 0;
    (prisma.application as any).findMany = async ({ take, skip }: any) => {
      capturedTake = take;
      capturedSkip = skip;
      return [];
    };
    (prisma.application as any).count = async () => 0;

    const listRes = await ApplicationService.getCandidateApplications("u1", {
      page: "999999999999" as any,
      limit: "4.7" as any,
    });
    assert.equal(Number.isInteger(capturedTake), true);
    assert.equal(Number.isInteger(capturedSkip), true);
    assert.equal(capturedTake, 4);
    assert.ok(listRes.meta.page <= 10_000);

    (prisma.recruiterProfile as any).findUnique = async () => ({ id: "rp1", companyId: "c1" });
    (prisma.job as any).findFirst = async () => ({
      id: "job-1",
      title: "Backend Eng",
      status: "ACTIVE",
      requirements: [],
    });
    await assert.rejects(
      ApplicationService.getJobApplicantsForRecruiter("rec-1", "job-1", {
        searchTerm: "x".repeat(101),
      }),
      (e: unknown) => e instanceof AppError && e.statusCode === 400,
    );
  });
});
