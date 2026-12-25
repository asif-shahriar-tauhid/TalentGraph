import { expect, test, type Page } from "@playwright/test";
import {
  assertZeroHorizontalOverflow,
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

test.describe("Recruiter Company & Job Management routes", () => {
  test("renders /recruiter/company panels, team filter, and handles unverified/empty states", async ({
    page,
  }) => {
    await addRecruiterCookie(page);
    await seedBrowserClientState(page, {
      role: "recruiter",
      tourPreset: "completed",
      theme: "dark",
    });
    await installRecruiterApiRoutes(page, { scenario: "normal" });

    await page.goto("/recruiter/company");
    await expect(
      page.locator('[data-tour="recruiter-company-entity"]'),
    ).toBeVisible();
    await assertZeroHorizontalOverflow(page);
    await assertStickyHeaderClearance(page);

    await expect(
      page.locator('[data-tour="recruiter-company-team"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-tour="recruiter-company-verification"]'),
    ).toBeVisible();

    const teamFilter = page.getByPlaceholder("Filter team members...");
    await teamFilter.fill("Tariq");
    await expect(
      page.locator('[data-tour="recruiter-company-team"]').getByText("Tariq Mahmud").first(),
    ).toBeVisible();

    await page.unroute("**/api/v1/**");
    await installRecruiterApiRoutes(page, { scenario: "unverified" });
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(
      page.locator('[data-tour="recruiter-company-verification"]'),
    ).toBeVisible();
    await assertZeroHorizontalOverflow(page);

    await page.unroute("**/api/v1/**");
    await installRecruiterApiRoutes(page, { scenario: "empty" });
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.locator("main h1").first()).toBeVisible();
    await assertZeroHorizontalOverflow(page);
  });

  test("renders /recruiter/jobs status tabs, filter input, and empty state", async ({
    page,
  }) => {
    await addRecruiterCookie(page);
    await seedBrowserClientState(page, {
      role: "recruiter",
      tourPreset: "completed",
      theme: "light",
    });
    await installRecruiterApiRoutes(page, { scenario: "normal" });

    await page.goto("/recruiter/jobs");
    await expect(
      page.locator('[data-tour="recruiter-jobs-create-btn"]'),
    ).toBeVisible();
    await assertZeroHorizontalOverflow(page);
    await assertStickyHeaderClearance(page);

    await expect(page.getByText("Senior Frontend Engineer")).toBeVisible();
    await expect(page.getByText("Staff Platform Engineer")).toBeVisible();

    await page.getByRole("tab", { name: /^Active/i }).click();
    await expect(page.getByText("Senior Frontend Engineer")).toBeVisible();
    await expect(page.getByText("Staff Platform Engineer")).toHaveCount(0);

    await page.getByRole("tab", { name: /^Drafts/i }).click();
    await expect(page.getByText("Staff Platform Engineer")).toBeVisible();

    const filterInput = page.getByPlaceholder(
      "Filter jobs, skills, or status...",
    );
    await filterInput.fill("Platform");
    await expect(page.getByText("Staff Platform Engineer")).toBeVisible();

    await page.unroute("**/api/v1/**");
    await installRecruiterApiRoutes(page, { scenario: "empty" });
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(
      page.locator('[data-tour="recruiter-jobs-create-btn"]'),
    ).toBeVisible();
    await assertZeroHorizontalOverflow(page);
  });
});
