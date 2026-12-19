import httpStatus from "http-status";
import type { ApplicationStatus } from "../../../generated/prisma/client";
import { AppError } from "../../utils/AppError";

export const ALL_APPLICATION_STATUSES: readonly ApplicationStatus[] = [
  "APPLIED",
  "ASSESSMENT_PENDING",
  "UNDER_REVIEW",
  "SHORTLISTED",
  "INTERVIEW",
  "REJECTED",
] as const;

/**
 * Single authoritative transition table for ApplicationStatus.
 * Forward-only hiring pipeline with REJECTED as the terminal state.
 */
export const APPLICATION_STATUS_TRANSITIONS: Readonly<
  Record<ApplicationStatus, readonly ApplicationStatus[]>
> = {
  APPLIED: ["ASSESSMENT_PENDING", "UNDER_REVIEW", "SHORTLISTED", "REJECTED"],
  ASSESSMENT_PENDING: ["UNDER_REVIEW", "REJECTED"],
  UNDER_REVIEW: ["SHORTLISTED", "INTERVIEW", "REJECTED"],
  SHORTLISTED: ["INTERVIEW", "REJECTED"],
  INTERVIEW: ["REJECTED"],
  REJECTED: [],
};

export const TERMINAL_APPLICATION_STATUSES: ReadonlySet<ApplicationStatus> =
  new Set<ApplicationStatus>(["REJECTED"]);

export const isTerminalApplicationStatus = (status: ApplicationStatus): boolean =>
  TERMINAL_APPLICATION_STATUSES.has(status);

export const canTransitionApplicationStatus = (
  from: ApplicationStatus,
  to: ApplicationStatus,
): boolean => {
  const allowed = APPLICATION_STATUS_TRANSITIONS[from];
  return Boolean(allowed && allowed.includes(to));
};

export const assertApplicationStatusTransition = (
  from: ApplicationStatus,
  to: ApplicationStatus,
): void => {
  if (!canTransitionApplicationStatus(from, to)) {
    throw new AppError(
      httpStatus.CONFLICT,
      `Invalid application status transition from ${from} to ${to}.`,
    );
  }
};
