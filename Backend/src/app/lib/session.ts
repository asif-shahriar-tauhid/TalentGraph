import crypto from "crypto";
import jwt from "jsonwebtoken";
import httpStatus from "http-status";
import config from "../config";
import { type Clock, systemClock } from "../shared/clock";
import { AppError } from "../utils/AppError";
import { jwtUtils } from "../utils/jwt";
import { redisClient } from "./redis";

/**
 * Refresh-token session store + access-token revocation watermark (Redis).
 *  - `refresh-sessions:<userId>` is a Set of currently valid refresh-token ids (jti).
 *  - Refresh tokens are single use: rotating removes the old jti and adds a new one.
 *  - Reusing an already-rotated token after the grace window is treated as theft and
 *    revokes every session of that user.
 *  - `revoked-before:<userId>` stores an epoch-ms watermark; any access token with
 *    `iatMs <= revokedBeforeMs` is rejected immediately in `checkAuth`.
 *
 * REDIS-DOWN POLICY (FAIL CLOSED):
 *  - All session issuance, refresh rotation, logout revocation, and `revokedBefore` checks
 *    fail closed with HTTP 503 Service Unavailable when Redis is unreachable so revoked or
 *    replayed tokens can never slip through during an outage.
 */
const sessionsKey = (userId: string) => `refresh-sessions:${userId}`;
const rotatedKey = (jti: string) => `refresh-rotated:${jti}`;
const revokedBeforeKey = (userId: string) => `revoked-before:${userId}`;

/** Allows multi-tab / retried refresh requests that race each other. */
export const ROTATION_GRACE_SECONDS = 15;

export interface ISessionUser {
  id: string;
  email: string;
  name: string;
  role: string;
}

const withRedisFailClosed = async <T>(opName: string, fn: () => Promise<T>): Promise<T> => {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof AppError) throw err;
    console.error(`[session:${opName}] Redis unavailable (failing closed with 503):`, err);
    throw new AppError(
      httpStatus.SERVICE_UNAVAILABLE,
      "Authentication service temporarily unavailable. Please try again shortly.",
    );
  }
};

const getRevokedBeforeMs = async (userId: string): Promise<number | null> =>
  withRedisFailClosed("getRevokedBefore", async () => {
    const raw = await redisClient.get(revokedBeforeKey(userId));
    if (raw === null) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : null;
  });

const markTokensRevokedBefore = async (
  userId: string,
  clock: Clock = systemClock,
): Promise<number> =>
  withRedisFailClosed("markTokensRevokedBefore", async () => {
    const existingRaw = await redisClient.get(revokedBeforeKey(userId));
    const existingMs = existingRaw !== null ? Number(existingRaw) : 0;
    const revokedAtMs = Math.max(clock.nowMs(), Number.isFinite(existingMs) ? existingMs : 0);
    const ttlSeconds = Math.max(60, Math.ceil(config.jwt_access_max_age_ms / 1000) + 60);
    await redisClient.set(revokedBeforeKey(userId), String(revokedAtMs), { EX: ttlSeconds });
    return revokedAtMs;
  });

const isAccessTokenRevoked = async (
  userId: string,
  tokenIssuedAtMs: number,
): Promise<boolean> => {
  const revokedBeforeMs = await getRevokedBeforeMs(userId);
  if (revokedBeforeMs === null) return false;
  return tokenIssuedAtMs <= revokedBeforeMs;
};

const issueTokens = async (user: ISessionUser, clock: Clock = systemClock) =>
  withRedisFailClosed("issueTokens", async () => {
    const existingRevokedBefore = await getRevokedBeforeMs(user.id);
    // Guarantee freshly issued token (e.g. immediately after changePassword/re-login in the same ms)
    // is strictly newer than any prior revocation watermark.
    const issuedAtMs = Math.max(
      clock.nowMs(),
      existingRevokedBefore !== null ? existingRevokedBefore + 1 : 0,
    );

    const payload = {
      userId: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      iatMs: issuedAtMs,
    };
    const jti = crypto.randomUUID();

    const accessToken = jwtUtils.createToken(
      payload,
      config.jwt_access_secret,
      config.jwt_access_expires_in,
    );
    const refreshToken = jwtUtils.createToken(
      payload,
      config.jwt_refresh_secret,
      config.jwt_refresh_expires_in,
      { jwtid: jti },
    );

    const decoded = jwt.decode(refreshToken) as { exp?: number } | null;
    const ttlSeconds = Math.max(1, (decoded?.exp ?? 0) - Math.floor(clock.nowMs() / 1000));

    await redisClient.sAdd(sessionsKey(user.id), jti);
    await redisClient.expire(sessionsKey(user.id), ttlSeconds);

    return { accessToken, refreshToken };
  });

/** Validates + consumes a refresh token. Returns the verified payload. */
const consumeRefreshToken = async (token: string) => {
  const verified = jwtUtils.verifyToken(token, config.jwt_refresh_secret);
  if (!verified.success || !verified.data) {
    throw new AppError(httpStatus.UNAUTHORIZED, "Invalid or expired refresh token.");
  }

  const { userId, jti } = verified.data as { userId?: string; jti?: string };
  if (!userId || !jti) {
    throw new AppError(httpStatus.UNAUTHORIZED, "Invalid refresh token. Please log in again.");
  }

  return withRedisFailClosed("consumeRefreshToken", async () => {
    const removed = await redisClient.sRem(sessionsKey(userId), jti);
    if (removed === 0) {
      const justRotated = await redisClient.exists(rotatedKey(jti));
      if (!justRotated) {
        // Unknown/replayed token: assume it leaked and kill every session.
        await revokeAllSessions(userId);
      }
      throw new AppError(
        httpStatus.UNAUTHORIZED,
        "Refresh token is no longer valid. Please log in again.",
      );
    }

    await redisClient.set(rotatedKey(jti), "1", { EX: ROTATION_GRACE_SECONDS });
    return { userId, jti };
  });
};

/** Logout of a single device. Never throws for bad/expired tokens; returns verified userId if any. */
const revokeRefreshToken = async (token?: string): Promise<string | null> => {
  if (!token) return null;
  const verified = jwtUtils.verifyToken(token, config.jwt_refresh_secret);
  if (!verified.success || !verified.data) return null;
  const { userId, jti } = verified.data as { userId?: string; jti?: string };
  if (userId && jti) {
    await withRedisFailClosed("revokeRefreshToken", async () => {
      await redisClient.sRem(sessionsKey(userId), jti);
      // Intentional sign-out: a racing in-flight refresh with this token is not a theft signal.
      await redisClient.set(rotatedKey(jti), "1", { EX: ROTATION_GRACE_SECONDS });
    });
    return userId;
  }
  return null;
};

/** Password change/reset, ban, deletion, role change. Revokes all refresh & access tokens. */
const revokeAllSessions = async (userId: string, clock: Clock = systemClock) =>
  withRedisFailClosed("revokeAllSessions", async () => {
    await redisClient.del(sessionsKey(userId));
    await markTokensRevokedBefore(userId, clock);
  });

export const SessionService = {
  issueTokens,
  consumeRefreshToken,
  revokeRefreshToken,
  revokeAllSessions,
  markTokensRevokedBefore,
  getRevokedBeforeMs,
  isAccessTokenRevoked,
};
