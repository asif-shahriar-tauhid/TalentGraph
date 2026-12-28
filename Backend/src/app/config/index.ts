import crypto from "node:crypto";
import path from "path";
import dotenv from "dotenv";
import { z } from "zod";

dotenv.config({ path: path.join(process.cwd(), ".env") });

const DEV_ADMIN_PASSWORD = "AdminPassword@123";
const PLACEHOLDER = /your_|change_me|changeme|example/i;
const HEX_64 = /^[0-9a-fA-F]{64}$/;

export const resolvePrimaryFrontendUrl = (rawFrontendUrl?: string): string => {
  const first = (rawFrontendUrl ?? "")
    .split(",")
    .map((url) => url.trim().replace(/\/+$/, ""))
    .find(Boolean);
  return first || "http://localhost:3000";
};

const parseUrlOrigin = (raw?: string): string | null => {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed.origin;
  } catch {
    return null;
  }
};

export interface GoogleCallbackValidationResult {
  error: string | null;
  warning: string | null;
}

export const validateProductionGoogleCallbackUrl = (opts: {
  googleCallbackUrl: string;
  primaryFrontendUrl: string;
  explicitBackendUrl?: string;
}): GoogleCallbackValidationResult => {
  const callbackUrl = opts.googleCallbackUrl.trim();
  if (!callbackUrl) {
    return { error: null, warning: null };
  }

  let parsedCallback: URL;
  try {
    parsedCallback = new URL(callbackUrl);
  } catch {
    return {
      error: `GOOGLE_CALLBACK_URL must be a valid URL (expected ${opts.primaryFrontendUrl}/api/v1/auth/google/callback)`,
      warning: null,
    };
  }

  if (parsedCallback.protocol !== "http:" && parsedCallback.protocol !== "https:") {
    return {
      error: `GOOGLE_CALLBACK_URL must use http(s) protocol (expected ${opts.primaryFrontendUrl}/api/v1/auth/google/callback)`,
      warning: null,
    };
  }

  const normalizedPath = parsedCallback.pathname.replace(/\/+$/, "");
  if (normalizedPath !== "/api/v1/auth/google/callback") {
    return {
      error: `GOOGLE_CALLBACK_URL path must be /api/v1/auth/google/callback (got ${parsedCallback.pathname || "/"})`,
      warning: null,
    };
  }

  const frontendOrigin = parseUrlOrigin(opts.primaryFrontendUrl);
  const backendOrigin = parseUrlOrigin(opts.explicitBackendUrl);

  if (frontendOrigin && parsedCallback.origin === frontendOrigin) {
    return { error: null, warning: null };
  }

  if (backendOrigin && parsedCallback.origin === backendOrigin) {
    return {
      error: null,
      warning:
        `[config] GOOGLE_CALLBACK_URL (${parsedCallback.origin}) matches BACKEND_URL instead of FRONTEND_URL (${frontendOrigin ?? opts.primaryFrontendUrl}). ` +
        `Behind Vercel's /api/v1/* rewrite, set GOOGLE_CALLBACK_URL to ${opts.primaryFrontendUrl}/api/v1/auth/google/callback so OAuth state and auth cookies land on the frontend origin.`,
    };
  }

  const allowedTargets = [
    frontendOrigin ? `${frontendOrigin}/api/v1/auth/google/callback (FRONTEND_URL)` : null,
    backendOrigin ? `${backendOrigin}/api/v1/auth/google/callback (BACKEND_URL)` : null,
  ].filter(Boolean);

  return {
    error:
      `GOOGLE_CALLBACK_URL origin (${parsedCallback.origin}) must match primary FRONTEND_URL` +
      (backendOrigin ? " or BACKEND_URL" : "") +
      (allowedTargets.length > 0 ? `. Expected ${allowedTargets.join(" or ")}` : ""),
    warning: null,
  };
};

export const DEFAULT_GEMINI_CHAT_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
] as const;

const parseChatbotEnabled = (raw?: string): boolean => {
  const normalized = (raw ?? "").trim().toLowerCase();
  return normalized !== "false" && normalized !== "0" && normalized !== "no";
};

