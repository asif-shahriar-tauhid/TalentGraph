import type { Prisma } from "../../../generated/prisma/client";
import httpStatus from "http-status";
import { prisma } from "../../lib/prisma";
import { TokenDecryptionError, decryptToken } from "../../lib/tokenCrypto";
import { AppError } from "../../utils/AppError";
import {
  MAX_SELECTED_REPOS,
  STUCK_SYNC_TIMEOUT_MS,
} from "./github.evidence";
import {
  MAX_GITHUB_PAGES,
  computeQuotaWindow,
  extractGithubUsername,
  getDhakaMonthDetails,
  getMonthlySyncLimit,
  parseNextLinkHeader,
  parseRepoUrl,
} from "./github.helpers";
import { githubIdentityVerifier } from "./github.identity";
import type {
  IGitHubRepoResponse,
  ISelectRepositoriesPayload,
  ISyncStatusResponse,
} from "./github.interface";
import { enqueueGithubSyncJob } from "./github.worker";

export { getDhakaMonthDetails };

const GITHUB_HEADERS = {
  "User-Agent": "TalentGraph-Backend",
  Accept: "application/vnd.github+json",
};

const githubFetch = (url: string, token?: string | null) => {
  let plainToken: string | null;
  try {
    plainToken = decryptToken(token);
  } catch (err) {
    if (err instanceof TokenDecryptionError) {
      throw new AppError(
        httpStatus.BAD_GATEWAY,
        "GITHUB_REAUTH_REQUIRED: Your stored GitHub token could not be decrypted. Please reconnect your GitHub account.",
      );
    }
    throw err;
  }
  return fetch(url, {
    headers: {
      ...GITHUB_HEADERS,
      ...(plainToken ? { Authorization: `Bearer ${plainToken}` } : {}),
    },
    signal: AbortSignal.timeout(8000),
  });
};

