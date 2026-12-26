import httpStatus from "http-status";
import type {
  BackgroundJobStatus,
  CompanyVerificationStatus,
  IntegrityReviewVerdict,
  JobStatus,
} from "../../../generated/prisma/client";
import config from "../../config";
import { cloudinary } from "../../lib/cloudinary";
import { transporter } from "../../lib/nodemailer";
import { prisma } from "../../lib/prisma";
import { redisClient } from "../../lib/redis";
import { AppError } from "../../utils/AppError";
import { enqueueCvParsingJob } from "../candidateProfile/cv.worker";
import { enqueueGithubSyncJob } from "../github/github.worker";
import type {
  IAdminJobFilter,
  IBackgroundJobFilter,
  ICompanyVerificationFilter,
  IComponentHealth,
  IIntegrityAuditFilter,
  IModerateJobPayload,
  IRejectCompanyPayload,
  IRequestCompanyInfoPayload,
  IVerifyCompanyPayload,
  JobComplianceFlag,
} from "./admin.interface";

const VALID_VERIFICATION_STATUSES = new Set<CompanyVerificationStatus>([
  "DRAFT",
  "PENDING",
  "NEEDS_MORE_INFO",
  "VERIFIED",
  "REJECTED",
]);

const VALID_BG_STATUSES = new Set<BackgroundJobStatus>([
  "PENDING",
  "PROCESSING",
  "COMPLETED",
  "FAILED",
]);

const VALID_VERDICTS = new Set<IntegrityReviewVerdict>([
  "PENDING",
  "NO_VIOLATION",
  "CONFIRMED_VIOLATION",
]);

const VALID_JOB_STATUSES = new Set<JobStatus>([
  "DRAFT",
  "PENDING_VERIFICATION",
  "ACTIVE",
  "CLOSED",
  "ARCHIVED",
]);

const EXTERNAL_LINK_PATTERN = /(?:https?:\/\/|www\.|mailto:|t\.me\/|wa\.me\/|bit\.ly\/)/i;

const parsePagination = (pageRaw?: string | number, limitRaw?: string | number) => {
  const page = Math.max(1, Number(pageRaw) || 1);
  const limit = Math.min(100, Math.max(1, Number(limitRaw) || 10));
  const skip = (page - 1) * limit;
  return { page, limit, skip };
};

const notifyRecruitersBestEffortEmail = (
  emails: string[],
  subject: string,
  text: string,
) => {
  if (!config.smtp_user || !config.smtp_password || emails.length === 0) return;
  for (const to of emails) {
    void transporter
      .sendMail({
        from: config.email_sender,
        to,
        subject,
        text,
      })
      .catch((err) => {
        console.warn(`[admin] Best-effort email failed for ${to}:`, err);
      });
  }
};