const parseCsvList = (raw: string | undefined, fallback: readonly string[]): string[] => {
  const entries = (raw ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
  return entries.length > 0 ? entries : [...fallback];
};

export const parseDurationToMs = (raw: string | undefined, fallbackMs: number): number => {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return fallbackMs;
  if (/^\d+$/.test(trimmed)) return Number(trimmed) * 1000;
  const match = trimmed.match(/^(\d+)\s*(ms|s|m|h|d)$/i);
  if (!match) return fallbackMs;
  const value = Number(match[1]);
  const unit = match[2]!.toLowerCase();
  const multipliers: Record<string, number> = {
    ms: 1,
    s: 1000,
    m: 60 * 1000,
    h: 60 * 60 * 1000,
    d: 24 * 60 * 60 * 1000,
  };
  return value * (multipliers[unit] ?? 1000);
};

const parsePositiveInt = (raw: string | undefined, fallback: number): number => {
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 1) return fallback;
  return Math.floor(num);
};

const envSchema = z.object({
  NODE_ENV: z.string().default("development"),
  PORT: z.coerce.number().default(5000),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  JWT_ACCESS_SECRET: z.string().min(16, "JWT_ACCESS_SECRET must be at least 16 chars"),
  JWT_REFRESH_SECRET: z.string().min(16, "JWT_REFRESH_SECRET must be at least 16 chars"),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
  throw new Error(`Invalid environment configuration:\n - ${issues.join("\n - ")}`);
}

const env = parsed.data;
const isProduction = env.NODE_ENV === "production";

// No hardcoded fallback: when unset, checkServiceAuth rejects every request.
const serviceApiKey = process.env.SERVICE_API_KEY || "";
const systemAdminPassword = process.env.SYSTEM_ADMIN_PASSWORD || DEV_ADMIN_PASSWORD;
const tokenEncryptionKey = (process.env.TOKEN_ENCRYPTION_KEY || "").trim();
const frontendUrl = process.env.FRONTEND_URL || "http://localhost:3000";
const primaryFrontendUrl = resolvePrimaryFrontendUrl(frontendUrl);
const rawBackendUrl = (process.env.BACKEND_URL || "").trim();
const backendUrl = rawBackendUrl || "http://localhost:5000";
const googleClientId = (process.env.GOOGLE_CLIENT_ID || "").trim();
const googleClientSecret = (process.env.GOOGLE_CLIENT_SECRET || "").trim();
const googleCallbackUrl = (process.env.GOOGLE_CALLBACK_URL || "").trim();
const bkashBaseUrl = (process.env.BKASH_BASE_URL || "").trim().replace(/\/+$/, "");
const bkashUsername = (process.env.BKASH_USERNAME || "").trim();
const bkashPassword = (process.env.BKASH_PASSWORD || "").trim();
const bkashAppKey = (process.env.BKASH_APP_KEY || "").trim();
const bkashAppSecret = (process.env.BKASH_APP_SECRET || "").trim();
const bkashCallbackUrl =
  (process.env.BKASH_CALLBACK_URL || "").trim() ||
  `${backendUrl.replace(/\/+$/, "")}/api/v1/payments/bkash/callback`;
const mobilePaymentCallbackUrl =
  (process.env.MOBILE_PAYMENT_CALLBACK_URL || "").trim() ||
  "talentgraph://payment/callback";
const vapidPublicKey = (process.env.VAPID_PUBLIC_KEY || "").trim();
const vapidPrivateKey = (process.env.VAPID_PRIVATE_KEY || "").trim();
const vapidSubject =
  (process.env.VAPID_SUBJECT || "").trim() || "mailto:admin@talentgraph.app";
const firebaseServiceAccountJson = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || "").trim();
const firebaseProjectId = (process.env.FIREBASE_PROJECT_ID || "").trim();
const firebaseClientEmail = (process.env.FIREBASE_CLIENT_EMAIL || "").trim();
const firebasePrivateKey = (process.env.FIREBASE_PRIVATE_KEY || "")
  .trim()
  .replace(/\\n/g, "\n");

const smtpUser = process.env.SMTP_USER;
const smtpPassword = process.env.SMTP_PASSWORD;
const emailFrom = (
  process.env.EMAIL_FROM ||
  process.env.EMAIL_SENDER ||
  (smtpUser ? `TalentGraph <${smtpUser}>` : "TalentGraph <no-reply@talentgraph.app>")
).trim();
const emailSupportAddress =
  (process.env.EMAIL_SUPPORT_ADDRESS || "").trim() || "support@talentgraph.app";
const emailNotificationsEnabled = parseChatbotEnabled(
  process.env.EMAIL_NOTIFICATIONS_ENABLED,
);
const jobDigestWorkerEnabled =
  (process.env.JOB_DIGEST_WORKER_ENABLED ?? "").trim().toLowerCase() === "true";
