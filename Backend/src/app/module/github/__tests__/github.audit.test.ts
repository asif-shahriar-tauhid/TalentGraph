import "../../../../test/setup";
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
  auditUnverifiedGithubEvidence,
  type IAuditCandidateRow,
} from "../../../../../scripts/audit-unverified-github-evidence";
import { prisma } from "../../../lib/prisma";
import { encryptToken } from "../../../lib/tokenCrypto";
import { FakeGitHub } from "../../../../test/fakes";

describe("Dry-run script: audit-unverified-github-evidence", () => {
  const origUserUpdate = prisma.user.update;
  let ghRestore: (() => void) | null = null;

  afterEach(() => {
    (prisma.user as any).update = origUserUpdate;
    if (ghRestore) {
      ghRestore();
      ghRestore = null;
    }
  });

  it("flags candidates with unprovable GitHub evidence and never writes to the database", async () => {
    const fakeGh = new FakeGitHub();
    ghRestore = fakeGh.install().restore;

    let dbWriteCalled = false;
    (prisma.user as any).update = async () => {
      dbWriteCalled = true;
      return {};
    };

    const rows: IAuditCandidateRow[] = [
      // 1. Missing OAuth completely (spoofed via profile.links.github)
      {
        id: "cand-no-oauth",
        userId: "u-no-oauth",
        name: "Spoofer",
        user: { id: "u-no-oauth", email: "spoofer@test.dev", githubId: null, githubToken: null },
        skills: [
          {
            evidence: [
              {
                id: "ev-1",
                sourceUrl: "https://github.com/torvalds/linux/blob/abc/init/main.c#L1-L10",
                metadata: { repoUrl: "https://github.com/torvalds/linux" },
              },
            ],
          },
        ],
      },
      // 2. Stored githubId mismatches live GitHub /user id (1001)
      {
        id: "cand-mismatch",
        userId: "u-mismatch",
        name: "Mismatch",
        user: {
          id: "u-mismatch",
          email: "mismatch@test.dev",
          githubId: "99999",
          githubToken: encryptToken("gho_tok"),
        },
        skills: [
          {
            evidence: [
              {
                id: "ev-2",
                sourceUrl: "https://github.com/octocat/repo-a",
                metadata: { repoUrl: "https://github.com/octocat/repo-a" },
              },
            ],
          },
        ],
      },
      // 3. Valid OAuth (1001 / octocat), owns repo-a, but has foreign repo-b with 0 authored commits
      {
        id: "cand-mixed",
        userId: "u-mixed",
        name: "Mixed",
        user: {
          id: "u-mixed",
          email: "mixed@test.dev",
          githubId: "1001",
          githubToken: encryptToken("gho_tok"),
        },
        skills: [
          {
            evidence: [
              {
                id: "ev-3",
                sourceUrl: "https://github.com/octocat/own-repo/blob/main/index.ts",
                metadata: { repoUrl: "https://github.com/octocat/own-repo" },
              },
              {
                id: "ev-4",
                sourceUrl: "https://github.com/someone-else/stolen-repo/blob/main/app.ts",
                metadata: { repoUrl: "https://github.com/someone-else/stolen-repo" },
              },
            ],
          },
        ],
      },
      // 4. Valid OAuth (1001 / octocat), owns all repos -> must NOT be flagged
      {
        id: "cand-clean",
        userId: "u-clean",
        name: "Clean",
        user: {
          id: "u-clean",
          email: "clean@test.dev",
          githubId: "1001",
          githubToken: encryptToken("gho_tok"),
        },
        skills: [
          {
            evidence: [
              {
                id: "ev-5",
                sourceUrl: "https://github.com/octocat/legit/blob/main/a.ts",
                metadata: { repoUrl: "https://github.com/octocat/legit" },
              },
            ],
          },
        ],
      },
    ];

    const summary = await auditUnverifiedGithubEvidence({
      loadCandidatesWithGithubEvidence: async () => rows,
      hasAuthoredCommit: async (owner, repo) =>
        owner === "someone-else" && repo === "stolen-repo" ? "none" : "authored",
    });

    assert.equal(summary.dryRun, true);
    assert.equal(summary.mode, "live");
    assert.equal(summary.scannedCandidates, 4);
    assert.equal(summary.flaggedCandidates, 3);
    assert.equal(summary.flaggedEvidenceRows, 3);
    assert.deepEqual(
      summary.candidates.map((c) => [c.candidateId, c.unverifiedRepos.map((r) => r.reason)]),
      [
        ["cand-no-oauth", ["MISSING_OAUTH"]],
        ["cand-mismatch", ["IDENTITY_MISMATCH"]],
        ["cand-mixed", ["NO_AUTHORED_COMMITS_PROVEN"]],
      ],
    );
    assert.equal(dbWriteCalled, false, "dry-run must never mutate the database");

    // Even if token is 401 revoked, dry-run must NEVER revoke/clear githubToken in DB
    fakeGh.enqueueFault({ mode: "httpError", status: 401 });
    const revokedSummary = await auditUnverifiedGithubEvidence({
      loadCandidatesWithGithubEvidence: async () => [rows[3]!],
    });
    assert.equal(revokedSummary.flaggedCandidates, 1);
    assert.equal(revokedSummary.candidates[0]!.unverifiedRepos[0]!.reason, "TOKEN_REVOKED");
    assert.equal(dbWriteCalled, false, "dry-run must never clear githubToken even on 401");
  });
});
