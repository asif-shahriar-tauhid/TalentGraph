import type { Page, Route } from "@playwright/test";
import {
  buildCvBootstrap,
  createCandidateScenario,
  type CandidateScenario,
  type CvBuilderTabPreset,
} from "../../src/__tests__/fixtures/candidate.fixtures";
import {
  buildOkEnvelope,
  buildPaginatedEnvelope,
  type ApiMockDescriptor,
} from "../../src/__tests__/fixtures/envelopes";
import {
  buildRecruiterBillingState,
  createRecruiterScenario,
  type RecruiterBillingPlanPreset,
  type RecruiterScenario,
} from "../../src/__tests__/fixtures/recruiter.fixtures";

/** Map of `/api/v1`-relative path keys to deterministic mock descriptors. */
export type ApiRouteOverrideMap = Record<string, ApiMockDescriptor<unknown>>;

/** Fulfills a Playwright `Route` from a typed `ApiMockDescriptor`. */
export async function fulfillApiDescriptor(
  route: Route,
  descriptor: ApiMockDescriptor<unknown>,
): Promise<void> {
  if (descriptor.delayMs && descriptor.delayMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, descriptor.delayMs));
  }
  await route.fulfill({
    status: descriptor.status,
    contentType: "application/json",
    ...(descriptor.headers ? { headers: descriptor.headers } : {}),
    body: JSON.stringify(descriptor.body),
  });
}

function resolveOverride(
  path: string,
  overrides?: ApiRouteOverrideMap,
): ApiMockDescriptor<unknown> | undefined {
  if (!overrides) return undefined;
  return overrides[path];
}

/** Installs deterministic `/api/v1/**` route handlers for a Candidate scenario. */
export async function installCandidateApiRoutes(
  page: Page,
  options: {
    scenario?: CandidateScenario;
    cvPreset?: CvBuilderTabPreset;
    overrides?: ApiRouteOverrideMap;
  } = {},
): Promise<void> {
  const bundle = createCandidateScenario(options.scenario ?? "normal");
  const cvBootstrap = options.cvPreset
    ? buildCvBootstrap(options.cvPreset)
    : bundle.cvBootstrap;

  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace(/^\/api\/v1/, "");

    const override = resolveOverride(path, options.overrides);
    if (override) return fulfillApiDescriptor(route, override);

    const pageNum = Number(url.searchParams.get("page") ?? "1") || 1;
    const limitNum = Number(url.searchParams.get("limit") ?? "10") || 10;

    if (path === "/auth/me") return fulfillApiDescriptor(route, buildOkEnvelope(bundle.user));
    if (path === "/candidate/profile") {
      return fulfillApiDescriptor(route, buildOkEnvelope(bundle.profile));
    }
    if (path === "/candidate/cv/status") {
      return fulfillApiDescriptor(route, buildOkEnvelope(bundle.cvStatus));
    }
    if (path === "/candidate/cv/parsed") {
      return fulfillApiDescriptor(
        route,
        buildOkEnvelope({ status: "COMPLETED", parsedData: null }),
      );
    }
    if (path === "/candidate/github/repos") {
      return fulfillApiDescriptor(route, buildOkEnvelope(bundle.repos));
    }
    if (path === "/candidate/github/sync/status") {
      return fulfillApiDescriptor(route, buildOkEnvelope(bundle.syncStatus));
    }
    if (path === "/candidate/skillgraph") {
      return fulfillApiDescriptor(route, buildOkEnvelope(bundle.skillGraph));
    }
    if (path === "/candidate/cv-builder/bootstrap") {
      return fulfillApiDescriptor(route, buildOkEnvelope(cvBootstrap));
    }
    if (path === "/candidate/applications") {
      return fulfillApiDescriptor(
        route,
        buildPaginatedEnvelope(bundle.applications, {
          page: pageNum,
          limit: limitNum,
        }),
      );
    }
    if (path === "/jobs") {
      return fulfillApiDescriptor(
        route,
        buildPaginatedEnvelope(bundle.jobs, { page: pageNum, limit: limitNum }),
      );
    }
    if (path === "/notifications") {
      return fulfillApiDescriptor(
        route,
        buildPaginatedEnvelope(bundle.notifications, {
          page: pageNum,
          limit: limitNum,
        }),
      );
    }
    if (path === "/notifications/unread-count") {
      return fulfillApiDescriptor(
        route,
        buildOkEnvelope({ unreadCount: bundle.unreadCount }),
      );
    }
    if (path === "/payments/entitlements") {
      return fulfillApiDescriptor(route, buildOkEnvelope(bundle.entitlements));
    }
    if (path === "/payments/my-payments") {
      return fulfillApiDescriptor(
        route,
        buildPaginatedEnvelope(bundle.payments, {
          page: pageNum,
          limit: limitNum,
        }),
      );
    }
    if (path === "/users/me/data") {
      return fulfillApiDescriptor(route, buildOkEnvelope(bundle.user));
    }

    return fulfillApiDescriptor(route, buildOkEnvelope({}));
  });
}

