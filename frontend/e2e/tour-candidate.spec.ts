import { expect, test } from "@playwright/test";
import {
  assertSpotlightVisibleAndNonOverlapping,
  setupCandidatePortalSession,
} from "./fixtures/mockPortal";

test.describe("Candidate Interactive Product Tour", () => {
  test("auto-triggers first-time tour on /candidate/dashboard with non-overlapping spotlight", async ({
    page,
  }) => {
    await setupCandidatePortalSession(page, { tourCompleted: false });
    await page.goto("/candidate/dashboard");

    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Sync Your GitHub Repositories" }),
    ).toBeVisible();

    await assertSpotlightVisibleAndNonOverlapping(page);
  });

  test("opens TourHubMenu, orders Settings before Subscription, and runs Tour This Page", async ({
    page,
  }) => {
    await setupCandidatePortalSession(page, { tourCompleted: true });
    await page.goto("/candidate/dashboard");

    const launcher = page
      .locator(
        '[data-portal] div.sticky button[aria-label="Interactive tour guide"]:visible',
      )
      .first();
    await expect(launcher).toBeVisible();
    await launcher.click();

    const menu = page.getByRole("dialog", { name: /Interactive Guide/i });
    await expect(menu).toBeVisible();

    const directoryLabels = await menu.locator("ul li p.font-semibold").allTextContents();
    const settingsIdx = directoryLabels.findIndex((text) =>
      text.includes("Settings"),
    );
    const subscriptionIdx = directoryLabels.findIndex((text) =>
      text.includes("Subscription"),
    );
    expect(settingsIdx).toBeGreaterThan(-1);
    expect(subscriptionIdx).toBeGreaterThan(settingsIdx);

    await menu
      .getByRole("button", { name: /Tour This Page \(Dashboard\)/i })
      .click();

    const tourDialog = page.locator("[data-tour-tooltip]");
    await expect(tourDialog).toBeVisible();
    await expect(tourDialog.getByText(/Page Guide • 1 of 3/i)).toBeVisible();

    await tourDialog.getByRole("button", { name: /^Next$/i }).click();
    await expect(tourDialog).toBeVisible();
    await expect(tourDialog.getByText(/Page Guide • 2 of 3/i)).toBeVisible();

    await tourDialog.getByRole("button", { name: /^Back$/i }).click();
    await expect(tourDialog).toBeVisible();
    await expect(tourDialog.getByText(/Page Guide • 1 of 3/i)).toBeVisible();

    await tourDialog.getByRole("button", { name: /^Skip$/i }).click();
    await expect(tourDialog).toHaveCount(0);
  });

  test("auto-clicks Generate CV tab preClickSelector on /candidate/cv-builder", async ({
    page,
  }) => {
    await setupCandidatePortalSession(page, { tourCompleted: true });
    await page.goto("/candidate/cv-builder");

    await expect(
      page.getByRole("heading", { name: "ATS CV Builder" }),
    ).toBeVisible();

    const launcher = page
      .locator(
        '[data-portal] div.sticky button[aria-label="Interactive tour guide"]:visible',
      )
      .first();
    await expect(launcher).toBeVisible();
    await launcher.click();

    await page
      .getByRole("button", { name: /Tour This Page \(CV Builder\)/i })
      .click();

    await expect(page.getByText(/Page Guide • 1 of 5/i)).toBeVisible();

    await page.getByRole("button", { name: /Go to step 4 of 5/i }).click();

    await expect(
      page.getByRole("tab", { name: /2\. Generated CV/i }),
    ).toHaveAttribute("aria-selected", "true");
    await expect(
      page.getByRole("heading", { name: "Save as My Profile CV" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Save as My Profile CV/i }),
    ).toBeVisible();

    await assertSpotlightVisibleAndNonOverlapping(page);
  });
});
