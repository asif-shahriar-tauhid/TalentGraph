import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import type { NextFunction, Request, Response } from "express";
import config from "../../../config";
import type { BkashClient } from "../../../lib/bkash";
import { cloudinary } from "../../../lib/cloudinary";
import { prisma } from "../../../lib/prisma";
import { AppError } from "../../../utils/AppError";
import { AuthService } from "../../auth/auth.service";
import { PaymentController } from "../payment.controller";
import {
  buildInvoiceDownloadPath,
  generateInvoicePdf,
  getOrCreateInvoice,
} from "../payment.invoice";
import {
  amountsMatch,
  buildAllowedOriginSet,
  isAllowedFrontendOrigin,
  mapProviderStatus,
  moneyInMinorUnits,
  nextPaymentStatus,
  sanitiseGatewayPayload,
} from "../payment.plans";
import { PaymentRoutes } from "../payment.route";
import { PaymentService } from "../payment.service";

const origTx = prisma.$transaction;
const origQueryRaw = prisma.$queryRaw;
const origTransaction = prisma.transaction;
const origSubscription = prisma.subscription;
const origCandidateProfile = prisma.candidateProfile;
const origRecruiterProfile = prisma.recruiterProfile;
const origCompany = prisma.company;
const origNotification = prisma.notification;
const origUser = prisma.user;
const origFetch = globalThis.fetch;
const origConfigCloudName = config.cloudinary_cloud_name;
const origConfigApiKey = config.cloudinary_api_key;
const origConfigApiSecret = config.cloudinary_api_secret;
const origBkashVars = {
  bkash_base_url: config.bkash_base_url,
  bkash_app_key: config.bkash_app_key,
  bkash_app_secret: config.bkash_app_secret,
  bkash_username: config.bkash_username,
  bkash_password: config.bkash_password,
};
const origCldConfig = (() => {
  const current = cloudinary.config();
  return {
    cloud_name: current.cloud_name,
    api_key: current.api_key,
    api_secret: current.api_secret,
  };
})();

afterEach(() => {
  (prisma as any).$transaction = origTx;
  (prisma as any).$queryRaw = origQueryRaw;
  (prisma as any).transaction = origTransaction;
  (prisma as any).subscription = origSubscription;
  (prisma as any).candidateProfile = origCandidateProfile;
  (prisma as any).recruiterProfile = origRecruiterProfile;
  (prisma as any).company = origCompany;
  (prisma as any).notification = origNotification;
  (prisma as any).user = origUser;
  globalThis.fetch = origFetch;
  config.cloudinary_cloud_name = origConfigCloudName;
  config.cloudinary_api_key = origConfigApiKey;
  config.cloudinary_api_secret = origConfigApiSecret;
  Object.assign(config, origBkashVars);
  cloudinary.config({
    cloud_name: origCldConfig.cloud_name,
    api_key: origCldConfig.api_key,
    api_secret: origCldConfig.api_secret,
  });
});

const fixedClock = (iso = "2026-12-22T10:00:00.000Z") => ({
  now: () => new Date(iso),
  nowMs: () => new Date(iso).getTime(),
});

const makeNoopBkash = (overrides: Partial<BkashClient> = {}): BkashClient => ({
  createPayment: async () => ({
    paymentID: "BK-1",
    bkashURL: "https://sandbox.bka.sh/bk1",
    transactionStatus: "Initiated",
  }),
  executePayment: async () => ({
    paymentID: "BK-1",
    trxID: "TRX-1",
    transactionStatus: "Completed",
    amount: "299.00",
    currency: "BDT",
  }),
  queryPayment: async () => ({
    paymentID: "BK-1",
    trxID: "TRX-1",
    transactionStatus: "Completed",
    amount: "299.00",
    currency: "BDT",
  }),
  refundPayment: async () => ({
    refundTrxID: "REF-1",
    transactionStatus: "Completed",
    amount: "299.00",
    currency: "BDT",
  }),
  ...overrides,
});

describe("payment pure helpers", () => {
  it("converts money accurately in BigInt minor units and matches equivalents", () => {
    assert.equal(moneyInMinorUnits("299"), 29900n);
    assert.equal(moneyInMinorUnits("299.00"), 29900n);
    assert.equal(moneyInMinorUnits("299.5"), 29950n);
    assert.equal(amountsMatch("299", "299.00"), true);
    assert.equal(amountsMatch("299.00", "299.01"), false);
    assert.throws(() => moneyInMinorUnits("-10"));
    assert.throws(() => moneyInMinorUnits("10.123"));
    assert.equal(amountsMatch("NaN", "10"), false);
  });

  it("maps provider statuses and protects monotonic terminal states", () => {
    assert.equal(mapProviderStatus("Completed"), "COMPLETED");
    assert.equal(mapProviderStatus("Failed"), "FAILED");
    assert.equal(mapProviderStatus("Canceled"), "CANCELLED");
    assert.equal(mapProviderStatus("Cancelled"), "CANCELLED");
    assert.equal(mapProviderStatus("Initiated"), "PENDING");

    assert.equal(nextPaymentStatus("COMPLETED", "FAILED"), "COMPLETED");
    assert.equal(nextPaymentStatus("COMPLETED", "CANCELLED"), "COMPLETED");
    assert.equal(nextPaymentStatus("COMPLETED", "REFUNDED"), "REFUNDED");
    assert.equal(nextPaymentStatus("REFUNDED", "COMPLETED"), "REFUNDED");
    assert.equal(nextPaymentStatus("PENDING", "COMPLETED"), "COMPLETED");
  });

  it("enforces exact origin allow-list and rejects spoofs", () => {
    const allowed = buildAllowedOriginSet("https://talentgraph.example.com", "production");
    assert.equal(
      isAllowedFrontendOrigin("https://talentgraph.example.com", allowed),
      "https://talentgraph.example.com",
    );
    assert.equal(isAllowedFrontendOrigin("https://evil.vercel.app", allowed), null);
    assert.equal(
      isAllowedFrontendOrigin("https://evil-talentgraph.example.com", allowed),
      null,
    );
  });

  it("redacts sensitive fields in gateway payloads", () => {
    const sanitised = sanitiseGatewayPayload({
      paymentID: "BK-1",
      trxID: "TRX-1",
      id_token: "secret-jwt",
      bkashAppSecret: "secret-key",
      checkoutUrl: "https://sandbox.bka.sh/secret",
    });
    assert.equal(sanitised.paymentID, "BK-1");
    assert.equal(sanitised.id_token, "[REDACTED]");
    assert.equal(sanitised.bkashAppSecret, "[REDACTED]");
    assert.equal(sanitised.checkoutUrl, "[REDACTED]");
  });
});

