import { expect, test } from "@playwright/test";
import {
  assertNoHorizontalOverflow,
  setupCandidatePortalSession,
} from "./fixtures/mockPortal";

test.describe("Interactive Tour Replay Drawer & Keyboard Shortcuts Modal", () => {
  test("opens Replay Drawer from TourHubMenu, filters steps, clears filters, and replays a step", async ({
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
    await menu.getByRole("button", { name: /Browse & Search Steps/i }).click();

    const drawer = page.getByRole("dialog", { name: /Tour Replay Library/i });
    await expect(drawer).toBeVisible();
    await assertNoHorizontalOverflow(page);

    const searchInput = drawer.getByLabel(/Search tour steps/i);
    await searchInput.fill("CV");
    await expect(drawer.getByText(/Save as My Profile CV/i)).toBeVisible();

    await searchInput.fill("");
    await drawer.getByRole("button", { name: /^This Page$/i }).click();
    await expect(drawer.getByText("3 shown")).toBeVisible();

    await drawer.getByRole("button", { name: /^All$/i }).click();
    await drawer
      .getByRole("button", {
        name: /Replay step: Complete Your Evidence Profile/i,
      })
      .click();

    const tourDialog = page.locator("[data-tour-tooltip]");
    await expect(tourDialog).toBeVisible();
    await expect(
      tourDialog.getByRole("heading", { name: "Complete Your Evidence Profile" }),
    ).toBeVisible();
  });

  test("opens Shortcuts modal with ?, closes with Escape, and ignores ? inside drawer search input", async ({
    page,
  }) => {
    await setupCandidatePortalSession(page, { tourCompleted: true });
    await page.goto("/candidate/dashboard");
    await expect(page.locator("main")).toBeVisible();

    await page.keyboard.press("?");
    const modal = page.getByRole("dialog", { name: /Tour Keyboard Shortcuts/i });
    await expect(modal).toBeVisible();
    await expect(modal.getByText("Alt")).toBeVisible();
    await assertNoHorizontalOverflow(page);

    await page.keyboard.press("Escape");
    await expect(modal).toHaveCount(0);

    await page.keyboard.press("Alt+Shift+T");
    const drawer = page.getByRole("dialog", { name: /Tour Replay Library/i });
    await expect(drawer).toBeVisible();

    const searchInput = drawer.getByLabel(/Search tour steps/i);
    await searchInput.click();
    await searchInput.type("?");
    await expect(modal).toHaveCount(0);
    await expect(searchInput).toHaveValue("?");
  });

  test("honors prefers-reduced-motion and maintains zero overflow in light and dark themes", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await setupCandidatePortalSession(page, { tourCompleted: true });
    await page.goto("/candidate/dashboard");
    await expect(page.locator("main")).toBeVisible();

    await page.keyboard.press("Alt+Shift+T");
    const drawer = page.getByRole("dialog", { name: /Tour Replay Library/i });
    await expect(drawer).toBeVisible();
    await expect(drawer).toHaveAttribute("data-reduced-motion", "true");
    await assertNoHorizontalOverflow(page);

    await drawer.getByRole("button", { name: /Open keyboard shortcuts/i }).click();
    const modal = page.getByRole("dialog", { name: /Tour Keyboard Shortcuts/i });
    await expect(modal).toBeVisible();
    await expect(modal).toHaveAttribute("data-reduced-motion", "true");
    await expect(modal.getByText("Reduced motion active")).toBeVisible();
    await assertNoHorizontalOverflow(page);

    // Toggle theme and verify drawer remains readable with zero overflow
    await page.keyboard.press("Escape");
    const toggle = page
      .locator('[data-portal] div.sticky button[aria-label^="Switch to "]:visible')
      .first();
    await toggle.click();

    await page.keyboard.press("Alt+Shift+T");
    await expect(drawer).toBeVisible();
    await assertNoHorizontalOverflow(page);
  });
});
