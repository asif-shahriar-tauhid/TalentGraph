import { randomUUID } from "crypto";
import httpStatus from "http-status";
import type { ApplicationStatus, Prisma } from "../../../generated/prisma/client";
import {
  downloadCloudinaryOrRemoteFile,
  uploadToCloudinary,
} from "../../lib/cloudinary";
import { hasValidSignature } from "../../lib/fileSignature";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../utils/AppError";
import { NotificationService } from "../notification/notification.service";
import {
  getCandidateIntegrityHistory,
  getCandidateIntegritySummaryMap,
  summarizeCandidateIntegrity,
} from "../assessment/candidateIntegrity.helper";
import {
  MIN_COHORT_REQUIRED,
  computeAnonymizedPercentile,
} from "../skill/skill.helpers";
import { computeDeterministicMatch } from "./application.helpers";
import type {
  IApplicantFilter,
  ICandidateApplicationFilter,
  ICreateApplicationPayload,
  IUpdateApplicationStatusPayload,
} from "./application.interface";

const VALID_APPLICATION_STATUSES = new Set<ApplicationStatus>([
  "APPLIED",
  "ASSESSMENT_PENDING",
  "UNDER_REVIEW",
  "SHORTLISTED",
  "INTERVIEW",
  "REJECTED",
]);

const parsePagination = (pageRaw?: string | number, limitRaw?: string | number) => {
  const page = Math.max(1, Number(pageRaw) || 1);
  const limit = Math.min(100, Math.max(1, Number(limitRaw) || 20));
  const skip = (page - 1) * limit;
  return { page, limit, skip };
};

const getCandidateProfileOrCreate = async (userId: string) => {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, isDeleted: true },
  });

  if (!user || user.isDeleted) {
    throw new AppError(httpStatus.NOT_FOUND, "Candidate not found.");
  }

  let profile = await prisma.candidateProfile.findUnique({
    where: { userId: user.id },
    include: {
      skills: {
        include: {
          evidence: { select: { type: true } },
        },
      },
    },
  });

  if (!profile) {
    profile = await prisma.candidateProfile.create({
      data: { userId: user.id, name: user.name },
      include: {
        skills: {
          include: {
            evidence: { select: { type: true } },
          },
        },
      },
    });
  }

  return profile;
};

const getRecruiterCompanyId = async (userId: string) => {
  const recruiter = await prisma.recruiterProfile.findUnique({
    where: { userId },
    select: { id: true, companyId: true },
  });

  if (!recruiter || !recruiter.companyId) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "You must be linked to a company profile to manage applicants.",
    );
  }

  return recruiter;
};

const computePercentilesForApplication = async (
  candidateId: string,
  requirements: Array<{ skillId: string; skill: { name: string } }>,
) => {
  const skillIds = requirements.map((r) => r.skillId);
  if (skillIds.length === 0) {
    return { hasEnoughCohortData: false, percentiles: [] };
  }

  const [candidateSkills, cohortRecords] = await Promise.all([
    prisma.candidateSkill.findMany({
      where: { candidateId, skillId: { in: skillIds } },
      include: { evidence: { select: { id: true } } },
    }),
    prisma.candidateSkill.findMany({
      where: { skillId: { in: skillIds }, evidence: { some: {} } },
      select: { skillId: true, overallScore: true },
    }),
  ]);

  const scoreBySkill = new Map<string, number>();
  for (const cs of candidateSkills) {
    if (cs.evidence.length > 0) {
      scoreBySkill.set(cs.skillId, cs.overallScore);
    }
  }

  const cohortBySkill = new Map<string, number[]>();
  for (const row of cohortRecords) {
    const list = cohortBySkill.get(row.skillId) ?? [];
    list.push(row.overallScore);
    cohortBySkill.set(row.skillId, list);
  }

  const percentiles = requirements.map((req) =>
    computeAnonymizedPercentile(
      req.skillId,
      req.skill.name,
      scoreBySkill.get(req.skillId) ?? 0,
      cohortBySkill.get(req.skillId) ?? [],
      MIN_COHORT_REQUIRED,
    ),
  );

  return {
    hasEnoughCohortData: percentiles.some((p) => p.isAvailable),
    percentiles,
  };
};

