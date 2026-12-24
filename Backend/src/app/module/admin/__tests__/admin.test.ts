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
  const origTransaction = prisma.$transaction;
  const origSendMail = transporter.sendMail;

  afterEach(() => {
    (prisma.company as any).findUnique = origCompanyFind;
    (prisma.backgroundJob as any).findUnique = origBgFind;
    (prisma.backgroundJob as any).update = origBgUpdate;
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
});
