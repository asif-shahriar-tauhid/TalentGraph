import { expect, test } from "@playwright/test";
import {
  assertSpotlightVisibleAndNonOverlapping,
  setupRecruiterPortalSession,
} from "./fixtures/mockPortal";

const EXPECTED_RECRUITER_PAGES = [
  "Dashboard",
  "Company Profile",
  "Job Management",
  "Applicants & Rankings",
  "Assessment Review",
  "Hiring Pipeline",
  "Billing & Plans",
  "Recruiter Settings",
];

test.describe("Recruiter Interactive Product Tour", () => {
  test("auto-triggers first-time recruiter tour with visible spotlight", async ({
    page,
  }) => {
    await setupRecruiterPortalSession(page, { tourCompleted: false });
    await page.goto("/recruiter/dashboard");

    await expect(
      page.getByRole("heading", { name: "Post a Weighted Job" }),
    ).toBeVisible();

    await assertSpotlightVisibleAndNonOverlapping(page);
  });

  test("lists all 8 recruiter pages in exact sidebar order and navigates cleanly", async ({
    page,
  }) => {
    await setupRecruiterPortalSession(page, { tourCompleted: true });
    await page.goto("/recruiter/dashboard");

    const launcher = page
      .locator('button[aria-label="Interactive tour guide"]:visible')
      .first();
    await launcher.click();

    const menu = page.getByRole("dialog", { name: /Interactive Guide/i });
    await expect(menu).toBeVisible();

    const itemTexts = await menu.locator("ul li p.font-semibold").allTextContents();
    EXPECTED_RECRUITER_PAGES.forEach((label, index) => {
      expect(itemTexts[index]).toContain(label);
    });

    await menu.getByRole("button", { name: /Job Management/i }).click();
    await expect(page).toHaveURL(/\/recruiter\/jobs/);

    await expect(
      page.getByRole("heading", { name: "Create New Job Posting" }),
    ).toBeVisible();
    await assertSpotlightVisibleAndNonOverlapping(page);
  });
});