describe("PaymentService workflows", () => {
  it("blocks SUB_RECRUITER from initiating company payments", async () => {
    await assert.rejects(
      () =>
        PaymentService.initiatePayment(
          { userId: "u-sub", role: "SUB_RECRUITER" },
          { planCode: "RECRUITER_STARTER", clientType: "WEB" },
        ),
      (err: any) => err.statusCode === 403,
    );
  });

  it("recovers existing active transaction on P2002 race condition", async () => {
    const now = new Date("2026-12-22T10:00:00.000Z");
    const racingRow = {
      id: "tx-race",
      planCode: "CANDIDATE_PREMIUM",
      targetTier: "PREMIUM",
      amount: "299.00",
      currency: "BDT",
      gateway: "BKASH",
      status: "PENDING",
      merchantInvoiceNumber: "TG-race-1",
      gatewayPaymentId: "BK-RACE",
      gatewayTransactionId: null,
      checkoutUrl: "https://sandbox.bka.sh/race",
      clientType: "WEB",
      returnOrigin: "http://localhost:3000",
      invoiceUrl: null,
      refundTrxId: null,
      refundAmount: null,
      refundReason: null,
      refundedAt: null,
      expiresAt: new Date(now.getTime() + 10 * 60 * 1000),
      initiatedAt: now,
      completedAt: null,
      failedAt: null,
      cancelledAt: null,
      createdAt: now,
      updatedAt: now,
      candidateId: "cand-1",
      companyId: null,
      subscriptionId: null,
    };

    let findFirstCalls = 0;
    (prisma as any).candidateProfile = { findUnique: async () => ({ id: "cand-1" }) };
    (prisma as any).transaction = {
      findFirst: async () => (++findFirstCalls === 1 ? null : racingRow),
    };
    (prisma as any).$transaction = async () => {
      throw Object.assign(new Error("Unique constraint"), { code: "P2002" });
    };

    const result = await PaymentService.initiatePayment(
      { userId: "u-1", role: "CANDIDATE" },
      { planCode: "CANDIDATE_PREMIUM", clientType: "WEB" },
      undefined,
      { bkash: makeNoopBkash(), clock: fixedClock() },
    );

    assert.equal(result.paymentId, "tx-race");
    assert.equal(result.checkoutUrl, "https://sandbox.bka.sh/race");
  });

  it("queries bKash before expiring a stale PENDING checkout and avoids double-charge if Completed", async () => {
    const now = new Date("2026-12-22T10:00:00.000Z");
    const staleTx = {
      id: "tx-stale",
      planCode: "CANDIDATE_PREMIUM",
      targetTier: "PREMIUM",
      amount: "299.00",
      currency: "BDT",
      gateway: "BKASH",
      status: "PENDING",
      merchantInvoiceNumber: "TG-stale-1",
      gatewayPaymentId: "BK-STALE",
      gatewayTransactionId: null,
      checkoutUrl: "https://sandbox.bka.sh/stale",
      clientType: "WEB",
      returnOrigin: "http://localhost:3000",
      gatewayResponse: null,
      invoiceUrl: null,
      refundTrxId: null,
      refundAmount: null,
      refundReason: null,
      refundedAt: null,
      expiresAt: new Date(now.getTime() - 60_000),
      initiatedAt: new Date(now.getTime() - 31 * 60_000),
      completedAt: null,
      failedAt: null,
      cancelledAt: null,
      createdAt: new Date(now.getTime() - 31 * 60_000),
      updatedAt: now,
      initiatedByUserId: "u-1",
      candidateId: "cand-1",
      companyId: null,
      subscriptionId: null,
      payerReference: null,
    };

    let createPaymentCalled = false;
    let updatedTier: string | null = null;
    (prisma as any).candidateProfile = {
      findUnique: async () => ({ id: "cand-1" }),
      update: async (args: any) => {
        updatedTier = args.data.subscriptionTier;
        return args.data;
      },
    };
    (prisma as any).subscription = {
      findFirst: async () => null,
      updateMany: async () => ({ count: 0 }),
      create: async (args: any) => ({ id: "sub-1", ...args.data }),
    };
    (prisma as any).notification = {
      findFirst: async () => null,
      create: async (args: any) => ({ id: "n-1", ...args.data }),
    };
    (prisma as any).transaction = {
      findFirst: async () => staleTx,
      findUnique: async () => staleTx,
      findUniqueOrThrow: async () => staleTx,
      update: async (args: any) => ({ ...staleTx, ...args.data }),
    };
    (prisma as any).$queryRaw = async () => [{ id: "tx-stale" }];
    (prisma as any).$transaction = async (fn: any) => fn(prisma);

    const result = await PaymentService.initiatePayment(
      { userId: "u-1", role: "CANDIDATE" },
      { planCode: "CANDIDATE_PREMIUM", clientType: "WEB" },
      undefined,
      {
        bkash: makeNoopBkash({
          createPayment: async () => {
            createPaymentCalled = true;
            throw new Error("should not be called");
          },
          queryPayment: async () => ({
            paymentID: "BK-STALE",
            trxID: "TRX-STALE",
            transactionStatus: "Completed",
            amount: "299.00",
            currency: "BDT",
          }),
        }),
        clock: fixedClock(),
        generateAndEmailInvoice: async () => {},
      },
    );

    assert.equal(createPaymentCalled, false);
    assert.equal(result.status, "COMPLETED");
    assert.equal(updatedTier, "PREMIUM");
  });

  it("handles execute 2062 -> query fallback and extends an existing active same-tier subscription by 30d", async () => {
    const now = new Date("2026-12-22T10:00:00.000Z");
    const existingEnd = new Date("2027-01-05T10:00:00.000Z");
    const pendingTx = {
      id: "tx-1",
      planCode: "CANDIDATE_PREMIUM",
      targetTier: "PREMIUM",
      amount: "299.00",
      currency: "BDT",
      gateway: "BKASH",
      status: "PENDING",
      merchantInvoiceNumber: "TG-1",
      gatewayPaymentId: "BK-1",
      gatewayTransactionId: null,
      checkoutUrl: "https://sandbox.bka.sh/1",
      clientType: "MOBILE",
      returnOrigin: null,
      gatewayResponse: null,
      invoiceUrl: null,
      refundTrxId: null,
      refundAmount: null,
      refundReason: null,
      refundedAt: null,
      expiresAt: null,
      initiatedAt: now,
      completedAt: null,
      failedAt: null,
      cancelledAt: null,
      createdAt: now,
      updatedAt: now,
      initiatedByUserId: "u-1",
      candidateId: "cand-1",
      companyId: null,
      subscriptionId: null,
      payerReference: null,
    };

    let extendedEnd: Date | null = null;
    (prisma as any).transaction = {
      findFirst: async () => pendingTx,
      findUnique: async () => pendingTx,
      findUniqueOrThrow: async () => pendingTx,
      update: async (args: any) => ({ ...pendingTx, ...args.data }),
    };
    (prisma as any).subscription = {
      findFirst: async () => ({
        id: "sub-existing",
        currentPeriodEnd: existingEnd,
        gatewaySubscriptionId: "OLD-TRX",
      }),
      update: async (args: any) => {
        extendedEnd = args.data.currentPeriodEnd;
        return { id: "sub-existing", ...args.data };
      },
    };
    (prisma as any).candidateProfile = {
      update: async (args: any) => args.data,
    };
    (prisma as any).notification = {
      findFirst: async () => null,
      create: async (args: any) => ({ id: "n-1", ...args.data }),
    };
    (prisma as any).$queryRaw = async () => [{ id: "tx-1" }];
    (prisma as any).$transaction = async (fn: any) => fn(prisma);

    const result = await PaymentService.handleBkashCallback("BK-1", "success", {
      bkash: makeNoopBkash({
        executePayment: async () => null,
        queryPayment: async () => ({
          paymentID: "BK-1",
          trxID: "TRX-NEW",
          transactionStatus: "Completed",
          amount: "299.00",
          currency: "BDT",
        }),
      }),
      clock: fixedClock(),
      generateAndEmailInvoice: async () => {},
    });

    assert.equal(result.status, "COMPLETED");
    assert.equal(result.gatewayTransactionId, "TRX-NEW");
    assert.equal(
      extendedEnd!.getTime(),
      existingEnd.getTime() + 30 * 24 * 60 * 60 * 1000,
    );
  });

  it("ignores spoofed cancel callback when bKash reports Completed", async () => {
    const now = new Date("2026-12-22T10:00:00.000Z");
    const pendingTx = {
      id: "tx-spoof",
      planCode: "RECRUITER_PAY_PER_JOB",
      targetTier: "PAY_PER_JOB",
      amount: "2500.00",
      currency: "BDT",
      gateway: "BKASH",
      status: "PENDING",
      merchantInvoiceNumber: "TG-sp-1",
      gatewayPaymentId: "BK-SP",
      gatewayTransactionId: null,
      checkoutUrl: "https://sandbox.bka.sh/sp",
      clientType: "WEB",
      returnOrigin: "http://localhost:3000",
      gatewayResponse: null,
      invoiceUrl: null,
      refundTrxId: null,
      refundAmount: null,
      refundReason: null,
      refundedAt: null,
      expiresAt: null,
      initiatedAt: now,
      completedAt: null,
      failedAt: null,
      cancelledAt: null,
      createdAt: now,
      updatedAt: now,
      initiatedByUserId: "u-rec",
      candidateId: null,
      companyId: "comp-1",
      subscriptionId: null,
      payerReference: null,
    };

    let companyTierSet: string | null = null;
    (prisma as any).transaction = {
      findFirst: async () => pendingTx,
      findUnique: async () => pendingTx,
      findUniqueOrThrow: async () => pendingTx,
      update: async (args: any) => ({ ...pendingTx, ...args.data }),
    };
    (prisma as any).subscription = {
      create: async (args: any) => ({ id: "sub-ppj", ...args.data }),
      findMany: async () => [
        { tier: "GROWTH", jobSlotCreditsRemaining: 0 },
        { tier: "PAY_PER_JOB", jobSlotCreditsRemaining: 1 },
      ],
    };
    (prisma as any).company = {
      update: async (args: any) => {
        companyTierSet = args.data.subscriptionTier;
        return args.data;
      },
    };
    (prisma as any).notification = {
      findFirst: async () => null,
      create: async (args: any) => ({ id: "n-1", ...args.data }),
    };
    (prisma as any).$queryRaw = async () => [{ id: "tx-spoof" }];
    (prisma as any).$transaction = async (fn: any) => fn(prisma);

    const result = await PaymentService.handleBkashCallback("BK-SP", "cancel", {
      bkash: makeNoopBkash({
        queryPayment: async () => ({
          paymentID: "BK-SP",
          trxID: "TRX-SP",
          transactionStatus: "Completed",
          amount: "2500.00",
          currency: "BDT",
        }),
      }),
      clock: fixedClock(),
      generateAndEmailInvoice: async () => {},
    });

    assert.equal(result.status, "COMPLETED");
    // Must not clobber an active GROWTH plan when buying PAY_PER_JOB credit.
    assert.equal(companyTierSet, "GROWTH");
  });

  it("rejects mismatched amount or currency on callback", async () => {
    const now = new Date("2026-12-22T10:00:00.000Z");
    const pendingTx = {
      id: "tx-bad",
      planCode: "CANDIDATE_PREMIUM",
      targetTier: "PREMIUM",
      amount: "299.00",
      currency: "BDT",
      gateway: "BKASH",
      status: "PENDING",
      merchantInvoiceNumber: "TG-bad-1",
      gatewayPaymentId: "BK-BAD",
      gatewayTransactionId: null,
      candidateId: "cand-1",
      companyId: null,
      subscriptionId: null,
      initiatedByUserId: "u-1",
      clientType: "WEB",
      returnOrigin: null,
      gatewayResponse: null,
      checkoutUrl: null,
      invoiceUrl: null,
      refundTrxId: null,
      refundAmount: null,
      refundReason: null,
      refundedAt: null,
      expiresAt: null,
      initiatedAt: now,
      completedAt: null,
      failedAt: null,
      cancelledAt: null,
      createdAt: now,
      updatedAt: now,
      payerReference: null,
    };

    (prisma as any).transaction = {
      findFirst: async () => pendingTx,
      findUnique: async () => pendingTx,
    };

    await assert.rejects(
      () =>
        PaymentService.handleBkashCallback("BK-BAD", "success", {
          bkash: makeNoopBkash({
            executePayment: async () => ({
              paymentID: "BK-BAD",
              trxID: "TRX-BAD",
              transactionStatus: "Completed",
              amount: "100.00",
              currency: "BDT",
            }),
          }),
          clock: fixedClock(),
        }),
      (err: any) => err.statusCode === 400 && /amount mismatch/i.test(err.message),
    );
  });

  it("full refund revokes linked subscription and downgrades candidate to FREE", async () => {
    const now = new Date("2026-12-22T10:00:00.000Z");
    const completedTx = {
      id: "tx-ref",
      planCode: "CANDIDATE_PREMIUM",
      targetTier: "PREMIUM",
      amount: "299.00",
      currency: "BDT",
      gateway: "BKASH",
      status: "COMPLETED",
      merchantInvoiceNumber: "TG-ref-1",
      gatewayPaymentId: "BK-REF",
      gatewayTransactionId: "TRX-REF",
      candidateId: "cand-1",
      companyId: null,
      subscriptionId: "sub-ref",
      initiatedByUserId: "u-1",
      clientType: "WEB",
      returnOrigin: null,
      gatewayResponse: null,
      checkoutUrl: null,
      invoiceUrl: null,
      refundTrxId: null,
      refundAmount: null,
      refundReason: null,
      refundedAt: null,
      expiresAt: null,
      initiatedAt: now,
      completedAt: now,
      failedAt: null,
      cancelledAt: null,
      createdAt: now,
      updatedAt: now,
      payerReference: null,
    };

    let revokedSubId: string | null = null;
    let downgradedTier: string | null = null;

    (prisma as any).transaction = {
      findUnique: async () => completedTx,
      findUniqueOrThrow: async () => completedTx,
      update: async (args: any) => ({ ...completedTx, ...args.data }),
    };
    (prisma as any).subscription = {
      update: async (args: any) => {
        revokedSubId = args.where.id;
        return args.data;
      },
      updateMany: async () => ({ count: 0 }),
      findMany: async () => [],
    };
    (prisma as any).candidateProfile = {
      update: async (args: any) => {
        downgradedTier = args.data.subscriptionTier;
        return args.data;
      },
    };
    (prisma as any).notification = {
      findFirst: async () => null,
      create: async (args: any) => ({ id: "n-1", ...args.data }),
    };
    (prisma as any).$queryRaw = async () => [{ id: "tx-ref" }];
    (prisma as any).$transaction = async (fn: any) => fn(prisma);

    const result = await PaymentService.adminRefundTransaction(
      "tx-ref",
      "admin-1",
      "Duplicate payment requested by customer",
      {
        bkash: makeNoopBkash(),
        clock: fixedClock(),
      },
    );

    assert.equal(result.status, "REFUNDED");
    assert.equal(result.refundTrxId, "REF-1");
    assert.equal(revokedSubId, "sub-ref");
    assert.equal(downgradedTier, "FREE");
  });

  it("generates a valid PDF invoice buffer", async () => {
    const buffer = await generateInvoicePdf({
      paymentId: "tx-pdf-1",
      merchantInvoiceNumber: "TG-pdf-1",
      planName: "Candidate Premium",
      planCode: "CANDIDATE_PREMIUM",
      amount: "299.00",
      currency: "BDT",
      status: "COMPLETED",
      gateway: "BKASH",
      gatewayPaymentId: "BK-PDF",
      gatewayTransactionId: "TRX-PDF",
      payerName: "Test Candidate",
      payerEmail: "candidate@example.com",
      paidAt: "2026-12-22T10:00:00.000Z",
    });

    assert.ok(buffer.length > 500);
    assert.equal(buffer.subarray(0, 5).toString("ascii"), "%PDF-");
  });

  it("locks Transaction row FOR UPDATE on callback and skips double-activation when already COMPLETED", async () => {
    const now = new Date("2026-12-22T10:00:00.000Z");
    const pendingTx = {
      id: "tx-lock",
      planCode: "CANDIDATE_PREMIUM",
      targetTier: "PREMIUM",
      amount: "299.00",
      currency: "BDT",
      gateway: "BKASH",
      status: "PENDING",
      merchantInvoiceNumber: "TG-lock-1",
      gatewayPaymentId: "BK-LOCK",
      gatewayTransactionId: null,
      candidateId: "cand-1",
      companyId: null,
      subscriptionId: null,
      initiatedByUserId: "u-1",
      clientType: "WEB",
      returnOrigin: null,
      gatewayResponse: null,
      checkoutUrl: null,
      invoiceUrl: null,
      refundTrxId: null,
      refundAmount: null,
      refundReason: null,
      refundedAt: null,
      expiresAt: null,
      initiatedAt: now,
      completedAt: null,
      failedAt: null,
      cancelledAt: null,
      createdAt: now,
      updatedAt: now,
      payerReference: null,
    };

    let locked = false;
    let activateCalled = false;
    (prisma as any).$queryRaw = async (strings: TemplateStringsArray) => {
      if (strings.join("").includes("FOR UPDATE")) locked = true;
      return [{ id: "tx-lock" }];
    };
    (prisma as any).transaction = {
      findFirst: async () => pendingTx,
      findUnique: async () => pendingTx,
      findUniqueOrThrow: async () => ({ ...pendingTx, status: "COMPLETED" }),
      update: async () => {
        activateCalled = true;
        throw new Error("Should not update already-completed transaction");
      },
    };
    (prisma as any).subscription = {
      create: async () => {
        activateCalled = true;
        throw new Error("Should not create subscription twice");
      },
    };
    (prisma as any).$transaction = async (fn: any) => fn(prisma);

    const result = await PaymentService.handleBkashCallback("BK-LOCK", "success", {
      bkash: makeNoopBkash({
        executePayment: async () => ({
          paymentID: "BK-LOCK",
          trxID: "TRX-LOCK",
          transactionStatus: "Completed",
          amount: "299.00",
          currency: "BDT",
        }),
      }),
      clock: fixedClock(),
      generateAndEmailInvoice: async () => {},
    });

    assert.equal(locked, true);
    assert.equal(activateCalled, false);
    assert.equal(result.status, "COMPLETED");
  });

  it("blocks concurrent refund requests for the same transaction with 409 without double-calling bKash", async () => {
    const now = new Date("2026-12-22T10:00:00.000Z");
    const completedTx = {
      id: "tx-ref-race",
      planCode: "CANDIDATE_PREMIUM",
      targetTier: "PREMIUM",
      amount: "299.00",
      currency: "BDT",
      gateway: "BKASH",
      status: "COMPLETED",
      merchantInvoiceNumber: "TG-race-ref",
      gatewayPaymentId: "BK-REFRACE",
      gatewayTransactionId: "TRX-REFRACE",
      candidateId: "cand-1",
      companyId: null,
      subscriptionId: "sub-race",
      initiatedByUserId: "u-1",
      clientType: "WEB",
      returnOrigin: null,
      gatewayResponse: null,
      checkoutUrl: null,
      invoiceUrl: null,
      refundTrxId: null,
      refundAmount: null,
      refundReason: null,
      refundedAt: null,
      expiresAt: null,
      initiatedAt: now,
      completedAt: now,
      failedAt: null,
      cancelledAt: null,
      createdAt: now,
      updatedAt: now,
      payerReference: null,
    };

    let bkashRefundCalls = 0;
    let releaseBkash!: () => void;
    const bkashGate = new Promise<void>((resolve) => {
      releaseBkash = resolve;
    });

    (prisma as any).transaction = {
      findUnique: async () => completedTx,
      findUniqueOrThrow: async () => completedTx,
      update: async (args: any) => ({ ...completedTx, ...args.data }),
    };
    (prisma as any).subscription = {
      findUnique: async () => null,
      update: async () => ({}),
      updateMany: async () => ({ count: 0 }),
      findMany: async () => [],
    };
    (prisma as any).candidateProfile = { update: async () => ({}) };
    (prisma as any).notification = {
      findFirst: async () => null,
      create: async (args: any) => ({ id: "n-1", ...args.data }),
    };
    (prisma as any).$queryRaw = async () => [{ id: "tx-ref-race" }];
    (prisma as any).$transaction = async (fn: any) => fn(prisma);

    const bkash = makeNoopBkash({
      refundPayment: async () => {
        bkashRefundCalls += 1;
        await bkashGate;
        return {
          refundTrxID: "REF-RACE",
          transactionStatus: "Completed",
          amount: "299.00",
          currency: "BDT",
        };
      },
    });

    const first = PaymentService.adminRefundTransaction("tx-ref-race", "admin-1", "Duplicate charge", {
      bkash,
      clock: fixedClock(),
    });
    await new Promise((resolve) => setTimeout(resolve, 10));

    await assert.rejects(
      () =>
        PaymentService.adminRefundTransaction("tx-ref-race", "admin-1", "Second click", {
          bkash,
          clock: fixedClock(),
        }),
      (err: any) => err.statusCode === 409,
    );

    releaseBkash();
    const res = await first;
    assert.equal(res.status, "REFUNDED");
    assert.equal(bkashRefundCalls, 1);
  });

  it("rolls back currentPeriodEnd by 30d instead of canceling when refunding a renewal", async () => {
    const now = new Date("2026-12-22T10:00:00.000Z");
    const extendedEnd = new Date(now.getTime() + 45 * 24 * 60 * 60 * 1000);
    const completedTx = {
      id: "tx-ren-ref",
      planCode: "CANDIDATE_PREMIUM",
      targetTier: "PREMIUM",
      amount: "299.00",
      currency: "BDT",
      gateway: "BKASH",
      status: "COMPLETED",
      merchantInvoiceNumber: "TG-ren-1",
      gatewayPaymentId: "BK-REN",
      gatewayTransactionId: "TRX-REN",
      candidateId: "cand-1",
      companyId: null,
      subscriptionId: "sub-ren",
      initiatedByUserId: "u-1",
      clientType: "WEB",
      returnOrigin: null,
      gatewayResponse: null,
      checkoutUrl: null,
      invoiceUrl: null,
      refundTrxId: null,
      refundAmount: null,
      refundReason: null,
      refundedAt: null,
      expiresAt: null,
      initiatedAt: now,
      completedAt: now,
      failedAt: null,
      cancelledAt: null,
      createdAt: now,
      updatedAt: now,
      payerReference: null,
    };

    let subUpdateData: any = null;
    let finalTier: string | null = null;
    (prisma as any).transaction = {
      findUnique: async () => completedTx,
      findUniqueOrThrow: async () => completedTx,
      update: async (args: any) => ({ ...completedTx, ...args.data }),
    };
    (prisma as any).subscription = {
      findUnique: async () => ({
        id: "sub-ren",
        tier: "PREMIUM",
        status: "ACTIVE",
        currentPeriodEnd: extendedEnd,
      }),
      update: async (args: any) => {
        subUpdateData = args.data;
        return args.data;
      },
      updateMany: async () => ({ count: 0 }),
      findMany: async () => [{ tier: "PREMIUM" }],
    };
    (prisma as any).candidateProfile = {
      update: async (args: any) => {
        finalTier = args.data.subscriptionTier;
        return args.data;
      },
    };
    (prisma as any).notification = {
      findFirst: async () => null,
      create: async (args: any) => ({ id: "n-1", ...args.data }),
    };
    (prisma as any).$queryRaw = async () => [{ id: "tx-ren-ref" }];
    (prisma as any).$transaction = async (fn: any) => fn(prisma);

    await PaymentService.adminRefundTransaction("tx-ren-ref", "admin-1", "Accidental renewal", {
      bkash: makeNoopBkash(),
      clock: fixedClock(),
    });

    assert.equal(
      subUpdateData.currentPeriodEnd.getTime(),
      extendedEnd.getTime() - 30 * 24 * 60 * 60 * 1000,
    );
    assert.equal(subUpdateData.status, undefined);
    assert.equal(finalTier, "PREMIUM");
  });
});

