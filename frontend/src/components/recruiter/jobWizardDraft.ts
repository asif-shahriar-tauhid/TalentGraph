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

function isJobWizardDraft(value: unknown): value is JobWizardDraft {
  return (
    isRecord(value) &&
    typeof value.title === "string" &&
    typeof value.description === "string" &&
    Array.isArray(value.skills) &&
    value.skills.every(isSkillDraft)
  );
}

export function saveJobWizardDraft(draft: JobWizardDraft) {
  if (typeof window === "undefined") return;
  window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(draft));
}

export function loadJobWizardDraft(): JobWizardDraft | null {
  if (typeof window === "undefined") return null;
  const saved = window.sessionStorage.getItem(STORAGE_KEY);
  if (saved === null) return null;

  const parsed: unknown = JSON.parse(saved);
  if (!isJobWizardDraft(parsed)) {
    return null;
  }
  return { ...EMPTY_JOB_WIZARD_DRAFT, ...parsed };
}

export function clearJobWizardDraft() {
  if (typeof window === "undefined") return;
  window.sessionStorage.removeItem(STORAGE_KEY);
}
