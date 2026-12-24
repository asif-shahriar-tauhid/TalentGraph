import type {
  CvDraft,
  CvDraftAchievement,
  CvDraftProject,
  CvEducationItem,
  CvExperienceItem,
  CvExtraLinkInput,
  CvGenerateRequestInput,
  CvHeaderLink,
  CvLanguageItem,
  CvSkillGroup,
  CvSyncedRepoFact,
  CvSyncedRepoSkillFact,
  CvSyncedSkillItem,
} from "./cvBuilder.interface";
import { isSafeHttpUrl } from "./cvBuilder.validation";

const MAX_SUMMARY_CHARS = 1200;
const MAX_BULLET_CHARS = 320;
const MAX_PROJECT_HIGHLIGHTS = 6;
const MAX_PROJECT_DESCRIPTION_CHARS = 300;
const MAX_LANGUAGES = 15;
const DEFAULT_MAX_TECH_STACK = 7;

const NOISY_TECH_SET = new Set([
  "ejs",
  "plpgsql",
  "shell",
  "batchfile",
  "makefile",
  "powershell",
  "procfile",
  "cmake",
  "nix",
  "hcl",
  "mustache",
  "handlebars",
  "pug",
  "jade",
  "twig",
  "jinja",
  "blade",
  "vbscript",
  "applescript",
  "roff",
  "m4",
  "sed",
  "awk",
  "xml",
  "yaml",
  "yml",
  "json",
  "toml",
  "ini",
  "markdown",
  "mdx",
  "csv",
  "tsv",
]);

const STYLE_MARKUP_TECH_SET = new Set([
  "html",
  "html5",
  "css",
  "css3",
  "scss",
  "sass",
  "less",
  "stylus",
  "postcss",
]);

const CONTAINER_CONFIG_TECH_SET = new Set(["dockerfile", "docker-compose"]);

const RICHER_FRONTEND_TECH_SET = new Set([
  "react",
  "react.js",
  "reactjs",
  "next.js",
  "nextjs",
  "vue",
  "vue.js",
  "vuejs",
  "nuxt",
  "nuxt.js",
  "nuxtjs",
  "angular",
  "svelte",
  "sveltekit",
  "solidjs",
  "astro",
  "remix",
  "tailwind",
  "tailwindcss",
  "tailwind css",
  "flutter",
  "react native",
  "expo",
  "bootstrap",
  "mui",
  "material ui",
  "chakra ui",
  "shadcn/ui",
  "styled-components",
]);

const PARENTHESIZED_SCORE_RE =
  /\(\s*(?:(?:talentgraph|rubric|overall|final|extracted|repo\s+skill|match|verification|skill)\s+)?(?:score\s*[:=-]?\s*)?\d+(?:\.\d+)?\s*(?:%|\/\s*(?:100|75|25|10))(?:\s*(?:pts?|points?))?\s*\)/gi;

const BRACKETED_SCORE_RE =
  /\[\s*(?:(?:talentgraph|rubric|overall|final|extracted|repo\s+skill|match|verification|skill)\s+)?(?:score\s*[:=-]?\s*)?\d+(?:\.\d+)?\s*(?:%|\/\s*(?:100|75|25|10))(?:\s*(?:pts?|points?))?\s*\]/gi;

const PARENTHESIZED_LABELED_SCORE_RE =
  /\(\s*(?:talentgraph|rubric|overall|final|extracted|repo\s+skill|match)\s+scores?(?:\s*[:=-]\s*[^)]{0,40})?\s*\)/gi;

const BRACKETED_LABELED_SCORE_RE =
  /\[\s*(?:talentgraph|rubric|overall|final|extracted|repo\s+skill|match)\s+scores?(?:\s*[:=-]\s*[^\]]{0,40})?\s*\]/gi;

const LABELED_SCORE_PHRASE_RE =
  /\b(?:talentgraph(?:\s+verified)?|rubric|overall|final|extracted|repo\s+skill|match)\s+scores?(?:\s*(?:is|of|:|=|-)\s*\d+(?:\.\d+)?(?:\s*\/\s*\d+|\s*%)?)?/gi;

const GENERIC_SCORE_ASSIGNMENT_RE =
  /\bscore\s*[:=]\s*\d+(?:\.\d+)?(?:\s*\/\s*\d+|\s*%)?/gi;

const RUBRIC_BREAKDOWN_RE = /\brubric\s+breakdown\b/gi;
const GIT_METRICS_RE = /\bgit\s+metrics(?:\s+breakdown)?\b/gi;
const MULTI_REPO_BONUS_RE =
  /\bmulti[-\s]?repo\s+bonus(?:\s*[:=-]?\s*\+?\d+(?:\.\d+)?)?/gi;