const listCompanyVerifications = async (filters: ICompanyVerificationFilter) => {
  const { page, limit, skip } = parsePagination(filters.page, filters.limit);
  const andConditions: Record<string, unknown>[] = [];

  if (filters.status && filters.status !== "ALL") {
    if (!VALID_VERIFICATION_STATUSES.has(filters.status)) {
      throw new AppError(httpStatus.BAD_REQUEST, "Invalid verification status filter.");
    }
    andConditions.push({ verificationStatus: filters.status });
  } else if (!filters.status) {
    andConditions.push({ verificationStatus: "PENDING" });
  }

  if (filters.searchTerm?.trim()) {
    const term = filters.searchTerm.trim();
    andConditions.push({
      OR: [
        { name: { contains: term, mode: "insensitive" } },
        { website: { contains: term, mode: "insensitive" } },
      ],
    });
  }

  const where = andConditions.length > 0 ? { AND: andConditions } : {};
  const sortOrder = filters.sortOrder === "desc" ? "desc" : "asc";

  const [companies, total] = await Promise.all([
    prisma.company.findMany({
      where,
      skip,
      take: limit,
      orderBy: { updatedAt: sortOrder },
      include: {
        recruiters: {
          select: {
            id: true,
            userId: true,
            name: true,
            user: {
              select: {
                id: true,
                email: true,
                role: true,
                status: true,
              },
            },
          },
        },
        _count: {
          select: {
            recruiters: true,
            jobs: true,
          },
        },
      },
    }),
    prisma.company.count({ where }),
  ]);

  return {
    companies,
    meta: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};

const getCompanyVerificationDetail = async (companyId: string) => {
  const company = await prisma.company.findUnique({
    where: { id: companyId },
    include: {
      recruiters: {
        select: {
          id: true,
          userId: true,
          name: true,
          user: {
            select: {
              id: true,
              name: true,
              email: true,
              role: true,
              status: true,
              emailVerified: true,
              createdAt: true,
            },
          },
        },
      },
      _count: {
        select: {
          recruiters: true,
          jobs: true,
        },
      },
    },
  });

  if (!company) {
    throw new AppError(httpStatus.NOT_FOUND, "Company not found.");
  }

  return company;
};

const transitionCompanyVerification = async (opts: {
  companyId: string;
  targetStatus: "VERIFIED" | "REJECTED" | "NEEDS_MORE_INFO";
  rejectionReason: string | null;
  notificationTitle: string;
  notificationMessage: string;
  emailSubject: string;
}) => {
  const company = await prisma.company.findUnique({
    where: { id: opts.companyId },
    include: {
      recruiters: {
        include: {
          user: {
            select: { id: true, email: true, isDeleted: true, status: true },
          },
        },
      },
    },
  });

  if (!company) {
    throw new AppError(httpStatus.NOT_FOUND, "Company not found.");
  }

  if (company.verificationStatus === "VERIFIED") {
    throw new AppError(httpStatus.CONFLICT, "Company is already verified.");
  }

  if (company.verificationStatus === "DRAFT") {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "Company has not submitted verification documents yet.",
    );
  }

  const activeRecruiters = company.recruiters.filter(
    (r) => !r.user.isDeleted && r.user.status === "ACTIVE",
  );

  const updated = await prisma.$transaction(async (tx) => {
    const updatedCompany = await tx.company.update({
      where: { id: company.id },
      data: {
        verificationStatus: opts.targetStatus,
        rejectionReason: opts.rejectionReason,
      },
      include: {
        _count: {
          select: {
            recruiters: true,
            jobs: true,
          },
        },
      },
    });

    if (activeRecruiters.length > 0) {
      await tx.notification.createMany({
        data: activeRecruiters.map((r) => ({
          userId: r.user.id,
          category: "COMPANY_VERIFICATION",
          title: opts.notificationTitle,
          message: opts.notificationMessage,
          targetUrl: "/recruiter/company",
        })),
      });
    }

    return updatedCompany;
  });

  notifyRecruitersBestEffortEmail(
    activeRecruiters.map((r) => r.user.email),
    opts.emailSubject,
    opts.notificationMessage,
  );

  return updated;
};

const verifyCompany = async (companyId: string, payload?: IVerifyCompanyPayload) => {
  const noteSuffix = payload?.notes ? ` Note: ${payload.notes}` : "";
  return transitionCompanyVerification({
    companyId,
    targetStatus: "VERIFIED",
    rejectionReason: null,
    notificationTitle: "Company Verification Approved",
    notificationMessage: `Your company verification has been approved. You can now publish active job openings.${noteSuffix}`,
    emailSubject: "Company Verification Approved - TalentGraph",
  });
};

const rejectCompany = async (companyId: string, payload: IRejectCompanyPayload) => {
  return transitionCompanyVerification({
    companyId,
    targetStatus: "REJECTED",
    rejectionReason: payload.rejectionReason,
    notificationTitle: "Company Verification Rejected",
    notificationMessage: `Your company verification was rejected. Reason: ${payload.rejectionReason}`,
    emailSubject: "Company Verification Rejected - TalentGraph",
  });
};

const requestCompanyInfo = async (
  companyId: string,
  payload: IRequestCompanyInfoPayload,
) => {
  return transitionCompanyVerification({
    companyId,
    targetStatus: "NEEDS_MORE_INFO",
    rejectionReason: payload.reason,
    notificationTitle: "Additional Verification Info Requested",
    notificationMessage: `An administrator requested additional verification documents: ${payload.reason}`,
    emailSubject: "Additional Company Verification Information Needed - TalentGraph",
  });
};

