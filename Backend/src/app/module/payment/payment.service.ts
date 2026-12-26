import { type PaymentClientType, type PaymentStatus, Prisma, type SubscriptionTier } from "../../../generated/prisma/client";
import httpStatus from "http-status";
import config from "../../config";
import { type BkashClient, type BkashPaymentResult, bkashClient } from "../../lib/bkash";
import { prisma } from "../../lib/prisma";
import { redisClient } from "../../lib/redis";
import { type Clock, systemClock } from "../../shared/clock";
import { AppError } from "../../utils/AppError";
import { getDhakaMonthDetails } from "../github/github.helpers";
import { NotificationService } from "../notification/notification.service";
import {
  buildInvoiceData,
  emailInvoiceReceipt,
  generateAndPersistInvoice,
  generateInvoicePdf,
} from "./payment.invoice";
import {
  CHECKOUT_SESSION_TTL_MS,
  PAYMENT_PLANS,
  type PaymentPlanCode,
  UNPAID_DRAFT_STALE_MS,
  amountsMatch,
  buildAllowedOriginSet,
  formatMoney,
  getMonthlySyncLimit,
  getSoftActiveJobLimit,
  isAllowedFrontendOrigin,
  isMonthlyTier,
  mapProviderStatus,
  nextPaymentStatus,
  normalizeCallbackHint,
  sanitiseGatewayPayload,
} from "./payment.plans";

export interface PaymentAuthUser {
  userId: string;
  role: string;
}

export interface PaymentServiceDeps {
  bkash?: BkashClient;
  clock?: Clock;
  generateAndEmailInvoice?: (paymentId: string) => Promise<void>;
}

export const DEFAULT_INVOICE_SIDE_EFFECT = async (paymentId: string): Promise<void> => {
  const data = await buildInvoiceData(paymentId);
  let pdfBuffer: Buffer | null = null;
  try {
    pdfBuffer = await generateInvoicePdf(data);
  } catch (err) {
    const code = (err as { code?: string; name?: string })?.code ?? "PDF_ERROR";
    console.warn(`[payment] Failed to build invoice PDF for ${paymentId} (code=${code}); sending receipt link only.`);
  }

  if (pdfBuffer) {
    try {
      await generateAndPersistInvoice(paymentId);
    } catch (err) {
      const code = (err as { code?: string; name?: string })?.code ?? "UPLOAD_ERROR";
      console.warn(`[payment] Failed to persist invoice PDF for ${paymentId} (code=${code}).`);
    }
  }

  await emailInvoiceReceipt(data, pdfBuffer);
};

const isPrismaErrorCode = (err: unknown, code: string): boolean =>
  Boolean(err && typeof err === "object" && "code" in err && (err as { code?: string }).code === code);

const DAY_MS = 24 * 60 * 60 * 1000;
const inFlightRefunds = new Set<string>();

const acquireRefundLock = async (paymentId: string): Promise<void> => {
  if (inFlightRefunds.has(paymentId)) {
    throw new AppError(
      httpStatus.CONFLICT,
      "A refund for this transaction is already in progress.",
    );
  }
  inFlightRefunds.add(paymentId);
  if (redisClient.isOpen) {
    try {
      const acquired = await redisClient.set(`payment:refund-lock:${paymentId}`, "1", {
        NX: true,
        EX: 60,
      });
      if (acquired === null) {
        inFlightRefunds.delete(paymentId);
        throw new AppError(
          httpStatus.CONFLICT,
          "A refund for this transaction is already in progress.",
        );
      }
    } catch (err) {
      if (err instanceof AppError) throw err;
      // Keep the in-process lock if Redis briefly hiccups so refunds still work.
    }
  }
};

const releaseRefundLock = async (paymentId: string): Promise<void> => {
  inFlightRefunds.delete(paymentId);
  if (redisClient.isOpen) {
    await redisClient.del(`payment:refund-lock:${paymentId}`).catch(() => {});
  }
};

const MONTHLY_TIER_PRIORITY: Record<string, number> = {
  GROWTH: 4,
  TEAM: 4,
  PRO: 3,
  PREMIUM: 3,
  STARTER: 2,
};

const pickEffectiveCompanyTier = (
  activeSubs: Array<{ tier: SubscriptionTier; jobSlotCreditsRemaining: number }>,
): SubscriptionTier => {
  const monthly = activeSubs
    .filter((sub) => isMonthlyTier(sub.tier))
    .sort((a, b) => (MONTHLY_TIER_PRIORITY[b.tier] ?? 0) - (MONTHLY_TIER_PRIORITY[a.tier] ?? 0));
  if (monthly[0]) return monthly[0].tier;

  const hasCredit = activeSubs.some(
    (sub) => sub.tier === "PAY_PER_JOB" && sub.jobSlotCreditsRemaining > 0,
  );
  return hasCredit ? "PAY_PER_JOB" : "FREE";
};

const pickEffectiveCandidateTier = (
  activeSubs: Array<{ tier: SubscriptionTier }>,
): SubscriptionTier => {
  const monthly = activeSubs.filter((sub) => isMonthlyTier(sub.tier));
  return monthly[0]?.tier ?? "FREE";
};