const STANDALONE_OUT_OF_100_RE = /\b\d+(?:\.\d+)?\s*\/\s*100\b/g;
const SUFFIX_PERCENT_RE = /\s*[-–—:]\s*\d+(?:\.\d+)?%/g;
const INLINE_PERCENT_RE = /\s*\d+(?:\.\d+)?%/g;

export const stripTalentGraphScores = (text: string): string => {
  if (!text) return "";

  let cleaned = text
    .replace(PARENTHESIZED_SCORE_RE, "")
    .replace(BRACKETED_SCORE_RE, "")
    .replace(PARENTHESIZED_LABELED_SCORE_RE, "")
    .replace(BRACKETED_LABELED_SCORE_RE, "")
    .replace(LABELED_SCORE_PHRASE_RE, "")
    .replace(GENERIC_SCORE_ASSIGNMENT_RE, "")
    .replace(RUBRIC_BREAKDOWN_RE, "")
    .replace(GIT_METRICS_RE, "")
    .replace(MULTI_REPO_BONUS_RE, "")
    .replace(STANDALONE_OUT_OF_100_RE, "")
    .replace(SUFFIX_PERCENT_RE, "");

  const stripped = cleaned !== text;

  cleaned = cleaned
    .replace(/\(\s*\)/g, "")
    .replace(/\[\s*\]/g, "")
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/([,;:])\s*(?=[,.;:])/g, "")
    .replace(/(?:[-–—]\s*){2,}/g, "— ")
    .replace(/\s{2,}/g, " ");

  if (stripped) {
    cleaned = cleaned.replace(
      /(?:\s+\b(?:with|and|of|by|via|for|using|including)\b)+(?=\s*[.,;:]?\s*$)/gi,
      "",
    );
  }

  cleaned = cleaned
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/\s{2,}/g, " ")
    .replace(/^[\s,;:\-–—]+/, "")
    .replace(/[\s,;:\-–—]+$/, "")
    .trim();

  return cleaned;
};

const cleanSkillName = (raw: string): string =>
  stripTalentGraphScores(raw)
    .replace(INLINE_PERCENT_RE, "")
    .replace(/[()[\]]+/g, "")
    .replace(/\s{2,}/g, " ")
    .replace(/^[\s,;:\-–—]+/, "")
    .replace(/[\s,;:\-–—]+$/, "")
    .trim()
    .slice(0, 60);

const capText = (value: string, maxChars: number): string => {
  const trimmed = value.trim();
  if (trimmed.length <= maxChars) return trimmed;
  return `${trimmed.slice(0, Math.max(1, maxChars - 1)).trimEnd()}…`;
};

const sanitizeOptionalText = (value: string | undefined, maxChars?: number): string | undefined => {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return maxChars ? capText(trimmed, maxChars) : trimmed;
};

const sanitizeOptionalCleanedText = (
  value: string | undefined,
  maxChars?: number,
): string | undefined => {
  if (typeof value !== "string") return undefined;
  const cleaned = stripTalentGraphScores(value);
  if (!cleaned) return undefined;
  return maxChars ? capText(cleaned, maxChars) : cleaned;
};

const sanitizeOptionalSafeUrl = (value: string | undefined): string | undefined => {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!trimmed || !isSafeHttpUrl(trimmed)) return undefined;
  return trimmed;
};

const normalizeUrlKey = (url: string): string =>
  url.trim().replace(/\/+$/, "").toLowerCase();

const deduplicateLinks = (links: CvExtraLinkInput[]): CvExtraLinkInput[] => {
  const seen = new Set<string>();
  const result: CvExtraLinkInput[] = [];
  for (const link of links) {
    const label = link.label.trim().slice(0, 60);
    const url = sanitizeOptionalSafeUrl(link.url);
    if (!label || !url) continue;
    const key = normalizeUrlKey(url);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({ label, url });
  }
  return result;
};

const deduplicateStrings = (values: string[], transform: (s: string) => string): string[] => {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of values) {
    const next = transform(raw);
    if (!next) continue;
    const key = next.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(next);
  }
  return result;
};

/**
 * Curates a project's technology stack to a crisp set of core technologies:
 * deduplicates case-insensitively, strips TalentGraph scores, and filters/deprioritizes
 * noisy file/config languages so projects present 4-7 high-signal technologies.
 */
