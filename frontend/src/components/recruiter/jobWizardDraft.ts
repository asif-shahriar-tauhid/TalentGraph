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

const VALID_WORK_ARRANGEMENTS = new Set<WorkArrangement>([
  "REMOTE",
  "HYBRID",
  "ONSITE",
]);

const VALID_JOB_TYPES = new Set<JobType>([
  "FULL_TIME",
  "CONTRACT",
  "PART_TIME",
  "INTERNSHIP",
]);

const VALID_EXPERIENCE_LEVELS = new Set<ExperienceLevel>([
  "ENTRY",
  "MID",
  "SENIOR",
  "STAFF",
]);

function normalizeDraftEnum<T extends string>(
  value: unknown,
  validSet: ReadonlySet<T>,
): T | "" {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  if (!trimmed) return "";
  const upper = trimmed.toUpperCase();
  return validSet.has(upper as T) ? (upper as T) : "";
}

export function normalizeDraftWorkArrangement(
  value: unknown,
): WorkArrangement | "" {
  return normalizeDraftEnum(value, VALID_WORK_ARRANGEMENTS);
}

export function normalizeDraftJobType(value: unknown): JobType | "" {
  return normalizeDraftEnum(value, VALID_JOB_TYPES);
}

export function normalizeDraftExperienceLevel(
  value: unknown,
): ExperienceLevel | "" {
  return normalizeDraftEnum(value, VALID_EXPERIENCE_LEVELS);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeSkillDraftItem(value: unknown): JobWizardSkillDraft | null {
  if (
    !isRecord(value) ||
    typeof value.skillId !== "string" ||
    value.skillId.length === 0 ||
    typeof value.name !== "string" ||
    value.name.length === 0
  ) {
    return null;
  }

  const rawWeight =
    typeof value.weight === "number" || typeof value.weight === "string"
      ? value.weight
      : Number.NaN;
  const minimum =
    typeof value.minimum === "number" && Number.isFinite(value.minimum)
      ? Math.max(0, Math.min(100, Math.floor(value.minimum)))
      : 0;

  return {
    skillId: value.skillId,
    name: value.name,
    ...(typeof value.category === "string" ? { category: value.category } : {}),
    isPreferred:
      typeof value.isPreferred === "boolean" ? value.isPreferred : false,
    weight: clampSkillWeight(rawWeight),
    minimum,
  };
}

function normalizeNullableString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value : null;
}

function normalizeNullableNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function saveJobWizardDraft(draft: JobWizardDraft): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