const formatPaymentView = (tx: {
  id: string;
  planCode: string;
  targetTier: SubscriptionTier;
  amount: Prisma.Decimal | { toString(): string } | number | string;
  currency: string;
  gateway: string;
  status: PaymentStatus;
  merchantInvoiceNumber: string;
  gatewayPaymentId: string | null;
  gatewayTransactionId: string | null;
  checkoutUrl: string | null;
  clientType: PaymentClientType;
  returnOrigin: string | null;
  invoiceUrl: string | null;
  refundTrxId: string | null;
  refundAmount: Prisma.Decimal | { toString(): string } | number | string | null;
  refundReason: string | null;
  refundedAt: Date | null;
  expiresAt: Date | null;
  initiatedAt: Date | null;
  completedAt: Date | null;
  failedAt: Date | null;
  cancelledAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  candidateId: string | null;
  companyId: string | null;
  subscriptionId: string | null;
}) => ({
  paymentId: tx.id,
  planCode: tx.planCode,
  targetTier: tx.targetTier,
  amount: formatMoney(tx.amount),
  currency: tx.currency,
  gateway: tx.gateway,
  status: tx.status,
  merchantInvoiceNumber: tx.merchantInvoiceNumber,
  gatewayPaymentId: tx.gatewayPaymentId,
  gatewayTransactionId: tx.gatewayTransactionId,
  checkoutUrl: tx.status === "PENDING" ? tx.checkoutUrl : null,
  clientType: tx.clientType,
  returnOrigin: tx.returnOrigin,
  invoiceUrl: tx.invoiceUrl,
  refundTrxId: tx.refundTrxId,
  refundAmount: tx.refundAmount !== null ? formatMoney(tx.refundAmount) : null,
  refundReason: tx.refundReason,
  refundedAt: tx.refundedAt,
  expiresAt: tx.expiresAt,
  initiatedAt: tx.initiatedAt,
  completedAt: tx.completedAt,
  failedAt: tx.failedAt,
  cancelledAt: tx.cancelledAt,
  createdAt: tx.createdAt,
  updatedAt: tx.updatedAt,
  candidateId: tx.candidateId,
  companyId: tx.companyId,
  subscriptionId: tx.subscriptionId,
});

const mergeGatewayJson = (
  existing: Prisma.JsonValue | null | undefined,
  addition: Record<string, unknown>,
): Prisma.InputJsonValue => {
  const base =
    existing && typeof existing === "object" && !Array.isArray(existing)
      ? (existing as Record<string, unknown>)
      : {};
  return { ...base, ...addition } as Prisma.InputJsonValue;
};

const resolveNotificationRecipientUserId = async (tx: {
  initiatedByUserId: string | null;
  candidateId: string | null;
  companyId: string | null;
}): Promise<string | null> => {
  if (tx.initiatedByUserId) return tx.initiatedByUserId;
  if (tx.candidateId) {
    const candidate = await prisma.candidateProfile.findUnique({
      where: { id: tx.candidateId },
      select: { userId: true },
    });
    if (candidate) return candidate.userId;
  }
  if (tx.companyId) {
    const recruiter = await prisma.recruiterProfile.findFirst({
      where: { companyId: tx.companyId, user: { role: "RECRUITER" } },
      select: { userId: true },
    });
    if (recruiter) return recruiter.userId;
  }
  return null;
};

const emitPaymentNotification = async (params: {
  tx: {
    id: string;
    planCode: string;
    amount: Prisma.Decimal | { toString(): string } | string | number;
    currency: string;
    merchantInvoiceNumber: string;
    initiatedByUserId: string | null;
    candidateId: string | null;
    companyId: string | null;
    clientType: PaymentClientType;
  };
  status: PaymentStatus;
}) => {
  try {
    const userId = await resolveNotificationRecipientUserId(params.tx);
    if (!userId) return;

    const category = `PAYMENT_${params.status}`;
    const alreadySent = await prisma.notification.findFirst({
      where: {
        userId,
        category,
        message: { contains: params.tx.merchantInvoiceNumber },
      },
      select: { id: true },
    });
    if (alreadySent) return;

    const planName = PAYMENT_PLANS[params.tx.planCode as PaymentPlanCode]?.name ?? params.tx.planCode;
    const amountLabel = `${params.tx.currency} ${formatMoney(params.tx.amount)}`;

    let title = "Payment update";
    let message = `Payment status for ${planName} (${params.tx.merchantInvoiceNumber}) is ${params.status}.`;
    if (params.status === "COMPLETED") {
      title = "Payment confirmed";
      message = `Your payment of ${amountLabel} for ${planName} (${params.tx.merchantInvoiceNumber}) succeeded. Your plan is now active.`;
    } else if (params.status === "FAILED") {
      title = "Payment failed";
      message = `Your payment of ${amountLabel} for ${planName} (${params.tx.merchantInvoiceNumber}) could not be completed.`;
    } else if (params.status === "CANCELLED") {
      title = "Payment cancelled";
      message = `Your payment of ${amountLabel} for ${planName} (${params.tx.merchantInvoiceNumber}) was cancelled.`;
    } else if (params.status === "REFUNDED") {
      title = "Payment refunded";
      message = `Your payment of ${amountLabel} for ${planName} (${params.tx.merchantInvoiceNumber}) has been refunded and its plan entitlement was revoked.`;
    }

    const targetUrl = params.tx.candidateId
      ? "/candidate/subscription"
      : "/recruiter/billing";

    await NotificationService.send({ userId, category, title, message, targetUrl });
  } catch (err) {
    console.warn("[payment] Failed to emit payment notification:", err);
  }
};

