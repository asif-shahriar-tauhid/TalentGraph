import httpStatus from "http-status";
import type { JobStatus } from "../../../generated/prisma/enums";
import { AppError } from "../../utils/AppError";

export interface JobOpenInput {
  status: JobStatus;
  closesAt: Date | string | null | undefined;
}

/**
 * Pure policy determining whether a job is open for viewing/applying at `now`.
 * Apply is open strictly while `now < closesAt` when status is `ACTIVE`.
 */
export const isJobOpen = (job: JobOpenInput, now: Date): boolean => {
  if (job.status !== "ACTIVE") {
    return false;
  }

  const nowMs = now.getTime();
  if (!Number.isFinite(nowMs)) {
    return false;
  }

  if (job.closesAt == null) {
    return true;
  }

  const closesAtMs =
    job.closesAt instanceof Date ? job.closesAt.getTime() : Date.parse(job.closesAt);
  if (!Number.isFinite(closesAtMs)) {
    return false;
  }

  return nowMs < closesAtMs;
};

const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_DATE_PREFIX_PATTERN = /^(\d{4})-(\d{2})-(\d{2})(?:[Tt ]|$)/;

const isValidUtcCalendarDate = (year: number, month: number, day: number): boolean => {
  const cal = new Date(Date.UTC(year, month - 1, day));
  return (
    !Number.isNaN(cal.getTime()) &&
    cal.getUTCFullYear() === year &&
    cal.getUTCMonth() === month - 1 &&
    cal.getUTCDate() === day
  );
};

/**
 * Normalizes a `closesAt` input into a `Date | null`.
 * Date-only `YYYY-MM-DD` strings are normalized to end-of-day UTC (`23:59:59.999Z`).
 * Rejects impossible calendar dates (e.g. `2026-02-31`) instead of silently rolling over.
 */
export const parseClosesAtInput = (
  raw: string | Date | null | undefined,
): Date | null => {
  if (raw == null) {
    return null;
  }

  if (raw instanceof Date) {
    return raw;
  }

  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }

  const dateOnlyMatch = DATE_ONLY_PATTERN.exec(trimmed);
  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1]);
    const month = Number(dateOnlyMatch[2]);
    const day = Number(dateOnlyMatch[3]);
    const date = new Date(`${trimmed}T23:59:59.999Z`);
    if (
      Number.isNaN(date.getTime()) ||
      date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== month - 1 ||
      date.getUTCDate() !== day
    ) {
      return new Date(Number.NaN);
    }
    return date;
  }

  const isoPrefixMatch = ISO_DATE_PREFIX_PATTERN.exec(trimmed);
  if (isoPrefixMatch) {
    const year = Number(isoPrefixMatch[1]);
    const month = Number(isoPrefixMatch[2]);
    const day = Number(isoPrefixMatch[3]);
    if (!isValidUtcCalendarDate(year, month, day)) {
      return new Date(Number.NaN);
    }
  }

  return new Date(trimmed);
};

/**
 * Rejects invalid/impossible `closesAt` dates for any job status (including DRAFT/CLOSED/ARCHIVED).
 */
export const assertValidClosesAtOrNull = (
  closesAt: Date | null | undefined,
): void => {
  if (closesAt == null) {
    return;
  }

  if (!Number.isFinite(closesAt.getTime())) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "closesAt must be a valid date.",
    );
  }
};

/**
 * Rejects publishing or keeping an ACTIVE job open with a non-future or invalid `closesAt`.
 * Uses strict `closesAt <= now` rejection to match `now < closesAt` in `isJobOpen`.
 */
export const assertClosesAtOpenForPublish = (
  closesAt: Date | null | undefined,
  now: Date,
): void => {
  if (closesAt == null) {
    return;
  }

  const closesAtMs = closesAt.getTime();
  const nowMs = now.getTime();
  if (!Number.isFinite(closesAtMs) || !Number.isFinite(nowMs) || closesAtMs <= nowMs) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "Closing date must be in the future to publish an active job.",
    );
  }
};
