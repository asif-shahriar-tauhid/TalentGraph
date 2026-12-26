import { expect, test, type Page } from "@playwright/test";
import {
  assertZeroHorizontalOverflow,
  buildServerError,
  createUnsignedJwt,
  installCandidateApiRoutes,
  seedBrowserClientState,
} from "./fixtures";

async function addCandidateCookie(page: Page): Promise<void> {
  await page.context().addCookies([
    {
      name: "accessToken",
      value: createUnsignedJwt("CANDIDATE"),
      url: "http://localhost:3000",
      sameSite: "Lax",
    },
  ]);
}

async function assertStickyHeaderClearance(page: Page): Promise<void> {
  const metrics = await page.evaluate(() => {
    const headerRect = Array.from(
      document.querySelectorAll("[data-portal] div.sticky"),
    )
      .map((el) => el.getBoundingClientRect())
      .find((r) => r.width > 0 && r.height > 0);
    const titleRect = Array.from(document.querySelectorAll("main h1"))
      .map((el) => el.getBoundingClientRect())
      .find((r) => r.width > 0 && r.height > 0);
    if (!headerRect || !titleRect) return null;
    return {
      headerBottom: headerRect.bottom,
      titleTop: titleRect.top,
    };
  });
  expect(metrics).not.toBeNull();
  if (!metrics) return;
  expect(metrics.titleTop).toBeGreaterThanOrEqual(metrics.headerBottom - 2);
}

test.describe("Candidate Jobs & Applications routes", () => {
  test("renders /candidate/jobs listings, search filter, and Inspect & Apply anchor", async ({
    page,
  }) => {
    await addCandidateCookie(page);
    await seedBrowserClientState(page, {
      role: "candidate",
      tourPreset: "completed",
      theme: "dark",
    });
    await installCandidateApiRoutes(page, { scenario: "paginated" });

    await page.goto("/candidate/jobs");
    await expect(page.locator("main h1").first()).toBeVisible();
    await expect(
      page.locator('[data-tour="jobs-inspect-apply-btn"]').first(),
    ).toBeVisible();

    const search = page.getByPlaceholder("Search role or company...");
    await search.fill("Senior Frontend");
    await expect(
      page.getByText("Senior Frontend Engineer").first(),
    ).toBeVisible();

    await assertZeroHorizontalOverflow(page);
    await assertStickyHeaderClearance(page);
  });

  test("handles empty and 500 error states on /candidate/jobs", async ({
    page,
  }) => {
    await addCandidateCookie(page);
    await seedBrowserClientState(page, {
      role: "candidate",
      tourPreset: "completed",
    });
    await installCandidateApiRoutes(page, { scenario: "empty" });

    await page.goto("/candidate/jobs");
    await expect(
      page.getByText(/No matching active jobs found/i),
    ).toBeVisible();
    await assertZeroHorizontalOverflow(page);

    await page.unroute("**/api/v1/**");
    await installCandidateApiRoutes(page, {
      scenario: "normal",
      overrides: { "/jobs": buildServerError() },
    });
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByRole("alert")).toBeVisible();
  });

  test("renders /candidate/applications tracker, search filter, and empty state", async ({
    page,
  }) => {
    await addCandidateCookie(page);
    await seedBrowserClientState(page, {
      role: "candidate",
      tourPreset: "completed",
      theme: "light",
    });
    await installCandidateApiRoutes(page, { scenario: "normal" });

    await page.goto("/candidate/applications");
    await expect(
      page.locator('[data-tour="candidate-applications-tracker"]'),
    ).toBeVisible();
    await expect(
      page.getByText("Senior Frontend Engineer").first(),
    ).toBeVisible();

    const search = page.getByPlaceholder("Search role or company...");
    await search.fill("Senior Frontend");
    await expect(
      page.getByText("Senior Frontend Engineer").first(),
    ).toBeVisible();

    await assertZeroHorizontalOverflow(page);
    await assertStickyHeaderClearance(page);

    await page.unroute("**/api/v1/**");
    await installCandidateApiRoutes(page, { scenario: "empty" });
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(
      page.locator('[data-tour="candidate-applications-tracker"]'),
    ).toBeVisible();
    await assertZeroHorizontalOverflow(page);
  });
});
