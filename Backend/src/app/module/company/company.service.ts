import crypto from "crypto";
import httpStatus from "http-status";
import type { Prisma } from "../../../generated/prisma/client";
import { deleteFromCloudinary, uploadToCloudinary } from "../../lib/cloudinary";
import { hasValidSignature } from "../../lib/fileSignature";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../utils/AppError";
import type {
  ICreateCompanyPayload,
  IStoredVerificationDocument,
  ISubmitVerificationPayload,
  IUpdateCompanyPayload,
} from "./company.interface";

export const COMPANY_LIMITS = {
  MAX_VERIFICATION_DOCS_TOTAL: 10,
  MAX_EMAIL_LENGTH: 254,
} as const;

/**
 * Pure policy: once a company is VERIFIED, its legal identity fields (`name` and `website`)
 * are locked against recruiter mutation to prevent post-verification impersonation.
 */
export const assertCompanyFieldsMutable = (
  company: { name: string; website: string; verificationStatus: string },
  payload: IUpdateCompanyPayload,
): void => {
  if (company.verificationStatus !== "VERIFIED") {
    return;
  }

  const nameChanged =
    payload.name !== undefined && payload.name.trim() !== company.name;
  const websiteChanged =
    payload.website !== undefined && payload.website.trim() !== company.website;

  if (nameChanged || websiteChanged) {
    throw new AppError(
      httpStatus.FORBIDDEN,
      "Verified company name and website are locked and cannot be modified. Contact an administrator to request a change.",
    );
  }
};

const COMPANY_DETAIL_INCLUDE = {
  _count: {
    select: {
      recruiters: true,
      jobs: true,
    },
  },
} as const;

const createCompany = async (userId: string, payload: ICreateCompanyPayload) => {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { recruiterProfile: true },
  });

  if (!user || user.isDeleted) {
    throw new AppError(httpStatus.NOT_FOUND, "Recruiter account not found.");
  }

  if (user.recruiterProfile) {
    throw new AppError(
      httpStatus.CONFLICT,
      "Your recruiter account is already linked to a company profile.",
    );
  }

  const company = await prisma.$transaction(async (tx) => {
    const createdCompany = await tx.company.create({
      data: {
        name: payload.name,
        description: payload.description ?? "",
        website: payload.website ?? "",
        logoUrl: payload.logoUrl ?? "",
        verificationStatus: "DRAFT",
        recruiters: {
          create: {
            userId: user.id,
            name: user.name,
          },
        },
      },
      include: COMPANY_DETAIL_INCLUDE,
    });

    return createdCompany;
  });

  return company;
};

const getMyCompany = async (userId: string) => {
  const recruiterProfile = await prisma.recruiterProfile.findUnique({
    where: { userId },
    include: {
      company: {
        include: {
          ...COMPANY_DETAIL_INCLUDE,
          recruiters: {
            select: {
              id: true,
              userId: true,
              name: true,
              user: {
                select: {
                  email: true,
                  role: true,
                  status: true,
                  imageUrl: true,
                },
              },
            },
          },
        },
      },
    },
  });

  if (!recruiterProfile || !recruiterProfile.company) {
    throw new AppError(
      httpStatus.NOT_FOUND,
      "No company profile found. Please create a company profile first.",
    );
  }

  return recruiterProfile.company;
};

