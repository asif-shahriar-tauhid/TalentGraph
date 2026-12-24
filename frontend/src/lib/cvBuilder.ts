import type {
  CvAchievementInput,
  CvBootstrapData,
  CvBootstrapRepoItem,
  CvDraft,
  CvEducationItem,
  CvExperienceItem,
  CvExtraLinkInput,
  CvLanguageItem,
  CvProfileMissingField,
  CvProjectInput,
  CvRepoOverrideInput,
} from "@/types/cvBuilder.types";

const MAX_CV_REPOS = 30;
const MAX_EDUCATION_ITEMS = 30;
const MAX_EXTRA_SKILLS = 50;
const MAX_EXPERIENCE_ITEMS = 15;
const MAX_EXPERIENCE_BULLETS = 10;
const MAX_ACHIEVEMENTS = 20;
const MAX_LANGUAGES = 15;
const MAX_EXTRA_LINKS = 15;
const MAX_EXTRA_PROJECTS = 20;
const MAX_PROJECT_TECH = 25;

const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F]/;
const CONTROL_CHARS_GLOBAL_RE = /[\u0000-\u001F\u007F]/g;
const WHITESPACE_RE = /\s/;
const DOMAIN_LIKE_RE =
  /^(?:localhost(?::\d{1,5})?|(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,63}(?::\d{1,5})?)(?:[/?#].*)?$/;
const UNSAFE_FILENAME_CHARS_RE = /[<>:"|?*]/g;

const MISSING_FIELD_LABELS: Record<CvProfileMissingField, string> = {
  name: "Full name",
  email: "Account email",
  headline: "Professional headline",
  education: "Academic background (at least one entry)",
};

export function isValidHttpUrl(value?: string | null): boolean {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (!trimmed || CONTROL_CHARS_RE.test(trimmed)) return false;

  try {
    const parsed = new URL(trimmed);
    return (
      (parsed.protocol === "http:" || parsed.protocol === "https:") &&
      parsed.hostname.length > 0
    );
  } catch {
    return false;
  }
}

export function normalizeOptionalHttpUrl(
  value?: string | null,
): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (
    !trimmed ||
    CONTROL_CHARS_RE.test(trimmed) ||
    WHITESPACE_RE.test(trimmed)
  ) {
    return undefined;
  }

  if (/^https?:\/\//i.test(trimmed)) {
    return isValidHttpUrl(trimmed) ? trimmed : undefined;
  }

  if (!DOMAIN_LIKE_RE.test(trimmed)) {
    return undefined;
  }

  const candidate = `https://${trimmed}`;
  return isValidHttpUrl(candidate) ? candidate : undefined;
}

function sanitizeFilename(raw: string): string {
  const withoutControls = raw.replace(CONTROL_CHARS_GLOBAL_RE, "");
  const segments = withoutControls.split(/[/\\]/).filter(Boolean);
  const lastSegment = segments[segments.length - 1] ?? "";
  if (!lastSegment) return "";

  const cleaned = lastSegment
    .replace(UNSAFE_FILENAME_CHARS_RE, "")
    .replace(/\.{2,}/g, ".")
    .replace(/^[.\s]+|[.\s]+$/g, "");

  if (!cleaned || cleaned === "." || cleaned === "..") {
    return "";
  }

  return cleaned;
}

export function extractFilenameFromDisposition(
  header: string | null | undefined,
  fallback: string,
): string {
  if (typeof header !== "string" || !header.trim()) {
    return fallback;
  }

  const extMatch = header.match(
    /(?:^|;\s*)filename\*\s*=\s*(?:"([^"]*)"|([^;]+))/i,
  );
  if (extMatch) {
    const rawValue = (extMatch[1] ?? extMatch[2] ?? "").trim();
    const parts = rawValue.split("'");
    const encodedName = parts.length >= 3 ? parts.slice(2).join("'") : rawValue;
    let decoded = encodedName;
    try {
      decoded = decodeURIComponent(encodedName);
    } catch {
      // Preserve raw value if percent-encoding is malformed.
    }
    const sanitized = sanitizeFilename(decoded);
    if (sanitized) return sanitized;
  }

  const quotedMatch = header.match(
    /(?:^|;\s*)filename\s*=\s*"((?:\\.|[^"\\])*)"/i,
  );
  if (quotedMatch?.[1] !== undefined) {
    const unescaped = quotedMatch[1].replace(/\\(.)/g, "$1");
    const sanitized = sanitizeFilename(unescaped);
    if (sanitized) return sanitized;
  } else {
    const unquotedMatch = header.match(
      /(?:^|;\s*)filename\s*=\s*([^;\s]+)/i,
    );
    if (unquotedMatch?.[1]) {
      const sanitized = sanitizeFilename(unquotedMatch[1]);
      if (sanitized) return sanitized;
    }
  }

  return fallback;
}