export const syncExpiredSubscriptionsForCandidate = async (
  candidateId: string,
  now: Date = systemClock.now(),
  txClient: Pick<typeof prisma, "subscription" | "candidateProfile"> = prisma,
): Promise<SubscriptionTier> => {
  const expiredResult = await txClient.subscription.updateMany({
    where: {
      candidateId,
      status: "ACTIVE",
      currentPeriodEnd: { lte: now },
    },
    data: { status: "CANCELED" },
  });

  const activeSubs = await txClient.subscription.findMany({
    where: {
      candidateId,
      status: "ACTIVE",
      currentPeriodEnd: { gt: now },
    },
    select: { tier: true },
  });

  const effectiveTier = pickEffectiveCandidateTier(activeSubs);
  if (effectiveTier !== "FREE") {
    await txClient.candidateProfile.update({
      where: { id: candidateId },
      data: { subscriptionTier: effectiveTier },
    });
    return effectiveTier;
  }

  // Never downgrade a profile marked PREMIUM when zero expired/canceled Subscription rows exist (e.g. migrated/seeded data).
  let hasExpiredOrCanceledRow = (expiredResult?.count ?? 0) > 0;
  if (!hasExpiredOrCanceledRow && typeof txClient.subscription.findFirst === "function") {
    const pastSub = await txClient.subscription.findFirst({
      where: {
        candidateId,
        OR: [{ currentPeriodEnd: { lte: now } }, { status: "CANCELED" }],
      },
      select: { id: true },
    });
    hasExpiredOrCanceledRow = Boolean(pastSub);
  }

  if (!hasExpiredOrCanceledRow && typeof txClient.candidateProfile.findUnique === "function") {
    const currentProfile = await txClient.candidateProfile.findUnique({
      where: { id: candidateId },
      select: { subscriptionTier: true },
    });
    if (currentProfile && currentProfile.subscriptionTier !== "FREE") {
      console.warn(
        `[payment] Candidate ${candidateId} is ${currentProfile.subscriptionTier} with no expired/canceled Subscription rows; skipping downgrade.`,
      );
      return currentProfile.subscriptionTier;
    }
    return "FREE";
  }

  await txClient.candidateProfile.update({
    where: { id: candidateId },
    data: { subscriptionTier: "FREE" },
  });
  return "FREE";
};

export const syncExpiredSubscriptionsForCompany = async (
  companyId: string,
  now: Date = systemClock.now(),
  txClient: Pick<typeof prisma, "subscription" | "company"> = prisma,
): Promise<SubscriptionTier> => {
  await txClient.subscription.updateMany({
    where: {
      companyId,
      status: "ACTIVE",
      currentPeriodEnd: { lte: now },
    },
    data: { status: "CANCELED", jobSlotCreditsRemaining: 0 },
  });

  const activeSubs = await txClient.subscription.findMany({
    where: {
      companyId,
      status: "ACTIVE",
      currentPeriodEnd: { gt: now },
    },
    select: { tier: true, jobSlotCreditsRemaining: true },
  });

  const effectiveTier = pickEffectiveCompanyTier(activeSubs);
  await txClient.company.update({
    where: { id: companyId },
    data: { subscriptionTier: effectiveTier },
  });
  return effectiveTier;
};

const activateSubscriptionForTransaction = async (
  tx: Prisma.TransactionClient,
  payment: {
    id: string;
    planCode: string;
    targetTier: SubscriptionTier;
    candidateId: string | null;
    companyId: string | null;
    gatewayPaymentId: string | null;
    gatewayTransactionId: string | null;
    subscriptionId: string | null;
  },
  now: Date,
): Promise<string | null> => {
  if (payment.subscriptionId) return payment.subscriptionId;

  const plan = PAYMENT_PLANS[payment.planCode as PaymentPlanCode];
  if (!plan) return null;

  if (payment.candidateId) {
    const existingSameTier = await tx.subscription.findFirst({
      where: {
        candidateId: payment.candidateId,
        tier: plan.targetTier,
        status: "ACTIVE",
        currentPeriodEnd: { gt: now },
      },
      orderBy: { currentPeriodEnd: "desc" },
    });

    let subscriptionId: string;
    if (existingSameTier) {
      const extendedEnd = new Date(existingSameTier.currentPeriodEnd.getTime() + plan.durationDays * DAY_MS);
      const updated = await tx.subscription.update({
        where: { id: existingSameTier.id },
        data: {
          currentPeriodEnd: extendedEnd,
          gatewaySubscriptionId: payment.gatewayTransactionId ?? payment.gatewayPaymentId ?? existingSameTier.gatewaySubscriptionId,
        },
      });
      subscriptionId = updated.id;
    } else {
      await tx.subscription.updateMany({
        where: {
          candidateId: payment.candidateId,
          status: "ACTIVE",
        },
        data: { status: "CANCELED" },
      });
      const created = await tx.subscription.create({
        data: {
          tier: plan.targetTier,
          status: "ACTIVE",
          candidateId: payment.candidateId,
          gateway: "BKASH",
          gatewaySubscriptionId: payment.gatewayTransactionId ?? payment.gatewayPaymentId,
          jobSlotCreditsRemaining: 0,
          currentPeriodStart: now,
          currentPeriodEnd: new Date(now.getTime() + plan.durationDays * DAY_MS),
          cancelAtPeriodEnd: false,
        },
      });
      subscriptionId = created.id;
    }

    await tx.candidateProfile.update({
      where: { id: payment.candidateId },
      data: { subscriptionTier: plan.targetTier },
    });
    return subscriptionId;
  }

  if (payment.companyId) {
    if (plan.isOneTimeCredit) {
      // Pay Per Job grants a standalone 60-day credit without clobbering an active monthly tier.
      const created = await tx.subscription.create({
        data: {
          tier: "PAY_PER_JOB",
          status: "ACTIVE",
          companyId: payment.companyId,
          gateway: "BKASH",
          gatewaySubscriptionId: payment.gatewayTransactionId ?? payment.gatewayPaymentId,
          jobSlotCreditsRemaining: plan.jobSlotCredits,
          currentPeriodStart: now,
          currentPeriodEnd: new Date(now.getTime() + plan.durationDays * DAY_MS),
          cancelAtPeriodEnd: true,
        },
      });

      const activeSubs = await tx.subscription.findMany({
        where: { companyId: payment.companyId, status: "ACTIVE", currentPeriodEnd: { gt: now } },
        select: { tier: true, jobSlotCreditsRemaining: true },
      });
      await tx.company.update({
        where: { id: payment.companyId },
        data: { subscriptionTier: pickEffectiveCompanyTier(activeSubs) },
      });
      return created.id;
    }

    const existingSameTier = await tx.subscription.findFirst({
      where: {
        companyId: payment.companyId,
        tier: plan.targetTier,
        status: "ACTIVE",
        currentPeriodEnd: { gt: now },
      },
      orderBy: { currentPeriodEnd: "desc" },
    });

    let subscriptionId: string;
    if (existingSameTier) {
      const extendedEnd = new Date(existingSameTier.currentPeriodEnd.getTime() + plan.durationDays * DAY_MS);
      const updated = await tx.subscription.update({
        where: { id: existingSameTier.id },
        data: {
          currentPeriodEnd: extendedEnd,
          gatewaySubscriptionId: payment.gatewayTransactionId ?? payment.gatewayPaymentId ?? existingSameTier.gatewaySubscriptionId,
        },
      });
      subscriptionId = updated.id;
    } else {
      await tx.subscription.updateMany({
        where: {
          companyId: payment.companyId,
          status: "ACTIVE",
          tier: { not: "PAY_PER_JOB" },
        },
        data: { status: "CANCELED" },
      });
      const created = await tx.subscription.create({
        data: {
          tier: plan.targetTier,
          status: "ACTIVE",
          companyId: payment.companyId,
          gateway: "BKASH",
          gatewaySubscriptionId: payment.gatewayTransactionId ?? payment.gatewayPaymentId,
          jobSlotCreditsRemaining: 0,
          currentPeriodStart: now,
          currentPeriodEnd: new Date(now.getTime() + plan.durationDays * DAY_MS),
          cancelAtPeriodEnd: false,
        },
      });
      subscriptionId = created.id;
    }

    await tx.company.update({
      where: { id: payment.companyId },
      data: { subscriptionTier: plan.targetTier },
    });
    return subscriptionId;
  }

  return null;
};

