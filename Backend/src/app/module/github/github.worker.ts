import { Prisma } from "../../../generated/prisma/client";
import { LlmAdapter } from "../../lib/llmAdapter";
import { prisma } from "../../lib/prisma";
import { decryptToken } from "../../lib/tokenCrypto";
import { computeDeterministicMatch } from "../application/application.helpers";
import {
  DIGEST_PIPELINE_VERSION,
  type ICanonicalSkillRecord,
  type IHunkEntry,
  type IRepoDigest,
  type IRepoGitMetricsInput,
  type IRepoHardFacts,
  RUBRIC_VERSION,
  STUCK_SYNC_TIMEOUT_MS,
  aggregateCandidateSkillsFromDigests,
  buildRepoExtractionPrompts,
  detectCandidateSkills,
  extractAuthoredLanguages,
  extractHunksFromUnifiedPatch,
  extractRepoStackHints,
  formatBlameFileAsHunks,
  formatSoloFileAsHunks,
  isIgnoredRepoFile,
  isRepoTestFile,
  repoExtractionResponseSchema,
  sampleSpreadCommits,
  scoreSoloFilePriority,
  selectDiverseFiles,
  selectManifestPaths,
  validateAndScoreRepoExtraction,
} from "./github.evidence";
import {
  MONTHLY_SYNC_LIMIT,
  computeQuotaWindow,
  extractGithubUsername,
  getDhakaMonthDetails,
  parseRepoUrl,
} from "./github.helpers";

const GITHUB_HEADERS = {
  "User-Agent": "TalentGraph-Backend",
  Accept: "application/vnd.github+json",
};

const MAX_SOLO_FILES = 10;
const MAX_TEAM_COMMITS = 18;
const MAX_TEAM_FILES = 10;
const COMMIT_DETAIL_CONCURRENCY = 5;
const GRAPHQL_BLAME_BATCH_SIZE = 5;
const WORKER_POLL_INTERVAL_MS = 15_000;

