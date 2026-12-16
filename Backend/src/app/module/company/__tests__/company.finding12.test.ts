import "../../../../test/setup";
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { prisma } from "../../../lib/prisma";
import { AppError } from "../../../utils/AppError";
import { CompanyService } from "../company.service";
import { CompanyValidation } from "../company.validation";

describe("Finding 12: Company verification identity lock & verification doc limits", () => {
  const origRecruiterFind = prisma.recruiterProfile.findUnique;
  const origCompanyUpdate = prisma.company.update;
  const origTransaction = prisma.$transaction;

  afterEach(() => {
    (prisma.recruiterProfile as any).findUnique = origRecruiterFind;
    (prisma.company as any).update = origCompanyUpdate;
    (prisma as any).$transaction = origTransaction;
  });

  const mockCompanyUpdate = (company: {
    id: string;
    name: string;
    website: string;
    description: string;
    verificationStatus: string;
  }) => {
    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rp1",
      companyId: company.id,
      company,
    });
    (prisma.company as any).update = async ({ data }: any) => ({
      ...company,
      ...data,
    });
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        $queryRaw: async () => [company],
        company: {
          update: async ({ data }: any) => ({
            ...company,
            ...data,
          }),
        },
      });
  };

  it("locks name and website with 403 once company is VERIFIED, while still allowing description updates", async () => {
    mockCompanyUpdate({
      id: "c1",
      name: "Verified Acme Corp",
      website: "https://acme.example.com",
      description: "Old bio",
      verificationStatus: "VERIFIED",
    });

    // Renaming verified company -> 403
    await assert.rejects(
      CompanyService.updateMyCompany("u1", { name: "Impersonated Google Inc" }),
      (e: unknown) => e instanceof AppError && e.statusCode === 403,
    );

    // Changing website on verified company -> 403
    await assert.rejects(
      CompanyService.updateMyCompany("u1", { website: "https://google.com" }),
      (e: unknown) => e instanceof AppError && e.statusCode === 403,
    );

    // Clearing website on verified company -> 403
    await assert.rejects(
      CompanyService.updateMyCompany("u1", { website: "" }),
      (e: unknown) => e instanceof AppError && e.statusCode === 403,
    );

    // Updating description on verified company -> allowed (200)
    const updatedDesc = await CompanyService.updateMyCompany("u1", {
      description: "Updated engineering bio",
    });
    assert.equal(updatedDesc.description, "Updated engineering bio");

    // Submitting unchanged name/website alongside new description -> allowed (200)
    const unchangedIdentity = await CompanyService.updateMyCompany("u1", {
      name: "Verified Acme Corp",
      website: "https://acme.example.com",
      description: "Another bio update",
    });
    assert.equal(unchangedIdentity.description, "Another bio update");
  });

  it("allows changing name and website before VERIFIED (DRAFT, NEEDS_MORE_INFO, REJECTED)", async () => {
    for (const status of ["DRAFT", "NEEDS_MORE_INFO", "REJECTED"]) {
      mockCompanyUpdate({
        id: "c1",
        name: "Draft Corp",
        website: "https://draft.example.com",
        description: "",
        verificationStatus: status,
      });

      const res = await CompanyService.updateMyCompany("u1", {
        name: "Renamed Corp",
        website: "https://renamed.example.com",
      });
      assert.equal(res.name, "Renamed Corp");
      assert.equal(res.website, "https://renamed.example.com");
    }
  });

  it("BVA: enforces MAX_VERIFICATION_DOCS_TOTAL (10) across NEEDS_MORE_INFO cycles and MAX_EMAIL_LENGTH (254)", async () => {
    const existing8 = Array.from({ length: 8 }, (_, i) => ({
      id: `doc-${i}`,
      label: `Doc ${i}`,
      url: `https://files.example.com/${i}.pdf`,
      fileName: `${i}.pdf`,
      uploadedAt: "2026-01-01T00:00:00.000Z",
    }));

    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rp1",
      companyId: "c1",
      user: { id: "u1", email: "r@acme.dev", name: "Recruiter" },
      company: {
        id: "c1",
        name: "Acme",
        verificationStatus: "NEEDS_MORE_INFO",
        verificationDocuments: existing8,
        recruiterAffiliationProof: {},
      },
    });

    // 8 existing + 3 new = 11 > 10 -> 400
    await assert.rejects(
      CompanyService.submitVerification("u1", {
        documents: [
          { url: "https://files.example.com/a.pdf" },
          { url: "https://files.example.com/b.pdf" },
          { url: "https://files.example.com/c.pdf" },
        ],
      }),
      (e: unknown) => e instanceof AppError && e.statusCode === 400,
    );

    // Email length 255 (> 254) rejected by Zod
    const tooLongEmail = `${"a".repeat(245)}@example.com`; // 257 chars
    assert.equal(
      CompanyValidation.submitVerificationZodSchema.safeParse({
        officialEmail: tooLongEmail,
      }).success,
      false,
    );
  });
});
