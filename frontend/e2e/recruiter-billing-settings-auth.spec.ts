import { expect, test, type Page } from "@playwright/test";
import {
  assertThemePersistence,
  assertZeroHorizontalOverflow,
  buildServerError,
  buildUnauthorizedError,
  createUnsignedJwt,
  installRecruiterApiRoutes,
  seedBrowserClientState,
} from "./fixtures";

function createExpiredJwt(role: "CANDIDATE" | "RECRUITER"): string {
  const encode = (obj: Record<string, unknown>) =>
    Buffer.from(JSON.stringify(obj), "utf8")
      .toString("base64")
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
  return `${encode({ alg: "HS256", typ: "JWT" })}.${encode({
    userId: "expired-user",
    email: "expired@talentgraph.test",
    name: "Expired Session",
    role,
    exp: Math.floor(Date.now() / 1000) - 3600,
  })}.sig`;
}

async function addCookie(page: Page, value: string): Promise<void> {
  await page.context().addCookies([
    {
      name: "accessToken",
      value,
      url: "http://localhost:3000",
      sameSite: "Lax",
    },
  ]);
}

test.describe("Recruiter Billing, Settings & Auth/401/Expired guards", () => {
  test("renders /recruiter/billing plans, invoice search, and FREE preset cleanly", async ({
    page,
  }) => {
    await addCookie(page, createUnsignedJwt("RECRUITER"));
    await seedBrowserClientState(page, {
      role: "recruiter",
      tourPreset: "completed",
      theme: "dark",
    });
    await installRecruiterApiRoutes(page, {
      scenario: "normal",
      billingPlan: "STARTER",
    });

    await page.goto("/recruiter/billing");
    await expect(
      page.locator('[data-tour="recruiter-billing-plans"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-tour="recruiter-billing-bkash-btn"]'),
    ).toBeVisible();

    const invoiceSearch = page.getByPlaceholder("Search invoices, plans, refs...");
    await invoiceSearch.fill("INV-REC-2026-0001");
    await expect(page.getByText("INV-REC-2026-0001").first()).toBeVisible();
    await assertZeroHorizontalOverflow(page);

    await page.unroute("**/api/v1/**");
    await installRecruiterApiRoutes(page, {
      scenario: "normal",
      billingPlan: "FREE",
    });
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(
      page.locator('[data-tour="recruiter-billing-plans"]'),
    ).toBeVisible();
    await assertZeroHorizontalOverflow(page);
  });

  test("renders /recruiter/settings, validates password mismatch, and persists theme", async ({
    page,
  }) => {
    await addCookie(page, createUnsignedJwt("RECRUITER"));
    await seedBrowserClientState(page, {
      role: "recruiter",
      tourPreset: "completed",
      theme: "dark",
    });
    await installRecruiterApiRoutes(page, { scenario: "normal" });

    await page.goto("/recruiter/settings");
    await expect(
      page.locator('[data-tour="recruiter-settings-panel"]'),
    ).toBeVisible();

    await page.getByPlaceholder("Current password").fill("OldPass@1");
    await page.getByPlaceholder("New password", { exact: true }).fill("NewPass@2");
    await page.getByPlaceholder("Confirm new password").fill("WrongPass@3");
    await page.getByRole("button", { name: /Update Password/i }).click();
    await expect(page.getByText(/do not match/i)).toBeVisible();
    await assertZeroHorizontalOverflow(page);

    const toggle = page
      .locator('[data-portal] div.sticky button[aria-label^="Switch to "]:visible')
      .first();
    await expect(toggle).toBeVisible();
    await toggle.click();
    await assertThemePersistence(page, "light", false);
  });

  test("redirects expired JWT cookies and 401 session responses to /login", async ({
    page,
  }) => {
    await addCookie(page, createExpiredJwt("CANDIDATE"));
    await page.goto("/candidate/profile");
    await expect(page).toHaveURL(/\/login\?redirect=%2Fcandidate%2Fprofile/);

    await page.context().clearCookies();
    await addCookie(page, createExpiredJwt("RECRUITER"));
    await page.goto("/recruiter/billing");
    await expect(page).toHaveURL(/\/login\?redirect=%2Frecruiter%2Fbilling/);

    await page.context().clearCookies();
    await addCookie(page, createUnsignedJwt("RECRUITER"));
    await seedBrowserClientState(page, {
      role: "recruiter",
      tourPreset: "completed",
    });
    await installRecruiterApiRoutes(page, {
      scenario: "normal",
      overrides: {
        "/auth/me": buildUnauthorizedError(),
        "/auth/refresh-token": buildUnauthorizedError(),
      },
    });
    await page.goto("/recruiter/billing");
    await expect(page).toHaveURL(/\/login\?redirect=/);
  });

  test("blocks recruiter cross-role access to /candidate/settings", async ({
    page,
  }) => {
    await addCookie(page, createUnsignedJwt("RECRUITER"));
    await seedBrowserClientState(page, {
      role: "recruiter",
      tourPreset: "completed",
    });
    await installRecruiterApiRoutes(page, { scenario: "normal" });

    await page.goto("/candidate/settings");
    await expect(page).toHaveURL(/\/(recruiter(\/dashboard)?|login\?redirect=)/);
    expect(page.url()).not.toContain("/candidate/settings");
  });

  test("breaks /recruiter redirect loop with stale HttpOnly cookie and renders authenticated /recruiter", async ({
    page,
  }) => {
    await page.context().addCookies([
      {
        name: "accessToken",
        value: createUnsignedJwt("RECRUITER"),
        url: "http://localhost:3000",
        httpOnly: true,
        sameSite: "Lax",
      },
    ]);
    await installRecruiterApiRoutes(page, {
      scenario: "normal",
      overrides: {
        "/auth/me": buildServerError({ message: "Backend unavailable" }),
        "/auth/refresh-token": buildUnauthorizedError(),
      },
    });

    await page.goto("/recruiter");
    await expect(page).toHaveURL(/\/login\?redirect=/);
    await expect(
      page.getByRole("heading", { name: /Access Ground Truth/i }),
    ).toBeVisible();
    await expect(
      page.getByText("Session required. Redirecting to login..."),
    ).toHaveCount(0);

    const remainingCookies = await page.context().cookies("http://localhost:3000");
    expect(remainingCookies.find((c) => c.name === "accessToken")).toBeUndefined();

    // Authenticated session renders /recruiter -> /recruiter/dashboard cleanly
    await page.unroute("**/api/v1/**");
    await addCookie(page, createUnsignedJwt("RECRUITER"));
    await seedBrowserClientState(page, {
      role: "recruiter",
      tourPreset: "completed",
    });
    await installRecruiterApiRoutes(page, { scenario: "normal" });
    await page.goto("/recruiter");
    await expect(page).toHaveURL(/\/recruiter\/dashboard/);
    await expect(
      page.getByRole("heading", { name: /Recruitment Operations/i }),
    ).toBeVisible();
  });
});
