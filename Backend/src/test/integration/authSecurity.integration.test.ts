import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import { storeOtp, verifyOtp } from "../../app/lib/otp";
import { prisma } from "../../app/lib/prisma";
import {
  OAUTH_STATE_COOKIE_NAME,
  consumeWebOAuthState,
  issueWebOAuthState,
} from "../../app/module/auth/oauthState";
import { FakeGitHub } from "../fakes";
import { seedCandidate, startTestServer, type TestServerHandle } from "./testHarness";

const extractCookiePair = (setCookieHeaders: string[], name: string): string | null => {
  for (const header of setCookieHeaders) {
    const first = header.split(";")[0]?.trim() ?? "";
    if (first.startsWith(`${name}=`)) return first;
  }
  return null;
};

describe("Auth Security Integration (Real Postgres + Real Redis)", () => {
  let srv: TestServerHandle;
  let fakeGh: FakeGitHub;
  let ghHandle: { restore: () => void };

  before(async () => {
    srv = await startTestServer();
    fakeGh = new FakeGitHub();
    ghHandle = fakeGh.install();
  });

  beforeEach(async () => {
    await srv.resetState();
    fakeGh.reset();
  });

  after(async () => {
    ghHandle?.restore();
    await srv?.close();
  });

  it("STRESS (real Redis Lua): 100 parallel OTP verifications yield exactly 1 success", async () => {
    await storeOtp({
      otpKey: "stress-otp:user@example.com",
      attemptsKey: "stress-otp-attempts:user@example.com",
      otp: "004291",
      ttlSeconds: 300,
    });

    const results = await Promise.allSettled(
      Array.from({ length: 100 }, () =>
        verifyOtp({
          otpKey: "stress-otp:user@example.com",
          attemptsKey: "stress-otp-attempts:user@example.com",
          provided: "004291",
          invalidMessage: "Invalid or expired OTP.",
        }),
      ),
    );

    const successes = results.filter((r) => r.status === "fulfilled");
    const failures = results.filter((r) => r.status === "rejected");

    assert.equal(successes.length, 1, `Expected 1 OTP success across 100 parallel Redis calls, got ${successes.length}`);
    assert.equal(failures.length, 99);
  });

  it("STRESS (real Redis Lua): 100 parallel OAuth state consumptions yield exactly 1 success", async () => {
    const issued = await issueWebOAuthState({ redirectPath: "/candidate/profile" });

    const results = await Promise.all(
      Array.from({ length: 100 }, () =>
        consumeWebOAuthState({
          state: issued.state,
          cookieNonce: issued.cookieNonce,
        }),
      ),
    );

    const valid = results.filter((r) => r.valid);
    const invalid = results.filter((r) => !r.valid);

    assert.equal(valid.length, 1, `Expected 1 state success across 100 parallel Redis calls, got ${valid.length}`);
    assert.equal(invalid.length, 99);
    assert.equal(valid[0]!.valid && valid[0]!.redirectPath, "/candidate/profile");
  });

  it("HTTP end-to-end: web OAuth state cookie binding, single-use replay rejection, and fixed error codes", async () => {
    const urlRes = await fetch(`${srv.baseUrl}/api/v1/auth/github/url?state=/candidate/settings`);
    assert.equal(urlRes.status, 200);
    const setCookies = urlRes.headers.getSetCookie();
    const stateCookieHeader = setCookies.find((c) => c.startsWith(`${OAUTH_STATE_COOKIE_NAME}=`));
    assert.ok(stateCookieHeader, "Expected HttpOnly SameSite=Lax gh_oauth_state cookie");
    assert.ok(/httponly/i.test(stateCookieHeader), `Expected HttpOnly flag: ${stateCookieHeader}`);
    assert.ok(/samesite=lax/i.test(stateCookieHeader), `Expected SameSite=Lax flag: ${stateCookieHeader}`);

    const urlJson = (await urlRes.json()) as { data: { url: string } };
    const state = new URL(urlJson.data.url).searchParams.get("state")!;
    assert.ok(state.startsWith("web."));
    const cookiePair = extractCookiePair(setCookies, OAUTH_STATE_COOKIE_NAME)!;

    // 1. Valid callback with matching cookie succeeds once
    const cbOk = await fetch(
      `${srv.baseUrl}/api/v1/auth/github/callback?code=valid_code&state=${encodeURIComponent(state)}`,
      {
        redirect: "manual",
        headers: { Cookie: cookiePair },
      },
    );
    assert.equal(cbOk.status, 302);
    assert.ok(
      (cbOk.headers.get("location") ?? "").endsWith("/candidate/settings"),
      `Unexpected redirect: ${cbOk.headers.get("location")}`,
    );

    // 2. Replaying the exact same state + cookie fails with fixed error code
    const cbReplay = await fetch(
      `${srv.baseUrl}/api/v1/auth/github/callback?code=valid_code&state=${encodeURIComponent(state)}`,
      {
        redirect: "manual",
        headers: { Cookie: cookiePair },
      },
    );
    assert.equal(cbReplay.status, 302);
    assert.ok(
      (cbReplay.headers.get("location") ?? "").includes("/login?error=invalid_oauth_state"),
      `Expected invalid_oauth_state on replay, got ${cbReplay.headers.get("location")}`,
    );
  });

  it("HTTP end-to-end: logout revokes body refreshToken AND immediately revokes accessToken via revokedBefore + role change check", async () => {
    const candidate = await seedCandidate({ email: "logout-e2e@example.com", password: "Password@123" });

    // Login -> get access + refresh tokens
    const loginRes = await fetch(`${srv.baseUrl}/api/v1/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "logout-e2e@example.com", password: "Password@123" }),
    });
    assert.equal(loginRes.status, 200);
    const { data: loginData } = (await loginRes.json()) as {
      data: { accessToken: string; refreshToken: string };
    };

    // Works before logout
    const meBefore = await fetch(`${srv.baseUrl}/api/v1/auth/me`, {
      headers: { Authorization: `Bearer ${loginData.accessToken}` },
    });
    assert.equal(meBefore.status, 200);

    // Logout passing refreshToken in body + Bearer header
    const logoutRes = await fetch(`${srv.baseUrl}/api/v1/auth/logout`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${loginData.accessToken}`,
      },
      body: JSON.stringify({ refreshToken: loginData.refreshToken }),
    });
    assert.equal(logoutRes.status, 200);

    // Both the refreshToken AND the accessToken are immediately rejected (401)
    const refreshAfter = await fetch(`${srv.baseUrl}/api/v1/auth/refresh-token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken: loginData.refreshToken }),
    });
    assert.equal(refreshAfter.status, 401);

    const meAfterLogout = await fetch(`${srv.baseUrl}/api/v1/auth/me`, {
      headers: { Authorization: `Bearer ${loginData.accessToken}` },
    });
    assert.equal(meAfterLogout.status, 401, "Access token issued before logout must be rejected immediately");

    // Re-login works, then changing role in DB immediately rejects that token (401)
    const reloginRes = await fetch(`${srv.baseUrl}/api/v1/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "logout-e2e@example.com", password: "Password@123" }),
    });
    assert.equal(reloginRes.status, 200);
    const { data: reloginData } = (await reloginRes.json()) as { data: { accessToken: string } };

    await prisma.user.update({
      where: { id: candidate.user.id },
      data: { role: "RECRUITER" },
    });

    const meAfterRoleChange = await fetch(`${srv.baseUrl}/api/v1/auth/me`, {
      headers: { Authorization: `Bearer ${reloginData.accessToken}` },
    });
    assert.equal(meAfterRoleChange.status, 401, "Access token must be rejected after role change");
  });

  it("HTTP end-to-end: malformed login payloads return 400 and do NOT burn rate limit quota", async () => {
    await seedCandidate({ email: "valid-after-bad@example.com", password: "Password@123" });

    // Send 15 invalid payloads (exceeds max=10 if rate limit ran before validation!)
    for (let i = 0; i < 15; i += 1) {
      const bad = await fetch(`${srv.baseUrl}/api/v1/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "not-an-email", password: "" }),
      });
      assert.equal(bad.status, 400);
    }

    // Valid login immediately afterward MUST still succeed (200, not 429)
    const ok = await fetch(`${srv.baseUrl}/api/v1/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "valid-after-bad@example.com", password: "Password@123" }),
    });
    assert.equal(ok.status, 200);
  });
});