const buildSafeCvPublicId = (file: Express.Multer.File): string => {
  const lowerOriginal = (file.originalname || "").trim().toLowerCase();
  const ext =
    file.mimetype === "application/pdf"
      ? ".pdf"
      : file.mimetype ===
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        ? ".docx"
        : lowerOriginal.endsWith(".docx")
          ? ".docx"
          : ".pdf";

  const baseRaw =
    (file.originalname || "cv")
      .split(/[/\\]/)
      .pop()
      ?.replace(/\.(pdf|docx)$/i, "") ?? "cv";

  const safeBase =
    baseRaw
      .replace(/[^a-zA-Z0-9_-]+/g, "_")
      .replace(/^[_-]+|[_-]+$/g, "")
      .slice(0, 60) || "cv";

  return `${safeBase}_${randomUUID().slice(0, 8)}${ext}`;
};

const applyToJob = async (
  userId: string,
  payload: ICreateApplicationPayload,
  file?: Express.Multer.File,
) => {
  const profile = await getCandidateProfileOrCreate(userId);

  const job = await prisma.job.findFirst({
    where: {
      id: payload.jobId,
      status: "ACTIVE",
      company: { verificationStatus: "VERIFIED" },
    },
    include: {
      company: { select: { id: true, name: true, logoUrl: true } },
      recruiter: { select: { userId: true } },
      requirements: {
        include: {
          skill: { select: { id: true, name: true, category: true } },
        },
      },
    },
  });

  if (!job) {
    throw new AppError(httpStatus.NOT_FOUND, "Active job opening not found.");
  }

  const existing = await prisma.application.findUnique({
    where: {
      jobId_candidateId: {
        jobId: job.id,
        candidateId: profile.id,
      },
    },
    select: { id: true },
  });

  if (existing) {
    throw new AppError(
      httpStatus.CONFLICT,
      "You have already applied to this job opening.",
    );
  }

  let cvSnapshotUrl = profile.cvUrl?.trim() || "";
  if (file) {
    if (!hasValidSignature(file.buffer, file.mimetype)) {
      throw new AppError(
        httpStatus.BAD_REQUEST,
        "Uploaded CV content does not match its declared PDF/DOCX type.",
      );
    }
    const uploaded = await uploadToCloudinary(file.buffer, "application_cvs", {
      resource_type: "raw",
      public_id: buildSafeCvPublicId(file),
    });
    cvSnapshotUrl = uploaded.secure_url;
  }

  if (!cvSnapshotUrl) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "A saved CV on your profile (or an uploaded CV file) is required before applying.",
    );
  }

  const { matchScore, perSkillBreakdown } = computeDeterministicMatch(
    job.requirements,
    profile.skills,
  );

  const initialStatus: ApplicationStatus = job.assessmentId
    ? "ASSESSMENT_PENDING"
    : "APPLIED";

  const application = await prisma.application.create({
    data: {
      jobId: job.id,
      candidateId: profile.id,
      status: initialStatus,
      cvSnapshotUrl,
      matchScore,
      perSkillBreakdown: perSkillBreakdown as unknown as Prisma.InputJsonValue,
    },
    include: {
      job: {
        select: {
          id: true,
          title: true,
          status: true,
          assessmentId: true,
          assessment: {
            select: {
              id: true,
              title: true,
              description: true,
              overallDurationSecs: true,
              startsAt: true,
              endsAt: true,
              questions: {
                select: { points: true },
              },
            },
          },
          company: {
            select: { id: true, name: true, logoUrl: true, verificationStatus: true },
          },
        },
      },
    },
  });

  const notifications = [
    {
      userId,
      category: job.assessmentId ? "ASSESSMENT_INVITE" : "APPLICATION",
      title: job.assessmentId
        ? `Assessment Required: ${job.title}`
        : `Application Submitted: ${job.title}`,
      message: job.assessmentId
        ? `Your application to ${job.company.name} for ${job.title} was received. Complete the required assessment on mobile.`
        : `Your application to ${job.company.name} for ${job.title} has been submitted.`,
      targetUrl: "/candidate/applications",
    },
  ];

  if (job.recruiter?.userId && job.recruiter.userId !== userId) {
    notifications.push({
      userId: job.recruiter.userId,
      category: "APPLICATION",
      title: `New Applicant: ${job.title}`,
      message: `${profile.name} applied for ${job.title} (Match Score: ${matchScore}%).`,
      targetUrl: `/recruiter/applicants?jobId=${job.id}`,
    });
  }

  await NotificationService.sendMany(notifications);

  return application;
};

