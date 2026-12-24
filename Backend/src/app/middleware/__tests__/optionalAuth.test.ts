import "../../../test/setup";
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import config from "../../config";
import { prisma } from "../../lib/prisma";
import { SessionService } from "../../lib/session";
import { jwtUtils } from "../../utils/jwt";
import { optionalAuth } from "../checkAuth";

const ACTIVE_USER = {
  id: "user-123",
  email: "alice@example.com",
  name: "Alice",
  role: "CANDIDATE",
  status: "ACTIVE",
  isDeleted: false,
};

const runOptionalAuth = async (reqOverrides: Record<string, unknown> = {}) => {
  const req = {
    headers: {},
    cookies: {},
    ...reqOverrides,
  } as any;

  let nextCalls = 0;
  let nextArg: unknown = Symbol("not-called");
  await optionalAuth()(req, {} as any, (err?: unknown) => {
    nextCalls += 1;
    nextArg = err;
  });

  return { req, nextCalls, nextArg };
};

const makeToken = (
  payload: Record<string, unknown> = {},
  secret = config.jwt_access_secret,
  expiresIn: string | number = "15m",
) =>
  jwtUtils.createToken(
    {
      userId: ACTIVE_USER.id,
      role: ACTIVE_USER.role,
      iatMs: Date.now(),
      ...payload,
    },
    secret,
    expiresIn,
  );

describe("optionalAuth middleware", () => {
  const origIsRevoked = SessionService.isAccessTokenRevoked;
  const origFindUnique = prisma.user.findUnique;

  afterEach(() => {
    SessionService.isAccessTokenRevoked = origIsRevoked;
    (prisma.user as any).findUnique = origFindUnique;
  });

  it("leaves req.user undefined and calls next() when no token is present", async () => {
    let dbCalled = false;
    (prisma.user as any).findUnique = async () => {
      dbCalled = true;
      return ACTIVE_USER;
    };

    const { req, nextCalls, nextArg } = await runOptionalAuth({ user: { userId: "stale" } });
    assert.equal(req.user, undefined);
    assert.equal(nextCalls, 1);
    assert.equal(nextArg, undefined);
    assert.equal(dbCalled, false);
  });

  it("ignores malformed, wrong-secret, expired, and missing-userId tokens", async () => {
    SessionService.isAccessTokenRevoked = async () => false;
    (prisma.user as any).findUnique = async () => ACTIVE_USER;

    const badTokens = [
      "not-a-jwt",
      makeToken({}, "different_secret_value_0123456789abcdef"),
      makeToken({}, config.jwt_access_secret, -10),
      jwtUtils.createToken({ role: "CANDIDATE" }, config.jwt_access_secret, "15m"),
    ];

    for (const token of badTokens) {
      const { req, nextCalls, nextArg } = await runOptionalAuth({
        headers: { authorization: `Bearer ${token}` },
      });
      assert.equal(req.user, undefined);
      assert.equal(nextCalls, 1);
      assert.equal(nextArg, undefined);
    }
  });

  it("populates req.user for a valid Bearer token or accessToken cookie", async () => {
    SessionService.isAccessTokenRevoked = async () => false;
    (prisma.user as any).findUnique = async ({ where }: any) =>
      where.id === ACTIVE_USER.id ? ACTIVE_USER : null;

    const token = makeToken();

    const fromHeader = await runOptionalAuth({
      headers: { authorization: `Bearer ${token}` },
    });
    assert.deepEqual(fromHeader.req.user, {
      userId: ACTIVE_USER.id,
      email: ACTIVE_USER.email,
      name: ACTIVE_USER.name,
      role: ACTIVE_USER.role,
    });
    assert.equal(fromHeader.nextCalls, 1);
    assert.equal(fromHeader.nextArg, undefined);

    const fromCookie = await runOptionalAuth({
      cookies: { accessToken: token },
    });
    assert.deepEqual(fromCookie.req.user, {
      userId: ACTIVE_USER.id,
      email: ACTIVE_USER.email,
      name: ACTIVE_USER.name,
      role: ACTIVE_USER.role,
    });
    assert.equal(fromCookie.nextCalls, 1);
    assert.equal(fromCookie.nextArg, undefined);
  });

  it("leaves req.user undefined for revoked token, missing user, blocked/deleted user, or role mismatch", async () => {
    const token = makeToken();

    // Revoked token
    SessionService.isAccessTokenRevoked = async () => true;
    (prisma.user as any).findUnique = async () => ACTIVE_USER;
    let res = await runOptionalAuth({ headers: { authorization: `Bearer ${token}` } });
    assert.equal(res.req.user, undefined);
    assert.equal(res.nextCalls, 1);
    assert.equal(res.nextArg, undefined);

    SessionService.isAccessTokenRevoked = async () => false;

    const invalidUsers = [
      null,
      { ...ACTIVE_USER, status: "BLOCKED" },
      { ...ACTIVE_USER, status: "DELETED" },
      { ...ACTIVE_USER, isDeleted: true },
      { ...ACTIVE_USER, role: "ADMIN" },
    ];
    for (const user of invalidUsers) {
      (prisma.user as any).findUnique = async () => user;
      res = await runOptionalAuth({ headers: { authorization: `Bearer ${token}` } });
      assert.equal(res.req.user, undefined);
      assert.equal(res.nextCalls, 1);
      assert.equal(res.nextArg, undefined);
    }
  });

  it("swallows unexpected errors from session or database lookups and proceeds anonymously", async () => {
    const token = makeToken();

    SessionService.isAccessTokenRevoked = async () => {
      throw new Error("Redis unavailable");
    };
    (prisma.user as any).findUnique = async () => ACTIVE_USER;
    let res = await runOptionalAuth({ headers: { authorization: `Bearer ${token}` } });
    assert.equal(res.req.user, undefined);
    assert.equal(res.nextCalls, 1);
    assert.equal(res.nextArg, undefined);

    SessionService.isAccessTokenRevoked = async () => false;
    (prisma.user as any).findUnique = async () => {
      throw new Error("Postgres connection dropped");
    };
    res = await runOptionalAuth({ headers: { authorization: `Bearer ${token}` } });
    assert.equal(res.req.user, undefined);
    assert.equal(res.nextCalls, 1);
    assert.equal(res.nextArg, undefined);
  });
});
