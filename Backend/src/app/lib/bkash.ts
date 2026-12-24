import httpStatus from "http-status";
import config from "../config";
import { AppError } from "../utils/AppError";
import { redisClient } from "./redis";

export interface BkashConfig {
  baseUrl: string;
  username: string;
  password: string;
  appKey: string;
  appSecret: string;
}

export interface RedisTokenStore {
  isOpen: boolean;
  get(key: string): Promise<string | null>;
  ttl(key: string): Promise<number>;
  set(
    key: string,
    value: string,
    options: { expiration: { type: "EX"; value: number } },
  ): Promise<unknown>;
  del(key: string): Promise<unknown>;
}

export interface BkashCreatePaymentInput {
  amount: string;
  currency: "BDT";
  merchantInvoiceNumber: string;
  callbackURL: string;
  payerReference?: string;
}

export interface BkashCreatePaymentResult {
  paymentID: string;
  bkashURL: string;
  transactionStatus: string;
  statusCode?: string;
  statusMessage?: string;
  amount?: string;
  currency?: string;
  merchantInvoiceNumber?: string;
}

export interface BkashPaymentResult {
  paymentID: string;
  trxID?: string;
  transactionStatus: string;
  statusCode?: string;
  statusMessage?: string;
  amount?: string;
  currency?: string;
  payerAccount?: string;
  customerMsisdn?: string;
  payerReference?: string;
  paymentExecuteTime?: string;
  merchantInvoiceNumber?: string;
  [key: string]: unknown;
}

export interface BkashRefundInput {
  paymentID: string;
  trxID: string;
  amount: string;
  sku: string;
  reason: string;
}

export interface BkashRefundResult {
  refundTrxID: string;
  transactionStatus: string;
  statusCode?: string;
  statusMessage?: string;
  amount: string;
  currency: string;
  [key: string]: unknown;
}

export interface BkashClient {
  createPayment(input: BkashCreatePaymentInput): Promise<BkashCreatePaymentResult>;
  executePayment(paymentID: string): Promise<BkashPaymentResult | null>;
  queryPayment(paymentID: string): Promise<BkashPaymentResult>;
  refundPayment(input: BkashRefundInput): Promise<BkashRefundResult>;
}

const ID_TOKEN_KEY = "bkash:id_token";
const REFRESH_TOKEN_KEY = "bkash:refresh_token";
const TOKEN_REFRESH_BUFFER_SECONDS = 300;
const REFRESH_TOKEN_TTL_SECONDS = 60 * 60 * 24 * 27;
const DEFAULT_REQUEST_TIMEOUT_MS = 15_000;

interface BkashEnvelope {
  statusCode?: string;
  statusMessage?: string;
  errorMessage?: string;
  message?: string;
}

const createSafeCache = (redis?: RedisTokenStore) => {
  const memoryStore = new Map<string, { value: string; expiresAt: number }>();

  return {
    async get(key: string): Promise<string | null> {
      if (redis?.isOpen) {
        try {
          return await redis.get(key);
        } catch {
          // Fall back to in-memory cache so payments survive transient Redis issues.
        }
      }
      const entry = memoryStore.get(key);
      if (!entry || Date.now() >= entry.expiresAt) {
        memoryStore.delete(key);
        return null;
      }
      return entry.value;
    },

    async ttl(key: string): Promise<number> {
      if (redis?.isOpen) {
        try {
          return await redis.ttl(key);
        } catch {
          // Fall back to in-memory TTL.
        }
      }
      const entry = memoryStore.get(key);
      if (!entry) return -2;
      return Math.max(Math.floor((entry.expiresAt - Date.now()) / 1000), 0);
    },

    async set(key: string, value: string, ttlSeconds: number): Promise<void> {
      const safeTtl = Math.max(Math.floor(ttlSeconds), 60);
      memoryStore.set(key, { value, expiresAt: Date.now() + safeTtl * 1000 });
      if (redis?.isOpen) {
        try {
          await redis.set(key, value, { expiration: { type: "EX", value: safeTtl } });
        } catch {
          // Keep in-memory copy if Redis write fails.
        }
      }
    },

    async del(key: string): Promise<void> {
      memoryStore.delete(key);
      if (redis?.isOpen) {
        try {
          await redis.del(key);
        } catch {
          // Ignore Redis delete failures.
        }
      }
    },
  };
};

const isConfigured = (cfg: BkashConfig): boolean =>
  Boolean(cfg.baseUrl && cfg.username && cfg.password && cfg.appKey && cfg.appSecret);

const parseBkashJson = async <T>(res: Response, context: string): Promise<T & BkashEnvelope> => {
  let data: T & BkashEnvelope;
  try {
    data = (await res.json()) as T & BkashEnvelope;
  } catch {
    throw Object.assign(new Error(`${context} returned invalid JSON (HTTP ${res.status})`), {
      httpStatus: res.status,
    });
  }

  if (!res.ok || (data.statusCode && data.statusCode !== "0000")) {
    const message =
      data.statusMessage || data.errorMessage || data.message || `${context} failed`;
    throw Object.assign(new Error(message), {
      statusCode: data.statusCode,
      httpStatus: res.status,
      raw: data,
    });
  }

  return data;
};

