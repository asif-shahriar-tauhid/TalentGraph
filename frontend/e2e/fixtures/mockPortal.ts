import { expect, type Page, type Route } from "@playwright/test";

const BASE_URL = "http://localhost:3000";

function toBase64Url(value: string): string {
  return Buffer.from(value, "utf8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

export function createUnsignedJwt(role: "CANDIDATE" | "RECRUITER"): string {
  const header = toBase64Url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = toBase64Url(
    JSON.stringify({
      userId: role === "CANDIDATE" ? "user-cand-1" : "user-rec-1",
      email:
        role === "CANDIDATE"
          ? "fasiha@talentgraph.test"
          : "recruiter@talentgraph.test",
      name: role === "CANDIDATE" ? "Fasiha Rahman" : "Tariq Mahmud",
      role,
      exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24,
    }),
  );
  return `${header}.${payload}.e2e-sig`;
}

function jsonOk(route: Route, data: unknown, message = "OK"): Promise<void> {
  return route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({
      success: true,
      statusCode: 200,
      message,
      data,
    }),
  });
}

const CANDIDATE_USER = {
  id: "user-cand-1",
  name: "Fasiha Rahman",
  email: "fasiha@talentgraph.test",
  role: "CANDIDATE",
  status: "ACTIVE",
  emailVerified: true,
  githubId: "gh-1001",
  isGithubConnected: true,
  authProvider: "GITHUB",
  hasPassword: false,
  candidateProfile: {
    id: "cand-prof-1",
    userId: "user-cand-1",
    name: "Fasiha Rahman",
    headline: "Full-Stack TypeScript Engineer",
    subscriptionTier: "FREE",
    githubSyncCount: 1,
    githubSyncResetAt: "2027-01-01T00:00:00.000Z",
    _count: { skills: 2, githubRepos: 1, applications: 1 },
  },
};

const RECRUITER_USER = {
  id: "user-rec-1",
  name: "Tariq Mahmud",
  email: "recruiter@talentgraph.test",
  role: "RECRUITER",
  status: "ACTIVE",
  emailVerified: true,
  authProvider: "CREDENTIAL",
  hasPassword: true,
  recruiterProfile: {
    id: "rec-prof-1",
    userId: "user-rec-1",
    companyId: "comp-1",
    name: "Tariq Mahmud",
    company: {
      id: "comp-1",
      name: "Northstar Labs",
      description: "Evidence-first engineering teams.",
      website: "https://northstar.example",
      verificationStatus: "VERIFIED",
      subscriptionTier: "STARTER",
    },
    _count: { jobs: 1 },
  },
};

const MOCK_JOB = {
  id: "job-1",
  companyId: "comp-1",
  recruiterId: "rec-prof-1",
  title: "Senior Frontend Engineer",
  description: "Build accessible Next.js and TypeScript applications.",
  status: "ACTIVE",
  assessmentId: null,
  workArrangement: "REMOTE",
  location: "Dhaka / Remote",
  jobType: "FULL_TIME",
  experienceLevel: "SENIOR",
  responsibilities: ["Ship performant React interfaces."],
  eligibilityNotes: null,
  closesAt: "2027-01-15T00:00:00.000Z",
  createdAt: "2026-12-20T00:00:00.000Z",
  updatedAt: "2026-12-20T00:00:00.000Z",
  company: {
    id: "comp-1",
    name: "Northstar Labs",
    description: "Engineering tools.",
    website: "https://northstar.example",
    logoUrl: "",
    verificationStatus: "VERIFIED",
  },
  assessment: null,
  requirements: [],
  _count: { applications: 1, requirements: 0 },
};