export function formatCvMissingFields(
  missingFields: CvProfileMissingField[],
): string[] {
  if (!Array.isArray(missingFields)) return [];

  const seen = new Set<CvProfileMissingField>();
  const labels: string[] = [];

  for (const field of missingFields) {
    if (seen.has(field)) continue;
    const label = MISSING_FIELD_LABELS[field];
    if (!label) continue;
    seen.add(field);
    labels.push(label);
  }

  return labels;
}

export function formatQuotaResetDate(isoDate?: string | null): string {
  if (typeof isoDate !== "string") return "";
  const trimmed = isoDate.trim();
  if (!trimmed) return "";

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return "";

  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(parsed);
}

export function triggerBrowserFileDownload(blob: Blob, filename: string): void {
  if (typeof document === "undefined" || typeof URL === "undefined") return;
  if (typeof URL.createObjectURL !== "function") return;

  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = filename;
  anchor.rel = "noopener";
  anchor.style.display = "none";

  try {
    document.body.appendChild(anchor);
    anchor.click();
  } finally {
    if (anchor.parentNode) {
      anchor.parentNode.removeChild(anchor);
    }
    setTimeout(() => {
      URL.revokeObjectURL(objectUrl);
    }, 1000);
  }
}

export interface CvEducationPendingDraft {
  institution: string;
  degree: string;
  fieldOfStudy: string;
  startDate: string;
  endDate: string;
  current: boolean;
  result: string;
  description: string;
}

export interface CvExperiencePendingDraft {
  company: string;
  role: string;
  location: string;
  startDate: string;
  endDate: string;
  current: boolean;
  bulletsText: string;
}

export interface CvAchievementPendingDraft {
  title: string;
  issuer: string;
  date: string;
  proofUrl: string;
  description: string;
}

export interface CvLanguagePendingDraft {
  language: string;
  proficiency: string;
}

export interface CvExtraLinkPendingDraft {
  label: string;
  url: string;
}

export interface CvExtraProjectPendingDraft {
  repoName: string;
  repoUrl: string;
  liveDemoUrl: string;
  techStackText: string;
  customNote: string;
}

export interface CvWizardPendingDrafts {
  educationDraft: CvEducationPendingDraft;
  experienceDraft: CvExperiencePendingDraft;
  achievementDraft: CvAchievementPendingDraft;
  languageDraft: CvLanguagePendingDraft;
  extraLinkDraft: CvExtraLinkPendingDraft;
  extraProjectDraft: CvExtraProjectPendingDraft;
  extraSkillInput: string;
}

export interface CvWizardState {
  targetRole: string;
  phone: string;
  location: string;
  customSummaryNote: string;
  education: CvEducationItem[];
  educationDirty: boolean;
  extraSkills: string[];
  experience: CvExperienceItem[];
  achievements: CvAchievementInput[];
  languages: CvLanguageItem[];
  extraLinks: CvExtraLinkInput[];
  selectedRepoUrls: string[];
  repoOverrides: Record<string, CvRepoOverrideInput>;
  extraProjects: CvProjectInput[];
  pending: CvWizardPendingDrafts;
}

