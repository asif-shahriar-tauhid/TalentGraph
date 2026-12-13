import type { ExperienceLevel, JobType, WorkArrangement } from "@/types";

export type JobWizardSkillDraft = {
  skillId: string;
  name: string;
  category?: string;
  isPreferred: boolean;
  weight: number;
  minimum: number;
};

export type JobWizardDraft = {
  title: string;
  description: string;
  workArrangement: WorkArrangement | "";
  location: string;
  jobType: JobType | "";
  experienceLevel: ExperienceLevel | "";
  responsibilities: string[];
  eligibilityNotes: string;
  closesAt: string;
  skills: JobWizardSkillDraft[];
  assessmentId: string | null;
  assessmentTitle: string | null;
  assessmentStartsAt: string | null;
  assessmentEndsAt: string | null;
  assessmentDurationSecs: number | null;
  assessmentQuestionCount: number | null;
};

const STORAGE_KEY = "talentgraph-recruiter-job-wizard-draft-v2";

export const EMPTY_JOB_WIZARD_DRAFT: JobWizardDraft = {
  title: "",
  description: "",
  workArrangement: "REMOTE",
  location: "",
  jobType: "FULL_TIME",
  experienceLevel: "MID",
  responsibilities: [],
  eligibilityNotes: "",
  closesAt: "",
  skills: [],
  assessmentId: null,
  assessmentTitle: null,
  assessmentStartsAt: null,
  assessmentEndsAt: null,
  assessmentDurationSecs: null,
  assessmentQuestionCount: null,
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isSkillDraft(value: unknown): value is JobWizardSkillDraft {
  return (
    isRecord(value) &&
    typeof value.skillId === "string" &&
    typeof value.name === "string" &&
    typeof value.isPreferred === "boolean" &&
    typeof value.weight === "number" &&
    Number.isFinite(value.weight) &&
    typeof value.minimum === "number" &&
    Number.isFinite(value.minimum)
  );
}

function isJobWizardDraft(value: unknown): value is Partial<JobWizardDraft> &
  Pick<JobWizardDraft, "title" | "description" | "skills"> {
  return (
    isRecord(value) &&
    typeof value.title === "string" &&
    typeof value.description === "string" &&
    Array.isArray(value.skills) &&
    value.skills.every(isSkillDraft)
  );
}

function normalizeNullableString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value : null;
}

function normalizeNullableNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function saveJobWizardDraft(draft: JobWizardDraft) {
  if (typeof window === "undefined") return;
  window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(draft));
}

export function loadJobWizardDraft(): JobWizardDraft | null {
  if (typeof window === "undefined") return null;
  const saved = window.sessionStorage.getItem(STORAGE_KEY);
  if (saved === null) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(saved);
  } catch {
    return null;
  }

  if (!isJobWizardDraft(parsed)) {
    return null;
  }

  return {
    ...EMPTY_JOB_WIZARD_DRAFT,
    ...parsed,
    assessmentId: normalizeNullableString(parsed.assessmentId),
    assessmentTitle: normalizeNullableString(parsed.assessmentTitle),
    assessmentStartsAt: normalizeNullableString(parsed.assessmentStartsAt),
    assessmentEndsAt: normalizeNullableString(parsed.assessmentEndsAt),
    assessmentDurationSecs: normalizeNullableNumber(
      parsed.assessmentDurationSecs,
    ),
    assessmentQuestionCount: normalizeNullableNumber(
      parsed.assessmentQuestionCount,
    ),
  };
}

export function clearJobWizardDraft() {
  if (typeof window === "undefined") return;
  window.sessionStorage.removeItem(STORAGE_KEY);
}

export function formatAssessmentDuration(
  totalSecs: number | null | undefined,
): string {
  if (
    typeof totalSecs !== "number" ||
    !Number.isFinite(totalSecs) ||
    totalSecs <= 0
  ) {
    return "0s";
  }

  const rounded = Math.floor(totalSecs);
  const hours = Math.floor(rounded / 3600);
  const mins = Math.floor((rounded % 3600) / 60);
  const secs = rounded % 60;

  const parts: string[] = [];
  if (hours > 0) parts.push(`${hours}h`);
  if (mins > 0) parts.push(`${mins}m`);
  if (secs > 0 || parts.length === 0) parts.push(`${secs}s`);
  return parts.join(" ");
}

export function formatAssessmentWindow(
  startsAt: string | null | undefined,
  endsAt: string | null | undefined,
): string | null {
  if (!startsAt || !endsAt) return null;
  const start = new Date(startsAt);
  const end = new Date(endsAt);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return null;
  }

  const startStr = new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(start);

  const sameDay =
    start.getFullYear() === end.getFullYear() &&
    start.getMonth() === end.getMonth() &&
    start.getDate() === end.getDate();

  const endStr = new Intl.DateTimeFormat(
    undefined,
    sameDay
      ? {
          hour: "numeric",
          minute: "2-digit",
        }
      : {
          month: "short",
          day: "numeric",
          year: "numeric",
          hour: "numeric",
          minute: "2-digit",
        },
  ).format(end);

  return `${startStr} → ${endStr}`;
}
