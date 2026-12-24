import "../../../../test/setup";
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import config from "../../../config";
import {
  BKASH_GRANT_TOKEN_REDIS_KEY,
  bkashClient,
  createBkashPayment,
  getBkashGrantToken,
} from "../../../lib/bkash";
import { transporter } from "../../../lib/nodemailer";
import { prisma } from "../../../lib/prisma";
import { generatePaymentReceiptPdf, maskPayerAccount } from "../../../lib/receiptPdf";
import { AppError } from "../../../utils/AppError";
import { installFakeRedis } from "../../../../test/fakeRedis";
import { installScopedFetchStub } from "../../../../test/fakes";
import { CANDIDATE_PREMIUM_PRICE_BDT } from "../payment.interface";
import {
  encodeTransactionDescription,
  parseTransactionDescription,
  PaymentService,
} from "../payment.service";

const redisStore = installFakeRedis();

describe("bKash client", () => {
  const savedConfig = {
    bkash_base_url: config.bkash_base_url,
    bkash_app_key: config.bkash_app_key,
    bkash_app_secret: config.bkash_app_secret,
    bkash_username: config.bkash_username,
    bkash_password: config.bkash_password,
    bkash_callback_url: config.bkash_callback_url,
  };

  beforeEach(() => {
    redisStore.reset();
    config.bkash_base_url = "https://tokenized.sandbox.bka.sh/v1.2.0-beta";
    config.bkash_app_key = "test-app-key";
    config.bkash_app_secret = "test-app-secret";
    config.bkash_username = "test-username";
    config.bkash_password = "test-password";
    config.bkash_callback_url = "http://localhost:5000/api/v1/payments/bkash/callback";
  });

  afterEach(() => {
    Object.assign(config, savedConfig);
  });

  it("caches id_token in Redis and avoids duplicate token/grant calls", async () => {
    let grantCalls = 0;
    const stub = installScopedFetchStub(async (url, init) => {
      assert.equal(url, "https://tokenized.sandbox.bka.sh/v1.2.0-beta/tokenized/checkout/token/grant");
      assert.equal(init?.method, "POST");
      assert.ok(init?.signal instanceof AbortSignal, "Expected AbortSignal timeout");
      grantCalls += 1;
      return new Response(
        JSON.stringify({ id_token: "id-token-abc", expires_in: 3600, statusCode: "0000" }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    });

    try {
      const first = await getBkashGrantToken();
      const second = await getBkashGrantToken();
      assert.equal(first, "id-token-abc");
      assert.equal(second, "id-token-abc");
      assert.equal(grantCalls, 1);
      assert.equal(redisStore.strings.get(BKASH_GRANT_TOKEN_REDIS_KEY), "id-token-abc");
      const ttl = redisStore.ttls.get(BKASH_GRANT_TOKEN_REDIS_KEY) ?? 0;
      assert.ok(ttl > 3000 && ttl < 3600, `Expected TTL slightly under 1 hour, got ${ttl}`);
    } finally {
      stub.restore();
    }
  });

  it("creates a bKash payment with AbortSignal timeout and returns paymentID & bkashURL", async () => {
    redisStore.strings.set(BKASH_GRANT_TOKEN_REDIS_KEY, "cached-token");

    const stub = installScopedFetchStub(async (url, init) => {
      assert.equal(url, "https://tokenized.sandbox.bka.sh/v1.2.0-beta/tokenized/checkout/create");
      assert.equal(init?.method, "POST");
      assert.ok(init?.signal instanceof AbortSignal, "Expected AbortSignal timeout");
      const headers = new Headers(init?.headers);
      assert.equal(headers.get("authorization"), "cached-token");
      assert.equal(headers.get("x-app-key"), "test-app-key");
      const body = JSON.parse(String(init?.body ?? "{}"));
      assert.equal(body.amount, "299");
      assert.equal(body.currency, "BDT");
      assert.equal(body.intent, "sale");
      assert.equal(body.merchantInvoiceNumber, "TG-INV-001");

      return new Response(
        JSON.stringify({
          statusCode: "0000",
          paymentID: "TR0011TEST",
          bkashURL: "https://sandbox.payment.bkash.com/?paymentId=TR0011TEST",
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    });

    try {
      const result = await createBkashPayment({
        amount: 299,
        merchantInvoiceNumber: "TG-INV-001",
        payerReference: "cand-1",
        callbackURL: config.bkash_callback_url,
      });
      assert.deepEqual(result, {
        paymentID: "TR0011TEST",
        bkashURL: "https://sandbox.payment.bkash.com/?paymentId=TR0011TEST",
      });
    } finally {
      stub.restore();
    }
  });
});

describe("receiptPdf", () => {
  it("masks raw wallet numbers and preserves already-masked values", () => {
    assert.equal(maskPayerAccount("01619777282"), "016****7282");
    assert.equal(maskPayerAccount("016****7282"), "016****7282");
    assert.equal(maskPayerAccount(""), null);
    assert.equal(maskPayerAccount(null), null);
  });

  it("generates a valid stateless PDF buffer starting with %PDF- and ending with %%EOF", async () => {
    const start = new Date("2026-12-24T10:00:00.000Z");
    const end = new Date("2027-01-23T10:00:00.000Z");
    const buffer = await generatePaymentReceiptPdf({
      invoiceNumber: "TG-123456-ABC",
      status: "PAID",
      paidAt: start,
      buyerName: "Tariq Rahman",
      buyerEmail: "tariq@example.com",
      planLabel: "Candidate Premium — Monthly",
      periodStart: start,
      periodEnd: end,
      gateway: "BKASH",
      gatewayTransactionId: "BLD9012XYZ",
      payerAccount: "01619777282",
      amount: 299,
      currency: "BDT",
    });

    assert.ok(Buffer.isBuffer(buffer));
    assert.ok(buffer.length > 500, `Expected non-empty PDF, got ${buffer.length} bytes`);
    assert.equal(buffer.subarray(0, 5).toString("ascii"), "%PDF-");
    assert.ok(buffer.toString("latin1").trimEnd().endsWith("%%EOF"));
  });

  it("round-trips invoice metadata, masked wallet, and period via description encoding", () => {
    const start = new Date("2026-12-24T10:00:00.000Z");
    const end = new Date("2027-01-23T10:00:00.000Z");
    const encoded = encodeTransactionDescription({
      planLabel: "Candidate Premium — Monthly",
      invoiceNumber: "TG-999-XYZ",
      payerAccount: "01619777282",
      periodStart: start,
      periodEnd: end,
    });
    const parsed = parseTransactionDescription(encoded);
    assert.equal(parsed.planLabel, "Candidate Premium — Monthly");
    assert.equal(parsed.invoiceNumber, "TG-999-XYZ");
    assert.equal(parsed.payerAccount, "016****7282");
    assert.equal(parsed.periodStart?.toISOString(), start.toISOString());
    assert.equal(parsed.periodEnd?.toISOString(), end.toISOString());
  });
});

describe("PaymentService", () => {
  const origCandidateFindUnique = prisma.candidateProfile.findUnique;
  const origCandidateUpdate = prisma.candidateProfile.update;
  const origSubFindFirst = prisma.subscription.findFirst;
  const origSubCreate = prisma.subscription.create;
  const origSubUpdate = prisma.subscription.update;
  const origTxCreate = prisma.transaction.create;
  const origTxUpdate = prisma.transaction.update;
  const origTxUpdateMany = prisma.transaction.updateMany;
  const origTxFindUnique = prisma.transaction.findUnique;
  const origTxFindFirst = prisma.transaction.findFirst;
  const origNotificationCreate = prisma.notification.create;
  const origTransaction = prisma.$transaction;
  const origBkashCreate = bkashClient.createBkashPayment;
  const origBkashExecute = bkashClient.executeBkashPayment;
  const origBkashQuery = bkashClient.queryBkashPayment;
  const origSendMail = transporter.sendMail;
  const savedSmtp = { smtp_user: config.smtp_user, smtp_password: config.smtp_password };
  const savedFrontend = config.primary_frontend_url;
  const savedMobileCallback = config.mobile_payment_callback_url;

  beforeEach(() => {
    redisStore.reset();
    config.primary_frontend_url = "http://localhost:3000";
    config.mobile_payment_callback_url = "talentgraph://payment/callback";
    config.smtp_user = "";
    config.smtp_password = "";
  });

  afterEach(() => {
    (prisma.candidateProfile as any).findUnique = origCandidateFindUnique;
    (prisma.candidateProfile as any).update = origCandidateUpdate;
    (prisma.subscription as any).findFirst = origSubFindFirst;
    (prisma.subscription as any).create = origSubCreate;
    (prisma.subscription as any).update = origSubUpdate;
    (prisma.transaction as any).create = origTxCreate;
    (prisma.transaction as any).update = origTxUpdate;
    (prisma.transaction as any).updateMany = origTxUpdateMany;
    (prisma.transaction as any).findUnique = origTxFindUnique;
    (prisma.transaction as any).findFirst = origTxFindFirst;
    (prisma.notification as any).create = origNotificationCreate;
    (prisma as any).$transaction = origTransaction;
    bkashClient.createBkashPayment = origBkashCreate;
    bkashClient.executeBkashPayment = origBkashExecute;
    bkashClient.queryBkashPayment = origBkashQuery;
    (transporter as any).sendMail = origSendMail;
    config.smtp_user = savedSmtp.smtp_user;
    config.smtp_password = savedSmtp.smtp_password;
    config.primary_frontend_url = savedFrontend;
    config.mobile_payment_callback_url = savedMobileCallback;
  });

  it("enforces server-side amount (299 BDT) and blocks duplicate active PREMIUM purchases", async () => {
    let createdTxData: any = null;
    let bkashAmount: number | null = null;

    (prisma.candidateProfile as any).findUnique = async () => ({
      id: "cand-1",
      userId: "user-1",
      name: "Alice",
      subscriptionTier: "FREE",
    });
    (prisma.subscription as any).findFirst = async () => null;
    (prisma.transaction as any).create = async ({ data }: any) => {
      createdTxData = data;
      return { id: "tx-1", ...data };
    };
    (prisma.transaction as any).update = async ({ data }: any) => ({
      id: "tx-1",
      ...createdTxData,
      ...data,
    });
    bkashClient.createBkashPayment = async (input) => {
      bkashAmount = input.amount;
      return {
        paymentID: "PAY-123",
        bkashURL: "https://sandbox.payment.bkash.com/pay/PAY-123",
      };
    };

    // Pass a spoofed client amount to confirm it is ignored.
    const checkout = await PaymentService.createBkashCheckout("user-1", {
      plan: "CANDIDATE_PREMIUM",
      platform: "web",
      amount: 1,
    } as any);

    assert.equal(createdTxData.amount, CANDIDATE_PREMIUM_PRICE_BDT);
    assert.equal(bkashAmount, CANDIDATE_PREMIUM_PRICE_BDT);
    assert.equal(checkout.paymentID, "PAY-123");
    assert.equal(checkout.transactionId, "tx-1");
    assert.ok(redisStore.strings.has("bkash-payment:PAY-123"));

    // Duplicate purchase when active PREMIUM subscription exists -> 409 Conflict
    (prisma.candidateProfile as any).findUnique = async () => ({
      id: "cand-1",
      userId: "user-1",
      name: "Alice",
      subscriptionTier: "PREMIUM",
    });
    (prisma.subscription as any).findFirst = async () => ({
      id: "sub-1",
      tier: "PREMIUM",
      status: "ACTIVE",
      currentPeriodEnd: new Date(Date.now() + 10 * 24 * 60 * 60 * 1000),
    });

    await assert.rejects(
      PaymentService.createBkashCheckout("user-1", {
        plan: "CANDIDATE_PREMIUM",
        platform: "web",
      }),
      (err: unknown) => err instanceof AppError && err.statusCode === 409,
    );
  });

  it("rejects mismatched amount or non-Completed status in callback without activating PREMIUM", async () => {
    let failedUpdateCalled = false;
    let txActivated = false;

    const txRow = {
      id: "tx-mismatch",
      amount: 299,
      currency: "BDT",
      candidateId: "cand-1",
      gateway: "BKASH",
      gatewayTransactionId: "PAY-BAD",
      status: "PENDING",
      description: "Candidate Premium — Monthly | inv:TG-BAD-1",
      createdAt: new Date(),
      candidate: {
        id: "cand-1",
        userId: "user-1",
        name: "Bob",
        user: { id: "user-1", name: "Bob", email: "bob@example.com" },
      },
    };

    redisStore.strings.set(
      "bkash-payment:PAY-BAD",
      JSON.stringify({
        transactionId: txRow.id,
        userId: "user-1",
        candidateId: "cand-1",
        platform: "web",
        merchantInvoiceNumber: "TG-BAD-1",
      }),
    );

    (prisma.transaction as any).findUnique = async () => txRow;
    (prisma.transaction as any).updateMany = async ({ data }: any) => {
      if (data.status === "FAILED") failedUpdateCalled = true;
      return { count: 1 };
    };
    (prisma as any).$transaction = async () => {
      txActivated = true;
      return { alreadyProcessed: false };
    };

    bkashClient.executeBkashPayment = async () => ({
      paymentID: "PAY-BAD",
      trxID: "TRX-100",
      transactionStatus: "Completed",
      amount: "100",
      currency: "BDT",
      customerMsisdn: "01619777282",
      paymentExecuteTime: new Date().toISOString(),
      merchantInvoiceNumber: "TG-BAD-1",
      statusCode: "0000",
      statusMessage: "Successful",
    });

    const mismatch = await PaymentService.handleBkashCallback({
      paymentID: "PAY-BAD",
      status: "success",
    });
    assert.equal(mismatch.redirectUrl, "http://localhost:3000/candidate/subscription?payment=failed&tx=tx-mismatch");
    assert.equal(failedUpdateCalled, true);
    assert.equal(txActivated, false);

    failedUpdateCalled = false;
    bkashClient.executeBkashPayment = async () => ({
      paymentID: "PAY-BAD",
      trxID: "TRX-101",
      transactionStatus: "Initiated",
      amount: "299",
      currency: "BDT",
      customerMsisdn: "01619777282",
      paymentExecuteTime: null,
      merchantInvoiceNumber: "TG-BAD-1",
      statusCode: "2023",
      statusMessage: "Incomplete",
    });

    const incomplete = await PaymentService.handleBkashCallback({
      paymentID: "PAY-BAD",
      status: "success",
    });
    assert.equal(incomplete.redirectUrl, "http://localhost:3000/candidate/subscription?payment=failed&tx=tx-mismatch");
    assert.equal(failedUpdateCalled, true);
    assert.equal(txActivated, false);
  });

  it("handles double-callback idempotently (both SUCCESS fast-path and concurrent claim race)", async () => {
    const state = {
      txStatus: "PENDING",
      gatewayTransactionId: "PAY-IDEM",
      description: "Candidate Premium — Monthly | inv:TG-IDEM-1",
      executeCalls: 0,
      subCreates: 0,
      profileUpdates: 0,
      notifications: 0,
    };

    const makeRow = () => ({
      id: "tx-idem",
      amount: 299,
      currency: "BDT",
      candidateId: "cand-1",
      gateway: "BKASH",
      gatewayTransactionId: state.gatewayTransactionId,
      status: state.txStatus,
      description: state.description,
      createdAt: new Date("2026-12-24T10:00:00.000Z"),
      candidate: {
        id: "cand-1",
        userId: "user-1",
        name: "Alice",
        user: { id: "user-1", name: "Alice", email: "alice@example.com" },
      },
    });

    redisStore.strings.set(
      "bkash-payment:PAY-IDEM",
      JSON.stringify({
        transactionId: "tx-idem",
        userId: "user-1",
        candidateId: "cand-1",
        platform: "web",
        merchantInvoiceNumber: "TG-IDEM-1",
      }),
    );

    (prisma.transaction as any).findUnique = async () => makeRow();
    bkashClient.executeBkashPayment = async () => {
      state.executeCalls += 1;
      return {
        paymentID: "PAY-IDEM",
        trxID: "TRX-IDEM-999",
        transactionStatus: "Completed",
        amount: "299",
        currency: "BDT",
        customerMsisdn: "01619777282",
        paymentExecuteTime: "2026-12-24T10:00:00.000Z",
        merchantInvoiceNumber: "TG-IDEM-1",
        statusCode: "0000",
        statusMessage: "Successful",
      };
    };

    (prisma as any).$transaction = async (cb: (tx: any) => Promise<any>) =>
      cb({
        transaction: {
          updateMany: async ({ where, data }: any) => {
            if (where.status === "PENDING" && state.txStatus !== "PENDING") {
              return { count: 0 };
            }
            state.txStatus = data.status;
            state.gatewayTransactionId = data.gatewayTransactionId;
            state.description = data.description;
            return { count: 1 };
          },
        },
        subscription: {
          findFirst: async () => null,
          create: async () => {
            state.subCreates += 1;
            return { id: "sub-new" };
          },
          update: async () => ({ id: "sub-new" }),
        },
        candidateProfile: {
          update: async () => {
            state.profileUpdates += 1;
            return { id: "cand-1", subscriptionTier: "PREMIUM" };
          },
        },
        notification: {
          create: async () => {
            state.notifications += 1;
            return { id: "notif-1" };
          },
        },
      });

    const first = await PaymentService.handleBkashCallback({
      paymentID: "PAY-IDEM",
      status: "success",
    });
    const second = await PaymentService.handleBkashCallback({
      paymentID: "PAY-IDEM",
      status: "success",
    });

    assert.equal(first.redirectUrl, "http://localhost:3000/candidate/subscription?payment=success&tx=tx-idem");
    assert.equal(second.redirectUrl, "http://localhost:3000/candidate/subscription?payment=success&tx=tx-idem");
    assert.equal(state.executeCalls, 1);
    assert.equal(state.subCreates, 1);
    assert.equal(state.profileUpdates, 1);
    assert.equal(state.notifications, 1);
    assert.equal(state.gatewayTransactionId, "TRX-IDEM-999");

    // Simulate concurrent callback race where status read was PENDING but updateMany loses (count === 0).
    state.txStatus = "PENDING";
    (prisma as any).$transaction = async (cb: (tx: any) => Promise<any>) =>
      cb({
        transaction: {
          updateMany: async () => ({ count: 0 }),
        },
        subscription: {
          findFirst: async () => {
            throw new Error("Should not touch subscription on lost race");
          },
        },
        candidateProfile: {
          update: async () => {
            throw new Error("Should not update profile on lost race");
          },
        },
        notification: {
          create: async () => {
            throw new Error("Should not notify on lost race");
          },
        },
      });

    const raceResult = await PaymentService.handleBkashCallback({
      paymentID: "PAY-IDEM",
      status: "success",
    });
    assert.equal(raceResult.redirectUrl, "http://localhost:3000/candidate/subscription?payment=success&tx=tx-idem");
  });

  it("falls back to queryBkashPayment when executeBkashPayment times out", async () => {
    let queryCalled = false;
    let activated = false;

    const txRow = {
      id: "tx-timeout",
      amount: 299,
      currency: "BDT",
      candidateId: "cand-1",
      gateway: "BKASH",
      gatewayTransactionId: "PAY-TO",
      status: "PENDING",
      description: "Candidate Premium — Monthly | inv:TG-TO-1",
      createdAt: new Date("2026-12-24T10:00:00.000Z"),
      candidate: {
        id: "cand-1",
        userId: "user-1",
        name: "Alice",
        user: { id: "user-1", name: "Alice", email: "alice@example.com" },
      },
    };

    redisStore.strings.set(
      "bkash-payment:PAY-TO",
      JSON.stringify({
        transactionId: "tx-timeout",
        userId: "user-1",
        candidateId: "cand-1",
        platform: "web",
        merchantInvoiceNumber: "TG-TO-1",
      }),
    );

    (prisma.transaction as any).findUnique = async () => txRow;
    bkashClient.executeBkashPayment = async () => {
      throw new DOMException("Timed out", "TimeoutError");
    };
    bkashClient.queryBkashPayment = async (paymentID) => {
      queryCalled = true;
      assert.equal(paymentID, "PAY-TO");
      return {
        paymentID,
        trxID: "TRX-FALLBACK",
        transactionStatus: "Completed",
        amount: "299",
        currency: "BDT",
        customerMsisdn: "01619777282",
        paymentExecuteTime: "2026-12-24T10:05:00.000Z",
        merchantInvoiceNumber: "TG-TO-1",
        statusCode: "0000",
        statusMessage: "Successful",
      };
    };

    (prisma as any).$transaction = async (cb: (tx: any) => Promise<any>) =>
      cb({
        transaction: { updateMany: async () => ({ count: 1 }) },
        subscription: {
          findFirst: async () => null,
          create: async () => ({ id: "sub-to" }),
          update: async () => ({ id: "sub-to" }),
        },
        candidateProfile: {
          update: async () => {
            activated = true;
            return { id: "cand-1", subscriptionTier: "PREMIUM" };
          },
        },
        notification: { create: async () => ({ id: "notif-to" }) },
      });

    const result = await PaymentService.handleBkashCallback({
      paymentID: "PAY-TO",
      status: "success",
    });

    assert.equal(queryCalled, true);
    assert.equal(activated, true);
    assert.equal(result.redirectUrl, "http://localhost:3000/candidate/subscription?payment=success&tx=tx-timeout");
  });

  it("marks PENDING transaction FAILED and redirects to cancelled for web and mobile", async () => {
    let failedCount = 0;

    (prisma.transaction as any).findUnique = async () => ({
      id: "tx-cancel",
      amount: 299,
      currency: "BDT",
      candidateId: "cand-1",
      gateway: "BKASH",
      gatewayTransactionId: "PAY-CANCEL",
      status: "PENDING",
      description: "Candidate Premium — Monthly | inv:TG-C-1",
      createdAt: new Date(),
      candidate: { id: "cand-1", userId: "user-1", name: "Alice", user: { email: "a@b.c" } },
    });
    (prisma.transaction as any).updateMany = async ({ data }: any) => {
      if (data.status === "FAILED") failedCount += 1;
      return { count: 1 };
    };

    redisStore.strings.set(
      "bkash-payment:PAY-CANCEL",
      JSON.stringify({
        transactionId: "tx-cancel",
        userId: "user-1",
        candidateId: "cand-1",
        platform: "web",
        merchantInvoiceNumber: "TG-C-1",
      }),
    );

    const webRes = await PaymentService.handleBkashCallback({
      paymentID: "PAY-CANCEL",
      status: "cancel",
    });
    assert.equal(webRes.redirectUrl, "http://localhost:3000/candidate/subscription?payment=cancelled&tx=tx-cancel");

    redisStore.strings.set(
      "bkash-payment:PAY-CANCEL",
      JSON.stringify({
        transactionId: "tx-cancel",
        userId: "user-1",
        candidateId: "cand-1",
        platform: "mobile",
        merchantInvoiceNumber: "TG-C-1",
      }),
    );

    const mobileRes = await PaymentService.handleBkashCallback({
      paymentID: "PAY-CANCEL",
      status: "cancel",
    });
    assert.equal(mobileRes.redirectUrl, "talentgraph://payment/callback?status=cancelled&tx=tx-cancel");
    assert.equal(failedCount, 2);
  });

  it("enforces ownership (403/404/400) on receipt download and returns %PDF- for owner and admin", async () => {
    const start = new Date("2026-12-24T10:00:00.000Z");
    const end = new Date("2027-01-23T10:00:00.000Z");
    const successTx = {
      id: "tx-ok-1",
      amount: 299,
      currency: "BDT",
      candidateId: "cand-owner",
      companyId: null,
      gateway: "BKASH",
      gatewayTransactionId: "TRX-OK-1",
      status: "SUCCESS",
      description: encodeTransactionDescription({
        planLabel: "Candidate Premium — Monthly",
        invoiceNumber: "TG-OK-1",
        payerAccount: "01619777282",
        periodStart: start,
        periodEnd: end,
      }),
      createdAt: start,
      candidate: {
        id: "cand-owner",
        userId: "owner-user",
        name: "Owner Name",
        user: { id: "owner-user", name: "Owner Name", email: "owner@example.com" },
        subscriptions: [{ currentPeriodStart: start, currentPeriodEnd: end }],
      },
      company: null,
    };

    // 404 when transaction does not exist
    (prisma.transaction as any).findUnique = async () => null;
    await assert.rejects(
      PaymentService.generateTransactionReceipt(
        { userId: "owner-user", email: "owner@example.com", name: "Owner", role: "CANDIDATE" },
        "missing-tx",
      ),
      (err: unknown) => err instanceof AppError && err.statusCode === 404,
    );

    // 403 when another candidate requests receipt
    (prisma.transaction as any).findUnique = async () => successTx;
    await assert.rejects(
      PaymentService.generateTransactionReceipt(
        { userId: "other-user", email: "other@example.com", name: "Other", role: "CANDIDATE" },
        "tx-ok-1",
      ),
      (err: unknown) => err instanceof AppError && err.statusCode === 403,
    );

    // 400 when transaction is not SUCCESS
    (prisma.transaction as any).findUnique = async () => ({ ...successTx, status: "PENDING" });
    await assert.rejects(
      PaymentService.generateTransactionReceipt(
        { userId: "owner-user", email: "owner@example.com", name: "Owner", role: "CANDIDATE" },
        "tx-ok-1",
      ),
      (err: unknown) => err instanceof AppError && err.statusCode === 400,
    );

    // Owner candidate succeeds
    (prisma.transaction as any).findUnique = async () => successTx;
    const ownerReceipt = await PaymentService.generateTransactionReceipt(
      { userId: "owner-user", email: "owner@example.com", name: "Owner", role: "CANDIDATE" },
      "tx-ok-1",
    );
    assert.equal(ownerReceipt.filename, "TalentGraph-Receipt-tx-ok-1.pdf");
    assert.equal(ownerReceipt.buffer.subarray(0, 5).toString("ascii"), "%PDF-");

    // SYSTEM_ADMIN succeeds
    const adminReceipt = await PaymentService.generateTransactionReceipt(
      { userId: "admin-user", email: "admin@talentgraph.com", name: "Admin", role: "SYSTEM_ADMIN" },
      "tx-ok-1",
    );
    assert.equal(adminReceipt.buffer.subarray(0, 5).toString("ascii"), "%PDF-");
  });
});
