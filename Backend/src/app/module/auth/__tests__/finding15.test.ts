import "../../../../test/setup";
import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { installFakeRedis } from "../../../../test/fakeRedis";
import { FakeClock } from "../../../../test/fakes";
import { OTP_EXPIRY_SECONDS, verifyOtp } from "../../../lib/otp";
import { emailIdentity, rateLimit, type IRateLimitStore } from "../../../lib/rateLimit";
import { AppError } from "../../../utils/AppError";
import { AuthRoutes } from "../auth.route";
import { AuthValidation } from "../auth.validation";

const store = installFakeRedis();

beforeEach(() => store.reset());

describe("Finding 15: Atomic OTP Consumption & Rate Limit Order / Dual-Keying", () => {
  it("15.1 STRESS: 100 parallel verifications of one OTP produce exactly 1 success", async () => {
    store.strings.set("otp:race", "042199");

    const results = await Promise.allSettled(
      Array.from({ length: 100 }, () =>
        verifyOtp({
          otpKey: "otp:race",
          provided: "042199",
          attemptsKey: "att:race",
          invalidMessage: "Invalid or expired OTP.",
        }),
      ),
    );

    const successes = results.filter((r) => r.status === "fulfilled");
    const failures = results.filter((r) => r.status === "rejected");

    assert.equal(successes.length, 1, `Expected exactly 1 success out of 100 parallel OTP calls, got ${successes.length}`);
    assert.equal(failures.length, 99);
    assert.equal(store.strings.has("otp:race"), false, "OTP key must be atomically consumed");
  });

  it("15.2 BVA: OTP validation accepts leading zeros and rejects wrong length / non-digits / bad types", () => {
    // Valid 6-digit OTPs including leading zeros
    for (const valid of ["000000", "000123", "099999", "123456", "999999"]) {
      assert.equal(
        AuthValidation.ResetPasswordZodSchema.safeParse({
          email: "a@b.com",
          newPassword: "StrongPassword@1",
          otp: valid,
        }).success,
        true,
        `Should accept valid 6-digit OTP "${valid}"`,
      );
    }

    // Invalid: min-1 (5), max+1 (7), empty, non-digits, null, number, unicode digits
    for (const bad of ["", "12345", "1234567", "12345a", "abcdef", "12 456", null, 123456, "١٢٣٤٥٦"]) {
      assert.equal(
        AuthValidation.ResetPasswordZodSchema.safeParse({
          email: "a@b.com",
          newPassword: "StrongPassword@1",
          otp: bad,
        }).success,
        false,
        `ResetPassword should reject invalid OTP ${JSON.stringify(bad)}`,
      );
    }
  });

  it("15.3 BVA: OTP expiry boundaries at expiry-1ms (valid), expiry (expired), expiry+1ms (expired)", async () => {
    const t0 = new Date("2026-12-16T12:00:00.000Z");
    const expiresAtMs = t0.getTime() + OTP_EXPIRY_SECONDS * 1000;

    // At expiry - 1ms -> MUST succeed
    store.strings.set("otp:bva1", `007321|${expiresAtMs}`);
    await verifyOtp({
      otpKey: "otp:bva1",
      provided: "007321",
      attemptsKey: "att:bva1",
      invalidMessage: "Invalid or expired OTP.",
      clock: new FakeClock(new Date(expiresAtMs - 1)),
    } as any);

    // At exact expiry -> MUST reject (400)
    store.strings.set("otp:bva2", `007321|${expiresAtMs}`);
    await assert.rejects(
      verifyOtp({
        otpKey: "otp:bva2",
        provided: "007321",
        attemptsKey: "att:bva2",
        invalidMessage: "Invalid or expired OTP.",
        clock: new FakeClock(new Date(expiresAtMs)),
      } as any),
      (e: AppError) => e instanceof AppError && e.statusCode === 400,
    );

    // At expiry + 1ms -> MUST reject (400)
    store.strings.set("otp:bva3", `007321|${expiresAtMs}`);
    await assert.rejects(
      verifyOtp({
        otpKey: "otp:bva3",
        provided: "007321",
        attemptsKey: "att:bva3",
        invalidMessage: "Invalid or expired OTP.",
        clock: new FakeClock(new Date(expiresAtMs + 1)),
      } as any),
      (e: AppError) => e instanceof AppError && e.statusCode === 400,
    );
  });

  it("15.4 auth routes run validateRequest BEFORE rateLimit so bad inputs do not burn quotas", () => {
    const stack = (AuthRoutes as any).stack as Array<{
      route?: { path: string; stack: Array<{ name: string; handle: Function }> };
    }>;

    const expectedRateLimitIndex: Record<string, number> = {
      "/login": 1, // [validateRequest, rateLimit, controller]
      "/github": 1,
      "/forgot-password": 1,
      "/reset-password": 1,
      "/change-password": 2, // [auth, validateRequest, rateLimit, controller]
    };

    for (const removedPath of ["/register", "/verify-email"]) {
      assert.equal(
        stack.find((l) => l.route?.path === removedPath),
        undefined,
        `Removed route ${removedPath} must not exist`,
      );
    }

    for (const [path, expectedIdx] of Object.entries(expectedRateLimitIndex)) {
      const layer = stack.find((l) => l.route?.path === path);
      assert.ok(layer?.route, `Route ${path} must exist`);
      const handlers = layer.route.stack.map((s) => s.handle.name || s.name);
      const rlIdx = handlers.findIndex((n) => n === "rateLimitMiddleware");
      assert.equal(
        rlIdx,
        expectedIdx,
        `Route ${path} must run validateRequest BEFORE rateLimit (expected idx ${expectedIdx}, got ${rlIdx} in [${handlers.join(", ")}])`,
      );
    }
  });

  it("15.5 rateLimit enforces independent per-IP and per-normalized-email limits + BVA N-1, N, N+1 and window reset", async () => {
    const clock = new FakeClock("2026-12-16T12:00:00.000Z");
    const buckets = new Map<string, { count: number; expiresAtMs: number }>();
    const clockStore: IRateLimitStore = {
      async hit(key, windowSeconds) {
        const now = clock.nowMs();
        const existing = buckets.get(key);
        if (!existing || now >= existing.expiresAtMs) {
          const expiresAtMs = now + windowSeconds * 1000;
          buckets.set(key, { count: 1, expiresAtMs });
          return { count: 1, retryAfterSeconds: windowSeconds };
        }
        existing.count += 1;
        return {
          count: existing.count,
          retryAfterSeconds: Math.max(1, Math.ceil((existing.expiresAtMs - now) / 1000)),
        };
      },
    };

    const mw = rateLimit({
      name: "login",
      windowSeconds: 60,
      max: 3, // per normalized email
      ipMax: 4, // per IP across different emails
      identity: emailIdentity,
      store: clockStore,
    } as any);

    const invoke = async (ip: string, email: string) => {
      const headers: Record<string, string> = {};
      let err: unknown;
      await mw(
        { ip, body: { email } } as any,
        { setHeader: (k: string, v: string) => (headers[k] = v) } as any,
        (e?: unknown) => (err = e),
      );
      return { err: err as AppError | undefined, headers };
    };

    // Distributed attack on ONE email from DIFFERENT IPs: N-1 (2), N (3) pass; N+1 (4) -> 429!
    assert.equal((await invoke("10.0.0.1", "  Victim@Example.COM ")).err, undefined); // 1
    assert.equal((await invoke("10.0.0.2", "victim@example.com")).err, undefined); // 2 (N-1)
    assert.equal((await invoke("10.0.0.3", "VICTIM@example.com")).err, undefined); // 3 (N)
    const blockedByEmail = await invoke("10.0.0.4", "victim@example.com"); // 4 (N+1)
    assert.equal(blockedByEmail.err?.statusCode, 429, "Rotating IPs must still be blocked by per-email bucket");
    assert.ok(Number(blockedByEmail.headers["Retry-After"]) > 0);

    // Spraying DIFFERENT emails from ONE IP: 1..4 pass; 5th -> 429!
    for (let i = 1; i <= 4; i++) {
      assert.equal((await invoke("192.168.1.9", `user${i}@example.com`)).err, undefined);
    }
    const blockedByIp = await invoke("192.168.1.9", "user5@example.com");
    assert.equal(blockedByIp.err?.statusCode, 429, "Spraying emails from one IP must be blocked by per-IP bucket");

    // Window reset: advance clock past 60s -> both buckets reset cleanly!
    clock.advance(60_000);
    assert.equal((await invoke("10.0.0.5", "victim@example.com")).err, undefined);
    assert.equal((await invoke("192.168.1.9", "user6@example.com")).err, undefined);
  });
});
