import crypto from "crypto";
import httpStatus from "http-status";
import { type Clock, systemClock } from "../shared/clock";
import { AppError } from "../utils/AppError";
import { redisClient } from "./redis";

export const OTP_EXPIRY_SECONDS = 5 * 60;
export const OTP_MAX_ATTEMPTS = 5;

/** 6-digit OTP, uniform over 100000-999999 range. */
export const generateOtp = (): string => crypto.randomInt(100000, 1000000).toString();

export type TOtpVerifyStatus = "OK" | "MISSING" | "EXPIRED" | "INVALID" | "LOCKED";

/**
 * Pure expiry rule: an OTP is valid strictly while `nowMs < expiresAtMs`.
 */
export const isOtpExpired = (expiresAtMs: number, nowMs: number): boolean =>
  nowMs >= expiresAtMs;

export interface IOtpStore {
  store(params: {
    otpKey: string;
    attemptsKey: string;
    otp: string;
    ttlSeconds: number;
    expiresAtMs: number;
  }): Promise<void>;
  verifyAndConsume(params: {
    otpKey: string;
    attemptsKey: string;
    relatedKeys: string[];
    provided: string;
    nowMs: number;
    maxAttempts: number;
    ttlSeconds: number;
  }): Promise<TOtpVerifyStatus>;
}

/**
 * Atomic Redis Lua script for single-use OTP verification + attempt lockout.
 * Runs single-threaded on Redis so 100 concurrent verifications of one OTP
 * yield at most ONE "OK" across any number of backend instances.
 *
 * KEYS[1] = otpKey (stores the 6-digit OTP; also supports legacy "code|expiresAtMs")
 * KEYS[2] = expKey (optional companion key storing exact epoch-ms expiry)
 * KEYS[3] = attemptsKey
 * KEYS[4..N] = relatedKeys (deleted on lockout)
 * ARGV[1] = provided OTP
 * ARGV[2] = nowMs
 * ARGV[3] = maxAttempts
 * ARGV[4] = expirySeconds
 */
export const VERIFY_AND_CONSUME_OTP_LUA = `
local otpKey = KEYS[1]
local expKey = KEYS[2]
local attemptsKey = KEYS[3]
local provided = ARGV[1]
local nowMs = tonumber(ARGV[2])
local maxAttempts = tonumber(ARGV[3])
local expirySeconds = tonumber(ARGV[4])

local raw = redis.call("GET", otpKey)
if not raw then
  return "MISSING"
end

local storedCode = raw
local expiresAtMs = tonumber(redis.call("GET", expKey) or "")
local sep = string.find(raw, "|", 1, true)
if sep then
  storedCode = string.sub(raw, 1, sep - 1)
  expiresAtMs = tonumber(string.sub(raw, sep + 1))
end

if expiresAtMs and nowMs >= expiresAtMs then
  redis.call("DEL", otpKey, expKey, attemptsKey)
  return "EXPIRED"
end

if storedCode == provided then
  redis.call("DEL", otpKey, expKey, attemptsKey)
  return "OK"
end

local attempts = redis.call("INCR", attemptsKey)
if attempts == 1 then
  redis.call("EXPIRE", attemptsKey, expirySeconds)
end

if attempts >= maxAttempts then
  redis.call("DEL", unpack(KEYS))
  return "LOCKED"
end

return "INVALID"
`;

export const redisOtpStore: IOtpStore = {
  async store({ otpKey, attemptsKey, otp, ttlSeconds, expiresAtMs }) {
    try {
      await redisClient.set(otpKey, otp, { EX: ttlSeconds });
      await redisClient.set(`${otpKey}:exp`, String(expiresAtMs), { EX: ttlSeconds });
      await redisClient.del(attemptsKey);
    } catch (err) {
      console.error("[otp] Redis unavailable while storing OTP:", err);
      throw new AppError(
        httpStatus.SERVICE_UNAVAILABLE,
        "Authentication service temporarily unavailable. Please try again shortly.",
      );
    }
  },

  async verifyAndConsume({
    otpKey,
    attemptsKey,
    relatedKeys,
    provided,
    nowMs,
    maxAttempts,
    ttlSeconds,
  }) {
    try {
      const result = await redisClient.eval(VERIFY_AND_CONSUME_OTP_LUA, {
        keys: [otpKey, `${otpKey}:exp`, attemptsKey, ...relatedKeys],
        arguments: [provided, String(nowMs), String(maxAttempts), String(ttlSeconds)],
      });
      return String(result) as TOtpVerifyStatus;
    } catch (err) {
      console.error("[otp] Redis unavailable while verifying OTP:", err);
      throw new AppError(
        httpStatus.SERVICE_UNAVAILABLE,
        "Authentication service temporarily unavailable. Please try again shortly.",
      );
    }
  },
};

export const storeOtp = async (opts: {
  otpKey: string;
  attemptsKey: string;
  otp: string;
  ttlSeconds?: number;
  clock?: Clock;
  store?: IOtpStore;
}) => {
  const ttlSeconds = opts.ttlSeconds ?? OTP_EXPIRY_SECONDS;
  const clock = opts.clock ?? systemClock;
  const store = opts.store ?? redisOtpStore;
  const expiresAtMs = clock.nowMs() + ttlSeconds * 1000;

  await store.store({
    otpKey: opts.otpKey,
    attemptsKey: opts.attemptsKey,
    otp: opts.otp,
    ttlSeconds,
    expiresAtMs,
  });
};

/**
 * Atomically verifies and consumes the OTP stored at `otpKey`, counting failed attempts.
 * After OTP_MAX_ATTEMPTS failures the OTP (and `relatedKeys`) are atomically destroyed.
 * Fails closed (503) if Redis is unavailable.
 */
export const verifyOtp = async (opts: {
  otpKey: string;
  provided: string;
  attemptsKey: string;
  relatedKeys?: string[];
  invalidMessage: string;
  clock?: Clock;
  store?: IOtpStore;
}) => {
  const {
    otpKey,
    provided,
    attemptsKey,
    relatedKeys = [],
    invalidMessage,
    clock = systemClock,
    store = redisOtpStore,
  } = opts;

  const status = await store.verifyAndConsume({
    otpKey,
    attemptsKey,
    relatedKeys,
    provided,
    nowMs: clock.nowMs(),
    maxAttempts: OTP_MAX_ATTEMPTS,
    ttlSeconds: OTP_EXPIRY_SECONDS,
  });

  if (status === "OK") {
    return;
  }

  if (status === "LOCKED") {
    throw new AppError(
      httpStatus.TOO_MANY_REQUESTS,
      "Too many incorrect attempts. Please request a new code.",
    );
  }

  throw new AppError(httpStatus.BAD_REQUEST, invalidMessage);
};