export const curateProjectTechStack = (
  items: string[],
  maxItems = DEFAULT_MAX_TECH_STACK,
): string[] => {
  const limit = Math.max(1, Math.floor(maxItems));
  const cleaned = deduplicateStrings(items, cleanSkillName);
  if (cleaned.length === 0) return [];

  const core: string[] = [];
  const container: string[] = [];
  const styleMarkup: string[] = [];
  const noisy: string[] = [];

  for (const item of cleaned) {
    const key = item.toLowerCase();
    if (NOISY_TECH_SET.has(key)) {
      noisy.push(item);
    } else if (CONTAINER_CONFIG_TECH_SET.has(key)) {
      container.push(item);
    } else if (STYLE_MARKUP_TECH_SET.has(key)) {
      styleMarkup.push(item);
    } else {
      core.push(item);
    }
  }

  const hasRicherFrontend = core.some((item) =>
    RICHER_FRONTEND_TECH_SET.has(item.toLowerCase()),
  );
  const result: string[] = [...core];

  if (core.length < 5) {
    const fillTarget = Math.min(limit, 5);
    for (const item of container) {
      if (result.length >= fillTarget) break;
      result.push(item);
    }
  }

  if (core.length < 3 && !hasRicherFrontend) {
    const fillTarget = Math.min(limit, 5);
    for (const item of styleMarkup) {
      if (result.length >= fillTarget) break;
      result.push(item);
    }
  }

  if (result.length === 0) {
    result.push(...styleMarkup, ...noisy);
  }

  return result.slice(0, limit);
};

const extractFirstSentence = (
  text: string | undefined,
  maxChars = MAX_PROJECT_DESCRIPTION_CHARS,
): string | undefined => {
  if (typeof text !== "string") return undefined;
  const cleaned = stripTalentGraphScores(text);
  if (!cleaned) return undefined;
  const first = cleaned.split(/(?<=[.!?])\s+(?=[A-Z0-9])/)[0] ?? cleaned;
  return capText(first, maxChars);
};

const ensureTerminalPunctuation = (text: string): string =>
  /[.!?]$/.test(text) ? text : `${text}.`;

export interface BuildDeterministicSummaryParams {
  headline?: string;
  targetRole?: string;
  skills: string[];
  projects: Array<{ name: string; description?: string; techStack?: string[] }>;
  experience: Array<{ company: string; role: string }>;
  customSummaryNote?: string;
}

/**
 * Produces a polished 2-3 sentence ATS-ready professional summary grounded in the
 * candidate's role, skills, experience, and projects. Never echoes a bare 1-word note.
 */
export const buildDeterministicSummary = (
  params: BuildDeterministicSummaryParams,
): string => {
  const role =
    stripTalentGraphScores(params.targetRole?.trim() || params.headline?.trim() || "") ||
    "Software Engineer";
  const curatedSkills = curateProjectTechStack(params.skills, 6);
  const topSkills =
    curatedSkills.length > 0
      ? curatedSkills
      : deduplicateStrings(params.skills, cleanSkillName).slice(0, 6);

  const sentences: string[] = [];

  if (topSkills.length > 0) {
    sentences.push(
      `${role} with hands-on experience building scalable software using ${topSkills.join(", ")}.`,
    );
  } else {
    sentences.push(
      `${role} focused on designing and delivering reliable, maintainable, production-ready software systems.`,
    );
  }

  const primaryExp = params.experience[0];
  const projectNames = params.projects
    .map((p) => stripTalentGraphScores(p.name).trim())
    .filter(Boolean)
    .slice(0, 3);

  if (primaryExp && projectNames.length > 0) {
    sentences.push(
      `Experienced as ${stripTalentGraphScores(primaryExp.role)} at ${primaryExp.company.trim()}, with showcased projects including ${projectNames.join(", ")}.`,
    );
  } else if (primaryExp) {
    sentences.push(
      `Experienced as ${stripTalentGraphScores(primaryExp.role)} at ${primaryExp.company.trim()}, delivering clean, well-structured engineering solutions.`,
    );
  } else if (projectNames.length > 0) {
    sentences.push(
      `Demonstrated engineering depth across projects including ${projectNames.join(", ")}, emphasizing clean architecture and maintainable code.`,
    );
  } else {
    sentences.push(
      "Committed to clean architecture, strong engineering fundamentals, and shipping dependable user-focused applications.",
    );
  }

  const cleanedNote = params.customSummaryNote
    ? stripTalentGraphScores(params.customSummaryNote)
    : "";
  const noteWordCount = cleanedNote
    ? cleanedNote.split(/\s+/).filter(Boolean).length
    : 0;
  if (cleanedNote.length >= 25 && noteWordCount >= 5) {
    sentences.push(ensureTerminalPunctuation(cleanedNote));
  }

  return capText(stripTalentGraphScores(sentences.join(" ")), MAX_SUMMARY_CHARS);
};

