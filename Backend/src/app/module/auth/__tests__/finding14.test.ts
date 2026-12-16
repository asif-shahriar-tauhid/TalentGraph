import "../../../../test/setup";
import assert from "node:assert/strict";
import os from "node:os";
import { afterEach, beforeEach, describe, it } from "node:test";
import { Prisma } from "../../../../generated/prisma/client";
import { installFakeRedis } from "../../../../test/fakeRedis";
import config from "../../../config";
import { githubAuth } from "../../../lib/githubAuth";
import { prisma } from "../../../lib/prisma";
import { SessionService } from "../../../lib/session";
import { auth } from "../../../middleware/checkAuth";
import { globalErrorHandler } from "../../../middleware/globalErrorHandler";
import { jwtUtils } from "../../../utils/jwt";
import { AuthService } from "../auth.service";

const VALID_HEX_KEY = "a".repeat(64);
const PROD_BASE = {
  NODE_ENV: "production",
  DATABASE_URL: "postgresql://u:p@db:5432/app",
  JWT_ACCESS_SECRET: "prod_access_secret_value_0123456789",
  JWT_REFRESH_SECRET: "prod_refresh_secret_value_9876543210",
  SERVICE_API_KEY: "a-very-long-random-service-key-123456",
  SYSTEM_ADMIN_PASSWORD: "Str0ng&UniqueAdminPass",
  TOKEN_ENCRYPTION_KEY: VALID_HEX_KEY,
};

const savedEnv = { ...process.env };
let caseCounter = 0;