const listIntegrityAudits = async (filters: IIntegrityAuditFilter) => {
  const { page, limit, skip } = parsePagination(filters.page, filters.limit);
  const where: Record<string, unknown> = {};

  if (filters.verdict) {
    if (!VALID_VERDICTS.has(filters.verdict)) {
      throw new AppError(httpStatus.BAD_REQUEST, "Invalid integrity review verdict filter.");
    }
    where.reviewVerdict = filters.verdict;
  }

  const [attempts, total, bannedCandidatesCount] = await Promise.all([
    prisma.assessmentAttempt.findMany({
      where,
      skip,
      take: limit,
      orderBy: [{ reviewedAt: "desc" }, { startedAt: "desc" }],
      include: {
        application: {
          select: {
            id: true,
            job: {
              select: {
                id: true,
                title: true,
                company: { select: { id: true, name: true } },
              },
            },
            candidate: {
              select: {
                id: true,
                name: true,
                user: {
                  select: {
                    id: true,
                    email: true,
                    isAssessmentBanned: true,
                  },
                },
              },
            },
          },
        },
        snapshots: {
          select: {
            id: true,
            imageUrl: true,
            elapsedSecs: true,
            timestamp: true,
          },
          orderBy: [{ elapsedSecs: "asc" }, { timestamp: "asc" }],
        },
        audioSnapshots: {
          select: {
            id: true,
            audioUrl: true,
            durationSecs: true,
            elapsedSecs: true,
            timestamp: true,
          },
          orderBy: [{ elapsedSecs: "asc" }, { timestamp: "asc" }],
        },
        _count: {
          select: {
            integrityFlags: true,
            snapshots: true,
            audioSnapshots: true,
          },
        },
      },
    }),
    prisma.assessmentAttempt.count({ where }),
    prisma.user.count({
      where: { role: "CANDIDATE", isAssessmentBanned: true, isDeleted: false },
    }),
  ]);

  return {
    audits: attempts,
    summary: {
      bannedCandidatesCount,
    },
    meta: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};

const listBackgroundJobs = async (filters: IBackgroundJobFilter) => {
  const { page, limit, skip } = parsePagination(filters.page, filters.limit);
  const where: Record<string, unknown> = {};

  if (filters.type?.trim()) {
    where.type = filters.type.trim();
  }
  if (filters.correlationId?.trim()) {
    where.correlationId = filters.correlationId.trim();
  }
  if (filters.status) {
    if (!VALID_BG_STATUSES.has(filters.status)) {
      throw new AppError(httpStatus.BAD_REQUEST, "Invalid background job status filter.");
    }
    where.status = filters.status;
  }

  const [jobs, total, groupedCounts] = await Promise.all([
    prisma.backgroundJob.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: "desc" },
    }),
    prisma.backgroundJob.count({ where }),
    prisma.backgroundJob.groupBy({
      by: ["status"],
      _count: { _all: true },
    }),
  ]);

  const counts: Record<BackgroundJobStatus, number> = {
    PENDING: 0,
    PROCESSING: 0,
    COMPLETED: 0,
    FAILED: 0,
  };
  for (const row of groupedCounts) {
    counts[row.status] = row._count._all;
  }

  const allJobsTotal =
    counts.PENDING + counts.PROCESSING + counts.COMPLETED + counts.FAILED;
  const failureRate =
    allJobsTotal > 0 ? Number(((counts.FAILED / allJobsTotal) * 100).toFixed(2)) : 0;

  return {
    jobs,
    telemetry: {
      counts,
      total: allJobsTotal,
      failureRatePercent: failureRate,
    },
    meta: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};

const retryBackgroundJob = async (jobId: string) => {
  const job = await prisma.backgroundJob.findUnique({ where: { id: jobId } });

  if (!job) {
    throw new AppError(httpStatus.NOT_FOUND, "Background job not found.");
  }

  if (job.status !== "FAILED") {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      `Only FAILED background jobs can be retried (current status: ${job.status}).`,
    );
  }

  const updated = await prisma.backgroundJob.update({
    where: { id: jobId },
    data: {
      status: "PENDING",
      retryCount: { increment: 1 },
      errorSummary: null,
      leaseOwner: null,
      attemptToken: null,
      leaseExpiresAt: null,
      heartbeatAt: null,
    },
  });

  if (updated.type === "GITHUB_SYNC") {
    enqueueGithubSyncJob(updated.id);
  } else if (updated.type === "CV_PARSING") {
    enqueueCvParsingJob(updated.id);
  }

  return updated;
};

const probeComponent = async (
  isConfigured: boolean,
  probe: () => Promise<unknown>,
): Promise<IComponentHealth> => {
  if (!isConfigured) {
    return { status: "unconfigured" };
  }
  const start = Date.now();
  try {
    await probe();
    return { status: "up", latencyMs: Date.now() - start };
  } catch (err) {
    return {
      status: "down",
      latencyMs: Date.now() - start,
      error: err instanceof Error ? err.message : "Unknown health check error",
    };
  }
};

