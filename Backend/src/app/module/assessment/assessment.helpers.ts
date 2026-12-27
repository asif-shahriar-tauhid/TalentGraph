import httpStatus from "http-status";
import type { SubscriptionTier } from "../../../generated/prisma/client";
import { AppError } from "../../utils/AppError";
import type {
  IAiQuizLimitsResponse,
  IGeneratedMcqQuestion,
} from "./assessment.interface";

export const ANSWER_SUBMIT_GRACE_MS = 5000;
export const AI_QUIZ_FREE_TIER_MAX_QUESTIONS = 10;
export const AI_QUIZ_PAID_TIER_MAX_QUESTIONS = 20;
export const AI_QUIZ_DEFAULT_MARKS_PER_QUESTION = 1;
export const AI_QUIZ_DEFAULT_TIME_LIMIT_SECS = 60;

export const PAID_RECRUITER_AI_QUIZ_TIERS = new Set<SubscriptionTier>([
  "STARTER",
  "PAY_PER_JOB",
  "GROWTH",
  "PRO",
  "TEAM",
]);

/**
 * Resolves AI quiz generation question caps from a company's effective subscription tier.
 */
export const resolveAiQuizTierLimits = (
  subscriptionTier: SubscriptionTier,
): IAiQuizLimitsResponse => {
  const isPaidTier = PAID_RECRUITER_AI_QUIZ_TIERS.has(subscriptionTier);
  return {
    subscriptionTier,
    isPaidTier,
    maxQuestions: isPaidTier
      ? AI_QUIZ_PAID_TIER_MAX_QUESTIONS
      : AI_QUIZ_FREE_TIER_MAX_QUESTIONS,
    freeTierMaxQuestions: AI_QUIZ_FREE_TIER_MAX_QUESTIONS,
    paidTierMaxQuestions: AI_QUIZ_PAID_TIER_MAX_QUESTIONS,
    defaultMarksPerQuestion: AI_QUIZ_DEFAULT_MARKS_PER_QUESTION,
    defaultTimeLimitSecs: AI_QUIZ_DEFAULT_TIME_LIMIT_SECS,
  };
};

/**
 * Deterministically normalizes LLM-generated MCQs so ONLY the single correct
 * option receives `marksPerQuestion` and all other options strictly receive `0`.
 */
export const normalizeGeneratedMcqQuestions = (
  rawQuestions: ReadonlyArray<{
    text: string;
    timeLimitSecs?: number;
    options: readonly string[];
    correctOptionIndex: number;
  }>,
  marksPerQuestion: number,
  defaultTimeLimitSecs: number,
  targetCount: number,
): IGeneratedMcqQuestion[] => {
  return rawQuestions.slice(0, targetCount).map((q) => ({
    text: q.text.trim(),
    timeLimitSecs: q.timeLimitSecs ?? defaultTimeLimitSecs,
    options: q.options.map((optText, idx) => ({
      text: optText.trim(),
      marks: idx === q.correctOptionIndex ? marksPerQuestion : 0,
    })),
  }));
};

/**
 * Computes the exact assessment duration in seconds as the sum of all question time limits.
 */
export const computeOverallDurationSecs = (
  questions: ReadonlyArray<{ timeLimitSecs: number }>,
): number => {
  return questions.reduce((sum, q) => sum + q.timeLimitSecs, 0);
};

/**
 * Computes the exact window close timestamp from start time and duration in seconds.
 */
export const computeAssessmentEndsAt = (
  startsAt: Date,
  overallDurationSecs: number,
): Date => {
  return new Date(startsAt.getTime() + overallDurationSecs * 1000);
};

/**
 * Parses a schedule datetime input or throws a 400 AppError if invalid.
 */
export const parseScheduleDateOrThrow = (
  value: Date | string,
  fieldName = "startsAt",
): Date => {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new AppError(httpStatus.BAD_REQUEST, `Invalid ${fieldName} datetime.`);
  }
  return date;
};

/**
 * Computes the exact assessment schedule window from startsAt and MCQ question durations.
 */
export const computeAssessmentWindow = (
  startsAtInput: Date | string,
  questions: ReadonlyArray<{ timeLimitSecs: number }>,
): { startsAt: Date; endsAt: Date; overallDurationSecs: number } => {
  const startsAt = parseScheduleDateOrThrow(startsAtInput, "startsAt");
  const overallDurationSecs = computeOverallDurationSecs(questions);
  const endsAt = computeAssessmentEndsAt(startsAt, overallDurationSecs);
  return { startsAt, endsAt, overallDurationSecs };
};

/**
 * Enforces the hard assessment start window `[startsAt, endsAt)` and returns remaining seconds.
 */
export const assertAssessmentStartWindow = (
  template: { startsAt: Date | null; endsAt: Date | null },
  now: Date = new Date(),
): {
  startsAt: Date;
  endsAt: Date;
  serverNow: string;
  remainingWindowSecs: number;
} => {
  if (!template.startsAt || !template.endsAt) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "This assessment does not have a scheduled time window configured.",
    );
  }

  if (now.getTime() < template.startsAt.getTime()) {
    throw new AppError(
      httpStatus.FORBIDDEN,
      `This assessment has not started yet. Scheduled window opens at ${template.startsAt.toISOString()}.`,
    );
  }

  if (now.getTime() >= template.endsAt.getTime()) {
    throw new AppError(
      httpStatus.FORBIDDEN,
      "This assessment window has closed and can no longer be started.",
    );
  }

  const remainingWindowSecs = Math.max(
    1,
    Math.floor((template.endsAt.getTime() - now.getTime()) / 1000),
  );

  return {
    startsAt: template.startsAt,
    endsAt: template.endsAt,
    serverNow: now.toISOString(),
    remainingWindowSecs,
  };
};

/**
 * Enforces the answer submission deadline with a small network grace buffer after `endsAt`.
 */
export const assertAnswerSubmitWindow = (
  endsAtIso: string | null | undefined,
  now: Date = new Date(),
  graceMs: number = ANSWER_SUBMIT_GRACE_MS,
): void => {
  if (!endsAtIso) return;
  const endsAt = new Date(endsAtIso);
  if (Number.isNaN(endsAt.getTime())) return;

  if (now.getTime() > endsAt.getTime() + graceMs) {
    throw new AppError(
      httpStatus.FORBIDDEN,
      "The assessment window has closed. No further answers can be submitted.",
    );
  }
};

/**
 * Prevents publishing marks while an assessment's scheduled window is still open.
 */
export const assertAssessmentWindowEndedForPublish = (
  endsAtInput: Date | string | null | undefined,
  now: Date = new Date(),
): void => {
  if (!endsAtInput) return;
  const endsAt = endsAtInput instanceof Date ? endsAtInput : new Date(endsAtInput);
  if (Number.isNaN(endsAt.getTime())) return;
  if (now.getTime() < endsAt.getTime()) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "Cannot publish marks before the assessment window ends.",
    );
  }
};
