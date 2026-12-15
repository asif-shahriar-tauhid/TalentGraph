import type { Prisma } from "../../../generated/prisma/client";
import httpStatus from "http-status";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../utils/AppError";
import {
  MAX_GITHUB_PAGES,
  MONTHLY_SYNC_LIMIT,
  computeQuotaWindow,
  extractGithubUsername,
  parseNextLinkHeader,
  parseRepoUrl,
} from "./github.helpers";
import type {
  IGitHubRepoResponse,
  ISelectRepositoriesPayload,
  ISyncStatusResponse,
} from "./github.interface";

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

  // 1st of next month in Dhaka at 00:00:00 local time (which is -6h in UTC)
  const nextResetDate = new Date(
    Date.UTC(nextYear, nextMonth - 1, 1, -6, 0, 0, 0),
  );

  return {
    dhakaYear: year,
    dhakaMonth: month,
    nextResetDate,
  };
};

const GITHUB_HEADERS = {
  "User-Agent": "TalentGraph-Backend",
  Accept: "application/vnd.github+json",
};

const githubFetch = (url: string, token?: string | null) =>
  fetch(url, {
    headers: { ...GITHUB_HEADERS, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    signal: AbortSignal.timeout(8000),
  });

/** The candidate's own GitHub login: from their connected token if any, else their profile link. */
const resolveGithubLogin = async (
  token: string | null,
  links: unknown,
): Promise<string | null> => {
  if (token) {
    try {
      const res = await githubFetch("https://api.github.com/user", token);
      if (res.ok) {
        const body = (await res.json()) as { login?: string };
        if (body.login) return body.login;
      }
    } catch {
      // fall through to the profile link
    }
  }
  if (links && typeof links === "object" && !Array.isArray(links)) {
    const gh = (links as Record<string, unknown>).github;
    if (typeof gh === "string") return extractGithubUsername(gh);
  }
  return null;
};

/** Facts come from GitHub, never from the client. */
const fetchRepoFacts = async (owner: string, repo: string, token: string | null) => {
  let repoRes: Response;
  try {
    repoRes = await githubFetch(`https://api.github.com/repos/${owner}/${repo}`, token);
  } catch {
    throw new AppError(httpStatus.BAD_GATEWAY, "Could not reach GitHub. Please try again shortly.");
  }

  if (repoRes.status === 404) {
    throw new AppError(httpStatus.NOT_FOUND, `Repository ${owner}/${repo} was not found or is not public.`);
  }
  if (!repoRes.ok) {
    throw new AppError(httpStatus.BAD_GATEWAY, "GitHub rejected the repository lookup. Please try again shortly.");
  }

  const data = (await repoRes.json()) as {
    name: string;
    private: boolean;
    stargazers_count: number;
    pushed_at?: string;
    updated_at: string;
    owner: { login: string };
  };

  if (data.private) {
    throw new AppError(httpStatus.BAD_REQUEST, "Only public repositories can be used as evidence.");
  }

  let languages: Record<string, number> = {};
  try {
    const langRes = await githubFetch(`https://api.github.com/repos/${owner}/${repo}/languages`, token);
    if (langRes.ok) languages = (await langRes.json()) as Record<string, number>;
  } catch {
    // languages are optional; the sync worker will fill them in
  }

  return {
    repoName: data.name,
    ownerLogin: data.owner.login,
    stargazers: data.stargazers_count,
    languages,
    lastCommitAt: new Date(data.pushed_at ?? data.updated_at),
  };
};

const getPublicRepositories = async (
  userId: string,
): Promise<IGitHubRepoResponse[]> => {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      candidateProfile: {
        include: {
          githubRepos: true,
        },
      },
    },
  });

  if (!user || user.isDeleted) {
    throw new AppError(httpStatus.NOT_FOUND, "Candidate not found.");
  }

  let profile = user.candidateProfile;
  if (!profile) {
    profile = await prisma.candidateProfile.create({
      data: { userId: user.id, name: user.name },
      include: { githubRepos: true },
    });
  }

  const savedRepos = profile.githubRepos;
  const savedRepoMap = new Map(
    savedRepos.map((r) => [r.repoUrl.toLowerCase(), r]),
  );

  let ghUsername: string | null = null;
  if (profile.links && typeof profile.links === "object") {
    const links = profile.links as Record<string, unknown>;
    if (typeof links.github === "string") {
      ghUsername = extractGithubUsername(links.github);
    }
  }

  const token = user.githubToken || null;
  type RemoteGithubRepo = {
    name: string;
    html_url: string;
    description?: string;
    language?: string;
    stargazers_count: number;
    updated_at: string;
    pushed_at?: string;
  };
  const remoteRepos: RemoteGithubRepo[] = [];
  let fetchedFromGithub = false;

  if (token || ghUsername) {
    let nextUrl: string | null = token
      ? "https://api.github.com/user/repos?type=public&sort=updated&per_page=100"
      : `https://api.github.com/users/${encodeURIComponent(ghUsername!)}/repos?type=public&sort=updated&per_page=100`;

    for (let page = 0; page < MAX_GITHUB_PAGES && nextUrl; page += 1) {
      let response: Response;
      try {
        response = await githubFetch(nextUrl, token);
      } catch (err) {
        console.warn("[github] Network error fetching public repositories:", err);
        if (remoteRepos.length > 0 || savedRepos.length > 0) break;
        throw new AppError(
          httpStatus.BAD_GATEWAY,
          "Could not reach GitHub to fetch repositories. Please try again shortly.",
        );
      }

      if (response.status === 401 && token) {
        await prisma.user.update({
          where: { id: user.id },
          data: { githubToken: null },
        });
        console.warn(`[github] Cleared revoked GitHub token for user ${user.id}`);
        throw new AppError(
          httpStatus.BAD_GATEWAY,
          "Your GitHub connection has expired or been revoked. Please reconnect your GitHub account.",
        );
      }

      if (response.status === 404 && !token) {
        if (savedRepos.length > 0) break;
        throw new AppError(
          httpStatus.NOT_FOUND,
          `GitHub user "${ghUsername}" was not found.`,
        );
      }

      if (!response.ok) {
        const isRateLimited =
          response.status === 429 ||
          (response.status === 403 &&
            response.headers.get("x-ratelimit-remaining") === "0");
        console.warn(
          `[github] GitHub API error (${response.status}) fetching public repositories for user ${user.id}`,
        );
        if (remoteRepos.length > 0 || savedRepos.length > 0) break;
        throw new AppError(
          isRateLimited ? httpStatus.TOO_MANY_REQUESTS : httpStatus.BAD_GATEWAY,
          isRateLimited
            ? "GitHub API rate limit exceeded. Please try again later or connect your GitHub account."
            : "GitHub rejected the repository listing request. Please try again shortly.",
        );
      }

      const pageRepos = (await response.json()) as RemoteGithubRepo[];
      remoteRepos.push(...pageRepos);
      fetchedFromGithub = true;
      nextUrl = parseNextLinkHeader(response.headers.get("link"));
    }
  }

  if (fetchedFromGithub) {
    return remoteRepos.map((remote) => {
      const saved = savedRepoMap.get(remote.html_url.toLowerCase());
      return {
        id: saved?.id,
        repoName: remote.name,
        repoUrl: remote.html_url,
        isSelected: saved?.isSelected ?? false,
        stargazers: remote.stargazers_count,
        languages:
          saved?.languages ??
          (remote.language ? { [remote.language]: 1 } : {}),
        dependencies: saved?.dependencies ?? {},
        lastCommitAt:
          saved?.lastCommitAt ??
          (remote.pushed_at
            ? new Date(remote.pushed_at)
            : new Date(remote.updated_at)),
        lastSyncCommitSha: saved?.lastSyncCommitSha ?? null,
      };
    });
  }

  return savedRepos.map((saved) => ({
    id: saved.id,
    repoName: saved.repoName,
    repoUrl: saved.repoUrl,
    isSelected: saved.isSelected,
    stargazers: saved.stargazers,
    languages: saved.languages,
    dependencies: saved.dependencies,
    lastCommitAt: saved.lastCommitAt,
    lastSyncCommitSha: saved.lastSyncCommitSha,
  }));
};

