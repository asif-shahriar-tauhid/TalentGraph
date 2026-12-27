import crypto from "node:crypto";
import httpStatus from "http-status";
import { z } from "zod";
import type { Prisma } from "../../../generated/prisma/client";
import { deleteFromCloudinary, uploadToCloudinary } from "../../lib/cloudinary";
import { hasValidSignature } from "../../lib/fileSignature";
import { LlmAdapter } from "../../lib/llmAdapter";
import { AUDIO_MIME_TYPES, IMAGE_MIME_TYPES } from "../../lib/multer";
import { prisma } from "../../lib/prisma";
import { type Clock, systemClock } from "../../shared/clock";
import { isJobOpen } from "../../shared/policies/jobPolicy";
import { AppError } from "../../utils/AppError";
import { EmailService, isEmailEnabled } from "../email/email.service";
import { NotificationService } from "../notification/notification.service";
import { syncExpiredSubscriptionsForCompany } from "../payment/payment.service";
import {
  AI_QUIZ_DEFAULT_MARKS_PER_QUESTION,
  AI_QUIZ_DEFAULT_TIME_LIMIT_SECS,
  assertAnswerSubmitWindow,
  assertAssessmentStartWindow,
  assertAssessmentWindowEndedForPublish,
  computeAssessmentEndsAt,
  computeAssessmentWindow,
  computeOverallDurationSecs,
  normalizeGeneratedMcqQuestions,
  parseScheduleDateOrThrow,
  resolveAiQuizTierLimits,
} from "./assessment.helpers";
import {
  PROCTORING_LIMITS,
  assertAttemptActiveForWrite,
  assertExamWriteOpen,
  assertNotAssessmentBanned,
  computeProctoringCaps,
  computeServerElapsedSecs,
  isAttemptExpiredForLazyFinalize,
} from "./assessment.stateMachine";
import type {
  IAiGenerateQuestionsPayload,
  IAiGenerateQuestionsResponse,
  IAiQuizLimitsResponse,
  IAttemptConfigSnapshot,
  ICreateIntegrityFlagPayload,
  ICreateRecruiterIntegrityFlagPayload,
  ICreateTemplatePayload,
  IExitAttemptPayload,
  IMcqOption,
  IPublishScorePayload,
  IQuestionInput,
  IReviewAttemptPayload,
  ISanitizedMcqOption,
  ISnapshotQuestion,
  ISubmitAnswerPayload,
  IUpdateTemplatePayload,
} from "./assessment.interface";
import {
  getCandidateIntegrityHistory,
  getCandidateIntegritySummaryMap,
  summarizeCandidateIntegrity,
} from "./candidateIntegrity.helper";

// ─── Helpers ──────────────────────────────────────────────────────────────────

const normalizeQuestions = (questions: IQuestionInput[]) => {
  return questions.map((q) => {
    const seenIds = new Set<string>();
    const normalizedOptions: IMcqOption[] = q.options.map((opt, idx) => {
      const id = opt.id?.trim() || `opt_${idx + 1}_${crypto.randomBytes(3).toString("hex")}`;
      if (seenIds.has(id)) {
        throw new AppError(
          httpStatus.BAD_REQUEST,
          `Duplicate option id "${id}" in question "${q.text.slice(0, 40)}".`,
        );
      }
      seenIds.add(id);

      return {
        id,
        text: opt.text.trim(),
        marks: typeof opt.marks === "number" ? opt.marks : 0,
      };
    });

    const bestOption = normalizedOptions.reduce((best, curr) =>
      curr.marks > best.marks ? curr : best,
    );
    const maxMarks = Math.max(0, bestOption.marks);

    return {
      text: q.text.trim(),
      type: "MULTIPLE_CHOICE" as const,
      options: normalizedOptions,
      correctAnswer: bestOption.marks > 0 ? bestOption.id : "",
      points: maxMarks,
      timeLimitSecs: q.timeLimitSecs,
    };
  });
};

const parseMcqOptions = (raw: Prisma.JsonValue): IMcqOption[] => {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (item): item is Prisma.JsonObject =>
        Boolean(item && typeof item === "object" && !Array.isArray(item)),
    )
    .map((item, idx) => ({
      id: typeof item.id === "string" ? item.id : `opt_${idx + 1}`,
      text: typeof item.text === "string" ? item.text : "",
      marks: typeof item.marks === "number" ? item.marks : 0,
    }));
};

const parseConfigSnapshot = (raw: Prisma.JsonValue): IAttemptConfigSnapshot | null => {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.questions)) return null;

  return obj as unknown as IAttemptConfigSnapshot;
};

const sanitizeOptionsForCandidate = (options: IMcqOption[]): ISanitizedMcqOption[] =>
  options.map(({ id, text }) => ({ id, text }));

let serviceClock: Clock = systemClock;

export const setAssessmentServiceClock = (clock: Clock): void => {
  serviceClock = clock;
};

const getNow = (): Date => serviceClock.now();
const getNowMs = (): number => serviceClock.nowMs();

const notifyMarksPublishedSafe = async (
  recipients: Array<{ userId: string; jobTitle: string }>,
): Promise<void> => {
  if (recipients.length === 0) return;
  try {
    const payloads = recipients.map((r) => ({
      userId: r.userId,
      category: "ASSESSMENT",
      title: "Assessment Marks Published",
      message: `Your assessment marks for ${r.jobTitle} have been published.`,
      targetUrl: "/candidate/assessments",
    }));
    if (payloads.length === 1) {
      await NotificationService.send(payloads[0]!);
    } else {
      await NotificationService.sendMany(payloads);
    }
  } catch (err) {
    console.error("[AssessmentService] Failed to send score published notification:", err);
  }
};

const getRecruiterProfileOrThrow = async (userId: string) => {
  const recruiter = await prisma.recruiterProfile.findUnique({
    where: { userId },
  });
  if (!recruiter) {
    throw new AppError(httpStatus.FORBIDDEN, "Recruiter profile not found.");
  }
  return recruiter;
};

const getCandidateProfileOrThrow = async (userId: string) => {
  const candidate = await prisma.candidateProfile.findUnique({
    where: { userId },
    include: {
      user: {
        select: {
          id: true,
          isAssessmentBanned: true,
        },
      },
    },
  });
  if (!candidate) {
    throw new AppError(httpStatus.FORBIDDEN, "Candidate profile not found.");
  }
  return candidate;
};

const isPrismaUniqueConstraintError = (err: unknown): boolean =>
  Boolean(
    err &&
      typeof err === "object" &&
      "code" in err &&
      (err as { code?: unknown }).code === "P2002",
  );

const isPrismaNotFoundError = (err: unknown): boolean =>
  Boolean(
    err &&
      typeof err === "object" &&
      "code" in err &&
      (err as { code?: unknown }).code === "P2025",
  );

const lockAttemptRow = async (tx: Prisma.TransactionClient, attemptId: string) => {
  const rows = await tx.$queryRaw<
    Array<{
      id: string;
      status: string;
      applicationId: string;
      applicationStatus: string;
      isAssessmentBanned?: boolean;
    }>
  >`
    SELECT
      aa."id",
      aa."status"::text AS "status",
      aa."applicationId",
      a."status"::text AS "applicationStatus",
      u."isAssessmentBanned" AS "isAssessmentBanned"
    FROM "AssessmentAttempt" aa
    INNER JOIN "Application" a ON a."id" = aa."applicationId"
    INNER JOIN "CandidateProfile" cp ON cp."id" = a."candidateId"
    INNER JOIN "User" u ON u."id" = cp."userId"
    WHERE aa."id" = ${attemptId}
    FOR UPDATE OF aa
  `;

  const locked = rows[0];
  if (!locked) {
    throw new AppError(httpStatus.NOT_FOUND, "Assessment attempt not found.");
  }
  return locked;
};

const lockActiveAttemptOrThrow = async (
  tx: Prisma.TransactionClient,
  attemptId: string,
) => {
  const locked = await lockAttemptRow(tx, attemptId);
  assertNotAssessmentBanned(Boolean(locked.isAssessmentBanned));
  assertAttemptActiveForWrite(locked.status, locked.applicationStatus);
  return locked;
};

const getOwnedActiveAttemptOrThrow = async (userId: string, attemptId: string) => {
  const candidate = await getCandidateProfileOrThrow(userId);
  assertNotAssessmentBanned(candidate.user.isAssessmentBanned);

  const attempt = await prisma.assessmentAttempt.findUnique({
    where: { id: attemptId },
    include: {
      application: {
        select: {
          id: true,
          candidateId: true,
          jobId: true,
          status: true,
        },
      },
    },
  });

  if (!attempt || attempt.application.candidateId !== candidate.id) {
    throw new AppError(httpStatus.NOT_FOUND, "Assessment attempt not found.");
  }

  assertAttemptActiveForWrite(attempt.status, attempt.application.status);

  return attempt;
};

// ─── Recruiter: Template Management ───────────────────────────────────────────

const createTemplate = async (userId: string, payload: ICreateTemplatePayload) => {
  const recruiter = await getRecruiterProfileOrThrow(userId);
  const normalized = normalizeQuestions(payload.questions);

  const { startsAt, endsAt, overallDurationSecs } = computeAssessmentWindow(
    payload.startsAt,
    normalized,
  );

  return prisma.assessmentTemplate.create({
    data: {
      companyId: recruiter.companyId,
      createdById: recruiter.id,
      title: payload.title,
      description: payload.description,
      overallDurationSecs,
      startsAt,
      endsAt,
      questions: {
        create: normalized.map((q) => ({
          text: q.text,
          type: q.type,
          options: q.options as unknown as Prisma.InputJsonValue,
          correctAnswer: q.correctAnswer,
          points: q.points,
          timeLimitSecs: q.timeLimitSecs,
        })),
      },
    },
    include: {
      questions: true,
    },
  });
};

