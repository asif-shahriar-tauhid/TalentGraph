import httpStatus from "http-status";
import type {
  ExperienceLevel,
  JobStatus,
  JobType,
  SubscriptionTier,
  WorkArrangement,
} from "../../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { type Clock, systemClock } from "../../shared/clock";
import {
  assertClosesAtOpenForPublish,
  assertValidClosesAtOrNull,
  isJobOpen,
  parseClosesAtInput,
} from "../../shared/policies/jobPolicy";
import { AppError } from "../../utils/AppError";
import { NotificationService } from "../notification/notification.service";
import { getSoftActiveJobLimit } from "../payment/payment.plans";
import { syncExpiredSubscriptionsForCompany } from "../payment/payment.service";
import {
  extractSkillsDeterministically,
  parseJDWithGemini,
  parsePublicJobSortBy,
  parsePublicJobTimeRange,
  resolvePublicJobOrderBy,
  resolveTimeRangeCutoff,
} from "./job.helpers";
import type {
  ICreateJobPayload,
  IJobAssessmentSummary,
  IParseJDPayload,
  IPublicJobFilter,
  IRecruiterJobFilter,
  ISetJobRequirementsPayload,
  IUpdateJobAssessmentPayload,
  IUpdateJobAssessmentResult,
  IUpdateJobPayload,
} from "./job.interface";

export const JOB_LIMITS = {
  MAX_SEARCH_TERM_LENGTH: 100,
  MAX_PAGINATION_PAGE: 10_000,
  MAX_PAGINATION_LIMIT: 100,
} as const;

const parseSafePagination = (
  pageRaw?: string | number,
  limitRaw?: string | number,
  defaultLimit = 10,
) => {
  const rawPage = Number(pageRaw);
  const rawLimit = Number(limitRaw);
  const page =
    Number.isFinite(rawPage) && rawPage >= 1
      ? Math.min(JOB_LIMITS.MAX_PAGINATION_PAGE, Math.trunc(rawPage))
      : 1;
  const limit =
    Number.isFinite(rawLimit) && rawLimit >= 1
      ? Math.min(JOB_LIMITS.MAX_PAGINATION_LIMIT, Math.trunc(rawLimit))
      : defaultLimit;
  const skip = (page - 1) * limit;
  return { page, limit, skip };
};

const validateSearchTerm = (raw?: string): string => {
  const term = typeof raw === "string" ? raw.trim() : "";
  if ([...term].length > JOB_LIMITS.MAX_SEARCH_TERM_LENGTH) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      `Search term cannot exceed ${JOB_LIMITS.MAX_SEARCH_TERM_LENGTH} characters.`,
    );
  }
  return term;
};

const VALID_JOB_STATUSES = new Set<JobStatus>([
  "DRAFT",
  "PENDING_VERIFICATION",
  "ACTIVE",
  "CLOSED",
  "ARCHIVED",
]);

const VALID_WORK_ARRANGEMENTS = new Set<WorkArrangement>([
  "REMOTE",
  "HYBRID",
  "ONSITE",
]);

const VALID_JOB_TYPES = new Set<JobType>([
  "FULL_TIME",
  "CONTRACT",
  "PART_TIME",
  "INTERNSHIP",
]);

const VALID_EXPERIENCE_LEVELS = new Set<ExperienceLevel>([
  "ENTRY",
  "MID",
  "SENIOR",
  "STAFF",
]);

const parseEnumFilter = <T extends string>(
  raw: string | undefined,
  validSet: Set<T>,
): T[] => {
  if (!raw) return [];
  const unique = new Set<T>();
  for (const token of raw.split(",")) {
    const normalized = token.trim().toUpperCase() as T;
    if (normalized && validSet.has(normalized)) {
      unique.add(normalized);
    }
  }
  return [...unique];
};

const JOB_ASSESSMENT_SUMMARY_SELECT = {
  id: true,
  title: true,
  description: true,
  overallDurationSecs: true,
  startsAt: true,
  endsAt: true,
  _count: { select: { questions: true } },
} as const;

const formatAssessmentSummary = (template: {
  id: string;
  title: string;
  description: string;
  overallDurationSecs: number;
  startsAt: Date | null;
  endsAt: Date | null;
  _count?: { questions: number };
}): IJobAssessmentSummary => {
  const questionCount = template._count?.questions ?? 0;
  return {
    id: template.id,
    title: template.title,
    description: template.description,
    overallDurationSecs: template.overallDurationSecs,
    startsAt: template.startsAt,
    endsAt: template.endsAt,
    questionCount,
    _count: { questions: questionCount },
  };
};