/** Facts come from GitHub, never from the client. */
const fetchRepoFacts = async (owner: string, repo: string, token: string | null) => {
  let repoRes: Response;
  try {
    repoRes = await githubFetch(`https://api.github.com/repos/${owner}/${repo}`, token);
  } catch (err) {
    if (err instanceof AppError) throw err;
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

  if (data.private === true) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "Only public repositories can be selected for skill verification.",
    );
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

const hasAuthoredCommitInRepo = async (
  owner: string,
  repo: string,
  login: string,
  token: string | null,
): Promise<boolean> => {
  let res: Response;
  try {
    res = await githubFetch(
      `https://api.github.com/repos/${owner}/${repo}/commits?author=${encodeURIComponent(login)}&per_page=1`,
      token,
    );
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError(
      httpStatus.SERVICE_UNAVAILABLE,
      "Could not reach GitHub to verify commit authorship. Please retry shortly.",
    );
  }
  if (res.status === 404 || res.status === 409) {
    await res.body?.cancel().catch(() => {});
    return false;
  }
  if (!res.ok) {
    await res.body?.cancel().catch(() => {});
    throw new AppError(
      res.status === 429 ? httpStatus.TOO_MANY_REQUESTS : httpStatus.SERVICE_UNAVAILABLE,
      "GitHub temporarily failed while verifying commit authorship. Please retry shortly.",
    );
  }
  const data = (await res.json()) as unknown;
  return Array.isArray(data) && data.length > 0;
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
    private?: boolean;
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
      ? "https://api.github.com/user/repos?visibility=public&affiliation=owner,collaborator,organization_member&sort=updated&per_page=100"
      : `https://api.github.com/users/${encodeURIComponent(ghUsername!)}/repos?type=public&sort=updated&per_page=100`;

    for (let page = 0; page < MAX_GITHUB_PAGES && nextUrl; page += 1) {
      let response: Response;
      try {
        response = await githubFetch(nextUrl, token);
      } catch (err) {
        if (err instanceof AppError) throw err;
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
      remoteRepos.push(...pageRepos.filter((r) => r.private !== true));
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

  const existingAll = await prisma.gitHubRepo.findMany({
    where: { candidateId: profile.id },
  });
  const existingByUrl = new Map(existingAll.map((r) => [r.repoUrl.toLowerCase(), r]));

  // Fast pre-check before outbound GitHub calls so oversized requests cannot amplify API traffic.
  const projectedSelected = new Set(
    existingAll.filter((r) => r.isSelected).map((r) => r.repoUrl.toLowerCase()),
  );
  for (const item of items) {
    const key = item.repoUrl.toLowerCase();
    if (item.isSelected) {
      projectedSelected.add(key);
    } else {
      projectedSelected.delete(key);
    }
  }
  if (projectedSelected.size > MAX_SELECTED_REPOS) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      `You can select at most ${MAX_SELECTED_REPOS} repositories for GitHub verification.`,
    );
  }

  // Every selected repo (including already-stored rows) must pass live identity + ownership checks.
  const toSelect = items.filter((i) => i.isSelected);
  const factsByUrl = new Map<string, Awaited<ReturnType<typeof fetchRepoFacts>>>();

  if (toSelect.length > 0) {
    const identity = await githubIdentityVerifier.verify({
      userId: user.id,
      storedGithubId: user.githubId,
      encryptedToken: user.githubToken,
    });

    const verifiedFacts = await Promise.all(
      toSelect.map(async (item) => {
        const parsed = parseRepoUrl(item.repoUrl)!;
        const facts = await fetchRepoFacts(parsed.owner, parsed.repo, user.githubToken);
        if (facts.ownerLogin.toLowerCase() !== identity.login.toLowerCase()) {
          const hasAuthored = await hasAuthoredCommitInRepo(
            parsed.owner,
            parsed.repo,
            identity.login,
            user.githubToken,
          );
          if (!hasAuthored) {
            throw new AppError(
              httpStatus.FORBIDDEN,
              `No commits authored by your GitHub account (${identity.login}) were found in ${parsed.owner}/${parsed.repo}. You can select public repositories you own or have contributed commits to.`,
            );
          }
        }
        return [item.repoUrl, facts] as const;
      }),
    );
    for (const [repoUrl, facts] of verifiedFacts) {
      factsByUrl.set(repoUrl, facts);
    }
  }

  return prisma.$transaction(
    async (tx) => {
      // Lock candidate row so concurrent selections cannot bypass MAX_SELECTED_REPOS.
      await tx.$queryRaw`SELECT "id" FROM "CandidateProfile" WHERE "id" = ${profile.id} FOR UPDATE`;

      const results = [];
      for (const item of items) {
        const facts = factsByUrl.get(item.repoUrl);
        const existingRow = existingByUrl.get(item.repoUrl.toLowerCase());
        if (!item.isSelected && !existingRow) continue;

        results.push(
          await tx.gitHubRepo.upsert({
            where: {
              candidateId_repoUrl: {
                candidateId: profile.id,
                repoUrl: existingRow?.repoUrl ?? item.repoUrl,
              },
            },
            update: {
              isSelected: item.isSelected,
              ...(facts
                ? {
                    repoName: facts.repoName,
                    languages: facts.languages as Prisma.InputJsonValue,
                    stargazers: facts.stargazers,
                    lastCommitAt: facts.lastCommitAt,
                  }
                : {}),
            },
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
      const totalSelectedAfter = await tx.gitHubRepo.count({
        where: { candidateId: profile.id, isSelected: true },
      });
      if (totalSelectedAfter > MAX_SELECTED_REPOS) {
        throw new AppError(
          httpStatus.BAD_REQUEST,
          `You can select at most ${MAX_SELECTED_REPOS} repositories for GitHub verification.`,
        );
      }

      return results;
    },
    { timeout: 30_000 },
  );
};

const quotaDetails = (used: number, resetAt: Date | null, limit: number) => ({
  total: limit,
  used,
  remaining: Math.max(0, limit - used),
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
  let jobIdToEnqueue: string | null = null;

  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "CandidateProfile" WHERE "id" = ${profile.id} FOR UPDATE`;

    const locked = await tx.candidateProfile.findUniqueOrThrow({
      where: { id: profile.id },
      include: { githubRepos: true },
    });

    const now = new Date();
    const syncLimit = getMonthlySyncLimit(locked.subscriptionTier);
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
    if (selectedRepos.length > MAX_SELECTED_REPOS) {
      throw new AppError(
        httpStatus.BAD_REQUEST,
        `You can select at most ${MAX_SELECTED_REPOS} repositories to sync. Please deselect ${selectedRepos.length - MAX_SELECTED_REPOS} repository(ies) and try again.`,
      );
    }

    const staleCutoff = new Date(now.getTime() - STUCK_SYNC_TIMEOUT_MS);
    await tx.backgroundJob.updateMany({
      where: {
        type: "GITHUB_SYNC",
        correlationId: locked.id,
        status: "PROCESSING",
        OR: [
          { leaseExpiresAt: { lt: now } },
          { leaseExpiresAt: null, updatedAt: { lt: staleCutoff } },
        ],
      },
      data: {
        status: "FAILED",
        leaseOwner: null,
        attemptToken: null,
        leaseExpiresAt: null,
        heartbeatAt: null,
        errorSummary:
          "Sync timed out after 3 minutes and was automatically released. No monthly quota was deducted.",
      },
    });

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
        quota: `${window.used}/${syncLimit}`,
        quotaDetails: quotaDetails(window.used, window.resetAt, syncLimit),
      };
    }

    if (window.used >= syncLimit) {
      throw new AppError(
        httpStatus.TOO_MANY_REQUESTS,
        `Monthly GitHub repository sync quota exceeded (${syncLimit}/${syncLimit}). Limit resets on ${window.resetAt.toISOString()}.`,
      );
    }

    const backgroundJob = await tx.backgroundJob.create({
      data: {
        type: "GITHUB_SYNC",
        status: "PENDING",
        correlationId: locked.id,
        payload: {
          candidateId: locked.id,
          userId: user.id,
          selectedRepos: selectedRepos.map((r) => ({
            id: r.id,
            repoName: r.repoName,
            repoUrl: r.repoUrl,
          })),
          progress: {
            stage: "Queued",
            totalRepos: selectedRepos.length,
            completedRepos: 0,
            cachedRepos: 0,
            currentRepo: null,
            warnings: [],
          },
        },
      },
    });

    jobIdToEnqueue = backgroundJob.id;

    return {
      message: "GitHub repository sync initiated successfully.",
      jobId: backgroundJob.id,
      status: backgroundJob.status,
      quota: `${window.used}/${syncLimit}`,
      quotaDetails: quotaDetails(window.used, window.resetAt, syncLimit),
    };
  });

  if (jobIdToEnqueue) {
    enqueueGithubSyncJob(jobIdToEnqueue);
  }

  return result;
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
  const syncLimit = getMonthlySyncLimit(profile.subscriptionTier);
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

  const rawPayload =
    latestJob?.payload &&
    typeof latestJob.payload === "object" &&
    !Array.isArray(latestJob.payload)
      ? (latestJob.payload as Record<string, unknown>)
      : null;

  const progress =
    rawPayload?.progress &&
    typeof rawPayload.progress === "object" &&
    !Array.isArray(rawPayload.progress)
      ? (rawPayload.progress as Record<string, unknown>)
      : null;

  const summary =
    rawPayload?.summary &&
    typeof rawPayload.summary === "object" &&
    !Array.isArray(rawPayload.summary)
      ? (rawPayload.summary as Record<string, unknown>)
      : null;

  return {
    quota: `${window.used}/${syncLimit}`,
    quotaDetails: quotaDetails(window.used, window.resetAt, syncLimit),
    nextMonthlyResetAt: window.resetAt,
    activeJob: latestJob
      ? {
          jobId: latestJob.id,
          type: latestJob.type,
          status: latestJob.status,
          errorSummary: latestJob.errorSummary,
          progress,
          summary,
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