function normalizeRepoUrlKey(url: string): string {
  return url.trim().replace(/\/+$/, "").toLowerCase();
}

function cloneEducation(items: CvEducationItem[]): CvEducationItem[] {
  return items.map((item) => ({ ...item }));
}

function cloneExperience(items: CvExperienceItem[]): CvExperienceItem[] {
  return items.map((item) => ({ ...item, bullets: [...item.bullets] }));
}

function cloneAchievements(items: CvAchievementInput[]): CvAchievementInput[] {
  return items.map((item) => ({ ...item }));
}

function cloneLanguages(items: CvLanguageItem[] | undefined): CvLanguageItem[] {
  if (!Array.isArray(items)) return [];
  return items.map((item) => ({ ...item }));
}

function cloneExtraLinks(items: CvExtraLinkInput[]): CvExtraLinkInput[] {
  return items.map((item) => ({ ...item }));
}

function cloneExtraProjects(items: CvProjectInput[]): CvProjectInput[] {
  return items.map((item) => ({
    ...item,
    ...(item.techStack ? { techStack: [...item.techStack] } : {}),
  }));
}

function cloneRepoOverrides(
  overrides: Record<string, CvRepoOverrideInput>,
): Record<string, CvRepoOverrideInput> {
  const copy: Record<string, CvRepoOverrideInput> = {};
  for (const [key, value] of Object.entries(overrides)) {
    copy[key] = { ...value };
  }
  return copy;
}

export function createEmptyPendingDrafts(): CvWizardPendingDrafts {
  return {
    educationDraft: {
      institution: "",
      degree: "",
      fieldOfStudy: "",
      startDate: "",
      endDate: "",
      current: false,
      result: "",
      description: "",
    },
    experienceDraft: {
      company: "",
      role: "",
      location: "",
      startDate: "",
      endDate: "",
      current: false,
      bulletsText: "",
    },
    achievementDraft: {
      title: "",
      issuer: "",
      date: "",
      proofUrl: "",
      description: "",
    },
    languageDraft: {
      language: "",
      proficiency: "",
    },
    extraLinkDraft: {
      label: "",
      url: "",
    },
    extraProjectDraft: {
      repoName: "",
      repoUrl: "",
      liveDemoUrl: "",
      techStackText: "",
      customNote: "",
    },
    extraSkillInput: "",
  };
}

export function createInitialWizardState(
  bootstrap: CvBootstrapData,
): CvWizardState {
  const latestDraft = bootstrap.latestDraft;
  const profileHeadline = (bootstrap.profile.headline ?? "").trim();
  const draftHeadline = (latestDraft?.header.headline ?? "").trim();
  const targetRole =
    draftHeadline && (draftHeadline !== profileHeadline || !profileHeadline)
      ? draftHeadline
      : "";

  const profileEducation = cloneEducation(bootstrap.profile.education);
  const hasDraftEducation = Boolean(
    latestDraft && latestDraft.education.length > 0,
  );
  const education = hasDraftEducation
    ? cloneEducation(latestDraft!.education)
    : profileEducation;
  const educationDirty = hasDraftEducation
    ? JSON.stringify(education) !== JSON.stringify(profileEducation)
    : false;

  const repoByKey = new Map<string, CvBootstrapRepoItem>();
  for (const repo of bootstrap.repos) {
    repoByKey.set(normalizeRepoUrlKey(repo.repoUrl), repo);
  }

  const repoOverrides: Record<string, CvRepoOverrideInput> = {};
  const matchedDraftRepoUrls: string[] = [];
  const seenDraftRepoKeys = new Set<string>();

  if (latestDraft) {
    for (const project of latestDraft.projects) {
      const rawUrl = (project.repoUrl ?? "").trim();
      if (!rawUrl) continue;
      const key = normalizeRepoUrlKey(rawUrl);
      const matchedRepo = repoByKey.get(key);
      if (!matchedRepo) continue;

      if (!seenDraftRepoKeys.has(key)) {
        seenDraftRepoKeys.add(key);
        matchedDraftRepoUrls.push(matchedRepo.repoUrl);
      }

      const liveDemoUrl = (project.liveDemoUrl ?? "").trim();
      if (liveDemoUrl) {
        repoOverrides[matchedRepo.repoUrl] = {
          ...(repoOverrides[matchedRepo.repoUrl] ?? {}),
          liveDemoUrl,
        };
      }
    }
  }

  const defaultSelectedRepoUrls =
    matchedDraftRepoUrls.length > 0
      ? matchedDraftRepoUrls.slice(0, MAX_CV_REPOS)
      : bootstrap.repos
          .filter((repo) => repo.isSelected)
          .map((repo) => repo.repoUrl)
          .slice(0, MAX_CV_REPOS);

  return {
    targetRole,
    phone: (latestDraft?.header.phone ?? "").trim(),
    location: (latestDraft?.header.location ?? "").trim(),
    customSummaryNote: "",
    education,
    educationDirty,
    extraSkills: [],
    experience: latestDraft ? cloneExperience(latestDraft.experience) : [],
    achievements: latestDraft ? cloneAchievements(latestDraft.achievements) : [],
    languages: latestDraft ? cloneLanguages(latestDraft.languages) : [],
    extraLinks: latestDraft ? cloneExtraLinks(latestDraft.extraLinks) : [],
    selectedRepoUrls: defaultSelectedRepoUrls,
    repoOverrides,
    extraProjects: [],
    pending: createEmptyPendingDrafts(),
  };
}

