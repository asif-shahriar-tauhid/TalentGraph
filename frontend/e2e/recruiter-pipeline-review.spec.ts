import { expect, test, type Page } from "@playwright/test";
import {
  assertZeroHorizontalOverflow,
  buildServerError,
  createUnsignedJwt,
  installRecruiterApiRoutes,
  seedBrowserClientState,
} from "./fixtures";

async function addRecruiterCookie(page: Page): Promise<void> {
  await page.context().addCookies([
    {
      name: "accessToken",
      value: createUnsignedJwt("RECRUITER"),
      url: "http://localhost:3000",
      sameSite: "Lax",
    },
  ]);
}

test.describe("Recruiter Applicants, Assessments & Pipeline routes", () => {
  test("renders /recruiter/applicants rankings, search, and empty state", async ({
    page,
  }) => {
    await addRecruiterCookie(page);
    await seedBrowserClientState(page, {
      role: "recruiter",
      tourPreset: "completed",
    });
    await installRecruiterApiRoutes(page, { scenario: "normal" });

    await page.goto("/recruiter/applicants");
    await expect(
      page.locator('[data-tour="recruiter-applicants-controls"]'),
    ).toBeVisible();
    await expect(page.getByText("Fasiha Rahman").first()).toBeVisible();

    const search = page.getByPlaceholder(
      "Search applicants by name, headline, or email...",
    );
    await search.fill("Fasiha");
    await expect(page.getByText("Fasiha Rahman").first()).toBeVisible();
    await assertZeroHorizontalOverflow(page);

    await page.unroute("**/api/v1/**");
    await installRecruiterApiRoutes(page, { scenario: "empty" });
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(
      page.locator("select option", { hasText: /No jobs available/i }).first(),
    ).toBeAttached();
    await assertZeroHorizontalOverflow(page);
  });

  test("renders /recruiter/assessments templates, empty CTA, and 500 error banner", async ({
    page,
  }) => {
    await addRecruiterCookie(page);
    await seedBrowserClientState(page, {
      role: "recruiter",
      tourPreset: "completed",
    });
    await installRecruiterApiRoutes(page, { scenario: "normal" });

    await page.goto("/recruiter/assessments");
    await expect(
      page.locator('[data-tour="recruiter-assessments-review"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-tour="recruiter-assessment-open-btn"]'),
    ).toBeVisible();
    await expect(
      page.getByText("TypeScript Architecture Screening").first(),
    ).toBeVisible();
    await assertZeroHorizontalOverflow(page);

    await page.unroute("**/api/v1/**");
    await installRecruiterApiRoutes(page, { scenario: "empty" });
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(
      page.locator('[data-tour="recruiter-assessments-empty-cta"]'),
    ).toBeVisible();

    await page.unroute("**/api/v1/**");
    await installRecruiterApiRoutes(page, {
      scenario: "normal",
      overrides: {
        "/recruiter/assessments/templates": buildServerError(),
      },
    });
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByRole("alert")).toBeVisible();
  });

  test("renders /recruiter/pipeline 4 stage columns cleanly with zero overflow", async ({
    page,
  }) => {
    await addRecruiterCookie(page);
    await seedBrowserClientState(page, {
      role: "recruiter",
      tourPreset: "completed",
    });
    await installRecruiterApiRoutes(page, { scenario: "normal" });

    await page.goto("/recruiter/pipeline");
    await expect(
      page.locator('[data-tour="recruiter-pipeline-stage-board"]'),
    ).toBeVisible();
    await expect(page.getByText("Applied & Under Review")).toBeVisible();
    await expect(page.getByText("Shortlisted")).toBeVisible();
    await expect(page.getByText("Technical Interview")).toBeVisible();
    await expect(page.getByText("Rejected")).toBeVisible();
    await assertZeroHorizontalOverflow(page);
  });
});