const selectRepositories = async (
  userId: string,
  payload: ISelectRepositoriesPayload,
) => {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { candidateProfile: true },
  });

  if (!user || user.isDeleted) {
    throw new AppError(httpStatus.NOT_FOUND, "Candidate not found.");
  }

  const profile =
    user.candidateProfile ??
    (await prisma.candidateProfile.upsert({
      where: { userId: user.id },
      update: {},
      create: { userId: user.id, name: user.name },
    }));

  // Last entry per URL wins (URLs are already canonical lower-case from validation).
  const byUrl = new Map(payload.repositories.map((r) => [r.repoUrl, r]));
  const items = [...byUrl.values()];

  const existing = await prisma.gitHubRepo.findMany({
    where: { candidateId: profile.id, repoUrl: { in: items.map((i) => i.repoUrl) } },
  });
  const existingByUrl = new Map(existing.map((r) => [r.repoUrl, r]));

  // Only brand-new selections need verification against GitHub.
  const toCreate = items.filter((i) => i.isSelected && !existingByUrl.has(i.repoUrl));
  const factsByUrl = new Map<string, Awaited<ReturnType<typeof fetchRepoFacts>>>();

  if (toCreate.length > 0) {
    const login = await resolveGithubLogin(user.githubToken, profile.links);
    if (!login) {
      throw new AppError(
        httpStatus.BAD_REQUEST,
        "Connect your GitHub account or add your GitHub profile link before selecting repositories.",
      );
    }

    for (const item of toCreate) {
      const parsed = parseRepoUrl(item.repoUrl)!;
      if (parsed.owner !== login.toLowerCase()) {
        throw new AppError(
          httpStatus.FORBIDDEN,
          `You can only select repositories owned by your GitHub account (${login}).`,
        );
      }
      const facts = await fetchRepoFacts(parsed.owner, parsed.repo, user.githubToken);
      if (facts.ownerLogin.toLowerCase() !== login.toLowerCase()) {
        throw new AppError(
          httpStatus.FORBIDDEN,
          `You can only select repositories owned by your GitHub account (${login}).`,
        );
      }
      factsByUrl.set(item.repoUrl, facts);
    }
  }

  return prisma.$transaction(async (tx) => {
    const results = [];
    for (const item of items) {
      const facts = factsByUrl.get(item.repoUrl);
      if (!item.isSelected && !existingByUrl.has(item.repoUrl)) continue;

      results.push(
        await tx.gitHubRepo.upsert({
          where: { candidateId_repoUrl: { candidateId: profile.id, repoUrl: item.repoUrl } },
          update: { isSelected: item.isSelected },
          create: {
            candidateId: profile.id,
            repoName: facts?.repoName ?? item.repoName,
            repoUrl: item.repoUrl,
            isSelected: item.isSelected,
            languages: (facts?.languages ?? {}) as Prisma.InputJsonValue,
            dependencies: {} as Prisma.InputJsonValue,
            stargazers: facts?.stargazers ?? 0,
            lastCommitAt: facts?.lastCommitAt ?? new Date(),
          },
        }),
      );
    }
    return results;
  });
};

