import "dotenv/config";
import { pathToFileURL } from "node:url";
import { prisma } from "../src/app/lib/prisma";
import { parseRepoUrl } from "../src/app/module/github/github.helpers";
import {
  GithubIdentityError,
  GithubIdentityVerifier,
  type VerifiedGithubIdentity,
} from "../src/app/module/github/github.identity";

export interface IUnverifiedRepoFinding {
  repoUrl: string;
  evidenceCount: number;
  reason:
    | "MISSING_OAUTH"
    | "INVALID_REPO_URL"
    | "IDENTITY_MISMATCH"
    | "TOKEN_REVOKED"
    | "IDENTITY_CHECK_FAILED"
    | "NO_AUTHORED_COMMITS_PROVEN"
    | "REPO_CHECK_FAILED";
  detail: string;
}

export interface IUnverifiedCandidateReport {
  candidateId: string;
  userId: string;
  email: string;
  name: string;
  hasGithubId: boolean;
  hasGithubToken: boolean;
  totalGithubEvidenceCount: number;
  unverifiedRepos: IUnverifiedRepoFinding[];
}

export interface IAuditSummary {
  dryRun: true;
  mode: "live" | "offline";
  scannedCandidates: number;
  flaggedCandidates: number;
  flaggedEvidenceRows: number;
  candidates: IUnverifiedCandidateReport[];
}

export interface IAuditCandidateRow {
  id: string;
  userId: string;
  name: string;
  user: {
    id: string;
    email: string;
    githubId: string | null;
    githubToken: string | null;
  };
  skills: Array<{
    evidence: Array<{
      id: string;
      sourceUrl: string;
      metadata: unknown;
    }>;
  }>;
}

export interface IAuditDependencies {
  loadCandidatesWithGithubEvidence: () => Promise<IAuditCandidateRow[]>;
  verifyIdentity?: (params: {
    userId: string;
    storedGithubId: string | null;
    encryptedToken: string | null;
  }) => Promise<VerifiedGithubIdentity>;
  hasAuthoredCommit?: (
    owner: string,
    repo: string,
    login: string,
    token: string,
  ) => Promise<"authored" | "none" | "error">;
  offline?: boolean;
}

const GITHUB_HEADERS = {
  "User-Agent": "TalentGraph-Ownership-Audit",
  Accept: "application/vnd.github+json",
};

