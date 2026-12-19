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
  /** Maximum hits per window (per identity when `identity` + `ipMax` are set, otherwise per composite key). */
  max: number;
  /**
   * Optional independent per-IP limit enforced alongside a separate per-identity bucket.
   * When set together with `identity`, enforces BOTH:
   *  - `rate-limit:<name>:ip:<ip>` <= ipMax (stops one IP spraying emails)
   *  - `rate-limit:<name>:id:<normalizedIdentity>` <= max (stops rotating IPs targeting one email)
   */
  ipMax?: number;
  /** Extra identity beyond IP, e.g. the email in req.body (use after validateRequest). */
  identity?: (req: Request) => string | undefined;
  store?: IRateLimitStore;
  /** Behaviour when the backing store is unreachable (default: "open", logged loudly). */
  onStoreError?: "open" | "closed";
}

export const rateLimit = ({
  name,
  windowSeconds,
  max,
  ipMax,
  identity,
  store = redisRateLimitStore,
  onStoreError = "open",
}: IRateLimitOptions) => {
  const rateLimitMiddleware = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const ip = req.ip ?? "unknown-ip";
      const normalizedIdentity = identity?.(req)?.trim().toLowerCase() || undefined;

      const checks: Array<{ key: string; limit: number }> =
        ipMax !== undefined && normalizedIdentity
          ? [
              { key: `rate-limit:${name}:ip:${ip}`, limit: ipMax },
              { key: `rate-limit:${name}:id:${normalizedIdentity}`, limit: max },
            ]
          : [
              {
                key: `rate-limit:${name}:${[ip, normalizedIdentity].filter(Boolean).join(":")}`,
                limit: max,
              },
            ];

      let maxRetryAfter = 0;
      let exceeded = false;

      for (const check of checks) {
        const { count, retryAfterSeconds } = await store.hit(check.key, windowSeconds);
        if (count > check.limit) {
          exceeded = true;
          maxRetryAfter = Math.max(maxRetryAfter, retryAfterSeconds);
        }
      }

      if (exceeded) {
        res.setHeader("Retry-After", String(maxRetryAfter));
        next(new AppError(httpStatus.TOO_MANY_REQUESTS, "Too many attempts. Please try again later."));
        return;
      }
    } catch (error) {
      console.error(`[rateLimit:${name}] store unavailable (policy=${onStoreError}):`, error);
      if (onStoreError === "closed") {
        next(
          new AppError(
            httpStatus.SERVICE_UNAVAILABLE,
            "Authentication service temporarily unavailable. Please try again shortly.",
          ),
        );
        return;
      }
    }
    next();
  };

  return rateLimitMiddleware;
};

export const emailIdentity = (req: Request): string | undefined =>
  typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : undefined;