interface MockResState {
  res: Response;
  statusCode: number;
  headers: Map<string, string>;
  body: unknown;
}

const createMockRes = (): MockResState => {
  const state: MockResState = {
    res: {} as Response,
    statusCode: 0,
    headers: new Map<string, string>(),
    body: undefined,
  };

  state.res = {
    setHeader(name: string, value: string | number | readonly string[]) {
      state.headers.set(name.toLowerCase(), String(value));
      return state.res;
    },
    status(code: number) {
      state.statusCode = code;
      return state.res;
    },
    json(payload: unknown) {
      state.body = payload;
      return state.res;
    },
    send(payload: unknown) {
      state.body = payload;
      return state.res;
    },
  } as unknown as Response;

  return state;
};

const invokeExpressHandler = (
  handler: (req: Request, res: Response, next: NextFunction) => unknown,
  req: Partial<Request>,
): Promise<{ nextError: unknown; resState: MockResState }> =>
  new Promise((resolve) => {
    const resState = createMockRes();
    let settled = false;
    const finish = (nextError: unknown) => {
      if (settled) return;
      settled = true;
      resolve({ nextError, resState });
    };

    const origJson = resState.res.json;
    const origSend = resState.res.send;
    resState.res.json = ((payload: unknown) => {
      const out = origJson.call(resState.res, payload);
      finish(undefined);
      return out;
    }) as Response["json"];
    resState.res.send = ((payload: unknown) => {
      const out = origSend.call(resState.res, payload);
      finish(undefined);
      return out;
    }) as Response["send"];

    Promise.resolve(handler(req as Request, resState.res, finish)).catch(finish);
  });