const reconcileWithProviderPayload = async (params: {
  paymentId: string;
  provider: BkashPaymentResult;
  now: Date;
  adminAudit?: { adminUserId: string; justification: string };
  generateAndEmailInvoice: (paymentId: string) => Promise<void>;
}) => {
  const { paymentId, provider, now, adminAudit, generateAndEmailInvoice } = params;

  const existing = await prisma.transaction.findUnique({ where: { id: paymentId } });
  if (!existing) {
    throw new AppError(httpStatus.NOT_FOUND, "Payment transaction not found.");
  }

  if (existing.status === "COMPLETED" || existing.status === "REFUNDED") {
    return { payment: formatPaymentView(existing), raw: existing, transitioned: false };
  }

  if (existing.gatewayPaymentId && provider.paymentID !== existing.gatewayPaymentId) {
    throw new AppError(httpStatus.BAD_REQUEST, "Provider payment ID mismatch.");
  }

  if (
    existing.gatewayTransactionId &&
    provider.trxID &&
    existing.gatewayTransactionId !== provider.trxID
  ) {
    throw new AppError(httpStatus.BAD_REQUEST, "Provider transaction ID mismatch.");
  }

  const mappedStatus = mapProviderStatus(provider.transactionStatus);
  if (mappedStatus === "COMPLETED") {
    if (!provider.trxID || !provider.amount || !provider.currency) {
      throw new AppError(
        httpStatus.BAD_REQUEST,
        "Provider completion response missing trxID, amount, or currency.",
      );
    }
    if (!amountsMatch(provider.amount, existing.amount)) {
      throw new AppError(httpStatus.BAD_REQUEST, "Payment amount mismatch.");
    }
    if (provider.currency.trim().toUpperCase() !== existing.currency.trim().toUpperCase()) {
      throw new AppError(httpStatus.BAD_REQUEST, "Payment currency mismatch.");
    }
  }

  const sanitisedProvider = sanitiseGatewayPayload(provider);
  const payerReference =
    typeof provider.customerMsisdn === "string"
      ? provider.customerMsisdn
      : typeof provider.payerAccount === "string"
        ? provider.payerAccount
        : typeof provider.payerReference === "string"
          ? provider.payerReference
          : null;

  let transitioned = false;
  const updated = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`
      SELECT "id" FROM "Transaction" WHERE "id" = ${existing.id} FOR UPDATE
    `;
    const fresh = await tx.transaction.findUniqueOrThrow({ where: { id: existing.id } });
    const nextStatus = nextPaymentStatus(fresh.status, mappedStatus);

    if (fresh.status === "COMPLETED" || fresh.status === "REFUNDED") {
      return fresh;
    }

    transitioned = nextStatus !== fresh.status;
    let subscriptionId = fresh.subscriptionId;

    if (nextStatus === "COMPLETED") {
      subscriptionId = await activateSubscriptionForTransaction(
        tx,
        {
          id: fresh.id,
          planCode: fresh.planCode,
          targetTier: fresh.targetTier,
          candidateId: fresh.candidateId,
          companyId: fresh.companyId,
          gatewayPaymentId: fresh.gatewayPaymentId,
          gatewayTransactionId: provider.trxID ?? fresh.gatewayTransactionId,
          subscriptionId: fresh.subscriptionId,
        },
        now,
      );
    }

    const gatewayAddition: Record<string, unknown> = {
      provider: sanitisedProvider,
      reconciledAt: now.toISOString(),
    };
    if (adminAudit) {
      gatewayAddition.adminAudit = {
        ...adminAudit,
        at: now.toISOString(),
      };
    }

    return tx.transaction.update({
      where: { id: fresh.id },
      data: {
        status: nextStatus,
        subscriptionId,
        gatewayTransactionId: provider.trxID ?? fresh.gatewayTransactionId,
        payerReference: payerReference ?? fresh.payerReference,
        gatewayResponse: mergeGatewayJson(fresh.gatewayResponse, gatewayAddition),
        completedAt: nextStatus === "COMPLETED" ? (fresh.completedAt ?? now) : fresh.completedAt,
        failedAt: nextStatus === "FAILED" ? now : fresh.failedAt,
        cancelledAt: nextStatus === "CANCELLED" ? now : fresh.cancelledAt,
      },
    });
  });

  if (transitioned && (updated.status === "COMPLETED" || updated.status === "FAILED" || updated.status === "CANCELLED")) {
    await emitPaymentNotification({ tx: updated, status: updated.status });
    if (updated.status === "COMPLETED") {
      void generateAndEmailInvoice(updated.id).catch((err) => {
        console.warn(`[payment] Background invoice/email failed for ${updated.id}:`, err);
      });
    }
  }

  return { payment: formatPaymentView(updated), raw: updated, transitioned };
};

