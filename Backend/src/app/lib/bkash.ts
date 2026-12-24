import httpStatus from "http-status";
import config from "../config";
import { AppError } from "../utils/AppError";
import { redisClient } from "./redis";

export const BKASH_GRANT_TOKEN_REDIS_KEY = "bkash:grant-token";

const BKASH_REQUEST_TIMEOUT_MS = 15_000;
const BKASH_EXECUTE_TIMEOUT_MS = 30_000;

export interface ICreateBkashPaymentInput {
  amount: number;
  merchantInvoiceNumber: string;
  payerReference: string;
  callbackURL: string;
}

export interface ICreateBkashPaymentResult {
  paymentID: string;
  bkashURL: string;
}

export interface IBkashPaymentStatusResult {
  paymentID: string;
  trxID: string;
  transactionStatus: string;
  amount: string;
  currency: string;
  customerMsisdn: string | null;
  paymentExecuteTime: string | null;
  merchantInvoiceNumber: string | null;
  statusCode: string | null;
  statusMessage: string | null;
}

interface IBkashTokenResponse {
  id_token?: string;
  expires_in?: number | string;
  statusCode?: string;
  statusMessage?: string;
}

interface IBkashCreateResponse {
  paymentID?: string;
  bkashURL?: string;
  statusCode?: string;
  statusMessage?: string;
}

interface IBkashStatusResponse {
  paymentID?: string;
  trxID?: string;
  transactionStatus?: string;
  amount?: string | number;
  currency?: string;
  customerMsisdn?: string;
  payerAccount?: string;
  paymentExecuteTime?: string;
  merchantInvoiceNumber?: string;
  statusCode?: string;
  statusMessage?: string;
}

export const assertBkashConfig = (): void => {
  const missing: string[] = [];
  if (!config.bkash_base_url) missing.push("BKASH_BASE_URL");
  if (!config.bkash_app_key) missing.push("BKASH_APP_KEY");
  if (!config.bkash_app_secret) missing.push("BKASH_APP_SECRET");
  if (!config.bkash_username) missing.push("BKASH_USERNAME");
  if (!config.bkash_password) missing.push("BKASH_PASSWORD");

  if (missing.length > 0) {
    throw new AppError(
      httpStatus.INTERNAL_SERVER_ERROR,
      `bKash is not configured: missing ${missing.join(", ")}.`,
    );
  }
};

const clearCachedGrantToken = async (): Promise<void> => {
  try {
    await redisClient.del(BKASH_GRANT_TOKEN_REDIS_KEY);
  } catch (err) {
    console.warn("[bkash] Failed to clear cached grant token from Redis:", err);
  }
};

const normalizeStatusResponse = (
  data: IBkashStatusResponse,
  fallbackPaymentId: string,
): IBkashPaymentStatusResult => ({
  paymentID: data.paymentID || fallbackPaymentId,
  trxID: data.trxID || "",
  transactionStatus: data.transactionStatus || "",
  amount: data.amount !== undefined && data.amount !== null ? String(data.amount) : "",
  currency: data.currency || "",
  customerMsisdn: data.customerMsisdn || data.payerAccount || null,
  paymentExecuteTime: data.paymentExecuteTime || null,
  merchantInvoiceNumber: data.merchantInvoiceNumber || null,
  statusCode: data.statusCode || null,
  statusMessage: data.statusMessage || null,
});

export const getBkashGrantToken = async (): Promise<string> => {
  assertBkashConfig();

  try {
    const cached = await redisClient.get(BKASH_GRANT_TOKEN_REDIS_KEY);
    if (cached) return cached;
  } catch (err) {
    console.warn("[bkash] Redis unavailable while reading cached grant token:", err);
  }

  const response = await fetch(`${config.bkash_base_url}/tokenized/checkout/token/grant`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      username: config.bkash_username,
      password: config.bkash_password,
    },
    body: JSON.stringify({
      app_key: config.bkash_app_key,
      app_secret: config.bkash_app_secret,
    }),
    signal: AbortSignal.timeout(BKASH_REQUEST_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new AppError(
      httpStatus.BAD_GATEWAY,
      `Failed to obtain bKash grant token (HTTP ${response.status}).`,
    );
  }

  const data = (await response.json()) as IBkashTokenResponse;
  if (!data.id_token || (data.statusCode && data.statusCode !== "0000")) {
    throw new AppError(
      httpStatus.BAD_GATEWAY,
      data.statusMessage || "bKash grant token response did not include id_token.",
    );
  }

  const ttlSeconds = Math.max(60, Math.min(3500, (Number(data.expires_in) || 3600) - 120));
  try {
    await redisClient.set(BKASH_GRANT_TOKEN_REDIS_KEY, data.id_token, { EX: ttlSeconds });
  } catch (err) {
    console.warn("[bkash] Redis unavailable while caching grant token:", err);
  }

  return data.id_token;
};

const postAuthorizedBkash = async <T>(
  path: string,
  body: Record<string, unknown>,
  timeoutMs: number,
  errorLabel: string,
): Promise<T> => {
  const idToken = await getBkashGrantToken();

  const response = await fetch(`${config.bkash_base_url}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      Authorization: idToken,
      "X-APP-Key": config.bkash_app_key,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (response.status === 401) {
    await clearCachedGrantToken();
  }

  if (!response.ok) {
    throw new AppError(
      httpStatus.BAD_GATEWAY,
      `${errorLabel} failed (HTTP ${response.status}).`,
    );
  }

  return (await response.json()) as T;
};

export const createBkashPayment = async (
  input: ICreateBkashPaymentInput,
): Promise<ICreateBkashPaymentResult> => {
  const data = await postAuthorizedBkash<IBkashCreateResponse>(
    "/tokenized/checkout/create",
    {
      mode: "0011",
      payerReference: input.payerReference,
      callbackURL: input.callbackURL,
      amount: String(input.amount),
      currency: "BDT",
      intent: "sale",
      merchantInvoiceNumber: input.merchantInvoiceNumber,
    },
    BKASH_REQUEST_TIMEOUT_MS,
    "bKash create payment",
  );

  if (data.statusCode && data.statusCode !== "0000") {
    throw new AppError(
      httpStatus.BAD_GATEWAY,
      data.statusMessage || "bKash create payment returned an error.",
    );
  }

  if (!data.paymentID || !data.bkashURL) {
    throw new AppError(
      httpStatus.BAD_GATEWAY,
      "bKash create payment response was missing paymentID or bkashURL.",
    );
  }

  return {
    paymentID: data.paymentID,
    bkashURL: data.bkashURL,
  };
};

export const executeBkashPayment = async (
  paymentID: string,
): Promise<IBkashPaymentStatusResult> => {
  const data = await postAuthorizedBkash<IBkashStatusResponse>(
    "/tokenized/checkout/execute",
    { paymentID },
    BKASH_EXECUTE_TIMEOUT_MS,
    "bKash execute payment",
  );

  return normalizeStatusResponse(data, paymentID);
};

export const queryBkashPayment = async (
  paymentID: string,
): Promise<IBkashPaymentStatusResult> => {
  const data = await postAuthorizedBkash<IBkashStatusResponse>(
    "/tokenized/checkout/payment/status",
    { paymentID },
    BKASH_REQUEST_TIMEOUT_MS,
    "bKash query payment",
  );

  return normalizeStatusResponse(data, paymentID);
};

export const bkashClient = {
  getBkashGrantToken,
  createBkashPayment,
  executeBkashPayment,
  queryBkashPayment,
};