const loadConfigWithEnv = async (overrides: Record<string, string | undefined>) => {
  for (const k of Object.keys(PROD_BASE)) delete process.env[k];
  Object.assign(process.env, PROD_BASE);
  for (const [k, v] of Object.entries(overrides)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  const cwd = process.cwd();
  process.chdir(os.tmpdir());
  try {
    return (await import(`../../../config/index.ts?f14=${caseCounter++}`)).default;
  } finally {
    process.chdir(cwd);
  }
};

describe("Finding 14: Config, Header Order, P1000, Encryption Key, OAuth Lookup", () => {
  const redisStore = installFakeRedis();
  const origUserFindUnique = prisma.user.findUnique;
  const origUserFindFirst = prisma.user.findFirst;
  const origUserUpdate = prisma.user.update;
  const origGetGhToken = githubAuth.getGithubAccessToken;
  const origGetGhProfile = githubAuth.getGithubUserProfile;
  const origIssueTokens = SessionService.issueTokens;

  beforeEach(() => redisStore.reset());

  afterEach(() => {
    for (const k of Object.keys(process.env)) if (!(k in savedEnv)) delete process.env[k];
    Object.assign(process.env, savedEnv);
    (prisma.user as any).findUnique = origUserFindUnique;
    (prisma.user as any).findFirst = origUserFindFirst;
    (prisma.user as any).update = origUserUpdate;
    githubAuth.getGithubAccessToken = origGetGhToken;
    githubAuth.getGithubUserProfile = origGetGhProfile;
    SessionService.issueTokens = origIssueTokens;
  });

  it("14.1 derives primary_frontend_url from comma-separated FRONTEND_URL", async () => {
    const cfg = await loadConfigWithEnv({
      FRONTEND_URL: "https://app.talentgraph.dev/ , https://staging.talentgraph.dev/",
    });
    assert.equal((cfg as any).primary_frontend_url, "https://app.talentgraph.dev");
  });

  it("14.2 fails boot in production when TOKEN_ENCRYPTION_KEY is missing or wrong length", async () => {
    await assert.rejects(loadConfigWithEnv({ TOKEN_ENCRYPTION_KEY: undefined }), /TOKEN_ENCRYPTION_KEY/);
    await assert.rejects(loadConfigWithEnv({ TOKEN_ENCRYPTION_KEY: "" }), /TOKEN_ENCRYPTION_KEY/);
    await assert.rejects(loadConfigWithEnv({ TOKEN_ENCRYPTION_KEY: "a".repeat(63) }), /TOKEN_ENCRYPTION_KEY/);
    await assert.rejects(loadConfigWithEnv({ TOKEN_ENCRYPTION_KEY: "a".repeat(65) }), /TOKEN_ENCRYPTION_KEY/);
    await assert.rejects(loadConfigWithEnv({ TOKEN_ENCRYPTION_KEY: "z".repeat(64) }), /TOKEN_ENCRYPTION_KEY/);

    const ok = await loadConfigWithEnv({ TOKEN_ENCRYPTION_KEY: VALID_HEX_KEY });
    assert.equal(ok.token_encryption_key, VALID_HEX_KEY);
  });

  it("14.3 checkAuth prefers Authorization Bearer header over accessToken cookie", async () => {
    const bearerToken = jwtUtils.createToken(
      { userId: "user-bearer", email: "bearer@test.dev", name: "Bearer User", role: "CANDIDATE" },
      config.jwt_access_secret,
      "5m",
    );
    const cookieToken = jwtUtils.createToken(
      { userId: "user-cookie", email: "cookie@test.dev", name: "Cookie User", role: "CANDIDATE" },
      config.jwt_access_secret,
      "5m",
    );

    (prisma.user as any).findUnique = async ({ where }: any) => {
      if (where.id === "user-bearer") {
        return { id: "user-bearer", email: "bearer@test.dev", name: "Bearer User", role: "CANDIDATE", status: "ACTIVE", isDeleted: false };
      }
      if (where.id === "user-cookie") {
        return { id: "user-cookie", email: "cookie@test.dev", name: "Cookie User", role: "CANDIDATE", status: "ACTIVE", isDeleted: false };
      }
      return null;
    };

    const req: any = {
      headers: { authorization: `Bearer ${bearerToken}` },
      cookies: { accessToken: cookieToken },
    };
    let nextErr: unknown;
    await new Promise<void>((resolve) => {
      auth()(req, {} as any, (err?: unknown) => {
        nextErr = err;
        resolve();
      });
    });

    assert.equal(nextErr, undefined);
    assert.equal(req.user?.userId, "user-bearer", "Bearer header must take precedence over cookie");

    // Invalid Bearer must NOT fall back to a valid cookie
    const reqInvalidBearer: any = {
      headers: { authorization: "Bearer invalid.jwt.value" },
      cookies: { accessToken: cookieToken },
    };
    let invalidBearerErr: any;
    await new Promise<void>((resolve) => {
      auth()(reqInvalidBearer, {} as any, (err?: unknown) => {
        invalidBearerErr = err;
        resolve();
      });
    });
    assert.equal(invalidBearerErr?.statusCode, 401);
  });

  it("14.4 maps Prisma P1000 initialization error to 503 Service Unavailable (never 401)", () => {
    const err = new Prisma.PrismaClientInitializationError("Authentication failed against db", "7.0.0", "P1000");
    let status: number | undefined;
    let body: any;
    const res = {
      status(code: number) {
        status = code;
        return this;
      },
      json(payload: unknown) {
        body = payload;
        return this;
      },
    };
    const origLog = console.error;
    console.error = () => {};
    try {
      globalErrorHandler(err, { method: "GET", originalUrl: "/api/v1/health" } as any, res as any, () => {});
    } finally {
      console.error = origLog;
    }
    assert.equal(status, 503);
    assert.equal(body?.statusCode, 503);
  });

  it("14.5 OAuth looks up by githubId first, then verified email only, and does not force emailVerified when unverified", async () => {
    githubAuth.getGithubAccessToken = async () => "gho_test_token";
    SessionService.issueTokens = async () => ({ accessToken: "acc", refreshToken: "ref" });

    // Case A: githubId lookup runs BEFORE email lookup, and emailVerified=false stays false
    githubAuth.getGithubUserProfile = async () => ({
      id: "424242",
      login: "unverified-dev",
      name: "Unverified Dev",
      email: "unverified-dev@users.noreply.github.com",
      emailVerified: false,
      avatarUrl: "https://avatars.githubusercontent.com/u/424242",
    });

    const queries: Array<{ method: string; where: unknown }> = [];
    let updateData: any = null;

    (prisma.user as any).findFirst = async (args: any) => {
      queries.push({ method: "findFirst", where: args.where });
      return null;
    };
    (prisma.user as any).findUnique = async (args: any) => {
      queries.push({ method: "findUnique", where: args.where });
      if (args.where?.githubId === "424242") {
        return {
          id: "u-unverified",
          name: "Unverified Dev",
          email: "unverified-dev@users.noreply.github.com",
          githubId: "424242",
          githubToken: null,
          imageUrl: null,
          emailVerified: false,
          role: "CANDIDATE",
          status: "ACTIVE",
          isDeleted: false,
          password: null,
          candidateProfile: { id: "cp-1", links: {} },
        };
      }
      return null;
    };
    (prisma.user as any).update = async (args: any) => {
      updateData = args.data;
      return {
        id: "u-unverified",
        name: "Unverified Dev",
        email: "unverified-dev@users.noreply.github.com",
        githubId: "424242",
        githubToken: args.data.githubToken,
        imageUrl: args.data.imageUrl,
        emailVerified: args.data.emailVerified,
        role: "CANDIDATE",
        status: "ACTIVE",
        isDeleted: false,
        password: null,
        candidateProfile: { id: "cp-1", links: {} },
      };
    };

    const res = await AuthService.githubAuthCallback({ code: "code-1" });
    assert.equal(queries[0]?.method, "findUnique", "must look up by githubId first via findUnique");
    assert.deepEqual(queries[0]?.where, { githubId: "424242" });
    assert.equal(updateData?.emailVerified, false, "must NOT force emailVerified=true when GitHub email is unverified");
    assert.equal(res.user.emailVerified, false);
  });
});