const quotaDetails = (used: number, resetAt: Date | null) => ({
  total: MONTHLY_SYNC_LIMIT,
  used,
  remaining: Math.max(0, MONTHLY_SYNC_LIMIT - used),
  resetAt,
});

const syncRepositories = async (userId: string) => {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { candidateProfile: true },
  });

  if (!user || user.isDeleted) {
    throw new AppError(httpStatus.NOT_FOUND, "Candidate not found.");
  }

  const profile =
    user.candidateProfile ??
    (await prisma.candidateProfile.upsert({
      where: { userId: user.id },
      update: {},
      create: { userId: user.id, name: user.name },
    }));

  // Everything below runs under a row lock on the candidate: concurrent syncs queue up here,
  // so the 3/month quota and the "one active job" rule cannot be bypassed by racing requests.
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "CandidateProfile" WHERE "id" = ${profile.id} FOR UPDATE`;

    const locked = await tx.candidateProfile.findUniqueOrThrow({
      where: { id: profile.id },
      include: { githubRepos: true },
    });

    const now = new Date();
    const { nextResetDate } = getDhakaMonthDetails(now);
    const window = computeQuotaWindow(
      locked.githubSyncCount,
      locked.githubSyncResetAt,
      now,
      nextResetDate,
    );

    const selectedRepos = locked.githubRepos.filter((r) => r.isSelected);
    if (selectedRepos.length === 0) {
      throw new AppError(
        httpStatus.BAD_REQUEST,
        "No repositories selected. Please select at least one public repository before initiating sync.",
      );
    }

    // Idempotent retry: an in-flight job is returned as-is and consumes no quota.
    const existingActiveJob = await tx.backgroundJob.findFirst({
      where: {
        type: "GITHUB_SYNC",
        correlationId: locked.id,
        status: { in: ["PENDING", "PROCESSING"] },
      },
      orderBy: { createdAt: "desc" },
    });

    if (existingActiveJob) {
      return {
        message: "A repository sync job is already in progress.",
        jobId: existingActiveJob.id,
        status: existingActiveJob.status,
        quota: `${window.used}/${MONTHLY_SYNC_LIMIT}`,
        quotaDetails: quotaDetails(window.used, window.resetAt),
      };
    }

    if (window.used >= MONTHLY_SYNC_LIMIT) {
      throw new AppError(
        httpStatus.TOO_MANY_REQUESTS,
        `Monthly GitHub repository sync quota exceeded (${MONTHLY_SYNC_LIMIT}/${MONTHLY_SYNC_LIMIT}). Limit resets on ${window.resetAt.toISOString()}.`,
      );
    }

    const newSyncCount = window.used + 1;
    await tx.candidateProfile.update({
      where: { id: locked.id },
      data: { githubSyncCount: newSyncCount, githubSyncResetAt: window.resetAt },
    });

    // shortcut: BackgroundJob stored in DB without worker runner, upgrade when n8n/BullMQ consumer is hooked up
    const backgroundJob = await tx.backgroundJob.create({
      data: {
        type: "GITHUB_SYNC",
        status: "PENDING",
        correlationId: locked.id,
        payload: {
          candidateId: locked.id,
          userId: user.id,
          syncCount: newSyncCount,
          selectedRepos: selectedRepos.map((r) => ({
            id: r.id,
            repoName: r.repoName,
            repoUrl: r.repoUrl,
          })),
        },
      },
    });

    return {
      message: "GitHub repository sync initiated successfully.",
      jobId: backgroundJob.id,
      status: backgroundJob.status,
      quota: `${newSyncCount}/${MONTHLY_SYNC_LIMIT}`,
      quotaDetails: quotaDetails(newSyncCount, window.resetAt),
    };
  });
};

/** Read-only: a stale window is reported as 0 used; the next sync persists the reset under lock. */
const getSyncStatus = async (userId: string): Promise<ISyncStatusResponse> => {
  const profile = await prisma.candidateProfile.findUnique({
    where: { userId },
  });

  if (!profile) {
    throw new AppError(httpStatus.NOT_FOUND, "Candidate profile not found.");
  }

  const now = new Date();
  const { nextResetDate } = getDhakaMonthDetails(now);
  const window = computeQuotaWindow(
    profile.githubSyncCount,
    profile.githubSyncResetAt,
    now,
    nextResetDate,
  );

  const latestJob = await prisma.backgroundJob.findFirst({
    where: {
      type: "GITHUB_SYNC",
      correlationId: profile.id,
    },
    orderBy: { createdAt: "desc" },
  });

  return {
    quota: `${window.used}/${MONTHLY_SYNC_LIMIT}`,
    quotaDetails: quotaDetails(window.used, window.resetAt),
    nextMonthlyResetAt: window.resetAt,
    activeJob: latestJob
      ? {
          jobId: latestJob.id,
          type: latestJob.type,
          status: latestJob.status,
          errorSummary: latestJob.errorSummary,
          createdAt: latestJob.createdAt,
          updatedAt: latestJob.updatedAt,
        }
      : null,
  };
};

export const GithubService = {
  getDhakaMonthDetails,
  getPublicRepositories,
  selectRepositories,
  syncRepositories,
  getSyncStatus,
};
