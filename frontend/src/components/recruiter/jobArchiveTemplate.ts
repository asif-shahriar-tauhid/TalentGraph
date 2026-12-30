import type { AssessmentTemplateItem, JobItem } from "@/types";
import {
  createInitialAssessmentQuestions,
  type AssessmentTemplateFormJobContext,
  type QuestionBuilderDraft,
} from "./AssessmentTemplateForm";
import {
  clampSkillWeight,
  formatLocalDateInputValue,
  isClosingDateExpired,
  normalizeDraftExperienceLevel,
  normalizeDraftJobType,
  normalizeDraftWorkArrangement,
  type JobWizardDraft,
  type JobWizardSkillDraft,
} from "./jobWizardDraft";

export type ArchivedJobWizardDraft = JobWizardDraft & {
  status: "DRAFT";
};

export interface AssessmentTemplateInitialDraft {
  title: string;
  description: string;
  startsAtLocal: string;
  questions: QuestionBuilderDraft[];
  jobContext: AssessmentTemplateFormJobContext;
  sourceJobTitle: string;
  clonedFromTemplateTitle: string | null;
}

const ASSESSMENT_DRAFT_STORAGE_KEY =
  "talentgraph-recruiter-assessment-template-draft-v1";

let cloneKeyCounter = 1;
const nextCloneKey = (prefix: string) => `${prefix}-${cloneKeyCounter++}`;

/**
 * Builds a fresh Job Wizard draft from an archived job without mutating inputs.
 * Explicitly omits `id`, sets `status: "DRAFT"`, and clears null or expired `closesAt`.
 */
export function buildJobWizardDraftFromArchivedJob(
  job: JobItem,
  now: Date | number = Date.now(),
): ArchivedJobWizardDraft {
  const rawRequirements = Array.isArray(job.requirements)
    ? job.requirements
    : [];
  const skills: JobWizardSkillDraft[] = rawRequirements
    .filter(
      (req) =>
        req !== null &&
        typeof req === "object" &&
        typeof req.skillId === "string" &&
        req.skill !== null &&
        typeof req.skill === "object" &&
        typeof req.skill.name === "string",
    )
    .map((req) => ({
      skillId: req.skillId,
      name: req.skill.name,
      category: req.skill.category,
      isPreferred: Boolean(req.isPreferred),
      weight: clampSkillWeight(req.weight),
      minimum:
        typeof req.minThreshold === "number" &&
        Number.isFinite(req.minThreshold)
          ? Math.max(0, Math.min(100, Math.floor(req.minThreshold)))
          : 0,
    }));

  const closesAt =
    job.closesAt && !isClosingDateExpired(job.closesAt, now)
      ? formatLocalDateInputValue(job.closesAt)
      : "";

  const assessment = job.assessment ?? null;
  const assessmentQuestionCount = assessment
    ? (assessment.questionCount ?? assessment._count?.questions ?? null)
    : null;

  const responsibilities = Array.isArray(job.responsibilities)
    ? job.responsibilities.filter(
        (item): item is string => typeof item === "string",
      )
    : [];

  return {
    status: "DRAFT",
    title: job.title,
    description: job.description,
    workArrangement: normalizeDraftWorkArrangement(job.workArrangement),
    location: job.location ?? "",
    jobType: normalizeDraftJobType(job.jobType),
    experienceLevel: normalizeDraftExperienceLevel(job.experienceLevel),
    responsibilities,
    eligibilityNotes: job.eligibilityNotes ?? "",
    closesAt,
    skills,
    assessmentId: assessment ? assessment.id : null,
    assessmentTitle: assessment ? assessment.title : null,
    assessmentStartsAt: assessment ? (assessment.startsAt ?? null) : null,
    assessmentEndsAt: assessment ? (assessment.endsAt ?? null) : null,
    assessmentDurationSecs: assessment
      ? assessment.overallDurationSecs
      : null,
    assessmentQuestionCount,
  };
}

/**
 * Builds a fresh AssessmentTemplateForm draft from an archived job (and optional
 * linked template) without mutating inputs or copying stale schedule timestamps.
 */
