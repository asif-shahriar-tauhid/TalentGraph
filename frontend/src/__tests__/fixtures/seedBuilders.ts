import type { TourMode, TourRole } from "../../components/tour/tour.types";
import type { Theme } from "../../providers/themeProvider";

/** Storage snapshot applied to `localStorage` and `sessionStorage` in tests. */
export interface StorageSeedSnapshot {
  localStorage: Record<string, string>;
  sessionStorage: Record<string, string>;
}

/** Named Interactive Product Tour seed presets. */
export type TourSeedPreset =
  | "first-time"
  | "completed"
  | "mid-page-resume"
  | "cv-builder-generate-step"
  | "settings-before-subscription";

/** Canonical Candidate Tour page order matching sidebar (`Settings` before `Subscription`). */
export const CANDIDATE_TOUR_PAGE_ORDER: readonly string[] = [
  "Dashboard",
  "My Profile",
  "SkillGraph",
  "CV Builder",
  "Explore Jobs",
  "My Applications",
  "Assessment Center",
  "Settings",
  "Subscription",
];

/** Canonical Recruiter Tour page order matching recruiter sidebar. */
export const RECRUITER_TOUR_PAGE_ORDER: readonly string[] = [
  "Dashboard",
  "Company Profile",
  "Job Management",
  "Applicants & Rankings",
  "Assessment Review",
  "Hiring Pipeline",
  "Billing & Plans",
  "Recruiter Settings",
];

/** Canonical `data-tour` selectors for CV Builder tab switching presets. */
export const CV_BUILDER_TAB_SELECTORS = {
  tabs: '[data-tour="candidate-cv-builder-tabs"]',
  setupTab: '[data-tour="cv-tab-setup"]',
  generateTab: '[data-tour="cv-tab-generate"]',
  sections: '[data-tour="cv-builder-sections"]',
  generateBtn: '[data-tour="cv-generate-save-btn"]',
  saveProfileBtn: '[data-tour="cv-save-profile-btn"]',
  downloadPdfBtn: '[data-tour="cv-download-pdf-btn"]',
} as const;

/** Metadata presets for testing CV Builder tour tab auto-switching. */
export const CV_BUILDER_TOUR_PRESETS = {
  setupSections: {
    route: "/candidate/cv-builder",
    preClickSelector: CV_BUILDER_TAB_SELECTORS.setupTab,
    targetSelector: CV_BUILDER_TAB_SELECTORS.sections,
  },
  generateCta: {
    route: "/candidate/cv-builder",
    preClickSelector: CV_BUILDER_TAB_SELECTORS.setupTab,
    targetSelector: CV_BUILDER_TAB_SELECTORS.generateBtn,
  },
  saveProfileCta: {
    route: "/candidate/cv-builder",
    preClickSelector: CV_BUILDER_TAB_SELECTORS.generateTab,
    targetSelector: CV_BUILDER_TAB_SELECTORS.saveProfileBtn,
  },
  downloadPdfCta: {
    route: "/candidate/cv-builder",
    preClickSelector: CV_BUILDER_TAB_SELECTORS.generateTab,
    targetSelector: CV_BUILDER_TAB_SELECTORS.downloadPdfBtn,
  },
} as const;

/**
 * Builds deterministic `localStorage` and `sessionStorage` state matching
 * `tour.storage.ts` keys for a given role and tour preset.
 */
export function buildTourStorageSeed(
  role: TourRole,
  preset: TourSeedPreset,
  options: {
    completedChapters?: string[];
    completedPages?: string[];
    stepIndex?: number;
    mode?: TourMode;
    rangeStart?: number;
    rangeEnd?: number | null;
  } = {},
): StorageSeedSnapshot {
  const completedKey = `tg_tour_completed_v1_${role}`;
  const chaptersKey = `tg_tour_chapters_v1_${role}`;
  const pagesKey = `tg_tour_pages_v1_${role}`;
  const sessionKey = "tg_tour_active_session_v1";

  const localStorage: Record<string, string> = {};
  const sessionStorage: Record<string, string> = {};

  if (preset === "completed") {
    localStorage[completedKey] = "true";
    localStorage[chaptersKey] = JSON.stringify(options.completedChapters ?? []);
    localStorage[pagesKey] = JSON.stringify(options.completedPages ?? []);
    return { localStorage, sessionStorage };
  }

  if (preset === "first-time") {
    return { localStorage, sessionStorage };
  }

  localStorage[completedKey] = "true";
  if (options.completedChapters?.length) {
    localStorage[chaptersKey] = JSON.stringify(options.completedChapters);
  }
  if (options.completedPages?.length) {
    localStorage[pagesKey] = JSON.stringify(options.completedPages);
  }

  const defaultSession =
    preset === "cv-builder-generate-step"
      ? { stepIndex: 10, mode: "page" as TourMode, rangeStart: 7, rangeEnd: 11 }
      : preset === "settings-before-subscription"
        ? { stepIndex: 20, mode: "full" as TourMode, rangeStart: 0, rangeEnd: null }
        : { stepIndex: 1, mode: "page" as TourMode, rangeStart: 0, rangeEnd: 2 };

  const stepIndex = options.stepIndex ?? defaultSession.stepIndex;
  const mode = options.mode ?? defaultSession.mode;
  const rangeStart = options.rangeStart ?? defaultSession.rangeStart;
  const rangeEnd =
    options.rangeEnd !== undefined ? options.rangeEnd : defaultSession.rangeEnd;

  sessionStorage[sessionKey] = JSON.stringify({
    role,
    stepIndex,
    mode,
    rangeStart,
    rangeEnd,
    chapterEndIndex: rangeEnd,
  });

  return { localStorage, sessionStorage };
}

/** Builds a storage snapshot persisting `app-theme` for `ThemeProvider`. */
export function buildThemeStorageSeed(theme: Theme): StorageSeedSnapshot {
  return {
    localStorage: { "app-theme": theme },
    sessionStorage: {},
  };
}

/** Combines multiple `StorageSeedSnapshot` objects left-to-right. */
export function mergeStorageSeeds(
  ...seeds: StorageSeedSnapshot[]
): StorageSeedSnapshot {
  const localStorage: Record<string, string> = {};
  const sessionStorage: Record<string, string> = {};
  for (const seed of seeds) {
    Object.assign(localStorage, seed.localStorage);
    Object.assign(sessionStorage, seed.sessionStorage);
  }
  return { localStorage, sessionStorage };
}

/**
 * Applies a `StorageSeedSnapshot` to `window.localStorage` and
 * `window.sessionStorage` inside Vitest/jsdom tests.
 */
export function applyStorageSeedToWindow(seed: StorageSeedSnapshot): void {
  if (typeof window === "undefined") return;
  for (const [key, value] of Object.entries(seed.localStorage)) {
    window.localStorage.setItem(key, value);
  }
  for (const [key, value] of Object.entries(seed.sessionStorage)) {
    window.sessionStorage.setItem(key, value);
  }
}