const JOB_DETAIL_INCLUDE = {
  company: {
    select: {
      id: true,
      name: true,
      description: true,
      website: true,
      logoUrl: true,
      verificationStatus: true,
    },
  },
  assessment: {
    select: JOB_ASSESSMENT_SUMMARY_SELECT,
  },
  requirements: {
    include: {
      skill: {
        select: {
          id: true,
          name: true,
          category: true,
          aliases: true,
        },
      },
    },
    orderBy: [{ isPreferred: "asc" as const }, { weight: "desc" as const }],
  },
  _count: {
    select: {
      applications: true,
      requirements: true,
    },
  },
};

const getRecruiterContext = async (userId: string) => {
  const recruiterProfile = await prisma.recruiterProfile.findUnique({
    where: { userId },
    include: { company: true },
  });

  if (!recruiterProfile || !recruiterProfile.company) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "You must create and link a company profile before managing job openings.",
    );
  }

  return recruiterProfile;
};

const verifyAssessmentOwnership = async (
  assessmentId: string,
  companyId: string,
) => {
  const assessment = await prisma.assessmentTemplate.findUnique({
    where: { id: assessmentId },
    select: { id: true, companyId: true },
  });

  if (!assessment || assessment.companyId !== companyId) {
    throw new AppError(
      httpStatus.NOT_FOUND,
      "Assessment template not found for your company.",
    );
  }
};

const verifySkillsExist = async (skillIds: string[]) => {
  const uniqueIds = [...new Set(skillIds)];
  const found = await prisma.skill.findMany({
    where: { id: { in: uniqueIds } },
    select: { id: true },
  });
  if (found.length !== uniqueIds.length) {
    const foundSet = new Set(found.map((s) => s.id));
    const missing = uniqueIds.filter((id) => !foundSet.has(id));
    throw new AppError(
      httpStatus.BAD_REQUEST,
      `Unknown skillId(s): ${missing.join(", ")}`,
    );
  }
};

const enforcePublishGate = (
  verificationStatus: string,
  requirementsCount: number,
) => {
  if (verificationStatus !== "VERIFIED") {
    throw new AppError(
      httpStatus.FORBIDDEN,
      "Your company must be verified by an administrator before publishing active job openings.",
    );
  }
  if (requirementsCount === 0) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "At least one skill requirement must be configured before publishing a job opening.",
    );
  }
};

type TransactionClient = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

const findUsablePayPerJobCreditSubscription = async (
  tx: TransactionClient,
  companyId: string,
  now: Date,
) => {
  return tx.subscription.findFirst({
    where: {
      companyId,
      tier: "PAY_PER_JOB",
      status: "ACTIVE",
      currentPeriodEnd: { gt: now },
      jobSlotCreditsRemaining: { gt: 0 },
    },
    orderBy: { currentPeriodEnd: "asc" },
    select: { id: true },
  });
};

const enforceActiveJobQuota = async (
  tx: TransactionClient,
  companyId: string,
  subscriptionTier: SubscriptionTier | undefined | null,
  now: Date,
): Promise<{ creditSubscriptionId: string | null }> => {
  const tier = subscriptionTier ?? "FREE";

  if (tier === "PAY_PER_JOB") {
    const creditSub = await findUsablePayPerJobCreditSubscription(
      tx,
      companyId,
      now,
    );
    if (!creditSub) {
      throw new AppError(
        httpStatus.FORBIDDEN,
        "Job posting quota exhausted: you have 0 Pay Per Job credits remaining. Purchase a job credit or upgrade your plan in Billing & Plans to publish more openings.",
      );
    }
    return { creditSubscriptionId: creditSub.id };
  }

  const activeLimit = getSoftActiveJobLimit(tier);
  if (activeLimit === null) {
    return { creditSubscriptionId: null };
  }

  const activeJobsCount = await tx.job.count({
    where: { companyId, status: "ACTIVE" },
  });
  if (activeJobsCount < activeLimit) {
    return { creditSubscriptionId: null };
  }

  const stackedCreditSub = await findUsablePayPerJobCreditSubscription(
    tx,
    companyId,
    now,
  );
  if (stackedCreditSub) {
    return { creditSubscriptionId: stackedCreditSub.id };
  }

  throw new AppError(
    httpStatus.FORBIDDEN,
    `Job posting quota exhausted: your ${tier} plan allows up to ${activeLimit} concurrent active jobs (${activeJobsCount}/${activeLimit} active). Archive an existing job or upgrade your plan in Billing & Plans to publish more openings.`,
  );
};

const consumePayPerJobCreditById = async (
  tx: TransactionClient,
  companyId: string,
  creditSubscriptionId: string,
  now: Date,
) => {
  const decremented = await tx.subscription.updateMany({
    where: {
      id: creditSubscriptionId,
      status: "ACTIVE",
      currentPeriodEnd: { gt: now },
      jobSlotCreditsRemaining: { gt: 0 },
    },
    data: { jobSlotCreditsRemaining: { decrement: 1 } },
  });
  if (decremented.count === 0) {
    throw new AppError(
      httpStatus.FORBIDDEN,
      "Job posting quota exhausted: you have 0 Pay Per Job credits remaining. Purchase a job credit or upgrade your plan in Billing & Plans to publish more openings.",
    );
  }
  await syncExpiredSubscriptionsForCompany(companyId, now, tx);
};

