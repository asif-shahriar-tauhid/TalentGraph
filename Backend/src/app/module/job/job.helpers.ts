import type { ExperienceLevel } from "../../../generated/prisma/client";
import config from "../../config";
import type {
  ICanonicalSkill,
  IParsedJDRequirement,
  IParsedJDResult,
  PublicJobSortBy,
  PublicJobTimeRange,
} from "./job.interface";

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Matches technical terms like "Node.js", "C++", "TS", or "PostgreSQL" on non-alphanumeric boundaries. */
const matchesSkillTerm = (text: string, term: string): boolean => {
  const trimmed = term.trim();
  if (!trimmed) return false;
  const pattern = new RegExp(
    `(?:^|[^a-zA-Z0-9])${escapeRegExp(trimmed)}(?:$|[^a-zA-Z0-9])`,
    "i",
  );
  return pattern.test(text);
};

export const detectExperienceLevel = (text: string): string => {
  const lower = text.toLowerCase();
  if (/\b(principal|staff|architect|director|vp)\b/.test(lower)) return "Staff / Principal";
  if (/\b(senior|sr\.?|lead|5\+\s*years|6\+\s*years|7\+\s*years|8\+\s*years)\b/.test(lower)) {
    return "Senior";
  }
  if (/\b(mid[- ]?level|intermediate|2\+\s*years|3\+\s*years|4\+\s*years)\b/.test(lower)) {
    return "Mid-Level";
  }
  if (/\b(junior|jr\.?|entry[- ]?level|intern|fresher|0-2\s*years|1\+\s*years)\b/.test(lower)) {
    return "Junior / Entry-Level";
  }
  return "Mid-Level";
};

export const mapExperienceLevelToEnum = (raw?: string | null): ExperienceLevel => {
  if (!raw) return "MID";
  const normalized = raw.trim().toLowerCase();
  if (!normalized) return "MID";

  if (
    normalized === "staff" ||
    /\b(?:staff|principal|architect|director|vp|c-level)\b/.test(normalized) ||
    /\b[1-9]\d+\+?\s{0,4}years?\b/.test(normalized)
  ) {
    return "STAFF";
  }
  if (
    normalized === "senior" ||
    /\b(?:senior|lead)\b|\bsr(?:\.|\b)/.test(normalized) ||
    /\b[5-9]\+?\s{0,4}years?\b/.test(normalized)
  ) {
    return "SENIOR";
  }
  if (
    normalized === "mid" ||
    /\b(?:mid|intermediate)\b/.test(normalized) ||
    /(?:^|[^0-9-])[2-4](?:-[3-4])?\+?\s{0,4}years?\b/.test(normalized)
  ) {
    return "MID";
  }
  if (
    normalized === "entry" ||
    /\b(?:entry|junior|intern|fresher)\b|\bjr(?:\.|\b)/.test(normalized) ||
    /\b(?:0-[12]|0|1)\+?\s{0,4}years?\b/.test(normalized)
  ) {
    return "ENTRY";
  }
  return "MID";
};

const isMentionedAsPreferred = (text: string, matchedTerm: string): boolean => {
  const lower = text.toLowerCase();
  const idx = lower.indexOf(matchedTerm.toLowerCase());
  if (idx === -1) return false;
  const windowStart = Math.max(0, idx - 120);
  const context = lower.slice(windowStart, idx + matchedTerm.length + 40);
  return /\b(nice to have|preferred|bonus|plus|optional|good to have)\b/.test(context);
};

/** Normalizes arbitrary positive weights so they sum cleanly to 100 (rounded to 2 decimals). */
export const normalizeWeightsTo100 = <T extends { suggestedWeight: number }>(
  items: T[],
): T[] => {
  if (items.length === 0) return items;
  const total = items.reduce((sum, item) => sum + (item.suggestedWeight > 0 ? item.suggestedWeight : 1), 0);
  let remaining = 100;
  return items.map((item, idx) => {
    if (idx === items.length - 1) {
      return { ...item, suggestedWeight: Number(Math.max(0.01, remaining).toFixed(2)) };
    }
    const raw = item.suggestedWeight > 0 ? item.suggestedWeight : 1;
    const normalized = Number(((raw / total) * 100).toFixed(2));
    remaining = Number((remaining - normalized).toFixed(2));
    return { ...item, suggestedWeight: normalized };
  });
};

/** Deterministic JD skill extraction against canonical Skill taxonomy + aliases. */
export const extractSkillsDeterministically = (
  text: string,
  skills: ICanonicalSkill[],
): IParsedJDResult => {
  const experienceLevel = detectExperienceLevel(text);
  const matched: IParsedJDRequirement[] = [];

  for (const skill of skills) {
    const terms = [skill.name, ...skill.aliases];
    const hit = terms.find((term) => matchesSkillTerm(text, term));
    if (!hit) continue;

    const isPreferred = isMentionedAsPreferred(text, hit);
    matched.push({
      skillId: skill.id,
      skillName: skill.name,
      category: skill.category,
      matchedTerm: hit,
      suggestedWeight: isPreferred ? 1 : 2,
      suggestedMinThreshold: isPreferred ? 40 : 60,
      isPreferred,
    });
  }

  return {
    source: "taxonomy",
    experienceLevel,
    experienceLevelEnum: mapExperienceLevelToEnum(experienceLevel),
    suggestedRequirements: normalizeWeightsTo100(matched),
  };
};