const getPlans = () => Object.values(PAYMENT_PLANS);

const initiatePayment = async (
  user: PaymentAuthUser,
  payload: {
    planCode: PaymentPlanCode;
    clientType?: "WEB" | "MOBILE";
    returnOrigin?: string;
  },
  headerOrigin?: string,
  deps?: PaymentServiceDeps,
) => {
  const bkash = deps?.bkash ?? bkashClient;
  const now = (deps?.clock ?? systemClock).now();
  const generateAndEmailInvoice = deps?.generateAndEmailInvoice ?? DEFAULT_INVOICE_SIDE_EFFECT;

  const plan = PAYMENT_PLANS[payload.planCode];
  if (!plan) {
    throw new AppError(httpStatus.BAD_REQUEST, "Unsupported payment plan.");
  }

  if (user.role !== plan.ownerRole) {
    throw new AppError(
      httpStatus.FORBIDDEN,
      `Only ${plan.ownerRole} accounts can purchase ${plan.name}.`,
    );
  }

  const clientType: PaymentClientType = payload.clientType === "MOBILE" ? "MOBILE" : "WEB";
  if (!plan.allowedClients.includes(clientType)) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      `${plan.name} checkout is only supported on ${plan.allowedClients.join(", ")}.`,
    );
  }

  const allowedOrigins = buildAllowedOriginSet(config.frontend_url, config.node_env);
  let returnOrigin: string | null = null;
  if (clientType === "WEB") {
    const requested = payload.returnOrigin ?? headerOrigin;
    if (payload.returnOrigin) {
      const validated = isAllowedFrontendOrigin(payload.returnOrigin, allowedOrigins);
      if (!validated) {
        throw new AppError(httpStatus.BAD_REQUEST, "Disallowed returnOrigin.");
      }
      returnOrigin = validated;
    } else {
      returnOrigin =
        isAllowedFrontendOrigin(requested, allowedOrigins) ?? config.primary_frontend_url;
    }
  }

  let candidateId: string | null = null;
  let companyId: string | null = null;
  let ownerShortId = "";

  if (plan.ownerRole === "CANDIDATE") {
    const profile = await prisma.candidateProfile.findUnique({
      where: { userId: user.userId },
      select: { id: true },
    });
    if (!profile) {
      throw new AppError(httpStatus.NOT_FOUND, "Candidate profile not found.");
    }
    candidateId = profile.id;
    ownerShortId = profile.id.slice(0, 8);
  } else {
    const recruiter = await prisma.recruiterProfile.findUnique({
      where: { userId: user.userId },
      select: { companyId: true },
    });
    if (!recruiter?.companyId) {
      throw new AppError(httpStatus.NOT_FOUND, "Company profile not found.");
    }
    companyId = recruiter.companyId;
    ownerShortId = recruiter.companyId.slice(0, 8);
  }

  const activeWhere: Prisma.TransactionWhereInput = {
    ...(candidateId ? { candidateId } : { companyId }),
    status: { in: ["UNPAID", "PENDING"] },
  };

  const existingActive = await prisma.transaction.findFirst({
    where: activeWhere,
    orderBy: { createdAt: "desc" },
  });

  if (existingActive) {
    if (existingActive.status === "PENDING") {
      const isFresh = Boolean(
        existingActive.checkoutUrl &&
          existingActive.expiresAt &&
          existingActive.expiresAt.getTime() > now.getTime(),
      );
      if (isFresh && existingActive.planCode === plan.planCode) {
        return formatPaymentView(existingActive);
      }

      // Expired or switching plan: ask bKash first so a completed payment is never double-charged.
      if (existingActive.gatewayPaymentId) {
        const provider = await bkash.queryPayment(existingActive.gatewayPaymentId);
        const providerStatus = mapProviderStatus(provider.transactionStatus);
        if (providerStatus === "COMPLETED") {
          const reconciled = await reconcileWithProviderPayload({
            paymentId: existingActive.id,
            provider,
            now,
            generateAndEmailInvoice,
          });
          return reconciled.payment;
        }
        await prisma.transaction.update({
          where: { id: existingActive.id },
          data: {
            status: providerStatus === "CANCELLED" ? "CANCELLED" : "FAILED",
            cancelledAt: providerStatus === "CANCELLED" ? now : null,
            failedAt: providerStatus === "CANCELLED" ? null : now,
            gatewayResponse: mergeGatewayJson(existingActive.gatewayResponse, {
              expiredCheck: sanitiseGatewayPayload(provider),
            }),
          },
        });
      } else {
        await prisma.transaction.update({
          where: { id: existingActive.id },
          data: { status: "FAILED", failedAt: now },
        });
      }
    } else {
      const ageMs = now.getTime() - existingActive.createdAt.getTime();
      if (ageMs < UNPAID_DRAFT_STALE_MS) {
        throw new AppError(
          httpStatus.CONFLICT,
          "A payment initiation is already in progress. Please retry in a moment.",
        );
      }
      await prisma.transaction.update({
        where: { id: existingActive.id },
        data: { status: "FAILED", failedAt: now },
      });
    }
  }

  const merchantInvoiceNumber = `TG-${ownerShortId}-${now.getTime()}`;
  let draft;
  try {
    draft = await prisma.$transaction((tx) =>
      tx.transaction.create({
        data: {
          amount: new Prisma.Decimal(plan.amountBdt.toFixed(2)),
          currency: plan.currency,
          candidateId,
          companyId,
          initiatedByUserId: user.userId,
          planCode: plan.planCode,
          targetTier: plan.targetTier,
          gateway: "BKASH",
          merchantInvoiceNumber,
          status: "UNPAID",
          description: plan.name,
          clientType,
          returnOrigin,
        },
      }),
    );
  } catch (err) {
    if (isPrismaErrorCode(err, "P2002")) {
      const racing = await prisma.transaction.findFirst({
        where: activeWhere,
        orderBy: { createdAt: "desc" },
      });
      if (racing) {
        return formatPaymentView(racing);
      }
    }
    throw err;
  }

  try {
    const created = await bkash.createPayment({
      amount: formatMoney(plan.amountBdt),
      currency: "BDT",
      merchantInvoiceNumber: draft.merchantInvoiceNumber,
      callbackURL: config.bkash_callback_url,
      payerReference: user.userId,
    });

    const updated = await prisma.transaction.update({
      where: { id: draft.id },
      data: {
        status: "PENDING",
        gatewayPaymentId: created.paymentID,
        checkoutUrl: created.bkashURL,
        initiatedAt: now,
        expiresAt: new Date(now.getTime() + CHECKOUT_SESSION_TTL_MS),
        gatewayResponse: mergeGatewayJson(draft.gatewayResponse, {
          create: sanitiseGatewayPayload(created),
        }),
      },
    });

    return formatPaymentView(updated);
  } catch (err) {
    await prisma.transaction.update({
      where: { id: draft.id },
      data: { status: "FAILED", failedAt: now },
    });
    if (err instanceof AppError) throw err;
    throw new AppError(
      httpStatus.BAD_GATEWAY,
      err instanceof Error ? err.message : "Failed to initiate bKash payment.",
    );
  }
};

