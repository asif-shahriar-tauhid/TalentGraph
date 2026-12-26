import { normalizeHttpUrl } from "@/lib/url";
import type {
  CandidateProfileResponse,
  CVStatusResponse,
  EducationItem,
} from "@/types";

export const MAX_PROFILE_LINKS = 15;
export const MAX_PLATFORM_NAME_LENGTH = 50;
export const MAX_PROFILE_LINK_URL_LENGTH = 500;

export const PROFILE_LINK_PRESETS = [
  "GitHub",
  "LinkedIn",
  "Portfolio",
  "Facebook",
  "LeetCode",
  "Codeforces",
  "X / Twitter",
  "YouTube",
  "Blog",
] as const;

export interface ProfileLinkRow {
  id: string;
  platform: string;
  url: string;
}

export interface ProfileReadinessOptions {
  fallbackName?: string | null;
  verifiedSkillsCount?: number;
  hasGithubConnected?: boolean;
  cvUrl?: string | null;
  cvStatus?: CVStatusResponse["status"] | null;
}

export interface ProfileReadinessResult {
  percentage: number;
  hasCv: boolean;
  missingItems: string[];
  detail: string;
}

export interface ProfileCvDisplayInfo {
  fileName: string;
  format: "PDF" | "DOCX" | "DOC" | null;
  isLegacyExtensionless: boolean;
}

const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F]/;
const WHITESPACE_RE = /\s/;
const FORBIDDEN_LINK_KEYS = new Set(["__proto__", "constructor", "prototype"]);

const KNOWN_PLATFORM_LABELS: Record<string, string> = {
  github: "GitHub",
  linkedin: "LinkedIn",
  portfolio: "Portfolio",
  facebook: "Facebook",
  leetcode: "LeetCode",
  codeforces: "Codeforces",
  x: "X / Twitter",
  twitter: "X / Twitter",
  "x / twitter": "X / Twitter",
  "x/twitter": "X / Twitter",
  youtube: "YouTube",
  blog: "Blog",
  website: "Website",
};

function isValidNormalizedHttpUrl(value: string): boolean {
  if (!value || CONTROL_CHARS_RE.test(value) || WHITESPACE_RE.test(value)) {
    return false;
  }

  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return false;
    }
    const hostname = parsed.hostname.toLowerCase();
    return Boolean(
      hostname && (hostname === "localhost" || hostname.includes(".")),
    );
  } catch {
    return false;
  }
}

export function formatKnownPlatformName(rawKey: string): string {
  const cleaned = rawKey.trim().replace(/\s+/g, " ");
  if (!cleaned) return "";
  return KNOWN_PLATFORM_LABELS[cleaned.toLowerCase()] ?? cleaned;
}

export function linksRecordToRows(links: unknown): ProfileLinkRow[] {
  if (!links || typeof links !== "object" || Array.isArray(links)) {
    return [];
  }

  const rows: ProfileLinkRow[] = [];
  for (const [rawKey, rawValue] of Object.entries(
    links as Record<string, unknown>,
  )) {
    if (typeof rawValue !== "string") continue;
    const platform = formatKnownPlatformName(rawKey);
    const url = rawValue.trim();
    if (!platform || !url) continue;
    rows.push({
      id: `link-${rows.length}`,
      platform,
      url,
    });
  }

  return rows;
}