const findSkillByNameOrAlias = (
  candidateName: string,
  skills: ICanonicalSkill[],
): ICanonicalSkill | undefined => {
  const needle = candidateName.trim().toLowerCase();
  if (!needle) return undefined;
  return skills.find(
    (s) =>
      s.name.toLowerCase() === needle ||
      s.aliases.some((alias) => alias.trim().toLowerCase() === needle),
  );
};

/**
 * Optional Gemini enhancement via direct REST fetch when GEMINI_API_KEY (or backup GEMINI_API_KEY_1) is configured.
 * Tries primary key first and falls back strictly to backup key only if primary fails.
 * Returns null if unconfigured, invalid JSON, or network error so caller falls back cleanly.
 */
export const parseJDWithGemini = async (
  text: string,
  skills: ICanonicalSkill[],
): Promise<IParsedJDResult | null> => {
  const apiKeys = Array.from(
    new Set(
      [config.gemini_api_key.trim(), config.gemini_api_key_fallback.trim()].filter(Boolean),
    ),
  );
  if (apiKeys.length === 0 || skills.length === 0) return null;

  const skillCatalog = skills
    .map((s) => `${s.name} (aliases: ${s.aliases.join(", ") || "none"})`)
    .join("; ");

  const prompt = [
    "Extract required and preferred technical skills from the job description below.",
    `Only choose skills from this canonical catalog: [${skillCatalog}].`,
    'Return ONLY valid JSON with shape: {"experienceLevel": string, "skills": [{"name": string, "weight": number, "minThreshold": number, "isPreferred": boolean}]}.',
    "Job description:",
    text.slice(0, 8000),
  ].join("\n\n");

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.gemini_model)}:generateContent`;

  for (let i = 0; i < apiKeys.length; i += 1) {
    const apiKey = apiKeys[i]!;
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: "application/json",
          },
        }),
        signal: AbortSignal.timeout(10_000),
      });

      if (!response.ok) {
        await response.body?.cancel().catch(() => {});
        continue;
      }

      const data = (await response.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawText) continue;

      const parsed = JSON.parse(rawText) as {
        experienceLevel?: string;
        skills?: Array<{
          name?: string;
          weight?: number;
          minThreshold?: number;
          isPreferred?: boolean;
        }>;
      };

      if (!Array.isArray(parsed.skills)) continue;

      const seen = new Set<string>();
      const mapped: IParsedJDRequirement[] = [];
      for (const item of parsed.skills) {
        if (typeof item.name !== "string") continue;
        const skill = findSkillByNameOrAlias(item.name, skills);
        if (!skill || seen.has(skill.id)) continue;
        seen.add(skill.id);

        const weight =
          typeof item.weight === "number" && item.weight > 0 ? item.weight : 1;
        const minThreshold =
          typeof item.minThreshold === "number" &&
          item.minThreshold >= 0 &&
          item.minThreshold <= 100
            ? item.minThreshold
            : item.isPreferred
              ? 40
              : 60;

        mapped.push({
          skillId: skill.id,
          skillName: skill.name,
          category: skill.category,
          matchedTerm: item.name,
          suggestedWeight: weight,
          suggestedMinThreshold: minThreshold,
          isPreferred: Boolean(item.isPreferred),
        });
      }

      if (mapped.length === 0) continue;

      const experienceLevel =
        typeof parsed.experienceLevel === "string" && parsed.experienceLevel.trim()
          ? parsed.experienceLevel.trim()
          : detectExperienceLevel(text);

      return {
        source: "gemini",
        experienceLevel,
        experienceLevelEnum: mapExperienceLevelToEnum(experienceLevel),
        suggestedRequirements: normalizeWeightsTo100(mapped),
      };
    } catch (err) {
      const hasBackupRemaining = i + 1 < apiKeys.length;
      console.warn(
        hasBackupRemaining
          ? "[job] Primary Gemini JD parsing failed, trying backup key:"
          : "[job] Gemini JD parsing unavailable, falling back to taxonomy:",
        err,
      );
    }
  }

  return null;
};

export const PUBLIC_JOB_TIME_RANGE_MS: Record<
  Exclude<PublicJobTimeRange, "all">,
  number
> = {
  "1h": 1 * 60 * 60 * 1000,
  "6h": 6 * 60 * 60 * 1000,
  "12h": 12 * 60 * 60 * 1000,
  "24h": 24 * 60 * 60 * 1000,
  week: 7 * 24 * 60 * 60 * 1000,
  month: 30 * 24 * 60 * 60 * 1000,
  year: 365 * 24 * 60 * 60 * 1000,
};

const VALID_PUBLIC_JOB_SORTS = new Set<PublicJobSortBy>([
  "newest",
  "most_applied",
  "least_applied",
  "best",
]);

const VALID_PUBLIC_JOB_TIME_RANGES = new Set<PublicJobTimeRange>([
  "1h",
  "6h",
  "12h",
  "24h",
  "week",
  "month",
  "year",
  "all",
]);

/** Normalizes sortBy query strings (including comma-joined duplicates) with safe "newest" fallback. */
export const parsePublicJobSortBy = (raw?: string): PublicJobSortBy => {
  if (!raw) return "newest";
  const firstToken = raw.split(",")[0] ?? "";
  const normalized = firstToken.trim().toLowerCase().replace(/-/g, "_");
  return VALID_PUBLIC_JOB_SORTS.has(normalized as PublicJobSortBy)
    ? (normalized as PublicJobSortBy)
    : "newest";
};

/** Normalizes Reddit-style timeline strings ("annually" -> "year") with safe "all" fallback. */
export const parsePublicJobTimeRange = (raw?: string): PublicJobTimeRange => {
  if (!raw) return "all";
  const firstToken = raw.split(",")[0] ?? "";
  const normalized = firstToken.trim().toLowerCase();
  const mapped = normalized === "annually" ? "year" : normalized;
  return VALID_PUBLIC_JOB_TIME_RANGES.has(mapped as PublicJobTimeRange)
    ? (mapped as PublicJobTimeRange)
    : "all";
};

/** Computes inclusive `createdAt >= cutoff` threshold, or null for "all". */
export const resolveTimeRangeCutoff = (
  timeRange: PublicJobTimeRange,
  now: Date,
): Date | null => {
  if (timeRange === "all") return null;
  return new Date(now.getTime() - PUBLIC_JOB_TIME_RANGE_MS[timeRange]);
};

/**
 * Resolves Prisma orderBy array for candidate Explore Jobs with deterministic `(createdAt, id)` tie-breaking.
 */
export const resolvePublicJobOrderBy = (
  sortBy: PublicJobSortBy,
  sortOrder: "asc" | "desc",
) => {
  if (sortBy === "most_applied") {
    // shortcut: Prisma relation-count orderBy uses an aggregate join; fast with Job[status, createdAt] + Application[jobId, matchScore] up to ~10k-50k active jobs, upgrade to denormalized Job.applicationCount + index if volume grows.
    return [
      { applications: { _count: "desc" as const } },
      { createdAt: "desc" as const },
      { id: "desc" as const },
    ];
  }

  if (sortBy === "least_applied") {
    return [
      { applications: { _count: "asc" as const } },
      { createdAt: "desc" as const },
      { id: "desc" as const },
    ];
  }

  if (sortBy === "best") {
    /**
     * INTENTIONAL DUD FOR UPCOMING RAG PIPELINE
     * ------------------------------------------------------------------------
     * Chat specification:
     * Candidate Explore Jobs exposes three Reddit-style ranking quotas:
     * `most_applied`, `least_applied` (popularity via application count), and
     * `best` (currently a safe no-op dud reserved for the RAG recommendation
     * pipeline so the UI/API contract is ready without blocking).
     *
     * How to wire RAG seamlessly later:
     * 1. In `job.controller.ts` (`getPublicJobs`), pass
     *    `viewerUserId: extractOptionalUserId(req)` into
     *    `JobService.getPublicJobs(filters, { viewerUserId })`.
     * 2. In `job.service.ts` (`getPublicJobs`), when `sortBy === "best"`, if
     *    `viewerUserId` resolves to a `CandidateProfile` with verified
     *    `CandidateSkill` records / `Evidence.embedding` (`vector(768)` in
     *    pgvector), delegate ranking to the RAG retrieval/rerank service
     *    combining pgvector cosine similarity with deterministic
     *    `JobSkillRequirement` weights — strictly scoped to jobs matching the
     *    active `where` filter (`status=ACTIVE`,
     *    `company.verificationStatus=VERIFIED`, `closesAt > now`, `timeRange`,
     *    `workArrangement`, `jobType`, `experienceLevel`, `searchTerm`).
     * 3. Fallback chain: if anonymous, candidate has no skills/embeddings, or
     *    vector query fails/times out -> degrade to deterministic skill-overlap
     *    scoring (if candidate skills exist) or default `createdAt DESC, id DESC`
     *    (never 500 or return empty for valid jobs).
     * 4. Keep the exact `{ jobs, meta }` return contract and `sortBy="best"`
     *    query param so the frontend needs zero contract changes.
     */
    return [{ createdAt: "desc" as const }, { id: "desc" as const }];
  }

  return [{ createdAt: sortOrder }, { id: sortOrder }];
};