/**
 * Auto-captures any non-empty typed-but-unadded pending inputs into the main
 * wizard lists so users never lose typed entries when clicking "Generate ATS CV".
 */
export function mergePendingInputsIntoWizardState(
  state: CvWizardState,
  syncedSkillNames: string[] = [],
): { merged: CvWizardState; errors: string[] } {
  const errors: string[] = [];
  const emptyPending = createEmptyPendingDrafts();

  let educationDirty = state.educationDirty;
  const education = cloneEducation(state.education);
  const experience = cloneExperience(state.experience);
  const achievements = cloneAchievements(state.achievements);
  const languages = cloneLanguages(state.languages);
  const extraLinks = cloneExtraLinks(state.extraLinks);
  const extraProjects = cloneExtraProjects(state.extraProjects);
  const extraSkills = [...state.extraSkills];
  const pending: CvWizardPendingDrafts = {
    educationDraft: { ...state.pending.educationDraft },
    experienceDraft: { ...state.pending.experienceDraft },
    achievementDraft: { ...state.pending.achievementDraft },
    languageDraft: { ...state.pending.languageDraft },
    extraLinkDraft: { ...state.pending.extraLinkDraft },
    extraProjectDraft: { ...state.pending.extraProjectDraft },
    extraSkillInput: state.pending.extraSkillInput,
  };

  // 1. Education pending draft
  const eduDraft = pending.educationDraft;
  const hasEduInput = Boolean(
    eduDraft.institution.trim() ||
      eduDraft.degree.trim() ||
      eduDraft.fieldOfStudy.trim() ||
      eduDraft.startDate.trim() ||
      eduDraft.endDate.trim() ||
      eduDraft.result.trim() ||
      eduDraft.description.trim() ||
      eduDraft.current,
  );
  if (hasEduInput) {
    const institution = eduDraft.institution.trim();
    if (!institution) {
      errors.push("Pending education entry needs an institution name.");
    } else if (education.length >= MAX_EDUCATION_ITEMS) {
      errors.push(
        `You can add at most ${MAX_EDUCATION_ITEMS} academic entries.`,
      );
    } else {
      education.push({
        institution,
        ...(eduDraft.degree.trim() ? { degree: eduDraft.degree.trim() } : {}),
        ...(eduDraft.fieldOfStudy.trim()
          ? { fieldOfStudy: eduDraft.fieldOfStudy.trim() }
          : {}),
        ...(eduDraft.startDate.trim()
          ? { startDate: eduDraft.startDate.trim() }
          : {}),
        ...(!eduDraft.current && eduDraft.endDate.trim()
          ? { endDate: eduDraft.endDate.trim() }
          : {}),
        ...(eduDraft.current ? { current: true } : {}),
        ...(eduDraft.result.trim() ? { result: eduDraft.result.trim() } : {}),
        ...(eduDraft.description.trim()
          ? { description: eduDraft.description.trim() }
          : {}),
      });
      educationDirty = true;
      pending.educationDraft = emptyPending.educationDraft;
    }
  }

  // 2. Experience pending draft
  const expDraft = pending.experienceDraft;
  const hasExpInput = Boolean(
    expDraft.company.trim() ||
      expDraft.role.trim() ||
      expDraft.location.trim() ||
      expDraft.startDate.trim() ||
      expDraft.endDate.trim() ||
      expDraft.bulletsText.trim() ||
      expDraft.current,
  );
  if (hasExpInput) {
    const company = expDraft.company.trim();
    const role = expDraft.role.trim();
    if (!company || !role) {
      errors.push(
        "Pending work experience entry needs both company name and role title.",
      );
    } else if (experience.length >= MAX_EXPERIENCE_ITEMS) {
      errors.push(
        `You can add at most ${MAX_EXPERIENCE_ITEMS} experience entries.`,
      );
    } else {
      const bullets = expDraft.bulletsText
        .split(/\r?\n/)
        .map((line) => line.replace(/^[-*•]\s*/, "").trim())
        .filter(Boolean)
        .slice(0, MAX_EXPERIENCE_BULLETS)
        .map((line) => line.slice(0, 320));

      experience.push({
        company,
        role,
        ...(expDraft.location.trim()
          ? { location: expDraft.location.trim() }
          : {}),
        ...(expDraft.startDate.trim()
          ? { startDate: expDraft.startDate.trim() }
          : {}),
        ...(!expDraft.current && expDraft.endDate.trim()
          ? { endDate: expDraft.endDate.trim() }
          : {}),
        ...(expDraft.current ? { current: true } : {}),
        bullets,
      });
      pending.experienceDraft = emptyPending.experienceDraft;
    }
  }

  // 3. Achievement pending draft
  const achDraft = pending.achievementDraft;
  const hasAchInput = Boolean(
    achDraft.title.trim() ||
      achDraft.issuer.trim() ||
      achDraft.date.trim() ||
      achDraft.proofUrl.trim() ||
      achDraft.description.trim(),
  );
  if (hasAchInput) {
    const title = achDraft.title.trim();
    const rawProofUrl = achDraft.proofUrl.trim();
    if (!title) {
      errors.push("Pending achievement entry needs a title.");
    } else if (achievements.length >= MAX_ACHIEVEMENTS) {
      errors.push(`You can add at most ${MAX_ACHIEVEMENTS} achievements.`);
    } else {
      let proofUrl: string | undefined;
      if (rawProofUrl) {
        proofUrl = normalizeOptionalHttpUrl(rawProofUrl);
        if (!proofUrl) {
          errors.push(
            `Pending achievement "${title}" has an invalid Proof URL (use http:// or https://).`,
          );
        }
      }
      if (!rawProofUrl || proofUrl) {
        achievements.push({
          title,
          ...(achDraft.issuer.trim() ? { issuer: achDraft.issuer.trim() } : {}),
          ...(achDraft.date.trim() ? { date: achDraft.date.trim() } : {}),
          ...(achDraft.description.trim()
            ? { description: achDraft.description.trim() }
            : {}),
          ...(proofUrl ? { proofUrl } : {}),
        });
        pending.achievementDraft = emptyPending.achievementDraft;
      }
    }
  }

  // 4. Language pending draft
  const langDraft = pending.languageDraft;
  const hasLangInput = Boolean(
    langDraft.language.trim() || langDraft.proficiency.trim(),
  );
  if (hasLangInput) {
    const language = langDraft.language.trim().slice(0, 60);
    const proficiency = langDraft.proficiency.trim().slice(0, 80);
    if (!language) {
      errors.push("Pending language entry needs a language name.");
    } else {
      const lower = language.toLowerCase();
      const exists = languages.some(
        (item) => item.language.trim().toLowerCase() === lower,
      );
      if (exists) {
        pending.languageDraft = emptyPending.languageDraft;
      } else if (languages.length >= MAX_LANGUAGES) {
        errors.push(`You can add at most ${MAX_LANGUAGES} languages.`);
      } else {
        languages.push({
          language,
          ...(proficiency ? { proficiency } : {}),
        });
        pending.languageDraft = emptyPending.languageDraft;
      }
    }
  }

  // 5. Extra link pending draft
  const linkDraft = pending.extraLinkDraft;
  const hasLinkInput = Boolean(linkDraft.label.trim() || linkDraft.url.trim());
  if (hasLinkInput) {
    const label = linkDraft.label.trim().slice(0, 60);
    const rawUrl = linkDraft.url.trim();
    if (!label || !rawUrl) {
      errors.push("Pending extra link needs both label and URL.");
    } else if (extraLinks.length >= MAX_EXTRA_LINKS) {
      errors.push(`You can add at most ${MAX_EXTRA_LINKS} extra links.`);
    } else {
      const normalizedUrl = normalizeOptionalHttpUrl(rawUrl);
      if (!normalizedUrl || !isValidHttpUrl(normalizedUrl)) {
        errors.push(
          `Pending extra link "${label}" has an invalid URL (use http:// or https://).`,
        );
      } else {
        extraLinks.push({ label, url: normalizedUrl });
        pending.extraLinkDraft = emptyPending.extraLinkDraft;
      }
    }
  }

  // 6. Extra project pending draft
  const projDraft = pending.extraProjectDraft;
  const hasProjInput = Boolean(
    projDraft.repoName.trim() ||
      projDraft.repoUrl.trim() ||
      projDraft.liveDemoUrl.trim() ||
      projDraft.techStackText.trim() ||
      projDraft.customNote.trim(),
  );
  if (hasProjInput) {
    const repoName = projDraft.repoName.trim().slice(0, 150);
    if (!repoName) {
      errors.push("Pending custom project needs a project name.");
    } else if (extraProjects.length >= MAX_EXTRA_PROJECTS) {
      errors.push(
        `You can add at most ${MAX_EXTRA_PROJECTS} additional projects.`,
      );
    } else {
      const rawRepoUrl = projDraft.repoUrl.trim();
      const rawLiveDemoUrl = projDraft.liveDemoUrl.trim();
      let repoUrl: string | undefined;
      let liveDemoUrl: string | undefined;
      let hasProjUrlError = false;

      if (rawRepoUrl) {
        repoUrl = normalizeOptionalHttpUrl(rawRepoUrl);
        if (!repoUrl) {
          hasProjUrlError = true;
          errors.push(
            `Pending project "${repoName}" has an invalid Repository URL (use http:// or https://).`,
          );
        }
      }
      if (rawLiveDemoUrl) {
        liveDemoUrl = normalizeOptionalHttpUrl(rawLiveDemoUrl);
        if (!liveDemoUrl) {
          hasProjUrlError = true;
          errors.push(
            `Pending project "${repoName}" has an invalid Live Demo URL (use http:// or https://).`,
          );
        }
      }

      if (!hasProjUrlError) {
        const techStack = projDraft.techStackText
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean)
          .slice(0, MAX_PROJECT_TECH)
          .map((item) => item.slice(0, 60));

        extraProjects.push({
          repoName,
          ...(repoUrl ? { repoUrl } : {}),
          ...(liveDemoUrl ? { liveDemoUrl } : {}),
          ...(techStack.length > 0 ? { techStack } : {}),
          ...(projDraft.customNote.trim()
            ? { customNote: projDraft.customNote.trim() }
            : {}),
        });
        pending.extraProjectDraft = emptyPending.extraProjectDraft;
      }
    }
  }

  // 7. Extra skill pending input (comma-separated, deduped against synced & extra skills)
  const rawSkillInput = pending.extraSkillInput.trim();
  if (rawSkillInput) {
    const existingKeys = new Set<string>([
      ...syncedSkillNames.map((s) => s.trim().toLowerCase()),
      ...extraSkills.map((s) => s.trim().toLowerCase()),
    ]);
    const candidates = rawSkillInput
      .split(",")
      .map((s) => s.trim().slice(0, 60))
      .filter(Boolean);

    for (const candidate of candidates) {
      if (extraSkills.length >= MAX_EXTRA_SKILLS) break;
      const key = candidate.toLowerCase();
      if (existingKeys.has(key)) continue;
      existingKeys.add(key);
      extraSkills.push(candidate);
    }
    pending.extraSkillInput = "";
  }

  return {
    merged: {
      ...state,
      education,
      educationDirty,
      extraSkills,
      experience,
      achievements,
      languages,
      extraLinks,
      selectedRepoUrls: [...state.selectedRepoUrls],
      repoOverrides: cloneRepoOverrides(state.repoOverrides),
      extraProjects,
      pending,
    },
    errors,
  };
}

