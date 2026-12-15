import crypto from "crypto";
import httpStatus from "http-status";
import { AppError } from "../utils/AppError";
import { redisClient } from "./redis";

export const OTP_EXPIRY_SECONDS = 5 * 60;
export const OTP_MAX_ATTEMPTS = 5;

/** 6-digit OTP, uniform over 000000-999999 range that never starts with 0. */
export const generateOtp = (): string => crypto.randomInt(100000, 1000000).toString();

const safeEqual = (a: string, b: string) => {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
};

/**
 * Checks `provided` against the OTP stored at `otpKey`, counting failed attempts.
 * After OTP_MAX_ATTEMPTS failures the OTP (and `relatedKeys`) are destroyed.
 */
export const verifyOtp = async (opts: {
  otpKey: string;
  provided: string;
  attemptsKey: string;
  relatedKeys?: string[];
  invalidMessage: string;
}) => {
  const { otpKey, provided, attemptsKey, relatedKeys = [], invalidMessage } = opts;
  const stored = await redisClient.get(otpKey);

  if (!stored) {
    throw new AppError(httpStatus.BAD_REQUEST, invalidMessage);
  }

  if (!safeEqual(stored, provided)) {
    const attempts = await redisClient.incr(attemptsKey);
    if (attempts === 1) {
      await redisClient.expire(attemptsKey, OTP_EXPIRY_SECONDS);
    }
    if (attempts >= OTP_MAX_ATTEMPTS) {
      await redisClient.del([otpKey, attemptsKey, ...relatedKeys]);
      throw new AppError(
        httpStatus.TOO_MANY_REQUESTS,
        "Too many incorrect attempts. Please request a new code.",
      );
    }
    throw new AppError(httpStatus.BAD_REQUEST, invalidMessage);
  }

  await redisClient.del(attemptsKey);
};
