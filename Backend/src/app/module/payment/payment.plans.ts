import type { PaymentStatus, SubscriptionTier } from "../../../generated/prisma/enums";
import { MONTHLY_SYNC_LIMIT, getMonthlySyncLimit } from "../github/github.helpers";

export type PaymentPlanCode =
  | "CANDIDATE_PREMIUM"
  | "RECRUITER_STARTER"
  | "RECRUITER_GROWTH"
  | "RECRUITER_PAY_PER_JOB";

export type PaymentPlanOwnerRole = "CANDIDATE" | "RECRUITER";

export interface PaymentPlanDefinition {
  planCode: PaymentPlanCode;
  name: string;
  description: string;
  targetTier: SubscriptionTier;
  ownerRole: PaymentPlanOwnerRole;
  amountBdt: number;
  currency: "BDT";
  durationDays: number;
  isOneTimeCredit: boolean;
  jobSlotCredits: number;
  softActiveJobLimit: number | null;
  monthlySyncLimit: number | null;
  allowedClients: Array<"WEB" | "MOBILE">;
}

export const PAYMENT_PLANS: Record<PaymentPlanCode, PaymentPlanDefinition> = {
  CANDIDATE_PREMIUM: {
    planCode: "CANDIDATE_PREMIUM",
    name: "Candidate Premium",
    description:
      "30-day access to expanded monthly quotas: 20 GitHub repository syncs and 6 AI ATS CV generations per month.",
    targetTier: "PREMIUM",
    ownerRole: "CANDIDATE",
    amountBdt: 299,
    currency: "BDT",
    durationDays: 30,
    isOneTimeCredit: false,
    jobSlotCredits: 0,
    softActiveJobLimit: null,
    monthlySyncLimit: getMonthlySyncLimit("PREMIUM"),
    allowedClients: ["WEB", "MOBILE"],
  },
  RECRUITER_STARTER: {
    planCode: "RECRUITER_STARTER",
    name: "Recruiter Starter",
    description:
      "30-day hiring plan with up to 2 concurrent active jobs (soft limit) and AI Quiz Generator (up to 20 questions per assessment).",
    targetTier: "STARTER",
    ownerRole: "RECRUITER",
    amountBdt: 2000,
    currency: "BDT",
    durationDays: 30,
    isOneTimeCredit: false,
    jobSlotCredits: 0,
    softActiveJobLimit: 2,
    monthlySyncLimit: null,
    allowedClients: ["WEB"],
  },
  RECRUITER_GROWTH: {
    planCode: "RECRUITER_GROWTH",
    name: "Recruiter Growth",
    description:
      "30-day hiring plan with expanded active job capacity (soft limit: 10) and AI Quiz Generator (up to 20 questions per assessment).",
    targetTier: "GROWTH",
    ownerRole: "RECRUITER",
    amountBdt: 5000,
    currency: "BDT",
    durationDays: 30,
    isOneTimeCredit: false,
    jobSlotCredits: 0,
    softActiveJobLimit: 10,
    monthlySyncLimit: null,
    allowedClients: ["WEB"],
  },
  RECRUITER_PAY_PER_JOB: {
    planCode: "RECRUITER_PAY_PER_JOB",
    name: "Pay Per Job Campaign",
    description:
      "One-time 60-day campaign credit for a single job opening with AI Quiz Generator (up to 20 questions per assessment).",
    targetTier: "PAY_PER_JOB",
    ownerRole: "RECRUITER",
    amountBdt: 2500,
    currency: "BDT",
    durationDays: 60,
    isOneTimeCredit: true,
    jobSlotCredits: 1,
    softActiveJobLimit: 1,
    monthlySyncLimit: null,
    allowedClients: ["WEB"],
  },
};

export const PAYMENT_PLAN_CODES = Object.keys(PAYMENT_PLANS) as PaymentPlanCode[];

export const CHECKOUT_SESSION_TTL_MS = 30 * 60 * 1000;
export const UNPAID_DRAFT_STALE_MS = 5 * 60 * 1000;

export { MONTHLY_SYNC_LIMIT, getMonthlySyncLimit };

export const getSoftActiveJobLimit = (tier: SubscriptionTier | null | undefined): number | null => {
  switch (tier) {
    case "STARTER":
      return PAYMENT_PLANS.RECRUITER_STARTER.softActiveJobLimit;
    case "GROWTH":
      return PAYMENT_PLANS.RECRUITER_GROWTH.softActiveJobLimit;
    case "PAY_PER_JOB":
      return PAYMENT_PLANS.RECRUITER_PAY_PER_JOB.softActiveJobLimit;
    default:
      return null;
  }
};

