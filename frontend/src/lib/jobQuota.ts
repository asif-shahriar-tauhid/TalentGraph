import { getApiErrorMessage } from "@/hooks/hookUtils";
import type { PaymentEntitlements } from "@/types";

export const RECRUITER_BILLING_PATH = "/recruiter/billing";

const QUOTA_ERROR_CODES = new Set([
  "JOB_QUOTA_EXCEEDED",
  "QUOTA_EXCEEDED",
  "JOB_POSTING_QUOTA_EXCEEDED",
  "PLAN_LIMIT_REACHED",
  "INSUFFICIENT_JOB_CREDITS",
]);

const QUOTA_MESSAGE_PATTERN =
  /job posting quota|quota exhausted|quota (?:has been )?(?:reached|exceeded)|0 pay per job credits|concurrent active jobs|job slot(?:s)? (?:exhausted|limit|reached)|active job limit/i;

const PAYMENT_LIMIT_MESSAGE_PATTERN = /quota|credit|limit|upgrade|plan/i;

const DEFAULT_QUOTA_ERROR_MESSAGE =
  "Your current plan's active job posting quota has been reached. Upgrade your plan or purchase a job credit in Billing & Plans, or archive an existing active role.";

interface ApiErrorLike {
  status?: number;
  statusCode?: number;
  code?: string;
  errorCode?: string;
  message?: string;
  data?: {
    statusCode?: number;
    code?: string;
    errorCode?: string;
    message?: string;
  };
  response?: {
    status?: number;
    data?: {
      statusCode?: number;
      code?: string;
      errorCode?: string;
      message?: string;
    };
  };
}

export interface CompanyQuotaState {
  isExhausted: boolean;
  tier: string | null;
  activeJobsCount: number;
  softLimit: number | null;
  payPerJobCreditsRemaining: number;
  summaryMessage: string | null;
}

function getErrorStatus(error: unknown): number | undefined {
  if (!error || typeof error !== "object") return undefined;
  const err = error as ApiErrorLike;
  return (
    err.response?.status ??
    err.response?.data?.statusCode ??
    err.status ??
    err.statusCode ??
    err.data?.statusCode
  );
}

function getErrorCode(error: unknown): string | undefined {
  if (!error || typeof error !== "object") return undefined;
  const err = error as ApiErrorLike;
  const raw =
    err.response?.data?.errorCode ??
    err.response?.data?.code ??
    err.data?.errorCode ??
    err.data?.code ??
    err.errorCode ??
    err.code;
  return typeof raw === "string" ? raw.trim().toUpperCase() : undefined;
}

function extractRawErrorMessage(error: unknown): string {
  if (!error || typeof error !== "object") return "";
  const err = error as ApiErrorLike;
  return (
    err.response?.data?.message ||
    getApiErrorMessage(error, "")
  ).trim();
}

export function isJobQuotaExceededError(error: unknown): boolean {
  const code = getErrorCode(error);
  if (code && QUOTA_ERROR_CODES.has(code)) {
    return true;
  }

  const message = extractRawErrorMessage(error);
  if (message && QUOTA_MESSAGE_PATTERN.test(message)) {
    return true;
  }

  const status = getErrorStatus(error);
  if (
    (status === 402 || status === 429) &&
    message &&
    PAYMENT_LIMIT_MESSAGE_PATTERN.test(message)
  ) {
    return true;
  }

  return false;
}

export function formatJobQuotaErrorMessage(error: unknown): string {
  const message = extractRawErrorMessage(error);
  return message || DEFAULT_QUOTA_ERROR_MESSAGE;
}

export function getCompanyQuotaState(
  entitlements?: PaymentEntitlements | null,
): CompanyQuotaState {
  if (!entitlements || entitlements.ownerType !== "COMPANY") {
    return {
      isExhausted: false,
      tier: null,
      activeJobsCount: 0,
      softLimit: null,
      payPerJobCreditsRemaining: 0,
      summaryMessage: null,
    };
  }

  const { tier, jobSlots } = entitlements;
  const { activeJobsCount, softLimit, payPerJobCreditsRemaining } = jobSlots;

  if (tier === "PAY_PER_JOB" && payPerJobCreditsRemaining <= 0) {
    return {
      isExhausted: true,
      tier,
      activeJobsCount,
      softLimit,
      payPerJobCreditsRemaining,
      summaryMessage:
        "You have 0 Pay Per Job credits remaining. Purchase a job credit or upgrade your plan in Billing & Plans before publishing.",
    };
  }

  if (
    typeof softLimit === "number" &&
    softLimit > 0 &&
    activeJobsCount >= softLimit &&
    payPerJobCreditsRemaining <= 0
  ) {
    return {
      isExhausted: true,
      tier,
      activeJobsCount,
      softLimit,
      payPerJobCreditsRemaining,
      summaryMessage: `You are using ${activeJobsCount} of ${softLimit} active job slots on your ${tier} plan. Archive an active role or upgrade in Billing & Plans to publish another opening.`,
    };
  }

  return {
    isExhausted: false,
    tier,
    activeJobsCount,
    softLimit,
    payPerJobCreditsRemaining,
    summaryMessage: null,
  };
}
