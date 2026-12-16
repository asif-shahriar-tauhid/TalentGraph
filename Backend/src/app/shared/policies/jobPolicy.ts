import type { JobStatus } from "../../../generated/prisma/enums";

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
