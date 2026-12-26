import type { Prisma } from "../../../generated/prisma/client";
import httpStatus from "http-status";
import {
  buildRawCvPublicId,
  deleteFromCloudinary,
  downloadCloudinaryOrRemoteFile,
  uploadToCloudinary,
} from "../../lib/cloudinary";
import { hasValidSignature } from "../../lib/fileSignature";
import { prisma } from "../../lib/prisma";
import { type Clock, systemClock } from "../../shared/clock";
import { AppError } from "../../utils/AppError";
import {
  computeQuotaWindow,
  getDhakaMonthDetails,
  getMonthlySyncLimit,
} from "../github/github.helpers";
import { syncExpiredSubscriptionsForCandidate } from "../payment/payment.service";
import { enqueueCvParsingJob } from "./cv.worker";
import type {
  ICandidateProfileResponse,
  IUpdateCandidateProfilePayload,
} from "./candidateProfile.interface";

export interface ICvStorage {
  uploadRaw(
    buffer: Buffer,
    folder: string,
    options?: Record<string, unknown>,
  ): Promise<{ secure_url: string; public_id: string }>;
  deleteRaw(publicId: string): Promise<void>;
}

const defaultCvStorage: ICvStorage = {
  uploadRaw: (buffer, folder, options = {}) =>
    uploadToCloudinary(buffer, folder, { resource_type: "raw", ...options }),
  deleteRaw: (publicId) => deleteFromCloudinary(publicId, "raw"),
};

const isPrismaUniqueError = (err: unknown): boolean =>
  Boolean(
    err &&
      typeof err === "object" &&
      "code" in err &&
      (err as { code?: string }).code === "P2002",
  );

const formatCandidateProfile = (
  user: { id: string; name: string; email: string; imageUrl: string },
  profile: {
    id: string;
    name: string;
    headline: string;
    education: unknown;
    links: unknown;
    cvUrl: string;
    subscriptionTier: ICandidateProfileResponse["subscriptionTier"];
    githubSyncCount: number;
    githubSyncResetAt: Date | null;
    skills: Array<{
      skillId: string;
      overallScore: number;
      skill: { name: string; category: string };
      evidence: unknown[];
    }>;
  },
  now: Date = systemClock.now(),
): ICandidateProfileResponse => {
  const { nextResetDate } = getDhakaMonthDetails(now);
  const quotaWindow = computeQuotaWindow(
    profile.githubSyncCount,
    profile.githubSyncResetAt,
    now,
    nextResetDate,
  );
  const verifiedSkills = profile.skills
    .filter((s) => Array.isArray(s.evidence) && s.evidence.length > 0)
    .map((s) => ({
      id: s.skillId,
      name: s.skill.name,
      category: s.skill.category,
      overallScore: s.overallScore,
      evidenceCount: s.evidence.length,
    }));

  const syncLimit = getMonthlySyncLimit(profile.subscriptionTier);
  return {
    id: profile.id,
    userId: user.id,
    name: profile.name || user.name,
    email: user.email,
    imageUrl: user.imageUrl,
    headline: profile.headline,
    education: profile.education,
    links: profile.links,
    cvUrl: profile.cvUrl,
    subscriptionTier: profile.subscriptionTier,
    syncQuota: {
      total: syncLimit,
      used: quotaWindow.used,
      remaining: Math.max(0, syncLimit - quotaWindow.used),
      resetAt: quotaWindow.resetAt,
    },
    verifiedSkills,
  };
};

const getCandidateProfile = async (
  userId: string,
  deps?: { clock?: Clock },
): Promise<ICandidateProfileResponse> => {
  const now = (deps?.clock ?? systemClock).now();
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      candidateProfile: {
        include: {
          skills: {
            where: { evidence: { some: {} } },
            include: {
              skill: true,
              evidence: true,
            },
          },
        },
      },
    },
  });

  if (!user || user.isDeleted) {
    throw new AppError(httpStatus.NOT_FOUND, "Candidate not found.");
  }

  let profile = user.candidateProfile;
  if (!profile) {
    profile = await prisma.candidateProfile.create({
      data: {
        userId: user.id,
        name: user.name,
      },
      include: {
        skills: {
          where: { evidence: { some: {} } },
          include: {
            skill: true,
            evidence: true,
          },
        },
      },
    });
  }

  if (
    profile.subscriptionTier !== "FREE" &&
    typeof prisma.subscription?.findMany === "function"
  ) {
    profile.subscriptionTier = await syncExpiredSubscriptionsForCandidate(profile.id, now);
  }

  return formatCandidateProfile(user, profile, now);
};