const updateMyCompany = async (userId: string, payload: IUpdateCompanyPayload) => {
  const recruiterProfile = await prisma.recruiterProfile.findUnique({
    where: { userId },
    select: { id: true, companyId: true },
  });

  if (!recruiterProfile || !recruiterProfile.companyId) {
    throw new AppError(
      httpStatus.NOT_FOUND,
      "No company profile found. Please create a company profile first.",
    );
  }

  const updated = await prisma.$transaction(async (tx) => {
    // Lock Company row FOR UPDATE so verification approval cannot race with a rename/website edit.
    const lockedRows = await tx.$queryRaw<
      Array<{
        id: string;
        name: string;
        website: string;
        verificationStatus: string;
      }>
    >`
      SELECT "id", "name", "website", "verificationStatus"::text AS "verificationStatus"
      FROM "Company"
      WHERE "id" = ${recruiterProfile.companyId}
      FOR UPDATE
    `;

    const lockedCompany = lockedRows[0];
    if (!lockedCompany) {
      throw new AppError(
        httpStatus.NOT_FOUND,
        "No company profile found. Please create a company profile first.",
      );
    }

    assertCompanyFieldsMutable(lockedCompany, payload);

    return tx.company.update({
      where: { id: lockedCompany.id },
      data: {
        ...(payload.name !== undefined ? { name: payload.name } : {}),
        ...(payload.description !== undefined ? { description: payload.description } : {}),
        ...(payload.website !== undefined ? { website: payload.website } : {}),
      },
      include: COMPANY_DETAIL_INCLUDE,
    });
  });

  return updated;
};

const uploadCompanyLogo = async (userId: string, file: Express.Multer.File) => {
  if (!hasValidSignature(file.buffer, file.mimetype)) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "Uploaded file content does not match an allowed image type.",
    );
  }

  const recruiterProfile = await prisma.recruiterProfile.findUnique({
    where: { userId },
    include: { company: true },
  });

  if (!recruiterProfile || !recruiterProfile.company) {
    throw new AppError(
      httpStatus.NOT_FOUND,
      "No company profile found. Please create a company profile first.",
    );
  }

  const uploadResult = await uploadToCloudinary(file.buffer, "company_logos", {
    resource_type: "image",
  });

  const previousPublicId = recruiterProfile.company.logoPublicId;
  const updated = await prisma.company.update({
    where: { id: recruiterProfile.companyId },
    data: {
      logoUrl: uploadResult.secure_url,
      logoPublicId: uploadResult.public_id,
    },
    include: COMPANY_DETAIL_INCLUDE,
  });

  if (previousPublicId && previousPublicId !== uploadResult.public_id) {
    await deleteFromCloudinary(previousPublicId, "image");
  }

  return updated;
};