const cleanLanguageName = (raw: string): string =>
  stripTalentGraphScores(raw)
    .replace(INLINE_PERCENT_RE, "")
    .replace(/\s{2,}/g, " ")
    .replace(/^[\s,;:\-–—]+/, "")
    .replace(/[\s,;:\-–—]+$/, "")
    .trim()
    .slice(0, 60);

const sanitizeLanguages = (
  languages: CvLanguageItem[] | undefined,
): CvLanguageItem[] => {
  if (!Array.isArray(languages)) return [];
  const seen = new Set<string>();
  const result: CvLanguageItem[] = [];

  for (const item of languages) {
    if (!item || typeof item.language !== "string") continue;
    const language = cleanLanguageName(item.language);
    if (!language) continue;
    const key = language.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    const entry: CvLanguageItem = { language };
    const proficiency = sanitizeOptionalCleanedText(item.proficiency, 80);
    if (proficiency) entry.proficiency = proficiency;
    result.push(entry);

    if (result.length >= MAX_LANGUAGES) break;
  }

  return result;
};

const sanitizeSkillGroups = (groups: CvSkillGroup[]): CvSkillGroup[] => {
  const seenSkills = new Set<string>();
  const groupOrder: string[] = [];
  const groupMap = new Map<string, { category: string; skills: string[] }>();

  for (const group of groups) {
    const category = stripTalentGraphScores(group.category).slice(0, 80) || "Technical Skills";
    const categoryKey = category.toLowerCase();
    let bucket = groupMap.get(categoryKey);
    if (!bucket) {
      bucket = { category, skills: [] };
      groupMap.set(categoryKey, bucket);
      groupOrder.push(categoryKey);
    }

    for (const rawSkill of group.skills) {
      const skill = cleanSkillName(rawSkill);
      if (!skill) continue;
      const skillKey = skill.toLowerCase();
      if (seenSkills.has(skillKey)) continue;
      seenSkills.add(skillKey);
      bucket.skills.push(skill);
    }
  }

  return groupOrder
    .map((key) => groupMap.get(key)!)
    .filter((bucket) => bucket.skills.length > 0);
};

const sanitizeEducationItem = (item: CvEducationItem): CvEducationItem | null => {
  const institution = item.institution.trim().slice(0, 200);
  if (!institution) return null;

  // Preserve academic `result` (e.g. "CGPA 3.85 / 4.00", "GPA 5.00 / 5.00") verbatim (trimmed/capped only).
  const sanitized: CvEducationItem = { institution };
  const degree = sanitizeOptionalText(item.degree, 150);
  const fieldOfStudy = sanitizeOptionalText(item.fieldOfStudy, 150);
  const startDate = sanitizeOptionalText(item.startDate, 50);
  const endDate = sanitizeOptionalText(item.endDate, 50);
  const result = sanitizeOptionalText(item.result, 100);
  const description = sanitizeOptionalCleanedText(item.description, 1000);

  if (degree) sanitized.degree = degree;
  if (fieldOfStudy) sanitized.fieldOfStudy = fieldOfStudy;
  if (startDate) sanitized.startDate = startDate;
  if (endDate) sanitized.endDate = endDate;
  if (item.current !== undefined) sanitized.current = Boolean(item.current);
  if (result) sanitized.result = result;
  if (description) sanitized.description = description;

  return sanitized;
};

const sanitizeExperienceItem = (item: CvExperienceItem): CvExperienceItem | null => {
  const company = item.company.trim().slice(0, 150);
  const role = item.role.trim().slice(0, 150);
  if (!company || !role) return null;

  const bullets = deduplicateStrings(item.bullets, (b) =>
    capText(stripTalentGraphScores(b), MAX_BULLET_CHARS),
  ).slice(0, 10);

  const sanitized: CvExperienceItem = { company, role, bullets };
  const location = sanitizeOptionalText(item.location, 120);
  const startDate = sanitizeOptionalText(item.startDate, 50);
  const endDate = sanitizeOptionalText(item.endDate, 50);

  if (location) sanitized.location = location;
  if (startDate) sanitized.startDate = startDate;
  if (endDate) sanitized.endDate = endDate;
  if (item.current !== undefined) sanitized.current = Boolean(item.current);

  return sanitized;
};