const handleBkashCallback = async (
  paymentID: string,
  hintStatusRaw: unknown,
  deps?: PaymentServiceDeps,
) => {
  const bkash = deps?.bkash ?? bkashClient;
  const now = (deps?.clock ?? systemClock).now();
  const generateAndEmailInvoice = deps?.generateAndEmailInvoice ?? DEFAULT_INVOICE_SIDE_EFFECT;

  const trimmedId = paymentID.trim();
  if (!trimmedId) {
    throw new AppError(httpStatus.BAD_REQUEST, "Missing bKash paymentID.");
  }

  const existing = await prisma.transaction.findFirst({
    where: { gatewayPaymentId: trimmedId },
  });
  if (!existing) {
    throw new AppError(httpStatus.NOT_FOUND, "Payment transaction not found.");
  }

  if (existing.status === "COMPLETED" || existing.status === "REFUNDED") {
    return formatPaymentView(existing);
  }

  const hintStatus = normalizeCallbackHint(hintStatusRaw);
  let provider: BkashPaymentResult | null = null;

  if (hintStatus === "success") {
    try {
      provider = await bkash.executePayment(trimmedId);
    } catch {
      // Fall back to queryPayment below for timeouts or race conditions.
    }
  }

  // Always verify cancel/failure/fallback directly with bKash before mutating DB state.
  if (!provider?.transactionStatus) {
    provider = await bkash.queryPayment(trimmedId);
  }

  const result = await reconcileWithProviderPayload({
    paymentId: existing.id,
    provider,
    now,
    generateAndEmailInvoice,
  });

  return result.payment;
};

const getPaymentStatus = async (paymentIdOrGatewayId: string, user: PaymentAuthUser) => {
  const tx = await prisma.transaction.findFirst({
    where: {
      OR: [
        { id: paymentIdOrGatewayId },
        { gatewayPaymentId: paymentIdOrGatewayId },
        { merchantInvoiceNumber: paymentIdOrGatewayId },
      ],
    },
    include: {
      candidate: { select: { userId: true } },
      company: {
        select: {
          recruiters: { select: { userId: true } },
        },
      },
    },
  });

  if (!tx) {
    throw new AppError(httpStatus.NOT_FOUND, "Payment transaction not found.");
  }

  const isAdmin = user.role === "SYSTEM_ADMIN";
  const isCandidateOwner = tx.candidate?.userId === user.userId;
  const isCompanyMember = Boolean(
    tx.company?.recruiters.some((recruiter) => recruiter.userId === user.userId),
  );

  if (!isAdmin && !isCandidateOwner && !isCompanyMember) {
    throw new AppError(httpStatus.FORBIDDEN, "You do not have access to this payment.");
  }

  return formatPaymentView(tx);
};

const buildListWhere = (
  query: {
    status?: PaymentStatus;
    gateway?: string;
    planCode?: string;
    search?: string;
  },
  scope?: { candidateId?: string; companyId?: string },
): Prisma.TransactionWhereInput => {
  const where: Prisma.TransactionWhereInput = {};
  if (scope?.candidateId) where.candidateId = scope.candidateId;
  if (scope?.companyId) where.companyId = scope.companyId;
  if (query.status) where.status = query.status;
  if (query.gateway) where.gateway = query.gateway as Prisma.EnumPaymentGatewayFilter;
  if (query.planCode) where.planCode = query.planCode;
  if (query.search) {
    where.OR = [
      { merchantInvoiceNumber: { contains: query.search, mode: "insensitive" } },
      { gatewayPaymentId: { contains: query.search, mode: "insensitive" } },
      { gatewayTransactionId: { contains: query.search, mode: "insensitive" } },
      { description: { contains: query.search, mode: "insensitive" } },
    ];
  }
  return where;
};

