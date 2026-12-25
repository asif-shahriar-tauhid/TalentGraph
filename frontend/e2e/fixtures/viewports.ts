import { expect, type Page } from "@playwright/test";

/** Canonical responsive viewport keys used across web E2E specs. */
export type ViewportPresetKey =
  | "mobile360"
  | "mobile390"
  | "tablet768"
  | "laptop1280"
  | "desktop1440";

/** Viewport dimension preset definition. */
export interface ViewportPreset {
  width: number;
  height: number;
  label: string;
}

/** Standard responsive viewport matrix from 360px mobile to 1440px desktop. */
export const RESPONSIVE_VIEWPORTS: Record<ViewportPresetKey, ViewportPreset> = {
  mobile360: { width: 360, height: 800, label: "Mobile 360×800" },
  mobile390: { width: 390, height: 844, label: "Mobile 390×844" },
  tablet768: { width: 768, height: 1024, label: "Tablet 768×1024" },
  laptop1280: { width: 1280, height: 800, label: "Laptop 1280×800" },
  desktop1440: { width: 1440, height: 900, label: "Desktop 1440×900" },
};

/** Sets the Playwright page viewport to a named responsive preset. */
export async function setViewportPreset(
  page: Page,
  preset: ViewportPresetKey,
): Promise<void> {
  const { width, height } = RESPONSIVE_VIEWPORTS[preset];
  await page.setViewportSize({ width, height });
}

/** Asserts that no horizontal page overflow occurs beyond `tolerancePx`. */
export async function assertZeroHorizontalOverflow(
  page: Page,
  tolerancePx = 1,
): Promise<void> {
  const { scrollWidth, innerWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(
    scrollWidth,
    `Expected scrollWidth (${scrollWidth}) <= innerWidth (${innerWidth}) + ${tolerancePx}`,
  ).toBeLessThanOrEqual(innerWidth + tolerancePx);
}

/** Asserts that the first visible element matching `selector` lies within the viewport. */
export async function assertElementInsideViewport(
  page: Page,
  selector: string,
  options: { tolerancePx?: number } = {},
): Promise<void> {
  const tolerance = options.tolerancePx ?? 1;
  const locator = page.locator(selector).first();
  await expect(locator).toBeVisible();

  const metrics = await locator.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return {
      top: r.top,
      left: r.left,
      right: r.right,
      bottom: r.bottom,
      width: r.width,
      height: r.height,
      vw: window.innerWidth,
      vh: window.innerHeight,
    };
  });

  expect(metrics.width).toBeGreaterThan(0);
  expect(metrics.height).toBeGreaterThan(0);
  expect(metrics.left).toBeGreaterThanOrEqual(-tolerance);
  expect(metrics.right).toBeLessThanOrEqual(metrics.vw + tolerance);
  expect(metrics.top).toBeGreaterThanOrEqual(-tolerance);
  expect(metrics.bottom).toBeLessThanOrEqual(metrics.vh + tolerance);
}

/** Asserts the active tour spotlight ring is visible and does not overlap the tooltip. */
export async function assertNoTooltipOverlap(
  page: Page,
  options: { maxOverlapAreaPx?: number } = {},
): Promise<void> {
  const maxOverlap = options.maxOverlapAreaPx ?? 4;
  await expect(page.locator(".tg-tour-focus-ring")).toBeVisible();
  await expect(page.locator("[data-tour-tooltip]")).toBeVisible();

  const metrics = await page.evaluate(() => {
    const ring = document.querySelector(".tg-tour-focus-ring");
    const tip = document.querySelector("[data-tour-tooltip]");
    if (!ring || !tip) return null;
    const r = ring.getBoundingClientRect();
    const t = tip.getBoundingClientRect();
    const w = Math.max(0, Math.min(r.right, t.right) - Math.max(r.left, t.left));
    const h = Math.max(0, Math.min(r.bottom, t.bottom) - Math.max(r.top, t.top));
    return {
      overlapArea: w * h,
      ringWidth: r.width,
      ringHeight: r.height,
      ringLeft: r.left,
      ringRight: r.right,
      ringTop: r.top,
      ringBottom: r.bottom,
      vw: window.innerWidth,
      vh: window.innerHeight,
    };
  });

  expect(metrics).not.toBeNull();
  if (!metrics) return;

  expect(metrics.ringWidth).toBeGreaterThanOrEqual(8);
  expect(metrics.ringHeight).toBeGreaterThanOrEqual(8);
  expect(metrics.ringLeft).toBeGreaterThanOrEqual(0);
  expect(metrics.ringRight).toBeLessThanOrEqual(metrics.vw + 1);
  expect(metrics.ringTop).toBeGreaterThanOrEqual(0);
  expect(metrics.ringBottom).toBeLessThanOrEqual(metrics.vh + 1);
  expect(metrics.overlapArea).toBeLessThanOrEqual(maxOverlap);
}

/** Verifies zero overflow and presence of key landmark selectors on the page. */
export async function assertResponsiveLandmarks(
  page: Page,
  options: { requiredSelectors?: string[] } = {},
): Promise<void> {
  await assertZeroHorizontalOverflow(page);
  for (const selector of options.requiredSelectors ?? ["main"]) {
    await expect(page.locator(selector).first()).toBeVisible();
  }
}

/** Runs an assertion callback across the selected responsive viewport presets. */
export async function runAcrossViewports(
  page: Page,
  presets: readonly ViewportPresetKey[],
  assertion: (preset: ViewportPresetKey, size: ViewportPreset) => Promise<void>,
): Promise<void> {
  for (const key of presets) {
    await setViewportPreset(page, key);
    await assertion(key, RESPONSIVE_VIEWPORTS[key]);
  }
}