const getSystemHealth = async () => {
  const [database, redis, cloudinaryHealth, smtp] = await Promise.all([
    probeComponent(true, () => prisma.$queryRaw`SELECT 1`),
    probeComponent(true, async () => {
      if (!redisClient.isOpen) {
        throw new Error("Redis client is not connected");
      }
      await redisClient.ping();
    }),
    probeComponent(
      Boolean(
        config.cloudinary_cloud_name &&
          config.cloudinary_api_key &&
          config.cloudinary_api_secret,
      ),
      () => cloudinary.api.ping(),
    ),
    probeComponent(Boolean(config.smtp_user && config.smtp_password), () =>
      transporter.verify(),
    ),
  ]);

  const coreHealthy = database.status === "up" && redis.status === "up";
  const allHealthy =
    coreHealthy &&
    cloudinaryHealth.status !== "down" &&
    smtp.status !== "down";

  return {
    status: allHealthy ? "ok" : coreHealthy ? "degraded" : "unhealthy",
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime()),
    components: {
      database,
      redis,
      cloudinary: cloudinaryHealth,
      smtp,
    },
  };
};

const evaluateJobCompliance = (
  job: {
    description: string;
    eligibilityNotes?: string | null;
    closesAt?: Date | string | null;
    company: { verificationStatus: string };
    requirements: Array<{ weight: number }>;
  },
  now: Date = new Date(),
) => {
  const weightSum = Number(
    job.requirements.reduce((sum, req) => sum + req.weight, 0).toFixed(2),
  );
  const companyVerified = job.company.verificationStatus === "VERIFIED";
  const weightsValid =
    job.requirements.length > 0 && Math.abs(weightSum - 100) <= 0.01;
  const hasExternalLinks = EXTERNAL_LINK_PATTERN.test(
    `${job.description} ${job.eligibilityNotes ?? ""}`,
  );
  const deadlineOpen =
    !job.closesAt || new Date(job.closesAt).getTime() > now.getTime();

  const flags: JobComplianceFlag[] = [];
  if (!companyVerified) flags.push("UNVERIFIED_COMPANY");
  if (!weightsValid) flags.push("INVALID_WEIGHTS");
  if (hasExternalLinks) flags.push("EXTERNAL_LINKS");

  return {
    companyVerified,
    weightsValid,
    weightSum,
    hasExternalLinks,
    deadlineOpen,
    flags,
  };
};