const jobDigestIntervalDays = parsePositiveInt(process.env.JOB_DIGEST_INTERVAL_DAYS, 7);
const subscriptionExpiryReminderDays = parsePositiveInt(
  process.env.SUBSCRIPTION_EXPIRY_REMINDER_DAYS,
  3,
);
const rawEmailUnsubscribeSecret = (process.env.EMAIL_UNSUBSCRIBE_SECRET || "").trim();
const hasValidEmailUnsubscribeSecret =
  Boolean(rawEmailUnsubscribeSecret) && !PLACEHOLDER.test(rawEmailUnsubscribeSecret);
const emailUnsubscribeSecret = hasValidEmailUnsubscribeSecret
  ? rawEmailUnsubscribeSecret
  : isProduction
    ? ""
    : crypto
        .createHmac("sha256", env.JWT_REFRESH_SECRET)
        .update("talentgraph:email-unsubscribe:dev")
        .digest("hex");

if (isProduction && jobDigestWorkerEnabled && !emailUnsubscribeSecret) {
  console.warn(
    "[config] EMAIL_UNSUBSCRIBE_SECRET is not set in production; job-recommendation digest emails will be disabled.",
  );
}

if (isProduction) {
  const problems: string[] = [];
  const warnings: string[] = [];
  if (!serviceApiKey || serviceApiKey.length < 24 || PLACEHOLDER.test(serviceApiKey)) {
    problems.push("SERVICE_API_KEY must be set to a strong value (>= 24 chars)");
  }
  if (!process.env.SYSTEM_ADMIN_PASSWORD || systemAdminPassword === DEV_ADMIN_PASSWORD) {
    problems.push("SYSTEM_ADMIN_PASSWORD must be set and must not be the default");
  }
  if (PLACEHOLDER.test(env.JWT_ACCESS_SECRET) || PLACEHOLDER.test(env.JWT_REFRESH_SECRET)) {
    problems.push("JWT secrets must not be placeholder values");
  }
  if (env.JWT_ACCESS_SECRET === env.JWT_REFRESH_SECRET) {
    problems.push("JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must differ");
  }
  if (!tokenEncryptionKey || !HEX_64.test(tokenEncryptionKey)) {
    problems.push("TOKEN_ENCRYPTION_KEY must be a 64-character hex string (32 bytes) in production");
  }
  if (googleClientId && PLACEHOLDER.test(googleClientId)) {
    problems.push("GOOGLE_CLIENT_ID must not be a placeholder value");
  }
  if (googleClientSecret && PLACEHOLDER.test(googleClientSecret)) {
    problems.push("GOOGLE_CLIENT_SECRET must not be a placeholder value");
  }
  const bkashEntries: Array<[string, string]> = [
    ["BKASH_BASE_URL", bkashBaseUrl],
    ["BKASH_USERNAME", bkashUsername],
    ["BKASH_PASSWORD", bkashPassword],
    ["BKASH_APP_KEY", bkashAppKey],
    ["BKASH_APP_SECRET", bkashAppSecret],
  ];
  for (const [key, value] of bkashEntries) {
    if (value && PLACEHOLDER.test(value)) {
      problems.push(`${key} must not be a placeholder value`);
    }
  }
  const googleCallbackCheck = validateProductionGoogleCallbackUrl({
    googleCallbackUrl,
    primaryFrontendUrl,
    explicitBackendUrl: rawBackendUrl,
  });
  if (googleCallbackCheck.error) {
    problems.push(googleCallbackCheck.error);
  } else if (googleCallbackCheck.warning) {
    warnings.push(googleCallbackCheck.warning);
  }
  if (problems.length > 0) {
    throw new Error(`Unsafe production configuration:\n - ${problems.join("\n - ")}`);
  }
  for (const warning of warnings) {
    console.warn(warning);
  }
} else if (!serviceApiKey) {
  console.warn("[config] SERVICE_API_KEY is not set: /service endpoints will reject all requests.");
}

const jwtAccessExpiresIn = process.env.JWT_ACCESS_EXPIRES_IN || "15m";
const jwtRefreshExpiresIn = process.env.JWT_REFRESH_EXPIRES_IN || "7d";
const jwtAccessMaxAgeMs = parseDurationToMs(jwtAccessExpiresIn, 15 * 60 * 1000);
const jwtRefreshMaxAgeMs = parseDurationToMs(jwtRefreshExpiresIn, 7 * 24 * 60 * 60 * 1000);

