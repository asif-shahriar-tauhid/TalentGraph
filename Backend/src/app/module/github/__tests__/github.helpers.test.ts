import "../../../../test/setup";
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { prisma } from "../../../lib/prisma";
import { AppError } from "../../../utils/AppError";
import { computeQuotaWindow, parseNextLinkHeader, parseRepoUrl } from "../github.helpers";
import { GithubService } from "../github.service";
import { GithubValidation } from "../github.validation";

describe("parseRepoUrl", () => {
  it("canonicalises valid GitHub repo URLs", () => {
    for (const input of [
      "https://github.com/Octo-Cat/Hello-World",
      "https://github.com/octo-cat/hello-world/",
      "https://www.github.com/octo-cat/hello-world.git",
      "  https://github.com/octo-cat/hello-world  ",
    ]) {
      assert.equal(parseRepoUrl(input)?.url, "https://github.com/octo-cat/hello-world", input);
    }
    assert.equal(parseRepoUrl("https://github.com/o/r")?.owner, "o");
  });

  it("rejects anything that is not a plain github.com owner/repo URL", () => {
    for (const input of [
      "http://github.com/o/r",
      "https://evil.com/o/r",
      "https://github.com.evil.com/o/r",
      "https://github.com/o",
      "https://github.com/o/r/tree/main",
      "https://github.com/-bad/r",
      "https://github.com/o/..",
      "javascript:alert(1)",
      "not a url",
      "",
    ]) {
      assert.equal(parseRepoUrl(input), null, input);
    }
  });
});

describe("repository selection validation", () => {
  it("normalises URLs and strips client-supplied evidence fields", () => {
    const parsed = GithubValidation.selectRepositoriesZodSchema.safeParse({
      repositories: [
        {
          repoName: "r",
          repoUrl: "https://github.com/Octo/R/",
          isSelected: true,
          stargazers: 999999,
          languages: { Rust: 1 },
          dependencies: { x: "1" },
          lastCommitAt: "2030-01-01",
        },
      ],
    });
    assert.equal(parsed.success, true);
    if (parsed.success) {
      const repo = parsed.data.repositories[0]!;
      assert.equal(repo.repoUrl, "https://github.com/octo/r");
      assert.deepEqual(Object.keys(repo).sort(), ["isSelected", "repoName", "repoUrl"]);
    }
  });

  it("rejects non-GitHub URLs and oversized batches", () => {
    assert.equal(
      GithubValidation.selectRepositoriesZodSchema.safeParse({
        repositories: [{ repoName: "r", repoUrl: "https://evil.com/o/r", isSelected: true }],
      }).success,
      false,
    );
    const many = Array.from({ length: 51 }, (_, i) => ({
      repoName: `r${i}`,
      repoUrl: `https://github.com/o/r${i}`,
      isSelected: true,
    }));
    assert.equal(GithubValidation.selectRepositoriesZodSchema.safeParse({ repositories: many }).success, false);
  });
});

describe("computeQuotaWindow", () => {
  const next = new Date("2026-12-31T18:00:00.000Z");
  const now = new Date("2026-12-10T00:00:00.000Z");

  it("keeps the count inside an open window", () => {
    const w = computeQuotaWindow(2, new Date("2026-12-31T18:00:00.000Z"), now, next);
    assert.deepEqual({ expired: w.expired, used: w.used }, { expired: false, used: 2 });
  });

  it("resets when the window expired or was never set", () => {
    assert.equal(computeQuotaWindow(3, new Date("2026-12-01T00:00:00.000Z"), now, next).used, 0);
    const fresh = computeQuotaWindow(3, null, now, next);
    assert.equal(fresh.used, 0);
    assert.equal(fresh.resetAt.getTime(), next.getTime());
  });
});

describe("parseNextLinkHeader", () => {
  it("extracts rel=\"next\" targeting api.github.com", () => {
    const header =
      '<https://api.github.com/user/repos?page=2>; rel="next", <https://api.github.com/user/repos?page=5>; rel="last"';
    assert.equal(parseNextLinkHeader(header), "https://api.github.com/user/repos?page=2");
  });

  it("ignores missing rel=next or non-GitHub hosts", () => {
    assert.equal(parseNextLinkHeader(null), null);
    assert.equal(parseNextLinkHeader('<https://api.github.com/user/repos?page=1>; rel="prev"'), null);
    assert.equal(parseNextLinkHeader('<https://evil.example.com/repos?page=2>; rel="next"'), null);
  });
});