const sanitizeProject = (project: CvDraftProject): CvDraftProject | null => {
  const name = project.name.trim().slice(0, 150);
  if (!name) return null;

  const description = sanitizeOptionalCleanedText(
    project.description,
    MAX_PROJECT_DESCRIPTION_CHARS,
  );
  const repoUrl = sanitizeOptionalSafeUrl(project.repoUrl);
  const liveDemoUrl = sanitizeOptionalSafeUrl(project.liveDemoUrl);
  const techStack = deduplicateStrings(project.techStack, cleanSkillName).slice(0, 30);
  const highlights = deduplicateStrings(project.highlights, (h) =>
    capText(stripTalentGraphScores(h), MAX_BULLET_CHARS),
  ).slice(0, MAX_PROJECT_HIGHLIGHTS);

  const sanitized: CvDraftProject = { name, techStack, highlights };
  if (description) sanitized.description = description;
  if (repoUrl) sanitized.repoUrl = repoUrl;
  if (liveDemoUrl) sanitized.liveDemoUrl = liveDemoUrl;
  return sanitized;
};

const sanitizeAchievement = (achievement: CvDraftAchievement): CvDraftAchievement | null => {
  const title = stripTalentGraphScores(achievement.title).slice(0, 200);
  if (!title) return null;

  const sanitized: CvDraftAchievement = { title };
  const issuer = sanitizeOptionalText(achievement.issuer, 150);
  const date = sanitizeOptionalText(achievement.date, 50);
  const description = sanitizeOptionalCleanedText(achievement.description, 500);
  const proofUrl = sanitizeOptionalSafeUrl(achievement.proofUrl);

  if (issuer) sanitized.issuer = issuer;
  if (date) sanitized.date = date;
  if (description) sanitized.description = description;
  if (proofUrl) sanitized.proofUrl = proofUrl;
  return sanitized;
};

export const sanitizeCvDraft = (draft: CvDraft): CvDraft => {
  const headline = sanitizeOptionalCleanedText(draft.header.headline, 250);
  const phone = sanitizeOptionalText(draft.header.phone, 40);
  const location = sanitizeOptionalText(draft.header.location, 120);

  const header: CvDraft["header"] = {
    fullName: draft.header.fullName.trim().slice(0, 150),
    email: draft.header.email.trim().slice(0, 200),
    links: deduplicateLinks(draft.header.links),
  };
  if (headline) header.headline = headline;
  if (phone) header.phone = phone;
  if (location) header.location = location;

  const summary = capText(stripTalentGraphScores(draft.summary), MAX_SUMMARY_CHARS);
  const skillGroups = sanitizeSkillGroups(draft.skillGroups);
  const experience = draft.experience
    .map(sanitizeExperienceItem)
    .filter((item): item is CvExperienceItem => item !== null);
  const projects = draft.projects
    .map(sanitizeProject)
    .filter((item): item is CvDraftProject => item !== null);
  const education = draft.education
    .map(sanitizeEducationItem)
    .filter((item): item is CvEducationItem => item !== null);
  const achievements = draft.achievements
    .map(sanitizeAchievement)
    .filter((item): item is CvDraftAchievement => item !== null);
  const languages = sanitizeLanguages(draft.languages);
  const extraLinks = deduplicateLinks(draft.extraLinks);

  return {
    header,
    summary,
    skillGroups,
    experience,
    projects,
    education,
    achievements,
    languages,
    extraLinks,
  };
};

export interface CvRepoSourceRecord {
  repoName: string;
  repoUrl: string;
  languages: unknown;
  dependencies: unknown;
  stargazers: number;
  lastSyncedAt: Date | string | null;
  repoDigest: unknown;
}

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const extractStringList = (value: unknown): string[] => {
  if (Array.isArray(value)) {
    return deduplicateStrings(
      value.filter((entry): entry is string => typeof entry === "string"),
      (s) => s.trim(),
    );
  }
  if (isPlainObject(value)) {
    const entries = Object.entries(value);
    const hasNumericValues = entries.some(([, v]) => typeof v === "number" && Number.isFinite(v));
    if (hasNumericValues) {
      return deduplicateStrings(
        entries
          .filter(([k]) => k.trim().length > 0)
          .sort((a, b) => {
            const numA = typeof a[1] === "number" && Number.isFinite(a[1]) ? a[1] : 0;
            const numB = typeof b[1] === "number" && Number.isFinite(b[1]) ? b[1] : 0;
            return numB - numA;
          })
          .map(([k]) => k),
        (s) => s.trim(),
      );
    }
    return deduplicateStrings(Object.keys(value), (s) => s.trim());
  }
  return [];
};

const toIsoDateOrNull = (value: Date | string | null): string | null => {
  if (!value) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString();
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
};

/**
 * Extracts ONLY non-score technical facts from already-synced repository records.
 * Explicitly excludes rubric, rubricScore, gitMetrics, repoSkillScore, finalScore,
 * overallScore, extractedScore, multiRepoBonus, limitations, and warnings.
 */