export function validateAndBuildProfileLinks(
  rows: ReadonlyArray<{ platform: string; url: string }>,
): { links: Record<string, string>; error: string | null } {
  const nonEmptyRows = rows
    .map((row) => ({
      platform: row.platform.trim().replace(/\s+/g, " "),
      url: row.url.trim(),
    }))
    .filter((row) => row.platform.length > 0 || row.url.length > 0);

  if (nonEmptyRows.length > MAX_PROFILE_LINKS) {
    return {
      links: {},
      error: `You can add at most ${MAX_PROFILE_LINKS} portfolio links.`,
    };
  }

  const links: Record<string, string> = {};
  const seenPlatforms = new Set<string>();

  for (let idx = 0; idx < nonEmptyRows.length; idx += 1) {
    const row = nonEmptyRows[idx];
    const rowLabel = `Link #${idx + 1}`;

    if (!row.platform) {
      return {
        links: {},
        error: `${rowLabel} needs a platform name.`,
      };
    }

    if (row.platform.length > MAX_PLATFORM_NAME_LENGTH) {
      return {
        links: {},
        error: `Platform name "${row.platform}" cannot exceed ${MAX_PLATFORM_NAME_LENGTH} characters.`,
      };
    }

    if (CONTROL_CHARS_RE.test(row.platform)) {
      return {
        links: {},
        error: `Platform name "${row.platform}" contains invalid characters.`,
      };
    }

    const platformKeyLower = row.platform.toLowerCase();
    if (FORBIDDEN_LINK_KEYS.has(platformKeyLower)) {
      return {
        links: {},
        error: `Platform name "${row.platform}" is not allowed.`,
      };
    }

    if (seenPlatforms.has(platformKeyLower)) {
      return {
        links: {},
        error: `Duplicate platform "${row.platform}". Each platform can only be added once.`,
      };
    }

    if (!row.url) {
      return {
        links: {},
        error: `Enter a URL for "${row.platform}".`,
      };
    }

    if (row.url.length > MAX_PROFILE_LINK_URL_LENGTH) {
      return {
        links: {},
        error: `URL for "${row.platform}" cannot exceed ${MAX_PROFILE_LINK_URL_LENGTH} characters.`,
      };
    }

    const normalizedUrl = normalizeHttpUrl(row.url);
    if (!isValidNormalizedHttpUrl(normalizedUrl)) {
      return {
        links: {},
        error: `Enter a valid http:// or https:// URL for "${row.platform}".`,
      };
    }

    seenPlatforms.add(platformKeyLower);
    links[row.platform] = normalizedUrl;
  }

  return { links, error: null };
}