const formatIntegrityFlag = (f: {
  id: string;
  type: string;
  description: string;
  timestamp: Date;
  snapshotId: string | null;
  audioSnapshotId: string | null;
  snapshot?: {
    id: string;
    imageUrl: string;
    elapsedSecs: number;
    timestamp: Date;
  } | null;
  audioSnapshot?: {
    id: string;
    audioUrl: string;
    durationSecs: number;
    elapsedSecs: number;
    timestamp: Date;
  } | null;
  flaggedByRecruiter?: {
    id: string;
    name: string;
  } | null;
}) => ({
  id: f.id,
  type: f.type,
  description: f.description,
  timestamp: f.timestamp,
  snapshotId: f.snapshotId,
  audioSnapshotId: f.audioSnapshotId,
  snapshot: f.snapshot
    ? {
        id: f.snapshot.id,
        imageUrl: f.snapshot.imageUrl,
        elapsedSecs: f.snapshot.elapsedSecs,
        timestamp: f.snapshot.timestamp,
      }
    : null,
  audioSnapshot: f.audioSnapshot
    ? {
        id: f.audioSnapshot.id,
        audioUrl: f.audioSnapshot.audioUrl,
        durationSecs: f.audioSnapshot.durationSecs,
        elapsedSecs: f.audioSnapshot.elapsedSecs,
        timestamp: f.audioSnapshot.timestamp,
      }
    : null,
  flaggedBy: f.flaggedByRecruiter
    ? {
        recruiterProfileId: f.flaggedByRecruiter.id,
        name: f.flaggedByRecruiter.name,
      }
    : null,
});

const getRecruiterOwnedAttemptOrThrow = async (userId: string, attemptId: string) => {
  const recruiter = await getRecruiterProfileOrThrow(userId);

  const attempt = await prisma.assessmentAttempt.findUnique({
    where: { id: attemptId },
    include: {
      application: {
        include: {
          job: { select: { companyId: true } },
        },
      },
      _count: {
        select: { integrityFlags: true },
      },
    },
  });

  if (!attempt || attempt.application.job.companyId !== recruiter.companyId) {
    throw new AppError(httpStatus.NOT_FOUND, "Assessment attempt not found.");
  }

  return { recruiter, attempt };
};

const listCompanyTemplates = async (userId: string) => {
  const recruiter = await getRecruiterProfileOrThrow(userId);

  const templates = await prisma.assessmentTemplate.findMany({
    where: { companyId: recruiter.companyId },
    include: {
      questions: {
        select: {
          id: true,
          points: true,
          timeLimitSecs: true,
        },
      },
      jobs: {
        select: {
          id: true,
          title: true,
          status: true,
          applications: {
            select: {
              assessmentAttempt: {
                select: {
                  id: true,
                  status: true,
                  isScorePublished: true,
                  reviewVerdict: true,
                  _count: {
                    select: {
                      integrityFlags: true,
                      snapshots: true,
                    },
                  },
                },
              },
            },
          },
        },
        orderBy: { createdAt: "desc" },
      },
      _count: {
        select: {
          jobs: true,
          questions: true,
        },
      },
    },
    orderBy: { id: "desc" },
  });

  return templates.map((t) => {
    const jobs = t.jobs ?? [];
    let attemptCount = 0;
    let completedAttemptCount = 0;
    let publishedScoreCount = 0;
    let pendingReviewCount = 0;
    let flagCount = 0;
    let snapshotCount = 0;

    for (const job of jobs) {
      for (const app of job.applications ?? []) {
        const attempt = app.assessmentAttempt;
        if (attempt) {
          attemptCount += 1;
          if (attempt.status === "COMPLETED" || attempt.status === "REVIEWED") {
            completedAttemptCount += 1;
          }
          if (attempt.isScorePublished) {
            publishedScoreCount += 1;
          }
          if (attempt.status !== "STARTED" && attempt.reviewVerdict === "PENDING") {
            pendingReviewCount += 1;
          }
          flagCount += attempt._count?.integrityFlags ?? 0;
          snapshotCount += attempt._count?.snapshots ?? 0;
        }
      }
    }

    return {
      id: t.id,
      title: t.title,
      description: t.description,
      overallDurationSecs: t.overallDurationSecs,
      startsAt: t.startsAt,
      endsAt: t.endsAt,
      questionCount: t._count.questions,
      attachedJobCount: t._count.jobs,
      maxPossibleScore: t.questions.reduce((sum, q) => sum + q.points, 0),
      jobs: jobs.map((j) => ({
        id: j.id,
        title: j.title,
        status: j.status,
      })),
      attemptCount,
      completedAttemptCount,
      publishedScoreCount,
      pendingReviewCount,
      flagCount,
      snapshotCount,
    };
  });
};

const getTemplateById = async (userId: string, templateId: string) => {
  const recruiter = await getRecruiterProfileOrThrow(userId);

  const template = await prisma.assessmentTemplate.findFirst({
    where: {
      id: templateId,
      companyId: recruiter.companyId,
    },
    include: {
      questions: true,
      _count: {
        select: { jobs: true },
      },
    },
  });

  if (!template) {
    throw new AppError(httpStatus.NOT_FOUND, "Assessment template not found.");
  }

  return {
    ...template,
    maxPossibleScore: template.questions.reduce((sum, q) => sum + q.points, 0),
    questions: template.questions.map((q) => ({
      id: q.id,
      text: q.text,
      type: q.type,
      timeLimitSecs: q.timeLimitSecs,
      maxMarks: q.points,
      options: parseMcqOptions(q.options),
    })),
  };
};

const updateTemplate = async (
  userId: string,
  templateId: string,
  payload: IUpdateTemplatePayload,
) => {
  const recruiter = await getRecruiterProfileOrThrow(userId);
  let scheduleChanged = false;
  let scheduledStartsAt: Date | null = null;
  let scheduledEndsAt: Date | null = null;

  const updatedTemplate = await prisma.$transaction(async (tx) => {
    // Lock the AssessmentTemplate row FOR UPDATE (same lock taken by startAssessment & deleteTemplate)
    // so concurrent startAssessment cannot snapshot question IDs that are about to be deleted.
    const lockedTemplates = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id"
      FROM "AssessmentTemplate"
      WHERE "id" = ${templateId} AND "companyId" = ${recruiter.companyId}
      FOR UPDATE
    `;

    if (!lockedTemplates[0]) {
      throw new AppError(httpStatus.NOT_FOUND, "Assessment template not found.");
    }

    const existing = await tx.assessmentTemplate.findFirst({
      where: {
        id: templateId,
        companyId: recruiter.companyId,
      },
      include: {
        questions: {
          select: { id: true, timeLimitSecs: true },
        },
      },
    });

    if (!existing) {
      throw new AppError(httpStatus.NOT_FOUND, "Assessment template not found.");
    }

    let nextOverallDuration =
      existing.questions.length > 0
        ? computeOverallDurationSecs(existing.questions)
        : existing.overallDurationSecs;

    if (payload.questions) {
      const attemptCount = await tx.assessmentAttempt.count({
        where: {
          application: {
            job: { assessmentId: templateId },
          },
        },
      });
      if (attemptCount > 0) {
        throw new AppError(
          httpStatus.CONFLICT,
          "Cannot modify questions on a template once any candidate attempt exists. Create a new template instead.",
        );
      }

      const existingQuestionIds = existing.questions.map((q) => q.id);
      if (existingQuestionIds.length > 0) {
        const answeredCount = await tx.assessmentAnswer.count({
          where: { questionId: { in: existingQuestionIds } },
        });
        if (answeredCount > 0) {
          throw new AppError(
            httpStatus.CONFLICT,
            "Cannot modify questions on a template that already has candidate submissions. Create a new template instead.",
          );
        }
      }

      const normalized = normalizeQuestions(payload.questions);
      nextOverallDuration = computeOverallDurationSecs(normalized);

      await tx.question.deleteMany({ where: { templateId } });
      await tx.question.createMany({
        data: normalized.map((q) => ({
          templateId,
          text: q.text,
          type: q.type,
          options: q.options as unknown as Prisma.InputJsonValue,
          correctAnswer: q.correctAnswer,
          points: q.points,
          timeLimitSecs: q.timeLimitSecs,
        })),
      });
    }

    const nextStartsAt =
      payload.startsAt !== undefined
        ? parseScheduleDateOrThrow(payload.startsAt, "startsAt")
        : existing.startsAt;

    if (!nextStartsAt) {
      throw new AppError(
        httpStatus.BAD_REQUEST,
        "A scheduled startsAt datetime is required for assessment templates.",
      );
    }

    const nextEndsAt = computeAssessmentEndsAt(nextStartsAt, nextOverallDuration);
    scheduleChanged =
      payload.startsAt !== undefined &&
      (!existing.startsAt || existing.startsAt.getTime() !== nextStartsAt.getTime());
    scheduledStartsAt = nextStartsAt;
    scheduledEndsAt = nextEndsAt;

    return tx.assessmentTemplate.update({
      where: { id: templateId },
      data: {
        title: payload.title ?? existing.title,
        description: payload.description ?? existing.description,
        overallDurationSecs: nextOverallDuration,
        startsAt: nextStartsAt,
        endsAt: nextEndsAt,
      },
      include: {
        questions: true,
      },
    });
  });

  if (scheduleChanged && scheduledStartsAt && isEmailEnabled()) {
    const startsAtIso = (scheduledStartsAt as Date).toISOString();
    const deadlineText = formatScheduleWindowText(scheduledStartsAt, scheduledEndsAt);
    void (async () => {
      const pendingApps = await prisma.application.findMany({
        where: {
          status: "ASSESSMENT_PENDING",
          assessmentAttempt: null,
          job: {
            assessmentId: templateId,
            status: "ACTIVE",
          },
        },
        select: {
          id: true,
          job: {
            select: {
              title: true,
              company: { select: { name: true } },
            },
          },
          candidate: {
            select: {
              user: { select: { id: true, name: true, email: true } },
            },
          },
        },
      });

      for (const app of pendingApps) {
        const candUser = app.candidate?.user;
        if (!candUser?.email) continue;
        await EmailService.sendAssessmentReady({
          userId: candUser.id,
          to: candUser.email,
          recipientName: candUser.name,
          assessmentTitle: updatedTemplate.title,
          jobTitle: app.job.title,
          companyName: app.job.company.name,
          durationMinutes: Math.max(1, Math.round(updatedTemplate.overallDurationSecs / 60)),
          deadlineText,
          assessmentUrl: "/candidate/assessments",
          idempotencyKey: `assessment_ready:${app.id}:${templateId}:${startsAtIso}`,
        });
      }
    })().catch((err) => {
      const code = (err as { code?: string; name?: string })?.code ?? "UNKNOWN";
      console.warn(`[assessment] Failed to dispatch rescheduled assessment emails (code=${code}).`);
    });
  }

  return updatedTemplate;
};

const formatScheduleWindowText = (
  startsAt: Date | null | undefined,
  endsAt: Date | null | undefined,
): string | null => {
  const fmt = (d: Date) =>
    d.toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "UTC",
    }) + " UTC";
  if (startsAt && endsAt) return `${fmt(startsAt)} to ${fmt(endsAt)}`;
  if (endsAt) return `Ends ${fmt(endsAt)}`;
  if (startsAt) return `Starts ${fmt(startsAt)}`;
  return null;
};

const deleteTemplate = async (userId: string, templateId: string) => {
  const recruiter = await getRecruiterProfileOrThrow(userId);

  await prisma.$transaction(async (tx) => {
    const lockedTemplates = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id"
      FROM "AssessmentTemplate"
      WHERE "id" = ${templateId} AND "companyId" = ${recruiter.companyId}
      FOR UPDATE
    `;

    if (!lockedTemplates[0]) {
      throw new AppError(httpStatus.NOT_FOUND, "Assessment template not found.");
    }

    const existing = await tx.assessmentTemplate.findFirst({
      where: {
        id: templateId,
        companyId: recruiter.companyId,
      },
      include: {
        questions: { select: { id: true } },
        _count: { select: { jobs: true } },
      },
    });

    if (!existing) {
      throw new AppError(httpStatus.NOT_FOUND, "Assessment template not found.");
    }

    if (existing._count.jobs > 0) {
      throw new AppError(
        httpStatus.CONFLICT,
        "Cannot delete a template that is currently attached to one or more jobs.",
      );
    }

    const attemptCount = await tx.assessmentAttempt.count({
      where: {
        application: {
          job: { assessmentId: templateId },
        },
      },
    });
    if (attemptCount > 0) {
      throw new AppError(
        httpStatus.CONFLICT,
        "Cannot delete a template that has existing candidate attempts.",
      );
    }

    const questionIds = existing.questions.map((q) => q.id);
    if (questionIds.length > 0) {
      const answerCount = await tx.assessmentAnswer.count({
        where: { questionId: { in: questionIds } },
      });
      if (answerCount > 0) {
        throw new AppError(
          httpStatus.CONFLICT,
          "Cannot delete a template with existing candidate answers.",
        );
      }
    }

    await tx.question.deleteMany({ where: { templateId } });
    await tx.assessmentTemplate.delete({ where: { id: templateId } });
  });

  return { deleted: true, id: templateId };
};