const createJob = async (
  userId: string,
  payload: ICreateJobPayload,
  deps?: { clock?: Clock },
) => {
  const now = (deps?.clock ?? systemClock).now();
  const recruiter = await getRecruiterContext(userId);
  const targetStatus = payload.status ?? "DRAFT";
  const requirements = payload.requirements ?? [];
  const normalizedClosesAt = parseClosesAtInput(payload.closesAt);
  assertValidClosesAtOrNull(normalizedClosesAt);

  if (targetStatus === "ACTIVE") {
    enforcePublishGate(recruiter.company.verificationStatus, requirements.length);
    assertClosesAtOpenForPublish(normalizedClosesAt, now);
  }

  if (payload.assessmentId) {
    await verifyAssessmentOwnership(payload.assessmentId, recruiter.companyId);
  }

  if (requirements.length > 0) {
    await verifySkillsExist(requirements.map((r) => r.skillId));
  }

  const jobData = {
    companyId: recruiter.companyId,
    recruiterId: recruiter.id,
    title: payload.title,
    description: payload.description,
    status: targetStatus,
    assessmentId: payload.assessmentId ?? null,
    workArrangement: payload.workArrangement ?? null,
    location: payload.location?.trim() || null,
    jobType: payload.jobType ?? null,
    experienceLevel: payload.experienceLevel ?? null,
    responsibilities: payload.responsibilities ?? [],
    eligibilityNotes: payload.eligibilityNotes?.trim() || null,
    closesAt: normalizedClosesAt,
    ...(requirements.length > 0
      ? {
          requirements: {
            create: requirements.map((r) => ({
              skillId: r.skillId,
              weight: r.weight,
              minThreshold: r.minThreshold,
              isPreferred: r.isPreferred ?? false,
            })),
          },
        }
      : {}),
  };

  if (targetStatus === "ACTIVE") {
    return prisma.$transaction(async (tx) => {
      const effectiveTier = await syncExpiredSubscriptionsForCompany(
        recruiter.companyId,
        now,
        tx,
      );
      // Preserve PAY_PER_JOB credit gate if sync downgraded an exhausted/expired PAY_PER_JOB company to FREE (which has no soft limit).
      const quotaTier =
        recruiter.company.subscriptionTier === "PAY_PER_JOB" &&
        effectiveTier === "FREE"
          ? "PAY_PER_JOB"
          : effectiveTier;
      const { creditSubscriptionId } = await enforceActiveJobQuota(
        tx,
        recruiter.companyId,
        quotaTier,
        now,
      );
      const created = await tx.job.create({
        data: jobData,
        include: JOB_DETAIL_INCLUDE,
      });
      if (creditSubscriptionId) {
        await consumePayPerJobCreditById(
          tx,
          recruiter.companyId,
          creditSubscriptionId,
          now,
        );
      }
      return created;
    });
  }

  return prisma.job.create({
    data: jobData,
    include: JOB_DETAIL_INCLUDE,
  });
};

const parseJobDescription = async (payload: IParseJDPayload) => {
  const skills = await prisma.skill.findMany({
    select: { id: true, name: true, aliases: true, category: true },
  });

  const fullText = [payload.title, payload.description].filter(Boolean).join("\n");
  const geminiResult = await parseJDWithGemini(fullText, skills);
  if (geminiResult) {
    return geminiResult;
  }

  return extractSkillsDeterministically(fullText, skills);
};