const extractEvidenceRepoUrl = (ev: { sourceUrl: string; metadata: unknown }): string => {
  const meta =
    ev.metadata && typeof ev.metadata === "object"
      ? (ev.metadata as Record<string, unknown>)
      : null;
  if (meta && typeof meta.repoUrl === "string" && meta.repoUrl.trim().length > 0) {
    return meta.repoUrl.trim();
  }
  const match = ev.sourceUrl.match(/^https?:\/\/(?:www\.)?github\.com\/([^/\s]+)\/([^/\s#?]+)/i);
  if (match) {
    return `https://github.com/${match[1]}/${match[2]!.replace(/\.git$/i, "")}`;
  }
  return ev.sourceUrl.trim();
};

const defaultHasAuthoredCommit = async (
  owner: string,
  repo: string,
  login: string,
  token: string,
): Promise<"authored" | "none" | "error"> => {
  try {
    const res = await fetch(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commits?author=${encodeURIComponent(login)}&per_page=1`,
      {
        headers: {
          ...GITHUB_HEADERS,
          Authorization: `Bearer ${token}`,
        },
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (!res.ok) return "error";
    const data = await res.json();
    return Array.isArray(data) && data.length > 0 ? "authored" : "none";
  } catch {
    return "error";
  }
};

export const auditUnverifiedGithubEvidence = async (
  deps: IAuditDependencies,
): Promise<IAuditSummary> => {
  const offline = Boolean(deps.offline);
  // Strictly read-only verifier: no-op onRevokedToken so dry-run never writes to DB.
  const readOnlyVerifier = new GithubIdentityVerifier({
    onRevokedToken: async () => {},
  });
  const verifyIdentity =
    deps.verifyIdentity ?? ((params) => readOnlyVerifier.verify(params));
  const hasAuthoredCommit = deps.hasAuthoredCommit ?? defaultHasAuthoredCommit;

  const candidates = await deps.loadCandidatesWithGithubEvidence();
  const flagged: IUnverifiedCandidateReport[] = [];
  let flaggedEvidenceRows = 0;

  for (const candidate of candidates) {
    const repoCounts = new Map<string, number>();
    let totalEvidence = 0;
    for (const skill of candidate.skills) {
      for (const ev of skill.evidence) {
        totalEvidence += 1;
        const repoUrl = extractEvidenceRepoUrl(ev);
        repoCounts.set(repoUrl, (repoCounts.get(repoUrl) ?? 0) + 1);
      }
    }
    if (totalEvidence === 0) continue;

    const hasGithubId = Boolean(candidate.user.githubId?.trim());
    const hasGithubToken = Boolean(candidate.user.githubToken?.trim());
    const unverifiedRepos: IUnverifiedRepoFinding[] = [];

    if (!hasGithubId || !hasGithubToken) {
      for (const [repoUrl, evidenceCount] of repoCounts) {
        unverifiedRepos.push({
          repoUrl,
          evidenceCount,
          reason: "MISSING_OAUTH",
          detail: "Candidate lacks stored GitHub OAuth githubId and/or githubToken.",
        });
      }
    } else if (offline) {
      for (const [repoUrl, evidenceCount] of repoCounts) {
        if (!parseRepoUrl(repoUrl)) {
          unverifiedRepos.push({
            repoUrl,
            evidenceCount,
            reason: "INVALID_REPO_URL",
            detail: "Stored evidence URL is not a canonical github.com owner/repo URL.",
          });
        }
      }
    } else {
      let identity: VerifiedGithubIdentity | null = null;
      let identityFailure: {
        reason: IUnverifiedRepoFinding["reason"];
        detail: string;
      } | null = null;

      try {
        identity = await verifyIdentity({
          userId: candidate.user.id,
          storedGithubId: candidate.user.githubId,
          encryptedToken: candidate.user.githubToken,
        });
      } catch (err) {
        if (err instanceof GithubIdentityError) {
          identityFailure = {
            reason:
              err.code === "ID_MISMATCH"
                ? "IDENTITY_MISMATCH"
                : err.code === "TOKEN_REVOKED"
                  ? "TOKEN_REVOKED"
                  : "IDENTITY_CHECK_FAILED",
            detail: err.message,
          };
        } else {
          identityFailure = {
            reason: "IDENTITY_CHECK_FAILED",
            detail: err instanceof Error ? err.message : "Unknown identity check error",
          };
        }
      }

      if (identityFailure || !identity) {
        for (const [repoUrl, evidenceCount] of repoCounts) {
          unverifiedRepos.push({
            repoUrl,
            evidenceCount,
            reason: identityFailure?.reason ?? "IDENTITY_CHECK_FAILED",
            detail: identityFailure?.detail ?? "Identity could not be verified.",
          });
        }
      } else {
        for (const [repoUrl, evidenceCount] of repoCounts) {
          const parsed = parseRepoUrl(repoUrl);
          if (!parsed) {
            unverifiedRepos.push({
              repoUrl,
              evidenceCount,
              reason: "INVALID_REPO_URL",
              detail: "Stored evidence URL is not a canonical github.com owner/repo URL.",
            });
            continue;
          }
          if (parsed.owner.toLowerCase() === identity.login.toLowerCase()) {
            continue;
          }
          const authored = await hasAuthoredCommit(
            parsed.owner,
            parsed.repo,
            identity.login,
            identity.token,
          );
          if (authored === "none") {
            unverifiedRepos.push({
              repoUrl,
              evidenceCount,
              reason: "NO_AUTHORED_COMMITS_PROVEN",
              detail: `Verified login '${identity.login}' does not own ${parsed.owner}/${parsed.repo} and has 0 authored commits.`,
            });
          } else if (authored === "error") {
            unverifiedRepos.push({
              repoUrl,
              evidenceCount,
              reason: "REPO_CHECK_FAILED",
              detail: `Could not verify authorship for '${identity.login}' on ${parsed.owner}/${parsed.repo}.`,
            });
          }
        }
      }
    }

    if (unverifiedRepos.length > 0) {
      flaggedEvidenceRows += unverifiedRepos.reduce((sum, r) => sum + r.evidenceCount, 0);
      flagged.push({
        candidateId: candidate.id,
        userId: candidate.userId,
        email: candidate.user.email,
        name: candidate.name,
        hasGithubId,
        hasGithubToken,
        totalGithubEvidenceCount: totalEvidence,
        unverifiedRepos,
      });
    }
  }

  return {
    dryRun: true,
    mode: offline ? "offline" : "live",
    scannedCandidates: candidates.length,
    flaggedCandidates: flagged.length,
    flaggedEvidenceRows,
    candidates: flagged,
  };
};

const runCli = async () => {
  const offline = process.argv.includes("--offline");
  try {
    const summary = await auditUnverifiedGithubEvidence({
      offline,
      loadCandidatesWithGithubEvidence: () =>
        prisma.candidateProfile.findMany({
          where: {
            skills: {
              some: {
                evidence: {
                  some: { type: "GITHUB_REPO" },
                },
              },
            },
          },
          select: {
            id: true,
            userId: true,
            name: true,
            user: {
              select: {
                id: true,
                email: true,
                githubId: true,
                githubToken: true,
              },
            },
            skills: {
              select: {
                evidence: {
                  where: { type: "GITHUB_REPO" },
                  select: {
                    id: true,
                    sourceUrl: true,
                    metadata: true,
                  },
                },
              },
            },
          },
        }),
    });

    process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
  } finally {
    await prisma.$disconnect();
  }
};

const isDirectExecution =
  typeof process.argv[1] === "string" &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectExecution) {
  runCli().catch((err) => {
    console.error("[audit-unverified-github-evidence] Failed:", err);
    process.exit(1);
  });
}