const updateCandidateProfile = async (
  userId: string,
  payload: IUpdateCandidateProfilePayload,
  deps?: { clock?: Clock },
): Promise<ICandidateProfileResponse> => {
  const now = (deps?.clock ?? systemClock).now();
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, email: true, imageUrl: true, isDeleted: true },
  });

  if (!user || user.isDeleted) {
    throw new AppError(httpStatus.NOT_FOUND, "Candidate not found.");
  }

  const existingProfile = await prisma.candidateProfile.findUnique({
    where: { userId },
  });

  if (!existingProfile) {
    await prisma.candidateProfile.create({
      data: {
        userId,
        name: user.name,
      },
    });
  }

  const updatedProfile = await prisma.candidateProfile.update({
    where: { userId },
    data: {
      ...(payload.headline !== undefined ? { headline: payload.headline } : {}),
      ...(payload.education !== undefined
        ? { education: payload.education as unknown as Prisma.InputJsonValue }
        : {}),
      ...(payload.links !== undefined
        ? { links: payload.links as unknown as Prisma.InputJsonValue }
        : {}),
    },
    include: {
      skills: {
        where: { evidence: { some: {} } },
        include: {
          skill: true,
          evidence: true,
        },
      },
    },
  });

  return formatCandidateProfile(user, updatedProfile, now);
};

const buildCvReferenceWhere = (
  candidateId: string,
  cvUrl: string,
  cvPublicId: string,
): Prisma.ApplicationWhereInput | null => {
  const cvConditions: Prisma.ApplicationWhereInput[] = [];
  if (cvUrl) {
    cvConditions.push({ cvSnapshotUrl: cvUrl });
  }
  if (cvPublicId) {
    cvConditions.push({ cvSnapshotUrl: { contains: cvPublicId } });
  }
  if (cvConditions.length === 0) {
    return null;
  }
  return {
    candidateId,
    OR: cvConditions,
  };
};

/**
 * Idempotent CV asset cleanup: acquires the CandidateProfile row lock, rechecks
 * both the live profile pointer and every Application.cvSnapshotUrl reference,
 * and only deletes from external storage AFTER commit when zero references remain.
 */
const cleanupUnreferencedCvAsset = async (
  candidateId: string,
  cvUrl: string,
  cvPublicId: string,
  storage: ICvStorage = defaultCvStorage,
): Promise<boolean> => {
  if (!cvPublicId) return false;

  const shouldDelete = await prisma.$transaction(async (tx) => {
    const lockedRows = await tx.$queryRaw<
      Array<{ id: string; cvUrl: string; cvPublicId: string }>
    >`
      SELECT "id", "cvUrl", "cvPublicId"
      FROM "CandidateProfile"
      WHERE "id" = ${candidateId}
      FOR UPDATE
    `;
    const locked = lockedRows[0];
    if (!locked) return false;

    if (
      locked.cvPublicId === cvPublicId ||
      (cvUrl && locked.cvUrl === cvUrl)
    ) {
      return false;
    }

    const refWhere = buildCvReferenceWhere(candidateId, cvUrl, cvPublicId);
    if (!refWhere) return false;

    const refCount = await tx.application.count({ where: refWhere });
    return refCount === 0;
  });

  if (!shouldDelete) return false;
  await storage.deleteRaw(cvPublicId);
  return true;
};

const resolveCvExtension = (file: Express.Multer.File): "pdf" | "docx" => {
  if (
    file.mimetype ===
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ) {
    return "docx";
  }
  if (file.mimetype === "application/pdf") {
    return "pdf";
  }
  return (file.originalname || "").trim().toLowerCase().endsWith(".docx")
    ? "docx"
    : "pdf";
};