describe("GithubService.getPublicRepositories", () => {
  const origUserFind = prisma.user.findUnique;
  const origUserUpdate = prisma.user.update;
  const origFetch = globalThis.fetch;

  afterEach(() => {
    (prisma.user as any).findUnique = origUserFind;
    (prisma.user as any).update = origUserUpdate;
    globalThis.fetch = origFetch;
  });

  it("paginates Link headers across multiple pages", async () => {
    (prisma.user as any).findUnique = async () => ({
      id: "u1",
      name: "Dev",
      isDeleted: false,
      githubToken: "gho_valid",
      candidateProfile: { id: "cp1", links: {}, githubRepos: [] },
    });

    let calls = 0;
    globalThis.fetch = (async () => {
      calls += 1;
      if (calls === 1) {
        return new Response(
          JSON.stringify([
            {
              name: "repo-1",
              html_url: "https://github.com/dev/repo-1",
              stargazers_count: 3,
              updated_at: "2026-11-01T00:00:00Z",
            },
          ]),
          {
            status: 200,
            headers: {
              "content-type": "application/json",
              link: '<https://api.github.com/user/repos?page=2>; rel="next"',
            },
          },
        );
      }
      return new Response(
        JSON.stringify([
          {
            name: "repo-2",
            html_url: "https://github.com/dev/repo-2",
            stargazers_count: 5,
            updated_at: "2026-11-02T00:00:00Z",
          },
        ]),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }) as typeof fetch;

    const repos = await GithubService.getPublicRepositories("u1");
    assert.equal(calls, 2);
    assert.deepEqual(
      repos.map((r) => r.repoName),
      ["repo-1", "repo-2"],
    );
  });

  it("clears revoked githubToken on 401 and throws 502", async () => {
    let cleared = false;
    (prisma.user as any).findUnique = async () => ({
      id: "u1",
      name: "Dev",
      isDeleted: false,
      githubToken: "gho_revoked",
      candidateProfile: { id: "cp1", links: {}, githubRepos: [] },
    });
    (prisma.user as any).update = async ({ data }: any) => {
      if (data.githubToken === null) cleared = true;
      return {};
    };
    globalThis.fetch = (async () => new Response("Bad credentials", { status: 401 })) as typeof fetch;

    await assert.rejects(
      GithubService.getPublicRepositories("u1"),
      (e: AppError) => e.statusCode === 502,
    );
    assert.equal(cleared, true);
  });

  it("throws 429 on GitHub rate limit when no cached repos exist, and falls back when cached", async () => {
    (prisma.user as any).findUnique = async () => ({
      id: "u1",
      name: "Dev",
      isDeleted: false,
      githubToken: null,
      candidateProfile: { id: "cp1", links: { github: "https://github.com/dev" }, githubRepos: [] },
    });
    globalThis.fetch = (async () =>
      new Response("rate limit", {
        status: 403,
        headers: { "x-ratelimit-remaining": "0" },
      })) as typeof fetch;

    const originalWarn = console.warn;
    console.warn = () => {};
    try {
      await assert.rejects(
        GithubService.getPublicRepositories("u1"),
        (e: AppError) => e.statusCode === 429,
      );

      (prisma.user as any).findUnique = async () => ({
        id: "u1",
        name: "Dev",
        isDeleted: false,
        githubToken: null,
        candidateProfile: {
          id: "cp1",
          links: { github: "https://github.com/dev" },
          githubRepos: [
            {
              id: "r1",
              repoName: "cached-repo",
              repoUrl: "https://github.com/dev/cached-repo",
              isSelected: true,
              stargazers: 1,
              languages: {},
              dependencies: {},
              lastCommitAt: new Date("2026-11-01T00:00:00Z"),
              lastSyncCommitSha: null,
            },
          ],
        },
      });

      const cached = await GithubService.getPublicRepositories("u1");
      assert.equal(cached.length, 1);
      assert.equal(cached[0]?.repoName, "cached-repo");
    } finally {
      console.warn = originalWarn;
    }
  });
});

describe("GithubService.selectRepositories", () => {
  const origUserFind = prisma.user.findUnique;
  const origRepoFindMany = prisma.gitHubRepo.findMany;
  const origTransaction = prisma.$transaction;
  const origFetch = globalThis.fetch;

  afterEach(() => {
    (prisma.user as any).findUnique = origUserFind;
    (prisma.gitHubRepo as any).findMany = origRepoFindMany;
    (prisma as any).$transaction = origTransaction;
    globalThis.fetch = origFetch;
  });

  it("allows selecting a public repo owned by another user/org when the candidate has authored commits", async () => {
    (prisma.user as any).findUnique = async () => ({
      id: "u1",
      name: "Dev",
      isDeleted: false,
      githubId: "12345",
      githubToken: "gho_valid",
      candidateProfile: { id: "cp1", name: "Dev", links: {} },
    });
    (prisma.gitHubRepo as any).findMany = async () => [];

    let upsertedRepoUrl = "";
    (prisma as any).$transaction = async (cb: (tx: any) => Promise<any>) =>
      cb({
        $queryRaw: async () => [],
        gitHubRepo: {
          upsert: async ({ create }: any) => {
            upsertedRepoUrl = create.repoUrl;
            return { id: "repo-row-1", ...create };
          },
          count: async () => 1,
        },
      });

    let checkedCommits = false;
    globalThis.fetch = (async (input: string | URL) => {
      const url = String(input);
      if (url === "https://api.github.com/user") {
        return new Response(JSON.stringify({ id: 12345, login: "dev-user" }), { status: 200 });
      }
      if (url === "https://api.github.com/repos/acme-org/shared-api") {
        return new Response(
          JSON.stringify({
            name: "shared-api",
            private: false,
            stargazers_count: 42,
            updated_at: "2026-12-01T00:00:00Z",
            owner: { login: "acme-org" },
          }),
          { status: 200 },
        );
      }
      if (url === "https://api.github.com/repos/acme-org/shared-api/languages") {
        return new Response(JSON.stringify({ TypeScript: 5000 }), { status: 200 });
      }
      if (
        url ===
        "https://api.github.com/repos/acme-org/shared-api/commits?author=dev-user&per_page=1"
      ) {
        checkedCommits = true;
        return new Response(JSON.stringify([{ sha: "abc123" }]), { status: 200 });
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    }) as typeof fetch;

    const result = await GithubService.selectRepositories("u1", {
      repositories: [
        {
          repoName: "shared-api",
          repoUrl: "https://github.com/acme-org/shared-api",
          isSelected: true,
        },
      ],
    });

    assert.equal(checkedCommits, true);
    assert.equal(upsertedRepoUrl, "https://github.com/acme-org/shared-api");
    assert.equal(result.length, 1);
  });

  it("rejects (403) selecting another user's public repo when no authored commits are found", async () => {
    (prisma.user as any).findUnique = async () => ({
      id: "u1",
      name: "Dev",
      isDeleted: false,
      githubId: "12345",
      githubToken: "gho_valid",
      candidateProfile: { id: "cp1", name: "Dev", links: {} },
    });
    (prisma.gitHubRepo as any).findMany = async () => [];

    globalThis.fetch = (async (input: string | URL) => {
      const url = String(input);
      if (url === "https://api.github.com/user") {
        return new Response(JSON.stringify({ id: 12345, login: "dev-user" }), { status: 200 });
      }
      if (url === "https://api.github.com/repos/other/repo") {
        return new Response(
          JSON.stringify({
            name: "repo",
            private: false,
            stargazers_count: 10,
            updated_at: "2026-12-01T00:00:00Z",
            owner: { login: "other" },
          }),
          { status: 200 },
        );
      }
      if (url === "https://api.github.com/repos/other/repo/languages") {
        return new Response(JSON.stringify({ TypeScript: 1000 }), { status: 200 });
      }
      if (
        url ===
        "https://api.github.com/repos/other/repo/commits?author=dev-user&per_page=1"
      ) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    }) as typeof fetch;

    await assert.rejects(
      GithubService.selectRepositories("u1", {
        repositories: [
          {
            repoName: "repo",
            repoUrl: "https://github.com/other/repo",
            isSelected: true,
          },
        ],
      }),
      (e: AppError) => e.statusCode === 403,
    );
  });

  it("rejects (400) selecting a private repository", async () => {
    (prisma.user as any).findUnique = async () => ({
      id: "u1",
      name: "Dev",
      isDeleted: false,
      githubId: "12345",
      githubToken: "gho_valid",
      candidateProfile: { id: "cp1", name: "Dev", links: {} },
    });
    (prisma.gitHubRepo as any).findMany = async () => [];

    globalThis.fetch = (async (input: string | URL) => {
      const url = String(input);
      if (url === "https://api.github.com/user") {
        return new Response(JSON.stringify({ id: 12345, login: "dev-user" }), { status: 200 });
      }
      if (url === "https://api.github.com/repos/dev-user/secret-repo") {
        return new Response(
          JSON.stringify({
            name: "secret-repo",
            private: true,
            stargazers_count: 0,
            updated_at: "2026-12-01T00:00:00Z",
            owner: { login: "dev-user" },
          }),
          { status: 200 },
        );
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    }) as typeof fetch;

    await assert.rejects(
      GithubService.selectRepositories("u1", {
        repositories: [
          {
            repoName: "secret-repo",
            repoUrl: "https://github.com/dev-user/secret-repo",
            isSelected: true,
          },
        ],
      }),
      (e: AppError) =>
        e.statusCode === 400 &&
        e.message ===
          "Only public repositories can be selected for skill verification.",
    );
  });
});