const getPublicJobs = async (
  filters: IPublicJobFilter,
  deps?: { clock?: Clock },
) => {
  const now = (deps?.clock ?? systemClock).now();
  const { page, limit, skip } = parseSafePagination(filters.page, filters.limit, 10);
  const searchTerm = validateSearchTerm(filters.searchTerm);

  const andConditions: Record<string, unknown>[] = [
    { status: "ACTIVE" },
    { company: { verificationStatus: "VERIFIED" } },
    {
      OR: [{ closesAt: null }, { closesAt: { gt: now } }],
    },
  ];

  if (filters.companyId?.trim()) {
    andConditions.push({ companyId: filters.companyId.trim() });
  }

  if (searchTerm) {
    andConditions.push({
      OR: [
        { title: { contains: searchTerm, mode: "insensitive" } },
        { description: { contains: searchTerm, mode: "insensitive" } },
        { company: { name: { contains: searchTerm, mode: "insensitive" } } },
        {
          requirements: {
            some: {
              skill: {
                name: { contains: searchTerm, mode: "insensitive" },
              },
            },
          },
        },
      ],
    });
  }

  if (filters.category?.trim()) {
    andConditions.push({
      requirements: {
        some: {
          skill: {
            category: { equals: filters.category.trim(), mode: "insensitive" },
          },
        },
      },
    });
  }

  if (filters.skills?.trim()) {
    const tokens = filters.skills
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (tokens.length > 0) {
      andConditions.push({
        requirements: {
          some: {
            OR: [
              { skillId: { in: tokens } },
              {
                skill: {
                  name: { in: tokens, mode: "insensitive" },
                },
              },
            ],
          },
        },
      });
    }
  }

  const workArrangements = parseEnumFilter(
    filters.workArrangement,
    VALID_WORK_ARRANGEMENTS,
  );
  if (workArrangements.length > 0) {
    andConditions.push({ workArrangement: { in: workArrangements } });
  }

  const jobTypes = parseEnumFilter(filters.jobType, VALID_JOB_TYPES);
  if (jobTypes.length > 0) {
    andConditions.push({ jobType: { in: jobTypes } });
  }

  const experienceLevels = parseEnumFilter(
    filters.experienceLevel,
    VALID_EXPERIENCE_LEVELS,
  );
  if (experienceLevels.length > 0) {
    andConditions.push({ experienceLevel: { in: experienceLevels } });
  }

  const sortOrder = filters.sortOrder === "asc" ? "asc" : "desc";
  const sortBy = parsePublicJobSortBy(filters.sortBy);
  const timeRange = parsePublicJobTimeRange(filters.timeRange);
  const cutoff = resolveTimeRangeCutoff(timeRange, now);

  if (cutoff !== null) {
    // shortcut: Job has no publishedAt column, so indexed createdAt (Job[status, createdAt]) is used; drafts published later reflect creation time until a publishedAt migration is added.
    andConditions.push({ createdAt: { gte: cutoff } });
  }

  const where = { AND: andConditions };
  // RAG hook-in: branch on `sortBy === "best"` here to rank jobs matching `where` using candidate embeddings/skills, falling back to `resolvePublicJobOrderBy`.
  const orderBy = resolvePublicJobOrderBy(sortBy, sortOrder);

  const [rawJobs, total] = await Promise.all([
    prisma.job.findMany({
      where,
      skip,
      take: limit,
      orderBy,
      include: JOB_DETAIL_INCLUDE,
    }),
    prisma.job.count({ where }),
  ]);

  // Pure policy guard in case a record expires mid-query or in stubbed unit tests.
  const jobs = rawJobs.filter(
    (job) =>
      isJobOpen({ status: job.status, closesAt: job.closesAt }, now) &&
      (!cutoff || !job.createdAt || new Date(job.createdAt).getTime() >= cutoff.getTime()),
  );

  return {
    jobs,
    meta: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};

const getPublicJobById = async (jobId: string, deps?: { clock?: Clock }) => {
  const now = (deps?.clock ?? systemClock).now();
  const job = await prisma.job.findFirst({
    where: {
      id: jobId,
      status: "ACTIVE",
      company: { verificationStatus: "VERIFIED" },
    },
    include: JOB_DETAIL_INCLUDE,
  });

  if (!job || !isJobOpen({ status: job.status, closesAt: job.closesAt }, now)) {
    throw new AppError(httpStatus.NOT_FOUND, "Job opening not found.");
  }

  return job;
};

const getRecruiterJobs = async (userId: string, filters: IRecruiterJobFilter) => {
  const recruiter = await getRecruiterContext(userId);
  const { page, limit, skip } = parseSafePagination(filters.page, filters.limit, 10);
  const searchTerm = validateSearchTerm(filters.searchTerm);

  const andConditions: Record<string, unknown>[] = [{ companyId: recruiter.companyId }];

  if (filters.status) {
    if (!VALID_JOB_STATUSES.has(filters.status)) {
      throw new AppError(httpStatus.BAD_REQUEST, "Invalid job status filter.");
    }
    andConditions.push({ status: filters.status });
  }

  if (searchTerm) {
    andConditions.push({
      OR: [
        { title: { contains: searchTerm, mode: "insensitive" } },
        { description: { contains: searchTerm, mode: "insensitive" } },
        {
          requirements: {
            some: {
              skill: {
                name: { contains: searchTerm, mode: "insensitive" },
              },
            },
          },
        },
      ],
    });
  }

  const where = { AND: andConditions };

  const [jobs, total] = await Promise.all([
    prisma.job.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: "desc" },
      include: JOB_DETAIL_INCLUDE,
    }),
    prisma.job.count({ where }),
  ]);

  const attemptCountByJobId = new Map<string, number>();
  if (jobs.length > 0) {
    const jobIds = jobs.map((job) => job.id);
    const attempts = await prisma.assessmentAttempt.findMany({
      where: { application: { jobId: { in: jobIds } } },
      select: { application: { select: { jobId: true } } },
    });
    for (const attempt of attempts) {
      const jId = attempt.application.jobId;
      attemptCountByJobId.set(jId, (attemptCountByJobId.get(jId) ?? 0) + 1);
    }
  }

  return {
    jobs: jobs.map((job) => ({
      ...job,
      assessmentAttemptCount: attemptCountByJobId.get(job.id) ?? 0,
    })),
    meta: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};