export async function setupCandidatePortalSession(
  page: Page,
  options: { tourCompleted?: boolean } = {},
): Promise<void> {
  const { tourCompleted = true } = options;

  await page.context().addCookies([
    {
      name: "accessToken",
      value: createUnsignedJwt("CANDIDATE"),
      url: BASE_URL,
      httpOnly: false,
      sameSite: "Lax",
    },
  ]);

  await page.addInitScript((completed: boolean) => {
    if (completed) {
      window.localStorage.setItem("tg_tour_completed_v1_candidate", "true");
    } else {
      window.localStorage.removeItem("tg_tour_completed_v1_candidate");
    }
    window.sessionStorage.removeItem("tg_tour_active_session_v1");

    const disableDevToolsPointer = () => {
      if (document.getElementById("e2e-hide-nextjs-devtools")) return;
      const style = document.createElement("style");
      style.id = "e2e-hide-nextjs-devtools";
      style.textContent = "nextjs-portal { pointer-events: none !important; }";
      (document.head ?? document.documentElement).appendChild(style);
    };
    if (document.head) {
      disableDevToolsPointer();
    } else {
      document.addEventListener("DOMContentLoaded", disableDevToolsPointer, {
        once: true,
      });
    }
  }, tourCompleted);

  await page.route("**/api/v1/**", (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace(/^\/api\/v1/, "");

    if (path === "/auth/me") return jsonOk(route, CANDIDATE_USER);
    if (path === "/candidate/profile") {
      return jsonOk(route, {
        id: "cand-prof-1",
        userId: "user-cand-1",
        name: "Fasiha Rahman",
        email: "fasiha@talentgraph.test",
        imageUrl: "",
        headline: "Full-Stack TypeScript Engineer",
        education: [{ institution: "BUET", degree: "BSc", fieldOfStudy: "CSE" }],
        links: { github: "https://github.com/fasiha" },
        cvUrl: "https://cdn.example/cv/fasiha.pdf",
        subscriptionTier: "FREE",
        syncQuota: {
          total: 3,
          used: 1,
          remaining: 2,
          resetAt: "2027-01-01T00:00:00.000Z",
        },
        verifiedSkills: [
          {
            id: "skill-ts",
            name: "TypeScript",
            category: "Language",
            overallScore: 88,
            evidenceCount: 4,
          },
          {
            id: "skill-react",
            name: "React",
            category: "Frontend",
            overallScore: 84,
            evidenceCount: 3,
          },
        ],
      });
    }
    if (path === "/candidate/cv/status") {
      return jsonOk(route, {
        jobId: "cv-job-1",
        status: "COMPLETED",
        cvUrl: "https://cdn.example/cv/fasiha.pdf",
        errorSummary: null,
        createdAt: "2026-12-20T10:00:00.000Z",
        updatedAt: "2026-12-20T10:02:00.000Z",
      });
    }
    if (path === "/candidate/cv/parsed") {
      return jsonOk(route, { status: "COMPLETED", parsedData: null });
    }
    if (path === "/candidate/github/repos") {
      return jsonOk(route, [
        {
          id: "repo-1",
          repoName: "talentgraph-web",
          repoUrl: "https://github.com/fasiha/talentgraph-web",
          isSelected: true,
          stargazers: 14,
          languages: { TypeScript: 90 },
          dependencies: { react: "19" },
          lastCommitAt: "2026-12-24T08:00:00.000Z",
        },
      ]);
    }
    if (path === "/candidate/github/sync/status") {
      return jsonOk(route, {
        quota: "1 / 3",
        quotaDetails: {
          total: 3,
          used: 1,
          remaining: 2,
          resetAt: "2027-01-01T00:00:00.000Z",
        },
        nextMonthlyResetAt: "2027-01-01T00:00:00.000Z",
        activeJob: null,
      });
    }
    if (path === "/candidate/skillgraph") {
      return jsonOk(route, {
        candidateId: "cand-prof-1",
        totalSkills: 1,
        verifiedSkillsCount: 1,
        nodes: [
          {
            skillId: "skill-ts",
            name: "TypeScript",
            category: "Language",
            aliases: ["ts"],
            overallScore: 88,
            isVerified: true,
            evidenceCount: 4,
            evidenceBreakdown: {
              total: 4,
              CV_PARSED: 1,
              GITHUB_REPO: 3,
              ASSESSMENT_RESULT: 0,
            },
          },
        ],
      });
    }
    if (path === "/candidate/cv-builder/bootstrap") {
      return jsonOk(route, {
        profile: {
          fullName: "Fasiha Rahman",
          headline: "Full-Stack TypeScript Engineer",
          email: "fasiha@talentgraph.test",
          education: [{ institution: "BUET", degree: "BSc", fieldOfStudy: "CSE" }],
          links: { github: "https://github.com/fasiha" },
        },
        profileReadiness: { isComplete: true, missingFields: [] },
        syncedSkills: [{ name: "TypeScript", category: "Language" }],
        repos: [
          {
            id: "repo-1",
            repoName: "talentgraph-web",
            repoUrl: "https://github.com/fasiha/talentgraph-web",
            isSelected: true,
            hasSyncedAnalysis: true,
            lastSyncedAt: "2026-12-24T08:00:00.000Z",
            languages: ["TypeScript"],
            dependencies: ["react"],
            stargazers: 14,
            summaryPreview: "Evidence-first recruitment web app.",
          },
        ],
        quota: {
          tier: "FREE",
          limit: 3,
          used: 1,
          remaining: 2,
          resetAt: "2027-01-01T00:00:00.000Z",
        },
        latestDraft: {
          header: {
            fullName: "Fasiha Rahman",
            headline: "Full-Stack TypeScript Engineer",
            email: "fasiha@talentgraph.test",
            links: [{ label: "GitHub", url: "https://github.com/fasiha" }],
          },
          summary: "Full-stack engineer focused on TypeScript and Next.js.",
          skillGroups: [{ category: "Core", skills: ["TypeScript", "React"] }],
          experience: [],
          projects: [],
          education: [{ institution: "BUET", degree: "BSc", fieldOfStudy: "CSE" }],
          achievements: [],
          languages: [],
          extraLinks: [],
        },
      });
    }
    if (path === "/candidate/applications") {
      return jsonOk(route, []);
    }
    if (path === "/jobs") {
      return jsonOk(route, [MOCK_JOB]);
    }
    if (path === "/notifications") {
      return jsonOk(route, []);
    }
    if (path === "/notifications/unread-count") {
      return jsonOk(route, { unreadCount: 0 });
    }
    if (path === "/payments/entitlements") {
      return jsonOk(route, {
        ownerType: "CANDIDATE",
        tier: "FREE",
        activeSubscription: null,
        payPerJobCreditsRemaining: 0,
        syncQuota: {
          total: 3,
          used: 1,
          remaining: 2,
          resetAt: "2027-01-01T00:00:00.000Z",
        },
      });
    }
    if (path === "/payments/my-payments") {
      return jsonOk(route, []);
    }
    if (path === "/users/me/data") {
      return jsonOk(route, CANDIDATE_USER);
    }

    return jsonOk(route, {});
  });
}

