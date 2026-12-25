import { expect, test } from "@playwright/test";
import {
  assertNoHorizontalOverflow,
  setupCandidatePortalSession,
  setupRecruiterPortalSession,
} from "./fixtures/mockPortal";

test.describe("Responsive landmarks, theme persistence, and auth guards", () => {
  test("keeps zero horizontal overflow across public pages", async ({ page }) => {
    for (const route of ["/", "/login"]) {
      await page.goto(route);
      await assertNoHorizontalOverflow(page);
    }
  });

  test("keeps zero horizontal overflow across authenticated candidate & recruiter pages", async ({
    page,
  }) => {
    await setupCandidatePortalSession(page, { tourCompleted: true });
    for (const route of ["/candidate/dashboard", "/candidate/assessments"]) {
      await page.goto(route);
      await assertNoHorizontalOverflow(page);
    }

    await page.context().clearCookies();
    await setupRecruiterPortalSession(page, { tourCompleted: true });
    await page.goto("/recruiter/dashboard");
    await assertNoHorizontalOverflow(page);
  });

  test("persists light/dark theme toggle across reload", async ({ page }) => {
    await setupCandidatePortalSession(page, { tourCompleted: true });
    await page.goto("/candidate/dashboard");
    await expect(page.locator("main")).toBeVisible();

    const toggle = page
      .locator('[data-portal] div.sticky button[aria-label^="Switch to "]:visible')
      .first();
    await expect(toggle).toBeVisible();
    const initialIsDark = await page.evaluate(() =>
      document.documentElement.classList.contains("dark"),
    );

    await toggle.click();

    await expect
      .poll(() =>
        page.evaluate(() => document.documentElement.classList.contains("dark")),
      )
      .toBe(!initialIsDark);

    const expectedTheme = initialIsDark ? "light" : "dark";
    await expect
      .poll(() => page.evaluate(() => window.localStorage.getItem("app-theme")))
      .toBe(expectedTheme);

    await page.reload({ waitUntil: "domcontentloaded" });
    await expect
      .poll(() =>
        page.evaluate(() => document.documentElement.classList.contains("dark")),
      )
      .toBe(!initialIsDark);
  });

  test("enforces auth redirect guards for unauthenticated and cross-role access", async ({
    page,
  }) => {
    await page.goto("/candidate/dashboard");
    await expect(page).toHaveURL(/\/login\?redirect=%2Fcandidate%2Fdashboard/);

    await page.goto("/recruiter/jobs");
    await expect(page).toHaveURL(/\/login\?redirect=%2Frecruiter%2Fjobs/);

    await setupCandidatePortalSession(page, { tourCompleted: true });
    await page.goto("/recruiter/dashboard");
    await expect(page).toHaveURL(/\/(candidate(\/dashboard)?|login\?redirect=)/);
    expect(page.url()).not.toContain("/recruiter/dashboard");
  });
});