export const isMonthlyTier = (tier: SubscriptionTier): boolean =>
  tier === "PREMIUM" || tier === "PRO" || tier === "TEAM" || tier === "STARTER" || tier === "GROWTH";

const DECIMAL_RE = /^\d+(?:\.\d{1,2})?$/;

/** Converts a non-negative decimal money value (max 2 decimals) to exact BigInt minor units (paisa). */
export const moneyInMinorUnits = (
  value: string | number | { toString(): string },
): bigint => {
  const raw = typeof value === "string" ? value.trim() : value.toString().trim();
  if (!DECIMAL_RE.test(raw)) {
    throw new Error(`Invalid money amount: ${raw}`);
  }
  const [whole, fraction = ""] = raw.split(".");
  return BigInt(whole!) * 100n + BigInt(fraction.padEnd(2, "0"));
};

export const amountsMatch = (
  a: string | number | { toString(): string },
  b: string | number | { toString(): string },
): boolean => {
  try {
    return moneyInMinorUnits(a) === moneyInMinorUnits(b);
  } catch {
    return false;
  }
};

export const formatMoney = (value: string | number | { toString(): string }): string => {
  const minor = moneyInMinorUnits(value);
  const whole = minor / 100n;
  const fraction = (minor % 100n).toString().padStart(2, "0");
  return `${whole}.${fraction}`;
};

export const mapProviderStatus = (raw?: string | null): PaymentStatus => {
  switch ((raw ?? "").trim().toLowerCase()) {
    case "completed":
      return "COMPLETED";
    case "failed":
      return "FAILED";
    case "cancelled":
    case "canceled":
      return "CANCELLED";
    case "refunded":
      return "REFUNDED";
    default:
      return "PENDING";
  }
};

/** Monotonic state guard: never downgrades REFUNDED or COMPLETED (except COMPLETED -> REFUNDED). */
export const nextPaymentStatus = (
  current: PaymentStatus,
  incoming: PaymentStatus,
): PaymentStatus => {
  if (current === "REFUNDED") return "REFUNDED";
  if (current === "COMPLETED") return incoming === "REFUNDED" ? "REFUNDED" : "COMPLETED";
  return incoming;
};

export const buildAllowedOriginSet = (frontendUrl: string, nodeEnv: string): Set<string> => {
  const origins = new Set<string>();
  const candidates = [
    ...frontendUrl.split(",").map((url) => url.trim()),
    ...(nodeEnv !== "production" ? ["http://localhost:3000", "http://127.0.0.1:3000"] : []),
  ];

  for (const raw of candidates) {
    if (!raw) continue;
    try {
      const parsed = new URL(raw);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        origins.add(parsed.origin);
      }
    } catch {
      // Ignore malformed configured origin entries.
    }
  }
  return origins;
};

/** Strict exact-origin allow-list check (no wildcard suffixes or substring matching). */
export const isAllowedFrontendOrigin = (
  candidate: string | undefined | null,
  allowedOrigins: Set<string>,
): string | null => {
  const trimmed = (candidate ?? "").trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return allowedOrigins.has(parsed.origin) ? parsed.origin : null;
  } catch {
    return null;
  }
};

const REDACTED_KEYS = new Set([
  "bkashappkey",
  "bkashappsecret",
  "bkashusername",
  "bkashpassword",
  "app_key",
  "app_secret",
  "username",
  "password",
  "secret",
  "authorization",
  "id_token",
  "refresh_token",
  "checkouturl",
  "bkashurl",
  "token",
]);

const redactValue = (value: unknown, depth = 0): unknown => {
  if (depth > 4 || value === null || value === undefined) return value;
  if (typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map((item) => redactValue(item, depth + 1));

  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (REDACTED_KEYS.has(key.toLowerCase())) {
      out[key] = "[REDACTED]";
    } else {
      out[key] = redactValue(val, depth + 1);
    }
  }
  return out;
};

export const sanitiseGatewayPayload = (raw: unknown): Record<string, unknown> => {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  return redactValue(raw) as Record<string, unknown>;
};

export const ALLOWED_CALLBACK_HINTS = new Set(["success", "cancel", "failure"]);

export const normalizeCallbackHint = (raw: unknown): "success" | "cancel" | "failure" => {
  const normalized = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (ALLOWED_CALLBACK_HINTS.has(normalized)) {
    return normalized as "success" | "cancel" | "failure";
  }
  return "success";
};