const DIFF_SIGNAL_PATTERN =
  /(?:async |await |transaction|Promise|fetch\(|export |class |function |try \{|catch|throw |if \(|for \(|while \(|switch \(|reduce\(|crypto|SELECT |CREATE |=> \{)/;

const inFlightJobIds = new Set<string>();
let pollTimer: NodeJS.Timeout | null = null;

class GithubReauthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GithubReauthError";
  }
}

interface IGithubRepoApiResponse {
  name: string;
  private: boolean;
  fork: boolean;
  default_branch: string;
  stargazers_count: number;
  pushed_at?: string;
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
  owner: string;
  repo: string;
  headCommitSha: string;
  filePaths: string[];
  token: string;
}): Promise<Map<string, IGraphqlFileBlameData>> => {
  const result = new Map<string, IGraphqlFileBlameData>();
  if (params.filePaths.length === 0) return result;

  const batchPaths = params.filePaths.slice(0, GRAPHQL_BLAME_BATCH_SIZE);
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
    const res = await fetch("https://api.github.com/graphql", {
      method: "POST",
      headers: {
        ...GITHUB_HEADERS,
        Authorization: `Bearer ${params.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ query, variables }),
      signal: AbortSignal.timeout(20_000),
    });

    if (!res.ok) return result;

    const payload = (await res.json()) as {
      data?: {
        repository?: Record<string, unknown> & {
          headCommit?: Record<string, unknown>;
        };
      };
    };

    const repoNode = payload.data?.repository;
    if (!repoNode) return result;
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
  } catch {
    return result;
  }

  return result;
};

const ghFetch = (url: string, token: string | null, timeoutMs = 15_000) =>
  fetch(url, {
    headers: {
      ...GITHUB_HEADERS,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    signal: AbortSignal.timeout(timeoutMs),
  });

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
  owner: string,
  repo: string,
  filePath: string,
  ref: string,
  token: string | null,
): Promise<string | null> => {
  const encodedPath = filePath
    .split("/")
    .map((s) => encodeURIComponent(s))
    .join("/");
  const res = await ghFetch(
    `https://api.github.com/repos/${owner}/${repo}/contents/${encodedPath}?ref=${encodeURIComponent(ref)}`,
    token,
  );
  if (!res.ok) return null;

  const body = (await res.json()) as {
    encoding?: string;
    content?: string;
    type?: string;
  };
  if (body.type !== "file" || !body.content) return null;

  if (body.encoding === "base64") {
    return Buffer.from(body.content.replace(/\n/g, ""), "base64").toString("utf8");
  }
  return body.content;
};

const resolveCandidateGithubIdentity = async (params: {
  userId: string;
  encryptedToken: string | null;
  storedGithubId: string | null;
  profileLinks: unknown;
}): Promise<{ token: string | null; login: string; githubNumericId: string | null }> => {
  const token = decryptToken(params.encryptedToken);
  let login: string | null = null;
  let githubNumericId: string | null = params.storedGithubId;

  if (token) {
    const res = await ghFetch("https://api.github.com/user", token, 10_000);
    if (res.status === 401 || res.status === 403) {
      await prisma.user.update({
        where: { id: params.userId },
        data: { githubToken: null },
      });
      throw new GithubReauthError(
        "GITHUB_REAUTH_REQUIRED: Your GitHub token expired or was revoked. Please reconnect GitHub and retry (no sync quota used).",
      );
    }
    if (res.ok) {
      const data = (await res.json()) as { login?: string; id?: number };
      if (data.login) login = data.login;
      if (data.id !== undefined) githubNumericId = String(data.id);
    }
  }

  if (!login && params.profileLinks && typeof params.profileLinks === "object" && !Array.isArray(params.profileLinks)) {
    const gh = (params.profileLinks as Record<string, unknown>).github;
    if (typeof gh === "string") login = extractGithubUsername(gh);
  }

  if (!login) {
    throw new GithubReauthError(
      "GITHUB_REAUTH_REQUIRED: Connect your GitHub account before syncing repositories.",
    );
  }

  return { token, login, githubNumericId };
};

const updateJobProgress = async (
  jobId: string,
  basePayload: Record<string, unknown>,
  progress: {
    stage: string;
    totalRepos: number;
    completedRepos: number;
    cachedRepos: number;
    currentRepo: string | null;
    warnings: string[];
  },
) => {
  await prisma.backgroundJob.update({
    where: { id: jobId },
    data: {
      payload: {
        ...basePayload,
        progress,
      } as Prisma.InputJsonValue,
    },
  });
};

const analyzeSingleRepository = async (params: {
  repoRecord: {
    id: string;
    repoName: string;
    repoUrl: string;
    lastSyncCommitSha: string | null;
    repoDigest: Prisma.JsonValue | null;
    digestRubricVersion: string | null;
  };
  token: string | null;
  login: string;
  githubNumericId: string | null;
  canonicalSkills: ICanonicalSkillRecord[];
}): Promise<{ digest: IRepoDigest; fromCache: boolean }> => {
  const parsed = parseRepoUrl(params.repoRecord.repoUrl);
  if (!parsed) {
    throw new Error(`Invalid repository URL: ${params.repoRecord.repoUrl}`);
  }

  const repoRes = await ghFetch(
    `https://api.github.com/repos/${parsed.owner}/${parsed.repo}`,
    params.token,
  );
  if (repoRes.status === 401) {
    throw new GithubReauthError(
      "GITHUB_REAUTH_REQUIRED: GitHub authorization failed while reading repository metadata.",
    );
  }
  if (!repoRes.ok) {
    throw new Error(
      `GitHub returned HTTP ${repoRes.status} for ${parsed.owner}/${parsed.repo}`,
    );
  }

  const repoData = (await repoRes.json()) as IGithubRepoApiResponse;
  if (repoData.private) {
    throw new Error(
      `Repository "${params.repoRecord.repoName}" is private. Only public repositories can be verified.`,
    );
  }

  // Fetch default branch HEAD SHA for checkpoint comparison
  const branchRes = await ghFetch(
    `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/branches/${encodeURIComponent(repoData.default_branch)}`,
    params.token,
  );
  if (!branchRes.ok) {
    throw new Error(
      `Could not read default branch "${repoData.default_branch}" for ${params.repoRecord.repoName}.`,
    );
  }
  const branchData = (await branchRes.json()) as { commit?: { sha?: string } };
  const headCommitSha = branchData.commit?.sha;
  if (!headCommitSha) {
    throw new Error(`Repository "${params.repoRecord.repoName}" has no commits.`);
  }

  // Per-Repo Checkpointing: reuse cached digest (0 LLM calls!) if HEAD SHA & pipeline version match
  if (
    params.repoRecord.lastSyncCommitSha === headCommitSha &&
    params.repoRecord.digestRubricVersion === DIGEST_PIPELINE_VERSION &&
    isValidRepoDigest(params.repoRecord.repoDigest)
  ) {
    return { digest: params.repoRecord.repoDigest, fromCache: true };
  }

  // 1 lightweight metadata call for BOTH Solo & Team repos to collect commit/span/recency metrics
  const [authoredCommitsRes, allCommitsRes, contributorsRes, languagesRes] =
    await Promise.all([
      ghFetch(
        `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/commits?author=${encodeURIComponent(params.login)}&per_page=100`,
        params.token,
      ),
      ghFetch(
        `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/commits?per_page=30`,
        params.token,
      ),
      ghFetch(
        `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/contributors?per_page=15`,
        params.token,
      ),
      ghFetch(
        `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/languages`,
        params.token,
      ),
    ]);

  const authoredCommitsRaw: IGithubCommitListItem[] = authoredCommitsRes.ok
    ? ((await authoredCommitsRes.json()) as IGithubCommitListItem[])
    : [];
  const allCommitsRaw: IGithubCommitListItem[] = allCommitsRes.ok
    ? ((await allCommitsRes.json()) as IGithubCommitListItem[])
    : [];
  const contributorsRaw: Array<{ id?: number; login?: string; type?: string }> =
    contributorsRes.ok
      ? ((await contributorsRes.json()) as Array<{
          id?: number;
          login?: string;
          type?: string;
        }>)
      : [];
  const languages: Record<string, number> = languagesRes.ok
    ? ((await languagesRes.json()) as Record<string, number>)
    : {};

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

  // Strict Solo Repo verification: non-fork + exactly 1 human contributor matching candidate's GitHub identity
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
      analyzedAt: new Date().toISOString(),
      scoredByModel: "none",
      provider: "none",
      isFallbackScored: false,
      isSoloRepo: false,
      warnings,
      repoSummary: "No candidate-authored commits found on the default branch.",
      gitMetrics: {
        candidateCommits: 0,
        totalRepoCommits: allCommitsRaw.length,
        activeSpanDays: 0,
        lastAuthoredAt: null,
        authoredLinesTotal: 0,
        authoredFilesCount: 0,
      },
      skills: [],
    };

    await prisma.gitHubRepo.update({
      where: { id: params.repoRecord.id },
      data: {
        lastSyncCommitSha: headCommitSha,
        repoDigest: emptyDigest as unknown as Prisma.InputJsonValue,
        digestRubricVersion: DIGEST_PIPELINE_VERSION,
        lastSyncedAt: new Date(),
        languages: languages as Prisma.InputJsonValue,
        stargazers: repoData.stargazers_count,
        lastCommitAt: repoData.pushed_at ? new Date(repoData.pushed_at) : new Date(),
      },
    });
    return { digest: emptyDigest, fromCache: false };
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

  // Fetch repository tree at HEAD for BOTH Solo & Team repos so manifest dependencies are always captured
  const treeRes = await ghFetch(
    `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/git/trees/${encodeURIComponent(headCommitSha)}?recursive=1`,
    params.token,
  );
  const treeData = treeRes.ok
    ? ((await treeRes.json()) as IGithubTreeResponse)
    : { tree: [] };
  const blobs = (treeData.tree ?? []).filter((item) => item.type === "blob");

  const allBlobPaths = blobs.map((b) => b.path);
  const selectedManifestPaths = selectManifestPaths(allBlobPaths, 6);
  const fetchedManifests = (
    await Promise.all(
      selectedManifestPaths.map(async (mfPath) => {
        try {
          const content = await fetchFileContentAtRef(
            parsed.owner,
            parsed.repo,
            mfPath,
            headCommitSha,
            params.token,
          );
          return content ? { path: mfPath, content } : null;
        } catch {
          return null;
        }
      }),
    )
  ).filter((m): m is { path: string; content: string } => m !== null);

  for (const mf of fetchedManifests) {
    dependencies.push(...extractDependenciesFromFile(mf.path, mf.content));
  }
  dependencies = [...new Set(dependencies)].slice(0, 50);
  const repoStackHints = extractRepoStackHints(fetchedManifests, allBlobPaths);

  if (isSoloRepo) {
    // Path A: Verified Solo Repo -> diverse file selection across monorepo/stack folders
    const rankedFiles = blobs
      .map((b) => ({
        path: b.path,
        size: b.size,
        score: scoreSoloFilePriority(b.path, b.size),
      }))
      .filter((f) => f.score > 0)
      .sort((a, b) => b.score - a.score);

    const selectedFiles = selectDiverseFiles(rankedFiles, MAX_SOLO_FILES, 2);

    const soloFileHunkGroups: IHunkEntry[][] = [];
    for (const file of selectedFiles) {
      const content = await fetchFileContentAtRef(
        parsed.owner,
        parsed.repo,
        file.path,
        headCommitSha,
        params.token,
      );
      if (!content) continue;
      const fileHunks = formatSoloFileAsHunks({
        repoUrl: params.repoRecord.repoUrl,
        commitSha: headCommitSha,
        filePath: file.path,
        content,
        nextHunkIndex,
      });
      if (fileHunks.length > 0) {
        soloFileHunkGroups.push(fileHunks);
        authoredFiles.add(file.path);
        const realNonEmptyLines = content
          .split(/\r?\n/)
          .filter((line) => line.trim().length > 0).length;
        authoredLinesTotal += realNonEmptyLines;
      }
    }

    // Round-robin by window tier (tier 0 of every file first, then tier 1, then tier 2)
    hunks.push(...packHunkGroupsRoundRobin(soloFileHunkGroups));
  } else {
    // Path B: Team or Forked Repo -> Hybrid File-Centric + Batched GitHub GraphQL Blame
    const targetCommits = sampleSpreadCommits(authoredNonMerge, MAX_TEAM_COMMITS);

    const commitDetails: Array<{
      sha: string;
      detail: IGithubCommitDetailResponse;
    }> = [];
    for (let i = 0; i < targetCommits.length; i += COMMIT_DETAIL_CONCURRENCY) {
      const batch = targetCommits.slice(i, i + COMMIT_DETAIL_CONCURRENCY);
      const batchResults = await Promise.all(
        batch.map(async (commit) => {
          const detailRes = await ghFetch(
            `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/commits/${encodeURIComponent(commit.sha)}`,
            params.token,
          );
          if (!detailRes.ok) return null;
          const detail = (await detailRes.json()) as IGithubCommitDetailResponse;
          return { sha: commit.sha, detail };
        }),
      );
      for (const item of batchResults) {
        if (item) commitDetails.push(item);
      }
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
        const volumeBoost = Math.min(
          35,
          Math.log10(stat.totalAdditions + 1) * 15,
        );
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
      MAX_TEAM_FILES,
      2,
    );

    const blameByPath = new Map<string, IGraphqlFileBlameData>();
    if (params.token && selectedTeamFiles.length > 0) {
      for (
        let i = 0;
        i < selectedTeamFiles.length;
        i += GRAPHQL_BLAME_BATCH_SIZE
      ) {
        const batchPaths = selectedTeamFiles
          .slice(i, i + GRAPHQL_BLAME_BATCH_SIZE)
          .map((f) => f.path);
        const batchBlame = await fetchGraphqlBlameBatch({
          owner: parsed.owner,
          repo: parsed.repo,
          headCommitSha,
          filePaths: batchPaths,
          token: params.token,
        });
        for (const [filePath, data] of batchBlame.entries()) {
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

          for (
            let ln = range.startingLine;
            ln <= range.endingLine;
            ln += 1
          ) {
            authoredLineNumbers.add(ln);
          }
        }
      }

      const minBlameThreshold = Math.min(
        10,
        Math.floor(stat.totalAdditions * 0.25),
      );
      const shouldFallbackToDiff =
        !params.token ||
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
    totalRepoCommits: Math.max(allCommitsRaw.length, authoredNonMerge.length),
    activeSpanDays,
    lastAuthoredAt: latestDate,
    authoredLinesTotal,
    authoredFilesCount: authoredFiles.size,
    isSoloRepo,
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
      analyzedAt: new Date().toISOString(),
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

    await prisma.gitHubRepo.update({
      where: { id: params.repoRecord.id },
      data: {
        lastSyncCommitSha: headCommitSha,
        repoDigest: noCodeDigest as unknown as Prisma.InputJsonValue,
        digestRubricVersion: DIGEST_PIPELINE_VERSION,
        lastSyncedAt: new Date(),
        languages: languages as Prisma.InputJsonValue,
        dependencies: dependencies as unknown as Prisma.InputJsonValue,
        stargazers: repoData.stargazers_count,
        lastCommitAt: repoData.pushed_at ? new Date(repoData.pushed_at) : new Date(),
      },
    });
    return { digest: noCodeDigest, fromCache: false };
  }

  const testFilePaths = new Set<string>();
  for (const b of blobs) {
    if (isRepoTestFile(b.path)) {
      testFilePaths.add(b.path.replace(/\\/g, "/"));
    }
  }
  for (const h of hunks) {
    if (isRepoTestFile(h.filePath)) {
      testFilePaths.add(h.filePath.replace(/\\/g, "/"));
    }
  }

  const authoredLanguages = extractAuthoredLanguages(hunks);
  const repoFacts: IRepoHardFacts | undefined =
    treeRes.ok || testFilePaths.size > 0
      ? {
          hasTestFiles: testFilePaths.size > 0,
          testFileCount: testFilePaths.size,
          authoredHunkCount: hunks.length,
          totalCodeFiles: Math.max(
            blobs.filter((b) => scoreSoloFilePriority(b.path) > 0).length,
            authoredFiles.size,
          ),
          authoredLanguages,
          testFilePaths: [...testFilePaths],
          detectedSkills: detectCandidateSkills(hunks),
          repoStackHints,
        }
      : undefined;

  const prompts = buildRepoExtractionPrompts({
    repoName: repoData.name,
    repoUrl: params.repoRecord.repoUrl,
    languages,
    dependencies,
    canonicalSkills: params.canonicalSkills,
    hunks,
    repoFacts,
  });

  const llmResult = await LlmAdapter.generateStructuredJson({
    task: "extraction",
    systemPrompt: prompts.systemPrompt,
    userPrompt: prompts.userPrompt,
    compactUserPrompt: prompts.compactUserPrompt,
    schema: repoExtractionResponseSchema,
    temperature: 0,
    maxOutputTokens: 8192,
  });

  const validated = validateAndScoreRepoExtraction({
    repoName: repoData.name,
    repoUrl: params.repoRecord.repoUrl,
    extraction: llmResult.data,
    hunks,
    canonicalSkills: params.canonicalSkills,
    gitMetrics: gitMetricsInput,
    repoFacts,
  });

  const digest: IRepoDigest = {
    rubricVersion: RUBRIC_VERSION,
    repoName: repoData.name,
    repoUrl: params.repoRecord.repoUrl,
    headCommitSha,
    analyzedAt: new Date().toISOString(),
    scoredByModel: llmResult.model,
    provider: llmResult.provider,
    isFallbackScored: llmResult.isFallbackScored,
    isSoloRepo,
    warnings,
    repoSummary: llmResult.data.repoSummary,
    gitMetrics: {
      candidateCommits: gitMetricsInput.candidateCommits,
      totalRepoCommits: gitMetricsInput.totalRepoCommits,
      activeSpanDays: gitMetricsInput.activeSpanDays,
      lastAuthoredAt: latestDate ? latestDate.toISOString() : null,
      authoredLinesTotal: gitMetricsInput.authoredLinesTotal,
      authoredFilesCount: gitMetricsInput.authoredFilesCount,
    },
    skills: validated.skills,
  };

  // Per-Repo Checkpoint: persisted immediately so partial failures never waste completed LLM calls
  await prisma.gitHubRepo.update({
    where: { id: params.repoRecord.id },
    data: {
      repoName: repoData.name,
      lastSyncCommitSha: headCommitSha,
      repoDigest: digest as unknown as Prisma.InputJsonValue,
      digestRubricVersion: DIGEST_PIPELINE_VERSION,
      lastSyncedAt: new Date(),
      languages: languages as Prisma.InputJsonValue,
      dependencies: dependencies as unknown as Prisma.InputJsonValue,
      stargazers: repoData.stargazers_count,
      lastCommitAt: repoData.pushed_at ? new Date(repoData.pushed_at) : new Date(),
    },
  });

  return { digest, fromCache: false };
};

export const recoverStuckGithubSyncJobs = async (): Promise<number> => {
  const cutoff = new Date(Date.now() - STUCK_SYNC_TIMEOUT_MS);
  const result = await prisma.backgroundJob.updateMany({
    where: {
      type: "GITHUB_SYNC",
      status: "PROCESSING",
      updatedAt: { lt: cutoff },
    },
    data: {
      status: "FAILED",
      errorSummary:
        "Sync timed out after 10 minutes and was automatically released. No monthly quota was deducted.",
    },
  });
  return result.count;
};

export const processGithubSyncJob = async (jobId: string): Promise<void> => {
  if (inFlightJobIds.has(jobId)) return;
  inFlightJobIds.add(jobId);

  try {
    // Atomically claim PENDING -> PROCESSING so two workers can never run the same job
    const claimed = await prisma.backgroundJob.updateMany({
      where: { id: jobId, type: "GITHUB_SYNC", status: "PENDING" },
      data: { status: "PROCESSING", errorSummary: null },
    });
    if (claimed.count === 0) return;

    const job = await prisma.backgroundJob.findUnique({ where: { id: jobId } });
    if (!job || !job.correlationId) return;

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
      await prisma.backgroundJob.update({
        where: { id: jobId },
        data: { status: "FAILED", errorSummary: "Candidate profile no longer exists." },
      });
      return;
    }

    const selectedRepos = profile.githubRepos.slice(0, 6);
    if (selectedRepos.length === 0) {
      await prisma.backgroundJob.update({
        where: { id: jobId },
        data: { status: "FAILED", errorSummary: "No selected public repositories found." },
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
      profileLinks: profile.links,
    });

    const digests: IRepoDigest[] = [];
    const allWarnings: string[] = [];
    let cachedRepos = 0;

    for (let i = 0; i < selectedRepos.length; i += 1) {
      const repo = selectedRepos[i]!;
      await updateJobProgress(jobId, basePayload, {
        stage: `Analyzing ${repo.repoName} (${i + 1}/${selectedRepos.length})`,
        totalRepos: selectedRepos.length,
        completedRepos: i,
        cachedRepos,
        currentRepo: repo.repoName,
        warnings: allWarnings,
      });

      const { digest, fromCache } = await analyzeSingleRepository({
        repoRecord: repo,
        token: identity.token,
        login: identity.login,
        githubNumericId: identity.githubNumericId,
        canonicalSkills,
      });

      if (fromCache) cachedRepos += 1;
      allWarnings.push(...digest.warnings);
      digests.push(digest);
    }

    await updateJobProgress(jobId, basePayload, {
      stage: "Aggregating verified skills and updating SkillGraph",
      totalRepos: selectedRepos.length,
      completedRepos: selectedRepos.length,
      cachedRepos,
      currentRepo: null,
      warnings: allWarnings,
    });

    const aggregatedSkills = aggregateCandidateSkillsFromDigests(digests);
    const syncedSkillIds = new Set(aggregatedSkills.map((s) => s.skillId));
    const now = new Date();
    const { nextResetDate } = getDhakaMonthDetails(now);

    // Atomic final commit: replace GITHUB_REPO evidence, clean orphan skills, deduct monthly quota
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "CandidateProfile" WHERE "id" = ${profile.id} FOR UPDATE`;

      const existingCandidateSkills = await tx.candidateSkill.findMany({
        where: { candidateId: profile.id },
        include: { evidence: { select: { id: true, type: true, extractedScore: true } } },
      });
      const existingBySkillId = new Map(
        existingCandidateSkills.map((cs) => [cs.skillId, cs]),
      );

      // 1. Remove previous GITHUB_REPO evidence for this candidate before writing fresh verified evidence
      if (existingCandidateSkills.length > 0) {
        await tx.evidence.deleteMany({
          where: {
            candidateSkillId: { in: existingCandidateSkills.map((cs) => cs.id) },
            type: "GITHUB_REPO",
          },
        });
      }

      // 2. Upsert every newly verified GitHub skill + its evidence rows
      for (const item of aggregatedSkills) {
        const upserted = await tx.candidateSkill.upsert({
          where: {
            candidateId_skillId: {
              candidateId: profile.id,
              skillId: item.skillId,
            },
          },
          update: {
            overallScore: item.overallScore,
            dossier: item.dossier as unknown as Prisma.InputJsonValue,
            scoredByModel: item.scoredByModel,
            isFallbackScored: item.isFallbackScored,
            rubricVersion: item.rubricVersion,
            lastSyncedAt: now,
          },
          create: {
            candidateId: profile.id,
            skillId: item.skillId,
            overallScore: item.overallScore,
            dossier: item.dossier as unknown as Prisma.InputJsonValue,
            scoredByModel: item.scoredByModel,
            isFallbackScored: item.isFallbackScored,
            rubricVersion: item.rubricVersion,
            lastSyncedAt: now,
          },
        });

        await tx.evidence.createMany({
          data: item.evidences.map((ev) => ({
            candidateSkillId: upserted.id,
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
          })),
        });
      }

      // 3. Orphan Ghost-Skill Cleanup for deselected repos
      for (const existing of existingBySkillId.values()) {
        if (syncedSkillIds.has(existing.skillId)) continue;
        const nonGithubEvidence = existing.evidence.filter(
          (e) => e.type !== "GITHUB_REPO",
        );
        if (nonGithubEvidence.length === 0) {
          await tx.candidateSkill.delete({ where: { id: existing.id } });
        } else {
          const fallbackScore = Math.max(
            ...nonGithubEvidence.map((e) => e.extractedScore),
          );
          await tx.candidateSkill.update({
            where: { id: existing.id },
            data: {
              overallScore: fallbackScore,
              dossier: Prisma.DbNull,
              lastSyncedAt: now,
            },
          });
        }
      }

      // 4. Refresh matchScore & perSkillBreakdown snapshots on active non-rejected Applications
      const activeApplications = await tx.application.findMany({
        where: {
          candidateId: profile.id,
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
          where: { candidateId: profile.id },
          select: {
            skillId: true,
            overallScore: true,
            evidence: {
              select: { type: true },
            },
          },
        });

        for (const app of activeApplications) {
          const { matchScore, perSkillBreakdown } = computeDeterministicMatch(
            app.job.requirements,
            freshCandidateSkills,
          );
          await tx.application.update({
            where: { id: app.id },
            data: {
              matchScore,
              perSkillBreakdown: perSkillBreakdown as unknown as Prisma.InputJsonValue,
            },
          });
        }
      }

      // 5. Deduct monthly sync quota ONLY on full completion
      const lockedProfile = await tx.candidateProfile.findUniqueOrThrow({
        where: { id: profile.id },
      });
      const window = computeQuotaWindow(
        lockedProfile.githubSyncCount,
        lockedProfile.githubSyncResetAt,
        now,
        nextResetDate,
      );
      const nextCount = Math.min(MONTHLY_SYNC_LIMIT, window.used + 1);

      await tx.candidateProfile.update({
        where: { id: profile.id },
        data: {
          githubSyncCount: nextCount,
          githubSyncResetAt: window.resetAt,
        },
      });

      // 6. Mark BackgroundJob COMPLETED
      await tx.backgroundJob.update({
        where: { id: jobId },
        data: {
          status: "COMPLETED",
          errorSummary: null,
          payload: {
            ...basePayload,
            progress: {
              stage: "Completed",
              totalRepos: selectedRepos.length,
              completedRepos: selectedRepos.length,
              cachedRepos,
              currentRepo: null,
              warnings: allWarnings,
            },
            summary: {
              verifiedSkillsCount: aggregatedSkills.length,
              reposAnalyzed: selectedRepos.length,
              reposFromCache: cachedRepos,
              warnings: allWarnings,
              completedAt: now.toISOString(),
            },
          } as Prisma.InputJsonValue,
        },
      });
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Unexpected error during GitHub sync.";
    console.error(`[github.worker] Job ${jobId} failed:`, message);

    await prisma.backgroundJob
      .update({
        where: { id: jobId },
        data: {
          status: "FAILED",
          errorSummary: message.slice(0, 500),
          retryCount: { increment: 1 },
        },
      })
      .catch(() => {});
  } finally {
    inFlightJobIds.delete(jobId);
  }
};

export const enqueueGithubSyncJob = (jobId: string): void => {
  setImmediate(() => {
    void processGithubSyncJob(jobId);
  });
};

export const pollPendingGithubSyncJobs = async (): Promise<void> => {
  try {
    await recoverStuckGithubSyncJobs();
    const pendingJobs = await prisma.backgroundJob.findMany({
      where: { type: "GITHUB_SYNC", status: "PENDING" },
      orderBy: { createdAt: "asc" },
      take: 3,
      select: { id: true },
    });
    for (const job of pendingJobs) {
      enqueueGithubSyncJob(job.id);
    }
  } catch (err) {
    console.error("[github.worker] Poll error:", err);
  }
};

export const startGithubSyncWorker = (): void => {
  if (pollTimer) return;
  void pollPendingGithubSyncJobs();
  pollTimer = setInterval(() => {
    void pollPendingGithubSyncJobs();
  }, WORKER_POLL_INTERVAL_MS);
  pollTimer.unref();
};

export const stopGithubSyncWorker = (): void => {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
};