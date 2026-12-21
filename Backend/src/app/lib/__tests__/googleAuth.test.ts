import "../../../test/setup";
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import config from "../../config";
import { installScopedFetchStub } from "../../../test/fakes";
import { AppError } from "../../utils/AppError";
import {
  getGoogleAccessToken,
  getGoogleAuthUrl,
  getGoogleUserProfile,
} from "../googleAuth";

describe("googleAuth library", () => {
  const savedConfig = {
    google_client_id: config.google_client_id,
    google_client_secret: config.google_client_secret,
    google_callback_url: config.google_callback_url,
  };

  afterEach(() => {
    config.google_client_id = savedConfig.google_client_id;
    config.google_client_secret = savedConfig.google_client_secret;
    config.google_callback_url = savedConfig.google_callback_url;
  });

  it("builds a Google OAuth2 authorization URL with required parameters", () => {
    config.google_client_id = "test-google-client.apps.googleusercontent.com";
    config.google_callback_url = "http://localhost:5000/api/v1/auth/google/callback";

    const urlStr = getGoogleAuthUrl("web.sample-state-token");
    const parsed = new URL(urlStr);

    assert.equal(parsed.origin, "https://accounts.google.com");
    assert.equal(parsed.pathname, "/o/oauth2/v2/auth");
    assert.equal(parsed.searchParams.get("client_id"), "test-google-client.apps.googleusercontent.com");
    assert.equal(parsed.searchParams.get("redirect_uri"), "http://localhost:5000/api/v1/auth/google/callback");
    assert.equal(parsed.searchParams.get("response_type"), "code");
    assert.equal(parsed.searchParams.get("scope"), "openid email profile");
    assert.equal(parsed.searchParams.get("prompt"), "select_account");
    assert.equal(parsed.searchParams.get("state"), "web.sample-state-token");
  });

  it("throws 500 when Google OAuth config is missing", () => {
    config.google_client_id = "";
    config.google_callback_url = "http://localhost:5000/api/v1/auth/google/callback";
    assert.throws(
      () => getGoogleAuthUrl("web.state"),
      (err: unknown) => err instanceof AppError && err.statusCode === 500,
    );

    config.google_client_id = "cid";
    config.google_callback_url = "";
    assert.throws(
      () => getGoogleAuthUrl("web.state"),
      (err: unknown) => err instanceof AppError && err.statusCode === 500,
    );
  });

  it("exchanges authorization code for access token and handles Google token errors", async () => {
    config.google_client_id = "cid-123";
    config.google_client_secret = "secret-456";
    config.google_callback_url = "http://localhost:5000/api/v1/auth/google/callback";

    const stub = installScopedFetchStub(async (url, init) => {
      assert.equal(url, "https://oauth2.googleapis.com/token");
      assert.equal(init?.method, "POST");
      assert.ok(init?.signal instanceof AbortSignal, "Expected AbortSignal timeout on token exchange");
      const body = new URLSearchParams(String(init?.body ?? ""));
      assert.equal(body.get("code"), "auth-code-1");
      assert.equal(body.get("client_id"), "cid-123");
      assert.equal(body.get("client_secret"), "secret-456");
      assert.equal(body.get("redirect_uri"), "http://localhost:5000/api/v1/auth/google/callback");
      assert.equal(body.get("grant_type"), "authorization_code");

      return new Response(JSON.stringify({ access_token: "ya29.test-token" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });

    try {
      const token = await getGoogleAccessToken("auth-code-1");
      assert.equal(token, "ya29.test-token");
    } finally {
      stub.restore();
    }

    const badGrantStub = installScopedFetchStub(async () =>
      new Response(
        JSON.stringify({ error: "invalid_grant", error_description: "Malformed auth code." }),
        { status: 400, headers: { "content-type": "application/json" } },
      ),
    );
    try {
      await assert.rejects(
        getGoogleAccessToken("expired-code"),
        (err: unknown) => err instanceof AppError && err.statusCode === 400 && err.message.includes("Malformed auth code"),
      );
    } finally {
      badGrantStub.restore();
    }

    const gatewayStub = installScopedFetchStub(async () =>
      new Response("upstream unavailable", { status: 503 }),
    );
    try {
      await assert.rejects(
        getGoogleAccessToken("code-503"),
        (err: unknown) => err instanceof AppError && err.statusCode === 502,
      );
    } finally {
      gatewayStub.restore();
    }
  });

  it("fetches Google userinfo and preserves strict email_verified boolean", async () => {
    const okStub = installScopedFetchStub(async (url, init) => {
      assert.equal(url, "https://openidconnect.googleapis.com/v1/userinfo");
      assert.ok(init?.signal instanceof AbortSignal, "Expected AbortSignal timeout on userinfo fetch");
      const headers = new Headers(init?.headers);
      assert.equal(headers.get("authorization"), "Bearer ya29.valid");

      return new Response(
        JSON.stringify({
          sub: "10987654321",
          name: "Sarah Connor",
          email: "  Sarah.Connor@AcmeCorp.IO ",
          email_verified: true,
          picture: "https://lh3.googleusercontent.com/a/avatar",
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    });

    try {
      const profile = await getGoogleUserProfile("ya29.valid");
      assert.deepEqual(profile, {
        id: "10987654321",
        name: "Sarah Connor",
        email: "sarah.connor@acmecorp.io",
        emailVerified: true,
        picture: "https://lh3.googleusercontent.com/a/avatar",
      });
    } finally {
      okStub.restore();
    }

    const unverifiedStub = installScopedFetchStub(async () =>
      new Response(
        JSON.stringify({
          sub: "10987654322",
          email: "unverified@acmecorp.io",
          email_verified: false,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );

    try {
      const profile = await getGoogleUserProfile("ya29.unverified");
      assert.equal(profile.emailVerified, false);
      assert.equal(profile.name, "unverified");
    } finally {
      unverifiedStub.restore();
    }

    const missingSubStub = installScopedFetchStub(async () =>
      new Response(JSON.stringify({ email: "no-sub@acmecorp.io" }), { status: 200 }),
    );
    try {
      await assert.rejects(
        getGoogleUserProfile("ya29.nosub"),
        (err: unknown) => err instanceof AppError && err.statusCode === 400,
      );
    } finally {
      missingSubStub.restore();
    }
  });

  it("rejects cleanly when Google token or userinfo fetch aborts on timeout", async () => {
    config.google_client_id = "cid-123";
    config.google_client_secret = "secret-456";
    config.google_callback_url = "http://localhost:5000/api/v1/auth/google/callback";

    const timeoutStub = installScopedFetchStub(async (_url, init) => {
      assert.ok(init?.signal instanceof AbortSignal);
      throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
    });

    try {
      await assert.rejects(
        getGoogleAccessToken("auth-code-timeout"),
        (err: unknown) => err instanceof Error && err.name === "TimeoutError",
      );
      await assert.rejects(
        getGoogleUserProfile("ya29.timeout"),
        (err: unknown) => err instanceof Error && err.name === "TimeoutError",
      );
    } finally {
      timeoutStub.restore();
    }
  });
});
