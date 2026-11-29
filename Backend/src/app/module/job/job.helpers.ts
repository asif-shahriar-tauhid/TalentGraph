import config from "../../config";
import type {
  ICanonicalSkill,
  IParsedJDRequirement,
  IParsedJDResult,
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
 * Optional Gemini enhancement via direct REST fetch when GEMINI_API_KEY is configured.
 * Returns null if unconfigured, invalid JSON, or network error so caller falls back cleanly.
 */
export const parseJDWithGemini = async (
  text: string,
  skills: ICanonicalSkill[],
): Promise<IParsedJDResult | null> => {
  if (!config.gemini_api_key || skills.length === 0) return null;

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

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.gemini_model)}:generateContent?key=${encodeURIComponent(config.gemini_api_key)}`;
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: "application/json",
        },
      }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) return null;

    const data = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) return null;

    const parsed = JSON.parse(rawText) as {
      experienceLevel?: string;
      skills?: Array<{
        name?: string;
        weight?: number;
        minThreshold?: number;
        isPreferred?: boolean;
      }>;
    };

    if (!Array.isArray(parsed.skills)) return null;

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

    if (mapped.length === 0) return null;

    return {
      source: "gemini",
      experienceLevel:
        typeof parsed.experienceLevel === "string" && parsed.experienceLevel.trim()
          ? parsed.experienceLevel.trim()
          : detectExperienceLevel(text),
      suggestedRequirements: normalizeWeightsTo100(mapped),
    };
  } catch (err) {
    console.warn("[job] Gemini JD parsing unavailable, falling back to taxonomy:", err);
    return null;
  }
};