const getMyPayments = async (
  user: PaymentAuthUser,
  query: {
    page: number;
    limit: number;
    status?: PaymentStatus;
    gateway?: string;
    planCode?: string;
    search?: string;
    sortBy: "createdAt" | "amount" | "status" | "completedAt";
    sortOrder: "asc" | "desc";
  },
) => {
  let scope: { candidateId?: string; companyId?: string };
  if (user.role === "CANDIDATE") {
    const profile = await prisma.candidateProfile.findUnique({
      where: { userId: user.userId },
      select: { id: true },
    });
    if (!profile) {
      throw new AppError(httpStatus.NOT_FOUND, "Candidate profile not found.");
    }
    scope = { candidateId: profile.id };
  } else {
    const recruiter = await prisma.recruiterProfile.findUnique({
      where: { userId: user.userId },
      select: { companyId: true },
    });
    if (!recruiter?.companyId) {
      throw new AppError(httpStatus.NOT_FOUND, "Company profile not found.");
    }
    scope = { companyId: recruiter.companyId };
  }

  const where = buildListWhere(query, scope);
  const skip = (query.page - 1) * query.limit;
  const orderBy = { [query.sortBy]: query.sortOrder };

  const [rows, total] = await Promise.all([
    prisma.transaction.findMany({
      where,
      skip,
      take: query.limit,
      orderBy,
    }),
    prisma.transaction.count({ where }),
  ]);

  return {
    transactions: rows.map(formatPaymentView),
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    },
  };
};

const getEntitlements = async (user: PaymentAuthUser, deps?: { clock?: Clock }) => {
  const now = (deps?.clock ?? systemClock).now();

  if (user.role === "CANDIDATE") {
    const profile = await prisma.candidateProfile.findUnique({
      where: { userId: user.userId },
      select: {
        id: true,
        subscriptionTier: true,
        githubSyncCount: true,
        githubSyncResetAt: true,
      },
    });
    if (!profile) {
      throw new AppError(httpStatus.NOT_FOUND, "Candidate profile not found.");
    }

    const tier = await syncExpiredSubscriptionsForCandidate(profile.id, now);
    const activeSubscription = await prisma.subscription.findFirst({
      where: { candidateId: profile.id, status: "ACTIVE", currentPeriodEnd: { gt: now } },
      orderBy: { currentPeriodEnd: "desc" },
    });
    const lastSubscription =
      activeSubscription || typeof prisma.subscription.findFirst !== "function"
        ? null
        : await prisma.subscription.findFirst({
            where: { candidateId: profile.id },
            orderBy: { currentPeriodEnd: "desc" },
          });

    const total = getMonthlySyncLimit(tier);
    const { nextResetDate } = getDhakaMonthDetails(now);
    const expiredWindow = !profile.githubSyncResetAt || now >= profile.githubSyncResetAt;
    const used = expiredWindow ? 0 : profile.githubSyncCount;

    return {
      ownerType: "CANDIDATE" as const,
      tier,
      activeSubscription,
      lastSubscription,
      payPerJobCreditsRemaining: 0,
      syncQuota: {
        total,
        used,
        remaining: Math.max(0, total - used),
        resetAt: expiredWindow ? nextResetDate : profile.githubSyncResetAt,
      },
    };
  }

  const recruiter = await prisma.recruiterProfile.findUnique({
    where: { userId: user.userId },
    select: { companyId: true },
  });
  if (!recruiter?.companyId) {
    throw new AppError(httpStatus.NOT_FOUND, "Company profile not found.");
  }

  const tier = await syncExpiredSubscriptionsForCompany(recruiter.companyId, now);
  const [activeSubs, activeJobsCount] = await Promise.all([
    prisma.subscription.findMany({
      where: { companyId: recruiter.companyId, status: "ACTIVE", currentPeriodEnd: { gt: now } },
      orderBy: { currentPeriodEnd: "desc" },
    }),
    prisma.job.count({
      where: { companyId: recruiter.companyId, status: "ACTIVE" },
    }),
  ]);

  const activeMonthly = activeSubs.find((sub) => isMonthlyTier(sub.tier)) ?? null;
  const payPerJobCreditsRemaining = activeSubs
    .filter((sub) => sub.tier === "PAY_PER_JOB")
    .reduce((sum, sub) => sum + sub.jobSlotCreditsRemaining, 0);

  return {
    ownerType: "COMPANY" as const,
    tier,
    activeSubscription: activeMonthly,
    payPerJobCreditsRemaining,
    jobSlots: {
      activeJobsCount,
      softLimit: getSoftActiveJobLimit(tier),
      payPerJobCreditsRemaining,
      isSoftLimitOnly: true,
    },
  };
};

const adminListTransactions = async (query: {
  page: number;
  limit: number;
  status?: PaymentStatus;
  gateway?: string;
  planCode?: string;
  search?: string;
  sortBy: "createdAt" | "amount" | "status" | "completedAt";
  sortOrder: "asc" | "desc";
}) => {
  const where = buildListWhere(query);
  const skip = (query.page - 1) * query.limit;
  const orderBy = { [query.sortBy]: query.sortOrder };

  const [rows, total] = await Promise.all([
    prisma.transaction.findMany({
      where,
      skip,
      take: query.limit,
      orderBy,
      include: {
        candidate: {
          select: { id: true, name: true, user: { select: { name: true, email: true } } },
        },
        company: { select: { id: true, name: true } },
      },
    }),
    prisma.transaction.count({ where }),
  ]);

  return {
    transactions: rows.map((row) => ({
      ...formatPaymentView(row),
      candidate: row.candidate,
      company: row.company,
    })),
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    },
  };
};

const adminGetSummary = async (deps?: { clock?: Clock }) => {
  const now = (deps?.clock ?? systemClock).now();
  const { dhakaYear, dhakaMonth } = getDhakaMonthDetails(now);
  // Asia/Dhaka is UTC+6: 1st of month 00:00 +06:00 equals (month start UTC) - 6 hours.
  const dhakaMonthStartUtc = new Date(
    Date.UTC(dhakaYear, dhakaMonth - 1, 1, 0, 0, 0) - 6 * 60 * 60 * 1000,
  );

  const [monthlyCompleted, activePaidSubscriptions, completedCount, exceptionCount] =
    await Promise.all([
      prisma.transaction.aggregate({
        where: {
          status: "COMPLETED",
          completedAt: { gte: dhakaMonthStartUtc },
        },
        _sum: { amount: true },
      }),
      prisma.subscription.count({
        where: {
          status: "ACTIVE",
          currentPeriodEnd: { gt: now },
        },
      }),
      prisma.transaction.count({ where: { status: "COMPLETED" } }),
      prisma.transaction.count({ where: { status: { in: ["FAILED", "CANCELLED"] } } }),
    ]);

  return {
    currency: "BDT",
    monthlyVerifiedRevenue: formatMoney(monthlyCompleted._sum.amount ?? 0),
    activePaidSubscriptions,
    completedTransactions: completedCount,
    exceptions: exceptionCount,
    periodStartUtc: dhakaMonthStartUtc,
  };
};

