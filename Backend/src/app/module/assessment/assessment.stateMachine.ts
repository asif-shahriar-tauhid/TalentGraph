import httpStatus from "http-status";
import { AppError } from "../../utils/AppError";
import { ANSWER_SUBMIT_GRACE_MS } from "./assessment.helpers";

export type TAttemptStatus = "STARTED" | "COMPLETED" | "REVIEWED";

const ALLOWED_TRANSITIONS: Record<TAttemptStatus, ReadonlyArray<TAttemptStatus>> = {
  STARTED: ["COMPLETED"],
  COMPLETED: ["REVIEWED"],
  REVIEWED: ["REVIEWED"],
};

export const PROCTORING_LIMITS = {
  SNAPSHOT_CAPTURE_INTERVAL_SECS: 15,
  AUDIO_CAPTURE_INTERVAL_SECS: 30,
  SNAPSHOT_CAP_BUFFER: 3,
  AUDIO_CAP_BUFFER: 2,
  MIN_SNAPSHOT_CAP: 2,
  MAX_SNAPSHOT_CAP: 500,
  MIN_AUDIO_CAP: 2,
  MAX_AUDIO_CAP: 250,
  MAX_SNAPSHOT_BYTES: 5 * 1024 * 1024, // 5 MB
  MAX_AUDIO_BYTES: 10 * 1024 * 1024, // 10 MB
  MAX_AUDIO_DURATION_SECS: 120,
} as const;

export type TProctoringLimits = typeof PROCTORING_LIMITS;

export const canTransitionAttemptStatus = (
  from: string,
  to: TAttemptStatus,
): boolean => {
  const allowed = ALLOWED_TRANSITIONS[from as TAttemptStatus];
  return Boolean(allowed && allowed.includes(to));
};

export const assertAttemptTransition = (from: string, to: TAttemptStatus): void => {
  if (!canTransitionAttemptStatus(from, to)) {
    throw new AppError(
      httpStatus.CONFLICT,
      `Invalid assessment attempt state transition from ${from} to ${to}.`,
    );
  }
};

export const assertAttemptActiveForWrite = (
  attemptStatus: string,
  applicationStatus: string,
): void => {
  if (applicationStatus === "REJECTED") {
    throw new AppError(
      httpStatus.CONFLICT,
      "Your application has been rejected. This assessment can no longer be modified.",
    );
  }

  if (attemptStatus !== "STARTED") {
    throw new AppError(
      httpStatus.CONFLICT,
      "This assessment is already closed and can no longer be modified.",
    );
  }
};

export const assertNotAssessmentBanned = (isBanned: boolean): void => {
  if (isBanned) {
    throw new AppError(
      httpStatus.FORBIDDEN,
      "Your account is currently restricted from taking assessments.",
    );
  }
};

/**
 * Pure deadline policy: an exam write is accepted while `now <= endsAt + graceMs`,
 * and expired strictly after `endsAt + graceMs`.
 */
export const isExamWriteOpen = (
  endsAtIso: string | null | undefined,
  nowMs: number,
  graceMs: number = ANSWER_SUBMIT_GRACE_MS,
): boolean => {
  if (!endsAtIso) return true;
  const endsAtMs = new Date(endsAtIso).getTime();
  if (Number.isNaN(endsAtMs)) return true;
  return nowMs <= endsAtMs + graceMs;
};

export const assertExamWriteOpen = (
  endsAtIso: string | null | undefined,
  nowMs: number,
  graceMs: number = ANSWER_SUBMIT_GRACE_MS,
): void => {
  if (!isExamWriteOpen(endsAtIso, nowMs, graceMs)) {
    throw new AppError(
      httpStatus.FORBIDDEN,
      "The assessment window has closed. No further answers can be submitted.",
    );
  }
};

/**
 * True when an attempt is still in `STARTED` after `endsAt + graceMs` and must be
 * lazily finalized on read, review, or publish.
 */
export const isAttemptExpiredForLazyFinalize = (
  attemptStatus: string,
  endsAtIso: string | null | undefined,
  nowMs: number,
  graceMs: number = ANSWER_SUBMIT_GRACE_MS,
): boolean => {
  if (attemptStatus !== "STARTED") return false;
  if (!endsAtIso) return false;
  const endsAtMs = new Date(endsAtIso).getTime();
  if (Number.isNaN(endsAtMs)) return false;
  return nowMs > endsAtMs + graceMs;
};

/**
 * Pure per-attempt proctoring upload caps derived from exam duration and capture intervals.
 */
export const computeProctoringCaps = (
  overallDurationSecs: number,
  limits: TProctoringLimits = PROCTORING_LIMITS,
): { maxSnapshots: number; maxAudioSnapshots: number } => {
  const safeDuration =
    Number.isFinite(overallDurationSecs) && overallDurationSecs > 0
      ? overallDurationSecs
      : 60;

  const rawSnapshots =
    Math.ceil(safeDuration / limits.SNAPSHOT_CAPTURE_INTERVAL_SECS) +
    limits.SNAPSHOT_CAP_BUFFER;
  const rawAudio =
    Math.ceil(safeDuration / limits.AUDIO_CAPTURE_INTERVAL_SECS) +
    limits.AUDIO_CAP_BUFFER;

  return {
    maxSnapshots: Math.min(
      limits.MAX_SNAPSHOT_CAP,
      Math.max(limits.MIN_SNAPSHOT_CAP, rawSnapshots),
    ),
    maxAudioSnapshots: Math.min(
      limits.MAX_AUDIO_CAP,
      Math.max(limits.MIN_AUDIO_CAP, rawAudio),
    ),
  };
};

/**
 * Pure server-side elapsed seconds calculation. Client-supplied timing values
 * must NEVER override this authoritative timestamp difference.
 */
export const computeServerElapsedSecs = (startedAt: Date, nowMs: number): number =>
  Math.max(0, Math.floor((nowMs - startedAt.getTime()) / 1000));