const getRecruiterJobById = async (userId: string, jobId: string) => {
  const recruiter = await getRecruiterContext(userId);
  const job = await prisma.job.findFirst({
    where: { id: jobId, companyId: recruiter.companyId },
    include: JOB_DETAIL_INCLUDE,
  });

  if (!job) {
    throw new AppError(httpStatus.NOT_FOUND, "Job opening not found in your company.");
  }

  const assessmentAttemptCount = await prisma.assessmentAttempt.count({
    where: { application: { jobId: job.id } },
  });

  return { ...job, assessmentAttemptCount };
};

const updateJob = async (
  userId: string,
  jobId: string,
  payload: IUpdateJobPayload,
  deps?: { clock?: Clock },
) => {
  const now = (deps?.clock ?? systemClock).now();
  const recruiter = await getRecruiterContext(userId);
  const normalizedPayloadClosesAt =
    payload.closesAt !== undefined
      ? parseClosesAtInput(payload.closesAt)
      : undefined;
  assertValidClosesAtOrNull(normalizedPayloadClosesAt);

  if (payload.assessmentId) {
    await verifyAssessmentOwnership(payload.assessmentId, recruiter.companyId);
  }

  const updated = await prisma.$transaction(async (tx) => {
    // Lock Job row FOR UPDATE (serializes against applyToJob's FOR SHARE lock)
    // so assessmentId cannot be swapped concurrently with the first application.
    const lockedRows = await tx.$queryRaw<
      Array<{
        id: string;
        status: JobStatus;
        assessmentId: string | null;
        closesAt: Date | string | null;
      }>
    >`
      SELECT "id", "status"::text AS "status", "assessmentId", "closesAt"
      FROM "Job"
      WHERE "id" = ${jobId} AND "companyId" = ${recruiter.companyId}
      FOR UPDATE
    `;

    const existing = lockedRows[0];
    if (!existing) {
      throw new AppError(httpStatus.NOT_FOUND, "Job opening not found in your company.");
    }

    if (payload.status === "ACTIVE") {
      const requirementsCount = await tx.jobSkillRequirement.count({
        where: { jobId: existing.id },
      });
      enforcePublishGate(
        recruiter.company.verificationStatus,
        requirementsCount,
      );
    }

    const effectiveStatus = payload.status ?? existing.status;
    const effectiveClosesAt =
      payload.closesAt !== undefined
        ? normalizedPayloadClosesAt
        : parseClosesAtInput(existing.closesAt);

    if (effectiveStatus === "ACTIVE") {
      assertClosesAtOpenForPublish(effectiveClosesAt, now);
    }

    if (
      payload.assessmentId !== undefined &&
      payload.assessmentId !== existing.assessmentId
    ) {
      const applicationCount = await tx.application.count({
        where: { jobId: existing.id },
      });
      if (applicationCount > 0) {
        throw new AppError(
          httpStatus.CONFLICT,
          "Cannot change or detach the assessment once applications exist for this job.",
        );
      }
    }

    const isTransitioningToActive =
      existing.status !== "ACTIVE" && payload.status === "ACTIVE";
    let quotaResult: { creditSubscriptionId: string | null } | null = null;
    if (isTransitioningToActive) {
      const effectiveTier = await syncExpiredSubscriptionsForCompany(
        recruiter.companyId,
        now,
        tx,
      );
      const quotaTier =
        recruiter.company.subscriptionTier === "PAY_PER_JOB" &&
        effectiveTier === "FREE"
          ? "PAY_PER_JOB"
          : effectiveTier;
      quotaResult = await enforceActiveJobQuota(
        tx,
        recruiter.companyId,
        quotaTier,
        now,
      );
    }

    const updatedJob = await tx.job.update({
      where: { id: existing.id },
      data: {
        ...(payload.title !== undefined ? { title: payload.title } : {}),
        ...(payload.description !== undefined ? { description: payload.description } : {}),
        ...(payload.assessmentId !== undefined
          ? { assessmentId: payload.assessmentId }
          : {}),
        ...(payload.status !== undefined ? { status: payload.status } : {}),
        ...(payload.workArrangement !== undefined
          ? { workArrangement: payload.workArrangement }
          : {}),
        ...(payload.location !== undefined
          ? { location: payload.location?.trim() || null }
          : {}),
        ...(payload.jobType !== undefined ? { jobType: payload.jobType } : {}),
        ...(payload.experienceLevel !== undefined
          ? { experienceLevel: payload.experienceLevel }
          : {}),
        ...(payload.responsibilities !== undefined
          ? { responsibilities: payload.responsibilities }
          : {}),
        ...(payload.eligibilityNotes !== undefined
          ? { eligibilityNotes: payload.eligibilityNotes?.trim() || null }
          : {}),
        ...(payload.closesAt !== undefined
          ? { closesAt: normalizedPayloadClosesAt }
          : {}),
      },
      include: JOB_DETAIL_INCLUDE,
    });

    if (quotaResult?.creditSubscriptionId) {
      await consumePayPerJobCreditById(
        tx,
        recruiter.companyId,
        quotaResult.creditSubscriptionId,
        now,
      );
    }

    return updatedJob;
  });

  return updated;
};

