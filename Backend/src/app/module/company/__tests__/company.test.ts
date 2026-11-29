import "../../../../test/setup";
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { prisma } from "../../../lib/prisma";
import { AppError } from "../../../utils/AppError";
import { CompanyService } from "../company.service";
import { CompanyValidation } from "../company.validation";

describe("CompanyValidation", () => {
  it("validates create/update payloads and rejects javascript: URLs and empty updates", () => {
    assert.equal(
      CompanyValidation.createCompanyZodSchema.safeParse({
        name: "Acme Engineering",
        website: "https://acme.dev",
      }).success,
      true,
    );

    assert.equal(
      CompanyValidation.createCompanyZodSchema.safeParse({
        name: "Acme",
        website: "javascript:alert(1)",
      }).success,
      false,
    );

    assert.equal(CompanyValidation.updateCompanyZodSchema.safeParse({}).success, false);
  });

  it("parses JSON-stringified documents & affiliation proof from multipart form-data", () => {
    const res = CompanyValidation.submitVerificationZodSchema.safeParse({
      documents: JSON.stringify([
        { label: "Trade License", url: "https://files.example.com/license.pdf" },
      ]),
      recruiterAffiliationProof: JSON.stringify({
        officialEmail: "cto@acme.dev",
        registrationReference: "TRAD/DSCC/12345",
      }),
    });
    assert.equal(res.success, true);
    if (res.success) {
      assert.equal(res.data.documents?.length, 1);
      assert.equal(res.data.recruiterAffiliationProof?.officialEmail, "cto@acme.dev");
    }
  });
});

describe("CompanyService", () => {
  const origUserFind = prisma.user.findUnique;
  const origRecruiterFind = prisma.recruiterProfile.findUnique;
  const origTransaction = prisma.$transaction;

  afterEach(() => {
    (prisma.user as any).findUnique = origUserFind;
    (prisma.recruiterProfile as any).findUnique = origRecruiterFind;
    (prisma as any).$transaction = origTransaction;
  });

  it("rejects createCompany with 409 if recruiter already has a company", async () => {
    (prisma.user as any).findUnique = async () => ({
      id: "u1",
      name: "Recruiter",
      isDeleted: false,
      recruiterProfile: { id: "rp1", companyId: "c1" },
    });

    await assert.rejects(
      CompanyService.createCompany("u1", { name: "Second Corp" }),
      (e: AppError) => e.statusCode === 409,
    );
  });

  it("blocks verification resubmission when company is VERIFIED or PENDING", async () => {
    for (const status of ["VERIFIED", "PENDING"]) {
      (prisma.recruiterProfile as any).findUnique = async () => ({
        id: "rp1",
        companyId: "c1",
        user: { id: "u1", email: "r@acme.dev", name: "Recruiter" },
        company: {
          id: "c1",
          name: "Acme",
          verificationStatus: status,
          verificationDocuments: [],
          recruiterAffiliationProof: {},
        },
      });

      await assert.rejects(
        CompanyService.submitVerification("u1", {
          documents: [{ url: "https://files.example.com/doc.pdf" }],
        }),
        (e: AppError) => e.statusCode === 409,
      );
    }
  });

  it("rejects verification when no documents are supplied and rejects spoofed magic bytes", async () => {
    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rp1",
      companyId: "c1",
      user: { id: "u1", email: "r@acme.dev", name: "Recruiter" },
      company: {
        id: "c1",
        name: "Acme",
        verificationStatus: "DRAFT",
        verificationDocuments: [],
        recruiterAffiliationProof: {},
      },
    });

    await assert.rejects(
      CompanyService.submitVerification("u1", {}),
      (e: AppError) => e.statusCode === 400,
    );

    const fakePdf = {
      originalname: "spoof.pdf",
      mimetype: "application/pdf",
      buffer: Buffer.from("<html>not a pdf</html>"),
    } as Express.Multer.File;

    await assert.rejects(
      CompanyService.submitVerification("u1", {}, [fakePdf]),
      (e: AppError) => e.statusCode === 400,
    );
  });

  it("transitions DRAFT -> PENDING with valid URL documents and notifies admins", async () => {
    let updatedStatus = "";
    let adminNotificationsCount = 0;

    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rp1",
      companyId: "c1",
      user: { id: "u1", email: "r@acme.dev", name: "Recruiter" },
      company: {
        id: "c1",
        name: "Acme",
        verificationStatus: "DRAFT",
        verificationDocuments: [],
        recruiterAffiliationProof: {},
      },
    });

    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        company: {
          update: async ({ data }: any) => {
            updatedStatus = data.verificationStatus;
            return { id: "c1", name: "Acme", verificationStatus: data.verificationStatus };
          },
        },
        user: {
          findMany: async () => [{ id: "admin-1" }],
        },
        notification: {
          createMany: async ({ data }: any) => {
            adminNotificationsCount = data.length;
            return { count: data.length };
          },
        },
      });

    const result = await CompanyService.submitVerification("u1", {
      documents: [{ label: "Trade License", url: "https://files.example.com/tl.pdf" }],
      officialEmail: "hr@acme.dev",
    });

    assert.equal(updatedStatus, "PENDING");
    assert.equal(result.verificationStatus, "PENDING");
    assert.equal(adminNotificationsCount, 1);
  });
});