export function loadJobWizardDraft(): JobWizardDraft | null {
  if (typeof window === "undefined") return null;

  let saved: string | null;
  try {
    saved = window.sessionStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
  if (saved === null) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(saved);
  } catch {
    return null;
  }

  if (
    !isRecord(parsed) ||
    typeof parsed.title !== "string" ||
    typeof parsed.description !== "string"
  ) {
    return null;
  }

  const skills = Array.isArray(parsed.skills)
    ? parsed.skills
        .map(normalizeSkillDraftItem)
        .filter((item): item is JobWizardSkillDraft => item !== null)
    : [];

  const responsibilities = Array.isArray(parsed.responsibilities)
    ? parsed.responsibilities.filter(
        (item): item is string => typeof item === "string",
      )
    : [];

  return {
    title: parsed.title,
    description: parsed.description,
    workArrangement: normalizeDraftWorkArrangement(parsed.workArrangement),
    location: typeof parsed.location === "string" ? parsed.location : "",
    jobType: normalizeDraftJobType(parsed.jobType),
    experienceLevel: normalizeDraftExperienceLevel(parsed.experienceLevel),
    responsibilities,
    eligibilityNotes:
      typeof parsed.eligibilityNotes === "string"
        ? parsed.eligibilityNotes
        : "",
    closesAt: typeof parsed.closesAt === "string" ? parsed.closesAt : "",
    skills,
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

export function clearJobWizardDraft(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage unavailability or privacy errors
  }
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

export function sanitizeSkillWeightInput(raw: string): string {
  return raw.replace(/\D/g, "");
}

export function clampSkillWeight(value: string | number): number {
  const num =
    typeof value === "number"
      ? value
      : value.trim() === ""
        ? Number.NaN
        : Number(value);
  if (!Number.isFinite(num) || num < 1) return 1;
  if (num > 100) return 100;
  return Math.floor(num);
}

/**
 * Normalizes skill weights proportionally to sum to 100 using the Largest
 * Remainder (Hamilton) method, enforcing a 1–100 minimum when <= 100 skills.
 */
export function normalizeSkillWeightsProportionally(
  weights: number[],
): number[] {
  const count = weights.length;
  if (count === 0) return [];

  const cleanWeights = weights.map((w) => Math.max(0, Number(w) || 0));
  const total = cleanWeights.reduce((sum, w) => sum + w, 0);

  let result: number[];

  if (total === 0) {
    const base = Math.floor(100 / count);
    const rem = 100 - base * count;
    result = cleanWeights.map((_, idx) => (idx < rem ? base + 1 : base));
  } else {
    const entries = cleanWeights.map((w, index) => {
      const exact = (w / total) * 100;
      const floor = Math.floor(exact);
      return {
        index,
        originalWeight: w,
        floor,
        remainder: exact - floor,
      };
    });

    result = entries.map((e) => e.floor);
    const remaining = 100 - result.reduce((sum, val) => sum + val, 0);

    const order = [...entries].sort((a, b) => {
      const remDiff = b.remainder - a.remainder;
      if (Math.abs(remDiff) > 1e-9) return remDiff;
      if (b.originalWeight !== a.originalWeight) {
        return b.originalWeight - a.originalWeight;
      }
      return a.index - b.index;
    });

    for (let k = 0; k < remaining; k += 1) {
      const target = order[k];
      if (target) {
        result[target.index] += 1;
      }
    }
  }

  if (count <= 100) {
    for (let i = 0; i < count; i += 1) {
      if (result[i] === 0) {
        let donorIdx = -1;
        for (let j = 0; j < count; j += 1) {
          if (result[j] <= 1) continue;
          if (
            donorIdx === -1 ||
            result[j] > result[donorIdx] ||
            (result[j] === result[donorIdx] &&
              cleanWeights[j] > cleanWeights[donorIdx])
          ) {
            donorIdx = j;
          }
        }
        if (donorIdx !== -1) {
          result[i] = 1;
          result[donorIdx] -= 1;
        }
      }
    }
  }

  return result;
}

const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

function isValidLocalCalendarDate(
  date: Date,
  year: number,
  month: number,
  day: number,
): boolean {
  return (
    !Number.isNaN(date.getTime()) &&
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
  );
}

/** Formats a Date or ISO/date-only string as a local calendar YYYY-MM-DD value for `<input type="date">`. */
export function formatLocalDateInputValue(
  date: Date | string | null | undefined = new Date(),
): string {
  if (date === null) return "";

  let parsed: Date;
  if (typeof date === "string") {
    const trimmed = date.trim();
    if (!trimmed) return "";

    const match = DATE_ONLY_PATTERN.exec(trimmed);
    if (match) {
      const year = Number(match[1]);
      const month = Number(match[2]);
      const day = Number(match[3]);
      const localDate = new Date(year, month - 1, day);
      return isValidLocalCalendarDate(localDate, year, month, day)
        ? trimmed
        : "";
    }

    parsed = new Date(trimmed);
  } else {
    parsed = date;
  }

  if (Number.isNaN(parsed.getTime())) return "";

  const y = String(parsed.getFullYear()).padStart(4, "0");
  const m = String(parsed.getMonth() + 1).padStart(2, "0");
  const d = String(parsed.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Serializes a strict `YYYY-MM-DD` date string to local end-of-day (23:59:59.999) ISO string, or `null` if blank/invalid. */
export function serializeClosingDateEndOfDay(
  dateOnly: string | null | undefined,
): string | null {
  if (typeof dateOnly !== "string") return null;
  const trimmed = dateOnly.trim();
  const match = DATE_ONLY_PATTERN.exec(trimmed);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const endOfDay = new Date(year, month - 1, day, 23, 59, 59, 999);

  if (!isValidLocalCalendarDate(endOfDay, year, month, day)) {
    return null;
  }

  return endOfDay.toISOString();
}

/** Returns `true` when `closesAt` is a valid timestamp at or before `now`. */
export function isClosingDateExpired(
  closesAt: string | null | undefined,
  now: Date | number = Date.now(),
): boolean {
  if (!closesAt) return false;
  const closesMs = Date.parse(closesAt);
  const nowMs = now instanceof Date ? now.getTime() : now;
  if (Number.isNaN(closesMs) || !Number.isFinite(nowMs)) return false;
  return closesMs <= nowMs;
}

export const EXPIRED_CLOSING_DATE_ERROR =
  "Closing date must be today or in the future to publish an active job.";

export const INVALID_CLOSING_DATE_ERROR =
  "Please enter a valid closing date (YYYY-MM-DD).";

export type ClosingDateValidationResult =
  | { ok: true; serializedClosesAt: string | null }
  | {
      ok: false;
      reason: "INVALID" | "EXPIRED";
      message: string;
      serializedClosesAt: string | null;
    };

/** Validates and serializes a closing date input for the target job status. */
export function validateClosingDateForStatus(
  closesAt: string | null | undefined,
  targetStatus: "DRAFT" | "ACTIVE" | "CLOSED" | "ARCHIVED",
  now: Date | number = Date.now(),
): ClosingDateValidationResult {
  const raw = typeof closesAt === "string" ? closesAt.trim() : "";
  if (raw === "") {
    return { ok: true, serializedClosesAt: null };
  }

  const serializedClosesAt = serializeClosingDateEndOfDay(raw);
  if (serializedClosesAt === null) {
    return {
      ok: false,
      reason: "INVALID",
      message: INVALID_CLOSING_DATE_ERROR,
      serializedClosesAt: null,
    };
  }

  if (
    targetStatus === "ACTIVE" &&
    isClosingDateExpired(serializedClosesAt, now)
  ) {
    return {
      ok: false,
      reason: "EXPIRED",
      message: EXPIRED_CLOSING_DATE_ERROR,
      serializedClosesAt,
    };
  }

  return { ok: true, serializedClosesAt };
}

/** Maps parsed JD experience-level enum or legacy display strings to an ExperienceLevel enum value, falling back on unknown/empty input. */
export function normalizeParsedExperienceLevel(
  raw: string | null | undefined,
  fallback: ExperienceLevel | "" = "MID",
): ExperienceLevel | "" {
  if (typeof raw !== "string") return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return fallback;

  const upper = trimmed.toUpperCase();
  if (VALID_EXPERIENCE_LEVELS.has(upper as ExperienceLevel)) {
    return upper as ExperienceLevel;
  }

  const lower = trimmed.toLowerCase();
  if (/\b(staff|principal|architect|director|vp)\b/.test(lower)) {
    return "STAFF";
  }
  if (/\b(senior|lead)\b|\bsr(?:\.|\b)/.test(lower)) {
    return "SENIOR";
  }
  if (/\b(entry|junior|intern|fresher)\b|\bjr(?:\.|\b)/.test(lower)) {
    return "ENTRY";
  }
  if (/\b(mid|intermediate)\b/.test(lower)) {
    return "MID";
  }

  return fallback;
}
