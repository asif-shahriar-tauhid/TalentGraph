import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { prisma } from "../../../lib/prisma";
import type { BkashClient } from "../../../lib/bkash";
import { generateInvoicePdf } from "../payment.invoice";
import {
  amountsMatch,
  buildAllowedOriginSet,
  isAllowedFrontendOrigin,
  mapProviderStatus,
  moneyInMinorUnits,
  nextPaymentStatus,
  sanitiseGatewayPayload,
} from "../payment.plans";
import { PaymentService } from "../payment.service";

const origTx = prisma.$transaction;
const origQueryRaw = prisma.$queryRaw;
const origTransaction = prisma.transaction;
const origSubscription = prisma.subscription;
const origCandidateProfile = prisma.candidateProfile;
const origRecruiterProfile = prisma.recruiterProfile;
const origCompany = prisma.company;
const origNotification = prisma.notification;

afterEach(() => {
  (prisma as any).$transaction = origTx;
  (prisma as any).$queryRaw = origQueryRaw;
  (prisma as any).transaction = origTransaction;
  (prisma as any).subscription = origSubscription;
  (prisma as any).candidateProfile = origCandidateProfile;
  (prisma as any).recruiterProfile = origRecruiterProfile;
  (prisma as any).company = origCompany;
  (prisma as any).notification = origNotification;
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