const updateJobAssessment = async (
  userId: string,
  jobId: string,
  payload: IUpdateJobAssessmentPayload,
  deps?: { clock?: Clock },
): Promise<IUpdateJobAssessmentResult> => {
  const recruiter = await prisma.recruiterProfile.findUnique({
    where: { userId },
    select: { id: true, companyId: true },
  });

  if (!recruiter || !recruiter.companyId) {
    throw new AppError(
      httpStatus.FORBIDDEN,
      "You must be linked to a company profile before managing job assessments.",
    );
  }

  const now = (deps?.clock ?? systemClock).now();

  const txResult = await prisma.$transaction(async (tx) => {
    const lockedRows = await tx.$queryRaw<
      Array<{
        id: string;
        companyId: string;
        title: string;
        status: JobStatus;
        assessmentId: string | null;
      }>
    >`
      SELECT "id", "companyId", "title", "status"::text AS "status", "assessmentId"
      FROM "Job"
      WHERE "id" = ${jobId}
      FOR UPDATE
    `;

    const lockedJob = lockedRows[0];
    if (!lockedJob) {
      throw new AppError(httpStatus.NOT_FOUND, "Job opening not found.");
    }
    if (lockedJob.companyId !== recruiter.companyId) {
      throw new AppError(
        httpStatus.FORBIDDEN,
        "You do not have permission to manage assessments for this job.",
      );
    }

    if (lockedJob.status !== "ACTIVE" && lockedJob.status !== "DRAFT") {
      throw new AppError(
        httpStatus.BAD_REQUEST,
        "Assessments can only be attached or updated on active or draft jobs.",
      );
    }

    if (payload.assessmentId === lockedJob.assessmentId) {
      let assessment: IJobAssessmentSummary | null = null;
      if (lockedJob.assessmentId !== null) {
        const existingTemplate = await tx.assessmentTemplate.findUnique({
          where: { id: lockedJob.assessmentId },
          select: JOB_ASSESSMENT_SUMMARY_SELECT,
        });
        if (existingTemplate) {
          assessment = formatAssessmentSummary(existingTemplate);
        }
      }

      return {
        jobId: lockedJob.id,
        jobTitle: lockedJob.title,
        assessmentId: lockedJob.assessmentId,
        assessment,
        promotedApplicantCount: 0,
        revertedApplicantCount: 0,
        recipientUserIds: [] as string[],
      };
    }

    const attemptCount = await tx.assessmentAttempt.count({
      where: { application: { jobId: lockedJob.id } },
    });
    if (attemptCount > 0) {
      throw new AppError(
        httpStatus.CONFLICT,
        "Cannot change or detach the assessment once candidates have started taking it.",
      );
    }

    if (payload.assessmentId !== null) {
      const template = await tx.assessmentTemplate.findUnique({
        where: { id: payload.assessmentId },
        select: {
          id: true,
          companyId: true,
          title: true,
          description: true,
          overallDurationSecs: true,
          startsAt: true,
          endsAt: true,
          _count: { select: { questions: true } },
        },
      });
      if (!template) {
        throw new AppError(httpStatus.NOT_FOUND, "Assessment template not found.");
      }
      if (template.companyId !== recruiter.companyId) {
        throw new AppError(
          httpStatus.FORBIDDEN,
          "You do not have permission to attach an assessment template from another company.",
        );
      }
      if ((template._count?.questions ?? 0) < 1) {
        throw new AppError(
          httpStatus.BAD_REQUEST,
          "Assessment template must contain at least one question before it can be attached to a job.",
        );
      }
      if (
        lockedJob.status === "ACTIVE" &&
        template.endsAt &&
        new Date(template.endsAt).getTime() <= now.getTime()
      ) {
        throw new AppError(
          httpStatus.BAD_REQUEST,
          "Cannot attach an assessment whose schedule window has already ended. Update its start time or create a new assessment.",
        );
      }

      await tx.job.update({
        where: { id: lockedJob.id },
        data: { assessmentId: payload.assessmentId },
      });

      let promotedApplicantCount = 0;
      const recipientUserIdSet = new Set<string>();

      if (lockedJob.status === "ACTIVE") {
        const eligibleApps = await tx.application.findMany({
          where: {
            jobId: lockedJob.id,
            status: { in: ["APPLIED", "ASSESSMENT_PENDING"] },
          },
          select: {
            id: true,
            status: true,
            candidate: { select: { userId: true } },
          },
        });

        const appliedIds: string[] = [];
        for (const app of eligibleApps) {
          if (app.status === "APPLIED") {
            appliedIds.push(app.id);
          }
          if (app.candidate?.userId) {
            recipientUserIdSet.add(app.candidate.userId);
          }
        }

        if (appliedIds.length > 0) {
          const promoted = await tx.application.updateMany({
            where: {
              id: { in: appliedIds },
              status: "APPLIED",
            },
            data: { status: "ASSESSMENT_PENDING" },
          });
          promotedApplicantCount = promoted.count;
        }
      }

      return {
        jobId: lockedJob.id,
        jobTitle: lockedJob.title,
        assessmentId: payload.assessmentId,
        assessment: formatAssessmentSummary(template),
        promotedApplicantCount,
        revertedApplicantCount: 0,
        recipientUserIds: [...recipientUserIdSet],
      };
    }

    await tx.job.update({
      where: { id: lockedJob.id },
      data: { assessmentId: null },
    });

    const reverted = await tx.application.updateMany({
      where: {
        jobId: lockedJob.id,
        status: "ASSESSMENT_PENDING",
      },
      data: { status: "APPLIED" },
    });

    return {
      jobId: lockedJob.id,
      jobTitle: lockedJob.title,
      assessmentId: null,
      assessment: null,
      promotedApplicantCount: 0,
      revertedApplicantCount: reverted.count,
      recipientUserIds: [] as string[],
    };
  });

  let notifiedApplicantCount = 0;
  if (txResult.recipientUserIds.length > 0) {
    try {
      await NotificationService.sendMany(
        txResult.recipientUserIds.map((recipientUserId) => ({
          userId: recipientUserId,
          category: "ASSESSMENT",
          title: "Assessment Scheduled",
          message: `An assessment has been scheduled for ${txResult.jobTitle}. Check the Assessment Center on web or mobile for schedule details.`,
          targetUrl: "/candidate/assessments",
        })),
      );
      notifiedApplicantCount = txResult.recipientUserIds.length;
    } catch (err) {
      console.error(
        "[JobService] Failed to send assessment scheduled notifications:",
        err,
      );
    }
  }

  return {
    jobId: txResult.jobId,
    assessmentId: txResult.assessmentId,
    assessment: txResult.assessment,
    promotedApplicantCount: txResult.promotedApplicantCount,
    revertedApplicantCount: txResult.revertedApplicantCount,
    notifiedApplicantCount,
  };
};

