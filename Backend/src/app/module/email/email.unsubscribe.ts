import crypto from "node:crypto";
import config from "../../config";

export const JOB_DIGEST_UNSUBSCRIBE_SCOPE = "job_digest" as const;

export interface UnsubscribeTokenPayload {
  userId: string;
  scope: typeof JOB_DIGEST_UNSUBSCRIBE_SCOPE;
  iat: number;
}

export type VerifyUnsubscribeTokenResult =
  | { valid: true; userId: string; iat: number }
  | { valid: false; reason: string };

export const resolveUnsubscribeSecret = (explicitSecret?: string): string => {
  if (explicitSecret !== undefined) {
    return explicitSecret.trim();
  }
  if (process.env.EMAIL_UNSUBSCRIBE_SECRET !== undefined) {
    const fromEnv = process.env.EMAIL_UNSUBSCRIBE_SECRET.trim();
    if (fromEnv) return fromEnv;
    return config.node_env === "production" ? "" : config.email_unsubscribe_secret;
  }
  return config.email_unsubscribe_secret;
};

const computeSignature = (payloadB64: string, secret: string): Buffer =>
  crypto.createHmac("sha256", secret).update(payloadB64).digest();

export const signJobDigestUnsubscribeToken = (
  userId: string,
  opts?: { secret?: string; nowMs?: number },
): string => {
  const cleanUserId = userId.trim();
  if (!cleanUserId) {
    throw new Error("Cannot sign unsubscribe token without a valid userId.");
  }

  const secret = resolveUnsubscribeSecret(opts?.secret);
  if (!secret) {
    throw new Error("EMAIL_UNSUBSCRIBE_SECRET is required to sign unsubscribe tokens.");
  }

  const payload: UnsubscribeTokenPayload = {
    userId: cleanUserId,
    scope: JOB_DIGEST_UNSUBSCRIBE_SCOPE,
    iat: Math.floor((opts?.nowMs ?? Date.now()) / 1000),
  };

  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sigB64 = computeSignature(payloadB64, secret).toString("base64url");
  return `${payloadB64}.${sigB64}`;
};

export const verifyJobDigestUnsubscribeToken = (
  token: string,
  opts?: { secret?: string },
): VerifyUnsubscribeTokenResult => {
  const secret = resolveUnsubscribeSecret(opts?.secret);
  if (!secret) {
    return { valid: false, reason: "missing_secret" };
  }

  if (typeof token !== "string" || token.trim().length === 0) {
    return { valid: false, reason: "missing_token" };
  }

  const parts = token.trim().split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { valid: false, reason: "malformed_token" };
  }

  const [payloadB64, sigB64] = parts;
  if (!/^[A-Za-z0-9_-]+$/.test(payloadB64) || !/^[A-Za-z0-9_-]+$/.test(sigB64)) {
    return { valid: false, reason: "malformed_token" };
  }

  const expectedSig = computeSignature(payloadB64, secret);
  let actualSig: Buffer;
  try {
    actualSig = Buffer.from(sigB64, "base64url");
  } catch {
    return { valid: false, reason: "invalid_signature" };
  }

  if (
    expectedSig.length !== actualSig.length ||
    !crypto.timingSafeEqual(expectedSig, actualSig)
  ) {
    return { valid: false, reason: "invalid_signature" };
  }

  let parsed: unknown;
  try {
    const json = Buffer.from(payloadB64, "base64url").toString("utf8");
    parsed = JSON.parse(json);
  } catch {
    return { valid: false, reason: "invalid_payload" };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { valid: false, reason: "invalid_payload" };
  }

  const record = parsed as Record<string, unknown>;
  if (record.scope !== JOB_DIGEST_UNSUBSCRIBE_SCOPE) {
    return { valid: false, reason: "invalid_scope" };
  }

  if (typeof record.userId !== "string" || record.userId.trim().length === 0) {
    return { valid: false, reason: "invalid_user" };
  }

  if (typeof record.iat !== "number" || !Number.isFinite(record.iat)) {
    return { valid: false, reason: "invalid_iat" };
  }

  return {
    valid: true,
    userId: record.userId.trim(),
    iat: record.iat,
  };
};
