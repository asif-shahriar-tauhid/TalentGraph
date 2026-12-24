import crypto from "node:crypto";
import os from "node:os";
import { Prisma } from "../../../generated/prisma/client";
import {
  LlmAdapter,
  LlmDeadlineExceededError,
  type LlmJsonCallOptions,
  type LlmJsonCallResult,
} from "../../lib/llmAdapter";
import { prisma } from "../../lib/prisma";
import { type Clock, systemClock } from "../../shared/clock";
import { computeDeterministicMatch } from "../application/application.helpers";
import {
  DIGEST_PIPELINE_VERSION,
  type ICanonicalSkillRecord,
  type IHunkEntry,
  type IRepoDigest,
  type IRepoGitMetricsInput,
  type IRepoHardFacts,
  MAX_SELECTED_REPOS,
  RUBRIC_VERSION,
  STUCK_SYNC_TIMEOUT_MS,
  aggregateCandidateSkillsFromDigests,
  buildRepoExtractionPrompts,
  collectCandidateTestFilePaths,
  detectCandidateSkills,
  extractAuthoredLanguages,
  extractHunksFromUnifiedPatch,
  extractRepoStackHints,
  formatBlameFileAsHunks,
  formatSoloFileAsHunks,
  isIgnoredRepoFile,
  repoExtractionResponseSchema,
  sampleSpreadCommits,
  scoreSoloFilePriority,
  selectDiverseFiles,
  selectManifestPaths,
  validateAndScoreRepoExtraction,
} from "./github.evidence";
import {
  computeQuotaWindow,
  getDhakaMonthDetails,
  getMonthlySyncLimit,
  parseRepoUrl,
} from "./github.helpers";
import {
  GithubIdentityError,
  GithubIdentityVerifier,
  githubIdentityVerifier,
} from "./github.identity";

const GITHUB_HEADERS = {
  "User-Agent": "TalentGraph-Backend",
  Accept: "application/vnd.github+json",
};

export interface GithubWorkerConfig {
  leaseDurationMs: number;
  heartbeatIntervalMs: number;
  pollIntervalMs: number;
  commitTransactionTimeoutMs: number;
  commitTransactionMaxWaitMs: number;
  githubFetchTimeoutMs: number;
  githubGraphqlTimeoutMs: number;
  githubMaxRetries: number;
  githubRetryBaseDelayMs: number;
  githubRetryJitterRatio: number;
  githubMaxRateLimitWaitMs: number;
  githubMaxResponseBytes: number;
  maxJobRetries: number;
  maxConcurrentJobs: number;
  maxSelectedRepos: number;
  maxSoloFiles: number;
  maxTeamCommits: number;
  maxTeamFiles: number;
  commitDetailConcurrency: number;
  graphqlBlameBatchSize: number;
  batchWriteChunkSize: number;
}

export const GITHUB_WORKER_CONFIG_DEFAULTS: Readonly<GithubWorkerConfig> = {
  leaseDurationMs: STUCK_SYNC_TIMEOUT_MS, // 3 minutes
  heartbeatIntervalMs: 30_000, // 30 seconds
  pollIntervalMs: 15_000, // 15 seconds
  commitTransactionTimeoutMs: 30_000, // 30 seconds explicit interactive tx timeout
  commitTransactionMaxWaitMs: 10_000, // 10 seconds lock/pool acquisition wait
  githubFetchTimeoutMs: 15_000,
  githubGraphqlTimeoutMs: 20_000,
  githubMaxRetries: 3,
  githubRetryBaseDelayMs: 500,
  githubRetryJitterRatio: 0.25,
  githubMaxRateLimitWaitMs: 30_000,
  githubMaxResponseBytes: 2 * 1024 * 1024, // 2 MiB
  maxJobRetries: 3,
  maxConcurrentJobs: 2,
  maxSelectedRepos: MAX_SELECTED_REPOS,
  maxSoloFiles: 10,
  maxTeamCommits: 18,
  maxTeamFiles: 10,
  commitDetailConcurrency: 5,
  graphqlBlameBatchSize: 5,
  batchWriteChunkSize: 20,
};

export interface LlmStructuredClient {
  generateStructuredJson: <T>(
    options: LlmJsonCallOptions<T>,
  ) => Promise<LlmJsonCallResult<T>>;
}

export interface GithubWorkerDependencies {
  clock?: Clock;
  workerId?: string;
  generateAttemptToken?: () => string;
  fetchFn?: typeof globalThis.fetch;
  sleepFn?: (ms: number) => Promise<void>;
  randomFn?: () => number;
  llmClient?: LlmStructuredClient;
  clearRevokedToken?: (userId: string) => Promise<void>;
  enableBackgroundHeartbeat?: boolean;
  config?: Partial<GithubWorkerConfig>;
  onPhaseTransition?: (
    phase: "claimed" | "fetched" | "analyzed" | "committing",
    context: { jobId: string; attemptToken: string; workerId: string },
  ) => Promise<void> | void;
}

const DEFAULT_WORKER_ID = `${os.hostname()}-${process.pid}-${crypto.randomUUID().slice(0, 8)}`;

const DIFF_SIGNAL_PATTERN =
  /(?:async |await |transaction|Promise|fetch\(|export |class |function |try \{|catch|throw |if \(|for \(|while \(|switch \(|reduce\(|crypto|SELECT |CREATE |=> \{)/;

const inFlightWorkerJobs = new Set<string>();
let pollTimer: NodeJS.Timeout | null = null;
let workerStarted = false;
let pollInFlight = false;
let wakeRequested = false;
let activeWorkerDeps: GithubWorkerDependencies = {};

export class GithubReauthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GithubReauthError";
  }
}

export class LeaseLostError extends Error {
  constructor(public readonly jobId: string) {
    super(`Lease lost for background job ${jobId}; aborting stale worker.`);
    this.name = "LeaseLostError";
  }
}

export class QuotaExceededError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "QuotaExceededError";
  }
}

export class GithubApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly retryable: boolean,
  ) {
    super(message);
    this.name = "GithubApiError";
  }
}

export class GithubRateLimitError extends GithubApiError {
  constructor(
    status: number,
    public readonly resetAt: Date | null,
    message: string,
  ) {
    super(status, message, true);
    this.name = "GithubRateLimitError";
  }
}

interface IGithubRepoApiResponse {
  name: string;
  private: boolean;
  fork: boolean;
  default_branch: string;
  stargazers_count: number;
  size?: number;
  pushed_at?: string | null;
  owner?: { login?: string; id?: number };
}

interface IGithubCommitListItem {
  sha: string;
  parents?: Array<{ sha: string }>;
  commit?: {
    message?: string;
    author?: { date?: string };
    committer?: { date?: string };
  };
}

interface IGithubCommitDetailResponse {
  sha: string;
  files?: Array<{
    filename: string;
    status: string;
    additions: number;
    deletions: number;
    patch?: string;
  }>;
}

interface IGithubTreeResponse {
  truncated?: boolean;
  tree?: Array<{
    path: string;
    type: string;
    size?: number;
  }>;
}

interface IGraphqlBlameRange {
  startingLine: number;
  endingLine: number;
  commit?: {
    author?: {
      user?: {
        login?: string | null;
        databaseId?: number | null;
      } | null;
    } | null;
  } | null;
}

interface IGraphqlFileBlameData {
  isBinary: boolean;
  content: string | null;
  ranges: IGraphqlBlameRange[];
}

interface ISelectedRepoRecord {
  id: string;
  repoName: string;
  repoUrl: string;
  lastSyncCommitSha: string | null;
  repoDigest: Prisma.JsonValue | null;
  digestRubricVersion: string | null;
}

interface IRepoMetadataSnapshot {
  repoId: string;
  repoName: string;
  headCommitSha: string | null;
  languages: Record<string, number>;
  dependencies: string[];
  stargazers: number;
  lastCommitAt: Date;
}

type FetchedRepoResult =
  | {
      kind: "cached";
      repoId: string;
      digest: IRepoDigest;
      cacheable: false;
    }
  | {
      kind: "empty_commits" | "no_code";
      repoId: string;
      repoMeta: IRepoMetadataSnapshot;
      digest: IRepoDigest;
      cacheable: boolean;
    }
  | {
      kind: "ready_for_llm";
      repoId: string;
      repoMeta: IRepoMetadataSnapshot;
      repoUrl: string;
      headCommitSha: string;
      isSoloRepo: boolean;
      warnings: string[];
      gitMetricsInput: IRepoGitMetricsInput;
      latestDate: Date | null;
      hunks: IHunkEntry[];
      repoFacts: IRepoHardFacts | undefined;
      cacheable: boolean;
    };

interface AnalyzedRepoResult {
  repoId: string;
  digest: IRepoDigest;
  fromCache: boolean;
  checkpoint:
    | {
        repoId: string;
        repoName: string;
        headCommitSha: string;
        digest: IRepoDigest;
        languages: Record<string, number>;
        dependencies: string[];
        stargazers: number;
        lastCommitAt: Date;
      }
    | null;
}

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

const defaultClearRevokedToken = async (userId: string): Promise<void> => {
  await prisma.user.update({
    where: { id: userId },
    data: { githubToken: null },
  });
};

const resolveWorkerConfig = (
  overrides?: Partial<GithubWorkerConfig>,
): GithubWorkerConfig => ({
  ...GITHUB_WORKER_CONFIG_DEFAULTS,
  ...overrides,
});

const chunkArray = <T>(items: T[], size: number): T[][] => {
  const safeSize = Math.max(1, Math.floor(size));
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += safeSize) {
    chunks.push(items.slice(i, i + safeSize));
  }
  return chunks;
};

const parseLastPageCount = (linkHeader: string | null): number | null => {
  if (!linkHeader) return null;
  const match = linkHeader.match(/<[^>]*[?&]page=(\d+)[^>]*>;\s*rel="last"/i);
  if (!match?.[1]) return null;
  const parsed = Number(match[1]);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
};

/**
 * Pure business rule: a lease is active while now <= leaseExpiresAt (age <= leaseDurationMs),
 * and expired strictly once now > leaseExpiresAt (age > leaseDurationMs).
 */
export const isLeaseExpired = (params: {
  leaseExpiresAt: Date | null;
  updatedAt: Date;
  now: Date;
  leaseDurationMs?: number;
}): boolean => {
  const durationMs = params.leaseDurationMs ?? STUCK_SYNC_TIMEOUT_MS;
  if (params.leaseExpiresAt) {
    return params.now.getTime() > params.leaseExpiresAt.getTime();
  }
  return params.now.getTime() - params.updatedAt.getTime() > durationMs;
};

/**
 * Pure business rule: preserve the highest verified score when non-GitHub evidence
 * (e.g., ASSESSMENT_RESULT or CV_PARSED) outranks the newly computed GitHub score.
 */
export const resolveOverallSkillScore = (
  githubScore: number,
  nonGithubEvidenceScores: number[],
): number => {
  const candidates = [githubScore, ...nonGithubEvidenceScores].filter((s) =>
    Number.isFinite(s),
  );
  if (candidates.length === 0) return 0;
  return Math.min(100, Math.max(0, Math.max(...candidates)));
};

/**
 * Pure business rule: interpret GitHub 403/429 rate-limit headers relative to an injected clock.
 */
export const parseGithubRateLimitWait = (params: {
  status: number;
  headers: Headers;
  bodyText: string;
  nowMs: number;
}): { isRateLimited: boolean; waitMs: number | null; resetAt: Date | null } => {
  const remaining = params.headers.get("x-ratelimit-remaining");
  const retryAfterRaw = params.headers.get("retry-after");
  const resetRaw = params.headers.get("x-ratelimit-reset");
  const bodySignalsRateLimit = /rate limit|secondary rate limit|abuse detection/i.test(
    params.bodyText,
  );

  const isRateLimited =
    params.status === 429 ||
    (params.status === 403 &&
      (remaining === "0" || Boolean(retryAfterRaw) || bodySignalsRateLimit));

  if (!isRateLimited) {
    return { isRateLimited: false, waitMs: null, resetAt: null };
  }

  if (retryAfterRaw) {
    const trimmed = retryAfterRaw.trim();
    const seconds = Number(trimmed);
    if (Number.isFinite(seconds) && seconds >= 0) {
      const waitMs = Math.ceil(seconds * 1_000);
      return {
        isRateLimited: true,
        waitMs,
        resetAt: new Date(params.nowMs + waitMs),
      };
    }
    const parsedDateMs = Date.parse(trimmed);
    if (!Number.isNaN(parsedDateMs)) {
      const waitMs = Math.max(0, parsedDateMs - params.nowMs);
      return {
        isRateLimited: true,
        waitMs,
        resetAt: new Date(parsedDateMs),
      };
    }
  }

  if (resetRaw) {
    const resetEpochSecs = Number(resetRaw.trim());
    if (Number.isFinite(resetEpochSecs) && resetEpochSecs > 0) {
      const resetMs = resetEpochSecs * 1_000;
      return {
        isRateLimited: true,
        waitMs: Math.max(0, resetMs - params.nowMs),
        resetAt: new Date(resetMs),
      };
    }
  }

  return { isRateLimited: true, waitMs: null, resetAt: null };
};

export const computeGithubRetryDelayMs = (
  baseDelayMs: number,
  attempt: number,
  jitterRatio: number,
  randomFn: () => number,
): number => {
  const expMs = baseDelayMs * 2 ** Math.max(0, attempt);
  const clampedRatio = Math.min(1, Math.max(0, jitterRatio));
  const sample = Math.min(1, Math.max(0, randomFn()));
  const offset = (sample * 2 - 1) * expMs * clampedRatio;
  return Math.max(0, Math.round(expMs + offset));
};

export const isRetryableWorkerError = (err: unknown): boolean => {
  if (
    err instanceof LeaseLostError ||
    err instanceof GithubReauthError ||
    err instanceof QuotaExceededError
  ) {
    return false;
  }
  if (err instanceof GithubIdentityError) return err.retryable;
  if (err instanceof GithubApiError) return err.retryable;
  if (err instanceof LlmDeadlineExceededError) return true;
  if (err instanceof Error) {
    const msg = err.message;
    if (
      msg.includes("Invalid repository URL") ||
      msg.includes("was not found on GitHub") ||
      msg.includes("Only public repositories can be verified") ||
      msg.includes("Canonical Skill catalog is empty") ||
      msg.includes("Candidate profile no longer exists") ||
      msg.includes("No selected public repositories")
    ) {
      return false;
    }
    if (
      err.name === "TimeoutError" ||
      err.name === "AbortError" ||
      /All configured LLM providers failed|ECONNRESET|ETIMEDOUT|fetch failed|HTTP 5\d\d|HTTP 429/i.test(
        msg,
      )
    ) {
      return true;
    }
  }
  return false;
};

const drainResponseBody = async (response: Response): Promise<void> => {
  try {
    if (response.body && !response.bodyUsed) {
      await response.body.cancel();
    }
  } catch {
    // Ignore stream cancellation cleanup errors.
  }
};

const readBoundedResponseText = async (
  response: Response,
  maxBytes: number,
  truncateOnLimit: boolean,
): Promise<string> => {
  const declaredLen = response.headers.get("content-length");
  if (!truncateOnLimit && declaredLen) {
    const numericLen = Number(declaredLen);
    if (Number.isFinite(numericLen) && numericLen > maxBytes) {
      await drainResponseBody(response);
      throw new GithubApiError(
        response.status,
        `GitHub response exceeded max size limit of ${maxBytes} bytes.`,
        false,
      );
    }
  }

  if (!response.body) {
    const text = await response.text().catch(() => "");
    if (!truncateOnLimit && Buffer.byteLength(text, "utf8") > maxBytes) {
      throw new GithubApiError(
        response.status,
        `GitHub response exceeded max size limit of ${maxBytes} bytes.`,
        false,
      );
    }
    return truncateOnLimit ? text.slice(0, maxBytes) : text;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;

      if (totalBytes + value.byteLength > maxBytes) {
        if (truncateOnLimit) {
          const remaining = Math.max(0, maxBytes - totalBytes);
          if (remaining > 0) {
            chunks.push(value.subarray(0, remaining));
            totalBytes += remaining;
          }
          await reader.cancel().catch(() => {});
          break;
        }
        await reader.cancel().catch(() => {});
        throw new GithubApiError(
          response.status,
          `GitHub response exceeded max size limit of ${maxBytes} bytes.`,
          false,
        );
      }

      chunks.push(value);
      totalBytes += value.byteLength;
    }
  } catch (err) {
    await reader.cancel().catch(() => {});
    throw err;
  } finally {
    reader.releaseLock();
  }

  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(combined);
};

