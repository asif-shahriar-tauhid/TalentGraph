import { expect, type Page } from "@playwright/test";
import type { TourRole } from "../../src/components/tour/tour.types";
import type { Theme } from "../../src/providers/themeProvider";
import {
  CANDIDATE_TOUR_PAGE_ORDER,
  RECRUITER_TOUR_PAGE_ORDER,
  buildThemeStorageSeed,
  buildTourStorageSeed,
  mergeStorageSeeds,
  type StorageSeedSnapshot,
  type TourSeedPreset,
} from "../../src/__tests__/fixtures/seedBuilders";

/** Options for seeding browser storage and dev-overlay settings prior to navigation. */
export interface SeedBrowserStateOptions {
  role: TourRole;
  tourPreset?: TourSeedPreset;
  theme?: Theme;
  extraSeed?: StorageSeedSnapshot;
  disableNextDevToolsPointerEvents?: boolean;
}

/**
 * Seeds `localStorage`, `sessionStorage`, and optional Next.js dev-tools
 * pointer-event suppression via `page.addInitScript`.
 */
export async function seedBrowserClientState(
  page: Page,
  options: SeedBrowserStateOptions,
): Promise<void> {
  const tourSeed = buildTourStorageSeed(
    options.role,
    options.tourPreset ?? "completed",
  );
  const themeSeed = options.theme ? buildThemeStorageSeed(options.theme) : undefined;
  const merged = mergeStorageSeeds(
    tourSeed,
    ...(themeSeed ? [themeSeed] : []),
    ...(options.extraSeed ? [options.extraSeed] : []),
  );

  await page.addInitScript(
    ({
      seed,
      disableDevTools,
    }: {
      seed: StorageSeedSnapshot;
      disableDevTools: boolean;
    }) => {
      if (window.sessionStorage.getItem("__e2e_client_seeded") !== "1") {
        for (const [key, value] of Object.entries(seed.localStorage)) {
          window.localStorage.setItem(key, value);
        }
        for (const [key, value] of Object.entries(seed.sessionStorage)) {
          window.sessionStorage.setItem(key, value);
        }
        window.sessionStorage.setItem("__e2e_client_seeded", "1");
      }

      if (disableDevTools) {
        const inject = () => {
          if (document.getElementById("e2e-hide-nextjs-devtools")) return;
          const style = document.createElement("style");
          style.id = "e2e-hide-nextjs-devtools";
          style.textContent = "nextjs-portal { pointer-events: none !important; }";
          (document.head ?? document.documentElement).appendChild(style);
        };
        if (document.head) {
          inject();
        } else {
          document.addEventListener("DOMContentLoaded", inject, { once: true });
        }
      }
    },
    {
      seed: merged,
      disableDevTools: options.disableNextDevToolsPointerEvents ?? true,
    },
  );
}

/** Verifies `app-theme` persistence in `localStorage` and `<html>` class state across reload. */
export async function assertThemePersistence(
  page: Page,
  expectedTheme: Theme,
  expectedIsDark: boolean,
): Promise<void> {
  await expect
    .poll(() => page.evaluate(() => window.localStorage.getItem("app-theme")))
    .toBe(expectedTheme);
  await expect
    .poll(() =>
      page.evaluate(() => document.documentElement.classList.contains("dark")),
    )
    .toBe(expectedIsDark);

  await page.reload({ waitUntil: "domcontentloaded" });
  await expect
    .poll(() =>
      page.evaluate(() => document.documentElement.classList.contains("dark")),
    )
    .toBe(expectedIsDark);
}

/** Verifies the live `TourHubMenu` renders page guides in exact sidebar order. */
export async function assertTourHubMenuOrder(
  page: Page,
  role: TourRole,
): Promise<void> {
  const expected =
    role === "candidate" ? CANDIDATE_TOUR_PAGE_ORDER : RECRUITER_TOUR_PAGE_ORDER;
  const menu = page.getByRole("dialog", { name: /Interactive Guide/i });
  await expect(menu).toBeVisible();

  const labels = await menu.locator("ul li p.font-semibold").allTextContents();
  expected.forEach((label, index) => {
    expect(labels[index]).toContain(label);
  });
}
