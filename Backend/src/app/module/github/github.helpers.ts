const OWNER_RE = /^[a-z\d](?:[a-z\d-]{0,38})$/i;
const REPO_RE = /^[\w.-]{1,100}$/;

export interface IParsedRepoUrl {
  owner: string;
  repo: string;
  /** Canonical, lower-case `https://github.com/<owner>/<repo>`; used as the unique key. */
  url: string;
}

/** Accepts only public-looking github.com repo URLs; returns null for anything else. */
export const parseRepoUrl = (input: string): IParsedRepoUrl | null => {
  let parsed: URL;
  try {
    parsed = new URL(input.trim());
  } catch {
    return null;
  }

  if (parsed.protocol !== "https:") return null;
  if (parsed.hostname !== "github.com" && parsed.hostname !== "www.github.com") return null;

  const segments = parsed.pathname.split("/").filter(Boolean);
  if (segments.length !== 2) return null;

  const owner = segments[0]!;
  const repo = segments[1]!.replace(/\.git$/i, "");
  if (!OWNER_RE.test(owner) || !REPO_RE.test(repo) || repo === "." || repo === "..") return null;

  return {
    owner: owner.toLowerCase(),
    repo: repo.toLowerCase(),
    url: `https://github.com/${owner}/${repo}`.toLowerCase(),
  };
};

export const normalizeRepoUrl = (input: string): string | null => parseRepoUrl(input)?.url ?? null;

export const extractGithubUsername = (githubUrlOrHandle?: string): string | null => {
  if (!githubUrlOrHandle) return null;
  const trimmed = githubUrlOrHandle.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    const parts = trimmed.split("/").filter(Boolean);
    return parts[parts.length - 1] || null;
  }
  return trimmed;
};

export const MONTHLY_SYNC_LIMIT = 3;
export const PREMIUM_MONTHLY_SYNC_LIMIT = 20;

export const getMonthlySyncLimit = (tier?: string | null): number =>
  tier === "PREMIUM" || tier === "PRO" || tier === "TEAM"
    ? PREMIUM_MONTHLY_SYNC_LIMIT
    : MONTHLY_SYNC_LIMIT;

export const MAX_GITHUB_PAGES = 5;

/** Parses GitHub's `Link` header and returns the `rel="next"` URL if it targets api.github.com. */
export const parseNextLinkHeader = (linkHeader: string | null): string | null => {
  if (!linkHeader) return null;
  for (const part of linkHeader.split(",")) {
    const match = part.match(/<([^>]+)>\s*;\s*rel="next"/i);
    if (!match?.[1]) continue;
    try {
      const url = new URL(match[1]);
      if (url.protocol === "https:" && url.hostname === "api.github.com") {
        return url.toString();
      }
    } catch {
      return null;
    }
  }
  return null;
};

/**
 * Applies the monthly reset rule without writing anything:
 * an expired (or never-set) window means the counter is effectively 0.
 */
export const computeQuotaWindow = (
  count: number,
  resetAt: Date | null,
  now: Date,
  nextResetDate: Date,
) => {
  const expired = !resetAt || now >= resetAt;
  return {
    expired,
    used: expired ? 0 : count,
    resetAt: expired ? nextResetDate : resetAt,
  };
};

/**
 * Calculates current Dhaka date and the next month's 1st 00:00:00 (UTC Date object).
 * Asia/Dhaka is UTC+6.
 */
export const getDhakaMonthDetails = (referenceDate = new Date()) => {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Dhaka",
    year: "numeric",
    month: "numeric",
    day: "numeric",
  });
  const parts = formatter.formatToParts(referenceDate);
  const year = Number(parts.find((p) => p.type === "year")?.value);
  const month = Number(parts.find((p) => p.type === "month")?.value);

  const nextMonth = month === 12 ? 1 : month + 1;
  const nextYear = month === 12 ? year + 1 : year;

  const nextResetDate = new Date(
    Date.UTC(nextYear, nextMonth - 1, 1, -6, 0, 0, 0),
  );

  return {
    dhakaYear: year,
    dhakaMonth: month,
    nextResetDate,
  };
};