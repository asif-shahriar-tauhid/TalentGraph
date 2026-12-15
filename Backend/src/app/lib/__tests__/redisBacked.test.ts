import "../../../test/setup";
import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { installFakeRedis } from "../../../test/fakeRedis";
import { AppError } from "../../utils/AppError";
import { OTP_MAX_ATTEMPTS, generateOtp, verifyOtp } from "../otp";
import { rateLimit, type IRateLimitStore } from "../rateLimit";
import { SessionService } from "../session";

const store = installFakeRedis();
const user = { id: "u1", email: "a@b.c", name: "A", role: "CANDIDATE" };

beforeEach(() => store.reset());

describe("OTP", () => {
  it("generates 6-digit codes", () => {
    for (let i = 0; i < 200; i++) assert.match(generateOtp(), /^[1-9]\d{5}$/);
  });

  it("locks the code after too many wrong attempts, even if the right code is then sent", async () => {
    store.strings.set("otp", "123456");
    store.strings.set("data", "payload");
    const attempt = (provided: string) =>
      verifyOtp({ otpKey: "otp", provided, attemptsKey: "att", relatedKeys: ["data"], invalidMessage: "bad" });

    for (let i = 0; i < OTP_MAX_ATTEMPTS - 1; i++) {
      await assert.rejects(attempt("000000"), (e: AppError) => e.statusCode === 400);
    }
    await assert.rejects(attempt("000000"), (e: AppError) => e.statusCode === 429);
    await assert.rejects(attempt("123456"), (e: AppError) => e.statusCode === 400);
    assert.equal(store.strings.has("data"), false);
  });

  it("accepts the right code and clears the attempt counter", async () => {
    store.strings.set("otp", "654321");
    await assert.rejects(verifyOtp({ otpKey: "otp", provided: "1", attemptsKey: "att", invalidMessage: "bad" }));
    await verifyOtp({ otpKey: "otp", provided: "654321", attemptsKey: "att", invalidMessage: "bad" });
    assert.equal(store.strings.has("att"), false);
  });
});

describe("refresh sessions", () => {
  it("rotates: the new refresh token works once, the old one is rejected", async () => {
    const first = await SessionService.issueTokens(user);
    await SessionService.consumeRefreshToken(first.refreshToken);
    await assert.rejects(SessionService.consumeRefreshToken(first.refreshToken), (e: AppError) => e.statusCode === 401);
  });

  it("treats a replay after the grace window as theft and revokes every session", async () => {
    const a = await SessionService.issueTokens(user);
    const b = await SessionService.issueTokens(user); // second device
    await SessionService.consumeRefreshToken(a.refreshToken);
    store.strings.clear(); // grace marker expired

    await assert.rejects(SessionService.consumeRefreshToken(a.refreshToken));
    await assert.rejects(SessionService.consumeRefreshToken(b.refreshToken), "other device must be revoked too");
  });

  it("does not nuke sessions when a racing duplicate arrives inside the grace window", async () => {
    const a = await SessionService.issueTokens(user);
    const b = await SessionService.issueTokens(user);
    await SessionService.consumeRefreshToken(a.refreshToken);
    await assert.rejects(SessionService.consumeRefreshToken(a.refreshToken));
    await SessionService.consumeRefreshToken(b.refreshToken); // still valid
  });

  it("revokeAllSessions (password change/ban/delete) kills all refresh tokens", async () => {
    const a = await SessionService.issueTokens(user);
    const b = await SessionService.issueTokens(user);
    await SessionService.revokeAllSessions(user.id);
    await assert.rejects(SessionService.consumeRefreshToken(a.refreshToken));
    await assert.rejects(SessionService.consumeRefreshToken(b.refreshToken));
  });

  it("logout revokes only that device and never throws on garbage", async () => {
    const a = await SessionService.issueTokens(user);
    const b = await SessionService.issueTokens(user);
    await SessionService.revokeRefreshToken(a.refreshToken);
    await SessionService.revokeRefreshToken("not-a-jwt");
    await SessionService.revokeRefreshToken(undefined);
    await assert.rejects(SessionService.consumeRefreshToken(a.refreshToken));
    await SessionService.consumeRefreshToken(b.refreshToken);
  });

  it("rejects tokens with no jti (issued before this change) and access tokens", async () => {
    const { accessToken } = await SessionService.issueTokens(user);
    await assert.rejects(SessionService.consumeRefreshToken(accessToken));
  });
});

describe("rateLimit middleware", () => {
  const memoryStore = (): IRateLimitStore => {
    const counts = new Map<string, number>();
    return {
      async hit(key) {
        const count = (counts.get(key) ?? 0) + 1;
        counts.set(key, count);
        return { count, retryAfterSeconds: 42 };
      },
    };
  };

  const call = async (mw: ReturnType<typeof rateLimit>, ip: string, email?: string) => {
    const headers: Record<string, string> = {};
    let err: unknown;
    await mw(
      { ip, body: { email } } as any,
      { setHeader: (k: string, v: string) => (headers[k] = v) } as any,
      (e?: unknown) => (err = e),
    );
    return { err: err as AppError | undefined, headers };
  };

  it("allows `max` hits then answers 429 with Retry-After", async () => {
    const mw = rateLimit({ name: "t", windowSeconds: 60, max: 2, store: memoryStore() });
    assert.equal((await call(mw, "1.1.1.1")).err, undefined);
    assert.equal((await call(mw, "1.1.1.1")).err, undefined);
    const blocked = await call(mw, "1.1.1.1");
    assert.equal(blocked.err?.statusCode, 429);
    assert.equal(blocked.headers["Retry-After"], "42");
    assert.equal((await call(mw, "2.2.2.2")).err, undefined, "other IPs unaffected");
  });

  it("buckets per identity (case-insensitive email)", async () => {
    const mw = rateLimit({
      name: "t",
      windowSeconds: 60,
      max: 1,
      identity: (req) => req.body.email,
      store: memoryStore(),
    });
    assert.equal((await call(mw, "1.1.1.1", "A@x.com")).err, undefined);
    assert.equal((await call(mw, "1.1.1.1", "a@X.com")).err?.statusCode, 429);
    assert.equal((await call(mw, "1.1.1.1", "b@x.com")).err, undefined);
  });

  it("fails open (but loudly) when the store is down", async () => {
    const broken: IRateLimitStore = { hit: async () => Promise.reject(new Error("redis down")) };
    const mw = rateLimit({ name: "t", windowSeconds: 60, max: 1, store: broken });
    const original = console.error;
    console.error = () => {};
    try {
      assert.equal((await call(mw, "1.1.1.1")).err, undefined);
    } finally {
      console.error = original;
    }
  });
});
