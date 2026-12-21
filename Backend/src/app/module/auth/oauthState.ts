import crypto from "crypto";
import httpStatus from "http-status";
import { redisClient } from "../../lib/redis";
import { type Clock, systemClock } from "../../shared/clock";
import { AppError } from "../../utils/AppError";
import {
  isSafeRedirectPath,
  normalizeOAuthOriginPath,
  type OAuthOriginPath,
} from "./auth.helpers";

export const OAUTH_STATE_COOKIE_NAME = "gh_oauth_state";
export const GOOGLE_OAUTH_STATE_COOKIE_NAME = "google_oauth_state";
export const OAUTH_STATE_PREFIX = "web.";
export const OAUTH_STATE_TTL_SECONDS = 10 * 60; // 10 minutes

export type OAuthProvider = "github" | "google";

export type FixedOAuthErrorCode =
  | "invalid_oauth_state"
  | "oauth_state_expired"
  | "github_authorization_cancelled"
  | "github_authorization_failed"
  | "google_authorization_cancelled"
  | "google_authorization_failed"
  | "google_recruiter_only"
  | "google_email_not_verified"
  | "google_email_conflict"
  | "account_blocked"
  | "account_deleted"
  | "github_email_conflict"
  | "oauth_service_unavailable"
  | "github_authentication_failed"
  | "google_authentication_failed";

export interface IOAuthStateStore {
  set(key: string, value: string, ttlSeconds: number): Promise<void>;
  /** Atomically reads and deletes `key` in a single operation (returns null if absent). */
  getAndDelete(key: string): Promise<string | null>;
}

const ATOMIC_GET_DEL_LUA = `
local val = redis.call("GET", KEYS[1])
if val then
  redis.call("DEL", KEYS[1])
end
return val
`;

export const redisOAuthStateStore: IOAuthStateStore = {
  async set(key, value, ttlSeconds) {
    try {
      await redisClient.set(key, value, { EX: ttlSeconds });
    } catch (err) {
      console.error("[oauthState] Redis unavailable while storing OAuth state:", err);
      throw new AppError(
        httpStatus.SERVICE_UNAVAILABLE,
        "Authentication service temporarily unavailable. Please try again shortly.",
      );
    }
  },

  async getAndDelete(key) {
    try {
      const raw = await redisClient.eval(ATOMIC_GET_DEL_LUA, {
        keys: [key],
        arguments: [],
      });
      return typeof raw === "string" ? raw : null;
    } catch (err) {
      console.error("[oauthState] Redis unavailable while consuming OAuth state:", err);
      throw new AppError(
        httpStatus.SERVICE_UNAVAILABLE,
        "Authentication service temporarily unavailable. Please try again shortly.",
      );
    }
  },
};

const hashNonce = (nonce: string): string =>
  crypto.createHash("sha256").update(nonce).digest("hex");

const safeHexEqual = (a: string, b: string): boolean => {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
};

interface StoredOAuthState {
  nonceHash: string;
  redirectPath: string | null;
  expiresAtMs: number;
  provider?: OAuthProvider;
  originPath?: OAuthOriginPath;
}

export const issueWebOAuthState = async (opts: {
  redirectPath?: string;
  provider?: OAuthProvider;
  originPath?: string;
  ttlSeconds?: number;
  clock?: Clock;
  store?: IOAuthStateStore;
} = {}): Promise<{ state: string; cookieNonce: string; maxAgeMs: number }> => {
  const ttlSeconds = opts.ttlSeconds ?? OAUTH_STATE_TTL_SECONDS;
  const clock = opts.clock ?? systemClock;
  const store = opts.store ?? redisOAuthStateStore;
  const provider = opts.provider ?? "github";
  const normalizedOrigin = normalizeOAuthOriginPath(opts.originPath);

  const state = `${OAUTH_STATE_PREFIX}${crypto.randomBytes(32).toString("base64url")}`;
  const cookieNonce = crypto.randomBytes(32).toString("base64url");
  const payload: StoredOAuthState = {
    nonceHash: hashNonce(cookieNonce),
    redirectPath: isSafeRedirectPath(opts.redirectPath) ? opts.redirectPath : null,
    expiresAtMs: clock.nowMs() + ttlSeconds * 1000,
    provider,
    ...(normalizedOrigin ? { originPath: normalizedOrigin } : {}),
  };

  await store.set(`oauth-state:${state}`, JSON.stringify(payload), ttlSeconds);

  return {
    state,
    cookieNonce,
    maxAgeMs: ttlSeconds * 1000,
  };
};

