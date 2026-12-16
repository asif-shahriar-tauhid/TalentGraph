import "../../../../test/setup";
import assert from "node:assert/strict";
import os from "node:os";
import { afterEach, beforeEach, describe, it } from "node:test";
import { installFakeRedis } from "../../../../test/fakeRedis";
import config from "../../../config";
import { prisma } from "../../../lib/prisma";
import { redisClient } from "../../../lib/redis";
import { SessionService } from "../../../lib/session";
import { auth } from "../../../middleware/checkAuth";
import { AppError } from "../../../utils/AppError";
import { AuthController } from "../auth.controller";
import { AuthService } from "../auth.service";

const store = installFakeRedis();
const savedEnv = { ...process.env };
let cfgCase = 0;

const invokeAuthMiddleware = async (token: string, requiredRoles: string[] = []) => {
  const req: any = { headers: { authorization: `Bearer ${token}` }, cookies: {} };
  let err: unknown;
  await new Promise<void>((resolve) => {
    auth(...requiredRoles)(req, {} as any, (e?: unknown) => {
      err = e;
      resolve();
    });
  });
  return { req, err: err as AppError | undefined };
};

describe("Finding 12: Shorter Access TTL, revokedBefore, Role Change, Redis-Down & Logout Body", () => {
  const origUserFindUnique = prisma.user.findUnique;
  const origRedisGet = redisClient.get;

  beforeEach(() => {
    store.reset();
  });

  afterEach(() => {
    for (const k of Object.keys(process.env)) if (!(k in savedEnv)) delete process.env[k];
    Object.assign(process.env, savedEnv);
    (prisma.user as any).findUnique = origUserFindUnique;
    (redisClient as any).get = origRedisGet;
  });

  it("12.1 shortens default jwt_access_expires_in from 1d to 15m", async () => {
    delete process.env.JWT_ACCESS_EXPIRES_IN;
    const cwd = process.cwd();
    process.chdir(os.tmpdir());
    let freshConfig: any;
    try {
      freshConfig = (await import(`../../../config/index.ts?f12=${cfgCase++}`)).default;
    } finally {
      process.chdir(cwd);
    }
    assert.equal(freshConfig.jwt_access_expires_in, "15m");
  });

  it("12.2 checkAuth rejects access tokens issued before logout and password reset (revokedBefore)", async () => {
    const user = {
      id: "u-rev",
      email: "rev@test.dev",
      name: "Rev User",
      role: "CANDIDATE",
      status: "ACTIVE",
      isDeleted: false,
    };
    (prisma.user as any).findUnique = async () => user;

    // 1. Issue token -> works before logout
    const tokens1 = await SessionService.issueTokens(user);
    assert.equal((await invokeAuthMiddleware(tokens1.accessToken)).err, undefined);

    // 2. Logout with refreshToken in body -> revokes refreshToken AND marks access token revokedBefore!
    const mockRes: any = {
      clearCookie() {
        return this;
      },
      status() {
        return this;
      },
      json() {
        return this;
      },
    };
    await new Promise<void>((resolve, reject) => {
      const p = AuthController.logout(
        {
          cookies: {},
          headers: { authorization: `Bearer ${tokens1.accessToken}` },
          body: { refreshToken: tokens1.refreshToken },
        } as any,
        mockRes,
        (e?: unknown) => (e ? reject(e) : resolve()),
      );
      Promise.resolve(p).then(() => resolve(), reject);
    });

    // Refresh token from body must be revoked
    await assert.rejects(
      SessionService.consumeRefreshToken(tokens1.refreshToken),
      (e: AppError) => e instanceof AppError && e.statusCode === 401,
    );
    // Access token issued before logout must IMMEDIATELY be rejected (401)
    const afterLogout = await invokeAuthMiddleware(tokens1.accessToken);
    assert.equal(afterLogout.err?.statusCode, 401, "Access token issued before logout must be rejected via revokedBefore");

    // 3. Re-login issues a newer token -> works, then revokeAllSessions (password reset) revokes it!
    const tokens2 = await SessionService.issueTokens(user);
    assert.equal((await invokeAuthMiddleware(tokens2.accessToken)).err, undefined);

    await SessionService.revokeAllSessions(user.id);
    const afterReset = await invokeAuthMiddleware(tokens2.accessToken);
    assert.equal(afterReset.err?.statusCode, 401, "Access token issued before revokeAllSessions/resetPassword must be rejected");
  });

  it("12.3 checkAuth rejects access token immediately after a user's role changes in DB", async () => {
    let currentRole = "CANDIDATE";
    (prisma.user as any).findUnique = async () => ({
      id: "u-role",
      email: "role@test.dev",
      name: "Role User",
      role: currentRole,
      status: "ACTIVE",
      isDeleted: false,
    });

    const tokens = await SessionService.issueTokens({
      id: "u-role",
      email: "role@test.dev",
      name: "Role User",
      role: "CANDIDATE",
    });
    assert.equal((await invokeAuthMiddleware(tokens.accessToken)).err, undefined);

    // Admin changes user's role from CANDIDATE -> RECRUITER
    currentRole = "RECRUITER";
    const afterRoleChange = await invokeAuthMiddleware(tokens.accessToken);
    assert.equal(
      afterRoleChange.err?.statusCode,
      401,
      "Access token carrying stale role must be rejected with 401 after role change",
    );
  });

  it("12.4 logout revokes refreshToken sent in body even when a different cookie refreshToken is also present", async () => {
    const user = { id: "u-body", email: "body@test.dev", name: "Body User", role: "CANDIDATE" };
    const deviceA = await SessionService.issueTokens(user);
    const deviceB = await SessionService.issueTokens(user);

    const mockRes: any = {
      clearCookie() {
        return this;
      },
      status() {
        return this;
      },
      json() {
        return this;
      },
    };

    await new Promise<void>((resolve, reject) => {
      const p = AuthController.logout(
        {
          cookies: { refreshToken: deviceA.refreshToken },
          headers: {},
          body: { refreshToken: deviceB.refreshToken },
        } as any,
        mockRes,
        (e?: unknown) => (e ? reject(e) : resolve()),
      );
      Promise.resolve(p).then(() => resolve(), reject);
    });

    await assert.rejects(
      SessionService.consumeRefreshToken(deviceB.refreshToken),
      "refreshToken sent in body MUST be revoked even when cookie is also present",
    );
    await assert.rejects(
      SessionService.consumeRefreshToken(deviceA.refreshToken),
      "refreshToken sent in cookie must also be revoked",
    );
  });

  it("12.5 fails closed with 503 Service Unavailable on checkAuth when Redis is down", async () => {
    const user = {
      id: "u-down",
      email: "down@test.dev",
      name: "Down User",
      role: "CANDIDATE",
      status: "ACTIVE",
      isDeleted: false,
    };
    (prisma.user as any).findUnique = async () => user;
    const tokens = await SessionService.issueTokens(user);

    // Simulate Redis outage
    (redisClient as any).get = async () => {
      throw new Error("ECONNREFUSED Redis down");
    };

    const origErr = console.error;
    console.error = () => {};
    let result: Awaited<ReturnType<typeof invokeAuthMiddleware>>;
    try {
      result = await invokeAuthMiddleware(tokens.accessToken);
    } finally {
      console.error = origErr;
    }

    assert.equal(result.err?.statusCode, 503, "checkAuth revocation check must fail closed with 503 when Redis is down");
    assert.ok(config.jwt_access_secret.length >= 16);
    assert.ok(typeof AuthService.logout === "function");
  });
});
