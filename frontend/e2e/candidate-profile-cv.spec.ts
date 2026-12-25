import { expect, test, type Page } from "@playwright/test";
import {
  assertZeroHorizontalOverflow,
  buildCvBootstrap,
  buildOkEnvelope,
  buildServerError,
  createUnsignedJwt,
  fulfillApiDescriptor,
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
  const header = page.locator("[data-portal] div.sticky:visible").first();
  const heading = page.locator("main h1").first();
  await expect(header).toBeVisible();
  await expect(heading).toBeVisible();

  const metrics = await page.evaluate(() => {
    const h = document.querySelector("[data-portal] div.sticky");
    const headings = Array.from(document.querySelectorAll("main h1"));
    const headerRect = Array.from(
      document.querySelectorAll("[data-portal] div.sticky"),
    )
      .map((el) => el.getBoundingClientRect())
      .find((r) => r.width > 0 && r.height > 0);
    const titleRect = headings
      .map((el) => el.getBoundingClientRect())
      .find((r) => r.width > 0 && r.height > 0);
    if (!h || !headerRect || !titleRect) return null;
    return {
      headerBottom: headerRect.bottom,
      titleTop: titleRect.top,
    };
  });

  expect(metrics).not.toBeNull();
  if (!metrics) return;
  expect(metrics.titleTop).toBeGreaterThanOrEqual(metrics.headerBottom - 2);
}

test.describe("Candidate Profile & CV Builder routes", () => {
  test("renders /candidate/profile with edit/sync controls, repo filter, and zero overflow", async ({
    page,
  }) => {
    await addCandidateCookie(page);
    await seedBrowserClientState(page, {
      role: "candidate",
      tourPreset: "completed",
      theme: "dark",
    });
    await installCandidateApiRoutes(page, { scenario: "normal" });

    await page.goto("/candidate/profile");
    await expect(page.locator("main h1").first()).toBeVisible();
    await assertZeroHorizontalOverflow(page);
    await assertStickyHeaderClearance(page);

    await expect(page.locator('[data-tour="profile-edit-btn"]')).toBeVisible();
    await expect(
      page.locator('[data-tour="profile-sync-github-btn"]'),
    ).toBeVisible();

    const repoSearch = page.getByPlaceholder("Search repositories...");
    await expect(repoSearch).toBeVisible();
    await repoSearch.fill("talentgraph-web");
    await expect(page.getByText("talentgraph-web").first()).toBeVisible();
  });

  test("renders /candidate/profile empty scenario without overflow", async ({
    page,
  }) => {
    await addCandidateCookie(page);
    await seedBrowserClientState(page, {
      role: "candidate",
      tourPreset: "completed",
      theme: "light",
    });
    await installCandidateApiRoutes(page, { scenario: "empty" });

    await page.goto("/candidate/profile");
    await expect(page.locator("main h1").first()).toBeVisible();
    await assertZeroHorizontalOverflow(page);
    await assertStickyHeaderClearance(page);
  });

  test("switches /candidate/cv-builder tabs when draft exists and respects locked preset", async ({
    page,
  }) => {
    await addCandidateCookie(page);
    await seedBrowserClientState(page, {
      role: "candidate",
      tourPreset: "completed",
      theme: "dark",
    });
    await installCandidateApiRoutes(page, {
      scenario: "normal",
      cvPreset: "setup-with-draft",
    });

    await page.goto("/candidate/cv-builder");
    await expect(
      page.getByRole("heading", { name: "ATS CV Builder" }),
    ).toBeVisible();
    await assertZeroHorizontalOverflow(page);
    await assertStickyHeaderClearance(page);

    await page.getByRole("tab", { name: /2\. Generated CV/i }).click();
    await expect(
      page.getByRole("button", { name: /Download PDF/i }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Download DOCX/i }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Save as My Profile CV/i }),
    ).toBeVisible();
    await assertZeroHorizontalOverflow(page);

    await page.unroute("**/api/v1/**");
    await installCandidateApiRoutes(page, {
      scenario: "normal",
      cvPreset: "setup-locked",
    });
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(
      page.getByRole("tab", { name: /2\. Generated CV/i }),
    ).toBeDisabled();
    await expect(
      page.getByRole("button", { name: /Generate ATS CV/i }),
    ).toBeVisible();
  });

  test("recovers from 500 error on /candidate/cv-builder via Retry", async ({
    page,
  }) => {
    await addCandidateCookie(page);
    await seedBrowserClientState(page, {
      role: "candidate",
      tourPreset: "completed",
      theme: "dark",
    });
    await installCandidateApiRoutes(page, { scenario: "normal" });

    let shouldFail = true;
    await page.route("**/api/v1/candidate/cv-builder/bootstrap", async (route) => {
      if (shouldFail) {
        await fulfillApiDescriptor(route, buildServerError());
        return;
      }
      await fulfillApiDescriptor(
        route,
        buildOkEnvelope(buildCvBootstrap("setup-with-draft")),
      );
    });

    await page.goto("/candidate/cv-builder");
    await expect(page.locator('main [role="alert"]').first()).toContainText(
      /Could not load CV Builder/i,
      { timeout: 12_000 },
    );

    shouldFail = false;
    await page.getByRole("button", { name: /Retry/i }).click();
    await expect(
      page.getByRole("heading", { name: "ATS CV Builder" }),
    ).toBeVisible();
  });
});