const deleteOrArchiveJob = async (
  userId: string,
  jobId: string,
  options?: { permanent?: boolean },
) => {
  const recruiter = await getRecruiterContext(userId);
  const existing = await prisma.job.findFirst({
    where: { id: jobId, companyId: recruiter.companyId },
    include: { _count: { select: { applications: true } } },
  });

  if (!existing) {
    throw new AppError(httpStatus.NOT_FOUND, "Job opening not found in your company.");
  }

  if (options?.permanent) {
    if (existing.status !== "ARCHIVED") {
      throw new AppError(
        httpStatus.BAD_REQUEST,
        "Only archived jobs can be permanently deleted. Archive the job first.",
      );
    }

    if (existing._count.applications > 0) {
      throw new AppError(
        httpStatus.CONFLICT,
        "Cannot permanently delete this archived job because candidate applications are linked to it. Keep it archived to preserve applicant and assessment records.",
      );
    }

    try {
      await prisma.$transaction(async (tx) => {
        if (typeof tx.application?.count === "function") {
          const liveApps = await tx.application.count({
            where: { jobId: existing.id },
          });
          if (liveApps > 0) {
            throw new AppError(
              httpStatus.CONFLICT,
              "Cannot permanently delete this archived job because candidate applications are linked to it. Keep it archived to preserve applicant and assessment records.",
            );
          }
        }
        await tx.jobSkillRequirement.deleteMany({ where: { jobId: existing.id } });
        await tx.job.delete({ where: { id: existing.id } });
      });
    } catch (err) {
      if (err instanceof AppError) {
        throw err;
      }
      const code =
        err && typeof err === "object" && "code" in err
          ? String((err as { code?: unknown }).code)
          : "";
      if (code === "P2003") {
        throw new AppError(
          httpStatus.CONFLICT,
          "Cannot permanently delete this archived job because related records exist. Keep it archived to preserve applicant and assessment history.",
        );
      }
      if (code === "P2025") {
        throw new AppError(
          httpStatus.NOT_FOUND,
          "Job opening not found in your company.",
        );
      }
      throw err;
    }

    return {
      id: existing.id,
      deleted: true,
      archived: false,
    };
  }

  if (existing.status === "DRAFT" && existing._count.applications === 0) {
    await prisma.$transaction(async (tx) => {
      await tx.jobSkillRequirement.deleteMany({ where: { jobId: existing.id } });
      await tx.job.delete({ where: { id: existing.id } });
    });

    return {
      id: existing.id,
      deleted: true,
      archived: false,
    };
  }

  const archived = await prisma.job.update({
    where: { id: existing.id },
    data: { status: "ARCHIVED" },
    select: { id: true, status: true, updatedAt: true },
  });

  return {
    id: archived.id,
    status: archived.status,
    deleted: false,
    archived: true,
  };
};