export function createBkashClient(
  cfg: BkashConfig,
  redis?: RedisTokenStore,
  fetchImpl: typeof fetch = fetch,
): BkashClient {
  const cache = createSafeCache(redis);

  const ensureConfigured = () => {
    if (!isConfigured(cfg)) {
      throw new AppError(
        httpStatus.SERVICE_UNAVAILABLE,
        "bKash payment gateway is not configured.",
      );
    }
  };

  const authHeaders = () => ({
    "Content-Type": "application/json",
    Accept: "application/json",
    username: cfg.username,
    password: cfg.password,
  });

  const storeTokens = async (result: {
    id_token?: unknown;
    refresh_token?: unknown;
    expires_in?: unknown;
  }): Promise<string> => {
    if (typeof result.id_token !== "string" || result.id_token.trim().length === 0) {
      throw new Error("bKash token response missing id_token");
    }

    const expiresInSeconds = Number(result.expires_in);
    const idTtl = Math.max(
      (Number.isFinite(expiresInSeconds) && expiresInSeconds > 0 ? expiresInSeconds : 3600) -
        TOKEN_REFRESH_BUFFER_SECONDS,
      60,
    );
    await cache.set(ID_TOKEN_KEY, result.id_token, idTtl);

    if (typeof result.refresh_token === "string" && result.refresh_token.trim().length > 0) {
      await cache.set(REFRESH_TOKEN_KEY, result.refresh_token, REFRESH_TOKEN_TTL_SECONDS);
    }

    return result.id_token;
  };

  const getIdToken = async (): Promise<string> => {
    ensureConfigured();

    const cached = await cache.get(ID_TOKEN_KEY);
    const ttl = await cache.ttl(ID_TOKEN_KEY);
    if (cached && ttl > TOKEN_REFRESH_BUFFER_SECONDS) {
      return cached;
    }

    const baseUrl = cfg.baseUrl.replace(/\/+$/, "");
    const refreshToken = await cache.get(REFRESH_TOKEN_KEY);
    if (refreshToken) {
      try {
        const res = await fetchImpl(`${baseUrl}/tokenized/checkout/token/refresh`, {
          method: "POST",
          headers: authHeaders(),
          body: JSON.stringify({
            app_key: cfg.appKey,
            app_secret: cfg.appSecret,
            refresh_token: refreshToken,
          }),
          signal: AbortSignal.timeout(DEFAULT_REQUEST_TIMEOUT_MS),
        });
        const data = await parseBkashJson<{
          id_token?: string;
          refresh_token?: string;
          expires_in?: number;
        }>(res, "bKash token refresh");
        return await storeTokens(data);
      } catch {
        // Clear stale/revoked refresh token and fall through to a fresh grant.
        await cache.del(REFRESH_TOKEN_KEY);
      }
    }

    const res = await fetchImpl(`${baseUrl}/tokenized/checkout/token/grant`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({
        app_key: cfg.appKey,
        app_secret: cfg.appSecret,
      }),
      signal: AbortSignal.timeout(DEFAULT_REQUEST_TIMEOUT_MS),
    });
    const data = await parseBkashJson<{
      id_token?: string;
      refresh_token?: string;
      expires_in?: number;
    }>(res, "bKash token grant");
    return storeTokens(data);
  };

  const post = async <T>(path: string, body: unknown, context: string): Promise<T & BkashEnvelope> => {
    ensureConfigured();
    const token = await getIdToken();
    const baseUrl = cfg.baseUrl.replace(/\/+$/, "");
    const res = await fetchImpl(`${baseUrl}${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: token,
        "X-APP-Key": cfg.appKey,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(DEFAULT_REQUEST_TIMEOUT_MS),
    });
    return parseBkashJson<T>(res, context);
  };

  return {
    createPayment: async (input) => {
      const data = await post<BkashCreatePaymentResult>(
        "/tokenized/checkout/create",
        {
          mode: "0011",
          intent: "sale",
          payerReference: input.payerReference || input.merchantInvoiceNumber,
          callbackURL: input.callbackURL,
          amount: input.amount,
          currency: input.currency,
          merchantInvoiceNumber: input.merchantInvoiceNumber,
        },
        "bKash create payment",
      );
      if (!data.paymentID || !data.bkashURL) {
        throw new Error("bKash create payment response missing paymentID or bkashURL");
      }
      return data;
    },

    executePayment: async (paymentID) => {
      try {
        return await post<BkashPaymentResult>(
          "/tokenized/checkout/execute",
          { paymentID },
          "bKash execute payment",
        );
      } catch (err) {
        const message = err instanceof Error ? err.message : "";
        const code = (err as { statusCode?: string }).statusCode;
        // Error 2062: already completed -> caller must reconcile via queryPayment.
        if (code === "2062" || message.toLowerCase().includes("already been completed")) {
          return null;
        }
        throw err;
      }
    },

    queryPayment: (paymentID) =>
      post<BkashPaymentResult>(
        "/tokenized/checkout/payment/status",
        { paymentID },
        "bKash query payment",
      ),

    refundPayment: (input) =>
      post<BkashRefundResult>(
        "/tokenized/checkout/payment/refund",
        input,
        "bKash refund payment",
      ),
  };
}

export const bkashClient = createBkashClient(
  {
    baseUrl: config.bkash_base_url,
    username: config.bkash_username,
    password: config.bkash_password,
    appKey: config.bkash_app_key,
    appSecret: config.bkash_app_secret,
  },
  redisClient as unknown as RedisTokenStore,
);