// ─── Candidate: Strict 1-Attempt Exam Flow ────────────────────────────────────

const startAssessment = async (userId: string, applicationId: string) => {
  const candidate = await getCandidateProfileOrThrow(userId);

  if (candidate.user.isAssessmentBanned) {
    throw new AppError(
      httpStatus.FORBIDDEN,
      "Your account is currently restricted from taking assessments.",
    );
  }

  const application = await prisma.application.findUnique({
    where: { id: applicationId },
    include: {
      job: {
        include: {
          assessment: {
            include: {
              questions: true,
            },
          },
        },
      },
      assessmentAttempt: {
        select: { id: true, status: true },
      },
    },
  });

  if (!application || application.candidateId !== candidate.id) {
    throw new AppError(httpStatus.NOT_FOUND, "Application not found.");
  }

  // Strict single-attempt rule: no retries and no re-entry once started
  if (application.assessmentAttempt) {
    throw new AppError(
      httpStatus.CONFLICT,
      "You have already started or completed this assessment. Each assessment can only be attempted once.",
    );
  }

  if (!isJobOpen({ status: application.job.status, closesAt: application.job.closesAt }, getNow())) {
    throw new AppError(
      httpStatus.FORBIDDEN,
      "This job opening is closed and its assessment can no longer be started.",
    );
  }

  if (!["APPLIED", "ASSESSMENT_PENDING"].includes(application.status)) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      `Assessment cannot be started when application status is ${application.status}.`,
    );
  }

  const template = application.job.assessment;
  if (!template || template.questions.length === 0) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "This job does not have an active assessment configured.",
    );
  }

  assertAssessmentStartWindow(template, getNow());

  let startedResult: {
    attempt: { id: string; applicationId: string; status: string; startedAt: Date };
    windowState: ReturnType<typeof assertAssessmentStartWindow>;
    snapshotQuestions: ISnapshotQuestion[];
    templateTitle: string;
    templateDescription: string;
    overallDurationSecs: number;
  };
  try {
    startedResult = await prisma.$transaction(async (tx) => {
      // Lock AssessmentTemplate row FIRST (same lock taken by updateTemplate / deleteTemplate)
      // to eliminate the edit-vs-start race that would otherwise orphan question IDs.
      const lockedTemplates = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id"
        FROM "AssessmentTemplate"
        WHERE "id" = ${template.id}
        FOR UPDATE
      `;

      if (!lockedTemplates[0]) {
        throw new AppError(
          httpStatus.BAD_REQUEST,
          "This job does not have an active assessment configured.",
        );
      }

      const lockedApps = await tx.$queryRaw<Array<{ id: string; status: string }>>`
        SELECT "id", "status"::text AS "status"
        FROM "Application"
        WHERE "id" = ${application.id}
        FOR UPDATE
      `;

      const lockedApp = lockedApps[0];
      if (!lockedApp) {
        throw new AppError(httpStatus.NOT_FOUND, "Application not found.");
      }

      if (!["APPLIED", "ASSESSMENT_PENDING"].includes(lockedApp.status)) {
        throw new AppError(
          httpStatus.BAD_REQUEST,
          `Assessment cannot be started when application status is ${lockedApp.status}.`,
        );
      }

      const existingAttempt = await tx.assessmentAttempt.findUnique({
        where: { applicationId: application.id },
        select: { id: true },
      });

      if (existingAttempt) {
        throw new AppError(
          httpStatus.CONFLICT,
          "You have already started or completed this assessment. Each assessment can only be attempted once.",
        );
      }

      // Re-read the live template & questions UNDER the AssessmentTemplate FOR UPDATE lock
      // so every questionId stored in configSnapshot is guaranteed to exist in Question.
      const liveTemplate =
        (await tx.assessmentTemplate?.findUnique?.({
          where: { id: template.id },
          include: { questions: true },
        })) ?? template;

      if (!liveTemplate || liveTemplate.questions.length === 0) {
        throw new AppError(
          httpStatus.BAD_REQUEST,
          "This job does not have an active assessment configured.",
        );
      }

      const windowState = assertAssessmentStartWindow(liveTemplate, getNow());

      const snapshotQuestions: ISnapshotQuestion[] = liveTemplate.questions.map((q) => {
        const options = parseMcqOptions(q.options);
        const optionMaxMarks =
          options.length > 0 ? Math.max(0, ...options.map((o) => o.marks)) : 0;
        const maxMarks = optionMaxMarks > 0 ? optionMaxMarks : Math.max(0, q.points);
        return {
          id: q.id,
          text: q.text,
          timeLimitSecs: q.timeLimitSecs,
          maxMarks,
          options,
        };
      });

      const configSnapshot: IAttemptConfigSnapshot = {
        templateId: liveTemplate.id,
        title: liveTemplate.title,
        description: liveTemplate.description,
        overallDurationSecs: liveTemplate.overallDurationSecs,
        startsAt: windowState.startsAt.toISOString(),
        endsAt: windowState.endsAt.toISOString(),
        maxPossibleScore: snapshotQuestions.reduce((sum, q) => sum + q.maxMarks, 0),
        questions: snapshotQuestions,
      };

      if (lockedApp.status === "APPLIED") {
        await tx.application.update({
          where: { id: application.id },
          data: { status: "ASSESSMENT_PENDING" },
        });
      }

      const createdAttempt = await tx.assessmentAttempt.create({
        data: {
          applicationId: application.id,
          status: "STARTED",
          configSnapshot: configSnapshot as unknown as Prisma.InputJsonValue,
        },
      });

      return {
        attempt: createdAttempt,
        windowState,
        snapshotQuestions,
        templateTitle: liveTemplate.title,
        templateDescription: liveTemplate.description,
        overallDurationSecs: liveTemplate.overallDurationSecs,
      };
    });
  } catch (err) {
    if (isPrismaUniqueConstraintError(err)) {
      throw new AppError(
        httpStatus.CONFLICT,
        "You have already started or completed this assessment. Each assessment can only be attempted once.",
      );
    }
    throw err;
  }

  const {
    attempt,
    windowState,
    snapshotQuestions,
    templateTitle,
    templateDescription,
    overallDurationSecs,
  } = startedResult;

  // Never expose per-option marks or total maxPossibleScore to the candidate during the exam;
  // question-level maxMarks is safe to display.
  return {
    attemptId: attempt.id,
    applicationId: attempt.applicationId,
    status: attempt.status,
    startedAt: attempt.startedAt,
    startsAt: windowState.startsAt.toISOString(),
    endsAt: windowState.endsAt.toISOString(),
    serverNow: windowState.serverNow,
    remainingWindowSecs: windowState.remainingWindowSecs,
    title: templateTitle,
    description: templateDescription,
    overallDurationSecs,
    totalQuestions: snapshotQuestions.length,
    questions: snapshotQuestions.map((q) => ({
      id: q.id,
      text: q.text,
      timeLimitSecs: q.timeLimitSecs,
      maxMarks: q.maxMarks,
      options: sanitizeOptionsForCandidate(q.options),
    })),
  };
};

const submitAnswer = async (
  userId: string,
  attemptId: string,
  payload: ISubmitAnswerPayload,
) => {
  const attempt = await getOwnedActiveAttemptOrThrow(userId, attemptId);

  const snapshot = parseConfigSnapshot(attempt.configSnapshot);
  assertAnswerSubmitWindow(snapshot?.endsAt, new Date());

  const question = snapshot?.questions.find((q) => q.id === payload.questionId);

  if (!question) {
    throw new AppError(httpStatus.BAD_REQUEST, "Question does not belong to this assessment.");
  }

  const selectedOption = question.options.find((opt) => opt.id === payload.selectedOptionId);
  if (!selectedOption) {
    throw new AppError(httpStatus.BAD_REQUEST, "Selected option is invalid for this question.");
  }

  const earnedScore = selectedOption.marks;
  const isCorrect = earnedScore > 0;
  const serverElapsedSecs = computeServerElapsedSecs(attempt.startedAt ?? getNow(), getNowMs());
  const maxDurationSecs = snapshot?.overallDurationSecs ?? 7200;
  const authoritativeTimeTakenSecs = Math.min(serverElapsedSecs, Math.max(0, maxDurationSecs));

  let saved;
  try {
    saved = await prisma.$transaction(async (tx) => {
      await lockActiveAttemptOrThrow(tx, attemptId);
      assertAnswerSubmitWindow(snapshot?.endsAt, getNow());

      const existingAnswer = await tx.assessmentAnswer.findUnique({
        where: {
          attemptId_questionId: {
            attemptId,
            questionId: payload.questionId,
          },
        },
      });

      if (existingAnswer) {
        throw new AppError(
          httpStatus.CONFLICT,
          "This question has already been answered and cannot be changed.",
        );
      }

      return tx.assessmentAnswer.create({
        data: {
          attemptId,
          questionId: payload.questionId,
          providedAnswer: selectedOption.id,
          isCorrect,
          score: earnedScore,
          timeTakenSecs: authoritativeTimeTakenSecs,
        },
      });
    });
  } catch (err) {
    if (isPrismaUniqueConstraintError(err)) {
      throw new AppError(
        httpStatus.CONFLICT,
        "This question has already been answered and cannot be changed.",
      );
    }
    throw err;
  }

  // Hide score/isCorrect until recruiter publishes marks; preserve client time only as untrusted metadata.
  return {
    answerId: saved.id,
    questionId: saved.questionId,
    selectedOptionId: saved.providedAnswer,
    timeTakenSecs: saved.timeTakenSecs,
    clientTimeTakenSecs: payload.timeTakenSecs,
  };
};

const uploadCameraSnapshot = async (
  userId: string,
  attemptId: string,
  file: Express.Multer.File | undefined,
  elapsedSecsInput?: number,
) => {
  if (!file) {
    throw new AppError(httpStatus.BAD_REQUEST, "Camera snapshot image file is required.");
  }

  if (file.buffer.length > PROCTORING_LIMITS.MAX_SNAPSHOT_BYTES) {
    throw new AppError(
      httpStatus.REQUEST_ENTITY_TOO_LARGE,
      "Camera snapshot exceeds the 5 MB file size limit.",
    );
  }

  if (
    !(IMAGE_MIME_TYPES as readonly string[]).includes(file.mimetype) ||
    !hasValidSignature(file.buffer, file.mimetype)
  ) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "Invalid image file content. Upload a valid JPEG, PNG, or WebP image.",
    );
  }

  const attempt = await getOwnedActiveAttemptOrThrow(userId, attemptId);
  const configSnapshot = parseConfigSnapshot(attempt.configSnapshot);
  assertExamWriteOpen(configSnapshot?.endsAt, getNowMs());

  const { maxSnapshots } = computeProctoringCaps(configSnapshot?.overallDurationSecs ?? 300);
  const preCount = await prisma.assessmentSnapshot.count({ where: { attemptId } });
  if (preCount >= maxSnapshots) {
    throw new AppError(
      httpStatus.TOO_MANY_REQUESTS,
      `Snapshot upload limit (${maxSnapshots}) reached for this assessment attempt.`,
    );
  }

  const elapsedSecs = computeServerElapsedSecs(attempt.startedAt, getNowMs());

  const uploaded = await uploadToCloudinary(
    file.buffer,
    `talentgraph/proctoring/${attemptId}/snapshots`,
    { resource_type: "image" },
  );

  let snapshot;
  try {
    snapshot = await prisma.$transaction(async (tx) => {
      await lockActiveAttemptOrThrow(tx, attemptId);
      assertExamWriteOpen(configSnapshot?.endsAt, getNowMs());

      const lockedCount = await tx.assessmentSnapshot.count({ where: { attemptId } });
      if (lockedCount >= maxSnapshots) {
        throw new AppError(
          httpStatus.TOO_MANY_REQUESTS,
          `Snapshot upload limit (${maxSnapshots}) reached for this assessment attempt.`,
        );
      }

      return tx.assessmentSnapshot.create({
        data: {
          attemptId,
          imageUrl: uploaded.secure_url,
          elapsedSecs,
          timestamp: getNow(),
        },
      });
    });
  } catch (err) {
    void deleteFromCloudinary(uploaded.public_id, "image").catch(() => {});
    throw err;
  }

  return {
    id: snapshot.id,
    attemptId: snapshot.attemptId,
    elapsedSecs: snapshot.elapsedSecs,
    clientElapsedSecs: elapsedSecsInput ?? null,
    timestamp: snapshot.timestamp,
  };
};

const uploadAudioSnapshot = async (
  userId: string,
  attemptId: string,
  file: Express.Multer.File | undefined,
  elapsedSecsInput?: number,
  durationSecsInput?: number,
) => {
  if (!file) {
    throw new AppError(httpStatus.BAD_REQUEST, "Audio clip file is required.");
  }

  if (file.buffer.length > PROCTORING_LIMITS.MAX_AUDIO_BYTES) {
    throw new AppError(
      httpStatus.REQUEST_ENTITY_TOO_LARGE,
      "Audio clip exceeds the 10 MB file size limit.",
    );
  }

  if (
    !(AUDIO_MIME_TYPES as readonly string[]).includes(file.mimetype) ||
    !hasValidSignature(file.buffer, file.mimetype)
  ) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "Invalid audio file content. Upload a valid M4A, MP4, AAC, MP3, WAV, WebM, OGG, or 3GP clip.",
    );
  }

  const attempt = await getOwnedActiveAttemptOrThrow(userId, attemptId);
  const configSnapshot = parseConfigSnapshot(attempt.configSnapshot);
  assertExamWriteOpen(configSnapshot?.endsAt, getNowMs());

  const { maxAudioSnapshots } = computeProctoringCaps(configSnapshot?.overallDurationSecs ?? 300);
  const preCount = await prisma.assessmentAudioSnapshot.count({ where: { attemptId } });
  if (preCount >= maxAudioSnapshots) {
    throw new AppError(
      httpStatus.TOO_MANY_REQUESTS,
      `Audio upload limit (${maxAudioSnapshots}) reached for this assessment attempt.`,
    );
  }

  const elapsedSecs = computeServerElapsedSecs(attempt.startedAt, getNowMs());
  const durationSecs =
    typeof durationSecsInput === "number" && Number.isFinite(durationSecsInput) && durationSecsInput > 0
      ? Math.min(Math.floor(durationSecsInput), PROCTORING_LIMITS.MAX_AUDIO_DURATION_SECS)
      : 30;

  // Cloudinary stores and streams audio clips under resource_type: "video"
  const uploaded = await uploadToCloudinary(
    file.buffer,
    `talentgraph/proctoring/${attemptId}/audio`,
    { resource_type: "video" },
  );

  let audioSnapshot;
  try {
    audioSnapshot = await prisma.$transaction(async (tx) => {
      await lockActiveAttemptOrThrow(tx, attemptId);
      assertExamWriteOpen(configSnapshot?.endsAt, getNowMs());

      const lockedCount = await tx.assessmentAudioSnapshot.count({ where: { attemptId } });
      if (lockedCount >= maxAudioSnapshots) {
        throw new AppError(
          httpStatus.TOO_MANY_REQUESTS,
          `Audio upload limit (${maxAudioSnapshots}) reached for this assessment attempt.`,
        );
      }

      return tx.assessmentAudioSnapshot.create({
        data: {
          attemptId,
          audioUrl: uploaded.secure_url,
          durationSecs,
          elapsedSecs,
          decibelLevel: 0,
          detectedVoiceCount: 0,
          transcription: "",
          timestamp: getNow(),
        },
      });
    });
  } catch (err) {
    void deleteFromCloudinary(uploaded.public_id, "video").catch(() => {});
    throw err;
  }

  return {
    id: audioSnapshot.id,
    attemptId: audioSnapshot.attemptId,
    durationSecs: audioSnapshot.durationSecs,
    elapsedSecs: audioSnapshot.elapsedSecs,
    clientElapsedSecs: elapsedSecsInput ?? null,
    timestamp: audioSnapshot.timestamp,
  };
};

const reportIntegrityFlag = async (
  userId: string,
  attemptId: string,
  payload: ICreateIntegrityFlagPayload,
) => {
  const attempt = await getOwnedActiveAttemptOrThrow(userId, attemptId);
  const configSnapshot = parseConfigSnapshot(attempt.configSnapshot);
  assertExamWriteOpen(configSnapshot?.endsAt, getNowMs());

  // Never auto-ban: recruiter reviews flags with evidence and decides
  const flag = await prisma.$transaction(async (tx) => {
    await lockActiveAttemptOrThrow(tx, attemptId);
    assertExamWriteOpen(configSnapshot?.endsAt, getNowMs());

    if (payload.audioSnapshotId) {
      const audio = await tx.assessmentAudioSnapshot.findFirst({
        where: {
          id: payload.audioSnapshotId,
          attemptId,
        },
        select: { id: true },
      });
      if (!audio) {
        throw new AppError(httpStatus.BAD_REQUEST, "audioSnapshotId does not belong to this attempt.");
      }
    }

    return tx.integrityFlag.create({
      data: {
        attemptId,
        audioSnapshotId: payload.audioSnapshotId ?? null,
        type: payload.type,
        description: payload.description,
        timestamp: getNow(),
      },
    });
  });

  return {
    id: flag.id,
    attemptId: flag.attemptId,
    type: flag.type,
    timestamp: flag.timestamp,
  };
};

/**
 * Single idempotent finalizer used by explicit submit/exit AND lazy finalization
 * on read, review, and publish after `endsAt + graceMs`.
 */
const finalizeAttempt = async (params: {
  attemptId: string;
  applicationId: string;
  exitFlag?: { type: string; description: string };
  onAlreadyClosed: "throw" | "return";
  enforceNotBanned: boolean;
}) => {
  const { attemptId, applicationId, exitFlag, onAlreadyClosed, enforceNotBanned } = params;

  return prisma.$transaction(async (tx) => {
    const locked = await lockAttemptRow(tx, attemptId);

    if (enforceNotBanned) {
      assertNotAssessmentBanned(Boolean(locked.isAssessmentBanned));
    }

    if (locked.status !== "STARTED") {
      if (onAlreadyClosed === "throw") {
        assertAttemptActiveForWrite(locked.status, locked.applicationStatus);
      }
      const existing = await tx.assessmentAttempt.findUnique({
        where: { id: attemptId },
      });
      const answeredCount = await tx.assessmentAnswer.count({ where: { attemptId } });
      return {
        attempt: existing!,
        answeredCount,
        applicationStatus: locked.applicationStatus,
        transitioned: false,
      };
    }

    if (locked.applicationStatus === "REJECTED" && onAlreadyClosed === "throw") {
      assertAttemptActiveForWrite(locked.status, locked.applicationStatus);
    }

    if (exitFlag) {
      await tx.integrityFlag.create({
        data: {
          attemptId,
          type: exitFlag.type,
          description: exitFlag.description,
          timestamp: getNow(),
        },
      });
    }

    const answers = await tx.assessmentAnswer.findMany({
      where: { attemptId },
      select: { score: true },
    });

    const totalScore = answers.reduce((sum, a) => sum + a.score, 0);

    let updatedAttempt;
    try {
      // Conditional state-machine transition: STARTED -> COMPLETED
      updatedAttempt = await tx.assessmentAttempt.update({
        where: { id: attemptId, status: "STARTED" },
        data: {
          status: "COMPLETED",
          totalScore,
          completedAt: getNow(),
        },
      });
    } catch (err) {
      if (isPrismaNotFoundError(err)) {
        if (onAlreadyClosed === "throw") {
          throw new AppError(
            httpStatus.CONFLICT,
            "This assessment is already closed and can no longer be modified.",
          );
        }
        const existing = await tx.assessmentAttempt.findUnique({ where: { id: attemptId } });
        return {
          attempt: existing!,
          answeredCount: answers.length,
          applicationStatus: locked.applicationStatus,
          transitioned: false,
        };
      }
      throw err;
    }

    // Move application to UNDER_REVIEW only if it is still awaiting assessment
    const appUpdate = await tx.application.updateMany({
      where: {
        id: applicationId,
        status: { in: ["APPLIED", "ASSESSMENT_PENDING"] },
      },
      data: { status: "UNDER_REVIEW" },
    });

    let applicationStatus = "UNDER_REVIEW";
    if (appUpdate.count === 0) {
      const currentApp = await tx.application.findUnique({
        where: { id: applicationId },
        select: { status: true },
      });
      if (currentApp?.status === "REJECTED" && onAlreadyClosed === "throw") {
        throw new AppError(
          httpStatus.CONFLICT,
          "Your application has been rejected. This assessment can no longer be modified.",
        );
      }
      applicationStatus = currentApp?.status ?? locked.applicationStatus;
    }

    return {
      attempt: updatedAttempt,
      answeredCount: answers.length,
      applicationStatus,
      transitioned: true,
    };
  });
};

const lazyFinalizeAttemptIfExpired = async <
  T extends {
    id: string;
    applicationId: string;
    status: string;
    totalScore?: number;
    completedAt?: Date | null;
    configSnapshot: Prisma.JsonValue;
    application?: { status?: string };
  },
>(
  attempt: T,
): Promise<T> => {
  const snapshot = parseConfigSnapshot(attempt.configSnapshot);
  if (!isAttemptExpiredForLazyFinalize(attempt.status, snapshot?.endsAt, getNowMs())) {
    return attempt;
  }

  const finalized = await finalizeAttempt({
    attemptId: attempt.id,
    applicationId: attempt.applicationId,
    onAlreadyClosed: "return",
    enforceNotBanned: false,
  });

  return {
    ...attempt,
    status: finalized.attempt.status,
    totalScore: finalized.attempt.totalScore,
    completedAt: finalized.attempt.completedAt,
    ...(attempt.application
      ? {
          application: {
            ...attempt.application,
            status: finalized.applicationStatus,
          },
        }
      : {}),
  };
};

const submitAssessment = async (userId: string, attemptId: string) => {
  const attempt = await getOwnedActiveAttemptOrThrow(userId, attemptId);
  const snapshot = parseConfigSnapshot(attempt.configSnapshot);

  const { attempt: updated, answeredCount, applicationStatus } = await finalizeAttempt({
    attemptId: attempt.id,
    applicationId: attempt.applicationId,
    onAlreadyClosed: "throw",
    enforceNotBanned: true,
  });

  // Marks remain hidden until recruiter publishes them
  return {
    attemptId: updated.id,
    applicationId: updated.applicationId,
    status: updated.status,
    applicationStatus,
    completedAt: updated.completedAt,
    answeredCount,
    totalQuestions: snapshot?.questions.length ?? answeredCount,
    isScorePublished: updated.isScorePublished,
  };
};

const exitAssessment = async (
  userId: string,
  attemptId: string,
  payload: IExitAttemptPayload,
) => {
  const attempt = await getOwnedActiveAttemptOrThrow(userId, attemptId);
  const snapshot = parseConfigSnapshot(attempt.configSnapshot);

  const { attempt: updated, answeredCount, applicationStatus } = await finalizeAttempt({
    attemptId: attempt.id,
    applicationId: attempt.applicationId,
    exitFlag: {
      type: payload.flagType?.trim() || "EARLY_TAB_OR_APP_EXIT",
      description:
        payload.reason?.trim() ||
        "Candidate left the assessment screen and exited the exam early.",
    },
    onAlreadyClosed: "throw",
    enforceNotBanned: true,
  });

  return {
    attemptId: updated.id,
    applicationId: updated.applicationId,
    status: updated.status,
    applicationStatus,
    exitedEarly: true,
    completedAt: updated.completedAt,
    answeredCount,
    totalQuestions: snapshot?.questions.length ?? answeredCount,
    isScorePublished: updated.isScorePublished,
  };
};

const getCandidateAttemptResult = async (userId: string, attemptId: string) => {
  const candidate = await getCandidateProfileOrThrow(userId);

  const rawAttempt = await prisma.assessmentAttempt.findUnique({
    where: { id: attemptId },
    include: {
      application: {
        select: {
          id: true,
          candidateId: true,
          status: true,
          job: {
            select: {
              id: true,
              title: true,
            },
          },
        },
      },
      answers: true,
    },
  });

  if (!rawAttempt || rawAttempt.application.candidateId !== candidate.id) {
    throw new AppError(httpStatus.NOT_FOUND, "Assessment attempt not found.");
  }

  const attempt = await lazyFinalizeAttemptIfExpired(rawAttempt);

  const snapshot = parseConfigSnapshot(attempt.configSnapshot);
  const questionMap = new Map((snapshot?.questions ?? []).map((q) => [q.id, q]));

  const published = attempt.isScorePublished;

  return {
    attemptId: attempt.id,
    applicationId: attempt.applicationId,
    job: attempt.application.job,
    applicationStatus: attempt.application.status,
    status: attempt.status,
    startedAt: attempt.startedAt,
    completedAt: attempt.completedAt,
    isScorePublished: published,
    scorePublishedAt: published ? attempt.scorePublishedAt : null,
    totalScore: published ? attempt.totalScore : null,
    maxPossibleScore: published ? (snapshot?.maxPossibleScore ?? null) : null,
    totalQuestions: snapshot?.questions.length ?? attempt.answers.length,
    answeredCount: attempt.answers.length,
    answers: attempt.answers.map((ans) => {
      const q = questionMap.get(ans.questionId);
      const selectedOpt = q?.options.find((o) => o.id === ans.providedAnswer);

      return {
        questionId: ans.questionId,
        questionText: q?.text ?? "",
        selectedOptionId: ans.providedAnswer,
        selectedOptionText: selectedOpt?.text ?? "",
        timeTakenSecs: ans.timeTakenSecs,
        // Marks and option scoring only visible once recruiter publishes
        score: published ? ans.score : null,
        maxMarks: published ? (q?.maxMarks ?? null) : null,
        options: published
          ? (q?.options ?? [])
          : sanitizeOptionsForCandidate(q?.options ?? []),
      };
    }),
  };
};

// ─── Recruiter: Attempt Review, Proctoring Evidence & Score Publishing ────────

const listTemplateAttempts = async (userId: string, templateId: string) => {
  const recruiter = await getRecruiterProfileOrThrow(userId);

  const template = await prisma.assessmentTemplate.findFirst({
    where: {
      id: templateId,
      companyId: recruiter.companyId,
    },
    include: {
      questions: {
        select: {
          id: true,
          points: true,
        },
      },
      jobs: {
        select: {
          id: true,
          title: true,
          status: true,
        },
        orderBy: { createdAt: "desc" },
      },
    },
  });

  if (!template) {
    throw new AppError(httpStatus.NOT_FOUND, "Assessment template not found.");
  }

  const jobIds = template.jobs.map((j) => j.id);
  const rawAttempts =
    jobIds.length === 0
      ? []
      : await prisma.assessmentAttempt.findMany({
          where: {
            application: { jobId: { in: jobIds } },
          },
          include: {
            application: {
              select: {
                id: true,
                status: true,
                job: {
                  select: {
                    id: true,
                    title: true,
                  },
                },
                candidate: {
                  select: {
                    id: true,
                    name: true,
                    headline: true,
                    user: {
                      select: {
                        id: true,
                        email: true,
                      },
                    },
                  },
                },
              },
            },
            _count: {
              select: {
                answers: true,
                snapshots: true,
                audioSnapshots: true,
                integrityFlags: true,
              },
            },
          },
          orderBy: { startedAt: "desc" },
        });

  const attempts = await Promise.all(rawAttempts.map((a) => lazyFinalizeAttemptIfExpired(a)));

  const integritySummaryMap = await getCandidateIntegritySummaryMap(
    attempts.map((a) => a.application.candidate.id),
  );

  return {
    template: {
      id: template.id,
      title: template.title,
      description: template.description,
      overallDurationSecs: template.overallDurationSecs,
      startsAt: template.startsAt,
      endsAt: template.endsAt,
      questionCount: template.questions.length,
      maxPossibleScore: template.questions.reduce((sum, q) => sum + q.points, 0),
      jobs: template.jobs,
    },
    attempts: attempts.map((a) => {
      const snapshot = parseConfigSnapshot(a.configSnapshot);
      return {
        attemptId: a.id,
        applicationId: a.applicationId,
        applicationStatus: a.application.status,
        job: {
          id: a.application.job.id,
          title: a.application.job.title,
        },
        candidate: {
          candidateProfileId: a.application.candidate.id,
          userId: a.application.candidate.user.id,
          name: a.application.candidate.name,
          email: a.application.candidate.user.email,
          headline: a.application.candidate.headline,
        },
        status: a.status,
        totalScore: a.totalScore,
        maxPossibleScore: snapshot?.maxPossibleScore ?? 0,
        isScorePublished: a.isScorePublished,
        reviewVerdict: a.reviewVerdict,
        startedAt: a.startedAt,
        completedAt: a.completedAt,
        counts: {
          answers: a._count.answers,
          snapshots: a._count.snapshots,
          audioSnapshots: a._count.audioSnapshots,
          integrityFlags: a._count.integrityFlags,
        },
        priorIntegrity: summarizeCandidateIntegrity(
          integritySummaryMap.get(a.application.candidate.id),
          a.id,
        ),
      };
    }),
  };
};

const listJobAttempts = async (userId: string, jobId: string) => {
  const recruiter = await getRecruiterProfileOrThrow(userId);

  const job = await prisma.job.findFirst({
    where: {
      id: jobId,
      companyId: recruiter.companyId,
    },
    select: { id: true, title: true },
  });

  if (!job) {
    throw new AppError(httpStatus.NOT_FOUND, "Job not found for your company.");
  }

  const rawAttempts = await prisma.assessmentAttempt.findMany({
    where: {
      application: { jobId },
    },
    include: {
      application: {
        select: {
          id: true,
          status: true,
          candidate: {
            select: {
              id: true,
              name: true,
              headline: true,
              user: {
                select: {
                  id: true,
                  email: true,
                },
              },
            },
          },
        },
      },
      _count: {
        select: {
          answers: true,
          snapshots: true,
          audioSnapshots: true,
          integrityFlags: true,
        },
      },
    },
    orderBy: { startedAt: "desc" },
  });

  const attempts = await Promise.all(rawAttempts.map((a) => lazyFinalizeAttemptIfExpired(a)));

  const integritySummaryMap = await getCandidateIntegritySummaryMap(
    attempts.map((a) => a.application.candidate.id),
  );

  return attempts.map((a) => {
    const snapshot = parseConfigSnapshot(a.configSnapshot);
    return {
      attemptId: a.id,
      applicationId: a.applicationId,
      applicationStatus: a.application.status,
      candidate: {
        candidateProfileId: a.application.candidate.id,
        userId: a.application.candidate.user.id,
        name: a.application.candidate.name,
        email: a.application.candidate.user.email,
        headline: a.application.candidate.headline,
      },
      status: a.status,
      totalScore: a.totalScore,
      maxPossibleScore: snapshot?.maxPossibleScore ?? 0,
      isScorePublished: a.isScorePublished,
      scorePublishedAt: a.scorePublishedAt,
      reviewVerdict: a.reviewVerdict,
      reviewReason: a.reviewReason,
      reviewedAt: a.reviewedAt,
      startedAt: a.startedAt,
      completedAt: a.completedAt,
      counts: {
        answers: a._count.answers,
        totalQuestions: snapshot?.questions.length ?? 0,
        snapshots: a._count.snapshots,
        audioSnapshots: a._count.audioSnapshots,
        integrityFlags: a._count.integrityFlags,
      },
      priorIntegrity: summarizeCandidateIntegrity(
        integritySummaryMap.get(a.application.candidate.id),
        a.id,
      ),
    };
  });
};

const getRecruiterAttemptDetail = async (userId: string, attemptId: string) => {
  const recruiter = await getRecruiterProfileOrThrow(userId);

  const rawAttempt = await prisma.assessmentAttempt.findUnique({
    where: { id: attemptId },
    include: {
      application: {
        include: {
          job: {
            select: {
              id: true,
              title: true,
              companyId: true,
              assessment: {
                select: {
                  endsAt: true,
                },
              },
            },
          },
          candidate: {
            select: {
              id: true,
              name: true,
              headline: true,
              user: {
                select: {
                  id: true,
                  email: true,
                },
              },
            },
          },
        },
      },
      answers: true,
      snapshots: {
        orderBy: [{ elapsedSecs: "asc" }, { timestamp: "asc" }],
      },
      audioSnapshots: {
        orderBy: [{ elapsedSecs: "asc" }, { timestamp: "asc" }],
      },
      integrityFlags: {
        include: {
          snapshot: {
            select: {
              id: true,
              imageUrl: true,
              elapsedSecs: true,
              timestamp: true,
            },
          },
          audioSnapshot: {
            select: {
              id: true,
              audioUrl: true,
              durationSecs: true,
              elapsedSecs: true,
              timestamp: true,
            },
          },
          flaggedByRecruiter: {
            select: {
              id: true,
              name: true,
            },
          },
        },
        orderBy: { timestamp: "asc" },
      },
    },
  });

  if (!rawAttempt || rawAttempt.application.job.companyId !== recruiter.companyId) {
    throw new AppError(httpStatus.NOT_FOUND, "Assessment attempt not found.");
  }

  const attempt = await lazyFinalizeAttemptIfExpired(rawAttempt);

  const snapshot = parseConfigSnapshot(attempt.configSnapshot);
  const answerMap = new Map(attempt.answers.map((a) => [a.questionId, a]));

  const crossAssessmentIntegrity = await getCandidateIntegrityHistory(
    attempt.application.candidate.id,
    {
      viewerCompanyId: recruiter.companyId,
      excludeAttemptId: attempt.id,
    },
  );

  return {
    attemptId: attempt.id,
    applicationId: attempt.applicationId,
    applicationStatus: attempt.application.status,
    job: {
      id: attempt.application.job.id,
      title: attempt.application.job.title,
    },
    candidate: {
      candidateProfileId: attempt.application.candidate.id,
      userId: attempt.application.candidate.user.id,
      name: attempt.application.candidate.name,
      email: attempt.application.candidate.user.email,
      headline: attempt.application.candidate.headline,
    },
    status: attempt.status,
    totalScore: attempt.totalScore,
    maxPossibleScore: snapshot?.maxPossibleScore ?? 0,
    isScorePublished: attempt.isScorePublished,
    scorePublishedAt: attempt.scorePublishedAt,
    reviewVerdict: attempt.reviewVerdict,
    reviewerId: attempt.reviewerId,
    reviewReason: attempt.reviewReason,
    reviewedAt: attempt.reviewedAt,
    startedAt: attempt.startedAt,
    completedAt: attempt.completedAt,
    endsAt:
      snapshot?.endsAt ??
      attempt.application.job.assessment?.endsAt?.toISOString() ??
      null,
    questionBreakdown: (snapshot?.questions ?? []).map((q) => {
      const ans = answerMap.get(q.id);
      const selectedOption = ans ? q.options.find((o) => o.id === ans.providedAnswer) : null;
      return {
        questionId: q.id,
        text: q.text,
        timeLimitSecs: q.timeLimitSecs,
        maxMarks: q.maxMarks,
        options: q.options,
        answered: Boolean(ans),
        selectedOptionId: ans?.providedAnswer ?? null,
        selectedOptionText: selectedOption?.text ?? null,
        score: ans?.score ?? 0,
        timeTakenSecs: ans?.timeTakenSecs ?? null,
      };
    }),
    proctoring: {
      snapshots: attempt.snapshots.map((s) => ({
        id: s.id,
        imageUrl: s.imageUrl,
        elapsedSecs: s.elapsedSecs,
        timestamp: s.timestamp,
      })),
      audioSnapshots: attempt.audioSnapshots.map((a) => ({
        id: a.id,
        audioUrl: a.audioUrl,
        durationSecs: a.durationSecs,
        elapsedSecs: a.elapsedSecs,
        timestamp: a.timestamp,
      })),
      integrityFlags: attempt.integrityFlags.map(formatIntegrityFlag),
    },
    crossAssessmentIntegrity,
  };
};

const createRecruiterIntegrityFlag = async (
  userId: string,
  attemptId: string,
  payload: ICreateRecruiterIntegrityFlagPayload,
) => {
  const { recruiter } = await getRecruiterOwnedAttemptOrThrow(userId, attemptId);

  if (payload.snapshotId) {
    const snap = await prisma.assessmentSnapshot.findFirst({
      where: {
        id: payload.snapshotId,
        attemptId,
      },
      select: { id: true },
    });
    if (!snap) {
      throw new AppError(httpStatus.BAD_REQUEST, "snapshotId does not belong to this attempt.");
    }
  }

  if (payload.audioSnapshotId) {
    const audio = await prisma.assessmentAudioSnapshot.findFirst({
      where: {
        id: payload.audioSnapshotId,
        attemptId,
      },
      select: { id: true },
    });
    if (!audio) {
      throw new AppError(
        httpStatus.BAD_REQUEST,
        "audioSnapshotId does not belong to this attempt.",
      );
    }
  }

  const flag = await prisma.integrityFlag.create({
    data: {
      attemptId,
      snapshotId: payload.snapshotId ?? null,
      audioSnapshotId: payload.audioSnapshotId ?? null,
      flaggedByRecruiterId: recruiter.id,
      type: payload.type,
      description: payload.description,
      timestamp: new Date(),
    },
    include: {
      snapshot: {
        select: {
          id: true,
          imageUrl: true,
          elapsedSecs: true,
          timestamp: true,
        },
      },
      audioSnapshot: {
        select: {
          id: true,
          audioUrl: true,
          durationSecs: true,
          elapsedSecs: true,
          timestamp: true,
        },
      },
      flaggedByRecruiter: {
        select: {
          id: true,
          name: true,
        },
      },
    },
  });

  return formatIntegrityFlag(flag);
};

const deleteRecruiterIntegrityFlag = async (
  userId: string,
  attemptId: string,
  flagId: string,
) => {
  const { attempt } = await getRecruiterOwnedAttemptOrThrow(userId, attemptId);

  const flag = await prisma.integrityFlag.findFirst({
    where: {
      id: flagId,
      attemptId,
    },
    select: {
      id: true,
      flaggedByRecruiterId: true,
    },
  });

  if (!flag) {
    throw new AppError(httpStatus.NOT_FOUND, "Integrity flag not found for this attempt.");
  }

  if (flag.flaggedByRecruiterId === null) {
    throw new AppError(
      httpStatus.FORBIDDEN,
      "Only recruiter-raised integrity flags can be deleted.",
    );
  }

  if (
    attempt.reviewVerdict === "CONFIRMED_VIOLATION" &&
    (attempt._count?.integrityFlags ?? 0) <= 1
  ) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "Cannot remove the last integrity flag while this attempt has a Confirmed Violation verdict. Update the review verdict first.",
    );
  }

  await prisma.integrityFlag.delete({
    where: { id: flag.id },
  });

  return {
    deleted: true,
    id: flag.id,
    attemptId,
  };
};

const reviewAttemptIntegrity = async (
  userId: string,
  attemptId: string,
  payload: IReviewAttemptPayload,
) => {
  const recruiter = await getRecruiterProfileOrThrow(userId);

  const rawAttempt = await prisma.assessmentAttempt.findUnique({
    where: { id: attemptId },
    include: {
      application: {
        include: {
          job: { select: { companyId: true } },
        },
      },
      _count: {
        select: { integrityFlags: true },
      },
    },
  });

  if (!rawAttempt || rawAttempt.application.job.companyId !== recruiter.companyId) {
    throw new AppError(httpStatus.NOT_FOUND, "Assessment attempt not found.");
  }

  const attempt = await lazyFinalizeAttemptIfExpired(rawAttempt);

  if (attempt.status === "STARTED") {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "Cannot submit an integrity review while the assessment is still in progress.",
    );
  }

  if (
    payload.reviewVerdict === "CONFIRMED_VIOLATION" &&
    attempt._count.integrityFlags === 0
  ) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "Raise at least one integrity flag with evidence before confirming a violation.",
    );
  }

  try {
    // Conditional state-machine transition: COMPLETED | REVIEWED -> REVIEWED
    return await prisma.assessmentAttempt.update({
      where: { id: attemptId, status: { in: ["COMPLETED", "REVIEWED"] } },
      data: {
        status: "REVIEWED",
        reviewVerdict: payload.reviewVerdict,
        reviewReason: payload.reviewReason,
        reviewerId: userId,
        reviewedAt: getNow(),
      },
      select: {
        id: true,
        status: true,
        reviewVerdict: true,
        reviewReason: true,
        reviewerId: true,
        reviewedAt: true,
      },
    });
  } catch (err) {
    if (isPrismaNotFoundError(err)) {
      throw new AppError(
        httpStatus.CONFLICT,
        "Cannot submit an integrity review while the assessment is still in progress.",
      );
    }
    throw err;
  }
};

const publishAttemptScore = async (
  userId: string,
  attemptId: string,
  payload: IPublishScorePayload,
) => {
  const recruiter = await getRecruiterProfileOrThrow(userId);

  const rawAttempt = await prisma.assessmentAttempt.findUnique({
    where: { id: attemptId },
    include: {
      application: {
        include: {
          job: {
            select: {
              companyId: true,
              title: true,
              assessment: { select: { endsAt: true } },
            },
          },
          candidate: { select: { userId: true } },
        },
      },
    },
  });

  if (!rawAttempt || rawAttempt.application.job.companyId !== recruiter.companyId) {
    throw new AppError(httpStatus.NOT_FOUND, "Assessment attempt not found.");
  }

  const attempt = await lazyFinalizeAttemptIfExpired(rawAttempt);

  if (attempt.status === "STARTED") {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "Cannot publish score while the candidate is still taking the assessment.",
    );
  }

  if (payload.publish) {
    const snapshot = parseConfigSnapshot(attempt.configSnapshot);
    assertAssessmentWindowEndedForPublish(
      snapshot?.endsAt ?? rawAttempt.application.job.assessment?.endsAt,
      getNow(),
    );
  }

  const wasAlreadyPublished = attempt.isScorePublished;

  try {
    // Conditional update: only finalized attempts can be published
    const updated = await prisma.assessmentAttempt.update({
      where: { id: attemptId, status: { in: ["COMPLETED", "REVIEWED"] } },
      data: {
        isScorePublished: payload.publish,
        scorePublishedAt: payload.publish ? getNow() : null,
      },
      select: {
        id: true,
        totalScore: true,
        isScorePublished: true,
        scorePublishedAt: true,
      },
    });

    if (payload.publish && updated.isScorePublished) {
      if (!wasAlreadyPublished && rawAttempt.application.candidate?.userId) {
        await notifyMarksPublishedSafe([
          {
            userId: rawAttempt.application.candidate.userId,
            jobTitle: rawAttempt.application.job.title,
          },
        ]);
      }

      if (isEmailEnabled()) {
        void (async () => {
          const details = await prisma.assessmentAttempt.findUnique({
            where: { id: attemptId },
            select: {
              application: {
                select: {
                  job: {
                    select: {
                      title: true,
                      company: { select: { name: true } },
                    },
                  },
                  candidate: {
                    select: {
                      user: { select: { id: true, name: true, email: true } },
                    },
                  },
                },
              },
            },
          });
          const candUser = details?.application?.candidate?.user;
          const job = details?.application?.job;
          if (!candUser?.email || !job) return;

          await EmailService.sendAssessmentResultsReady({
            userId: candUser.id,
            to: candUser.email,
            recipientName: candUser.name,
            jobTitle: job.title,
            companyName: job.company.name,
            resultsUrl: "/candidate/assessments",
            idempotencyKey: `assessment_results:${attemptId}`,
          });
        })().catch((err) => {
          const code = (err as { code?: string; name?: string })?.code ?? "UNKNOWN";
          console.warn(`[assessment] Failed to dispatch results_ready email (code=${code}).`);
        });
      }
    }

    return updated;
  } catch (err) {
    if (isPrismaNotFoundError(err)) {
      throw new AppError(
        httpStatus.CONFLICT,
        "Cannot publish score while the candidate is still taking the assessment.",
      );
    }
    throw err;
  }
};

const publishJobScores = async (
  userId: string,
  jobId: string,
  payload: IPublishScorePayload,
) => {
  const recruiter = await getRecruiterProfileOrThrow(userId);

  const job = await prisma.job.findFirst({
    where: {
      id: jobId,
      companyId: recruiter.companyId,
    },
    select: {
      id: true,
      title: true,
      assessment: { select: { endsAt: true } },
    },
  });

  if (!job) {
    throw new AppError(httpStatus.NOT_FOUND, "Job not found for your company.");
  }

  if (payload.publish) {
    assertAssessmentWindowEndedForPublish(job.assessment?.endsAt, getNow());
  }

  // Lazily finalize any expired STARTED attempts before publishing job scores
  const openAttempts = await prisma.assessmentAttempt.findMany({
    where: {
      application: { jobId },
      status: "STARTED",
    },
    select: {
      id: true,
      applicationId: true,
      status: true,
      configSnapshot: true,
    },
  });
  for (const openAttempt of openAttempts) {
    await lazyFinalizeAttemptIfExpired(openAttempt);
  }

  const targetAttempts = await prisma.assessmentAttempt.findMany({
    where: {
      application: { jobId },
      status: { in: ["COMPLETED", "REVIEWED"] },
      isScorePublished: !payload.publish,
    },
    select: {
      id: true,
      application: {
        select: {
          candidate: { select: { userId: true } },
        },
      },
    },
  });

  if (targetAttempts.length === 0) {
    return {
      jobId,
      published: payload.publish,
      updatedCount: 0,
    };
  }

  const targetIds = targetAttempts.map((a) => a.id);

  const result = await prisma.assessmentAttempt.updateMany({
    where: {
      id: { in: targetIds },
      status: { in: ["COMPLETED", "REVIEWED"] },
      isScorePublished: !payload.publish,
    },
    data: {
      isScorePublished: payload.publish,
      scorePublishedAt: payload.publish ? getNow() : null,
    },
  });

  if (payload.publish && result.count > 0) {
    const recipients = targetAttempts
      .map((a) => a.application.candidate?.userId)
      .filter((id): id is string => Boolean(id))
      .map((candidateUserId) => ({
        userId: candidateUserId,
        jobTitle: job.title,
      }));
    await notifyMarksPublishedSafe(recipients);

    if (isEmailEnabled()) {
      void (async () => {
        const publishedAttempts = await prisma.assessmentAttempt.findMany({
          where: {
            id: { in: targetIds },
            status: { in: ["COMPLETED", "REVIEWED"] },
            isScorePublished: true,
          },
          select: {
            id: true,
            application: {
              select: {
                job: {
                  select: {
                    title: true,
                    company: { select: { name: true } },
                  },
                },
                candidate: {
                  select: {
                    user: { select: { id: true, name: true, email: true } },
                  },
                },
              },
            },
          },
        });

        for (const att of publishedAttempts) {
          const candUser = att.application?.candidate?.user;
          const attJob = att.application?.job;
          if (!candUser?.email || !attJob) continue;

          await EmailService.sendAssessmentResultsReady({
            userId: candUser.id,
            to: candUser.email,
            recipientName: candUser.name,
            jobTitle: attJob.title,
            companyName: attJob.company.name,
            resultsUrl: "/candidate/assessments",
            idempotencyKey: `assessment_results:${att.id}`,
          });
        }
      })().catch((err) => {
        const code = (err as { code?: string; name?: string })?.code ?? "UNKNOWN";
        console.warn(`[assessment] Failed to dispatch job results_ready emails (code=${code}).`);
      });
    }
  }

  return {
    jobId,
    published: payload.publish,
    updatedCount: result.count,
  };
};

const publishTemplateScores = async (
  userId: string,
  templateId: string,
  payload: IPublishScorePayload,
) => {
  const recruiter = await getRecruiterProfileOrThrow(userId);

  const template = await prisma.assessmentTemplate.findUnique({
    where: { id: templateId },
    include: {
      jobs: {
        select: {
          id: true,
          title: true,
        },
      },
    },
  });

  if (!template) {
    throw new AppError(httpStatus.NOT_FOUND, "Assessment template not found.");
  }

  if (template.companyId !== recruiter.companyId) {
    throw new AppError(
      httpStatus.FORBIDDEN,
      "You do not have permission to manage scores for this assessment template.",
    );
  }

  if (payload.publish) {
    assertAssessmentWindowEndedForPublish(template.endsAt, getNow());
  }

  const jobIds = template.jobs.map((j) => j.id);
  if (jobIds.length === 0) {
    return {
      templateId,
      published: payload.publish,
      updatedCount: 0,
    };
  }

  // Lazily finalize any expired STARTED attempts before publishing template scores
  const openAttempts = await prisma.assessmentAttempt.findMany({
    where: {
      application: { jobId: { in: jobIds } },
      status: "STARTED",
    },
    select: {
      id: true,
      applicationId: true,
      status: true,
      configSnapshot: true,
    },
  });
  for (const openAttempt of openAttempts) {
    await lazyFinalizeAttemptIfExpired(openAttempt);
  }

  const targetAttempts = await prisma.assessmentAttempt.findMany({
    where: {
      application: { jobId: { in: jobIds } },
      status: { in: ["COMPLETED", "REVIEWED"] },
      isScorePublished: !payload.publish,
    },
    select: {
      id: true,
      application: {
        select: {
          candidate: { select: { userId: true } },
          job: { select: { title: true } },
        },
      },
    },
  });

  if (targetAttempts.length === 0) {
    return {
      templateId,
      published: payload.publish,
      updatedCount: 0,
    };
  }

  const targetIds = targetAttempts.map((a) => a.id);

  const result = await prisma.assessmentAttempt.updateMany({
    where: {
      id: { in: targetIds },
      status: { in: ["COMPLETED", "REVIEWED"] },
      isScorePublished: !payload.publish,
    },
    data: {
      isScorePublished: payload.publish,
      scorePublishedAt: payload.publish ? getNow() : null,
    },
  });

  if (payload.publish && result.count > 0) {
    const recipients = targetAttempts
      .filter((a) => Boolean(a.application.candidate?.userId))
      .map((a) => ({
        userId: a.application.candidate.userId,
        jobTitle: a.application.job.title,
      }));
    await notifyMarksPublishedSafe(recipients);

    if (isEmailEnabled()) {
      void (async () => {
        const publishedAttempts = await prisma.assessmentAttempt.findMany({
          where: {
            id: { in: targetIds },
            status: { in: ["COMPLETED", "REVIEWED"] },
            isScorePublished: true,
          },
          select: {
            id: true,
            application: {
              select: {
                job: {
                  select: {
                    title: true,
                    company: { select: { name: true } },
                  },
                },
                candidate: {
                  select: {
                    user: { select: { id: true, name: true, email: true } },
                  },
                },
              },
            },
          },
        });

        for (const att of publishedAttempts) {
          const candUser = att.application?.candidate?.user;
          const attJob = att.application?.job;
          if (!candUser?.email || !attJob) continue;

          await EmailService.sendAssessmentResultsReady({
            userId: candUser.id,
            to: candUser.email,
            recipientName: candUser.name,
            jobTitle: attJob.title,
            companyName: attJob.company.name,
            resultsUrl: "/candidate/assessments",
            idempotencyKey: `assessment_results:${att.id}`,
          });
        }
      })().catch((err) => {
        const code = (err as { code?: string; name?: string })?.code ?? "UNKNOWN";
        console.warn(`[assessment] Failed to dispatch template results_ready emails (code=${code}).`);
      });
    }
  }

  return {
    templateId,
    published: payload.publish,
    updatedCount: result.count,
  };
};

// ─── AI Quiz Question Generator ───────────────────────────────────────────────

export const buildAiQuizOutputSchema = (questionCount: number) =>
  z.object({
    questions: z
      .array(
        z.object({
          text: z.string().trim().min(8).max(1500),
          timeLimitSecs: z.number().int().min(15).max(600).optional(),
          options: z
            .array(z.string().trim().min(1).max(400))
            .length(4)
            .refine(
              (opts) =>
                new Set(opts.map((o) => o.trim().toLowerCase())).size === 4,
              {
                message: "All 4 options must be distinct (case-insensitive).",
              },
            ),
          correctOptionIndex: z.number().int().min(0).max(3),
        }),
      )
      .min(questionCount)
      .max(questionCount + 5),
  });

const resolveRecruiterCompanyAiLimits = async (userId: string) => {
  const recruiter = await getRecruiterProfileOrThrow(userId);
  if (!recruiter.companyId) {
    throw new AppError(
      httpStatus.FORBIDDEN,
      "You must be linked to a company profile to use AI assessment generation.",
    );
  }

  await syncExpiredSubscriptionsForCompany(recruiter.companyId, getNow());

  const company = await prisma.company.findUnique({
    where: { id: recruiter.companyId },
    select: { id: true, subscriptionTier: true },
  });
  if (!company) {
    throw new AppError(httpStatus.FORBIDDEN, "Company profile not found.");
  }

  return {
    recruiter,
    companyId: recruiter.companyId,
    limits: resolveAiQuizTierLimits(company.subscriptionTier),
  };
};

const getAiQuestionLimits = async (
  userId: string,
): Promise<IAiQuizLimitsResponse> => {
  const { limits } = await resolveRecruiterCompanyAiLimits(userId);
  return limits;
};

const generateAiQuestions = async (
  userId: string,
  payload: IAiGenerateQuestionsPayload,
): Promise<IAiGenerateQuestionsResponse> => {
  const prompt = payload.prompt.trim();
  const questionCount = payload.questionCount;
  const difficulty = payload.difficulty ?? "MIXED";
  const marksPerQuestion =
    payload.marksPerQuestion ?? AI_QUIZ_DEFAULT_MARKS_PER_QUESTION;
  const defaultTimeLimitSecs =
    payload.defaultTimeLimitSecs ?? AI_QUIZ_DEFAULT_TIME_LIMIT_SECS;

  const { companyId, limits } = await resolveRecruiterCompanyAiLimits(userId);

  if (questionCount > limits.maxQuestions) {
    throw new AppError(
      httpStatus.FORBIDDEN,
      `Your ${limits.subscriptionTier} plan allows generating up to ${limits.maxQuestions} AI questions per quiz. Upgrade to a paid recruiter plan to generate up to ${limits.paidTierMaxQuestions} questions.`,
    );
  }

  let jobContextBlock = "";
  let compactJobContextBlock = "";

  if (payload.jobId) {
    const job = await prisma.job.findUnique({
      where: { id: payload.jobId },
      select: {
        id: true,
        companyId: true,
        title: true,
        experienceLevel: true,
        description: true,
        requirements: {
          select: {
            weight: true,
            isPreferred: true,
            skill: { select: { name: true } },
          },
          orderBy: { weight: "desc" },
        },
      },
    });

    if (!job) {
      throw new AppError(httpStatus.NOT_FOUND, "Job opening not found.");
    }
    if (job.companyId !== companyId) {
      throw new AppError(
        httpStatus.FORBIDDEN,
        "You do not have permission to generate questions for a job from another company.",
      );
    }

    const skillsList = job.requirements
      .map(
        (r) =>
          `${r.skill.name} (weight ${r.weight}${r.isPreferred ? ", preferred" : ""})`,
      )
      .join(", ");
    const descriptionSnippet = job.description.trim().slice(0, 400);

    jobContextBlock = [
      "Target Job Context:",
      `- Title: ${job.title}`,
      ...(job.experienceLevel
        ? [`- Experience Level: ${job.experienceLevel}`]
        : []),
      ...(skillsList ? [`- Required Skills: ${skillsList}`] : []),
      ...(descriptionSnippet ? [`- Summary: ${descriptionSnippet}`] : []),
    ].join("\n");

    compactJobContextBlock = [
      `Target Job: ${job.title}`,
      ...(skillsList ? [`Skills: ${skillsList}`] : []),
    ].join("\n");
  }

  const systemPrompt = [
    "You are an expert technical assessment author designing high-signal, unambiguous multiple-choice questions (MCQs) for software engineering hiring.",
    "Output STRICT JSON matching the requested schema only, with no markdown code fences and no extra commentary.",
    "Rules:",
    "- Every question must be technically accurate, practical, and free of ambiguity or trick wording.",
    "- Every question MUST have exactly 4 distinct options (no duplicates or near-duplicates, even ignoring letter case).",
    "- Exactly ONE option must be unambiguously correct, identified by correctOptionIndex (0, 1, 2, or 3).",
    "- Vary correctOptionIndex across questions so answers are well distributed.",
    "- Provide a reasonable timeLimitSecs (integer between 15 and 600) per question.",
  ].join("\n");

  const userPrompt = [
    `Generate exactly ${questionCount} multiple-choice technical screening question(s).`,
    `Difficulty: ${difficulty}.`,
    `Default time limit per question: ${defaultTimeLimitSecs} seconds.`,
    ...(jobContextBlock ? ["", jobContextBlock] : []),
    "",
    `Recruiter Topic / Instructions:\n${prompt}`,
    "",
    "Return JSON in this exact shape:",
    '{"questions":[{"text":"...","timeLimitSecs":60,"options":["Option A","Option B","Option C","Option D"],"correctOptionIndex":0}]}',
  ].join("\n");

  const compactUserPrompt = [
    `Generate ${questionCount} MCQs. Difficulty: ${difficulty}. Default timeLimitSecs: ${defaultTimeLimitSecs}.`,
    ...(compactJobContextBlock ? [compactJobContextBlock] : []),
    `Topic: ${prompt}`,
    'Schema: {"questions":[{"text":"...","timeLimitSecs":60,"options":["A","B","C","D"],"correctOptionIndex":0}]}',
  ].join("\n");

  const outputSchema = buildAiQuizOutputSchema(questionCount);

  let llmResult;
  try {
    llmResult = await LlmAdapter.generateLiteStructuredJson({
      systemPrompt,
      userPrompt,
      compactUserPrompt,
      schema: outputSchema,
      temperature: 0.4,
      maxOutputTokens: questionCount > 10 ? 8192 : 4096,
      timeoutMs: questionCount > 10 ? 25_000 : 18_000,
      overallTimeoutMs: questionCount > 10 ? 60_000 : 40_000,
      clock: serviceClock,
    });
  } catch (err) {
    console.error(
      "[AssessmentService] AI question generation failed:",
      err instanceof Error ? err.message : String(err),
    );
    throw new AppError(
      httpStatus.SERVICE_UNAVAILABLE,
      "AI question generator is temporarily unavailable. Please try again in a moment or add questions manually.",
    );
  }

  const questions = normalizeGeneratedMcqQuestions(
    llmResult.data.questions,
    marksPerQuestion,
    defaultTimeLimitSecs,
    questionCount,
  );

  return {
    questions,
    meta: {
      subscriptionTier: limits.subscriptionTier,
      isPaidTier: limits.isPaidTier,
      maxQuestions: limits.maxQuestions,
      requestedCount: questionCount,
      generatedCount: questions.length,
      difficulty,
      marksPerQuestion,
      provider: llmResult.provider,
      model: llmResult.model,
    },
  };
};

export const AssessmentService = {
  // Recruiter Templates
  createTemplate,
  listCompanyTemplates,
  getTemplateById,
  updateTemplate,
  deleteTemplate,
  // AI Quiz Generator
  getAiQuestionLimits,
  generateAiQuestions,
  // Candidate Exam & Proctoring
  startAssessment,
  submitAnswer,
  uploadCameraSnapshot,
  uploadAudioSnapshot,
  reportIntegrityFlag,
  submitAssessment,
  exitAssessment,
  getCandidateAttemptResult,
  // Recruiter Review & Publishing
  listTemplateAttempts,
  listJobAttempts,
  getRecruiterAttemptDetail,
  createRecruiterIntegrityFlag,
  deleteRecruiterIntegrityFlag,
  reviewAttemptIntegrity,
  publishAttemptScore,
  publishJobScores,
  publishTemplateScores,
};