/** Installs deterministic `/api/v1/**` route handlers for a Recruiter scenario. */
export async function installRecruiterApiRoutes(
  page: Page,
  options: {
    scenario?: RecruiterScenario;
    billingPlan?: RecruiterBillingPlanPreset;
    overrides?: ApiRouteOverrideMap;
  } = {},
): Promise<void> {
  const bundle = createRecruiterScenario(options.scenario ?? "normal");
  const billing = options.billingPlan
    ? buildRecruiterBillingState(options.billingPlan)
    : bundle.billing;

  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace(/^\/api\/v1/, "");

    const override = resolveOverride(path, options.overrides);
    if (override) return fulfillApiDescriptor(route, override);

    const pageNum = Number(url.searchParams.get("page") ?? "1") || 1;
    const limitNum = Number(url.searchParams.get("limit") ?? "10") || 10;

    if (path === "/auth/me") return fulfillApiDescriptor(route, buildOkEnvelope(bundle.user));
    if (path === "/recruiter/company") {
      return fulfillApiDescriptor(route, buildOkEnvelope(bundle.company));
    }
    if (path === "/recruiter/dashboard") {
      return fulfillApiDescriptor(route, buildOkEnvelope(bundle.dashboard));
    }
    if (path === "/recruiter/jobs") {
      return fulfillApiDescriptor(
        route,
        buildPaginatedEnvelope(bundle.jobs, { page: pageNum, limit: limitNum }),
      );
    }
    if (/^\/recruiter\/jobs\/[^/]+\/applicants$/.test(path)) {
      return fulfillApiDescriptor(route, buildOkEnvelope(bundle.pipeline));
    }
    if (path === "/recruiter/assessments/templates") {
      return fulfillApiDescriptor(
        route,
        buildOkEnvelope(bundle.assessmentTemplates),
      );
    }
    if (/^\/recruiter\/assessments\/templates\/[^/]+\/attempts$/.test(path)) {
      return fulfillApiDescriptor(
        route,
        buildOkEnvelope({
          template: {
            id: bundle.assessmentTemplates[0]?.id ?? "tpl-1",
            title:
              bundle.assessmentTemplates[0]?.title ??
              "TypeScript Architecture Screening",
            description:
              bundle.assessmentTemplates[0]?.description ??
              "Timed proctored exam.",
            overallDurationSecs: 1800,
            startsAt: "2026-12-26T10:00:00.000Z",
            endsAt: "2026-12-27T10:00:00.000Z",
            questionCount: 10,
            maxPossibleScore: 100,
            jobs: [],
          },
          attempts: bundle.assessmentAttempts,
        }),
      );
    }
    if (path === "/payments/entitlements") {
      return fulfillApiDescriptor(route, buildOkEnvelope(billing.entitlements));
    }
    if (path === "/payments/my-payments") {
      return fulfillApiDescriptor(
        route,
        buildPaginatedEnvelope(billing.payments, {
          page: pageNum,
          limit: limitNum,
        }),
      );
    }
    if (path === "/notifications") {
      return fulfillApiDescriptor(
        route,
        buildPaginatedEnvelope(bundle.notifications, {
          page: pageNum,
          limit: limitNum,
        }),
      );
    }
    if (path === "/notifications/unread-count") {
      return fulfillApiDescriptor(route, buildOkEnvelope({ unreadCount: 0 }));
    }
    if (path === "/users/sub-recruiters") {
      return fulfillApiDescriptor(route, buildOkEnvelope(bundle.subRecruiters));
    }
    if (path === "/users/me/data") {
      return fulfillApiDescriptor(route, buildOkEnvelope(bundle.user));
    }

    return fulfillApiDescriptor(route, buildOkEnvelope({}));
  });
}