const configureTestCloudinary = () => {
  config.cloudinary_cloud_name = "demo-cloud";
  config.cloudinary_api_key = "key-1";
  config.cloudinary_api_secret = "secret-1";
  cloudinary.config({
    cloud_name: "demo-cloud",
    api_key: "key-1",
    api_secret: "secret-1",
  });
};

const makeCompletedInvoiceTx = (overrides: Record<string, unknown> = {}) => {
  const now = new Date("2026-12-22T10:00:00.000Z");
  return {
    id: "tx-inv-1",
    merchantInvoiceNumber: "TG-inv-1",
    planCode: "CANDIDATE_PREMIUM",
    amount: "299.00",
    currency: "BDT",
    status: "COMPLETED",
    gateway: "BKASH",
    gatewayPaymentId: "BK-INV-1",
    gatewayTransactionId: "TRX-INV-1",
    invoiceUrl:
      "https://res.cloudinary.com/demo-cloud/raw/upload/v1/talentgraph/invoices/TG-inv-1.pdf",
    invoicePublicId: "talentgraph/invoices/TG-inv-1.pdf",
    completedAt: now,
    updatedAt: now,
    candidate: {
      userId: "u-1",
      user: { name: "Test Candidate", email: "c@example.com" },
    },
    company: null,
    ...overrides,
  };
};

