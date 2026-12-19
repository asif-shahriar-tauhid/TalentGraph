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

if (isProduction) {
  const problems: string[] = [];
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
  if (problems.length > 0) {
    throw new Error(`Unsafe production configuration:\n - ${problems.join("\n - ")}`);
  }
} else if (!serviceApiKey) {
  console.warn("[config] SERVICE_API_KEY is not set: /service endpoints will reject all requests.");
}

const frontendUrl = process.env.FRONTEND_URL || "http://localhost:3000";
const primaryFrontendUrl = resolvePrimaryFrontendUrl(frontendUrl);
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
  backend_url: process.env.BACKEND_URL || "http://localhost:5000",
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
  smtp_user: process.env.SMTP_USER,
  smtp_password: process.env.SMTP_PASSWORD,
  email_sender: process.env.EMAIL_SENDER || "TalentGraph <no-reply@talentgraph.com>",
  github_client_id: process.env.GITHUB_CLIENT_ID || "",
  github_client_secret: process.env.GITHUB_CLIENT_SECRET || "",
  github_callback_url: process.env.GITHUB_CALLBACK_URL || "",
  google_client_id: process.env.GOOGLE_CLIENT_ID || "",
  google_client_secret: process.env.GOOGLE_CLIENT_SECRET || "",
  google_callback_url: process.env.GOOGLE_CALLBACK_URL || "",
  mobile_callback_url: process.env.MOBILE_CALLBACK_URL || "talentgraph://auth/callback",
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
  token_encryption_key: tokenEncryptionKey,
};