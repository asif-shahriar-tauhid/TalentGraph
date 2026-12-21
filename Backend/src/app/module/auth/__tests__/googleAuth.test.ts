import "../../../../test/setup";
import assert from "node:assert/strict";
import http from "node:http";
import { afterEach, beforeEach, describe, it } from "node:test";
import app from "../../../../app";
import { installFakeRedis } from "../../../../test/fakeRedis";
import config from "../../../config";
import { googleAuth } from "../../../lib/googleAuth";
import { storeOtp } from "../../../lib/otp";
import { prisma } from "../../../lib/prisma";
import { SessionService } from "../../../lib/session";
import { AppError } from "../../../utils/AppError";
import { jwtUtils } from "../../../utils/jwt";
import { AuthController } from "../auth.controller";
import { AuthRoutes } from "../auth.route";
import { AuthService } from "../auth.service";
import {
  GOOGLE_OAUTH_STATE_COOKIE_NAME,
  OAUTH_STATE_COOKIE_NAME,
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

describe("Recruiter-Only Web Google OAuth", () => {
  const origGoogleAuthCallback = AuthService.googleAuthCallback;
  const origGetGoogleToken = googleAuth.getGoogleAccessToken;
  const origGetGoogleProfile = googleAuth.getGoogleUserProfile;
  const origUserFindUnique = prisma.user.findUnique;
  const origUserUpdate = prisma.user.update;
  const origUserCreate = prisma.user.create;
  const savedGoogleConfig = {
    google_client_id: config.google_client_id,
    google_client_secret: config.google_client_secret,
    google_callback_url: config.google_callback_url,
    primary_frontend_url: config.primary_frontend_url,
  };

  beforeEach(() => {
    store.reset();
    config.google_client_id = "1031371031967-test.apps.googleusercontent.com";
    config.google_client_secret = "test-google-client-secret";
    config.google_callback_url = "http://localhost:5000/api/v1/auth/google/callback";
    config.primary_frontend_url = "http://localhost:3000";
  });

  afterEach(() => {
    AuthService.googleAuthCallback = origGoogleAuthCallback;
    googleAuth.getGoogleAccessToken = origGetGoogleToken;
    googleAuth.getGoogleUserProfile = origGetGoogleProfile;
    (prisma.user as any).findUnique = origUserFindUnique;
    (prisma.user as any).update = origUserUpdate;
    (prisma.user as any).create = origUserCreate;
    config.google_client_id = savedGoogleConfig.google_client_id;
    config.google_client_secret = savedGoogleConfig.google_client_secret;
    config.google_callback_url = savedGoogleConfig.google_callback_url;
    config.primary_frontend_url = savedGoogleConfig.primary_frontend_url;
  });

  it("issues web-only CSRF-bound Google auth URL and rejects non-recruiter roles or mobile platform", async () => {
    const res = createMockRes();
    await invokeHandler(
      AuthController.getGoogleAuthUrl,
      { query: { state: "/recruiter/jobs" } },
      res,
    );

    assert.equal(res.statusCode, 200);
    const authorizeUrl = new URL(res.jsonBody.data.url);
    assert.equal(authorizeUrl.origin, "https://accounts.google.com");
    const issuedState = authorizeUrl.searchParams.get("state") ?? "";
    assert.ok(issuedState.startsWith("web."));

    const stateCookie = res.cookiesSet.find((c) => c.name === GOOGLE_OAUTH_STATE_COOKIE_NAME);
    assert.ok(stateCookie, "Expected google_oauth_state binding cookie");
    assert.equal(stateCookie.options.httpOnly, true);
    assert.equal(String(stateCookie.options.sameSite).toLowerCase(), "lax");

    // Reject CANDIDATE / SUB_RECRUITER / SYSTEM_ADMIN role requests
    for (const role of ["CANDIDATE", "SUB_RECRUITER", "SYSTEM_ADMIN"]) {
      await assert.rejects(
        invokeHandler(AuthController.getGoogleAuthUrl, { query: { role } }, createMockRes()),
        (err: unknown) => err instanceof AppError && err.statusCode === 403,
      );
    }

    // Reject mobile platform requests
    await assert.rejects(
      invokeHandler(
        AuthController.getGoogleAuthUrl,
        { query: { platform: "mobile" } },
        createMockRes(),
      ),
      (err: unknown) => err instanceof AppError && err.statusCode === 403,
    );

    // Non-recruiter redirect paths like /candidate/jobs must be ignored cleanly
    const resCandidateRedirect = createMockRes();
    await invokeHandler(
      AuthController.getGoogleAuthUrl,
      { query: { state: "/candidate/jobs" } },
      resCandidateRedirect,
    );
    const state2 = new URL(resCandidateRedirect.jsonBody.data.url).searchParams.get("state")!;
    const nonce2 = resCandidateRedirect.cookiesSet.find(
      (c) => c.name === GOOGLE_OAUTH_STATE_COOKIE_NAME,
    )!.value;
    const consumed2 = await consumeWebOAuthState({
      state: state2,
      cookieNonce: nonce2,
      expectedProvider: "google",
    });
    assert.deepEqual(consumed2, { valid: true, redirectPath: null });
  });

  it("prevents cross-provider state replay (GitHub state cannot be consumed on Google callback)", async () => {
    const ghState = await issueWebOAuthState({
      redirectPath: "/recruiter",
      provider: "github",
    });

    let exchangeCalls = 0;
    AuthService.googleAuthCallback = async () => {
      exchangeCalls += 1;
      return {
        user: { id: "r1", role: "RECRUITER" } as any,
        accessToken: "acc",
        refreshToken: "ref",
      };
    };

    const cbRes = createMockRes();
    await invokeHandler(
      AuthController.googleAuthRedirectCallback,
      {
        query: { code: "code-1", state: ghState.state },
        cookies: { [GOOGLE_OAUTH_STATE_COOKIE_NAME]: ghState.cookieNonce },
      },
      cbRes,
    );

    assert.equal(exchangeCalls, 0);
    assert.ok(cbRes.redirectUrl?.endsWith("/login?error=invalid_oauth_state"));
    assert.notEqual(GOOGLE_OAUTH_STATE_COOKIE_NAME, OAUTH_STATE_COOKIE_NAME);
  });

  it("rate-limits /google/callback and maps errors to fixed codes without leaking internals", async () => {
    const stack = (AuthRoutes as any).stack as Array<{
      route?: { path: string; stack: Array<{ handle: Function }> };
    }>;
    const cbRoute = stack.find((l) => l.route?.path === "/google/callback")?.route;
    assert.ok(cbRoute, "GET /google/callback route must exist");
    assert.equal(
      cbRoute.stack.some((s) => s.handle.name === "rateLimitMiddleware"),
      true,
      "GET /google/callback must be rate limited",
    );

    const urlRes = createMockRes();
    await invokeHandler(AuthController.getGoogleAuthUrl, { query: {} }, urlRes);
    const state = new URL(urlRes.jsonBody.data.url).searchParams.get("state")!;
    const nonce = urlRes.cookiesSet.find((c) => c.name === GOOGLE_OAUTH_STATE_COOKIE_NAME)!.value;

    AuthService.googleAuthCallback = async () => {
      throw new Error("postgres://secret:password@db/internal");
    };

    const origErr = console.error;
    console.error = () => {};
    const cbRes = createMockRes();
    try {
      await invokeHandler(
        AuthController.googleAuthRedirectCallback,
        {
          query: { code: "c1", state },
          cookies: { [GOOGLE_OAUTH_STATE_COOKIE_NAME]: nonce },
        },
        cbRes,
      );
    } finally {
      console.error = origErr;
    }

    assert.equal(cbRes.redirectUrl?.includes("secret"), false);
    assert.ok(
      cbRes.redirectUrl?.endsWith("/login?error=google_authentication_failed"),
      `got ${cbRes.redirectUrl}`,
    );
  });

  it("creates a new RECRUITER account on first Google sign-in and issues valid tokens", async () => {
    googleAuth.getGoogleAccessToken = async () => "ya29.recruiter";
    googleAuth.getGoogleUserProfile = async () => ({
      id: "google-sub-100",
      name: "New Recruiter",
      email: "recruiter@company.io",
      emailVerified: true,
      picture: "https://lh3.googleusercontent.com/a/recruiter",
    });

    const createdPayloads: any[] = [];
    (prisma.user as any).findUnique = async () => null;
    (prisma.user as any).create = async (args: any) => {
      createdPayloads.push(args.data);
      return {
        id: "user-rec-1",
        name: args.data.name,
        email: args.data.email,
        role: args.data.role,
        status: "ACTIVE",
        authProvider: args.data.authProvider,
        emailVerified: args.data.emailVerified,
        needPasswordChange: false,
        githubId: null,
        githubToken: null,
        googleId: args.data.googleId,
        imageUrl: args.data.imageUrl,
        isDeleted: false,
        recruiterProfile: null,
      };
    };

    const result = await AuthService.googleAuthCallback({ code: "google-code-ok" });

    assert.equal(createdPayloads.length, 1);
    assert.equal(createdPayloads[0].role, "RECRUITER");
    assert.equal(createdPayloads[0].authProvider, "GOOGLE");
    assert.equal(createdPayloads[0].emailVerified, true);
    assert.equal(createdPayloads[0].googleId, "google-sub-100");
    assert.equal(result.user.role, "RECRUITER");
    assert.equal((result.user as any).password, undefined);
    assert.equal((result.user as any).githubToken, undefined);

    const verified = jwtUtils.verifyToken(result.accessToken, config.jwt_access_secret);
    assert.equal(verified.success, true);
    assert.equal((verified.data as any).role, "RECRUITER");
    assert.equal((verified.data as any).userId, "user-rec-1");
  });

  it("links an existing RECRUITER by verified email and blocks CANDIDATE, SUB_RECRUITER, SYSTEM_ADMIN, and unverified emails", async () => {
    googleAuth.getGoogleAccessToken = async () => "ya29.test";

    // 1. Unverified Google email -> 400
    googleAuth.getGoogleUserProfile = async () => ({
      id: "google-unverified",
      name: "Unverified",
      email: "unverified@company.io",
      emailVerified: false,
      picture: "",
    });
    await assert.rejects(
      AuthService.googleAuthCallback({ code: "c-unverified" }),
      (err: unknown) => err instanceof AppError && err.statusCode === 400,
    );

    // 2. Non-recruiter existing accounts (CANDIDATE, SUB_RECRUITER, SYSTEM_ADMIN) -> 403
    for (const blockedRole of ["CANDIDATE", "SUB_RECRUITER", "SYSTEM_ADMIN"]) {
      googleAuth.getGoogleUserProfile = async () => ({
        id: `google-${blockedRole}`,
        name: "Other Role",
        email: `${blockedRole.toLowerCase()}@company.io`,
        emailVerified: true,
        picture: "",
      });
      (prisma.user as any).findUnique = async ({ where }: any) => {
        if (where.googleId) return null;
        return {
          id: `u-${blockedRole}`,
          name: "Other Role",
          email: `${blockedRole.toLowerCase()}@company.io`,
          role: blockedRole,
          status: "ACTIVE",
          isDeleted: false,
          googleId: null,
          imageUrl: "",
        };
      };
      await assert.rejects(
        AuthService.googleAuthCallback({ code: `c-${blockedRole}` }),
        (err: unknown) => err instanceof AppError && err.statusCode === 403,
      );
    }

    // 3. Existing RECRUITER with different googleId -> 409 Conflict
    googleAuth.getGoogleUserProfile = async () => ({
      id: "google-new-sub",
      name: "Recruiter",
      email: "rec@company.io",
      emailVerified: true,
      picture: "",
    });
    (prisma.user as any).findUnique = async ({ where }: any) => {
      if (where.googleId) return null;
      return {
        id: "u-rec-conflict",
        name: "Recruiter",
        email: "rec@company.io",
        role: "RECRUITER",
        status: "ACTIVE",
        isDeleted: false,
        googleId: "google-old-sub",
        imageUrl: "",
      };
    };
    await assert.rejects(
      AuthService.googleAuthCallback({ code: "c-conflict" }),
      (err: unknown) => err instanceof AppError && err.statusCode === 409,
    );

    // 4. Existing CREDENTIAL RECRUITER -> linked cleanly
    let updateCall: any = null;
    (prisma.user as any).findUnique = async ({ where }: any) => {
      if (where.googleId) return null;
      return {
        id: "u-rec-existing",
        name: "Existing Recruiter",
        email: "rec@company.io",
        role: "RECRUITER",
        status: "ACTIVE",
        isDeleted: false,
        authProvider: "CREDENTIAL",
        emailVerified: true,
        googleId: null,
        githubId: null,
        githubToken: null,
        imageUrl: "",
      };
    };
    (prisma.user as any).update = async (args: any) => {
      updateCall = args.data;
      return {
        id: "u-rec-existing",
        name: "Existing Recruiter",
        email: "rec@company.io",
        role: "RECRUITER",
        status: "ACTIVE",
        isDeleted: false,
        authProvider: "CREDENTIAL",
        emailVerified: true,
        googleId: args.data.googleId,
        githubId: null,
        githubToken: null,
        imageUrl: args.data.imageUrl,
        recruiterProfile: null,
      };
    };

    const linked = await AuthService.googleAuthCallback({ code: "c-link" });
    assert.equal(updateCall.googleId, "google-new-sub");
    assert.equal(linked.user.role, "RECRUITER");
    assert.equal(linked.user.googleId, "google-new-sub");
  });

  it("tells passwordless Google recruiters to sign in with Google when attempting password login", async () => {
    (prisma.user as any).findUnique = async () => ({
      id: "u-google-rec",
      name: "Google Recruiter",
      email: "recruiter@google.io",
      password: null,
      role: "RECRUITER",
      status: "ACTIVE",
      isDeleted: false,
      authProvider: "GOOGLE",
      googleId: "g-123",
      githubId: null,
    });

    await assert.rejects(
      AuthService.loginUser({ email: "recruiter@google.io", password: "SomePassword@1" }),
      (err: unknown) =>
        err instanceof AppError &&
        err.statusCode === 400 &&
        err.message.includes("Google"),
    );
  });

  it("executes full HTTP Express /api/v1/auth/google/url -> /callback flow for a recruiter and rejects a candidate", async () => {
    googleAuth.getGoogleAccessToken = async () => "ya29.http";
    let mode: "recruiter" | "candidate" = "recruiter";
    googleAuth.getGoogleUserProfile = async () =>
      mode === "recruiter"
        ? {
            id: "g-http-rec",
            name: "HTTP Recruiter",
            email: "http.rec@acme.io",
            emailVerified: true,
            picture: "https://lh3.googleusercontent.com/a/http",
          }
        : {
            id: "g-http-cand",
            name: "HTTP Candidate",
            email: "http.cand@acme.io",
            emailVerified: true,
            picture: "",
          };

    (prisma.user as any).findUnique = async ({ where }: any) => {
      if (mode === "candidate" && where.email === "http.cand@acme.io") {
        return {
          id: "cand-1",
          name: "HTTP Candidate",
          email: "http.cand@acme.io",
          role: "CANDIDATE",
          status: "ACTIVE",
          isDeleted: false,
          googleId: null,
          imageUrl: "",
        };
      }
      return null;
    };
    (prisma.user as any).create = async (args: any) => ({
      id: "rec-http-1",
      name: args.data.name,
      email: args.data.email,
      role: args.data.role,
      status: "ACTIVE",
      authProvider: args.data.authProvider,
      emailVerified: true,
      googleId: args.data.googleId,
      githubId: null,
      githubToken: null,
      imageUrl: args.data.imageUrl,
      isDeleted: false,
      recruiterProfile: null,
    });

    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const baseUrl = `http://127.0.0.1:${address.port}`;

    try {
      // Step 1: Recruiter URL request
      const urlResp = await fetch(`${baseUrl}/api/v1/auth/google/url?state=/recruiter/dashboard`);
      assert.equal(urlResp.status, 200);
      const urlPayload = (await urlResp.json()) as { data: { url: string } };
      const googleUrl = new URL(urlPayload.data.url);
      const state = googleUrl.searchParams.get("state")!;
      const setCookies = urlResp.headers.getSetCookie();
      const stateCookieHeader = setCookies
        .find((c) => c.startsWith(`${GOOGLE_OAUTH_STATE_COOKIE_NAME}=`))!
        .split(";")[0];

      // Step 2: Callback succeeds for Recruiter
      const cbResp = await fetch(
        `${baseUrl}/api/v1/auth/google/callback?code=ok-code&state=${encodeURIComponent(state)}`,
        {
          headers: { cookie: stateCookieHeader },
          redirect: "manual",
        },
      );
      assert.equal(cbResp.status, 302);
      assert.equal(
        cbResp.headers.get("location"),
        "http://localhost:3000/recruiter/dashboard",
      );
      const authCookies = cbResp.headers.getSetCookie();
      assert.ok(authCookies.some((c) => c.startsWith("accessToken=")));
      assert.ok(authCookies.some((c) => c.startsWith("refreshToken=")));

      // Step 3: Candidate account trying Google login gets redirected with google_recruiter_only
      mode = "candidate";
      const urlResp2 = await fetch(`${baseUrl}/api/v1/auth/google/url`);
      const state2 = new URL(((await urlResp2.json()) as any).data.url).searchParams.get("state")!;
      const cookie2 = urlResp2.headers
        .getSetCookie()
        .find((c) => c.startsWith(`${GOOGLE_OAUTH_STATE_COOKIE_NAME}=`))!
        .split(";")[0];

      const origErr = console.error;
      console.error = () => {};
      try {
        const cbResp2 = await fetch(
          `${baseUrl}/api/v1/auth/google/callback?code=cand-code&state=${encodeURIComponent(state2)}`,
          {
            headers: { cookie: cookie2 },
            redirect: "manual",
          },
        );
        assert.equal(cbResp2.status, 302);
        assert.equal(
          cbResp2.headers.get("location"),
          "http://localhost:3000/login?error=google_recruiter_only",
        );
      } finally {
        console.error = origErr;
      }

      // Verify SessionService issued token is valid in Redis
      assert.ok(store.sets.has("refresh-sessions:rec-http-1"));
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve())),
      );
    }
  });

  it("rate-limits GET /google/url and GET /github/url and stops Redis oauth-state flooding at 429", async () => {
    const stack = (AuthRoutes as any).stack as Array<{
      route?: { path: string; stack: Array<{ handle: Function }> };
    }>;
    for (const path of ["/google/url", "/github/url"]) {
      const route = stack.find((l) => l.route?.path === path)?.route;
      assert.ok(route, `GET ${path} route must exist`);
      assert.equal(
        route.stack.some((s) => s.handle.name === "rateLimitMiddleware"),
        true,
        `GET ${path} must be rate limited`,
      );
    }

    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const baseUrl = `http://127.0.0.1:${address.port}`;

    try {
      for (let i = 0; i < 30; i += 1) {
        const resp = await fetch(`${baseUrl}/api/v1/auth/google/url`);
        assert.equal(resp.status, 200, `Expected 200 on request #${i + 1}`);
      }
      const stateKeysBefore429 = [...store.strings.keys()].filter((k) =>
        k.startsWith("oauth-state:"),
      ).length;
      assert.equal(stateKeysBefore429, 30);

      const blockedResp = await fetch(`${baseUrl}/api/v1/auth/google/url`);
      assert.equal(blockedResp.status, 429);
      assert.ok(blockedResp.headers.get("retry-after"));

      const stateKeysAfter429 = [...store.strings.keys()].filter((k) =>
        k.startsWith("oauth-state:"),
      ).length;
      assert.equal(stateKeysAfter429, 30, "429 must not write another oauth-state key");
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve())),
      );
    }
  });

  it("returns Google OAuth errors to allowlisted origin (/signup, /register) and falls back to /login for untrusted origins", async () => {
    const cases: Array<{ origin: string; expectedPath: string; errorMode: "cancel" | "recruiter_only" }> = [
      { origin: "/signup", expectedPath: "/signup?error=google_authorization_cancelled", errorMode: "cancel" },
      { origin: "/register", expectedPath: "/register?error=google_recruiter_only", errorMode: "recruiter_only" },
      { origin: "https://evil.com", expectedPath: "/login?error=google_authorization_cancelled", errorMode: "cancel" },
      { origin: "//evil.com", expectedPath: "/login?error=google_authorization_cancelled", errorMode: "cancel" },
      { origin: "/candidate", expectedPath: "/login?error=google_authorization_cancelled", errorMode: "cancel" },
    ];

    AuthService.googleAuthCallback = async () => {
      throw new AppError(403, "Google sign-in is only available for recruiter accounts.");
    };

    const origErr = console.error;
    console.error = () => {};
    try {
      for (const tc of cases) {
        const urlRes = createMockRes();
        await invokeHandler(
          AuthController.getGoogleAuthUrl,
          { query: { origin: tc.origin } },
          urlRes,
        );
        const state = new URL(urlRes.jsonBody.data.url).searchParams.get("state")!;
        const nonce = urlRes.cookiesSet.find(
          (c) => c.name === GOOGLE_OAUTH_STATE_COOKIE_NAME,
        )!.value;

        const cbRes = createMockRes();
        await invokeHandler(
          AuthController.googleAuthRedirectCallback,
          {
            query:
              tc.errorMode === "cancel"
                ? { error: "access_denied", state }
                : { code: "cand-code", state },
            cookies: { [GOOGLE_OAUTH_STATE_COOKIE_NAME]: nonce },
          },
          cbRes,
        );
        assert.equal(
          cbRes.redirectUrl,
          `${config.primary_frontend_url}${tc.expectedPath}`,
          `origin=${tc.origin}`,
        );
      }
    } finally {
      console.error = origErr;
    }
  });

  it("redirects TimeoutError from Google OAuth callback to /login?error=google_authentication_failed", async () => {
    const urlRes = createMockRes();
    await invokeHandler(AuthController.getGoogleAuthUrl, { query: {} }, urlRes);
    const state = new URL(urlRes.jsonBody.data.url).searchParams.get("state")!;
    const nonce = urlRes.cookiesSet.find((c) => c.name === GOOGLE_OAUTH_STATE_COOKIE_NAME)!.value;

    AuthService.googleAuthCallback = async () => {
      throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
    };

    const origErr = console.error;
    console.error = () => {};
    const cbRes = createMockRes();
    try {
      await invokeHandler(
        AuthController.googleAuthRedirectCallback,
        {
          query: { code: "c-timeout", state },
          cookies: { [GOOGLE_OAUTH_STATE_COOKIE_NAME]: nonce },
        },
        cbRes,
      );
    } finally {
      console.error = origErr;
    }

    assert.equal(
      cbRes.redirectUrl,
      `${config.primary_frontend_url}/login?error=google_authentication_failed`,
    );
  });

  it("exposes hasPassword boolean on getMe without leaking password hash", async () => {
    (prisma.user as any).findUnique = async () => ({
      id: "u-google-me",
      name: "Google Recruiter",
      email: "google-me@acme.io",
      password: null,
      role: "RECRUITER",
      status: "ACTIVE",
      authProvider: "GOOGLE",
      googleId: "g-me-1",
      githubId: null,
      githubToken: null,
      recruiterProfile: null,
    });

    const googleMe = await AuthService.getMe({
      userId: "u-google-me",
      email: "google-me@acme.io",
      name: "Google Recruiter",
      role: "RECRUITER",
    });
    assert.equal(googleMe.hasPassword, false);
    assert.equal("password" in googleMe, false);

    (prisma.user as any).findUnique = async () => ({
      id: "u-cred-me",
      name: "Credential Recruiter",
      email: "cred-me@acme.io",
      password: "$2b$10$hashedpasswordvalue",
      role: "RECRUITER",
      status: "ACTIVE",
      authProvider: "CREDENTIAL",
      googleId: null,
      githubId: null,
      githubToken: null,
      recruiterProfile: null,
    });

    const credMe = await AuthService.getMe({
      userId: "u-cred-me",
      email: "cred-me@acme.io",
      name: "Credential Recruiter",
      role: "RECRUITER",
    });
    assert.equal(credMe.hasPassword, true);
    assert.equal("password" in credMe, false);
  });

  it("rejects forgotPassword and resetPassword for passwordless Google and GitHub accounts", async () => {
    let updateCalled = 0;
    (prisma.user as any).update = async () => {
      updateCalled += 1;
      return { id: "should-not-update" };
    };

    const googleUser = {
      id: "u-google-only",
      name: "Google Only",
      email: "google-only@acme.io",
      password: null,
      role: "RECRUITER",
      status: "ACTIVE",
      isDeleted: false,
      authProvider: "GOOGLE",
      googleId: "g-only-1",
      githubId: null,
    };

    (prisma.user as any).findUnique = async () => googleUser;

    await assert.rejects(
      AuthService.forgotPassword({ email: googleUser.email }),
      (err: unknown) =>
        err instanceof AppError &&
        err.statusCode === 400 &&
        err.message === "This account uses Google sign-in and does not use a password.",
    );
    assert.equal(
      store.strings.has(`forgot-password-otp:${googleUser.email}`),
      false,
      "Must not store OTP for passwordless Google account",
    );

    await storeOtp({
      otpKey: `forgot-password-otp:${googleUser.email}`,
      attemptsKey: `forgot-password-otp-attempts:${googleUser.email}`,
      otp: "123456",
      ttlSeconds: 300,
    });
    await assert.rejects(
      AuthService.resetPassword({
        email: googleUser.email,
        otp: "123456",
        newPassword: "NewPassword@123",
      }),
      (err: unknown) =>
        err instanceof AppError &&
        err.statusCode === 400 &&
        err.message === "This account uses Google sign-in and does not use a password.",
    );
    assert.equal(updateCalled, 0);

    const githubUser = {
      id: "u-github-only",
      name: "GitHub Only",
      email: "github-only@dev.io",
      password: null,
      role: "CANDIDATE",
      status: "ACTIVE",
      isDeleted: false,
      authProvider: "GITHUB",
      googleId: null,
      githubId: "gh-only-1",
    };

    (prisma.user as any).findUnique = async () => githubUser;

    await assert.rejects(
      AuthService.forgotPassword({ email: githubUser.email }),
      (err: unknown) =>
        err instanceof AppError &&
        err.statusCode === 400 &&
        err.message === "This account uses GitHub sign-in and does not use a password.",
    );
    assert.equal(store.strings.has(`forgot-password-otp:${githubUser.email}`), false);

    await storeOtp({
      otpKey: `forgot-password-otp:${githubUser.email}`,
      attemptsKey: `forgot-password-otp-attempts:${githubUser.email}`,
      otp: "654321",
      ttlSeconds: 300,
    });
    await assert.rejects(
      AuthService.resetPassword({
        email: githubUser.email,
        otp: "654321",
        newPassword: "NewPassword@123",
      }),
      (err: unknown) =>
        err instanceof AppError &&
        err.statusCode === 400 &&
        err.message === "This account uses GitHub sign-in and does not use a password.",
    );
    assert.equal(updateCalled, 0);
  });

  it("allows resetPassword for a CREDENTIAL recruiter who also linked Google OAuth", async () => {
    const email = "linked-rec@acme.io";
    (prisma.user as any).findUnique = async () => ({
      id: "u-linked-rec",
      name: "Linked Recruiter",
      email,
      password: "$2b$10$existinghashedpassword",
      role: "RECRUITER",
      status: "ACTIVE",
      isDeleted: false,
      authProvider: "CREDENTIAL",
      googleId: "g-linked-1",
      githubId: null,
    });

    let capturedUpdate: any = null;
    (prisma.user as any).update = async (args: any) => {
      capturedUpdate = args;
      return { id: "u-linked-rec" };
    };

    await storeOtp({
      otpKey: `forgot-password-otp:${email}`,
      attemptsKey: `forgot-password-otp-attempts:${email}`,
      otp: "246810",
      ttlSeconds: 300,
    });

    await AuthService.resetPassword({
      email,
      otp: "246810",
      newPassword: "NewPassword@123",
    });

    assert.equal(capturedUpdate?.where?.email, email);
    assert.equal(typeof capturedUpdate?.data?.password, "string");
    assert.notEqual(capturedUpdate?.data?.password, "NewPassword@123");
    assert.equal(capturedUpdate?.data?.needPasswordChange, false);
  });
});
