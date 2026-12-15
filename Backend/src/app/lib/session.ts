import crypto from "crypto";
import jwt from "jsonwebtoken";
import httpStatus from "http-status";
import config from "../config";
import { AppError } from "../utils/AppError";
import { jwtUtils } from "../utils/jwt";
import { redisClient } from "./redis";

/**
 * Refresh-token session store (Redis).
 *  - `refresh-sessions:<userId>` is a Set of currently valid refresh-token ids (jti).
 *  - Refresh tokens are single use: rotating removes the old jti and adds a new one.
 *  - Reusing an already-rotated token after the grace window is treated as theft and
 *    revokes every session of that user.
 */
const sessionsKey = (userId: string) => `refresh-sessions:${userId}`;
const rotatedKey = (jti: string) => `refresh-rotated:${jti}`;

/** Allows multi-tab / retried refresh requests that race each other. */
export const ROTATION_GRACE_SECONDS = 15;

export interface ISessionUser {
  id: string;
  email: string;
  name: string;
  role: string;
}

const issueTokens = async (user: ISessionUser) => {
  const payload = { userId: user.id, email: user.email, name: user.name, role: user.role };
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
  const ttlSeconds = Math.max(1, (decoded?.exp ?? 0) - Math.floor(Date.now() / 1000));

  await redisClient.sAdd(sessionsKey(user.id), jti);
  await redisClient.expire(sessionsKey(user.id), ttlSeconds);

  return { accessToken, refreshToken };
};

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

  const removed = await redisClient.sRem(sessionsKey(userId), jti);
  if (removed === 0) {
    const justRotated = await redisClient.exists(rotatedKey(jti));
    if (!justRotated) {
      // Unknown/replayed token: assume it leaked and kill every session.
      await revokeAllSessions(userId);
    }
    throw new AppError(httpStatus.UNAUTHORIZED, "Refresh token is no longer valid. Please log in again.");
  }

  await redisClient.set(rotatedKey(jti), "1", { EX: ROTATION_GRACE_SECONDS });
  return { userId, jti };
};

/** Logout of a single device. Never throws for bad/expired tokens. */
const revokeRefreshToken = async (token?: string) => {
  if (!token) return;
  const verified = jwtUtils.verifyToken(token, config.jwt_refresh_secret);
  if (!verified.success || !verified.data) return;
  const { userId, jti } = verified.data as { userId?: string; jti?: string };
  if (userId && jti) {
    await redisClient.sRem(sessionsKey(userId), jti);
    // Intentional sign-out: a racing in-flight refresh with this token is not a theft signal.
    await redisClient.set(rotatedKey(jti), "1", { EX: ROTATION_GRACE_SECONDS });
  }
};

/** Password change/reset, ban, deletion, role change. */
const revokeAllSessions = async (userId: string) => {
  await redisClient.del(sessionsKey(userId));
};

export const SessionService = {
  issueTokens,
  consumeRefreshToken,
  revokeRefreshToken,
  revokeAllSessions,
};
