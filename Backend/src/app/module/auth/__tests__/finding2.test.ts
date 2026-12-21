import "../../../../test/setup";
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { installFakeRedis } from "../../../../test/fakeRedis";
import { FakeClock } from "../../../../test/fakes";
import { AuthController } from "../auth.controller";
import { AuthRoutes } from "../auth.route";
import { AuthService } from "../auth.service";
import {
  OAUTH_STATE_TTL_SECONDS,
  consumeWebOAuthState,
  issueWebOAuthState,
} from "../oauthState";

const store = installFakeRedis();

interface MockRes {
  cookiesSet: Array<{ name: string; value: string; options: Record<string, unknown> }>;
  cookiesCleared: Array<{ name: string; options: Record<string, unknown> }>;
  redirectUrl: string | null;
  statusCode: number | null;
  jsonBody: any;
  cookie: (name: string, value: string, options: Record<string, unknown>) => MockRes;
  clearCookie: (name: string, options: Record<string, unknown>) => MockRes;
  redirect: (url: string) => void;
  status: (code: number) => MockRes;
  json: (body: any) => MockRes;
}

const createMockRes = (): MockRes => {
  const res: MockRes = {
    cookiesSet: [],
    cookiesCleared: [],
    redirectUrl: null,
    statusCode: null,
    jsonBody: null,
    cookie(name, value, options) {
      res.cookiesSet.push({ name, value, options });
      return res;
    },
    clearCookie(name, options) {
      res.cookiesCleared.push({ name, options });
      return res;
    },
    redirect(url) {
      res.redirectUrl = url;
    },
    status(code) {
      res.statusCode = code;
      return res;
    },
    json(body) {
      res.jsonBody = body;
      return res;
    },
  };
  return res;
};

const invokeHandler = async (handler: Function, req: Record<string, unknown>, res: MockRes) => {
  let err: unknown;
  await new Promise<void>((resolve) => {
    const maybePromise = handler(req, res, (e?: unknown) => {
      err = e;
      resolve();
    });
    Promise.resolve(maybePromise).then(() => resolve(), (e) => {
      err = e;
      resolve();
    });
  });
  if (err) throw err;
};