describe("Payment invoice download & signing", () => {
  it("generates PDF directly for ?download=1 without calling Cloudinary, with sanitized filename and Accept negotiation", async () => {
    configureTestCloudinary();
    const tx = makeCompletedInvoiceTx({
      merchantInvoiceNumber: '../TG inv\r\n"1',
    });
    let fetchCalled = false;

    (prisma as any).transaction = {
      findFirst: async () => tx,
      findUnique: async () => tx,
    };
    globalThis.fetch = async () => {
      fetchCalled = true;
      throw new Error("Cloudinary fetch must be skipped for ?download=1");
    };

    const downloadOut = await invokeExpressHandler(PaymentController.getInvoice, {
      params: { paymentId: "tx-inv-1" },
      query: { download: "1" },
      headers: {},
      user: { userId: "u-1", email: "c@example.com", name: "Test Candidate", role: "CANDIDATE" },
    });
    assert.equal(downloadOut.nextError, undefined);
    assert.equal(fetchCalled, false);
    assert.equal(downloadOut.resState.statusCode, 200);
    assert.equal(downloadOut.resState.headers.get("content-type"), "application/pdf");
    assert.equal(downloadOut.resState.headers.get("cache-control"), "no-store");
    assert.equal(
      downloadOut.resState.headers.get("content-disposition"),
      'attachment; filename="TG_inv_1.pdf"',
    );
    assert.equal(Buffer.isBuffer(downloadOut.resState.body), true);
    const pdfBuf = downloadOut.resState.body as Buffer;
    assert.ok(pdfBuf.length > 500);
    assert.equal(pdfBuf.subarray(0, 5).toString("ascii"), "%PDF-");

    const acceptPdfOut = await invokeExpressHandler(PaymentController.getInvoice, {
      params: { paymentId: "tx-inv-1" },
      query: {},
      headers: { accept: "application/pdf" },
      user: { userId: "u-1", email: "c@example.com", name: "Test Candidate", role: "CANDIDATE" },
    });
    assert.equal(acceptPdfOut.nextError, undefined);
    assert.equal(fetchCalled, false);
    assert.equal(acceptPdfOut.resState.statusCode, 200);
    assert.equal(acceptPdfOut.resState.headers.get("content-type"), "application/pdf");
    assert.equal(Buffer.isBuffer(acceptPdfOut.resState.body), true);

    const acceptJsonOut = await invokeExpressHandler(PaymentController.getInvoice, {
      params: { paymentId: "tx-inv-1" },
      query: {},
      headers: { accept: "application/json, application/pdf;q=0.5" },
      user: { userId: "u-1", email: "c@example.com", name: "Test Candidate", role: "CANDIDATE" },
    });
    assert.equal(acceptJsonOut.nextError, undefined);
    assert.equal(acceptJsonOut.resState.statusCode, 200);
    assert.equal((acceptJsonOut.resState.body as { success: boolean }).success, true);
  });

  it("generates PDF directly for ?download=1 even when Cloudinary throws 401/timeout and bKash is unconfigured", async () => {
    configureTestCloudinary();
    config.bkash_base_url = "";
    config.bkash_app_key = "";
    config.bkash_app_secret = "";
    config.bkash_username = "";
    config.bkash_password = "";

    const tx = makeCompletedInvoiceTx({
      id: "tx-401",
      merchantInvoiceNumber: "TG-401-1",
    });

    (prisma as any).transaction = {
      findFirst: async () => tx,
      findUnique: async () => tx,
    };
    globalThis.fetch = async () => {
      throw new DOMException("Timed out", "TimeoutError");
    };

    const out = await invokeExpressHandler(PaymentController.getInvoice, {
      params: { paymentId: "tx-401" },
      query: { download: "1" },
      headers: {},
      user: { userId: "u-1", email: "c@example.com", name: "Test Candidate", role: "CANDIDATE" },
    });

    assert.equal(out.nextError, undefined);
    assert.equal(out.resState.statusCode, 200);
    assert.equal(out.resState.headers.get("content-type"), "application/pdf");
    assert.equal(
      out.resState.headers.get("content-disposition"),
      'attachment; filename="TG-401-1.pdf"',
    );
    const pdfBuf = out.resState.body as Buffer;
    assert.ok(pdfBuf.length > 500);
    assert.equal(pdfBuf.subarray(0, 5).toString("ascii"), "%PDF-");
  });

  it("falls back to backend ?download=1 URL in JSON mode when Cloudinary upload throws or credentials are missing", async () => {
    const missingUrlTx = makeCompletedInvoiceTx({
      id: "tx-cld-fail",
      merchantInvoiceNumber: "TG-cld-fail",
      invoiceUrl: null,
      invoicePublicId: null,
    });
    (prisma as any).transaction = {
      findFirst: async () => missingUrlTx,
      findUnique: async () => missingUrlTx,
    };

    const uploadFailResult = await getOrCreateInvoice(
      "tx-cld-fail",
      { userId: "u-1", role: "CANDIDATE" },
      {
        uploadRaw: async () => {
          throw new Error("Cloudinary 401 unauthorized");
        },
        deleteRaw: async () => {},
      },
    );
    assert.equal(uploadFailResult.invoiceUrl, buildInvoiceDownloadPath("tx-cld-fail"));
    assert.equal(uploadFailResult.invoicePublicId, null);

    // Existing Cloudinary raw URL with missing credentials must NOT return unsigned res.cloudinary.com URL.
    config.cloudinary_cloud_name = "";
    config.cloudinary_api_key = "";
    config.cloudinary_api_secret = "";
    cloudinary.config({ cloud_name: "", api_key: "", api_secret: "" });

    (prisma as any).transaction = {
      findFirst: async () => makeCompletedInvoiceTx({ id: "tx-no-creds" }),
    };
    const noCredsResult = await getOrCreateInvoice("tx-no-creds", {
      userId: "u-1",
      role: "CANDIDATE",
    });
    assert.equal(noCredsResult.invoiceUrl, buildInvoiceDownloadPath("tx-no-creds"));
  });

  it("allows expired/FREE owner to download past COMPLETED invoice PDF, rejects 404 and PENDING/FAILED", async () => {
    const tx = makeCompletedInvoiceTx({ id: "tx-past-ok", merchantInvoiceNumber: "TG-past-1" });
    (prisma as any).transaction = {
      findFirst: async () => tx,
      findUnique: async () => tx,
    };
    const okOut = await invokeExpressHandler(PaymentController.getInvoice, {
      params: { paymentId: "tx-past-ok" },
      query: { download: "1" },
      headers: {},
      user: { userId: "u-1", email: "c@example.com", name: "Expired Free User", role: "CANDIDATE" },
    });
    assert.equal(okOut.nextError, undefined);
    assert.equal(okOut.resState.statusCode, 200);
    assert.equal((okOut.resState.body as Buffer).subarray(0, 5).toString("ascii"), "%PDF-");

    (prisma as any).transaction = { findFirst: async () => null };
    const notFoundOut = await invokeExpressHandler(PaymentController.getInvoice, {
      params: { paymentId: "tx-missing" },
      query: { download: "1" },
      headers: {},
      user: { userId: "u-1", email: "c@example.com", name: "User", role: "CANDIDATE" },
    });
    assert.ok(notFoundOut.nextError instanceof AppError);
    assert.equal((notFoundOut.nextError as AppError).statusCode, 404);

    for (const status of ["PENDING", "FAILED"]) {
      (prisma as any).transaction = {
        findFirst: async () => makeCompletedInvoiceTx({ id: `tx-${status}`, status }),
      };
      const rejected = await invokeExpressHandler(PaymentController.getInvoice, {
        params: { paymentId: `tx-${status}` },
        query: { download: "1" },
        headers: {},
        user: { userId: "u-1", email: "c@example.com", name: "User", role: "CANDIDATE" },
      });
      assert.ok(rejected.nextError instanceof AppError);
      assert.equal((rejected.nextError as AppError).statusCode, 400);
    }
  });

  it("signs Cloudinary raw invoiceUrl in JSON response without persisting signed URL and leaves non-Cloudinary URL untouched", async () => {
    configureTestCloudinary();
    const canonicalUrl =
      "https://res.cloudinary.com/demo-cloud/raw/upload/v1/talentgraph/invoices/TG-new.pdf";

    // Case A: stored Cloudinary raw URL
    (prisma as any).transaction = {
      findFirst: async () => makeCompletedInvoiceTx(),
    };
    const jsonOut = await invokeExpressHandler(PaymentController.getInvoice, {
      params: { paymentId: "tx-inv-1" },
      query: {},
      headers: { accept: "application/json" },
      user: { userId: "u-1", email: "c@example.com", name: "Test Candidate", role: "CANDIDATE" },
    });
    assert.equal(jsonOut.nextError, undefined);
    assert.equal(jsonOut.resState.statusCode, 200);
    const envelope = jsonOut.resState.body as { success: boolean; data: { invoiceUrl: string } };
    assert.equal(envelope.success, true);
    assert.ok(envelope.data.invoiceUrl.startsWith("https://api.cloudinary.com/v1_1/demo-cloud/raw/download"));
    assert.ok(envelope.data.invoiceUrl.includes("signature="));
    assert.ok(envelope.data.invoiceUrl.includes("expires_at="));

    // Case B: newly generated invoice persists canonical base URL, returns signed URL
    let persistedInvoiceUrl: string | null = null;
    const unpersistedTx = makeCompletedInvoiceTx({
      id: "tx-new",
      merchantInvoiceNumber: "TG-new",
      invoiceUrl: null,
      invoicePublicId: null,
    });
    (prisma as any).transaction = {
      findFirst: async () => unpersistedTx,
      findUnique: async () => unpersistedTx,
      update: async (args: any) => {
        persistedInvoiceUrl = args.data.invoiceUrl;
        return { ...unpersistedTx, ...args.data };
      },
    };
    const created = await getOrCreateInvoice(
      "tx-new",
      { userId: "u-1", role: "CANDIDATE" },
      {
        uploadRaw: async () => ({
          secure_url: canonicalUrl,
          public_id: "talentgraph/invoices/TG-new.pdf",
        }),
        deleteRaw: async () => {},
      },
    );
    assert.equal(persistedInvoiceUrl, canonicalUrl);
    assert.ok(created.invoiceUrl.startsWith("https://api.cloudinary.com/v1_1/demo-cloud/raw/download"));
    assert.ok(created.invoiceUrl.includes("signature="));

    // Case C: non-Cloudinary URL is returned untouched
    const externalUrl = "https://cdn.example.com/invoices/TG-ext.pdf";
    (prisma as any).transaction = {
      findFirst: async () => makeCompletedInvoiceTx({ invoiceUrl: externalUrl }),
    };
    const extResult = await getOrCreateInvoice("tx-inv-1", {
      userId: "u-1",
      role: "CANDIDATE",
    });
    assert.equal(extResult.invoiceUrl, externalUrl);
  });

  it("rejects unauthenticated requests (401) and non-owner access (403) on both PDF and JSON paths", async () => {
    const stack = (PaymentRoutes as unknown as {
      stack: Array<{
        route?: {
          path: string;
          methods: Record<string, boolean>;
          stack: Array<{ handle: (req: Request, res: Response, next: NextFunction) => unknown }>;
        };
      }>;
    }).stack;
    const invoiceRoute = stack.find(
      (layer) => layer.route?.path === "/:paymentId/invoice" && layer.route.methods.get,
    )?.route;
    assert.ok(invoiceRoute, "Expected GET /:paymentId/invoice route to be registered");

    const authMw = invoiceRoute.stack[0]!.handle;
    const unauth = await invokeExpressHandler(authMw, {
      headers: {},
      cookies: {},
    });
    assert.ok(unauth.nextError instanceof AppError);
    assert.equal((unauth.nextError as AppError).statusCode, 401);

    (prisma as any).transaction = {
      findFirst: async () => makeCompletedInvoiceTx(),
    };
    const otherUser = {
      userId: "u-other",
      email: "other@example.com",
      name: "Other User",
      role: "CANDIDATE",
    };

    const forbiddenPdf = await invokeExpressHandler(PaymentController.getInvoice, {
      params: { paymentId: "tx-inv-1" },
      query: { download: "1" },
      headers: {},
      user: otherUser,
    });
    assert.ok(forbiddenPdf.nextError instanceof AppError);
    assert.equal((forbiddenPdf.nextError as AppError).statusCode, 403);

    const forbiddenJson = await invokeExpressHandler(PaymentController.getInvoice, {
      params: { paymentId: "tx-inv-1" },
      query: {},
      headers: { accept: "application/json" },
      user: otherUser,
    });
    assert.ok(forbiddenJson.nextError instanceof AppError);
    assert.equal((forbiddenJson.nextError as AppError).statusCode, 403);
  });
});