const derivePreferredCvName = (
  cvUrl: string,
  candidateName?: string | null,
): string => {
  const fallbackBase =
    (candidateName || "")
      .trim()
      .replace(/[^a-zA-Z0-9_-]+/g, "_")
      .replace(/_+/g, "_")
      .replace(/^[_-]+|[_-]+$/g, "")
      .slice(0, 60) || "Candidate";

  let lastSegment = "";
  try {
    const parsed = new URL(cvUrl);
    const parts = parsed.pathname.split("/").filter(Boolean);
    lastSegment = decodeURIComponent(parts[parts.length - 1] ?? "");
  } catch {
    const withoutQuery = cvUrl.split(/[?#]/)[0] ?? "";
    const parts = withoutQuery.split("/").filter(Boolean);
    lastSegment = parts[parts.length - 1] ?? "";
  }

  const extMatch = lastSegment.match(/^(.+)\.(pdf|docx|doc)$/i);
  if (extMatch?.[1]) {
    const cleaned = extMatch[1].replace(/_[0-9a-f]{8}$/i, "").trim();
    if (cleaned) {
      return cleaned;
    }
  }

  return `${fallbackBase}_CV`;
};

const uploadCV = async (
  userId: string,
  file: Express.Multer.File,
  deps?: { storage?: ICvStorage },
) => {
  const storage = deps?.storage ?? defaultCvStorage;

  if (!hasValidSignature(file.buffer, file.mimetype)) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "Uploaded file content does not match its declared PDF/DOCX type.",
    );
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { candidateProfile: true },
  });

  if (!user || user.isDeleted) {
    throw new AppError(httpStatus.NOT_FOUND, "Candidate not found.");
  }

  let profile = user.candidateProfile;
  if (!profile) {
    try {
      profile = await prisma.candidateProfile.create({
        data: {
          userId: user.id,
          name: user.name,
        },
      });
    } catch (err) {
      if (!isPrismaUniqueError(err)) throw err;
      profile = await prisma.candidateProfile.findUnique({
        where: { userId: user.id },
      });
      if (!profile) throw err;
    }
  }

  // Upload outside any database transaction so we never hold locks across network calls.
  const cvExtension = resolveCvExtension(file);
  const uploadResult = await storage.uploadRaw(file.buffer, "candidate_cvs", {
    resource_type: "raw",
    public_id: buildRawCvPublicId(
      file.originalname || "candidate_cv",
      cvExtension,
    ),
  });

  let txResult: {
    backgroundJob: { id: string; status: string };
    previousCvPublicId: string;
    shouldDeletePrevious: boolean;
  };

  try {
    txResult = await prisma.$transaction(async (tx) => {
      // Lock CandidateProfile row (same lock acquired by applyToJob when snapshotting cvUrl)
      // so concurrent apply vs CV replace is strictly serialized at the database level.
      const lockedRows = await tx.$queryRaw<
        Array<{ id: string; cvUrl: string; cvPublicId: string }>
      >`
        SELECT "id", "cvUrl", "cvPublicId"
        FROM "CandidateProfile"
        WHERE "id" = ${profile.id}
        FOR UPDATE
      `;

      const lockedProfile = lockedRows[0];
      if (!lockedProfile) {
        throw new AppError(httpStatus.NOT_FOUND, "Candidate profile not found.");
      }

      const previousCvUrl = lockedProfile.cvUrl?.trim() || "";
      const previousCvPublicId = lockedProfile.cvPublicId?.trim() || "";

      const updatedProfile = await tx.candidateProfile.update({
        where: { id: lockedProfile.id },
        data: {
          cvUrl: uploadResult.secure_url,
          cvPublicId: uploadResult.public_id,
        },
      });

      let shouldDeletePrevious = false;
      if (
        previousCvPublicId &&
        previousCvPublicId !== uploadResult.public_id &&
        previousCvUrl !== uploadResult.secure_url
      ) {
        const refWhere = buildCvReferenceWhere(
          lockedProfile.id,
          previousCvUrl,
          previousCvPublicId,
        );
        const refCount = refWhere
          ? await tx.application.count({ where: refWhere })
          : 0;
        shouldDeletePrevious = refCount === 0;
      }

      const backgroundJob = await tx.backgroundJob.create({
        data: {
          type: "CV_PARSING",
          status: "PENDING",
          correlationId: updatedProfile.id,
          payload: {
            candidateId: updatedProfile.id,
            userId: user.id,
            cvUrl: uploadResult.secure_url,
            cvPublicId: uploadResult.public_id,
            fileName: file.originalname,
            fileSize: file.size,
            mimeType: file.mimetype,
          },
        },
      });

      return {
        backgroundJob,
        previousCvPublicId,
        shouldDeletePrevious,
      };
    });
  } catch (err) {
    // Best-effort cleanup of newly uploaded orphaned asset outside the aborted transaction.
    void storage.deleteRaw(uploadResult.public_id).catch(() => {});
    throw err;
  }

  // Delete previous unreferenced CV only AFTER commit (never inside the DB transaction).
  if (txResult.shouldDeletePrevious && txResult.previousCvPublicId) {
    await storage.deleteRaw(txResult.previousCvPublicId);
  }

  enqueueCvParsingJob(txResult.backgroundJob.id, {
    buffer: file.buffer,
    mimeType: file.mimetype,
    fileName: file.originalname,
  });

  return {
    cvUrl: uploadResult.secure_url,
    jobId: txResult.backgroundJob.id,
    status: txResult.backgroundJob.status,
  };
};

