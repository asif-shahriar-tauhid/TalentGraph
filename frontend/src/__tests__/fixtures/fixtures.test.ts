import { beforeEach, describe, expect, it } from "vitest";
import {
  API_ERROR_PRESETS,
  CANDIDATE_TOUR_PAGE_ORDER,
  CV_BUILDER_TOUR_PRESETS,
  RECRUITER_TOUR_PAGE_ORDER,
  applyStorageSeedToWindow,
  buildCreatedEnvelope,
  buildCvBootstrap,
  buildDelayedEnvelope,
  buildEmptyListEnvelope,
  buildErrorEnvelope,
  buildOkEnvelope,
  buildPaginatedEnvelope,
  buildRateLimitError,
  buildRecruiterBillingState,
  buildThemeStorageSeed,
  buildTourStorageSeed,
  buildValidationError,
  createCandidateScenario,
  createRecruiterScenario,
  mergeStorageSeeds,
  type ApiErrorStatus,
  type CandidateScenario,
  type RecruiterBillingPlanPreset,
  type RecruiterScenario,
} from "./index";

describe("shared mock fixture and seed-builder suite", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  describe("envelopes", () => {
    it("builds 200, 201, empty list, paginated, and delayed envelopes", () => {
      expect(buildOkEnvelope({ ok: true }).status).toBe(200);
      expect(buildCreatedEnvelope({ id: "1" }).status).toBe(201);

      const empty = buildEmptyListEnvelope({ limit: 15 });
      expect(empty.body).toEqual({
        success: true,
        statusCode: 200,
        message: "No records found",
        data: [],
        meta: { page: 1, limit: 15, total: 0, totalPages: 0 },
      });

      const items = Array.from({ length: 12 }, (_, idx) => idx + 1);
      const page2 = buildPaginatedEnvelope(items, { page: 2, limit: 5 });
      expect(page2.body.success).toBe(true);
      if (page2.body.success) {
        expect(page2.body.data).toEqual([6, 7, 8, 9, 10]);
        expect(page2.body.meta).toEqual({
          page: 2,
          limit: 5,
          total: 12,
          totalPages: 3,
        });
      }

      const delayed = buildDelayedEnvelope({ ready: true }, 450);
      expect(delayed.delayMs).toBe(450);
      expect(delayed.status).toBe(200);
    });

    it.each<ApiErrorStatus>([400, 401, 403, 404, 409, 422, 429, 500])(
      "builds deterministic %d error envelope",
      (status) => {
        const descriptor = buildErrorEnvelope(status);
        expect(descriptor.status).toBe(status);
        expect(descriptor.body.success).toBe(false);
        expect(API_ERROR_PRESETS[status]().status).toBe(status);
      },
    );

    it("includes field errors for 422 and Retry-After header for 429", () => {
      const validation = buildValidationError([
        { field: "email", message: "Invalid email" },
      ]);
      expect(validation.body.success).toBe(false);
      if ("errorMessages" in validation.body) {
        expect(validation.body.errorMessages).toEqual([
          { field: "email", message: "Invalid email" },
        ]);
      } else {
        expect.fail("Expected errorMessages in 422 error envelope");
      }

      const rateLimit = buildRateLimitError(120);
      expect(rateLimit.headers?.["Retry-After"]).toBe("120");
    });
  });

  describe("candidate fixtures", () => {
    it.each<CandidateScenario>([
      "normal",
      "minimal",
      "longText",
      "empty",
      "paginated",
    ])("creates coherent candidate bundle for %s scenario", (scenario) => {
      const bundle = createCandidateScenario(scenario);
      expect(bundle.scenario).toBe(scenario);
      expect(bundle.user.role).toBe("CANDIDATE");

      if (scenario === "empty") {
        expect(bundle.applications).toHaveLength(0);
        expect(bundle.skillGraph.nodes).toHaveLength(0);
        expect(bundle.cvStatus.status).toBe("NOT_UPLOADED");
      }
      if (scenario === "paginated") {
        expect(bundle.applications).toHaveLength(25);
        expect(bundle.jobs).toHaveLength(25);
        expect(bundle.notifications).toHaveLength(25);
      }
      if (scenario === "longText") {
        expect(bundle.profile.headline.length).toBeGreaterThan(100);
      }
    });

    it("supports all CV Builder tab/quota presets", () => {
      expect(buildCvBootstrap("setup-with-draft").latestDraft).not.toBeNull();
      expect(buildCvBootstrap("setup-locked").latestDraft).toBeNull();
      expect(buildCvBootstrap("quota-exhausted").quota.remaining).toBe(0);
      expect(buildCvBootstrap("incomplete-profile").profileReadiness.isComplete).toBe(
        false,
      );
    });
  });

  describe("recruiter fixtures", () => {
    it.each<RecruiterScenario>([
      "normal",
      "minimal",
      "unverified",
      "longText",
      "empty",
      "paginated",
    ])("creates coherent recruiter bundle for %s scenario", (scenario) => {
      const bundle = createRecruiterScenario(scenario);
      expect(bundle.scenario).toBe(scenario);
      expect(bundle.user.role).toBe("RECRUITER");

      if (scenario === "empty") {
        expect(bundle.company).toBeNull();
        expect(bundle.jobs).toHaveLength(0);
      }
      if (scenario === "unverified") {
        expect(bundle.company?.verificationStatus).toBe("PENDING");
      }
      if (scenario === "paginated") {
        expect(bundle.jobs).toHaveLength(20);
        expect(bundle.pipeline.applicants).toHaveLength(25);
      }
    });

    it.each<RecruiterBillingPlanPreset>([
      "FREE",
      "STARTER",
      "GROWTH",
      "PAY_PER_JOB",
    ])("creates deterministic billing state for %s plan", (plan) => {
      const state = buildRecruiterBillingState(plan);
      expect(state.entitlements.ownerType).toBe("COMPANY");
      expect(state.entitlements.tier).toBe(plan);
      if (plan === "FREE") {
        expect(state.payments).toHaveLength(0);
      } else {
        expect(state.payments.length).toBeGreaterThan(0);
      }
    });
  });

  describe("seedBuilders", () => {
    it("preserves exact sidebar page ordering (Settings before Subscription)", () => {
      expect(CANDIDATE_TOUR_PAGE_ORDER.indexOf("Settings")).toBeLessThan(
        CANDIDATE_TOUR_PAGE_ORDER.indexOf("Subscription"),
      );
      expect(RECRUITER_TOUR_PAGE_ORDER).toHaveLength(8);
      expect(CV_BUILDER_TOUR_PRESETS.saveProfileCta.preClickSelector).toBe(
        '[data-tour="cv-tab-generate"]',
      );
    });

    it("builds, merges, and applies tour and theme storage seeds", () => {
      const tourSeed = buildTourStorageSeed("candidate", "cv-builder-generate-step");
      const themeSeed = buildThemeStorageSeed("light");
      const merged = mergeStorageSeeds(tourSeed, themeSeed);

      applyStorageSeedToWindow(merged);

      expect(window.localStorage.getItem("app-theme")).toBe("light");
      expect(
        window.localStorage.getItem("tg_tour_completed_v1_candidate"),
      ).toBe("true");
      expect(
        window.sessionStorage.getItem("tg_tour_active_session_v1"),
      ).toContain('"stepIndex":10');
    });
  });
});
