# Web Portal Mock Fixtures & Seed Builders

Strictly typed, modular fixtures and seed helpers shared between **Vitest** (`frontend/src/__tests__/`) and **Playwright E2E** (`frontend/e2e/`).

## Layout

| Path | Responsibility |
| :--- | :--- |
| `src/__tests__/fixtures/envelopes.ts` | Deterministic `/api/v1/**` success (`200`, `201`), pagination, empty, delayed, and error (`400`, `401`, `403`, `404`, `409`, `422`, `429`, `500`) descriptors |
| `src/__tests__/fixtures/candidate.fixtures.ts` | Candidate profiles, CV sections, SkillGraph nodes/dossiers, assessment rubrics, applications, saved jobs, notifications, payments, and scenario presets (`normal`, `minimal`, `longText`, `empty`, `paginated`) |
| `src/__tests__/fixtures/recruiter.fixtures.ts` | Recruiter users, company orgs, weighted job postings, pipelines, assessment review summaries, dashboard metrics, billing presets (`FREE`, `STARTER`, `GROWTH`, `PAY_PER_JOB`), and scenario presets (`normal`, `minimal`, `unverified`, `longText`, `empty`, `paginated`) |
| `src/__tests__/fixtures/seedBuilders.ts` | Tour storage seeds, canonical `TourHubMenu` page ordering (`Settings` before `Subscription` for Candidate), CV Builder tab presets, and `app-theme` persistence seeds |
| `e2e/fixtures/apiRouter.ts` | Playwright `page.route("**/api/v1/**", ...)` installers supporting per-path overrides, delays, and error simulation |
| `e2e/fixtures/seedClientState.ts` | `page.addInitScript` storage/theme seeder plus `assertThemePersistence` and `assertTourHubMenuOrder` helpers |
| `e2e/fixtures/viewports.ts` | Viewport presets (`360x800`, `390x844`, `768x1024`, `1280x800`, `1440x900`) and layout/overflow/spotlight assertion helpers |
| `e2e/fixtures/mockPortal.ts` | Legacy session helpers kept intact for existing Playwright specs |

## Usage

### Vitest Unit & Integration Tests
```ts
import {
  buildErrorEnvelope,
  createCandidateScenario,
  createRecruiterScenario,
  buildTourStorageSeed,
  buildThemeStorageSeed,
  mergeStorageSeeds,
  applyStorageSeedToWindow,
} from "@/__tests__/fixtures";

const candidate = createCandidateScenario("longText");
const recruiter = createRecruiterScenario("unverified");
const rateLimited = buildErrorEnvelope(429, { retryAfterSecs: 60 });

applyStorageSeedToWindow(
  mergeStorageSeeds(
    buildTourStorageSeed("candidate", "cv-builder-generate-step"),
    buildThemeStorageSeed("light"),
  ),
);
```

### Playwright E2E Tests
```ts
import { test } from "@playwright/test";
import {
  buildRateLimitError,
  installCandidateApiRoutes,
  seedBrowserClientState,
  createUnsignedJwt,
  runAcrossViewports,
  assertZeroHorizontalOverflow,
  assertTourHubMenuOrder,
} from "./fixtures";

test("candidate quota limit & responsive overflow check", async ({ page }) => {
  await page.context().addCookies([
    {
      name: "accessToken",
      value: createUnsignedJwt("CANDIDATE"),
      url: "http://localhost:3000",
      sameSite: "Lax",
    },
  ]);

  await seedBrowserClientState(page, {
    role: "candidate",
    tourPreset: "completed",
    theme: "dark",
  });

  await installCandidateApiRoutes(page, {
    scenario: "normal",
    cvPreset: "quota-exhausted",
    overrides: {
      "/candidate/github/sync": buildRateLimitError(120),
    },
  });

  await page.goto("/candidate/dashboard");
  await runAcrossViewports(
    page,
    ["mobile360", "mobile390", "tablet768", "laptop1280", "desktop1440"],
    async () => assertZeroHorizontalOverflow(page),
  );
});
```

## Contract Alignment

All domain factories import types directly from `frontend/src/types/*.types.ts` using relative type-only imports so both Vitest and Playwright resolve them with zero duplication:

- `User` → `auth.types.ts` (`/auth/me`)
- `CandidateProfileResponse`, `CVStatusResponse`, `GitHubRepoItem`, `GitHubSyncStatusResponse` → `candidate.types.ts`
- `CvBootstrapData`, `CvDraft` → `cvBuilder.types.ts` (`/candidate/cv-builder/bootstrap`)
- `CandidateSkillGraphResponse`, `SkillGraphNode`, `SkillDossier` → `skill.types.ts` (`/candidate/skillgraph`)
- `CandidateApplicationItem`, `CandidateApplicationDetail`, `RecruiterJobApplicantsResponse`, `RecruiterDashboardSummaryResponse` → `application.types.ts`
- `CompanyProfile`, `CompanyRecruiterMember` → `company.types.ts` (`/recruiter/company`)
- `JobItem`, `JobRequirementItem` → `job.types.ts` (`/jobs`, `/recruiter/jobs`)
- `AssessmentTemplateSummary`, `RecruiterAttemptSummary` → `assessment.types.ts`
- `CandidateEntitlements`, `CompanyEntitlements`, `PaymentView` → `payment.types.ts` (`/payments/*`)
- `NotificationItem` → `user.types.ts` (`/notifications`)
- `ApiResponse<T>` → `dashboard.types.ts`
- `TourRole`, `TourMode` → `src/components/tour/tour.types.ts`
- `Theme` → `src/providers/themeProvider.tsx`

## Isolation Notes

- Existing `mockPortal.ts` and `portalFixtures.ts` remain untouched for backwards compatibility.
- Zero production files, `MobileApp/`, or `Backend/` files are modified or imported with runtime side effects.