describe("Finding 2: Single-Use Cookie-Bound OAuth State & Fixed Error Codes", () => {
  const origGithubAuthCallback = AuthService.githubAuthCallback;

  beforeEach(() => store.reset());
  afterEach(() => {
    AuthService.githubAuthCallback = origGithubAuthCallback;
  });

  it("2.1 web GET /auth/github/url generates random state in Redis bound to HttpOnly SameSite=Lax cookie", async () => {
    const res = createMockRes();
    await invokeHandler(AuthController.getGithubAuthUrl, { query: { state: "/candidate/profile" } }, res);

    assert.equal(res.statusCode, 200);
    const authorizeUrl = new URL(res.jsonBody.data.url);
    const issuedState = authorizeUrl.searchParams.get("state") ?? "";

    // Must NOT echo raw path "/candidate/profile" as the OAuth state!
    assert.notEqual(issuedState, "/candidate/profile");
    assert.ok(issuedState.startsWith("web."), `Expected server-issued web state, got "${issuedState}"`);
    assert.ok(issuedState.length >= 36, "State must have high cryptographic entropy");

    // Must set HttpOnly SameSite=Lax state-binding cookie
    const stateCookie = res.cookiesSet.find((c) => c.name === "gh_oauth_state");
    assert.ok(stateCookie, "Expected gh_oauth_state binding cookie");
    assert.equal(stateCookie.options.httpOnly, true);
    assert.equal(String(stateCookie.options.sameSite).toLowerCase(), "lax");

    // Must store state in Redis with TTL
    assert.ok(store.strings.has(`oauth-state:${issuedState}`), "State must be stored in Redis");
    assert.ok((store.ttls.get(`oauth-state:${issuedState}`) ?? 0) > 0, "State must have a TTL");
  });

  it("2.2 BVA: rejects missing, raw-path, wrong-cookie, expired, and reused state without exchanging code", async () => {
    let exchangeCalls = 0;
    AuthService.githubAuthCallback = async () => {
      exchangeCalls += 1;
      return {
        user: { id: "u1", role: "CANDIDATE" } as any,
        accessToken: "acc",
        refreshToken: "ref",
      };
    };

    // 1. Missing state -> rejected, 0 exchanges
    const rMissing = createMockRes();
    await invokeHandler(AuthController.githubAuthRedirectCallback, { query: { code: "c1" }, cookies: {} }, rMissing);
    assert.equal(exchangeCalls, 0);
    assert.ok(rMissing.redirectUrl?.includes("/login?error=invalid_oauth_state"), `got ${rMissing.redirectUrl}`);

    // 2. Raw path state "/candidate" (login CSRF attempt) -> rejected, 0 exchanges
    const rRawPath = createMockRes();
    await invokeHandler(
      AuthController.githubAuthRedirectCallback,
      { query: { code: "c1", state: "/candidate" }, cookies: {} },
      rRawPath,
    );
    assert.equal(exchangeCalls, 0);
    assert.ok(rRawPath.redirectUrl?.includes("/login?error=invalid_oauth_state"), `got ${rRawPath.redirectUrl}`);

    // 3. Valid issued state, wrong/missing cookie -> rejected, 0 exchanges
    const urlRes = createMockRes();
    await invokeHandler(AuthController.getGithubAuthUrl, { query: { state: "/candidate" } }, urlRes);
    const state = new URL(urlRes.jsonBody.data.url).searchParams.get("state")!;
    const nonce = urlRes.cookiesSet.find((c) => c.name === "gh_oauth_state")!.value;

    const rWrongCookie = createMockRes();
    await invokeHandler(
      AuthController.githubAuthRedirectCallback,
      { query: { code: "c1", state }, cookies: { gh_oauth_state: "wrong-nonce" } },
      rWrongCookie,
    );
    assert.equal(exchangeCalls, 0);
    assert.ok(rWrongCookie.redirectUrl?.includes("/login?error=invalid_oauth_state"), `got ${rWrongCookie.redirectUrl}`);

    // 4. Reusing that already-consumed state even with the right cookie -> rejected!
    const rReusedAfterMismatch = createMockRes();
    await invokeHandler(
      AuthController.githubAuthRedirectCallback,
      { query: { code: "c1", state }, cookies: { gh_oauth_state: nonce } },
      rReusedAfterMismatch,
    );
    assert.equal(exchangeCalls, 0);
    assert.ok(rReusedAfterMismatch.redirectUrl?.includes("/login?error=invalid_oauth_state"));

    // 5. Fresh valid state + matching cookie succeeds ONCE, then replay fails!
    const urlRes2 = createMockRes();
    await invokeHandler(AuthController.getGithubAuthUrl, { query: { state: "/candidate/settings" } }, urlRes2);
    const state2 = new URL(urlRes2.jsonBody.data.url).searchParams.get("state")!;
    const nonce2 = urlRes2.cookiesSet.find((c) => c.name === "gh_oauth_state")!.value;

    const rOk = createMockRes();
    await invokeHandler(
      AuthController.githubAuthRedirectCallback,
      { query: { code: "c2", state: state2 }, cookies: { gh_oauth_state: nonce2 } },
      rOk,
    );
    assert.equal(exchangeCalls, 1);
    assert.ok(rOk.redirectUrl?.endsWith("/candidate/settings"), `got ${rOk.redirectUrl}`);

    const rReplay = createMockRes();
    await invokeHandler(
      AuthController.githubAuthRedirectCallback,
      { query: { code: "c2", state: state2 }, cookies: { gh_oauth_state: nonce2 } },
      rReplay,
    );
    assert.equal(exchangeCalls, 1, "Replayed state must never trigger a second code exchange");
    assert.ok(rReplay.redirectUrl?.includes("/login?error=invalid_oauth_state"));
  });

  it("2.3 redirects with fixed error codes only; raw exception messages NEVER leave the server", async () => {
    const urlRes = createMockRes();
    await invokeHandler(AuthController.getGithubAuthUrl, { query: {} }, urlRes);
    const state = new URL(urlRes.jsonBody.data.url).searchParams.get("state")!;
    const nonce = urlRes.cookiesSet.find((c) => c.name === "gh_oauth_state")!.value;

    AuthService.githubAuthCallback = async () => {
      throw new Error("Prisma internal error: postgres://admin:supersecret@db/prod");
    };

    const origErr = console.error;
    console.error = () => {};
    const cbRes = createMockRes();
    try {
      await invokeHandler(
        AuthController.githubAuthRedirectCallback,
        { query: { code: "c1", state }, cookies: { gh_oauth_state: nonce } },
        cbRes,
      );
    } finally {
      console.error = origErr;
    }

    assert.ok(cbRes.redirectUrl, "Expected error redirect");
    assert.equal(cbRes.redirectUrl.includes("supersecret"), false, "Raw error message must NEVER appear in redirect URL");
    assert.equal(cbRes.redirectUrl.includes("Prisma"), false);
    assert.ok(cbRes.redirectUrl.endsWith("/login?error=github_authentication_failed"), `got ${cbRes.redirectUrl}`);
  });

  it("2.4 STRESS: 100 parallel callback verifications of one OAuth state produce exactly 1 success", async () => {
    const urlRes = createMockRes();
    await invokeHandler(AuthController.getGithubAuthUrl, { query: { state: "/candidate" } }, urlRes);
    const state = new URL(urlRes.jsonBody.data.url).searchParams.get("state")!;
    const nonce = urlRes.cookiesSet.find((c) => c.name === "gh_oauth_state")!.value;

    let exchangeCount = 0;
    AuthService.githubAuthCallback = async () => {
      exchangeCount += 1;
      return {
        user: { id: "u1", role: "CANDIDATE" } as any,
        accessToken: "acc",
        refreshToken: "ref",
      };
    };

    const responses = Array.from({ length: 100 }, () => createMockRes());
    await Promise.all(
      responses.map((res) =>
        invokeHandler(
          AuthController.githubAuthRedirectCallback,
          { query: { code: "race-code", state }, cookies: { gh_oauth_state: nonce } },
          res,
        ),
      ),
    );

    const succeeded = responses.filter((r) => r.redirectUrl?.endsWith("/candidate"));
    const rejected = responses.filter((r) => r.redirectUrl?.includes("/login?error=invalid_oauth_state"));

    assert.equal(exchangeCount, 1, `Expected exactly 1 code exchange out of 100 parallel callbacks, got ${exchangeCount}`);
    assert.equal(succeeded.length, 1);
    assert.equal(rejected.length, 99);
  });

  it("2.5 BVA: expired OAuth state at expiry-1ms (valid), expiry (expired), expiry+1ms (expired) and callback is rate-limited", async () => {
    const t0 = new Date("2026-12-16T12:00:00.000Z");
    const ttlMs = OAUTH_STATE_TTL_SECONDS * 1000;

    // expiry - 1ms -> valid
    const s1 = await issueWebOAuthState({ redirectPath: "/recruiter", clock: new FakeClock(t0) });
    const c1 = await consumeWebOAuthState({
      state: s1.state,
      cookieNonce: s1.cookieNonce,
      clock: new FakeClock(new Date(t0.getTime() + ttlMs - 1)),
    });
    assert.deepEqual(c1, { valid: true, redirectPath: "/recruiter" });

    // exact expiry -> oauth_state_expired
    const s2 = await issueWebOAuthState({ redirectPath: "/recruiter", clock: new FakeClock(t0) });
    const c2 = await consumeWebOAuthState({
      state: s2.state,
      cookieNonce: s2.cookieNonce,
      clock: new FakeClock(new Date(t0.getTime() + ttlMs)),
    });
    assert.deepEqual(c2, { valid: false, errorCode: "oauth_state_expired" });

    // expiry + 1ms -> oauth_state_expired
    const s3 = await issueWebOAuthState({ redirectPath: "/recruiter", clock: new FakeClock(t0) });
    const c3 = await consumeWebOAuthState({
      state: s3.state,
      cookieNonce: s3.cookieNonce,
      clock: new FakeClock(new Date(t0.getTime() + ttlMs + 1)),
    });
    assert.deepEqual(c3, { valid: false, errorCode: "oauth_state_expired" });

    // Confirm GET /github/callback and GET /github/url have rateLimitMiddleware attached
    const stack = (AuthRoutes as any).stack as Array<{
      route?: { path: string; stack: Array<{ handle: Function }> };
    }>;
    const cbRoute = stack.find((l) => l.route?.path === "/github/callback")?.route;
    assert.ok(cbRoute);
    assert.equal(
      cbRoute.stack.some((s) => s.handle.name === "rateLimitMiddleware"),
      true,
      "GET /github/callback must be rate limited",
    );
    const urlRoute = stack.find((l) => l.route?.path === "/github/url")?.route;
    assert.ok(urlRoute);
    assert.equal(
      urlRoute.stack.some((s) => s.handle.name === "rateLimitMiddleware"),
      true,
      "GET /github/url must be rate limited",
    );
  });

  it("2.6 redirects GitHub OAuth errors back to allowlisted origin /signup when provided", async () => {
    const urlRes = createMockRes();
    await invokeHandler(
      AuthController.getGithubAuthUrl,
      { query: { state: "/candidate", origin: "/signup" } },
      urlRes,
    );
    const issuedState = new URL(urlRes.jsonBody.data.url).searchParams.get("state")!;
    const nonce = urlRes.cookiesSet.find((c) => c.name === "gh_oauth_state")!.value;

    const cbRes = createMockRes();
    await invokeHandler(
      AuthController.githubAuthRedirectCallback,
      {
        query: { error: "access_denied", state: issuedState },
        cookies: { gh_oauth_state: nonce },
      },
      cbRes,
    );
    assert.ok(
      cbRes.redirectUrl?.endsWith("/signup?error=github_authorization_cancelled"),
      `Expected /signup error redirect, got "${cbRes.redirectUrl}"`,
    );
  });
});