const getCandidateApplications = async (
  userId: string,
  filters: ICandidateApplicationFilter,
) => {
  const profile = await getCandidateProfileOrCreate(userId);
  const { page, limit, skip } = parsePagination(filters.page, filters.limit);

  const where: Record<string, unknown> = { candidateId: profile.id };
  if (filters.status) {
    if (!VALID_APPLICATION_STATUSES.has(filters.status)) {
      throw new AppError(httpStatus.BAD_REQUEST, "Invalid application status filter.");
    }
    where.status = filters.status;
  }

  const [applications, total] = await Promise.all([
    prisma.application.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: "desc" },
      include: {
        job: {
          select: {
            id: true,
            title: true,
            status: true,
            location: true,
            workArrangement: true,
            jobType: true,
            assessmentId: true,
            assessment: {
              select: {
                id: true,
                title: true,
                description: true,
                overallDurationSecs: true,
                startsAt: true,
                endsAt: true,
                questions: {
                  select: { points: true },
                },
              },
            },
            company: {
              select: {
                id: true,
                name: true,
                logoUrl: true,
                verificationStatus: true,
              },
            },
          },
        },
        assessmentAttempt: {
          select: {
            id: true,
            status: true,
            totalScore: true,
            isScorePublished: true,
            scorePublishedAt: true,
            startedAt: true,
            completedAt: true,
          },
        },
      },
    }),
    prisma.application.count({ where }),
  ]);

  const serverNow = new Date().toISOString();

  const formattedApplications = applications.map((app) => {
    const questions = app.job.assessment?.questions ?? [];
    const maxPossibleScore = questions.reduce((sum, q) => sum + q.points, 0);

    const { assessmentAttempt, ...appRest } = app;

    return {
      ...appRest,
      job: {
        ...app.job,
        assessment: app.job.assessment
          ? {
              id: app.job.assessment.id,
              title: app.job.assessment.title,
              description: app.job.assessment.description,
              overallDurationSecs: app.job.assessment.overallDurationSecs,
              startsAt: app.job.assessment.startsAt,
              endsAt: app.job.assessment.endsAt,
              serverNow,
              questionCount: questions.length,
              maxPossibleScore,
            }
          : null,
      },
      assessmentAttempts: assessmentAttempt
        ? [
            {
              ...assessmentAttempt,
              totalScore: assessmentAttempt.isScorePublished
                ? assessmentAttempt.totalScore
                : null,
            },
          ]
        : [],
    };
  });

  return {
    applications: formattedApplications,
    serverNow,
    meta: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
      serverNow,
    },
  };
};

const getCandidateApplicationById = async (
  userId: string,
  applicationId: string,
) => {
  const profile = await getCandidateProfileOrCreate(userId);

  const application = await prisma.application.findFirst({
    where: {
      id: applicationId,
      candidateId: profile.id,
    },
    include: {
      job: {
        select: {
          id: true,
          title: true,
          description: true,
          status: true,
          location: true,
          workArrangement: true,
          jobType: true,
          assessmentId: true,
          assessment: {
            select: {
              id: true,
              title: true,
              description: true,
              overallDurationSecs: true,
              startsAt: true,
              endsAt: true,
              questions: {
                select: { points: true },
              },
            },
          },
          company: {
            select: {
              id: true,
              name: true,
              website: true,
              logoUrl: true,
              verificationStatus: true,
            },
          },
          requirements: {
            include: {
              skill: { select: { id: true, name: true, category: true } },
            },
          },
        },
      },
      assessmentAttempt: {
        select: {
          id: true,
          status: true,
          totalScore: true,
          isScorePublished: true,
          startedAt: true,
          completedAt: true,
        },
      },
    },
  });

  if (!application) {
    throw new AppError(httpStatus.NOT_FOUND, "Application not found.");
  }

  const percentileSummary = await computePercentilesForApplication(
    profile.id,
    application.job.requirements,
  );

  const { assessmentAttempt, ...applicationRest } = application;

  const sanitizedAttempts = assessmentAttempt
    ? [
        {
          ...assessmentAttempt,
          totalScore: assessmentAttempt.isScorePublished
            ? assessmentAttempt.totalScore
            : null,
        },
      ]
    : [];

  const serverNow = new Date().toISOString();
  const assessmentQuestions = application.job.assessment?.questions ?? [];
  const maxPossibleScore = assessmentQuestions.reduce((sum, q) => sum + q.points, 0);

  return {
    ...applicationRest,
    job: {
      ...application.job,
      assessment: application.job.assessment
        ? {
            id: application.job.assessment.id,
            title: application.job.assessment.title,
            description: application.job.assessment.description,
            overallDurationSecs: application.job.assessment.overallDurationSecs,
            startsAt: application.job.assessment.startsAt,
            endsAt: application.job.assessment.endsAt,
            serverNow,
            questionCount: assessmentQuestions.length,
            maxPossibleScore,
          }
        : null,
    },
    serverNow,
    assessmentAttempts: sanitizedAttempts,
    ...percentileSummary,
  };
};