/**
 * Syncs edits made inside Tab 2 (`CvDraftEditor`) back into `CvWizardState`
 * so clicking "Back to Setup" always reflects the user's latest edits.
 */
export function syncEditedDraftToWizardState(
  wizard: CvWizardState,
  draft: CvDraft,
  bootstrapRepos: CvBootstrapRepoItem[],
): CvWizardState {
  const repoByKey = new Map<string, CvBootstrapRepoItem>();
  for (const repo of bootstrapRepos) {
    repoByKey.set(normalizeRepoUrlKey(repo.repoUrl), repo);
  }

  const nextRepoOverrides = cloneRepoOverrides(wizard.repoOverrides);
  for (const project of draft.projects) {
    const rawRepoUrl = (project.repoUrl ?? "").trim();
    if (!rawRepoUrl) continue;
    const matchedRepo = repoByKey.get(normalizeRepoUrlKey(rawRepoUrl));
    if (!matchedRepo) continue;

    const existing = nextRepoOverrides[matchedRepo.repoUrl] ?? {};
    const nextDemoUrl = (project.liveDemoUrl ?? "").trim();
    if (nextDemoUrl) {
      nextRepoOverrides[matchedRepo.repoUrl] = {
        ...existing,
        liveDemoUrl: nextDemoUrl,
      };
    } else if (existing.customNote) {
      nextRepoOverrides[matchedRepo.repoUrl] = {
        customNote: existing.customNote,
      };
    } else {
      delete nextRepoOverrides[matchedRepo.repoUrl];
    }
  }

  return {
    ...wizard,
    targetRole: (draft.header.headline ?? "").trim(),
    phone: (draft.header.phone ?? "").trim(),
    location: (draft.header.location ?? "").trim(),
    education: cloneEducation(draft.education),
    educationDirty: true,
    experience: cloneExperience(draft.experience),
    achievements: cloneAchievements(draft.achievements),
    languages: cloneLanguages(draft.languages),
    extraLinks: cloneExtraLinks(draft.extraLinks),
    repoOverrides: nextRepoOverrides,
    selectedRepoUrls: [...wizard.selectedRepoUrls],
    extraProjects: cloneExtraProjects(wizard.extraProjects),
    extraSkills: [...wizard.extraSkills],
    pending: {
      educationDraft: { ...wizard.pending.educationDraft },
      experienceDraft: { ...wizard.pending.experienceDraft },
      achievementDraft: { ...wizard.pending.achievementDraft },
      languageDraft: { ...wizard.pending.languageDraft },
      extraLinkDraft: { ...wizard.pending.extraLinkDraft },
      extraProjectDraft: { ...wizard.pending.extraProjectDraft },
      extraSkillInput: wizard.pending.extraSkillInput,
    },
  };
}