const listJobsForModeration = async (filters: IAdminJobFilter) => {
  const page = Math.max(1, Number(filters.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(filters.limit) || 50));
  const skip = (page - 1) * limit;

  const andConditions: Record<string, unknown>[] = [];
  if (filters.status && filters.status !== "ALL") {
    if (!VALID_JOB_STATUSES.has(filters.status)) {
      throw new AppError(httpStatus.BAD_REQUEST, "Invalid job status filter.");
    }
    andConditions.push({ status: filters.status });
  }

  if (filters.searchTerm?.trim()) {
    const term = filters.searchTerm.trim();
    andConditions.push({
      OR: [
        { title: { contains: term, mode: "insensitive" } },
        { description: { contains: term, mode: "insensitive" } },
        { company: { name: { contains: term, mode: "insensitive" } } },
        { recruiter: { name: { contains: term, mode: "insensitive" } } },
        { recruiter: { user: { email: { contains: term, mode: "insensitive" } } } },
      ],
    });
  }

  const where = andConditions.length > 0 ? { AND: andConditions } : {};
  const now = new Date();

  const [
    jobs,
    total,
    activeJobs,
    unverifiedCompanyDrafts,
    archivedOrClosed,
    totalJobs,
  ] = await Promise.all([
    prisma.job.findMany({
      where,
      skip,
      take: limit,
      orderBy: { updatedAt: "desc" },
      select: {
        id: true,
        title: true,
        description: true,
        status: true,
        workArrangement: true,
        location: true,
        jobType: true,
        experienceLevel: true,
        eligibilityNotes: true,
        closesAt: true,
        createdAt: true,
        updatedAt: true,
        company: {
          select: {
            id: true,
            name: true,
            website: true,
            verificationStatus: true,
          },
        },
        recruiter: {
          select: {
            id: true,
            name: true,
            user: {
              select: {
                id: true,
                email: true,
                status: true,
              },
            },
          },
        },
        requirements: {
          select: {
            weight: true,
            minThreshold: true,
            isPreferred: true,
            skill: { select: { name: true } },
          },
          orderBy: [{ isPreferred: "asc" }, { weight: "desc" }],
        },
        _count: {
          select: {
            applications: true,
            requirements: true,
          },
        },
      },
    }),
    prisma.job.count({ where }),
    prisma.job.count({ where: { status: "ACTIVE" } }),
    prisma.job.count({
      where: {
        status: { in: ["DRAFT", "PENDING_VERIFICATION"] },
        company: { verificationStatus: { not: "VERIFIED" } },
      },
    }),
    prisma.job.count({ where: { status: { in: ["CLOSED", "ARCHIVED"] } } }),
    prisma.job.count(),
  ]);

  const enrichedJobs = jobs.map((job) => ({
    ...job,
    compliance: evaluateJobCompliance(job, now),
  }));

  return {
    jobs: enrichedJobs,
    summary: {
      totalJobs,
      activeJobs,
      unverifiedCompanyDrafts,
      archivedOrClosed,
      flaggedOnPage: enrichedJobs.filter((job) => job.compliance.flags.length > 0)
        .length,
    },
    meta: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};

const moderateJob = async (jobId: string, payload: IModerateJobPayload) => {
  const job = await prisma.job.findUnique({
    where: { id: jobId },
    select: {
      id: true,
      title: true,
      status: true,
      company: {
        select: {
          id: true,
          name: true,
          verificationStatus: true,
          recruiters: {
            select: {
              user: {
                select: {
                  id: true,
                  email: true,
                  isDeleted: true,
                  status: true,
                },
              },
            },
          },
        },
      },
      recruiter: {
        select: {
          user: {
            select: {
              id: true,
              email: true,
              isDeleted: true,
              status: true,
            },
          },
        },
      },
      _count: {
        select: {
          requirements: true,
        },
      },
    },
  });

  if (!job) {
    throw new AppError(httpStatus.NOT_FOUND, "Job posting not found.");
  }

  let targetStatus: JobStatus;
  let notificationTitle: string;
  let notificationMessage: string;
  let emailSubject: string;

  if (payload.action === "APPROVE") {
    if (job.company.verificationStatus !== "VERIFIED") {
      throw new AppError(
        httpStatus.BAD_REQUEST,
        "Cannot approve/publish a job for an unverified company.",
      );
    }
    if (job._count.requirements === 0) {
      throw new AppError(
        httpStatus.BAD_REQUEST,
        "Cannot approve/publish a job without skill requirements.",
      );
    }
    targetStatus = "ACTIVE";
    notificationTitle = "Job Posting Approved";
    notificationMessage = `Your job posting "${job.title}" has been approved and is now active. Note: ${payload.reason}`;
    emailSubject = `Job Posting Approved: ${job.title} - TalentGraph`;
  } else if (payload.action === "REQUEST_REVISION") {
    targetStatus = "DRAFT";
    notificationTitle = "Job Posting Revision Requested";
    notificationMessage = `An administrator moved "${job.title}" back to draft for revisions. Reason: ${payload.reason}`;
    emailSubject = `Revision Requested for Job Posting: ${job.title} - TalentGraph`;
  } else {
    targetStatus = "ARCHIVED";
    notificationTitle = "Job Posting Suspended & Archived";
    notificationMessage = `Your job posting "${job.title}" was suspended and archived by an administrator. Reason: ${payload.reason}`;
    emailSubject = `Job Posting Suspended: ${job.title} - TalentGraph`;
  }

  const recipientMap = new Map<string, string>();
  const allRecruiters = [...job.company.recruiters, job.recruiter];
  for (const r of allRecruiters) {
    if (r?.user && !r.user.isDeleted && r.user.status === "ACTIVE") {
      recipientMap.set(r.user.id, r.user.email);
    }
  }
  const recipientEntries = [...recipientMap.entries()];

  const updatedJob = await prisma.$transaction(async (tx) => {
    const updated = await tx.job.update({
      where: { id: job.id },
      data: { status: targetStatus },
      select: {
        id: true,
        title: true,
        status: true,
        updatedAt: true,
      },
    });

    if (recipientEntries.length > 0) {
      await tx.notification.createMany({
        data: recipientEntries.map(([userId]) => ({
          userId,
          category: "JOB_MODERATION",
          title: notificationTitle,
          message: notificationMessage,
          targetUrl: "/recruiter/jobs",
        })),
      });
    }

    return updated;
  });

  notifyRecruitersBestEffortEmail(
    recipientEntries.map(([, email]) => email),
    emailSubject,
    notificationMessage,
  );

  return {
    job: updatedJob,
    action: payload.action,
    notifiedRecruiters: recipientEntries.length,
  };
};

export const AdminService = {
  listCompanyVerifications,
  getCompanyVerificationDetail,
  verifyCompany,
  rejectCompany,
  requestCompanyInfo,
  listIntegrityAudits,
  evaluateJobCompliance,
  listJobsForModeration,
  moderateJob,
  listBackgroundJobs,
  retryBackgroundJob,
  getSystemHealth,
};