const getApplicationPercentiles = async (
  userId: string,
  applicationId: string,
) => {
  const profile = await getCandidateProfileOrCreate(userId);

  const application = await prisma.application.findFirst({
    where: {
      id: applicationId,
      candidateId: profile.id,
    },
    include: {
      job: {
        select: {
          id: true,
          title: true,
          requirements: {
            include: {
              skill: { select: { id: true, name: true } },
            },
          },
        },
      },
    },
  });

  if (!application) {
    throw new AppError(httpStatus.NOT_FOUND, "Application not found.");
  }

  const percentileSummary = await computePercentilesForApplication(
    profile.id,
    application.job.requirements,
  );

  return {
    applicationId: application.id,
    jobId: application.jobId,
    ...percentileSummary,
  };
};

const getJobApplicantsForRecruiter = async (
  userId: string,
  jobId: string,
  filters: IApplicantFilter,
) => {
  const recruiter = await getRecruiterCompanyId(userId);

  const job = await prisma.job.findFirst({
    where: { id: jobId, companyId: recruiter.companyId },
    select: {
      id: true,
      title: true,
      status: true,
      requirements: {
        include: {
          skill: { select: { id: true, name: true, category: true } },
        },
      },
    },
  });

  if (!job) {
    throw new AppError(
      httpStatus.NOT_FOUND,
      "Job opening not found in your company.",
    );
  }

  const { page, limit, skip } = parsePagination(filters.page, filters.limit);
  const andConditions: Record<string, unknown>[] = [{ jobId: job.id }];

  if (filters.status) {
    if (!VALID_APPLICATION_STATUSES.has(filters.status)) {
      throw new AppError(httpStatus.BAD_REQUEST, "Invalid application status filter.");
    }
    andConditions.push({ status: filters.status });
  }

  if (filters.searchTerm?.trim()) {
    const term = filters.searchTerm.trim();
    andConditions.push({
      candidate: {
        OR: [
          { name: { contains: term, mode: "insensitive" } },
          { headline: { contains: term, mode: "insensitive" } },
          { user: { email: { contains: term, mode: "insensitive" } } },
        ],
      },
    });
  }

  const where = { AND: andConditions };

  const [applicants, total] = await Promise.all([
    prisma.application.findMany({
      where,
      skip,
      take: limit,
      orderBy: [{ matchScore: "desc" }, { createdAt: "asc" }],
      select: {
        id: true,
        jobId: true,
        candidateId: true,
        status: true,
        cvSnapshotUrl: true,
        matchScore: true,
        perSkillBreakdown: true,
        createdAt: true,
        updatedAt: true,
        candidate: {
          select: {
            id: true,
            name: true,
            headline: true,
            links: true,
            user: {
              select: {
                id: true,
                email: true,
                imageUrl: true,
                isAssessmentBanned: true,
              },
            },
          },
        },
        assessmentAttempt: {
          select: { id: true },
        },
      },
    }),
    prisma.application.count({ where }),
  ]);

  const integritySummaryMap = await getCandidateIntegritySummaryMap(
    applicants.map((app) => app.candidateId),
  );

  const rankedApplicants = applicants.map((app, index) => {
    const { assessmentAttempt, ...appRest } = app;
    return {
      rank: skip + index + 1,
      ...appRest,
      _count: {
        assessmentAttempts: assessmentAttempt ? 1 : 0,
      },
      integritySummary: summarizeCandidateIntegrity(
        integritySummaryMap.get(app.candidateId),
      ),
    };
  });

  return {
    job,
    applicants: rankedApplicants,
    meta: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};

const getRecruiterApplicationById = async (
  userId: string,
  applicationId: string,
) => {
  const recruiter = await getRecruiterCompanyId(userId);

  const application = await prisma.application.findFirst({
    where: {
      id: applicationId,
      job: { companyId: recruiter.companyId },
    },
    include: {
      job: {
        select: {
          id: true,
          title: true,
          status: true,
          companyId: true,
          requirements: {
            include: {
              skill: { select: { id: true, name: true, category: true } },
            },
          },
        },
      },
      candidate: {
        include: {
          user: {
            select: {
              id: true,
              email: true,
              imageUrl: true,
              isAssessmentBanned: true,
            },
          },
          skills: {
            where: { evidence: { some: {} } },
            include: {
              skill: { select: { id: true, name: true, category: true } },
              evidence: {
                orderBy: { createdAt: "desc" },
              },
            },
          },
          githubRepos: {
            where: { isSelected: true },
            select: {
              id: true,
              repoName: true,
              repoUrl: true,
              stargazers: true,
              languages: true,
              lastSyncCommitSha: true,
              lastCommitAt: true,
            },
          },
        },
      },
      assessmentAttempt: {
        select: {
          id: true,
          status: true,
          totalScore: true,
          reviewVerdict: true,
          startedAt: true,
          completedAt: true,
        },
      },
    },
  });

  if (!application) {
    throw new AppError(
      httpStatus.NOT_FOUND,
      "Application not found in your company.",
    );
  }

  const integrityHistory = await getCandidateIntegrityHistory(
    application.candidate.id,
    { viewerCompanyId: recruiter.companyId },
  );

  const { assessmentAttempt, ...applicationRest } = application;

  return {
    ...applicationRest,
    assessmentAttempts: assessmentAttempt ? [assessmentAttempt] : [],
    integrityHistory,
  };
};

const updateApplicationStatus = async (
  userId: string,
  applicationId: string,
  payload: IUpdateApplicationStatusPayload,
) => {
  const recruiter = await getRecruiterCompanyId(userId);

  const existing = await prisma.application.findFirst({
    where: {
      id: applicationId,
      job: { companyId: recruiter.companyId },
    },
    include: {
      job: {
        select: {
          title: true,
          company: { select: { name: true } },
        },
      },
      candidate: { select: { userId: true } },
    },
  });

  if (!existing) {
    throw new AppError(
      httpStatus.NOT_FOUND,
      "Application not found in your company.",
    );
  }

  const updated = await prisma.application.update({
    where: { id: existing.id },
    data: { status: payload.status },
  });

  await NotificationService.send({
    userId: existing.candidate.userId,
    category: "APPLICATION_STATUS",
    title: `Application Update: ${existing.job.title}`,
    message: `Your application to ${existing.job.company.name} for ${existing.job.title} is now ${payload.status}.`,
    targetUrl: "/candidate/applications",
  });

  return updated;
};

const fetchApplicationCvOrThrow = async (cvSnapshotUrl: string | null | undefined) => {
  const trimmedUrl = cvSnapshotUrl?.trim() || "";
  if (!trimmedUrl) {
    throw new AppError(httpStatus.NOT_FOUND, "Candidate CV document not found.");
  }

  try {
    return await downloadCloudinaryOrRemoteFile(trimmedUrl);
  } catch {
    throw new AppError(
      httpStatus.BAD_GATEWAY,
      "Failed to retrieve candidate CV document.",
    );
  }
};

const getRecruiterApplicationCv = async (userId: string, applicationId: string) => {
  const recruiter = await getRecruiterCompanyId(userId);

  const application = await prisma.application.findFirst({
    where: {
      id: applicationId,
      job: { companyId: recruiter.companyId },
    },
    select: {
      id: true,
      cvSnapshotUrl: true,
      candidate: { select: { name: true } },
    },
  });

  if (!application) {
    throw new AppError(
      httpStatus.NOT_FOUND,
      "Application not found in your company.",
    );
  }

  return fetchApplicationCvOrThrow(application.cvSnapshotUrl);
};

const getCandidateApplicationCv = async (userId: string, applicationId: string) => {
  const profile = await getCandidateProfileOrCreate(userId);

  const application = await prisma.application.findFirst({
    where: {
      id: applicationId,
      candidateId: profile.id,
    },
    select: {
      id: true,
      cvSnapshotUrl: true,
      candidate: { select: { name: true } },
    },
  });

  if (!application) {
    throw new AppError(httpStatus.NOT_FOUND, "Application not found.");
  }

  return fetchApplicationCvOrThrow(application.cvSnapshotUrl);
};

export const ApplicationService = {
  applyToJob,
  getCandidateApplications,
  getCandidateApplicationById,
  getApplicationPercentiles,
  getJobApplicantsForRecruiter,
  getRecruiterApplicationById,
  updateApplicationStatus,
  getRecruiterApplicationCv,
  getCandidateApplicationCv,
};