export type ConsumeOAuthStateResult =
  | { valid: true; redirectPath: string | null; originPath?: OAuthOriginPath }
  | { valid: false; errorCode: FixedOAuthErrorCode; originPath?: OAuthOriginPath };

export const consumeWebOAuthState = async (opts: {
  state?: string;
  cookieNonce?: string;
  expectedProvider?: OAuthProvider;
  clock?: Clock;
  store?: IOAuthStateStore;
}): Promise<ConsumeOAuthStateResult> => {
  const clock = opts.clock ?? systemClock;
  const store = opts.store ?? redisOAuthStateStore;
  const expectedProvider = opts.expectedProvider ?? "github";
  const state = typeof opts.state === "string" ? opts.state.trim() : "";

  if (!state || !state.startsWith(OAUTH_STATE_PREFIX) || state.length < OAUTH_STATE_PREFIX.length + 16) {
    return { valid: false, errorCode: "invalid_oauth_state" };
  }

  let raw: string | null;
  try {
    raw = await store.getAndDelete(`oauth-state:${state}`);
  } catch {
    return { valid: false, errorCode: "oauth_service_unavailable" };
  }

  if (!raw) {
    return { valid: false, errorCode: "invalid_oauth_state" };
  }

  let parsed: StoredOAuthState;
  try {
    parsed = JSON.parse(raw) as StoredOAuthState;
  } catch {
    return { valid: false, errorCode: "invalid_oauth_state" };
  }

  const validOrigin = normalizeOAuthOriginPath(parsed.originPath);
  const cookieNonce = typeof opts.cookieNonce === "string" ? opts.cookieNonce.trim() : "";
  const cookieMatches = Boolean(cookieNonce) && safeHexEqual(hashNonce(cookieNonce), parsed.nonceHash);

  if ((parsed.provider ?? "github") !== expectedProvider) {
    return { valid: false, errorCode: "invalid_oauth_state" };
  }

  if (!Number.isFinite(parsed.expiresAtMs) || clock.nowMs() >= parsed.expiresAtMs) {
    return {
      valid: false,
      errorCode: "oauth_state_expired",
      ...(validOrigin && cookieMatches ? { originPath: validOrigin } : {}),
    };
  }

  if (!cookieMatches) {
    return { valid: false, errorCode: "invalid_oauth_state" };
  }

  return {
    valid: true,
    redirectPath: isSafeRedirectPath(parsed.redirectPath ?? undefined)
      ? parsed.redirectPath
      : null,
    ...(validOrigin ? { originPath: validOrigin } : {}),
  };
};

export const mapGithubProviderErrorToCode = (errorParam?: string): FixedOAuthErrorCode => {
  if (!errorParam || errorParam === "access_denied") {
    return "github_authorization_cancelled";
  }
  return "github_authorization_failed";
};

export const mapGoogleProviderErrorToCode = (errorParam?: string): FixedOAuthErrorCode => {
  if (!errorParam || errorParam === "access_denied") {
    return "google_authorization_cancelled";
  }
  return "google_authorization_failed";
};

/** Maps internal exceptions to a fixed allowlisted error code. Raw error messages NEVER leave the server. */
export const mapOAuthErrorToFixedCode = (
  err: unknown,
  provider: OAuthProvider = "github",
): FixedOAuthErrorCode => {
  if (err instanceof AppError) {
    if (err.statusCode === httpStatus.SERVICE_UNAVAILABLE) return "oauth_service_unavailable";
    if (err.statusCode === httpStatus.CONFLICT) {
      return provider === "google" ? "google_email_conflict" : "github_email_conflict";
    }
    if (err.statusCode === httpStatus.BAD_REQUEST && provider === "google") {
      const lower = err.message.toLowerCase();
      if (lower.includes("verified")) return "google_email_not_verified";
    }
    if (err.statusCode === httpStatus.FORBIDDEN) {
      const lower = err.message.toLowerCase();
      if (lower.includes("blocked")) return "account_blocked";
      if (lower.includes("deleted") || lower.includes("no longer exists")) return "account_deleted";
      if (provider === "google" && lower.includes("recruiter")) return "google_recruiter_only";
    }
  }
  return provider === "google" ? "google_authentication_failed" : "github_authentication_failed";
};
