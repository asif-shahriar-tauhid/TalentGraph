import { expect, test, type Page } from "@playwright/test";
import {
  assertThemePersistence,
  assertZeroHorizontalOverflow,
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

test.describe("Candidate Assessments, Notifications, Settings & Subscription", () => {
  test("renders /candidate/assessments APK link safely with zero overflow", async ({
    page,
  }) => {
    await addCandidateCookie(page);
    await seedBrowserClientState(page, {
      role: "candidate",
      tourPreset: "completed",
    });
    await installCandidateApiRoutes(page, { scenario: "normal" });

    await page.goto("/candidate/assessments");
    await expect(
      page.getByRole("heading", {
        name: /Take Assessments on the TalentGraph Mobile App/i,
      }),
    ).toBeVisible();

    const apkLink = page.getByRole("link", { name: /Download Mobile App/i });
    await expect(apkLink).toHaveAttribute("download", "TalentGraph.apk");
    await expect(apkLink).toHaveAttribute("target", "_blank");
    await expect(apkLink).toHaveAttribute("rel", "noopener noreferrer");
    await assertZeroHorizontalOverflow(page);
  });

  test("renders /candidate/notifications filter & empty state", async ({
    page,
  }) => {
    await addCandidateCookie(page);
    await seedBrowserClientState(page, {
      role: "candidate",
      tourPreset: "completed",
    });
    await installCandidateApiRoutes(page, { scenario: "normal" });

    await page.goto("/candidate/notifications");
    await expect(page.locator("main h1").first()).toBeVisible();
    await expect(page.getByText(/Application Update #1/i)).toBeVisible();

    const filterInput = page.getByPlaceholder("Filter alerts...");
    await filterInput.fill("GitHub");
    await expect(page.getByText(/GitHub Sync Completed/i).first()).toBeVisible();
    await assertZeroHorizontalOverflow(page);

    await page.unroute("**/api/v1/**");
    await installCandidateApiRoutes(page, { scenario: "empty" });
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.locator("main h1").first()).toBeVisible();
    await assertZeroHorizontalOverflow(page);
  });

  test("renders /candidate/settings Danger Zone, omits Proofline URI, and persists theme", async ({
    page,
  }) => {
    await addCandidateCookie(page);
    await seedBrowserClientState(page, {
      role: "candidate",
      tourPreset: "completed",
      theme: "dark",
    });
    await installCandidateApiRoutes(page, { scenario: "normal" });

    await page.goto("/candidate/settings");
    await expect(
      page.locator('[data-tour="settings-complete-deletion-btn"]'),
    ).toBeVisible();
    await expect(
      page.getByText(/PUBLIC CANDIDATE PROOFLINE URI/i),
    ).toHaveCount(0);
    await assertZeroHorizontalOverflow(page);

    const toggle = page
      .locator('[data-portal] div.sticky button[aria-label^="Switch to "]:visible')
      .first();
    await expect(toggle).toBeVisible();
    await toggle.click();
    await assertThemePersistence(page, "light", false);
  });

  test("renders /candidate/subscription plans, invoice history, and page tour entry", async ({
    page,
  }) => {
    await addCandidateCookie(page);
    await seedBrowserClientState(page, {
      role: "candidate",
      tourPreset: "completed",
    });
    await installCandidateApiRoutes(page, { scenario: "normal" });

    await page.goto("/candidate/subscription");
    await expect(
      page.locator('[data-tour="candidate-subscription-plans"]'),
    ).toBeVisible();
    await expect(page.getByText("INV-2026-0001").first()).toBeVisible();
    await assertZeroHorizontalOverflow(page);

    const launcher = page
      .locator(
        '[data-portal] div.sticky button[aria-label="Interactive tour guide"]:visible',
      )
      .first();
    await expect(launcher).toBeVisible();
    await launcher.click();
    await expect(
      page.getByRole("button", { name: /Tour This Page \(Subscription\)/i }),
    ).toBeVisible();
  });
});