export default {
  node_env: env.NODE_ENV,
  port: env.PORT,
  database_url: env.DATABASE_URL,
  // Number of reverse-proxy hops in front of the app (needed for correct req.ip / rate limits).
  trust_proxy: Number(process.env.TRUST_PROXY) || 0,
  frontend_url: frontendUrl,
  primary_frontend_url: primaryFrontendUrl,
  backend_url: backendUrl,
  bcrypt_salt_rounds: Number(process.env.BCRYPT_SALT_ROUNDS) || 10,
  jwt_access_secret: env.JWT_ACCESS_SECRET,
  jwt_refresh_secret: env.JWT_REFRESH_SECRET,
  jwt_access_expires_in: jwtAccessExpiresIn,
  jwt_refresh_expires_in: jwtRefreshExpiresIn,
  jwt_access_max_age_ms: jwtAccessMaxAgeMs,
  jwt_refresh_max_age_ms: jwtRefreshMaxAgeMs,
  system_admin_name: process.env.SYSTEM_ADMIN_NAME || "System Admin",
  system_admin_email: process.env.SYSTEM_ADMIN_EMAIL || "admin@talentgraph.com",
  system_admin_password: systemAdminPassword,
  redis_url: process.env.REDIS_URL,
  redis_user: process.env.REDIS_USER,
  redis_password: process.env.REDIS_PASSWORD,
  redis_host: process.env.REDIS_HOST || "localhost",
  redis_port: Number(process.env.REDIS_PORT) || 6379,
  smtp_user: smtpUser,
  smtp_password: smtpPassword,
  email_from: emailFrom,
  email_sender: emailFrom,
  email_support_address: emailSupportAddress,
  email_unsubscribe_secret: emailUnsubscribeSecret,
  email_notifications_enabled: emailNotificationsEnabled,
  job_digest_worker_enabled: jobDigestWorkerEnabled,
  job_digest_interval_days: jobDigestIntervalDays,
  subscription_expiry_reminder_days: subscriptionExpiryReminderDays,
  github_client_id: process.env.GITHUB_CLIENT_ID || "",
  github_client_secret: process.env.GITHUB_CLIENT_SECRET || "",
  github_callback_url: process.env.GITHUB_CALLBACK_URL || "",
  google_client_id: googleClientId,
  google_client_secret: googleClientSecret,
  google_callback_url: googleCallbackUrl,
  mobile_callback_url: process.env.MOBILE_CALLBACK_URL || "talentgraph://auth/callback",
  mobile_payment_callback_url: mobilePaymentCallbackUrl,
  bkash_base_url: bkashBaseUrl,
  bkash_username: bkashUsername,
  bkash_password: bkashPassword,
  bkash_app_key: bkashAppKey,
  bkash_app_secret: bkashAppSecret,
  bkash_callback_url: bkashCallbackUrl,
  cloudinary_cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  cloudinary_api_key: process.env.CLOUDINARY_API_KEY,
  cloudinary_api_secret: process.env.CLOUDINARY_API_SECRET,
  service_api_key: serviceApiKey,
  gemini_api_key: process.env.GEMINI_API_KEY || "",
  gemini_api_key_fallback: process.env.GEMINI_API_KEY_1 || "",
  gemini_model: process.env.GEMINI_MODEL || "gemini-4-hydrogen",
  groq_api_key: process.env.GROQ_API_KEY || "",
  groq_api_key_fallback: process.env.GROQ_API_KEY_1 || "",
  groq_model: process.env.GROQ_MODEL || "openai/gpt-oss-120b",
  openrouter_api_key: process.env.OPENROUTER_API_KEY || "",
  openrouter_api_key_fallback: process.env.OPENROUTER_API_KEY_1 || "",
  openrouter_model:
    process.env.OPENROUTER_MODEL || "meta-llama/llama-3.3-70b-instruct:free",
  chatbot_enabled: parseChatbotEnabled(process.env.CHATBOT_ENABLED),
  gemini_chat_models: parseCsvList(process.env.GEMINI_CHAT_MODELS, DEFAULT_GEMINI_CHAT_MODELS),
  token_encryption_key: tokenEncryptionKey,
  vapid_public_key: vapidPublicKey,
  vapid_private_key: vapidPrivateKey,
  vapid_subject: vapidSubject,
  firebase_service_account_json: firebaseServiceAccountJson,
  firebase_project_id: firebaseProjectId,
  firebase_client_email: firebaseClientEmail,
  firebase_private_key: firebasePrivateKey,
};