const setJobRequirements = async (
  userId: string,
  jobId: string,
  payload: ISetJobRequirementsPayload,
) => {
  const recruiter = await getRecruiterContext(userId);
  const existing = await prisma.job.findFirst({
    where: { id: jobId, companyId: recruiter.companyId },
    select: { id: true },
  });

  if (!existing) {
    throw new AppError(httpStatus.NOT_FOUND, "Job opening not found in your company.");
  }

  await verifySkillsExist(payload.requirements.map((r) => r.skillId));

  const saved = await prisma.$transaction(async (tx) => {
    await tx.jobSkillRequirement.deleteMany({ where: { jobId: existing.id } });
    await tx.jobSkillRequirement.createMany({
      data: payload.requirements.map((r) => ({
        jobId: existing.id,
        skillId: r.skillId,
        weight: r.weight,
        minThreshold: r.minThreshold,
        isPreferred: r.isPreferred ?? false,
      })),
    });

    return tx.jobSkillRequirement.findMany({
      where: { jobId: existing.id },
      include: {
        skill: {
          select: { id: true, name: true, category: true, aliases: true },
        },
      },
      orderBy: [{ isPreferred: "asc" }, { weight: "desc" }],
    });
  });

  return saved;
};

const getJobRequirements = async (
  jobId: string,
  viewerUserId?: string,
  deps?: { clock?: Clock },
) => {
  const now = (deps?.clock ?? systemClock).now();
  const job = await prisma.job.findUnique({
    where: { id: jobId },
    select: {
      id: true,
      status: true,
      closesAt: true,
      companyId: true,
      company: { select: { verificationStatus: true } },
    },
  });

  if (!job) {
    throw new AppError(httpStatus.NOT_FOUND, "Job opening not found.");
  }

  const isPubliclyVisible =
    isJobOpen({ status: job.status, closesAt: job.closesAt }, now) &&
    job.company.verificationStatus === "VERIFIED";

  if (!isPubliclyVisible) {
    let isOwningRecruiter = false;
    if (viewerUserId) {
      const recruiter = await prisma.recruiterProfile.findUnique({
        where: { userId: viewerUserId },
        select: {
          companyId: true,
          user: {
            select: {
              status: true,
              isDeleted: true,
              role: true,
            },
          },
        },
      });
      if (recruiter?.user) {
        if (recruiter.user.status === "BLOCKED") {
          throw new AppError(
            httpStatus.FORBIDDEN,
            "Your account has been blocked. Please contact support.",
          );
        }
        if (recruiter.user.isDeleted || recruiter.user.status === "DELETED") {
          throw new AppError(httpStatus.FORBIDDEN, "This account has been deleted.");
        }
        isOwningRecruiter =
          recruiter.user.status === "ACTIVE" &&
          recruiter.companyId === job.companyId &&
          (recruiter.user.role === "RECRUITER" ||
            recruiter.user.role === "SUB_RECRUITER");
      }
    }

    if (!isOwningRecruiter) {
      throw new AppError(httpStatus.NOT_FOUND, "Job opening not found.");
    }
  }

  return prisma.jobSkillRequirement.findMany({
    where: { jobId: job.id },
    include: {
      skill: {
        select: { id: true, name: true, category: true, aliases: true },
      },
    },
    orderBy: [{ isPreferred: "asc" }, { weight: "desc" }],
  });
};

export const JobService = {
  createJob,
  parseJobDescription,
  getPublicJobs,
  getPublicJobById,
  getRecruiterJobs,
  getRecruiterJobById,
  updateJob,
  updateJobAssessment,
  deleteOrArchiveJob,
  setJobRequirements,
  getJobRequirements,
};
