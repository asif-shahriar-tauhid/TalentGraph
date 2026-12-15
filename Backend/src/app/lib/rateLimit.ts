import type { NextFunction, Request, Response } from "express";
import httpStatus from "http-status";
import { AppError } from "../utils/AppError";
import { redisClient } from "./redis";

export interface IRateLimitStore {
  /** Increments the counter and returns the new value + seconds until the window resets. */
  hit(key: string, windowSeconds: number): Promise<{ count: number; retryAfterSeconds: number }>;
}

export const redisRateLimitStore: IRateLimitStore = {
  async hit(key, windowSeconds) {
    const count = await redisClient.incr(key);
    if (count === 1) {
      await redisClient.expire(key, windowSeconds);
    }
    const ttl = await redisClient.ttl(key);
    if (ttl < 0) {
      // Key lost its expiry (crash between INCR and EXPIRE): repair it so it cannot lock forever.
      await redisClient.expire(key, windowSeconds);
    }
    return { count, retryAfterSeconds: ttl > 0 ? ttl : windowSeconds };
  },
};

export interface IRateLimitOptions {
  /** Logical bucket name, e.g. "login". */
  name: string;
  windowSeconds: number;
  max: number;
  /** Extra identity beyond IP, e.g. the email in req.body (use after validateRequest). */
  identity?: (req: Request) => string | undefined;
  store?: IRateLimitStore;
}

export const rateLimit = ({ name, windowSeconds, max, identity, store = redisRateLimitStore }: IRateLimitOptions) => {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parts = [req.ip ?? "unknown-ip", identity?.(req)?.toLowerCase()].filter(Boolean);
      const key = `rate-limit:${name}:${parts.join(":")}`;
      const { count, retryAfterSeconds } = await store.hit(key, windowSeconds);

      if (count > max) {
        res.setHeader("Retry-After", String(retryAfterSeconds));
        next(new AppError(httpStatus.TOO_MANY_REQUESTS, "Too many attempts. Please try again later."));
        return;
      }
    } catch (error) {
      // Fail open: a Redis outage must not take down login, but it must be visible.
      console.error(`[rateLimit:${name}] store unavailable, request not limited:`, error);
    }
    next();
  };
};

export const emailIdentity = (req: Request): string | undefined =>
  typeof req.body?.email === "string" ? req.body.email.trim() : undefined;