describe("Candidate subscription expiry sync BVA", () => {
  const now = new Date("2026-12-26T00:00:00.000Z");

  it("handles expiresAt boundary at now - 1s, now, and now + 1s", async () => {
    for (const [label, offsetMs, expectedTier] of [
      ["now - 1s", -1000, "FREE"],
      ["now", 0, "FREE"],
      ["now + 1s", 1000, "PREMIUM"],
    ] as const) {
      const expiresAt = new Date(now.getTime() + offsetMs);
      let updatedTier: string | null = null;
      const isExpired = expiresAt.getTime() <= now.getTime();
      (prisma as any).subscription = {
        updateMany: async () => ({ count: isExpired ? 1 : 0 }),
        findMany: async () => (isExpired ? [] : [{ tier: "PREMIUM" }]),
        findFirst: async () => (isExpired ? { id: "sub-1", currentPeriodEnd: expiresAt } : null),
      };
      (prisma as any).candidateProfile = {
        update: async (args: any) => {
          updatedTier = args.data.subscriptionTier;
          return args.data;
        },
        findUnique: async () => ({ subscriptionTier: "PREMIUM" }),
      };

      const tier = await PaymentService.syncExpiredSubscriptionsForCandidate("cand-1", now);
      assert.equal(tier, expectedTier, `unexpected tier for ${label}`);
      assert.equal(updatedTier, expectedTier, `unexpected db update for ${label}`);
    }
  });

  it("does NOT downgrade migrated PREMIUM profile with zero Subscription rows", async () => {
    let updateCalled = false;
    const warnings: unknown[][] = [];
    const origWarn = console.warn;
    console.warn = (...args: unknown[]) => warnings.push(args);
    try {
      (prisma as any).subscription = {
        updateMany: async () => ({ count: 0 }),
        findMany: async () => [],
        findFirst: async () => null,
      };
      (prisma as any).candidateProfile = {
        findUnique: async () => ({ subscriptionTier: "PREMIUM" }),
        update: async () => {
          updateCalled = true;
          throw new Error("Must not overwrite migrated PREMIUM profile");
        },
      };

      const tier = await PaymentService.syncExpiredSubscriptionsForCandidate("cand-migrated", now);
      assert.equal(tier, "PREMIUM");
      assert.equal(updateCalled, false);
      assert.equal(warnings.length, 1);
    } finally {
      console.warn = origWarn;
    }
  });

  it("downgrades expired PREMIUM to FREE on both AuthService.getMe and PaymentService.getEntitlements", async () => {
    const expiredSub = {
      id: "sub-exp",
      tier: "PREMIUM",
      status: "CANCELED",
      currentPeriodStart: new Date("2026-11-26T00:00:00.000Z"),
      currentPeriodEnd: new Date("2026-12-25T23:59:59.000Z"),
    };
    let dbTier = "PREMIUM";

    (prisma as any).subscription = {
      updateMany: async () => ({ count: 1 }),
      findMany: async () => [],
      findFirst: async (args: any) => {
        if (args?.where?.status === "ACTIVE") return null;
        return expiredSub;
      },
    };
    (prisma as any).candidateProfile = {
      findUnique: async () => ({
        id: "cand-exp",
        subscriptionTier: dbTier,
        githubSyncCount: 1,
        githubSyncResetAt: new Date("2027-01-01T00:00:00.000Z"),
      }),
      update: async (args: any) => {
        dbTier = args.data.subscriptionTier;
        return { subscriptionTier: dbTier };
      },
    };
    (prisma as any).user = {
      findUnique: async () => ({
        id: "u-exp",
        name: "Expired User",
        email: "exp@example.com",
        role: "CANDIDATE",
        password: null,
        githubId: "gh-1",
        githubToken: "enc",
        candidateProfile: { id: "cand-exp", subscriptionTier: dbTier },
        recruiterProfile: null,
      }),
    };

    const me = await AuthService.getMe(
      { userId: "u-exp", email: "exp@example.com", name: "Expired User", role: "CANDIDATE" },
      { clock: fixedClock(now.toISOString()) },
    );
    assert.equal(me.candidateProfile?.subscriptionTier, "FREE");
    assert.equal(dbTier, "FREE");

    const entitlements = await PaymentService.getEntitlements(
      { userId: "u-exp", role: "CANDIDATE" },
      { clock: fixedClock(now.toISOString()) },
    );
    assert.equal(entitlements.ownerType, "CANDIDATE");
    assert.equal(entitlements.tier, "FREE");
    assert.equal(entitlements.activeSubscription, null);
    if (entitlements.ownerType === "CANDIDATE") {
      assert.equal(entitlements.lastSubscription?.id, "sub-exp");
    }
  });
});