const submitVerification = async (
  userId: string,
  payload: ISubmitVerificationPayload,
  files: Express.Multer.File[] = [],
) => {
  const recruiterProfile = await prisma.recruiterProfile.findUnique({
    where: { userId },
    include: {
      company: true,
      user: { select: { id: true, email: true, name: true } },
    },
  });

  if (!recruiterProfile || !recruiterProfile.company) {
    throw new AppError(
      httpStatus.NOT_FOUND,
      "No company profile found. Please create a company profile first.",
    );
  }

  const company = recruiterProfile.company;
  if (company.verificationStatus === "VERIFIED") {
    throw new AppError(httpStatus.CONFLICT, "Company is already verified.");
  }
  if (company.verificationStatus === "PENDING") {
    throw new AppError(
      httpStatus.CONFLICT,
      "Verification submission is already pending admin review.",
    );
  }

  // Verify every uploaded file's magic bytes before uploading anything to Cloudinary.
  for (const file of files) {
    if (!hasValidSignature(file.buffer, file.mimetype)) {
      throw new AppError(
        httpStatus.BAD_REQUEST,
        `File "${file.originalname}" content does not match its declared type.`,
      );
    }
  }

  const existingDocs = Array.isArray(company.verificationDocuments)
    ? (company.verificationDocuments as unknown as IStoredVerificationDocument[])
    : [];

  const incomingCount = files.length + (payload.documents?.length ?? 0);
  const projectedTotalDocs =
    company.verificationStatus === "NEEDS_MORE_INFO"
      ? existingDocs.length + incomingCount
      : incomingCount > 0
        ? incomingCount
        : existingDocs.length;

  if (projectedTotalDocs > COMPANY_LIMITS.MAX_VERIFICATION_DOCS_TOTAL) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      `At most ${COMPANY_LIMITS.MAX_VERIFICATION_DOCS_TOTAL} verification documents can be attached in total.`,
    );
  }

  const uploadedDocs: IStoredVerificationDocument[] = [];
  for (let i = 0; i < files.length; i += 1) {
    const file = files[i]!;
    const resourceType = file.mimetype === "application/pdf" ? "raw" : "image";
    const uploaded = await uploadToCloudinary(file.buffer, "company_verifications", {
      resource_type: resourceType,
    });
    uploadedDocs.push({
      id: crypto.randomUUID(),
      label: payload.documentLabels?.[i] || file.originalname || `Document ${i + 1}`,
      url: uploaded.secure_url,
      publicId: uploaded.public_id,
      resourceType,
      fileName: file.originalname,
      mimeType: file.mimetype,
      uploadedAt: new Date().toISOString(),
    });
  }

  const urlDocs: IStoredVerificationDocument[] = (payload.documents ?? []).map(
    (doc, index) => ({
      id: crypto.randomUUID(),
      label: doc.label || `Document ${uploadedDocs.length + index + 1}`,
      url: doc.url,
      fileName: doc.fileName || doc.label || "external-document",
      uploadedAt: new Date().toISOString(),
    }),
  );

  const newDocs = [...uploadedDocs, ...urlDocs];
  const mergedDocs =
    company.verificationStatus === "NEEDS_MORE_INFO"
      ? [...existingDocs, ...newDocs]
      : newDocs.length > 0
        ? newDocs
        : existingDocs;

  if (mergedDocs.length === 0) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "At least one verification document (file upload or URL) is required.",
    );
  }

  const existingProof =
    company.recruiterAffiliationProof &&
    typeof company.recruiterAffiliationProof === "object" &&
    !Array.isArray(company.recruiterAffiliationProof)
      ? (company.recruiterAffiliationProof as Record<string, unknown>)
      : {};

  const mergedAffiliationProof: Record<string, unknown> = {
    ...existingProof,
    ...(payload.recruiterAffiliationProof ?? {}),
    ...(payload.officialEmail ? { officialEmail: payload.officialEmail } : {}),
    ...(payload.registrationReference
      ? { registrationReference: payload.registrationReference }
      : {}),
    ...(payload.affiliationRole ? { affiliationRole: payload.affiliationRole } : {}),
    ...(payload.notes ? { notes: payload.notes } : {}),
    submittedByUserId: recruiterProfile.user.id,
    submittedByEmail: recruiterProfile.user.email,
    submittedAt: new Date().toISOString(),
  };

  const updated = await prisma.$transaction(async (tx) => {
    const updatedCompany = await tx.company.update({
      where: { id: company.id },
      data: {
        verificationStatus: "PENDING",
        rejectionReason: null,
        verificationDocuments: mergedDocs as unknown as Prisma.InputJsonValue,
        recruiterAffiliationProof:
          mergedAffiliationProof as unknown as Prisma.InputJsonValue,
      },
      include: COMPANY_DETAIL_INCLUDE,
    });

    const admins = await tx.user.findMany({
      where: { role: "SYSTEM_ADMIN", isDeleted: false, status: "ACTIVE" },
      select: { id: true },
    });

    if (admins.length > 0) {
      await tx.notification.createMany({
        data: admins.map((admin) => ({
          userId: admin.id,
          category: "COMPANY_VERIFICATION",
          title: `Verification Submitted: ${updatedCompany.name}`,
          message: `${recruiterProfile.user.name} submitted verification documents for ${updatedCompany.name}.`,
          targetUrl: "/admin/company-verification",
        })),
      });
    }

    return updatedCompany;
  });

  return updated;
};

export const CompanyService = {
  createCompany,
  getMyCompany,
  updateMyCompany,
  uploadCompanyLogo,
  submitVerification,
};
