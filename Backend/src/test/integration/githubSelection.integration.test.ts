import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import { encryptToken } from "../../app/lib/tokenCrypto";
import { MAX_SELECTED_REPOS } from "../../app/module/github/github.evidence";
import { FakeGitHub } from "../fakes";
import { seedCandidate, startTestServer, type TestServerHandle } from "./testHarness";

describe("GitHub Repo Selection Concurrency & BVA Integration (Postgres)", () => {
  let srv: TestServerHandle;
  let fakeGh: FakeGitHub;
  let ghHandle: { restore: () => void };

  before(async () => {
    srv = await startTestServer();
    fakeGh = new FakeGitHub();
    ghHandle = fakeGh.install();
  });

  beforeEach(async () => {
    await srv.resetState();
    fakeGh.reset();
    fakeGh.setDefaultUser({ id: 1001, login: "octocat", name: "Octocat" });
    fakeGh.setDefaultRepos(
      Array.from({ length: 60 }, (_, i) => ({
        id: 7000 + i,
        name: `repo-${i}`,
        full_name: `octocat/repo-${i}`,
        html_url: `https://github.com/octocat/repo-${i}`,
        description: `Repo ${i}`,
        language: "TypeScript",
        stargazers_count: i,
        forks_count: 0,
        private: false,
        default_branch: "main",
        owner: { login: "octocat" },
        updated_at: "2026-01-10T00:00:00.000Z",
        pushed_at: "2026-01-10T00:00:00.000Z",
      })),
    );
    fakeGh.setRoute(/^\/repos\/octocat\/repo-\d+\/languages$/, {
      mode: "ok",
      status: 200,
      body: { TypeScript: 1000 },
    });
  });

  after(async () => {
    ghHandle.restore();
    await srv.close();
  });

  it("BVA: enforces MAX_SELECTED_REPOS (0, 1, 5, 6 allowed; 7 rejected with 400 and no DB mutation)", async () => {
    const candidate = await seedCandidate({
      githubId: "1001",
      githubToken: encryptToken("gho_valid_token"),
    });

    const select = (indices: number[], isSelected = true) =>
      fetch(`${srv.baseUrl}/api/v1/candidate/github/repos/select`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${candidate.accessToken}`,
        },
        body: JSON.stringify({
          repositories: indices.map((i) => ({
            repoName: `repo-${i}`,
            repoUrl: `https://github.com/octocat/repo-${i}`,
            isSelected,
          })),
        }),
      });

    // min = 1
    assert.equal((await select([0])).status, 200);
    // max - 1 = 5
    assert.equal((await select([1, 2, 3, 4])).status, 200);
    // max = 6
    assert.equal((await select([5])).status, 200);
    assert.equal(
      await srv.prisma.gitHubRepo.count({ where: { candidateId: candidate.profile.id, isSelected: true } }),
      MAX_SELECTED_REPOS,
    );

    // max + 1 = 7 -> 400 and DB count unchanged
    const seventh = await select([6]);
    assert.equal(seventh.status, 400);
    assert.equal(
      await srv.prisma.gitHubRepo.count({ where: { candidateId: candidate.profile.id, isSelected: true } }),
      MAX_SELECTED_REPOS,
    );

    // deselect all -> 0 selected allowed
    assert.equal((await select([0, 1, 2, 3, 4, 5], false)).status, 200);
    assert.equal(
      await srv.prisma.gitHubRepo.count({ where: { candidateId: candidate.profile.id, isSelected: true } }),
      0,
    );
  });

  it("STRESS: 50 concurrent selections never exceed MAX_SELECTED_REPOS=6 under FOR UPDATE row lock", async () => {
    const candidate = await seedCandidate({
      githubId: "1001",
      githubToken: encryptToken("gho_valid_token"),
    });

    const responses = await Promise.all(
      Array.from({ length: 50 }, (_, i) =>
        fetch(`${srv.baseUrl}/api/v1/candidate/github/repos/select`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${candidate.accessToken}`,
          },
          body: JSON.stringify({
            repositories: [
              {
                repoName: `repo-${i}`,
                repoUrl: `https://github.com/octocat/repo-${i}`,
                isSelected: true,
              },
            ],
          }),
        }).then((r) => r.status),
      ),
    );

    const okCount = responses.filter((s) => s === 200).length;
    const badCount = responses.filter((s) => s === 400).length;
    assert.equal(okCount, MAX_SELECTED_REPOS, `expected exactly 6 successes, got statuses=${JSON.stringify(responses)}`);
    assert.equal(badCount, 50 - MAX_SELECTED_REPOS);

    const dbSelected = await srv.prisma.gitHubRepo.count({
      where: { candidateId: candidate.profile.id, isSelected: true },
    });
    assert.equal(dbSelected, MAX_SELECTED_REPOS);
  });
});