const getCVStatus = async (userId: string) => {
  const profile = await prisma.candidateProfile.findUnique({
    where: { userId },
  });

  if (!profile) {
    throw new AppError(httpStatus.NOT_FOUND, "Candidate profile not found.");
  }

  const latestJob = await prisma.backgroundJob.findFirst({
    where: {
      type: "CV_PARSING",
      correlationId: profile.id,
    },
    orderBy: { createdAt: "desc" },
  });

  const activeCvUrl = profile.cvUrl?.trim() || "";
  const latestPayload =
    latestJob?.payload &&
    typeof latestJob.payload === "object" &&
    !Array.isArray(latestJob.payload)
      ? (latestJob.payload as Record<string, unknown>)
      : null;
  const latestJobCvUrl =
    typeof latestPayload?.cvUrl === "string" ? latestPayload.cvUrl.trim() : "";

  if (
    !latestJob ||
    (activeCvUrl && latestJobCvUrl && latestJobCvUrl !== activeCvUrl)
  ) {
    return {
      jobId: null,
      status: "NOT_UPLOADED",
      cvUrl: activeCvUrl || null,
      errorSummary: null,
      createdAt: null,
      updatedAt: null,
    };
  }

  return {
    jobId: latestJob.id,
    status: latestJob.status,
    cvUrl: profile.cvUrl,
    errorSummary: latestJob.errorSummary,
    createdAt: latestJob.createdAt,
    updatedAt: latestJob.updatedAt,
  };
};

const getCandidateProfileCv = async (userId: string) => {
  const profile = await prisma.candidateProfile.findUnique({
    where: { userId },
    select: {
      id: true,
      name: true,
      cvUrl: true,
    },
  });

  const activeCvUrl = profile?.cvUrl?.trim() || "";
  if (!profile || !activeCvUrl) {
    throw new AppError(httpStatus.NOT_FOUND, "No CV has been uploaded yet.");
  }

  const preferredName = derivePreferredCvName(activeCvUrl, profile.name);
  try {
    return await downloadCloudinaryOrRemoteFile(activeCvUrl, { preferredName });
  } catch {
    throw new AppError(
      httpStatus.BAD_GATEWAY,
      "Failed to retrieve candidate CV document.",
    );
  }
};

const getParsedCV = async (userId: string) => {
  const profile = await prisma.candidateProfile.findUnique({
    where: { userId },
    include: {
      skills: {
        where: { evidence: { some: {} } },
        include: {
          skill: true,
          evidence: true,
        },
      },
    },
  });

  if (!profile) {
    throw new AppError(httpStatus.NOT_FOUND, "Candidate profile not found.");
  }

  const latestJob = await prisma.backgroundJob.findFirst({
    where: {
      type: "CV_PARSING",
      correlationId: profile.id,
    },
    orderBy: { createdAt: "desc" },
  });

  if (!latestJob) {
    throw new AppError(httpStatus.NOT_FOUND, "No CV has been uploaded yet.");
  }

  if (latestJob.status === "PENDING" || latestJob.status === "PROCESSING") {
    return {
      status: latestJob.status,
      message: "CV parsing is currently in progress. Please check back shortly.",
      parsedData: null,
    };
  }

  if (latestJob.status === "FAILED") {
    return {
      status: latestJob.status,
      message:
        latestJob.errorSummary || "CV parsing failed. Please re-upload your CV.",
      parsedData: null,
    };
  }

  const payload = (latestJob.payload || {}) as Record<string, unknown>;
  const parsedData = (payload.parsedData || {
    skills:
      payload.skills ||
      profile.skills.map((s) => ({
        name: s.skill.name,
        category: s.skill.category,
        score: s.overallScore,
      })),
    experience: payload.experience || [],
    education: payload.education || profile.education,
    projects: payload.projects || [],
  }) as Record<string, unknown>;

  return {
    status: latestJob.status,
    parsedData,
  };
};

export const CandidateProfileService = {
  getCandidateProfile,
  updateCandidateProfile,
  uploadCV,
  cleanupUnreferencedCvAsset,
  getCVStatus,
  getCandidateProfileCv,
  getParsedCV,
};
