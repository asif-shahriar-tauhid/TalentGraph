import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type BkashConfig, type RedisTokenStore, createBkashClient } from "../bkash";

const TEST_CFG: BkashConfig = {
  baseUrl: "https://tokenized.sandbox.bka.sh/v1.2.0-beta",
  username: "test_user",
  password: "test_password",
  appKey: "test_app_key",
  appSecret: "test_app_secret",
};

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const createFakeRedis = () => {
  const store = new Map<string, { value: string; ttl: number }>();
  const redis: RedisTokenStore & { store: typeof store; deleted: string[] } = {
    isOpen: true,
    store,
    deleted: [],
    async get(key) {
      return store.get(key)?.value ?? null;
    },
    async ttl(key) {
      return store.get(key)?.ttl ?? -2;
    },
    async set(key, value, opts) {
      store.set(key, { value, ttl: opts.expiration.value });
      return "OK";
    },
    async del(key) {
      this.deleted.push(key);
      store.delete(key);
      return 1;
    },
  };
  return redis;
};

describe("createBkashClient", () => {
  it("throws 503 when gateway credentials are missing", async () => {
    const client = createBkashClient({ ...TEST_CFG, appKey: "" });
    await assert.rejects(
      () => client.queryPayment("PAY-1"),
      (err: any) => err.statusCode === 503 && /not configured/i.test(err.message),
    );
  });

  it("grants token, caches with dynamic TTL (expires_in - 300), and caches refresh token", async () => {
    const redis = createFakeRedis();
    const calls: string[] = [];
    const client = createBkashClient(TEST_CFG, redis, async (url) => {
      calls.push(String(url));
      if (String(url).endsWith("/token/grant")) {
        return jsonResponse({
          statusCode: "0000",
          id_token: "id-tok-1",
          refresh_token: "ref-tok-1",
          expires_in: 3600,
        });
      }
      return jsonResponse({
        statusCode: "0000",
        paymentID: "PAY-1",
        bkashURL: "https://sandbox.bka.sh/pay/1",
        transactionStatus: "Initiated",
      });
    });

    const created = await client.createPayment({
      amount: "299.00",
      currency: "BDT",
      merchantInvoiceNumber: "TG-1",
      callbackURL: "https://api.example.com/api/v1/payments/bkash/callback",
    });

    assert.equal(created.paymentID, "PAY-1");
    assert.equal(redis.store.get("bkash:id_token")?.value, "id-tok-1");
    assert.equal(redis.store.get("bkash:id_token")?.ttl, 3300);
    assert.equal(redis.store.get("bkash:refresh_token")?.value, "ref-tok-1");
    assert.deepEqual(calls, [
      `${TEST_CFG.baseUrl}/tokenized/checkout/token/grant`,
      `${TEST_CFG.baseUrl}/tokenized/checkout/create`,
    ]);
  });

  it("rotates refresh token on refresh success", async () => {
    const redis = createFakeRedis();
    redis.store.set("bkash:refresh_token", { value: "old-ref", ttl: 10000 });
    const client = createBkashClient(TEST_CFG, redis, async (url) => {
      if (String(url).endsWith("/token/refresh")) {
        return jsonResponse({
          statusCode: "0000",
          id_token: "new-id",
          refresh_token: "new-ref",
          expires_in: 3600,
        });
      }
      return jsonResponse({
        statusCode: "0000",
        paymentID: "PAY-2",
        transactionStatus: "Completed",
      });
    });

    await client.queryPayment("PAY-2");
    assert.equal(redis.store.get("bkash:id_token")?.value, "new-id");
    assert.equal(redis.store.get("bkash:refresh_token")?.value, "new-ref");
  });

  it("deletes stale refresh token and falls back to /token/grant when refresh fails", async () => {
    const redis = createFakeRedis();
    redis.store.set("bkash:refresh_token", { value: "stale-ref", ttl: 10000 });
    const calls: string[] = [];

    const client = createBkashClient(TEST_CFG, redis, async (url) => {
      calls.push(String(url));
      if (String(url).endsWith("/token/refresh")) {
        return jsonResponse({ statusCode: "2001", statusMessage: "Expired refresh token" });
      }
      if (String(url).endsWith("/token/grant")) {
        return jsonResponse({
          statusCode: "0000",
          id_token: "grant-id",
          refresh_token: "grant-ref",
          expires_in: 3600,
        });
      }
      return jsonResponse({
        statusCode: "0000",
        paymentID: "PAY-3",
        transactionStatus: "Completed",
      });
    });

    const result = await client.queryPayment("PAY-3");
    assert.equal(result.paymentID, "PAY-3");
    assert.deepEqual(redis.deleted, ["bkash:refresh_token"]);
    assert.equal(redis.store.get("bkash:id_token")?.value, "grant-id");
    assert.equal(redis.store.get("bkash:refresh_token")?.value, "grant-ref");
    assert.ok(calls.some((c) => c.endsWith("/token/refresh")));
    assert.ok(calls.some((c) => c.endsWith("/token/grant")));
  });

  it("rejects HTTP 200 with non-0000 statusCode and never caches bad token", async () => {
    const redis = createFakeRedis();
    const client = createBkashClient(TEST_CFG, redis, async () =>
      jsonResponse({ statusCode: "2001", statusMessage: "Invalid app key" }),
    );

    await assert.rejects(() => client.queryPayment("PAY-4"), /Invalid app key/);
    assert.equal(redis.store.get("bkash:id_token"), undefined);
  });

  it("falls back to in-memory cache when Redis is closed or throws", async () => {
    const brokenRedis: RedisTokenStore = {
      isOpen: true,
      async get() {
        throw new Error("Redis down");
      },
      async ttl() {
        throw new Error("Redis down");
      },
      async set() {
        throw new Error("Redis down");
      },
      async del() {
        throw new Error("Redis down");
      },
    };
    let grantCalls = 0;
    const client = createBkashClient(TEST_CFG, brokenRedis, async (url) => {
      if (String(url).endsWith("/token/grant")) {
        grantCalls += 1;
        return jsonResponse({ statusCode: "0000", id_token: "mem-tok", expires_in: 3600 });
      }
      return jsonResponse({
        statusCode: "0000",
        paymentID: "PAY-5",
        transactionStatus: "Initiated",
      });
    });

    await client.queryPayment("PAY-5");
    await client.queryPayment("PAY-5");
    assert.equal(grantCalls, 1);
  });

  it("returns null on executePayment error 2062 (already been completed)", async () => {
    const redis = createFakeRedis();
    redis.store.set("bkash:id_token", { value: "cached-tok", ttl: 3000 });
    const client = createBkashClient(TEST_CFG, redis, async () =>
      jsonResponse({
        statusCode: "2062",
        statusMessage: "The payment has already been completed",
      }),
    );

    const result = await client.executePayment("PAY-6");
    assert.equal(result, null);
  });
});
