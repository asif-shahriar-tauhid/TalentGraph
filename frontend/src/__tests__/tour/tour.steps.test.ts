import { describe, expect, it } from "vitest";
import {
  TOUR_DASHBOARD_PATH,
  TOUR_STEPS,
  getTourChapters,
  getTourPageForPath,
  getTourPages,
  normalizeTourPath,
} from "@/components/tour/tour.steps";
import type { TourRole } from "@/components/tour/tour.types";

const EXPECTED_CANDIDATE_ORDER = [
  "/candidate/dashboard",
  "/candidate/profile",
  "/candidate/skillgraph",
  "/candidate/cv-builder",
  "/candidate/jobs",
  "/candidate/applications",
  "/candidate/assessments",
  "/candidate/settings",
  "/candidate/subscription",
];

const EXPECTED_RECRUITER_ORDER = [
  "/recruiter/dashboard",
  "/recruiter/company",
  "/recruiter/jobs",
  "/recruiter/applicants",
  "/recruiter/assessments",
  "/recruiter/pipeline",
  "/recruiter/billing",
  "/recruiter/settings",
  "/recruiter/archive",
];

describe("tour.steps", () => {
  const roles: TourRole[] = ["candidate", "recruiter"];

  it("maps dashboard base paths per role", () => {
    expect(TOUR_DASHBOARD_PATH.candidate).toBe("/candidate/dashboard");
    expect(TOUR_DASHBOARD_PATH.recruiter).toBe("/recruiter/dashboard");
  });

  it.each(roles)("ensures step integrity for %s tour", (role) => {
    const steps = TOUR_STEPS[role];
    expect(steps.length).toBeGreaterThan(0);

    const ids = new Set<string>();
    for (const step of steps) {
      expect(step.id.trim().length).toBeGreaterThan(0);
      expect(ids.has(step.id)).toBe(false);
      ids.add(step.id);

      expect(step.route.startsWith("/")).toBe(true);
      expect(step.selector.trim().length).toBeGreaterThan(0);
      expect(step.title.trim().length).toBeGreaterThan(0);
      expect(step.description.trim().length).toBeGreaterThan(0);
      expect(step.pageName.trim().length).toBeGreaterThan(0);
      expect(step.chapterId.trim().length).toBeGreaterThan(0);
      expect(step.chapterNumber).toBeGreaterThanOrEqual(1);
    }
  });

  it("orders Candidate pages strictly to match sidebar navigation (Settings before Subscription)", () => {
    const candidateRoutes = getTourPages("candidate").map((page) => page.route);
    expect(candidateRoutes).toEqual(EXPECTED_CANDIDATE_ORDER);

    const settingsIndex = candidateRoutes.indexOf("/candidate/settings");
    const subscriptionIndex = candidateRoutes.indexOf("/candidate/subscription");
    expect(settingsIndex).toBeGreaterThan(-1);
    expect(subscriptionIndex).toBeGreaterThan(settingsIndex);
  });

  it("orders Recruiter pages strictly to match sidebar navigation", () => {
    const recruiterRoutes = getTourPages("recruiter").map((page) => page.route);
    expect(recruiterRoutes).toEqual(EXPECTED_RECRUITER_ORDER);

    const settingsIndex = recruiterRoutes.indexOf("/recruiter/settings");
    const archiveIndex = recruiterRoutes.indexOf("/recruiter/archive");
    expect(settingsIndex).toBeGreaterThan(-1);
    expect(archiveIndex).toBe(settingsIndex + 1);
  });

  it("includes Job Archive sidebar tour step with right placement and fallback", () => {
    const archiveStep = TOUR_STEPS.recruiter.find(
      (step) => step.id === "recruiter-job-archive-nav",
    );
    expect(archiveStep).toBeDefined();
    expect(archiveStep?.route).toBe("/recruiter/archive");
    expect(archiveStep?.selector).toBe('[data-tour="recruiter-nav-archive"]');
    expect(archiveStep?.fallbackSelector).toBe(
      '[data-tour="recruiter-archive-panel"]',
    );
    expect(archiveStep?.sidebarTarget).toBe(true);
    expect(archiveStep?.placement).toBe("right");
  });

  it("defines preClickSelector tab auto-switches for CV Builder steps", () => {
    const steps = TOUR_STEPS.candidate;
    const byId = new Map(steps.map((step) => [step.id, step]));

    expect(byId.get("cv-builder-sections")?.preClickSelector).toBe(
      '[data-tour="cv-tab-setup"]',
    );
    expect(byId.get("cv-generate-save-btn")?.preClickSelector).toBe(
      '[data-tour="cv-tab-setup"]',
    );
    expect(byId.get("cv-save-profile-btn")?.preClickSelector).toBe(
      '[data-tour="cv-tab-generate"]',
    );
    expect(byId.get("cv-download-pdf-btn")?.preClickSelector).toBe(
      '[data-tour="cv-tab-generate"]',
    );
  });

  it("includes candidate Inspect & Apply and mobile APK download anchors", () => {
    const ids = TOUR_STEPS.candidate.map((step) => step.id);
    expect(ids).toContain("jobs-inspect-apply-btn");
    expect(ids).toContain("candidate-mobile-apk-download");
    expect(ids).toContain("settings-complete-deletion-btn");
    expect(ids).toContain("candidate-replay-tour");
  });

  it("normalizes trailing slashes and base portal aliases", () => {
    expect(normalizeTourPath("/candidate")).toBe("/candidate/dashboard");
    expect(normalizeTourPath("/candidate/")).toBe("/candidate/dashboard");
    expect(normalizeTourPath("/recruiter")).toBe("/recruiter/dashboard");
    expect(normalizeTourPath("/recruiter/jobs///")).toBe("/recruiter/jobs");
    expect(normalizeTourPath("/")).toBe("/");
  });

  it.each(roles)("computes contiguous chapter and page ranges for %s", (role) => {
    const totalSteps = TOUR_STEPS[role].length;
    const chapters = getTourChapters(role);
    const pages = getTourPages(role);

    const chapterStepSum = chapters.reduce((acc, ch) => acc + ch.stepCount, 0);
    const pageStepSum = pages.reduce((acc, page) => acc + page.stepCount, 0);

    expect(chapterStepSum).toBe(totalSteps);
    expect(pageStepSum).toBe(totalSteps);

    for (const ch of chapters) {
      expect(ch.endIndex - ch.startIndex + 1).toBe(ch.stepCount);
      expect(ch.subtitle.length).toBeGreaterThan(0);
    }

    for (const page of pages) {
      expect(page.endIndex - page.startIndex + 1).toBe(page.stepCount);
    }
  });

  it("resolves getTourPageForPath with alias normalization and null fallback", () => {
    expect(getTourPageForPath("candidate", "/candidate")?.route).toBe(
      "/candidate/dashboard",
    );
    expect(getTourPageForPath("recruiter", "/recruiter/billing/")?.pageName).toBe(
      "Billing & Plans",
    );
    expect(getTourPageForPath("candidate", "/unknown/path")).toBeNull();
  });
});