export const extractSyncedRepoFacts = (repo: CvRepoSourceRecord): CvSyncedRepoFact => {
  const languages = extractStringList(repo.languages).map(cleanSkillName).filter(Boolean);
  const dependencies = extractStringList(repo.dependencies).map((d) => d.trim()).filter(Boolean);
  const base: CvSyncedRepoFact = {
    repoName: repo.repoName.trim(),
    repoUrl: repo.repoUrl.trim(),
    languages,
    dependencies,
    stargazers: Number.isFinite(repo.stargazers) ? Math.max(0, Math.floor(repo.stargazers)) : 0,
    lastSyncedAt: toIsoDateOrNull(repo.lastSyncedAt),
    hasSyncedAnalysis: false,
    skills: [],
  };

  if (!isPlainObject(repo.repoDigest)) {
    return base;
  }

  const digest = repo.repoDigest;
  const repoSummary =
    typeof digest.repoSummary === "string"
      ? sanitizeOptionalCleanedText(digest.repoSummary, 600)
      : undefined;

  const skills: CvSyncedRepoSkillFact[] = [];
  if (Array.isArray(digest.skills)) {
    for (const rawSkill of digest.skills) {
      if (!isPlainObject(rawSkill)) continue;
      const skillName =
        typeof rawSkill.skillName === "string" ? cleanSkillName(rawSkill.skillName) : "";
      if (!skillName) continue;

      const qualitySummary =
        typeof rawSkill.qualitySummary === "string"
          ? sanitizeOptionalCleanedText(rawSkill.qualitySummary, MAX_BULLET_CHARS)
          : undefined;
      const architecturalThinking =
        typeof rawSkill.architecturalThinking === "string"
          ? sanitizeOptionalCleanedText(rawSkill.architecturalThinking, MAX_BULLET_CHARS)
          : undefined;

      const demonstratedConcepts = Array.isArray(rawSkill.demonstratedConcepts)
        ? deduplicateStrings(
            rawSkill.demonstratedConcepts.filter((c): c is string => typeof c === "string"),
            (c) => stripTalentGraphScores(c),
          ).slice(0, 12)
        : [];

      const evidenceTitles = Array.isArray(rawSkill.evidences)
        ? deduplicateStrings(
            rawSkill.evidences
              .map((ev) => (isPlainObject(ev) && typeof ev.title === "string" ? ev.title : ""))
              .filter(Boolean),
            (title) => stripTalentGraphScores(title),
          ).slice(0, 8)
        : [];

      const skillFact: CvSyncedRepoSkillFact = {
        skillName,
        demonstratedConcepts,
        evidenceTitles,
      };
      if (qualitySummary) skillFact.qualitySummary = qualitySummary;
      if (architecturalThinking) skillFact.architecturalThinking = architecturalThinking;
      skills.push(skillFact);
    }
  }

  const result: CvSyncedRepoFact = {
    ...base,
    hasSyncedAnalysis: true,
    skills,
  };
  if (repoSummary) result.repoSummary = repoSummary;
  return result;
};

export interface CvCandidateSkillSourceRecord {
  skill: {
    name: string;
    category?: string | null;
  };
  overallScore?: unknown;
  dossier?: unknown;
  extractedScore?: unknown;
  evidence?: unknown;
}

/**
 * Returns ONLY score-free `{ name, category }` pairs from candidate skills.
 * Explicitly omits `overallScore`, `dossier` numeric scores, `extractedScore`, and `evidence`.
 */
export const extractSyncedSkillsForCv = (
  candidateSkills: CvCandidateSkillSourceRecord[],
): CvSyncedSkillItem[] => {
  const seen = new Set<string>();
  const result: CvSyncedSkillItem[] = [];

  for (const entry of candidateSkills) {
    const rawName = entry?.skill?.name;
    if (typeof rawName !== "string") continue;
    const name = cleanSkillName(rawName);
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    const rawCategory = entry.skill.category;
    const category =
      typeof rawCategory === "string" && rawCategory.trim().length > 0
        ? stripTalentGraphScores(rawCategory).slice(0, 80) || "Technical Skills"
        : "Technical Skills";

    result.push({ name, category });
  }

  return result;
};

export interface BuildDeterministicCvDraftParams {
  profile: {
    fullName: string;
    headline?: string;
    email: string;
    education?: CvEducationItem[];
    links?: Record<string, string>;
  };
  syncedSkills: CvSyncedSkillItem[];
  syncedRepos: CvSyncedRepoFact[];
  request: CvGenerateRequestInput;
}