export async function setupRecruiterPortalSession(
  page: Page,
  options: { tourCompleted?: boolean } = {},
): Promise<void> {
  const { tourCompleted = true } = options;

  await page.context().addCookies([
    {
      name: "accessToken",
      value: createUnsignedJwt("RECRUITER"),
      url: BASE_URL,
      httpOnly: false,
      sameSite: "Lax",
    },
  ]);

  await page.addInitScript((completed: boolean) => {
    if (completed) {
      window.localStorage.setItem("tg_tour_completed_v1_recruiter", "true");
    } else {
      window.localStorage.removeItem("tg_tour_completed_v1_recruiter");
    }
    window.sessionStorage.removeItem("tg_tour_active_session_v1");

    const disableDevToolsPointer = () => {
      if (document.getElementById("e2e-hide-nextjs-devtools")) return;
      const style = document.createElement("style");
      style.id = "e2e-hide-nextjs-devtools";
      style.textContent = "nextjs-portal { pointer-events: none !important; }";
      (document.head ?? document.documentElement).appendChild(style);
    };
    if (document.head) {
      disableDevToolsPointer();
    } else {
      document.addEventListener("DOMContentLoaded", disableDevToolsPointer, {
        once: true,
      });
    }
  }, tourCompleted);

  await page.route("**/api/v1/**", (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace(/^\/api\/v1/, "");

    if (path === "/auth/me") return jsonOk(route, RECRUITER_USER);
    if (path === "/recruiter/company") {
      return jsonOk(route, {
        id: "comp-1",
        name: "Northstar Labs",
        description: "Evidence-first engineering teams.",
        website: "https://northstar.example",
        logoUrl: "",
        verificationStatus: "VERIFIED",
        rejectionReason: null,
        subscriptionTier: "STARTER",
        recruiters: [],
        _count: { recruiters: 1, jobs: 1 },
      });
    }
    if (path === "/recruiter/dashboard") {
      return jsonOk(route, {
        summary: {
          activeJobs: 1,
          totalJobs: 1,
          totalApplicants: 1,
          pendingReviews: 0,
          shortlistedCount: 0,
          inPipelineCount: 1,
        },
        pipeline: {
          underReview: 1,
          shortlisted: 0,
          interview: 0,
          rejected: 0,
        },
        throughput: {
          "7D": {
            labels: ["Mon", "Tue"],
            approved: [1, 2],
            flagged: [0, 0],
            approvedTotal: 3,
            flaggedTotal: 0,
          },
          "30D": {
            labels: ["W1", "W2"],
            approved: [3, 4],
            flagged: [0, 1],
            approvedTotal: 7,
            flaggedTotal: 1,
          },
          "90D": {
            labels: ["M1", "M2"],
            approved: [10, 14],
            flagged: [1, 1],
            approvedTotal: 24,
            flaggedTotal: 2,
          },
        },
        recentEvents: [],
      });
    }
    if (path === "/recruiter/jobs") {
      return jsonOk(route, [MOCK_JOB]);
    }
    if (/^\/recruiter\/jobs\/[^/]+\/applicants$/.test(path)) {
      return jsonOk(route, {
        job: {
          id: "job-1",
          title: "Senior Frontend Engineer",
          status: "ACTIVE",
          requirements: [],
        },
        applicants: [],
      });
    }
    if (path === "/recruiter/assessments/templates") {
      return jsonOk(route, []);
    }
    if (path === "/payments/entitlements") {
      return jsonOk(route, {
        ownerType: "COMPANY",
        tier: "STARTER",
        activeSubscription: null,
        payPerJobCreditsRemaining: 1,
        jobSlots: {
          activeJobsCount: 1,
          softLimit: 3,
          payPerJobCreditsRemaining: 1,
          isSoftLimitOnly: true,
        },
      });
    }
    if (path === "/payments/my-payments") return jsonOk(route, []);
    if (path === "/notifications") return jsonOk(route, []);
    if (path === "/notifications/unread-count") {
      return jsonOk(route, { unreadCount: 0 });
    }
    if (path === "/users/sub-recruiters") return jsonOk(route, []);
    if (path === "/users/me/data") return jsonOk(route, RECRUITER_USER);

    return jsonOk(route, {});
  });
}

