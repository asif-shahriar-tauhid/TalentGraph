import "../../../../test/setup";
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { transporter } from "../../../lib/nodemailer";
import { prisma } from "../../../lib/prisma";
import { AppError } from "../../../utils/AppError";
import { AdminService } from "../admin.service";
import { AdminValidation } from "../admin.validation";

describe("AdminValidation", () => {
  it("requires non-trivial reasons for reject and request-info", () => {
    assert.equal(
      AdminValidation.rejectCompanyZodSchema.safeParse({ rejectionReason: "no" }).success,
      false,
    );
    assert.equal(
      AdminValidation.rejectCompanyZodSchema.safeParse({
        rejectionReason: "Trade license is expired and unreadable.",
      }).success,
      true,
    );
    assert.equal(
      AdminValidation.requestCompanyInfoZodSchema.safeParse({
        reason: "Please upload an authorization letter on company letterhead.",
      }).success,
      true,
    );
  });
});

describe("AdminService", () => {
  const origCompanyFind = prisma.company.findUnique;
  const origBgFind = prisma.backgroundJob.findUnique;
  const origBgUpdate = prisma.backgroundJob.update;
  const origAttemptFindMany = prisma.assessmentAttempt.findMany;
  const origAttemptCount = prisma.assessmentAttempt.count;
  const origUserCount = prisma.user.count;
  const origTransaction = prisma.$transaction;
  const origSendMail = transporter.sendMail;

  afterEach(() => {
    (prisma.company as any).findUnique = origCompanyFind;
    (prisma.backgroundJob as any).findUnique = origBgFind;
    (prisma.backgroundJob as any).update = origBgUpdate;
    (prisma.assessmentAttempt as any).findMany = origAttemptFindMany;
    (prisma.assessmentAttempt as any).count = origAttemptCount;
    (prisma.user as any).count = origUserCount;
    (prisma as any).$transaction = origTransaction;
    (transporter as any).sendMail = origSendMail;
  });

  it("blocks verifying a DRAFT company (400) or an already VERIFIED company (409)", async () => {
    (prisma.company as any).findUnique = async () => ({
      id: "c1",
      name: "Draft Corp",
      verificationStatus: "DRAFT",
      recruiters: [],
    });
    await assert.rejects(
      AdminService.verifyCompany("c1"),
      (e: AppError) => e.statusCode === 400,
    );

    (prisma.company as any).findUnique = async () => ({
      id: "c1",
      name: "Verified Corp",
      verificationStatus: "VERIFIED",
      recruiters: [],
    });
    await assert.rejects(
      AdminService.rejectCompany("c1", { rejectionReason: "Already verified test" }),
      (e: AppError) => e.statusCode === 409,
    );
  });

  it("approves a PENDING company and creates notifications for active recruiters", async () => {
    let notifiedUserIds: string[] = [];
    (transporter as any).sendMail = async () => ({ messageId: "test" });

    (prisma.company as any).findUnique = async () => ({
      id: "c1",
      name: "Pending Corp",
      verificationStatus: "PENDING",
      recruiters: [
        { user: { id: "r1", email: "r1@corp.dev", isDeleted: false, status: "ACTIVE" } },
        { user: { id: "r2", email: "r2@corp.dev", isDeleted: true, status: "DELETED" } },
      ],
    });

    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        company: {
          update: async ({ data }: any) => ({
            id: "c1",
            verificationStatus: data.verificationStatus,
            rejectionReason: data.rejectionReason,
          }),
        },
        notification: {
          createMany: async ({ data }: any) => {
            notifiedUserIds = data.map((d: any) => d.userId);
            return { count: data.length };
          },
        },
      });

    const res = await AdminService.verifyCompany("c1");
    assert.equal(res.verificationStatus, "VERIFIED");
    assert.deepEqual(notifiedUserIds, ["r1"]);
  });

  it("retries only FAILED background jobs", async () => {
    (prisma.backgroundJob as any).findUnique = async () => ({
      id: "j1",
      status: "COMPLETED",
      retryCount: 0,
    });
    await assert.rejects(
      AdminService.retryBackgroundJob("j1"),
      (e: AppError) => e.statusCode === 400,
    );

    (prisma.backgroundJob as any).findUnique = async () => ({
      id: "j2",
      status: "FAILED",
      retryCount: 1,
    });
    let updateData: any = null;
    (prisma.backgroundJob as any).update = async ({ data }: any) => {
      updateData = data;
      return {
        id: "j2",
        status: data.status,
        retryCount: 2,
        errorSummary: data.errorSummary,
      };
    };

    const retried = await AdminService.retryBackgroundJob("j2");
    assert.equal(retried.status, "PENDING");
    assert.equal(retried.retryCount, 2);
    assert.equal(retried.errorSummary, null);
    assert.equal(updateData.leaseOwner, null);
    assert.equal(updateData.attemptToken, null);
    assert.equal(updateData.leaseExpiresAt, null);
    assert.equal(updateData.heartbeatAt, null);
  });

  it("includes ordered snapshots and audioSnapshots alongside counts in listIntegrityAudits", async () => {
    let capturedArgs: any = null;
    const mockAudit = {
      id: "attempt-1",
      snapshots: [
        {
          id: "snap-1",
          imageUrl: "https://res.cloudinary.com/demo/image/upload/snap-1.jpg",
          elapsedSecs: 15,
          timestamp: new Date("2026-12-26T10:00:15Z"),
        },
      ],
      audioSnapshots: [
        {
          id: "audio-1",
          audioUrl: "https://res.cloudinary.com/demo/video/upload/audio-1.m4a",
          durationSecs: 10,
          elapsedSecs: 30,
          timestamp: new Date("2026-12-26T10:00:30Z"),
        },
      ],
      _count: {
        integrityFlags: 1,
        snapshots: 1,
        audioSnapshots: 1,
      },
    };

    (prisma.assessmentAttempt as any).findMany = async (args: any) => {
      capturedArgs = args;
      return [mockAudit];
    };
    (prisma.assessmentAttempt as any).count = async () => 1;
    (prisma.user as any).count = async () => 2;

    const result = await AdminService.listIntegrityAudits({});

    assert.deepEqual(capturedArgs.include.snapshots, {
      select: {
        id: true,
        imageUrl: true,
        elapsedSecs: true,
        timestamp: true,
      },
      orderBy: [{ elapsedSecs: "asc" }, { timestamp: "asc" }],
    });
    assert.deepEqual(capturedArgs.include.audioSnapshots, {
      select: {
        id: true,
        audioUrl: true,
        durationSecs: true,
        elapsedSecs: true,
        timestamp: true,
      },
      orderBy: [{ elapsedSecs: "asc" }, { timestamp: "asc" }],
    });
    assert.deepEqual(capturedArgs.include._count, {
      select: {
        integrityFlags: true,
        snapshots: true,
        audioSnapshots: true,
      },
    });
    assert.equal(
      result.audits[0].snapshots[0].imageUrl,
      "https://res.cloudinary.com/demo/image/upload/snap-1.jpg",
    );
    assert.equal(
      result.audits[0].audioSnapshots[0].audioUrl,
      "https://res.cloudinary.com/demo/video/upload/audio-1.m4a",
    );
    assert.equal(result.summary.bannedCandidatesCount, 2);
    assert.deepEqual(result.meta, {
      page: 1,
      limit: 10,
      total: 1,
      totalPages: 1,
    });
  });
});