function formatMissingItemsSummary(items: string[]): string {
  if (items.length === 0) return "";
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} & ${items[1]}`;
  return `${items[0]}, ${items[1]} +${items.length - 2} more`;
}

function hasValidEducation(education: unknown): boolean {
  if (!Array.isArray(education)) return false;
  return education.some((entry) => {
    if (!entry || typeof entry !== "object") return false;
    const institution = (entry as EducationItem).institution;
    return typeof institution === "string" && institution.trim().length > 0;
  });
}

function hasValidProfileLink(links: unknown): boolean {
  if (!links || typeof links !== "object" || Array.isArray(links)) {
    return false;
  }
  return Object.entries(links as Record<string, unknown>).some(
    ([rawKey, rawValue]) => {
      if (!rawKey.trim() || typeof rawValue !== "string") return false;
      return isValidNormalizedHttpUrl(rawValue.trim());
    },
  );
}

export function computeCandidateProfileReadiness(
  profile: Partial<CandidateProfileResponse> | null | undefined,
  options: ProfileReadinessOptions = {},
): ProfileReadinessResult {
  const effectiveName = (profile?.name || options.fallbackName || "").trim();
  const hasName = effectiveName.length >= 2;
  const hasHeadline = (profile?.headline || "").trim().length > 0;
  const hasEducation = hasValidEducation(profile?.education);
  const hasLinks = hasValidProfileLink(profile?.links);
  const verifiedSkillsCount = Math.max(
    Array.isArray(profile?.verifiedSkills) ? profile.verifiedSkills.length : 0,
    typeof options.verifiedSkillsCount === "number"
      ? options.verifiedSkillsCount
      : 0,
  );
  const hasVerifiedSkills = verifiedSkillsCount > 0;
  const hasGithubConnected = options.hasGithubConnected === true;
  const effectiveCvUrl = (profile?.cvUrl || options.cvUrl || "").trim();
  const hasCv = effectiveCvUrl.length > 0;

  let percentage = 0;
  const missingItems: string[] = [];

  if (hasName) {
    percentage += 10;
  } else {
    missingItems.push("full name");
  }

  if (hasHeadline) {
    percentage += 10;
  } else {
    missingItems.push("headline");
  }

  if (hasEducation) {
    percentage += 20;
  } else {
    missingItems.push("education");
  }

  if (hasLinks) {
    percentage += 15;
  } else {
    missingItems.push("portfolio links");
  }

  if (hasVerifiedSkills) {
    percentage += 20;
  } else if (hasGithubConnected) {
    percentage += 10;
    missingItems.push("verified skills");
  } else {
    missingItems.push("GitHub / skills");
  }

  if (hasCv) {
    percentage += 25;
  } else {
    missingItems.push("CV");
  }

  const missingSummary = formatMissingItemsSummary(missingItems);
  let detail: string;

  if (hasCv) {
    if (
      options.cvStatus === "PENDING" ||
      options.cvStatus === "PROCESSING"
    ) {
      detail =
        percentage < 100
          ? `CV parsing in progress · Add ${missingSummary}`
          : "CV parsing in progress";
    } else if (options.cvStatus === "FAILED") {
      detail = "CV parse failed · Re-upload CV";
    } else if (options.cvStatus === "COMPLETED") {
      detail =
        percentage === 100
          ? "CV verified · Profile complete"
          : `CV verified · Add ${missingSummary}`;
    } else {
      detail =
        percentage === 100
          ? "Active CV · Profile complete"
          : `Active CV · Add ${missingSummary}`;
    }
  } else if (percentage === 0) {
    detail = "Incomplete";
  } else {
    detail = `Add ${missingSummary}`;
  }

  return {
    percentage: Math.max(0, Math.min(100, percentage)),
    hasCv,
    missingItems,
    detail,
  };
}

function safeDecodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

export function parseProfileCvDisplay(
  cvUrl: string | null | undefined,
  fallbackName?: string | null,
): ProfileCvDisplayInfo {
  const trimmedUrl = (cvUrl || "").trim();
  const cleanFallbackBase = (fallbackName || "")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, 60);
  const fallbackLabel = cleanFallbackBase
    ? `${cleanFallbackBase} — CV`
    : "Active Profile CV";

  if (!trimmedUrl) {
    return {
      fileName: fallbackLabel,
      format: null,
      isLegacyExtensionless: false,
    };
  }

  let lastSegment = "";
  try {
    const parsed = new URL(trimmedUrl);
    const parts = parsed.pathname.split("/").filter(Boolean);
    lastSegment = safeDecodeSegment(parts[parts.length - 1] ?? "");
  } catch {
    const withoutQuery = trimmedUrl.split(/[?#]/)[0] ?? "";
    const parts = withoutQuery.split("/").filter(Boolean);
    lastSegment = safeDecodeSegment(parts[parts.length - 1] ?? "");
  }

  const extMatch = lastSegment.match(/^(.+)\.(pdf|docx|doc)$/i);
  if (extMatch?.[1] && extMatch[2]) {
    const extLower = extMatch[2].toLowerCase();
    const format: ProfileCvDisplayInfo["format"] =
      extLower === "docx" ? "DOCX" : extLower === "doc" ? "DOC" : "PDF";
    const cleanedBase = extMatch[1]
      .replace(/_[0-9a-f]{8}$/i, "")
      .replace(/^[_-]+|[_-]+$/g, "")
      .trim();

    if (cleanedBase) {
      return {
        fileName: `${cleanedBase}.${extLower}`,
        format,
        isLegacyExtensionless: false,
      };
    }

    return {
      fileName: `${fallbackLabel}.${extLower}`,
      format,
      isLegacyExtensionless: false,
    };
  }

  return {
    fileName: fallbackLabel,
    format: null,
    isLegacyExtensionless: true,
  };
}