const formatProfileLinkLabel = (rawKey: string): string => {
  const trimmed = rawKey.trim();
  if (!trimmed) return "Link";
  return trimmed
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
    .slice(0, 60);
};

const normalizeEducationList = (items: CvEducationItem[] | undefined): CvEducationItem[] => {
  if (!Array.isArray(items)) return [];
  return items
    .map((item) => sanitizeEducationItem(item))
    .filter((item): item is CvEducationItem => item !== null);
};

const buildRepoHighlights = (
  repo: CvSyncedRepoFact,
  customNote?: string,
): string[] => {
  const highlights: string[] = [];
  if (customNote?.trim()) {
    highlights.push(customNote.trim());
  }

  if (repo.hasSyncedAnalysis) {
    if (repo.repoSummary) {
      highlights.push(repo.repoSummary);
    }

    for (const skill of repo.skills) {
      if (highlights.length >= MAX_PROJECT_HIGHLIGHTS) break;
      if (skill.architecturalThinking) {
        highlights.push(`${skill.skillName}: ${skill.architecturalThinking}`);
      } else if (skill.qualitySummary) {
        highlights.push(`${skill.skillName}: ${skill.qualitySummary}`);
      }
    }

    if (highlights.length < MAX_PROJECT_HIGHLIGHTS) {
      const concepts = deduplicateStrings(
        repo.skills.flatMap((s) => s.demonstratedConcepts),
        (c) => c,
      ).slice(0, 5);
      if (concepts.length > 0) {
        highlights.push(`Applied concepts: ${concepts.join(", ")}.`);
      }
    }

    if (highlights.length < MAX_PROJECT_HIGHLIGHTS) {
      const evidenceTitles = deduplicateStrings(
        repo.skills.flatMap((s) => s.evidenceTitles),
        (t) => t,
      ).slice(0, 3);
      for (const title of evidenceTitles) {
        if (highlights.length >= MAX_PROJECT_HIGHLIGHTS) break;
        highlights.push(title);
      }
    }
  } else {
    // Unsynced repo: use only factual metadata (never invent analysis).
    if (repo.languages.length > 0) {
      highlights.push(`Built with ${repo.languages.slice(0, 5).join(", ")}.`);
    }
    if (repo.dependencies.length > 0) {
      highlights.push(`Uses ${repo.dependencies.slice(0, 6).join(", ")}.`);
    }
  }

  return highlights;
};

const buildRepoTechStack = (repo: CvSyncedRepoFact): string[] =>
  curateProjectTechStack(
    [
      ...repo.languages,
      ...repo.skills.map((s) => s.skillName),
      ...repo.dependencies.slice(0, 8),
    ],
    DEFAULT_MAX_TECH_STACK,
  );

const buildDeterministicProjectDescription = (params: {
  name: string;
  hasSyncedAnalysis: boolean;
  repoSummary?: string;
  customNote?: string;
  techStack: string[];
}): string | undefined => {
  if (params.hasSyncedAnalysis && params.repoSummary) {
    return extractFirstSentence(params.repoSummary, MAX_PROJECT_DESCRIPTION_CHARS);
  }
  if (params.customNote?.trim()) {
    return extractFirstSentence(params.customNote, MAX_PROJECT_DESCRIPTION_CHARS);
  }
  if (params.techStack.length > 0) {
    return `Software project built with ${params.techStack.slice(0, 4).join(", ")}.`;
  }
  return undefined;
};

/**
 * Builds a clean, complete, ATS-ready CvDraft strictly from synced facts and user inputs
 * with zero LLM calls (deterministic fallback when LLM providers are unavailable).
 */