interface GithubHttpResult {
  status: number;
  ok: boolean;
  headers: Headers;
  bodyText: string;
}

interface GithubHttpClientContext {
  userId: string;
  token: string | null;
  clock: Clock;
  fetchFn: typeof globalThis.fetch;
  sleepFn: (ms: number) => Promise<void>;
  randomFn: () => number;
  clearRevokedToken: (userId: string) => Promise<void>;
  config: GithubWorkerConfig;
}

/**
 * Bounded, resilient GitHub HTTP wrapper:
 * - Timeout + response size cap on every request
 * - Drains every failed response body
 * - Clears user.githubToken ONLY on 401
 * - Honors Retry-After / x-ratelimit-reset on 403/429 without clearing token
 * - Retries transient 5xx/network errors with exponential backoff + jitter
 */
const ghRequestWithResilience = async (
  ctx: GithubHttpClientContext,
  url: string,
  options: {
    method?: "GET" | "POST";
    body?: string;
    timeoutMs?: number;
    allowStatuses?: number[];
  } = {},
): Promise<GithubHttpResult> => {
  const method = options.method ?? "GET";
  const timeoutMs = options.timeoutMs ?? ctx.config.githubFetchTimeoutMs;
  const allowStatuses = new Set(options.allowStatuses ?? []);
  const maxRetries = Math.max(0, ctx.config.githubMaxRetries);

  let attempt = 0;
  while (true) {
    let response: Response;
    try {
      response = await ctx.fetchFn(url, {
        method,
        headers: {
          ...GITHUB_HEADERS,
          ...(ctx.token ? { Authorization: `Bearer ${ctx.token}` } : {}),
          ...(options.body ? { "Content-Type": "application/json" } : {}),
        },
        ...(options.body ? { body: options.body } : {}),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      if (attempt < maxRetries) {
        const delay = computeGithubRetryDelayMs(
          ctx.config.githubRetryBaseDelayMs,
          attempt,
          ctx.config.githubRetryJitterRatio,
          ctx.randomFn,
        );
        attempt += 1;
        await ctx.sleepFn(delay);
        continue;
      }
      throw new GithubApiError(
        503,
        `GitHub request failed (${err instanceof Error ? err.message : String(err)})`,
        true,
      );
    }

    if (response.status === 401) {
      await drainResponseBody(response);
      if (ctx.token) {
        await ctx.clearRevokedToken(ctx.userId).catch(() => {});
      }
      throw new GithubReauthError(
        "GITHUB_REAUTH_REQUIRED: GitHub authorization failed (HTTP 401). Please reconnect your GitHub account.",
      );
    }

    if (response.ok || allowStatuses.has(response.status)) {
      const bodyText = await readBoundedResponseText(
        response,
        ctx.config.githubMaxResponseBytes,
        false,
      );
      return {
        status: response.status,
        ok: response.ok,
        headers: response.headers,
        bodyText,
      };
    }

    // Always drain error bodies (bounded to 8 KiB) before inspecting or retrying.
    const errText = await readBoundedResponseText(response, 8 * 1024, true).catch(() => "");

    if (response.status === 403 || response.status === 429) {
      const rateLimit = parseGithubRateLimitWait({
        status: response.status,
        headers: response.headers,
        bodyText: errText,
        nowMs: ctx.clock.nowMs(),
      });

      if (rateLimit.isRateLimited) {
        const waitMs =
          rateLimit.waitMs ??
          computeGithubRetryDelayMs(
            ctx.config.githubRetryBaseDelayMs * 2,
            attempt,
            ctx.config.githubRetryJitterRatio,
            ctx.randomFn,
          );

        if (waitMs <= ctx.config.githubMaxRateLimitWaitMs && attempt < maxRetries) {
          // Small positive jitter on top of reset wait so workers do not thundering-herd.
          const jitterMs = Math.round(Math.min(1, Math.max(0, ctx.randomFn())) * 250);
          attempt += 1;
          await ctx.sleepFn(waitMs + jitterMs);
          continue;
        }

        throw new GithubRateLimitError(
          response.status,
          rateLimit.resetAt,
          `GitHub API rate limit exceeded (HTTP ${response.status})${rateLimit.resetAt ? `; resets at ${rateLimit.resetAt.toISOString()}` : ""}.`,
        );
      }

      // Non-rate-limit 403 (e.g. forbidden/private access): NEVER clear token.
      throw new GithubApiError(
        403,
        `GitHub returned HTTP 403 for ${url}: ${errText.slice(0, 200)}`,
        false,
      );
    }

    const isTransient =
      response.status === 500 ||
      response.status === 502 ||
      response.status === 503 ||
      response.status === 504;

    if (isTransient && attempt < maxRetries) {
      const delay = computeGithubRetryDelayMs(
        ctx.config.githubRetryBaseDelayMs,
        attempt,
        ctx.config.githubRetryJitterRatio,
        ctx.randomFn,
      );
      attempt += 1;
      await ctx.sleepFn(delay);
      continue;
    }

    throw new GithubApiError(
      response.status,
      `GitHub returned HTTP ${response.status}: ${errText.slice(0, 200)}`,
      isTransient,
    );
  }
};

const packHunkGroupsRoundRobin = (groups: IHunkEntry[][]): IHunkEntry[] => {
  const packed: IHunkEntry[] = [];
  const maxTiers = groups.reduce((max, group) => Math.max(max, group.length), 0);
  for (let tier = 0; tier < maxTiers; tier += 1) {
    for (const group of groups) {
      const hunk = group[tier];
      if (hunk) packed.push(hunk);
    }
  }
  return packed;
};

const scoreDiffHunkSignal = (hunk: IHunkEntry): number => {
  const authoredBlockLines = hunk.renderedBlock
    .split(/\r?\n/)
    .filter((line) => /^\d+ \[A\] /.test(line));
  let logicHits = 0;
  for (const line of authoredBlockLines) {
    if (DIFF_SIGNAL_PATTERN.test(line)) logicHits += 1;
  }
  return hunk.authoredLines.length + logicHits * 3;
};

const fetchGraphqlBlameBatch = async (params: {
  httpCtx: GithubHttpClientContext;
  owner: string;
  repo: string;
  headCommitSha: string;
  filePaths: string[];
}): Promise<{ data: Map<string, IGraphqlFileBlameData>; failed: boolean }> => {
  const result = new Map<string, IGraphqlFileBlameData>();
  if (params.filePaths.length === 0) return { data: result, failed: false };

  const batchPaths = params.filePaths.slice(0, params.httpCtx.config.graphqlBlameBatchSize);
  const varDecls = ["$owner: String!", "$name: String!", "$oid: GitObjectID!"];
  const variables: Record<string, string> = {
    owner: params.owner,
    name: params.repo,
    oid: params.headCommitSha,
  };
  const blobSelections: string[] = [];
  const blameSelections: string[] = [];

  batchPaths.forEach((filePath, idx) => {
    varDecls.push(`$expr${idx}: String!`, `$path${idx}: String!`);
    variables[`expr${idx}`] = `${params.headCommitSha}:${filePath}`;
    variables[`path${idx}`] = filePath;

    blobSelections.push(
      `blob_${idx}: object(expression: $expr${idx}) { ... on Blob { isBinary text } }`,
    );
    blameSelections.push(
      `blame_${idx}: blame(path: $path${idx}) { ranges { startingLine endingLine commit { author { user { login databaseId } } } } }`,
    );
  });

  const query = `
    query RepoBlameBatch(${varDecls.join(", ")}) {
      repository(owner: $owner, name: $name) {
        ${blobSelections.join("\n        ")}
        headCommit: object(oid: $oid) {
          ... on Commit {
            ${blameSelections.join("\n            ")}
          }
        }
      }
    }
  `;

  try {
    const res = await ghRequestWithResilience(
      params.httpCtx,
      "https://api.github.com/graphql",
      {
        method: "POST",
        body: JSON.stringify({ query, variables }),
        timeoutMs: params.httpCtx.config.githubGraphqlTimeoutMs,
      },
    );

    const payload = JSON.parse(res.bodyText) as {
      errors?: unknown[];
      data?: {
        repository?: Record<string, unknown> & {
          headCommit?: Record<string, unknown>;
        };
      };
    };

    const repoNode = payload.data?.repository;
    if (!repoNode) {
      return { data: result, failed: Array.isArray(payload.errors) && payload.errors.length > 0 };
    }
    const commitNode = repoNode.headCommit;

    for (let idx = 0; idx < batchPaths.length; idx += 1) {
      const filePath = batchPaths[idx]!;
      const blobNode = repoNode[`blob_${idx}`] as
        | { isBinary?: boolean; text?: string | null }
        | null
        | undefined;
      const blameNode = commitNode?.[`blame_${idx}`] as
        | { ranges?: IGraphqlBlameRange[] }
        | null
        | undefined;

      if (!blobNode || typeof blobNode.isBinary !== "boolean") continue;

      result.set(filePath, {
        isBinary: blobNode.isBinary,
        content: typeof blobNode.text === "string" ? blobNode.text : null,
        ranges: Array.isArray(blameNode?.ranges) ? blameNode.ranges : [],
      });
    }

    return {
      data: result,
      failed: Array.isArray(payload.errors) && payload.errors.length > 0,
    };
  } catch (err) {
    if (err instanceof GithubReauthError || err instanceof GithubRateLimitError) {
      throw err;
    }
    return { data: result, failed: true };
  }
};

const isValidRepoDigest = (value: unknown): value is IRepoDigest => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const v = value as Record<string, unknown>;
  return (
    v.rubricVersion === RUBRIC_VERSION &&
    typeof v.headCommitSha === "string" &&
    Array.isArray(v.skills)
  );
};

const extractDependenciesFromFile = (filePath: string, content: string): string[] => {
  const lower = filePath.toLowerCase();
  const deps: string[] = [];

  if (lower.endsWith("package.json")) {
    try {
      const parsed = JSON.parse(content) as {
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
      };
      deps.push(...Object.keys(parsed.dependencies ?? {}));
      deps.push(...Object.keys(parsed.devDependencies ?? {}));
    } catch {
      // ignore malformed package.json
    }
  } else if (lower.endsWith("requirements.txt")) {
    for (const line of content.split(/\r?\n/)) {
      const clean = line.trim().split(/[#=<>!~]/)[0]?.trim();
      if (clean) deps.push(clean);
    }
  } else if (lower.endsWith("pubspec.yaml")) {
    const depSection = content.match(/dependencies:\s*\n([\s\S]*?)(\n\S|$)/);
    if (depSection?.[1]) {
      for (const line of depSection[1].split(/\r?\n/)) {
        const m = line.match(/^\s{2}([a-zA-Z0-9_-]+):/);
        if (m?.[1] && m[1] !== "flutter" && m[1] !== "sdk") deps.push(m[1]);
      }
    }
  }

  return [...new Set(deps)].slice(0, 50);
};

const fetchFileContentAtRef = async (
  httpCtx: GithubHttpClientContext,
  owner: string,
  repo: string,
  filePath: string,
  ref: string,
): Promise<{ content: string | null; failed: boolean }> => {
  const encodedPath = filePath
    .split("/")
    .map((s) => encodeURIComponent(s))
    .join("/");

  try {
    const res = await ghRequestWithResilience(
      httpCtx,
      `https://api.github.com/repos/${owner}/${repo}/contents/${encodedPath}?ref=${encodeURIComponent(ref)}`,
      { allowStatuses: [404] },
    );
    if (res.status === 404) {
      return { content: null, failed: false };
    }

    const body = JSON.parse(res.bodyText) as {
      encoding?: string;
      content?: string;
      type?: string;
    };
    if (body.type !== "file" || !body.content) {
      return { content: null, failed: false };
    }

    if (body.encoding === "base64") {
      return {
        content: Buffer.from(body.content.replace(/\n/g, ""), "base64").toString("utf8"),
        failed: false,
      };
    }
    return { content: body.content, failed: false };
  } catch (err) {
    if (err instanceof GithubReauthError || err instanceof GithubRateLimitError) {
      throw err;
    }
    return { content: null, failed: true };
  }
};

export const resolveCandidateGithubIdentity = async (params: {
  userId: string;
  encryptedToken: string | null;
  storedGithubId: string | null;
  fetchFn?: typeof globalThis.fetch;
  clearRevokedToken?: (userId: string) => Promise<void>;
}): Promise<{ token: string; login: string; githubNumericId: string }> => {
  const verifier =
    params.fetchFn || params.clearRevokedToken
      ? new GithubIdentityVerifier({
          fetchImpl: params.fetchFn,
          onRevokedToken: params.clearRevokedToken,
        })
      : githubIdentityVerifier;

  try {
    return await verifier.verify({
      userId: params.userId,
      storedGithubId: params.storedGithubId,
      encryptedToken: params.encryptedToken,
    });
  } catch (err) {
    if (err instanceof GithubIdentityError && !err.retryable) {
      throw new GithubReauthError(err.message);
    }
    throw err;
  }
};

/**
 * Lease-guarded job heartbeat + progress updater.
 * Throws LeaseLostError immediately if the attemptToken no longer matches.
 */
const heartbeatAndUpdateProgress = async (params: {
  jobId: string;
  attemptToken: string;
  clock: Clock;
  leaseDurationMs: number;
  basePayload?: Record<string, unknown>;
  progress?: {
    stage: string;
    totalRepos: number;
    completedRepos: number;
    cachedRepos: number;
    currentRepo: string | null;
    warnings: string[];
  };
}): Promise<void> => {
  const now = params.clock.now();
  const data: Prisma.BackgroundJobUpdateManyMutationInput = {
    heartbeatAt: now,
    leaseExpiresAt: new Date(now.getTime() + params.leaseDurationMs),
    ...(params.progress && params.basePayload
      ? {
          payload: {
            ...params.basePayload,
            progress: params.progress,
          } as Prisma.InputJsonValue,
        }
      : {}),
  };

  const updated = await prisma.backgroundJob.updateMany({
    where: {
      id: params.jobId,
      status: "PROCESSING",
      attemptToken: params.attemptToken,
    },
    data,
  });

  if (updated.count === 0) {
    throw new LeaseLostError(params.jobId);
  }
};

/**
 * PHASE 1 (FETCH): Reads all GitHub evidence for a single repository.
 * Strictly read-only with respect to the database; zero LLM calls; zero transactions.
 */
const fetchSingleRepository = async (params: {
  repoRecord: ISelectedRepoRecord;
  httpCtx: GithubHttpClientContext;
  login: string;
  githubNumericId: string | null;
}): Promise<FetchedRepoResult> => {
  const { httpCtx } = params;
  const now = httpCtx.clock.now();
  const parsed = parseRepoUrl(params.repoRecord.repoUrl);
  if (!parsed) {
    throw new Error(`Invalid repository URL: ${params.repoRecord.repoUrl}`);
  }

  let hasFailedGithubResponse = false;

  const repoRes = await ghRequestWithResilience(
    httpCtx,
    `https://api.github.com/repos/${parsed.owner}/${parsed.repo}`,
    { allowStatuses: [404] },
  );
  if (repoRes.status === 404) {
    throw new Error(
      `Repository "${params.repoRecord.repoName}" was not found on GitHub (deleted, renamed, or made private).`,
    );
  }
  const repoData = JSON.parse(repoRes.bodyText) as IGithubRepoApiResponse;
  if (repoData.private) {
    throw new Error(
      `Repository "${params.repoRecord.repoName}" is private. Only public repositories can be verified.`,
    );
  }

  // Fetch default branch HEAD SHA for checkpoint comparison.
  // Empty GitHub repositories return 404 on /branches/{default_branch}.
  const encodedBranch = repoData.default_branch
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  const branchRes = await ghRequestWithResilience(
    httpCtx,
    `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/branches/${encodedBranch}`,
    { allowStatuses: [404] },
  );

  const branchData = branchRes.ok
    ? (JSON.parse(branchRes.bodyText) as { commit?: { sha?: string } })
    : {};
  const headCommitSha = branchData.commit?.sha ?? null;

  if (!headCommitSha) {
    const warnings = [`${params.repoRecord.repoName}: Repository has no commits on default branch.`];
    const emptyRepoDigest: IRepoDigest = {
      rubricVersion: RUBRIC_VERSION,
      repoName: repoData.name,
      repoUrl: params.repoRecord.repoUrl,
      headCommitSha: "",
      analyzedAt: now.toISOString(),
      scoredByModel: "none",
      provider: "none",
      isFallbackScored: false,
      isSoloRepo: false,
      warnings,
      repoSummary: "Repository has no commits on the default branch.",
      gitMetrics: {
        candidateCommits: 0,
        totalRepoCommits: 0,
        activeSpanDays: 0,
        lastAuthoredAt: null,
        authoredLinesTotal: 0,
        authoredFilesCount: 0,
      },
      skills: [],
    };
    return {
      kind: "empty_commits",
      repoId: params.repoRecord.id,
      repoMeta: {
        repoId: params.repoRecord.id,
        repoName: repoData.name,
        headCommitSha: null,
        languages: {},
        dependencies: [],
        stargazers: repoData.stargazers_count,
        lastCommitAt: repoData.pushed_at ? new Date(repoData.pushed_at) : now,
      },
      digest: emptyRepoDigest,
      cacheable: false,
    };
  }

  // Per-Repo Checkpointing: reuse cached digest (0 extra GitHub/LLM calls) when SHA & version match.
  if (
    params.repoRecord.lastSyncCommitSha === headCommitSha &&
    params.repoRecord.digestRubricVersion === DIGEST_PIPELINE_VERSION &&
    isValidRepoDigest(params.repoRecord.repoDigest)
  ) {
    return {
      kind: "cached",
      repoId: params.repoRecord.id,
      digest: params.repoRecord.repoDigest,
      cacheable: false,
    };
  }

  // Critical endpoints (authoredCommits, allCommits) must succeed (409 = genuinely empty repo).
  // Optional metadata (contributors, languages) degrade safely while disabling digest caching.
  const [authoredCommitsRes, allCommitsRes, contributorsOutcome, languagesOutcome] =
    await Promise.all([
      ghRequestWithResilience(
        httpCtx,
        `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/commits?author=${encodeURIComponent(params.login)}&per_page=100`,
        { allowStatuses: [409] },
      ),
      ghRequestWithResilience(
        httpCtx,
        `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/commits?per_page=1`,
        { allowStatuses: [409] },
      ),
      ghRequestWithResilience(
        httpCtx,
        `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/contributors?per_page=15`,
        { allowStatuses: [204] },
      )
        .then((res) => ({ ok: true as const, res }))
        .catch((err) => {
          if (err instanceof GithubReauthError || err instanceof GithubRateLimitError) throw err;
          return { ok: false as const, err };
        }),
      ghRequestWithResilience(
        httpCtx,
        `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/languages`,
      )
        .then((res) => ({ ok: true as const, res }))
        .catch((err) => {
          if (err instanceof GithubReauthError || err instanceof GithubRateLimitError) throw err;
          return { ok: false as const, err };
        }),
    ]);

  const authoredCommitsRaw: IGithubCommitListItem[] =
    authoredCommitsRes.status === 409
      ? []
      : (JSON.parse(authoredCommitsRes.bodyText) as IGithubCommitListItem[]);
  const allCommitsRaw: IGithubCommitListItem[] =
    allCommitsRes.status === 409
      ? []
      : (JSON.parse(allCommitsRes.bodyText) as IGithubCommitListItem[]);
  const totalRepoCommitsCount =
    allCommitsRes.status === 409
      ? 0
      : Math.max(
          allCommitsRaw.length,
          parseLastPageCount(allCommitsRes.headers.get("link")) ?? 0,
        );

  let contributorsRaw: Array<{ id?: number; login?: string; type?: string }> = [];
  if (contributorsOutcome.ok) {
    if (contributorsOutcome.res.status !== 204 && contributorsOutcome.res.bodyText.trim()) {
      contributorsRaw = JSON.parse(contributorsOutcome.res.bodyText) as Array<{
        id?: number;
        login?: string;
        type?: string;
      }>;
    }
  } else {
    hasFailedGithubResponse = true;
  }

  let languages: Record<string, number> = {};
  if (languagesOutcome.ok) {
    languages = JSON.parse(languagesOutcome.res.bodyText) as Record<string, number>;
  } else {
    hasFailedGithubResponse = true;
  }

  // Exclude merge commits (parents.length > 1)
  const authoredNonMerge = authoredCommitsRaw.filter(
    (c) => (c.parents?.length ?? 1) <= 1,
  );

  const commitDates = authoredNonMerge
    .map((c) => c.commit?.author?.date ?? c.commit?.committer?.date)
    .filter((d): d is string => Boolean(d))
    .map((d) => new Date(d))
    .filter((d) => !Number.isNaN(d.getTime()))
    .sort((a, b) => a.getTime() - b.getTime());

  const earliestDate = commitDates[0] ?? null;
  const latestDate = commitDates[commitDates.length - 1] ?? null;
  const activeSpanDays =
    earliestDate && latestDate
      ? Math.max(
          1,
          Math.ceil(
            (latestDate.getTime() - earliestDate.getTime()) / (1000 * 60 * 60 * 24),
          ),
        )
      : 0;

  const humanContributors = contributorsRaw.filter(
    (c) =>
      c.type !== "Bot" && !(c.login ?? "").toLowerCase().endsWith("[bot]"),
  );
  const soleContributor =
    humanContributors.length === 1 ? humanContributors[0] : null;
  const contributorMatchesCandidate = Boolean(
    soleContributor &&
      ((params.githubNumericId &&
        soleContributor.id !== undefined &&
        String(soleContributor.id) === params.githubNumericId) ||
        (soleContributor.login &&
          soleContributor.login.toLowerCase() === params.login.toLowerCase())),
  );
  const isSoloRepo =
    repoData.fork === false &&
    contributorMatchesCandidate &&
    authoredNonMerge.length > 0;

  const warnings: string[] = [];

  if (authoredNonMerge.length === 0) {
    warnings.push(
      `${params.repoRecord.repoName}: No commits matched GitHub user "${params.login}". Ensure your local git config user.email is linked and verified on GitHub.`,
    );
    const emptyDigest: IRepoDigest = {
      rubricVersion: RUBRIC_VERSION,
      repoName: repoData.name,
      repoUrl: params.repoRecord.repoUrl,
      headCommitSha,
      analyzedAt: now.toISOString(),
      scoredByModel: "none",
      provider: "none",
      isFallbackScored: false,
      isSoloRepo: false,
      warnings,
      repoSummary: "No candidate-authored commits found on the default branch.",
      gitMetrics: {
        candidateCommits: 0,
        totalRepoCommits: totalRepoCommitsCount,
        activeSpanDays: 0,
        lastAuthoredAt: null,
        authoredLinesTotal: 0,
        authoredFilesCount: 0,
      },
      skills: [],
    };

    return {
      kind: "empty_commits",
      repoId: params.repoRecord.id,
      repoMeta: {
        repoId: params.repoRecord.id,
        repoName: repoData.name,
        headCommitSha,
        languages,
        dependencies: [],
        stargazers: repoData.stargazers_count,
        lastCommitAt: repoData.pushed_at ? new Date(repoData.pushed_at) : now,
      },
      digest: emptyDigest,
      cacheable: !hasFailedGithubResponse,
    };
  }

  let hunkCounter = 0;
  const nextHunkIndex = () => {
    hunkCounter += 1;
    return hunkCounter;
  };

  const hunks: IHunkEntry[] = [];
  let dependencies: string[] = [];
  const authoredFiles = new Set<string>();
  let authoredLinesTotal = 0;

  // Tree fetch is critical for solo repos & stack hints; fail loudly instead of silently caching empty tree.
  const treeRes = await ghRequestWithResilience(
    httpCtx,
    `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/git/trees/${encodeURIComponent(headCommitSha)}?recursive=1`,
  );
  const treeData = JSON.parse(treeRes.bodyText) as IGithubTreeResponse;
  if (treeData.truncated) {
    warnings.push(
      `${params.repoRecord.repoName}: Repository file tree was truncated by GitHub; analysis covers a subset of files.`,
    );
  }
  const blobs = (treeData.tree ?? []).filter((item) => item.type === "blob");

  const allBlobPaths = blobs.map((b) => b.path);
  const selectedManifestPaths = selectManifestPaths(allBlobPaths, 6);
  const manifestResults = await Promise.all(
    selectedManifestPaths.map(async (mfPath) => {
      const fetched = await fetchFileContentAtRef(
        httpCtx,
        parsed.owner,
        parsed.repo,
        mfPath,
        headCommitSha,
      );
      if (fetched.failed) hasFailedGithubResponse = true;
      return fetched.content ? { path: mfPath, content: fetched.content } : null;
    }),
  );
  const fetchedManifests = manifestResults.filter(
    (m): m is { path: string; content: string } => m !== null,
  );

  for (const mf of fetchedManifests) {
    dependencies.push(...extractDependenciesFromFile(mf.path, mf.content));
  }
  dependencies = [...new Set(dependencies)].slice(0, 50);
  const repoStackHints = extractRepoStackHints(fetchedManifests, allBlobPaths);

  if (isSoloRepo) {
    const rankedFiles = blobs
      .map((b) => ({
        path: b.path,
        size: b.size,
        score: scoreSoloFilePriority(b.path, b.size),
      }))
      .filter((f) => f.score > 0)
      .sort((a, b) => b.score - a.score);

    const selectedFiles = selectDiverseFiles(rankedFiles, httpCtx.config.maxSoloFiles, 2);

    const soloFileHunkGroups: IHunkEntry[][] = [];
    let soloFetchFailures = 0;
    for (const batch of chunkArray(selectedFiles, 5)) {
      const batchResults = await Promise.all(
        batch.map(async (file) => ({
          file,
          fetched: await fetchFileContentAtRef(
            httpCtx,
            parsed.owner,
            parsed.repo,
            file.path,
            headCommitSha,
          ),
        })),
      );
      for (const { file, fetched } of batchResults) {
        if (fetched.failed) {
          hasFailedGithubResponse = true;
          soloFetchFailures += 1;
        }
        if (!fetched.content) continue;
        const fileHunks = formatSoloFileAsHunks({
          repoUrl: params.repoRecord.repoUrl,
          commitSha: headCommitSha,
          filePath: file.path,
          content: fetched.content,
          nextHunkIndex,
        });
        if (fileHunks.length > 0) {
          soloFileHunkGroups.push(fileHunks);
          authoredFiles.add(file.path);
          const realNonEmptyLines = fetched.content
            .split(/\r?\n/)
            .filter((line) => line.trim().length > 0).length;
          authoredLinesTotal += realNonEmptyLines;
        }
      }
    }

    if (selectedFiles.length > 0 && soloFileHunkGroups.length === 0 && soloFetchFailures > 0) {
      throw new GithubApiError(
        503,
        `GitHub failed to return file contents for ${params.repoRecord.repoName}.`,
        true,
      );
    }

    hunks.push(...packHunkGroupsRoundRobin(soloFileHunkGroups));
  } else {
    const targetCommits = sampleSpreadCommits(authoredNonMerge, httpCtx.config.maxTeamCommits);

    const commitDetails: Array<{
      sha: string;
      detail: IGithubCommitDetailResponse;
    }> = [];
    let commitFetchFailures = 0;

    for (let i = 0; i < targetCommits.length; i += httpCtx.config.commitDetailConcurrency) {
      const batch = targetCommits.slice(i, i + httpCtx.config.commitDetailConcurrency);
      const batchResults = await Promise.all(
        batch.map(async (commit) => {
          try {
            const detailRes = await ghRequestWithResilience(
              httpCtx,
              `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/commits/${encodeURIComponent(commit.sha)}`,
            );
            const detail = JSON.parse(detailRes.bodyText) as IGithubCommitDetailResponse;
            return { sha: commit.sha, detail };
          } catch (err) {
            if (err instanceof GithubReauthError || err instanceof GithubRateLimitError) {
              throw err;
            }
            hasFailedGithubResponse = true;
            commitFetchFailures += 1;
            return null;
          }
        }),
      );
      for (const item of batchResults) {
        if (item) commitDetails.push(item);
      }
    }

    if (targetCommits.length > 0 && commitDetails.length === 0 && commitFetchFailures > 0) {
      throw new GithubApiError(
        503,
        `GitHub failed to return commit details for ${params.repoRecord.repoName}.`,
        true,
      );
    }

    const fileStatsMap = new Map<
      string,
      { filePath: string; totalAdditions: number; diffHunks: IHunkEntry[] }
    >();

    for (const { sha, detail } of commitDetails) {
      for (const file of detail.files ?? []) {
        if (file.status === "removed") continue;
        if (isIgnoredRepoFile(file.filename)) continue;
        if (file.additions <= 0) continue;

        let stat = fileStatsMap.get(file.filename);
        if (!stat) {
          stat = {
            filePath: file.filename,
            totalAdditions: 0,
            diffHunks: [],
          };
          fileStatsMap.set(file.filename, stat);
        }
        stat.totalAdditions += file.additions;

        if (file.patch) {
          const fileDiffHunks = extractHunksFromUnifiedPatch({
            repoUrl: params.repoRecord.repoUrl,
            commitSha: sha,
            filePath: file.filename,
            patch: file.patch,
            nextHunkIndex,
          });
          stat.diffHunks.push(...fileDiffHunks);
        }
      }
    }

    const rankedTeamFiles = [...fileStatsMap.values()]
      .map((stat) => {
        const basePriority = scoreSoloFilePriority(stat.filePath);
        if (basePriority < 0) return null;
        const volumeBoost = Math.min(35, Math.log10(stat.totalAdditions + 1) * 15);
        return {
          path: stat.filePath,
          score: basePriority + volumeBoost,
          stat,
        };
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
      .sort((a, b) => b.score - a.score);

    const selectedTeamFiles = selectDiverseFiles(
      rankedTeamFiles,
      httpCtx.config.maxTeamFiles,
      2,
    );

    const blameByPath = new Map<string, IGraphqlFileBlameData>();
    if (httpCtx.token && selectedTeamFiles.length > 0) {
      for (
        let i = 0;
        i < selectedTeamFiles.length;
        i += httpCtx.config.graphqlBlameBatchSize
      ) {
        const batchPaths = selectedTeamFiles
          .slice(i, i + httpCtx.config.graphqlBlameBatchSize)
          .map((f) => f.path);
        const batchBlame = await fetchGraphqlBlameBatch({
          httpCtx,
          owner: parsed.owner,
          repo: parsed.repo,
          headCommitSha,
          filePaths: batchPaths,
        });
        if (batchBlame.failed) hasFailedGithubResponse = true;
        for (const [filePath, data] of batchBlame.data.entries()) {
          blameByPath.set(filePath, data);
        }
      }
    }

    const teamFileHunkGroups: IHunkEntry[][] = [];
    for (const { stat } of selectedTeamFiles) {
      const blame = blameByPath.get(stat.filePath);
      const authoredLineNumbers = new Set<number>();

      if (blame && !blame.isBinary && blame.content) {
        for (const range of blame.ranges) {
          const user = range.commit?.author?.user;
          if (!user) continue;
          const matchesId = Boolean(
            params.githubNumericId &&
              user.databaseId !== null &&
              user.databaseId !== undefined &&
              String(user.databaseId) === params.githubNumericId,
          );
          const matchesLogin = Boolean(
            user.login &&
              user.login.toLowerCase() === params.login.toLowerCase(),
          );
          if (!matchesId && !matchesLogin) continue;

          for (let ln = range.startingLine; ln <= range.endingLine; ln += 1) {
            authoredLineNumbers.add(ln);
          }
        }
      }

      const minBlameThreshold = Math.min(10, Math.floor(stat.totalAdditions * 0.25));
      const shouldFallbackToDiff =
        !httpCtx.token ||
        !blame ||
        blame.isBinary ||
        !blame.content ||
        authoredLineNumbers.size === 0 ||
        authoredLineNumbers.size < minBlameThreshold;

      let fileHunks: IHunkEntry[] = [];
      let usedBlameHunks = false;

      if (!shouldFallbackToDiff && blame?.content) {
        fileHunks = formatBlameFileAsHunks({
          repoUrl: params.repoRecord.repoUrl,
          commitSha: headCommitSha,
          filePath: stat.filePath,
          content: blame.content,
          authoredLineNumbers,
          nextHunkIndex,
        });
        usedBlameHunks = fileHunks.length > 0;
      }

      if (fileHunks.length === 0 && stat.diffHunks.length > 0) {
        fileHunks = [...stat.diffHunks]
          .sort((a, b) => scoreDiffHunkSignal(b) - scoreDiffHunkSignal(a))
          .slice(0, 3);
      }

      if (fileHunks.length > 0) {
        teamFileHunkGroups.push(fileHunks);
        authoredFiles.add(stat.filePath);
        if (usedBlameHunks) {
          authoredLinesTotal += authoredLineNumbers.size;
        } else {
          const diffAuthoredCount = fileHunks.reduce(
            (sum, h) => sum + h.authoredLines.length,
            0,
          );
          authoredLinesTotal += Math.max(stat.totalAdditions, diffAuthoredCount);
        }
      }
    }

    if (teamFileHunkGroups.length > 0) {
      for (const entry of rankedTeamFiles) {
        authoredFiles.add(entry.path);
      }
      hunks.push(...packHunkGroupsRoundRobin(teamFileHunkGroups));
    }
  }

  const gitMetricsInput: IRepoGitMetricsInput = {
    candidateCommits: authoredNonMerge.length,
    totalRepoCommits: Math.max(totalRepoCommitsCount, authoredNonMerge.length),
    activeSpanDays,
    lastAuthoredAt: latestDate,
    authoredLinesTotal,
    authoredFilesCount: authoredFiles.size,
    isSoloRepo,
  };

  const repoMeta: IRepoMetadataSnapshot = {
    repoId: params.repoRecord.id,
    repoName: repoData.name,
    headCommitSha,
    languages,
    dependencies,
    stargazers: repoData.stargazers_count,
    lastCommitAt: repoData.pushed_at ? new Date(repoData.pushed_at) : now,
  };

  if (hunks.length === 0) {
    warnings.push(
      `${params.repoRecord.repoName}: Only non-code/generated files were found in candidate-authored commits.`,
    );
    const noCodeDigest: IRepoDigest = {
      rubricVersion: RUBRIC_VERSION,
      repoName: repoData.name,
      repoUrl: params.repoRecord.repoUrl,
      headCommitSha,
      analyzedAt: now.toISOString(),
      scoredByModel: "none",
      provider: "none",
      isFallbackScored: false,
      isSoloRepo,
      warnings,
      repoSummary: "No substantive custom source code hunks found to evaluate.",
      gitMetrics: {
        candidateCommits: gitMetricsInput.candidateCommits,
        totalRepoCommits: gitMetricsInput.totalRepoCommits,
        activeSpanDays: gitMetricsInput.activeSpanDays,
        lastAuthoredAt: latestDate ? latestDate.toISOString() : null,
        authoredLinesTotal: 0,
        authoredFilesCount: 0,
      },
      skills: [],
    };
    return {
      kind: "no_code",
      repoId: params.repoRecord.id,
      repoMeta,
      digest: noCodeDigest,
      cacheable: !hasFailedGithubResponse,
    };
  }

  const testFilePaths = collectCandidateTestFilePaths({
    isSoloRepo,
    blobPaths: blobs.map((b) => b.path),
    authoredFilePaths: authoredFiles,
    hunks,
  });

  const authoredLanguages = extractAuthoredLanguages(hunks);
  const repoFacts: IRepoHardFacts = {
    hasTestFiles: testFilePaths.length > 0,
    testFileCount: testFilePaths.length,
    authoredHunkCount: hunks.length,
    totalCodeFiles: Math.max(
      blobs.filter((b) => scoreSoloFilePriority(b.path) > 0).length,
      authoredFiles.size,
    ),
    authoredLanguages,
    testFilePaths,
    detectedSkills: detectCandidateSkills(hunks),
    repoStackHints,
  };

  return {
    kind: "ready_for_llm",
    repoId: params.repoRecord.id,
    repoMeta,
    repoUrl: params.repoRecord.repoUrl,
    headCommitSha,
    isSoloRepo,
    warnings,
    gitMetricsInput,
    latestDate,
    hunks,
    repoFacts,
    cacheable: !hasFailedGithubResponse,
  };
};

/**
 * PHASE 2 (ANALYZE): Runs prompt packing, LLM structured extraction, and deterministic
 * rubric validation outside any database transaction. Zero DB writes.
 */
const analyzeFetchedRepository = async (params: {
  fetched: FetchedRepoResult;
  canonicalSkills: ICanonicalSkillRecord[];
  llmClient: LlmStructuredClient;
  clock: Clock;
  fetchFn: typeof globalThis.fetch;
  sleepFn: (ms: number) => Promise<void>;
  randomFn: () => number;
}): Promise<AnalyzedRepoResult> => {
  const { fetched } = params;
  if (fetched.kind === "cached") {
    return {
      repoId: fetched.repoId,
      digest: fetched.digest,
      fromCache: true,
      checkpoint: null,
    };
  }

  if (fetched.kind !== "ready_for_llm") {
    return {
      repoId: fetched.repoId,
      digest: fetched.digest,
      fromCache: false,
      checkpoint:
        fetched.cacheable && fetched.repoMeta.headCommitSha
          ? {
              repoId: fetched.repoMeta.repoId,
              repoName: fetched.repoMeta.repoName,
              headCommitSha: fetched.repoMeta.headCommitSha,
              digest: fetched.digest,
              languages: fetched.repoMeta.languages,
              dependencies: fetched.repoMeta.dependencies,
              stargazers: fetched.repoMeta.stargazers,
              lastCommitAt: fetched.repoMeta.lastCommitAt,
            }
          : null,
    };
  }

  const prompts = buildRepoExtractionPrompts({
    repoName: fetched.repoMeta.repoName,
    repoUrl: fetched.repoUrl,
    languages: fetched.repoMeta.languages,
    dependencies: fetched.repoMeta.dependencies,
    canonicalSkills: params.canonicalSkills,
    hunks: fetched.hunks,
    repoFacts: fetched.repoFacts,
  });

  const llmResult = await params.llmClient.generateStructuredJson({
    task: "extraction",
    systemPrompt: prompts.systemPrompt,
    userPrompt: prompts.userPrompt,
    compactUserPrompt: prompts.compactUserPrompt,
    schema: repoExtractionResponseSchema,
    temperature: 0,
    maxOutputTokens: 8192,
    clock: params.clock,
    fetchFn: params.fetchFn,
    sleepFn: params.sleepFn,
    randomFn: params.randomFn,
  });

  const validated = validateAndScoreRepoExtraction({
    repoName: fetched.repoMeta.repoName,
    repoUrl: fetched.repoUrl,
    extraction: llmResult.data,
    hunks: fetched.hunks,
    canonicalSkills: params.canonicalSkills,
    gitMetrics: fetched.gitMetricsInput,
    repoFacts: fetched.repoFacts,
  });

  const analyzedNow = params.clock.now();
  const digest: IRepoDigest = {
    rubricVersion: RUBRIC_VERSION,
    repoName: fetched.repoMeta.repoName,
    repoUrl: fetched.repoUrl,
    headCommitSha: fetched.headCommitSha,
    analyzedAt: analyzedNow.toISOString(),
    scoredByModel: llmResult.model,
    provider: llmResult.provider,
    isFallbackScored: llmResult.isFallbackScored,
    isSoloRepo: fetched.isSoloRepo,
    warnings: fetched.warnings,
    repoSummary: llmResult.data.repoSummary,
    gitMetrics: {
      candidateCommits: fetched.gitMetricsInput.candidateCommits,
      totalRepoCommits: fetched.gitMetricsInput.totalRepoCommits,
      activeSpanDays: fetched.gitMetricsInput.activeSpanDays,
      lastAuthoredAt: fetched.latestDate ? fetched.latestDate.toISOString() : null,
      authoredLinesTotal: fetched.gitMetricsInput.authoredLinesTotal,
      authoredFilesCount: fetched.gitMetricsInput.authoredFilesCount,
    },
    skills: validated.skills,
  };

  return {
    repoId: fetched.repoId,
    digest,
    fromCache: false,
    checkpoint: fetched.cacheable
      ? {
          repoId: fetched.repoMeta.repoId,
          repoName: fetched.repoMeta.repoName,
          headCommitSha: fetched.headCommitSha,
          digest,
          languages: fetched.repoMeta.languages,
          dependencies: fetched.repoMeta.dependencies,
          stargazers: fetched.repoMeta.stargazers,
          lastCommitAt: fetched.repoMeta.lastCommitAt,
        }
      : null,
  };
};

/**
 * PHASE 3 (COMMIT): Single atomic transaction with explicit timeout, batched writes,
 * attemptToken fencing, once-per-job quota deduction, and non-GitHub score preservation.
 * Zero network calls inside this transaction.
 */
const commitGithubSyncResult = async (params: {
  jobId: string;
  attemptToken: string;
  profileId: string;
  basePayload: Record<string, unknown>;
  selectedReposCount: number;
  cachedRepos: number;
  allWarnings: string[];
  analyzedRepos: AnalyzedRepoResult[];
  clock: Clock;
  config: GithubWorkerConfig;
}): Promise<void> => {
  const digests = params.analyzedRepos.map((r) => r.digest);
  const aggregatedSkills = aggregateCandidateSkillsFromDigests(digests);
  const syncedSkillIds = new Set(aggregatedSkills.map((s) => s.skillId));

  await prisma.$transaction(
    async (tx) => {
      const commitNow = params.clock.now();
      const { nextResetDate } = getDhakaMonthDetails(commitNow);

      // Consistent lock order (CandidateProfile -> BackgroundJob) avoids deadlocks with github.service.
      await tx.$queryRaw`SELECT "id" FROM "CandidateProfile" WHERE "id" = ${params.profileId} FOR UPDATE`;
      await tx.$queryRaw`SELECT "id" FROM "BackgroundJob" WHERE "id" = ${params.jobId} FOR UPDATE`;

      const lockedJob = await tx.backgroundJob.findUnique({
        where: { id: params.jobId },
      });
      if (
        !lockedJob ||
        lockedJob.status !== "PROCESSING" ||
        lockedJob.attemptToken !== params.attemptToken
      ) {
        throw new LeaseLostError(params.jobId);
      }

      const lockedProfile = await tx.candidateProfile.findUniqueOrThrow({
        where: { id: params.profileId },
      });
      const syncLimit = getMonthlySyncLimit(lockedProfile.subscriptionTier);

      const window = computeQuotaWindow(
        lockedProfile.githubSyncCount,
        lockedProfile.githubSyncResetAt,
        commitNow,
        nextResetDate,
      );

      const alreadyCharged = lockedJob.quotaChargedAt !== null;
      if (!alreadyCharged && window.used >= syncLimit) {
        throw new QuotaExceededError(
          `Monthly GitHub repository sync quota exceeded (${syncLimit}/${syncLimit}). Limit resets on ${window.resetAt.toISOString()}.`,
        );
      }

      // 1. Persist cacheable per-repo digests (only those with zero failed GitHub responses)
      const checkpoints = params.analyzedRepos
        .map((r) => r.checkpoint)
        .filter((cp): cp is NonNullable<typeof cp> => cp !== null);
      for (const batch of chunkArray(checkpoints, params.config.batchWriteChunkSize)) {
        await Promise.all(
          batch.map((cp) =>
            tx.gitHubRepo.update({
              where: { id: cp.repoId },
              data: {
                repoName: cp.repoName,
                lastSyncCommitSha: cp.headCommitSha,
                repoDigest: cp.digest as unknown as Prisma.InputJsonValue,
                digestRubricVersion: DIGEST_PIPELINE_VERSION,
                lastSyncedAt: commitNow,
                languages: cp.languages as Prisma.InputJsonValue,
                dependencies: cp.dependencies as unknown as Prisma.InputJsonValue,
                stargazers: cp.stargazers,
                lastCommitAt: cp.lastCommitAt,
              },
            }),
          ),
        );
      }

      // 2. Load existing CandidateSkills + evidence to preserve higher non-GitHub scores
      const existingCandidateSkills = await tx.candidateSkill.findMany({
        where: { candidateId: params.profileId },
        include: { evidence: { select: { id: true, type: true, extractedScore: true } } },
      });
      const existingBySkillId = new Map(
        existingCandidateSkills.map((cs) => [cs.skillId, cs]),
      );

      // 3. Remove previous GITHUB_REPO evidence in one batched deleteMany
      if (existingCandidateSkills.length > 0) {
        await tx.evidence.deleteMany({
          where: {
            candidateSkillId: { in: existingCandidateSkills.map((cs) => cs.id) },
            type: "GITHUB_REPO",
          },
        });
      }

      // 4. Batched CandidateSkill creates & updates (keeping higher non-GitHub score)
      const newSkillsToCreate: Prisma.CandidateSkillCreateManyInput[] = [];
      const existingSkillsToUpdate: Array<{
        id: string;
        data: Prisma.CandidateSkillUpdateInput;
      }> = [];
      const allEvidenceRows: Prisma.EvidenceCreateManyInput[] = [];

      for (const item of aggregatedSkills) {
        const existing = existingBySkillId.get(item.skillId);
        const nonGithubScores = existing
          ? existing.evidence
              .filter((e) => e.type !== "GITHUB_REPO")
              .map((e) => e.extractedScore)
          : [];
        const finalOverallScore = resolveOverallSkillScore(
          item.overallScore,
          nonGithubScores,
        );

        let candidateSkillId: string;
        if (existing) {
          candidateSkillId = existing.id;
          existingSkillsToUpdate.push({
            id: existing.id,
            data: {
              overallScore: finalOverallScore,
              dossier: item.dossier as unknown as Prisma.InputJsonValue,
              scoredByModel: item.scoredByModel,
              isFallbackScored: item.isFallbackScored,
              rubricVersion: item.rubricVersion,
              lastSyncedAt: commitNow,
            },
          });
        } else {
          candidateSkillId = crypto.randomUUID();
          newSkillsToCreate.push({
            id: candidateSkillId,
            candidateId: params.profileId,
            skillId: item.skillId,
            overallScore: finalOverallScore,
            dossier: item.dossier as unknown as Prisma.InputJsonValue,
            scoredByModel: item.scoredByModel,
            isFallbackScored: item.isFallbackScored,
            rubricVersion: item.rubricVersion,
            lastSyncedAt: commitNow,
          });
        }

        for (const ev of item.evidences) {
          allEvidenceRows.push({
            candidateSkillId,
            type: "GITHUB_REPO",
            sourceUrl: ev.permalink,
            description: `${ev.title}: ${ev.reasoning}`,
            extractedScore: ev.extractedScore,
            metadata: {
              repoName: ev.repoName,
              repoUrl: ev.repoUrl,
              commitSha: ev.commitSha,
              filePath: ev.filePath,
              startLine: ev.startLine,
              endLine: ev.endLine,
              title: ev.title,
              reasoning: ev.reasoning,
            } as Prisma.InputJsonValue,
          });
        }
      }

      if (newSkillsToCreate.length > 0) {
        await tx.candidateSkill.createMany({ data: newSkillsToCreate });
      }
      for (const batch of chunkArray(
        existingSkillsToUpdate,
        params.config.batchWriteChunkSize,
      )) {
        await Promise.all(
          batch.map((entry) =>
            tx.candidateSkill.update({
              where: { id: entry.id },
              data: entry.data,
            }),
          ),
        );
      }

      // 5. Single batched insert for all verified GITHUB_REPO evidence rows
      if (allEvidenceRows.length > 0) {
        await tx.evidence.createMany({ data: allEvidenceRows });
      }

      // 6. Batched orphan ghost-skill cleanup for deselected repos
      const orphanIdsToDelete: string[] = [];
      const orphansToDowngrade: Array<{ id: string; fallbackScore: number }> = [];

      for (const existing of existingBySkillId.values()) {
        if (syncedSkillIds.has(existing.skillId)) continue;
        const nonGithubEvidence = existing.evidence.filter(
          (e) => e.type !== "GITHUB_REPO",
        );
        if (nonGithubEvidence.length === 0) {
          orphanIdsToDelete.push(existing.id);
        } else {
          const fallbackScore = resolveOverallSkillScore(
            0,
            nonGithubEvidence.map((e) => e.extractedScore),
          );
          orphansToDowngrade.push({ id: existing.id, fallbackScore });
        }
      }

      if (orphanIdsToDelete.length > 0) {
        await tx.candidateSkill.deleteMany({
          where: { id: { in: orphanIdsToDelete } },
        });
      }
      for (const batch of chunkArray(
        orphansToDowngrade,
        params.config.batchWriteChunkSize,
      )) {
        await Promise.all(
          batch.map((orphan) =>
            tx.candidateSkill.update({
              where: { id: orphan.id },
              data: {
                overallScore: orphan.fallbackScore,
                dossier: Prisma.DbNull,
                lastSyncedAt: commitNow,
              },
            }),
          ),
        );
      }

      // 7. Refresh matchScore & perSkillBreakdown on active non-rejected Applications (batched)
      const activeApplications = await tx.application.findMany({
        where: {
          candidateId: params.profileId,
          status: { not: "REJECTED" },
        },
        select: {
          id: true,
          job: {
            select: {
              requirements: {
                select: {
                  skillId: true,
                  weight: true,
                  minThreshold: true,
                  isPreferred: true,
                  skill: {
                    select: {
                      id: true,
                      name: true,
                      category: true,
                    },
                  },
                },
              },
            },
          },
        },
      });

      if (activeApplications.length > 0) {
        const freshCandidateSkills = await tx.candidateSkill.findMany({
          where: { candidateId: params.profileId },
          select: {
            skillId: true,
            overallScore: true,
            evidence: {
              select: { type: true },
            },
          },
        });

        for (const batch of chunkArray(
          activeApplications,
          params.config.batchWriteChunkSize,
        )) {
          await Promise.all(
            batch.map((app) => {
              const { matchScore, perSkillBreakdown } = computeDeterministicMatch(
                app.job.requirements,
                freshCandidateSkills,
              );
              return tx.application.update({
                where: { id: app.id },
                data: {
                  matchScore,
                  perSkillBreakdown:
                    perSkillBreakdown as unknown as Prisma.InputJsonValue,
                },
              });
            }),
          );
        }
      }

      // 8. Charge monthly quota AT MOST ONCE per BackgroundJob id
      if (!alreadyCharged) {
        const nextCount = Math.min(syncLimit, window.used + 1);
        await tx.candidateProfile.update({
          where: { id: params.profileId },
          data: {
            githubSyncCount: nextCount,
            githubSyncResetAt: window.resetAt,
          },
        });
      }

      // 9. Atomically mark BackgroundJob COMPLETED only if our attemptToken STILL matches
      const completed = await tx.backgroundJob.updateMany({
        where: {
          id: params.jobId,
          status: "PROCESSING",
          attemptToken: params.attemptToken,
        },
        data: {
          status: "COMPLETED",
          errorSummary: null,
          leaseOwner: null,
          attemptToken: null,
          leaseExpiresAt: null,
          heartbeatAt: commitNow,
          quotaChargedAt: lockedJob.quotaChargedAt ?? commitNow,
          payload: {
            ...params.basePayload,
            progress: {
              stage: "Completed",
              totalRepos: params.selectedReposCount,
              completedRepos: params.selectedReposCount,
              cachedRepos: params.cachedRepos,
              currentRepo: null,
              warnings: params.allWarnings,
            },
            summary: {
              verifiedSkillsCount: aggregatedSkills.length,
              reposAnalyzed: params.selectedReposCount,
              reposFromCache: params.cachedRepos,
              warnings: params.allWarnings,
              completedAt: commitNow.toISOString(),
            },
          } as Prisma.InputJsonValue,
        },
      });

      if (completed.count !== 1) {
        throw new LeaseLostError(params.jobId);
      }
    },
    {
      timeout: params.config.commitTransactionTimeoutMs,
      maxWait: params.config.commitTransactionMaxWaitMs,
    },
  );
};

/**
 * Recovers PROCESSING GITHUB_SYNC jobs whose lease expired (strictly now > leaseExpiresAt,
 * or legacy rows with updatedAt < now - leaseDurationMs).
 * Re-queues jobs with remaining retries back to PENDING; marks exhausted jobs FAILED.
 */
export const recoverStuckGithubSyncJobs = async (
  deps: Pick<GithubWorkerDependencies, "clock" | "config"> = {},
): Promise<number> => {
  const clock = deps.clock ?? systemClock;
  const workerConfig = resolveWorkerConfig(deps.config);
  const now = clock.now();
  const legacyCutoff = new Date(now.getTime() - workerConfig.leaseDurationMs);

  const expiredCondition: Prisma.BackgroundJobWhereInput = {
    type: "GITHUB_SYNC",
    status: "PROCESSING",
    OR: [
      { leaseExpiresAt: { lt: now } },
      { leaseExpiresAt: null, updatedAt: { lt: legacyCutoff } },
    ],
  };

  const requeued = await prisma.backgroundJob.updateMany({
    where: {
      ...expiredCondition,
      retryCount: { lt: workerConfig.maxJobRetries },
    },
    data: {
      status: "PENDING",
      leaseOwner: null,
      attemptToken: null,
      leaseExpiresAt: null,
      heartbeatAt: null,
      retryCount: { increment: 1 },
      errorSummary: "Previous worker lease expired after 3 minutes; re-queued for retry.",
    },
  });

  const failed = await prisma.backgroundJob.updateMany({
    where: {
      ...expiredCondition,
      retryCount: { gte: workerConfig.maxJobRetries },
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

  return requeued.count + failed.count;
};

/**
 * Atomically claims a PENDING job OR reclaims an expired PROCESSING job,
 * stamping a unique attemptToken and leaseExpiresAt.
 */
export const claimGithubSyncJob = async (
  jobId: string,
  deps: Pick<
    GithubWorkerDependencies,
    "clock" | "workerId" | "generateAttemptToken" | "config"
  > = {},
): Promise<{ attemptToken: string; workerId: string } | null> => {
  const clock = deps.clock ?? systemClock;
  const workerConfig = resolveWorkerConfig(deps.config);
  const workerId = deps.workerId ?? DEFAULT_WORKER_ID;
  const attemptToken = (deps.generateAttemptToken ?? (() => crypto.randomUUID()))();
  const now = clock.now();
  const legacyCutoff = new Date(now.getTime() - workerConfig.leaseDurationMs);
  const leaseExpiresAt = new Date(now.getTime() + workerConfig.leaseDurationMs);

  const claimed = await prisma.backgroundJob.updateMany({
    where: {
      id: jobId,
      type: "GITHUB_SYNC",
      OR: [
        { status: "PENDING" },
        {
          status: "PROCESSING",
          retryCount: { lt: workerConfig.maxJobRetries },
          OR: [
            { leaseExpiresAt: { lt: now } },
            { leaseExpiresAt: null, updatedAt: { lt: legacyCutoff } },
          ],
        },
      ],
    },
    data: {
      status: "PROCESSING",
      leaseOwner: workerId,
      attemptToken,
      heartbeatAt: now,
      leaseExpiresAt,
      errorSummary: null,
    },
  });

  if (claimed.count === 0) return null;
  return { attemptToken, workerId };
};

const releaseOrFailOwnedJob = async (params: {
  jobId: string;
  attemptToken: string;
  retryable: boolean;
  currentRetryCount: number;
  maxJobRetries: number;
  errorMessage: string;
}): Promise<void> => {
  const nextStatus =
    params.retryable && params.currentRetryCount < params.maxJobRetries
      ? "PENDING"
      : "FAILED";

  await prisma.backgroundJob
    .updateMany({
      where: {
        id: params.jobId,
        status: "PROCESSING",
        attemptToken: params.attemptToken,
      },
      data: {
        status: nextStatus,
        errorSummary: params.errorMessage.slice(0, 500),
        retryCount: { increment: 1 },
        leaseOwner: null,
        attemptToken: null,
        leaseExpiresAt: null,
        heartbeatAt: null,
      },
    })
    .catch((err) => {
      console.error(`[github.worker] Failed to release job ${params.jobId}:`, err);
    });
};

export const processGithubSyncJob = async (
  jobId: string,
  deps: GithubWorkerDependencies = {},
): Promise<void> => {
  const clock = deps.clock ?? systemClock;
  const workerConfig = resolveWorkerConfig(deps.config);
  const workerId = deps.workerId ?? DEFAULT_WORKER_ID;
  const fetchFn =
    deps.fetchFn ?? ((...args: Parameters<typeof fetch>) => globalThis.fetch(...args));
  const sleepFn = deps.sleepFn ?? defaultSleep;
  const randomFn = deps.randomFn ?? Math.random;
  const llmClient = deps.llmClient ?? LlmAdapter;
  const clearRevokedToken = deps.clearRevokedToken ?? defaultClearRevokedToken;

  const localFlightKey = `${workerId}:${jobId}`;
  if (inFlightWorkerJobs.has(localFlightKey)) return;
  inFlightWorkerJobs.add(localFlightKey);

  let attemptToken: string | null = null;
  let currentRetryCount = 0;
  let leaseLostByHeartbeat = false;
  let heartbeatTimer: NodeJS.Timeout | null = null;

  const assertLeaseHealthy = () => {
    if (leaseLostByHeartbeat) {
      throw new LeaseLostError(jobId);
    }
  };

  try {
    const claim = await claimGithubSyncJob(jobId, {
      clock,
      workerId,
      generateAttemptToken: deps.generateAttemptToken,
      config: workerConfig,
    });
    if (!claim) return;
    attemptToken = claim.attemptToken;

    if (deps.enableBackgroundHeartbeat !== false && workerConfig.heartbeatIntervalMs > 0) {
      heartbeatTimer = setInterval(() => {
        if (!attemptToken || leaseLostByHeartbeat) return;
        void heartbeatAndUpdateProgress({
          jobId,
          attemptToken,
          clock,
          leaseDurationMs: workerConfig.leaseDurationMs,
        }).catch((err) => {
          if (err instanceof LeaseLostError) {
            leaseLostByHeartbeat = true;
          }
        });
      }, workerConfig.heartbeatIntervalMs);
      heartbeatTimer.unref();
    }

    await deps.onPhaseTransition?.("claimed", { jobId, attemptToken, workerId });
    assertLeaseHealthy();

    const job = await prisma.backgroundJob.findUnique({ where: { id: jobId } });
    if (!job) return;
    if (job.status !== "PROCESSING" || job.attemptToken !== attemptToken) {
      throw new LeaseLostError(jobId);
    }
    if (!job.correlationId) {
      await releaseOrFailOwnedJob({
        jobId,
        attemptToken,
        retryable: false,
        currentRetryCount: job.retryCount,
        maxJobRetries: workerConfig.maxJobRetries,
        errorMessage: "Missing candidate profile reference.",
      });
      return;
    }
    currentRetryCount = job.retryCount;

    const basePayload =
      job.payload && typeof job.payload === "object" && !Array.isArray(job.payload)
        ? (job.payload as Record<string, unknown>)
        : {};

    const profile = await prisma.candidateProfile.findUnique({
      where: { id: job.correlationId },
      include: {
        user: true,
        githubRepos: { where: { isSelected: true }, orderBy: { lastCommitAt: "desc" } },
      },
    });

    if (!profile || !profile.user || profile.user.isDeleted) {
      await releaseOrFailOwnedJob({
        jobId,
        attemptToken,
        retryable: false,
        currentRetryCount,
        maxJobRetries: workerConfig.maxJobRetries,
        errorMessage: "Candidate profile no longer exists.",
      });
      return;
    }

    // Fail fast on 0 remaining monthly quota (unless this job already charged quota)
    if (job.quotaChargedAt === null) {
      const now = clock.now();
      const syncLimit = getMonthlySyncLimit(profile.subscriptionTier);
      const { nextResetDate } = getDhakaMonthDetails(now);
      const quotaWindow = computeQuotaWindow(
        profile.githubSyncCount,
        profile.githubSyncResetAt,
        now,
        nextResetDate,
      );
      if (quotaWindow.used >= syncLimit) {
        throw new QuotaExceededError(
          `Monthly GitHub repository sync quota exceeded (${syncLimit}/${syncLimit}). Limit resets on ${quotaWindow.resetAt.toISOString()}.`,
        );
      }
    }

    const selectedRepos = profile.githubRepos.slice(0, workerConfig.maxSelectedRepos);
    if (selectedRepos.length === 0) {
      await releaseOrFailOwnedJob({
        jobId,
        attemptToken,
        retryable: false,
        currentRetryCount,
        maxJobRetries: workerConfig.maxJobRetries,
        errorMessage: "No selected public repositories found.",
      });
      return;
    }

    const canonicalSkills = await prisma.skill.findMany({
      select: { id: true, name: true, aliases: true, category: true },
      orderBy: { name: "asc" },
    });
    if (canonicalSkills.length === 0) {
      throw new Error(
        "Canonical Skill catalog is empty. Seed skills before running GitHub verification.",
      );
    }

    const identity = await resolveCandidateGithubIdentity({
      userId: profile.user.id,
      encryptedToken: profile.user.githubToken,
      storedGithubId: profile.user.githubId,
      fetchFn,
      clearRevokedToken,
    });

    const httpCtx: GithubHttpClientContext = {
      userId: profile.user.id,
      token: identity.token,
      clock,
      fetchFn,
      sleepFn,
      randomFn,
      clearRevokedToken,
      config: workerConfig,
    };

    // PHASE 1: FETCH (GitHub calls strictly outside DB transactions)
    const fetchedRepos: FetchedRepoResult[] = [];
    const fetchWarnings: string[] = [];
    const repoNamesById = new Map(selectedRepos.map((r) => [r.id, r.repoName]));
    let lastUnavailableError: Error | null = null;
    let cachedRepos = 0;

    for (let i = 0; i < selectedRepos.length; i += 1) {
      assertLeaseHealthy();
      const repo = selectedRepos[i]!;
      await heartbeatAndUpdateProgress({
        jobId,
        attemptToken,
        clock,
        leaseDurationMs: workerConfig.leaseDurationMs,
        basePayload,
        progress: {
          stage: `Fetching ${repo.repoName} (${i + 1}/${selectedRepos.length})`,
          totalRepos: selectedRepos.length,
          completedRepos: i,
          cachedRepos,
          currentRepo: repo.repoName,
          warnings: fetchWarnings,
        },
      });

      try {
        const fetched = await fetchSingleRepository({
          repoRecord: repo,
          httpCtx,
          login: identity.login,
          githubNumericId: identity.githubNumericId,
        });

        if (fetched.kind === "cached") cachedRepos += 1;
        fetchedRepos.push(fetched);
      } catch (err) {
        const isRepoUnavailable =
          err instanceof Error &&
          (err.message.includes("was not found on GitHub") ||
            err.message.includes("Only public repositories can be verified"));
        if (!isRepoUnavailable) throw err;
        lastUnavailableError = err;
        fetchWarnings.push(err.message);
      }
    }

    if (fetchedRepos.length === 0 && lastUnavailableError) {
      throw lastUnavailableError;
    }

    await deps.onPhaseTransition?.("fetched", { jobId, attemptToken, workerId });
    assertLeaseHealthy();

    // PHASE 2: ANALYZE (LLM calls strictly outside DB transactions, batched 2 at a time)
    const analyzedRepos: AnalyzedRepoResult[] = [];
    const allWarnings: string[] = [...fetchWarnings];
    let analyzedCompletedCount = 0;

    for (const batch of chunkArray(fetchedRepos, 2)) {
      assertLeaseHealthy();
      const firstRepoName = repoNamesById.get(batch[0]!.repoId) ?? batch[0]!.repoId;
      await heartbeatAndUpdateProgress({
        jobId,
        attemptToken,
        clock,
        leaseDurationMs: workerConfig.leaseDurationMs,
        basePayload,
        progress: {
          stage: `Analyzing ${firstRepoName} (${analyzedCompletedCount + 1}/${fetchedRepos.length})`,
          totalRepos: fetchedRepos.length,
          completedRepos: analyzedCompletedCount,
          cachedRepos,
          currentRepo: firstRepoName,
          warnings: allWarnings,
        },
      });

      const batchAnalyzed = await Promise.all(
        batch.map((fetched) =>
          analyzeFetchedRepository({
            fetched,
            canonicalSkills,
            llmClient,
            clock,
            fetchFn,
            sleepFn,
            randomFn,
          }),
        ),
      );

      for (const analyzed of batchAnalyzed) {
        allWarnings.push(...analyzed.digest.warnings);
        analyzedRepos.push(analyzed);
      }
      analyzedCompletedCount += batch.length;
    }

    await deps.onPhaseTransition?.("analyzed", { jobId, attemptToken, workerId });
    assertLeaseHealthy();

    await heartbeatAndUpdateProgress({
      jobId,
      attemptToken,
      clock,
      leaseDurationMs: workerConfig.leaseDurationMs,
      basePayload,
      progress: {
        stage: "Aggregating verified skills and updating SkillGraph",
        totalRepos: fetchedRepos.length,
        completedRepos: fetchedRepos.length,
        cachedRepos,
        currentRepo: null,
        warnings: allWarnings,
      },
    });

    await deps.onPhaseTransition?.("committing", { jobId, attemptToken, workerId });
    assertLeaseHealthy();

    // PHASE 3: COMMIT (atomic transaction with attemptToken fencing, explicit timeout, batched writes)
    await commitGithubSyncResult({
      jobId,
      attemptToken,
      profileId: profile.id,
      basePayload,
      selectedReposCount: fetchedRepos.length,
      cachedRepos,
      allWarnings,
      analyzedRepos,
      clock,
      config: workerConfig,
    });
  } catch (err) {
    if (err instanceof LeaseLostError) {
      console.warn(`[github.worker] ${err.message}`);
      return;
    }

    const message =
      err instanceof Error ? err.message : "Unexpected error during GitHub sync.";
    console.error(`[github.worker] Job ${jobId} failed:`, message);

    if (attemptToken) {
      await releaseOrFailOwnedJob({
        jobId,
        attemptToken,
        retryable: isRetryableWorkerError(err),
        currentRetryCount,
        maxJobRetries: workerConfig.maxJobRetries,
        errorMessage: message,
      });
    }
  } finally {
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
    inFlightWorkerJobs.delete(localFlightKey);
  }
};

// shortcut: poll loop sleeps when idle and wakes on local enqueue; add a slow fallback sweep or shared queue (Redis/BullMQ) if running multiple worker instances
const schedulePollTimer = (): void => {
  if (!workerStarted) return;
  if (pollInFlight) {
    wakeRequested = true;
    return;
  }
  if (pollTimer) return;
  const workerConfig = resolveWorkerConfig(activeWorkerDeps.config);
  pollTimer = setTimeout(() => {
    void runPollCycle();
  }, workerConfig.pollIntervalMs);
  pollTimer.unref();
};

const runPollCycle = async (): Promise<void> => {
  pollTimer = null;
  pollInFlight = true;
  wakeRequested = false;
  let hasActiveWork = false;
  try {
    hasActiveWork = await pollPendingGithubSyncJobs(activeWorkerDeps);
  } finally {
    pollInFlight = false;
  }
  if (workerStarted && (hasActiveWork || wakeRequested || inFlightWorkerJobs.size > 0)) {
    schedulePollTimer();
  }
};

export const enqueueGithubSyncJob = (
  jobId: string,
  deps?: GithubWorkerDependencies,
): void => {
  setImmediate(() => {
    void processGithubSyncJob(jobId, deps);
  });
  if (workerStarted) {
    schedulePollTimer();
  }
};

export const pollPendingGithubSyncJobs = async (
  deps: GithubWorkerDependencies = {},
): Promise<boolean> => {
  try {
    const workerConfig = resolveWorkerConfig(deps.config);
    const activeJobs = await prisma.backgroundJob.findMany({
      where: { type: "GITHUB_SYNC", status: { in: ["PENDING", "PROCESSING"] } },
      orderBy: { createdAt: "asc" },
      select: { id: true, status: true },
    });
    if (activeJobs.length === 0) {
      return inFlightWorkerJobs.size > 0;
    }

    const recovered = activeJobs.some((j) => j.status === "PROCESSING")
      ? await recoverStuckGithubSyncJobs({ clock: deps.clock, config: workerConfig })
      : 0;

    const availableSlots = Math.max(0, workerConfig.maxConcurrentJobs - inFlightWorkerJobs.size);
    if (availableSlots > 0) {
      const pendingJobs =
        recovered > 0
          ? await prisma.backgroundJob.findMany({
              where: { type: "GITHUB_SYNC", status: "PENDING" },
              orderBy: { createdAt: "asc" },
              take: availableSlots,
              select: { id: true },
            })
          : activeJobs.filter((j) => j.status === "PENDING").slice(0, availableSlots);
      for (const job of pendingJobs) {
        enqueueGithubSyncJob(job.id, deps);
      }
    }
    return true;
  } catch (err) {
    console.error("[github.worker] Poll error:", err);
    return inFlightWorkerJobs.size > 0;
  }
};

export const startGithubSyncWorker = (deps: GithubWorkerDependencies = {}): void => {
  if (workerStarted) return;
  workerStarted = true;
  activeWorkerDeps = deps;
  wakeRequested = false;
  void runPollCycle();
};

export const stopGithubSyncWorker = (): void => {
  workerStarted = false;
  wakeRequested = false;
  activeWorkerDeps = {};
  if (pollTimer) {
    clearTimeout(pollTimer);
    pollTimer = null;
  }
};
