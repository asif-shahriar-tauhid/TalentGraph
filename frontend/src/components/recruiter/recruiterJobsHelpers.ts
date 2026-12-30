import { isClosingDateExpired } from "@/components/recruiter/jobWizardDraft";
import type { CompanyVerificationStatus, JobItem, JobStatus } from "@/types";

export interface JobVisibilityHint {
  reason: string;
  tone: "danger" | "warning" | "muted";
}

export interface InlinePublishState {
  visible: boolean;
  disabled: boolean;
  title: string;
}

export function isJobActiveExpired(
  job: Pick<JobItem, "status" | "closesAt">,
  now: Date | number = Date.now(),
): boolean {
  return job.status === "ACTIVE" && isClosingDateExpired(job.closesAt, now);
}

/**
 * Returns a single prioritized visibility hint for a recruiter job row,
 * or `null` when the job is live to candidates (VERIFIED + ACTIVE + open).
 */
export function getJobVisibilityHint({
  status,
  closesAt,
  verificationStatus,
  now = Date.now(),
}: {
  status: JobStatus;
  closesAt: string | null | undefined;
  verificationStatus: CompanyVerificationStatus | null | undefined;
  now?: Date | number;
}): JobVisibilityHint | null {
  if (status === "ARCHIVED") {
    return { reason: "Hidden from candidates · Archived", tone: "muted" };
  }
  if (status === "CLOSED") {
    return { reason: "Hidden from candidates · Closed", tone: "muted" };
  }
  if (status === "ACTIVE" && isClosingDateExpired(closesAt, now)) {
    return {
      reason: "Hidden from candidates · Deadline passed",
      tone: "danger",
    };
  }
  if (status === "PENDING_VERIFICATION") {
    return {
      reason: "Hidden from candidates · Pending verification",
      tone: "warning",
    };
  }
  if (status === "DRAFT") {
    return { reason: "Hidden from candidates · Draft", tone: "warning" };
  }
  if (verificationStatus !== "VERIFIED") {
    return {
      reason: "Hidden from candidates · Company unverified",
      tone: "warning",
    };
  }
  return null;
}

export function getJobVisibilityReason(params: {
  status: JobStatus;
  closesAt: string | null | undefined;
  verificationStatus: CompanyVerificationStatus | null | undefined;
  now?: Date | number;
}): string | null {
  return getJobVisibilityHint(params)?.reason ?? null;
}

export function getInlinePublishState({
  status,
  closesAt,
  verificationStatus,
  isUpdating,
  now = Date.now(),
}: {
  status: JobStatus;
  closesAt: string | null | undefined;
  verificationStatus: CompanyVerificationStatus | null | undefined;
  isUpdating: boolean;
  now?: Date | number;
}): InlinePublishState {
  if (status !== "DRAFT") {
    return { visible: false, disabled: true, title: "" };
  }
  if (verificationStatus !== "VERIFIED") {
    return {
      visible: true,
      disabled: true,
      title: "Company verification required",
    };
  }
  if (isClosingDateExpired(closesAt, now)) {
    return {
      visible: true,
      disabled: true,
      title: "Update closing date in Edit before publishing",
    };
  }
  return {
    visible: true,
    disabled: isUpdating,
    title: "Publish job",
  };
}

export function getJobCsvStatus(
  job: Pick<JobItem, "status" | "closesAt">,
  now: Date | number = Date.now(),
): string {
  return isJobActiveExpired(job, now) ? "EXPIRED" : job.status;
}

export function buildRecruiterJobsCsvRows(
  jobs: JobItem[],
  now: Date | number = Date.now(),
): string[][] {
  return [
    ["Job ID", "Title", "Level", "Skills", "Applicants", "Status"],
    ...jobs.map((job) => [
      job.id,
      job.title,
      job.experienceLevel ?? "Unspecified",
      job.requirements.map((r) => `${r.skill.name}: ${r.weight}%`).join("; "),
      String(job._count.applications),
      getJobCsvStatus(job, now),
    ]),
  ];
}