export async function assertNoHorizontalOverflow(page: Page): Promise<void> {
  const { scrollWidth, innerWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(scrollWidth).toBeLessThanOrEqual(innerWidth + 1);
}

export async function assertSpotlightVisibleAndNonOverlapping(
  page: Page,
): Promise<void> {
  const ring = page.locator(".tg-tour-focus-ring");
  const tooltip = page.locator("[data-tour-tooltip]");

  await expect(ring).toBeVisible();
  await expect(tooltip).toBeVisible();

  const metrics = await page.evaluate(() => {
    const ringEl = document.querySelector(".tg-tour-focus-ring");
    const tipEl = document.querySelector("[data-tour-tooltip]");
    if (!ringEl || !tipEl) return null;
    const r = ringEl.getBoundingClientRect();
    const t = tipEl.getBoundingClientRect();
    const overlapW = Math.max(0, Math.min(r.right, t.right) - Math.max(r.left, t.left));
    const overlapH = Math.max(0, Math.min(r.bottom, t.bottom) - Math.max(r.top, t.top));
    return {
      ring: { top: r.top, left: r.left, right: r.right, bottom: r.bottom, width: r.width, height: r.height },
      viewport: { width: window.innerWidth, height: window.innerHeight },
      overlapArea: overlapW * overlapH,
    };
  });

  expect(metrics).not.toBeNull();
  if (!metrics) return;

  expect(metrics.ring.width).toBeGreaterThanOrEqual(8);
  expect(metrics.ring.height).toBeGreaterThanOrEqual(8);
  expect(metrics.ring.left).toBeGreaterThanOrEqual(0);
  expect(metrics.ring.right).toBeLessThanOrEqual(metrics.viewport.width + 1);
  expect(metrics.ring.top).toBeGreaterThanOrEqual(0);
  expect(metrics.ring.bottom).toBeLessThanOrEqual(metrics.viewport.height + 1);
  expect(metrics.overlapArea).toBeLessThanOrEqual(4);
}