const adminReconcileTransaction = async (
  paymentId: string,
  adminUserId: string,
  justification: string,
  deps?: PaymentServiceDeps,
) => {
  const bkash = deps?.bkash ?? bkashClient;
  const now = (deps?.clock ?? systemClock).now();
  const generateAndEmailInvoice = deps?.generateAndEmailInvoice ?? DEFAULT_INVOICE_SIDE_EFFECT;

  const existing = await prisma.transaction.findUnique({ where: { id: paymentId } });
  if (!existing) {
    throw new AppError(httpStatus.NOT_FOUND, "Payment transaction not found.");
  }
  if (!existing.gatewayPaymentId) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "Transaction does not have a bKash paymentID to reconcile.",
    );
  }

  const provider = await bkash.queryPayment(existing.gatewayPaymentId);
  const result = await reconcileWithProviderPayload({
    paymentId: existing.id,
    provider,
    now,
    adminAudit: { adminUserId, justification },
    generateAndEmailInvoice,
  });

  return result.payment;
};

const adminRefundTransaction = async (
  paymentId: string,
  adminUserId: string,
  reason: string,
  deps?: PaymentServiceDeps,
) => {
  const bkash = deps?.bkash ?? bkashClient;
  const now = (deps?.clock ?? systemClock).now();

  const existing = await prisma.transaction.findUnique({ where: { id: paymentId } });
  if (!existing) {
    throw new AppError(httpStatus.NOT_FOUND, "Payment transaction not found.");
  }
  if (existing.status !== "COMPLETED") {
    throw new AppError(httpStatus.BAD_REQUEST, "Only completed payments can be refunded.");
  }
  if (!existing.gatewayPaymentId || !existing.gatewayTransactionId) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "Transaction is missing bKash paymentID or trxID required for refund.",
    );
  }

  const refundAmountStr = formatMoney(existing.amount);
  await acquireRefundLock(existing.id);

  let updated;
  try {
    const refundRes = await bkash.refundPayment({
      paymentID: existing.gatewayPaymentId,
      trxID: existing.gatewayTransactionId,
      amount: refundAmountStr,
      sku: existing.planCode,
      reason,
    });

    if (!refundRes.refundTrxID) {
      throw new AppError(httpStatus.BAD_GATEWAY, "bKash refund response missing refundTrxID.");
    }

    updated = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`
        SELECT "id" FROM "Transaction" WHERE "id" = ${existing.id} FOR UPDATE
      `;
      const fresh = await tx.transaction.findUniqueOrThrow({ where: { id: existing.id } });
      if (fresh.status !== "COMPLETED") {
        throw new AppError(httpStatus.CONFLICT, "Transaction status changed before refund commit.");
      }

      if (fresh.subscriptionId) {
        const sub =
          typeof tx.subscription.findUnique === "function"
            ? await tx.subscription.findUnique({ where: { id: fresh.subscriptionId } })
            : null;
        const plan = PAYMENT_PLANS[fresh.planCode as PaymentPlanCode];

        if (sub && isMonthlyTier(sub.tier) && plan) {
          const rolledBackEnd = new Date(
            sub.currentPeriodEnd.getTime() - plan.durationDays * DAY_MS,
          );
          if (rolledBackEnd.getTime() > now.getTime()) {
            await tx.subscription.update({
              where: { id: fresh.subscriptionId },
              data: { currentPeriodEnd: rolledBackEnd },
            });
          } else {
            await tx.subscription.update({
              where: { id: fresh.subscriptionId },
              data: {
                status: "CANCELED",
                jobSlotCreditsRemaining: 0,
                cancelAtPeriodEnd: true,
              },
            });
          }
        } else {
          await tx.subscription.update({
            where: { id: fresh.subscriptionId },
            data: {
              status: "CANCELED",
              jobSlotCreditsRemaining: 0,
              cancelAtPeriodEnd: true,
            },
          });
        }
      }

      if (fresh.candidateId) {
        await syncExpiredSubscriptionsForCandidate(fresh.candidateId, now, tx);
      } else if (fresh.companyId) {
        await syncExpiredSubscriptionsForCompany(fresh.companyId, now, tx);
      }

      return tx.transaction.update({
        where: { id: fresh.id },
        data: {
          status: "REFUNDED",
          refundTrxId: refundRes.refundTrxID,
          refundAmount: fresh.amount,
          refundReason: reason,
          refundedAt: now,
          refundedByUserId: adminUserId,
          gatewayResponse: mergeGatewayJson(fresh.gatewayResponse, {
            refund: sanitiseGatewayPayload(refundRes),
            refundAudit: { adminUserId, reason, at: now.toISOString() },
          }),
        },
      });
    });
  } finally {
    await releaseRefundLock(existing.id);
  }

  await emitPaymentNotification({ tx: updated, status: "REFUNDED" });
  return formatPaymentView(updated);
};

export const PaymentService = {
  getPlans,
  initiatePayment,
  handleBkashCallback,
  getPaymentStatus,
  getMyPayments,
  getEntitlements,
  adminListTransactions,
  adminGetSummary,
  adminReconcileTransaction,
  adminRefundTransaction,
  syncExpiredSubscriptionsForCandidate,
  syncExpiredSubscriptionsForCompany,
};