export const buildDeterministicCvDraft = (
  params: BuildDeterministicCvDraftParams,
): CvDraft => {
  const { profile, syncedSkills, syncedRepos, request } = params;

  const headerLinks: CvHeaderLink[] = [];
  if (profile.links && isPlainObject(profile.links)) {
    for (const [label, url] of Object.entries(profile.links)) {
      if (typeof url === "string" && isSafeHttpUrl(url)) {
        headerLinks.push({ label: formatProfileLinkLabel(label), url: url.trim() });
      }
    }
  }

  const headline =
    sanitizeOptionalCleanedText(request.targetRole, 250) ??
    sanitizeOptionalCleanedText(profile.headline, 250);

  const skillGroupMap = new Map<string, string[]>();
  for (const skill of syncedSkills) {
    const category = skill.category.trim() || "Technical Skills";
    const list = skillGroupMap.get(category) ?? [];
    list.push(skill.name);
    skillGroupMap.set(category, list);
  }
  const skillGroups: CvSkillGroup[] = Array.from(skillGroupMap.entries()).map(
    ([category, skills]) => ({ category, skills }),
  );
  if (request.extraSkills.length > 0) {
    skillGroups.push({
      category: "Additional Skills",
      skills: [...request.extraSkills],
    });
  }
  if (skillGroups.length === 0) {
    const inferredLanguages = deduplicateStrings(
      syncedRepos.flatMap((r) => r.languages),
      cleanSkillName,
    ).slice(0, 15);
    if (inferredLanguages.length > 0) {
      skillGroups.push({
        category: "Languages & Technologies",
        skills: inferredLanguages,
      });
    }
  }

  const repoByNormalizedUrl = new Map<string, CvSyncedRepoFact>();
  for (const repo of syncedRepos) {
    repoByNormalizedUrl.set(normalizeUrlKey(repo.repoUrl), repo);
  }

  const overrideByNormalizedUrl = new Map<string, { liveDemoUrl?: string; customNote?: string }>();
  for (const [urlKey, override] of Object.entries(request.repoOverrides ?? {})) {
    overrideByNormalizedUrl.set(normalizeUrlKey(urlKey), override);
  }

  const projects: CvDraftProject[] = [];
  const seenProjectUrls = new Set<string>();

  for (const selectedUrl of request.selectedRepoUrls) {
    const key = normalizeUrlKey(selectedUrl);
    if (seenProjectUrls.has(key)) continue;
    seenProjectUrls.add(key);

    const repo = repoByNormalizedUrl.get(key);
    const override = overrideByNormalizedUrl.get(key);
    if (!repo) continue;

    const techStack = buildRepoTechStack(repo);
    const description = buildDeterministicProjectDescription({
      name: repo.repoName,
      hasSyncedAnalysis: repo.hasSyncedAnalysis,
      repoSummary: repo.repoSummary,
      customNote: override?.customNote,
      techStack,
    });
    const project: CvDraftProject = {
      name: repo.repoName,
      repoUrl: repo.repoUrl,
      techStack,
      highlights: buildRepoHighlights(repo, override?.customNote),
    };
    if (description) project.description = description;
    if (override?.liveDemoUrl) {
      project.liveDemoUrl = override.liveDemoUrl;
    }
    projects.push(project);
  }

  for (const extra of request.extraProjects) {
    const techStack = curateProjectTechStack(
      extra.techStack ?? [],
      DEFAULT_MAX_TECH_STACK,
    );
    const description = buildDeterministicProjectDescription({
      name: extra.repoName,
      hasSyncedAnalysis: false,
      customNote: extra.customNote,
      techStack,
    });
    const highlights: string[] = [];
    if (extra.customNote?.trim()) {
      highlights.push(extra.customNote.trim());
    } else if (techStack.length > 0) {
      highlights.push(`Built with ${techStack.slice(0, 5).join(", ")}.`);
    }
    const project: CvDraftProject = {
      name: extra.repoName,
      techStack,
      highlights,
    };
    if (description) project.description = description;
    if (extra.repoUrl) project.repoUrl = extra.repoUrl;
    if (extra.liveDemoUrl) project.liveDemoUrl = extra.liveDemoUrl;
    projects.push(project);
  }

  const summary = buildDeterministicSummary({
    headline: profile.headline,
    targetRole: request.targetRole,
    skills: skillGroups.flatMap((g) => g.skills),
    projects,
    experience: request.experience,
    customSummaryNote: request.customSummaryNote,
  });

  const education =
    request.educationOverride !== undefined
      ? normalizeEducationList(request.educationOverride)
      : normalizeEducationList(profile.education);

  const achievements: CvDraftAchievement[] = request.achievements.map((item) => {
    const entry: CvDraftAchievement = { title: item.title };
    if (item.issuer) entry.issuer = item.issuer;
    if (item.date) entry.date = item.date;
    if (item.description) entry.description = item.description;
    if (item.proofUrl) entry.proofUrl = item.proofUrl;
    return entry;
  });

  const draft: CvDraft = {
    header: {
      fullName: profile.fullName,
      email: profile.email,
      links: headerLinks,
      ...(headline ? { headline } : {}),
      ...(request.phone?.trim() ? { phone: request.phone.trim() } : {}),
      ...(request.location?.trim() ? { location: request.location.trim() } : {}),
    },
    summary,
    skillGroups,
    experience: request.experience.map((exp) => ({ ...exp, bullets: [...exp.bullets] })),
    projects,
    education,
    achievements,
    languages: (request.languages ?? []).map((item) => ({ ...item })),
    extraLinks: request.extraLinks.map((link) => ({ ...link })),
  };

  return sanitizeCvDraft(draft);
};