export function buildAssessmentDraftFromArchivedJob(
  job: JobItem,
  linkedTemplate?: AssessmentTemplateItem | null,
): AssessmentTemplateInitialDraft {
  const skillNames = (job.requirements ?? []).map((req) => req.skill.name);
  const jobContext: AssessmentTemplateFormJobContext = {
    id: "draft",
    title: job.title,
    skills: skillNames,
  };

  if (linkedTemplate && linkedTemplate.questions.length > 0) {
    const questions: QuestionBuilderDraft[] = linkedTemplate.questions.map(
      (q) => ({
        key: nextCloneKey("clone-q"),
        text: q.text,
        timeLimitInput: String(q.timeLimitSecs),
        options: q.options.map((opt) => ({
          key: nextCloneKey("clone-opt"),
          text: opt.text,
          marksInput: String(opt.marks),
        })),
      }),
    );

    return {
      title: `${linkedTemplate.title} (Copy)`.slice(0, 200),
      description: linkedTemplate.description.trim(),
      startsAtLocal: "",
      questions,
      jobContext,
      sourceJobTitle: job.title,
      clonedFromTemplateTitle: linkedTemplate.title,
    };
  }

  const description =
    skillNames.length > 0
      ? `Technical screening assessment covering ${skillNames.join(", ")} for ${job.title}.`
      : `Technical screening assessment based on archived role "${job.title}".`;

  return {
    title: `${job.title} — Technical Assessment`.slice(0, 200),
    description: description.slice(0, 2000),
    startsAtLocal: "",
    questions: createInitialAssessmentQuestions(),
    jobContext,
    sourceJobTitle: job.title,
    clonedFromTemplateTitle: null,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isValidQuestionDraft(value: unknown): value is QuestionBuilderDraft {
  return (
    isRecord(value) &&
    typeof value.key === "string" &&
    typeof value.text === "string" &&
    typeof value.timeLimitInput === "string" &&
    Array.isArray(value.options) &&
    value.options.every(
      (opt) =>
        isRecord(opt) &&
        typeof opt.key === "string" &&
        typeof opt.text === "string" &&
        typeof opt.marksInput === "string",
    )
  );
}

export function saveAssessmentTemplateDraft(
  draft: AssessmentTemplateInitialDraft,
): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(
      ASSESSMENT_DRAFT_STORAGE_KEY,
      JSON.stringify(draft),
    );
  } catch {
    // Ignore storage quota or privacy errors
  }
}

export function loadAssessmentTemplateDraft(): AssessmentTemplateInitialDraft | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(ASSESSMENT_DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (
      !isRecord(parsed) ||
      typeof parsed.title !== "string" ||
      typeof parsed.description !== "string" ||
      typeof parsed.startsAtLocal !== "string" ||
      typeof parsed.sourceJobTitle !== "string" ||
      !Array.isArray(parsed.questions) ||
      !parsed.questions.every(isValidQuestionDraft) ||
      !isRecord(parsed.jobContext) ||
      typeof parsed.jobContext.id !== "string" ||
      typeof parsed.jobContext.title !== "string"
    ) {
      return null;
    }

    const skills = Array.isArray(parsed.jobContext.skills)
      ? parsed.jobContext.skills.filter(
          (skill): skill is string => typeof skill === "string",
        )
      : undefined;

    return {
      title: parsed.title,
      description: parsed.description,
      startsAtLocal: parsed.startsAtLocal,
      questions: parsed.questions,
      jobContext: {
        id: parsed.jobContext.id,
        title: parsed.jobContext.title,
        skills,
      },
      sourceJobTitle: parsed.sourceJobTitle,
      clonedFromTemplateTitle:
        typeof parsed.clonedFromTemplateTitle === "string"
          ? parsed.clonedFromTemplateTitle
          : null,
    };
  } catch {
    return null;
  }
}

export function clearAssessmentTemplateDraft(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(ASSESSMENT_DRAFT_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function consumeAssessmentTemplateDraft(): AssessmentTemplateInitialDraft | null {
  const draft = loadAssessmentTemplateDraft();
  if (draft) {
    clearAssessmentTemplateDraft();
  }
  return draft;
}
