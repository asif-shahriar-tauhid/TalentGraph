import "../../../../test/setup";
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { prisma } from "../../../lib/prisma";
import { encryptToken } from "../../../lib/tokenCrypto";
import { AppError } from "../../../utils/AppError";
import { FakeGitHub } from "../../../../test/fakes";
import { GithubIdentityError, GithubIdentityVerifier } from "../github.identity";
import { GithubService } from "../github.service";
import { GithubValidation } from "../github.validation";
import { resolveCandidateGithubIdentity } from "../github.worker";

describe("Finding 1: GitHub Identity Verification & Ownership Spoofing", () => {
  const origUserFind = prisma.user.findUnique;
  const origUserUpdate = prisma.user.update;
  const origRepoFindMany = prisma.gitHubRepo.findMany;
  const origTransaction = prisma.$transaction;
  let ghRestore: (() => void) | null = null;

  afterEach(() => {
    (prisma.user as any).findUnique = origUserFind;
    (prisma.user as any).update = origUserUpdate;
    (prisma.gitHubRepo as any).findMany = origRepoFindMany;
    (prisma as any).$transaction = origTransaction;
    ghRestore?.();
    ghRestore = null;
  });

  it("rejects selecting repos when user has no OAuth githubId/githubToken even if profile.links.github is set", async () => {
    const fakeGh = new FakeGitHub();
    fakeGh.setDefaultUser({ id: 777, login: "torvalds", name: "Linus" });
    fakeGh.setDefaultRepos([
      {
        id: 1,
        name: "linux",
        full_name: "torvalds/linux",
        html_url: "https://github.com/torvalds/linux",
        description: "kernel",
        language: "C",
        stargazers_count: 180000,
        forks_count: 50000,
        private: false,
        default_branch: "master",
        owner: { login: "torvalds" },
        updated_at: "2026-01-01T00:00:00Z",
        pushed_at: "2026-01-01T00:00:00Z",
      },
    ]);
    ghRestore = fakeGh.install().restore;

    (prisma.user as any).findUnique = async () => ({
      id: "attacker-1",
      name: "Attacker",
      isDeleted: false,
      githubId: null,
      githubToken: null,
      candidateProfile: {
        id: "cp-attacker",
        name: "Attacker",
        links: { github: "https://github.com/torvalds" },
      },
    });
    (prisma.gitHubRepo as any).findMany = async () => [];
    (prisma as any).$transaction = async (cb: (tx: any) => Promise<any>) =>
      cb({
        $queryRaw: async () => [],
        gitHubRepo: {
          upsert: async ({ create }: any) => ({ id: "spoofed", ...create }),
          count: async () => 1,
        },
      });

    await assert.rejects(
      GithubService.selectRepositories("attacker-1", {
        repositories: [
          {
            repoName: "linux",
            repoUrl: "https://github.com/torvalds/linux",
            isSelected: true,
          },
        ],
      }),
      (e: AppError) => e instanceof AppError && e.statusCode === 400,
    );
  });

  it("rejects selecting repos when live GitHub /user id does not match stored user.githubId", async () => {
    const fakeGh = new FakeGitHub();
    fakeGh.setDefaultUser({ id: 99999, login: "wrong-person", name: "Wrong" });
    fakeGh.setDefaultRepos([
      {
        id: 2,
        name: "demo",
        full_name: "wrong-person/demo",
        html_url: "https://github.com/wrong-person/demo",
        description: null,
        language: "TypeScript",
        stargazers_count: 1,
        forks_count: 0,
        private: false,
        default_branch: "main",
        owner: { login: "wrong-person" },
        updated_at: "2026-01-01T00:00:00Z",
        pushed_at: "2026-01-01T00:00:00Z",
      },
    ]);
    ghRestore = fakeGh.install().restore;

    (prisma.user as any).findUnique = async () => ({
      id: "u-mismatch",
      name: "Candidate",
      isDeleted: false,
      githubId: "12345",
      githubToken: encryptToken("gho_mismatched"),
      candidateProfile: { id: "cp-1", name: "Candidate", links: {} },
    });
    (prisma.gitHubRepo as any).findMany = async () => [];
    (prisma as any).$transaction = async (cb: (tx: any) => Promise<any>) =>
      cb({
        $queryRaw: async () => [],
        gitHubRepo: {
          upsert: async ({ create }: any) => ({ id: "r1", ...create }),
          count: async () => 1,
        },
      });

    await assert.rejects(
      GithubService.selectRepositories("u-mismatch", {
        repositories: [
          {
            repoName: "demo",
            repoUrl: "https://github.com/wrong-person/demo",
            isSelected: true,
          },
        ],
      }),
      (e: AppError) => e instanceof AppError && e.statusCode === 403,
    );
  });

  it("rechecks ownership when re-selecting an already-stored GitHubRepo row", async () => {
    const fakeGh = new FakeGitHub();
    fakeGh.setDefaultUser({ id: 12345, login: "dev-user", name: "Dev" });
    fakeGh.setDefaultRepos([
      {
        id: 3,
        name: "stolen-repo",
        full_name: "someone-else/stolen-repo",
        html_url: "https://github.com/someone-else/stolen-repo",
        description: null,
        language: "TypeScript",
        stargazers_count: 50,
        forks_count: 5,
        private: false,
        default_branch: "main",
        owner: { login: "someone-else" },
        updated_at: "2026-01-01T00:00:00Z",
        pushed_at: "2026-01-01T00:00:00Z",
      },
    ]);
    fakeGh.setDefaultCommits("someone-else/stolen-repo", []);
    ghRestore = fakeGh.install().restore;

    (prisma.user as any).findUnique = async () => ({
      id: "u1",
      name: "Dev",
      isDeleted: false,
      githubId: "12345",
      githubToken: encryptToken("gho_valid"),
      candidateProfile: { id: "cp1", name: "Dev", links: {} },
    });
    // Repo row already exists in DB (e.g., legacy or deselected)
    (prisma.gitHubRepo as any).findMany = async () => [
      {
        id: "existing-row",
        candidateId: "cp1",
        repoName: "stolen-repo",
        repoUrl: "https://github.com/someone-else/stolen-repo",
        isSelected: false,
      },
    ];
    (prisma as any).$transaction = async (cb: (tx: any) => Promise<any>) =>
      cb({
        $queryRaw: async () => [],
        gitHubRepo: {
          upsert: async ({ create }: any) => ({ id: "existing-row", ...create }),
          count: async () => 1,
        },
      });

    await assert.rejects(
      GithubService.selectRepositories("u1", {
        repositories: [
          {
            repoName: "stolen-repo",
            repoUrl: "https://github.com/someone-else/stolen-repo",
            isSelected: true,
          },
        ],
      }),
      (e: AppError) => e instanceof AppError && e.statusCode === 403,
    );
  });

  it("fails closed with a retryable error on GitHub /user 502 outage instead of falling back to profile.links.github", async () => {
    const fakeGh = new FakeGitHub();
    fakeGh.setRoute("/user", { mode: "httpError", status: 502 });
    ghRestore = fakeGh.install().restore;

    (prisma.user as any).findUnique = async () => ({
      id: "u1",
      name: "Dev",
      isDeleted: false,
      githubId: "12345",
      githubToken: encryptToken("gho_valid"),
      candidateProfile: {
        id: "cp1",
        name: "Dev",
        links: { github: "https://github.com/dev-user" },
      },
    });
    (prisma.gitHubRepo as any).findMany = async () => [];
    (prisma as any).$transaction = async (cb: (tx: any) => Promise<any>) =>
      cb({
        $queryRaw: async () => [],
        gitHubRepo: {
          upsert: async ({ create }: any) => ({ id: "r1", ...create }),
          count: async () => 1,
        },
      });

    await assert.rejects(
      GithubService.selectRepositories("u1", {
        repositories: [
          {
            repoName: "demo",
            repoUrl: "https://github.com/dev-user/demo",
            isSelected: true,
          },
        ],
      }),
      (e: AppError) => e instanceof AppError && (e.statusCode === 502 || e.statusCode === 503),
    );
  });

  it("BVA: validates repository selection batch count min-1..max+1 and bad inputs", () => {
    const makeRepos = (n: number) =>
      Array.from({ length: n }, (_, i) => ({
        repoName: `repo-${i}`,
        repoUrl: `https://github.com/octocat/repo-${i}`,
        isSelected: true,
      }));

    // min-1 = 0 -> reject
    assert.equal(GithubValidation.selectRepositoriesZodSchema.safeParse({ repositories: [] }).success, false);
    // min = 1 -> accept
    assert.equal(GithubValidation.selectRepositoriesZodSchema.safeParse({ repositories: makeRepos(1) }).success, true);
    // min+1 = 2 -> accept
    assert.equal(GithubValidation.selectRepositoriesZodSchema.safeParse({ repositories: makeRepos(2) }).success, true);
    // max-1 = 49 -> accept
    assert.equal(GithubValidation.selectRepositoriesZodSchema.safeParse({ repositories: makeRepos(49) }).success, true);
    // max = 50 -> accept
    assert.equal(GithubValidation.selectRepositoriesZodSchema.safeParse({ repositories: makeRepos(50) }).success, true);
    // max+1 = 51 -> reject
    assert.equal(GithubValidation.selectRepositoriesZodSchema.safeParse({ repositories: makeRepos(51) }).success, false);

    // empty, null, wrong type, unicode URL
    for (const bad of [
      {},
      { repositories: null },
      { repositories: "not-an-array" },
      { repositories: [{ repoName: "", repoUrl: "https://github.com/octocat/r", isSelected: true }] },
      { repositories: [{ repoName: "r", repoUrl: "https://github.com/octocat/r", isSelected: "yes" }] },
      { repositories: [{ repoName: "r", repoUrl: "https://github.com/оctocat/r", isSelected: true }] }, // Cyrillic о
    ]) {
      assert.equal(GithubValidation.selectRepositoriesZodSchema.safeParse(bad).success, false, JSON.stringify(bad));
    }
  });

  it("GithubIdentityVerifier handles 401 token revoke vs retryable 403/429/502/timeout/malformedBody", async () => {
    const fakeGh = new FakeGitHub();
    ghRestore = fakeGh.install().restore;

    const revokedUsers: string[] = [];
    const verifier = new GithubIdentityVerifier({
      timeoutMs: 40,
      onRevokedToken: async (userId) => {
        revokedUsers.push(userId);
      },
    });

    const input = {
      userId: "u-verify",
      storedGithubId: "1001",
      encryptedToken: encryptToken("gho_secret"),
    };

    // 200 happy path with matching id
    const ok = await verifier.verify(input);
    assert.equal(ok.login, "octocat");
    assert.equal(ok.githubNumericId, "1001");

    // 401 revokes token, non-retryable
    fakeGh.enqueueFault({ mode: "httpError", status: 401 });
    await assert.rejects(
      verifier.verify(input),
      (e: GithubIdentityError) => e instanceof GithubIdentityError && e.code === "TOKEN_REVOKED" && !e.retryable,
    );
    assert.deepEqual(revokedUsers, ["u-verify"]);

    // 403, 429, 502, timeout, malformedBody all fail closed with retryable=true and DO NOT revoke token
    for (const fault of [
      { mode: "httpError", status: 403 } as const,
      { mode: "httpError", status: 429 } as const,
      { mode: "httpError", status: 502 } as const,
      { mode: "timeout", delayMs: 200 } as const,
      { mode: "malformedBody", status: 200, rawBody: '{"id":' } as const,
    ]) {
      fakeGh.enqueueFault(fault);
      await assert.rejects(
        verifier.verify(input),
        (e: GithubIdentityError) => e instanceof GithubIdentityError && e.code === "OUTAGE" && e.retryable,
      );
    }
    assert.equal(revokedUsers.length, 1, "transient/rate-limit errors must never clear githubToken");
  });

  it("github.worker resolveCandidateGithubIdentity requires verified OAuth and preserves retryable outages", async () => {
    const fakeGh = new FakeGitHub();
    ghRestore = fakeGh.install().restore;

    const ok = await resolveCandidateGithubIdentity({
      userId: "u-worker",
      storedGithubId: "1001",
      encryptedToken: encryptToken("gho_worker"),
    });
    assert.equal(ok.login, "octocat");
    assert.equal(ok.githubNumericId, "1001");

    // Missing OAuth -> non-retryable GithubReauthError
    await assert.rejects(
      resolveCandidateGithubIdentity({
        userId: "u-worker",
        storedGithubId: null,
        encryptedToken: null,
      }),
      (e: Error) => e.name === "GithubReauthError",
    );

    // GitHub 502 outage -> retryable GithubIdentityError (NOT GithubReauthError)
    fakeGh.enqueueFault({ mode: "httpError", status: 502 });
    await assert.rejects(
      resolveCandidateGithubIdentity({
        userId: "u-worker",
        storedGithubId: "1001",
        encryptedToken: encryptToken("gho_worker"),
      }),
      (e: GithubIdentityError) => e instanceof GithubIdentityError && e.retryable === true,
    );
  });
});
