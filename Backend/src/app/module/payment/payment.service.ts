import crypto from "crypto";
import httpStatus from "http-status";
import config from "../../config";
import { bkashClient, type IBkashPaymentStatusResult } from "../../lib/bkash";
import { transporter } from "../../lib/nodemailer";
import { prisma } from "../../lib/prisma";
import { generatePaymentReceiptPdf, maskPayerAccount } from "../../lib/receiptPdf";
import { redisClient } from "../../lib/redis";
import { AppError } from "../../utils/AppError";
import { buildMobileRedirect } from "../auth/auth.helpers";
import {
  BKASH_PAYMENT_CONTEXT_PREFIX,
  BKASH_PAYMENT_CONTEXT_TTL_SECONDS,
  CANDIDATE_PREMIUM_CURRENCY,
  CANDIDATE_PREMIUM_DURATION_DAYS,
  CANDIDATE_PREMIUM_LABEL,
  CANDIDATE_PREMIUM_PRICE_BDT,
  type IBkashPaymentContext,
  type ICreateBkashPaymentPayload,
  type IListTransactionsFilter,
  type IParsedTransactionDescription,
  type IPaymentRequester,
  type TCheckoutPlatform,
} from "./payment.interface";
import { PaymentValidation } from "./payment.validation";

const MS_PER_DAY = 24 * 60 * 60 * 1000;

const paymentContextKey = (paymentID: string) =>
  `${BKASH_PAYMENT_CONTEXT_PREFIX}${paymentID}`;

// shortcut: invoice metadata, masked wallet, and billing period are encoded in Transaction.description to avoid a Prisma migration; move to dedicated columns when querying by invoice/wallet is needed.
export const encodeTransactionDescription = (meta: {
  planLabel: string;
  invoiceNumber: string;
  payerAccount?: string | null;
  periodStart?: Date | null;
  periodEnd?: Date | null;
}): string => {
  const parts = [meta.planLabel, `inv:${meta.invoiceNumber}`];
  const masked = maskPayerAccount(meta.payerAccount);
  if (masked) {
    parts.push(`wallet:${masked}`);
  }
  if (meta.periodStart && meta.periodEnd) {
    parts.push(`period:${meta.periodStart.toISOString()}..${meta.periodEnd.toISOString()}`);
  }
  return parts.join(" | ");
};

export const parseTransactionDescription = (
  description: string,
): IParsedTransactionDescription => {
  const segments = description.split("|").map((s) => s.trim());
  const planLabel = segments[0] || CANDIDATE_PREMIUM_LABEL;
  let invoiceNumber: string | null = null;
  let payerAccount: string | null = null;
  let periodStart: Date | null = null;
  let periodEnd: Date | null = null;

  for (const segment of segments.slice(1)) {
    if (segment.startsWith("inv:")) {
      invoiceNumber = segment.slice(4).trim() || null;
    } else if (segment.startsWith("wallet:")) {
      payerAccount = segment.slice(7).trim() || null;
    } else if (segment.startsWith("period:")) {
      const [rawStart, rawEnd] = segment.slice(7).split("..");
      const parsedStart = rawStart ? new Date(rawStart) : null;
      const parsedEnd = rawEnd ? new Date(rawEnd) : null;
      if (parsedStart && !Number.isNaN(parsedStart.getTime())) {
        periodStart = parsedStart;
      }
      if (parsedEnd && !Number.isNaN(parsedEnd.getTime())) {
        periodEnd = parsedEnd;
      }
    }
  }

  return { planLabel, invoiceNumber, payerAccount, periodStart, periodEnd };
};

export const buildPaymentRedirectUrl = (
  platform: TCheckoutPlatform,
  status: "success" | "cancelled" | "failed",
  transactionId?: string,
): string => {
  if (platform === "mobile") {
    return buildMobileRedirect(config.mobile_payment_callback_url, {
      status,
      ...(transactionId ? { tx: transactionId } : {}),
    });
  }

  const url = new URL(`${config.primary_frontend_url}/candidate/subscription`);
  url.searchParams.set("payment", status);
  if (transactionId) {
    url.searchParams.set("tx", transactionId);
  }
  return url.toString();
};

const isTimeoutOrNetworkError = (err: unknown): boolean => {
  if (err instanceof AppError) return false;
  if (err instanceof Error) {
    if (err.name === "TimeoutError" || err.name === "AbortError") return true;
    if (err instanceof TypeError) return true;
  }
  return false;
};

const markTransactionFailedIfPending = async (transactionId: string): Promise<void> => {
  await prisma.transaction.updateMany({
    where: { id: transactionId, status: "PENDING" },
    data: { status: "FAILED" },
  });
};

const sendReceiptEmailBestEffort = async (opts: {
  to: string;
  invoiceNumber: string;
  filename: string;
  pdfBuffer: Buffer;
  amount: number;
  currency: string;
  trxID: string;
}): Promise<void> => {
  if (!config.smtp_user || !config.smtp_password || !opts.to) return;
  try {
    await transporter.sendMail({
      from: config.email_sender,
      to: opts.to,
      subject: `TalentGraph Receipt — ${opts.invoiceNumber}`,
      text:
        `Thank you for subscribing to ${CANDIDATE_PREMIUM_LABEL}.\n\n` +
        `Invoice ID: ${opts.invoiceNumber}\n` +
        `Amount: ${opts.currency} ${opts.amount.toFixed(2)}\n` +
        `Gateway: bKash\n` +
        `bKash trxID: ${opts.trxID}\n\n` +
        `Your PDF receipt is attached.`,
      attachments: [
        {
          filename: opts.filename,
          content: opts.pdfBuffer,
          contentType: "application/pdf",
        },
      ],
    });
  } catch (err) {
    console.warn(`[payment] Best-effort receipt email failed for ${opts.to}:`, err);
  }
};

const resolveInvoiceNumber = (
  parsed: IParsedTransactionDescription,
  transactionId: string,
): string => parsed.invoiceNumber ?? `TG-${transactionId.slice(0, 8).toUpperCase()}`;

const sanitizeFilenamePart = (value: string): string =>
  value.replace(/[^a-zA-Z0-9_-]/g, "");

const createBkashCheckout = async (
  userId: string,
  payload: ICreateBkashPaymentPayload,
) => {
  const candidate = await prisma.candidateProfile.findUnique({
    where: { userId },
  });

  if (!candidate) {
    throw new AppError(httpStatus.NOT_FOUND, "Candidate profile not found.");
  }

  const now = new Date();
  const latestPremiumSub = await prisma.subscription.findFirst({
    where: { candidateId: candidate.id, tier: "PREMIUM" },
    orderBy: { currentPeriodEnd: "desc" },
  });

  const hasActivePremium = latestPremiumSub
    ? latestPremiumSub.status === "ACTIVE" && latestPremiumSub.currentPeriodEnd > now
    : candidate.subscriptionTier === "PREMIUM";

  if (hasActivePremium) {
    throw new AppError(
      httpStatus.CONFLICT,
      "You already have an active Candidate Premium subscription.",
    );
  }

  const merchantInvoiceNumber = `TG-${Date.now()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
  const description = encodeTransactionDescription({
    planLabel: CANDIDATE_PREMIUM_LABEL,
    invoiceNumber: merchantInvoiceNumber,
  });

  const transaction = await prisma.transaction.create({
    data: {
      amount: CANDIDATE_PREMIUM_PRICE_BDT,
      currency: CANDIDATE_PREMIUM_CURRENCY,
      candidateId: candidate.id,
      gateway: "BKASH",
      gatewayTransactionId: merchantInvoiceNumber,
      status: "PENDING",
      description,
    },
  });

  let createdPayment: { paymentID: string; bkashURL: string };
  try {
    createdPayment = await bkashClient.createBkashPayment({
      amount: CANDIDATE_PREMIUM_PRICE_BDT,
      merchantInvoiceNumber,
      payerReference: candidate.id,
      callbackURL: config.bkash_callback_url,
    });
  } catch (err) {
    await markTransactionFailedIfPending(transaction.id).catch((updateErr) => {
      console.warn("[payment] Failed to mark transaction FAILED after bKash create error:", updateErr);
    });
    throw err;
  }

  // Store paymentID on the PENDING row so callback lookup works even if Redis misses.
  await prisma.transaction.update({
    where: { id: transaction.id },
    data: { gatewayTransactionId: createdPayment.paymentID },
  });

  const context: IBkashPaymentContext = {
    transactionId: transaction.id,
    userId,
    candidateId: candidate.id,
    platform: payload.platform,
    merchantInvoiceNumber,
  };

  try {
    await redisClient.set(paymentContextKey(createdPayment.paymentID), JSON.stringify(context), {
      EX: BKASH_PAYMENT_CONTEXT_TTL_SECONDS,
    });
  } catch (err) {
    console.warn("[payment] Failed to cache bKash payment context in Redis:", err);
  }

  return {
    paymentID: createdPayment.paymentID,
    bkashURL: createdPayment.bkashURL,
    transactionId: transaction.id,
  };
};

const handleBkashCallback = async (query: {
  paymentID?: string;
  status?: string;
}): Promise<{ redirectUrl: string }> => {
  const paymentID = typeof query.paymentID === "string" ? query.paymentID.trim() : "";
  const callbackStatus =
    typeof query.status === "string" ? query.status.trim().toLowerCase() : "";

  if (!paymentID) {
    return { redirectUrl: buildPaymentRedirectUrl("web", "failed") };
  }

  let context: IBkashPaymentContext | null = null;
  try {
    const rawContext = await redisClient.get(paymentContextKey(paymentID));
    if (rawContext) {
      context = JSON.parse(rawContext) as IBkashPaymentContext;
    }
  } catch (err) {
    console.warn("[payment] Redis unavailable while reading bKash payment context:", err);
  }

  let transaction = context?.transactionId
    ? await prisma.transaction.findUnique({
        where: { id: context.transactionId },
        include: { candidate: { include: { user: true } } },
      })
    : null;

  if (!transaction) {
    transaction = await prisma.transaction.findUnique({
      where: { gatewayTransactionId: paymentID },
      include: { candidate: { include: { user: true } } },
    });
  }

  if (!transaction) {
    const existingSub = await prisma.subscription.findFirst({
      where: { gatewaySubscriptionId: paymentID },
      orderBy: { updatedAt: "desc" },
    });
    if (existingSub?.candidateId) {
      transaction = await prisma.transaction.findFirst({
        where: { candidateId: existingSub.candidateId, status: "SUCCESS", gateway: "BKASH" },
        include: { candidate: { include: { user: true } } },
        orderBy: { createdAt: "desc" },
      });
    }
  }

  const platform: TCheckoutPlatform = context?.platform === "mobile" ? "mobile" : "web";

  if (!transaction || !transaction.candidate) {
    return { redirectUrl: buildPaymentRedirectUrl(platform, "failed") };
  }

  // Idempotent fast-path: repeated callback after success never re-executes bKash or mutates DB.
  if (transaction.status === "SUCCESS") {
    return { redirectUrl: buildPaymentRedirectUrl(platform, "success", transaction.id) };
  }

  if (callbackStatus !== "success") {
    await markTransactionFailedIfPending(transaction.id);
    const redirectStatus =
      callbackStatus === "cancel" || callbackStatus === "cancelled"
        ? "cancelled"
        : "failed";
    return {
      redirectUrl: buildPaymentRedirectUrl(platform, redirectStatus, transaction.id),
    };
  }

  let bkashResult: IBkashPaymentStatusResult;
  try {
    bkashResult = await bkashClient.executeBkashPayment(paymentID);
  } catch (err) {
    if (!isTimeoutOrNetworkError(err)) {
      console.warn("[payment] bKash execute payment failed:", err);
      await markTransactionFailedIfPending(transaction.id);
      return { redirectUrl: buildPaymentRedirectUrl(platform, "failed", transaction.id) };
    }
    try {
      bkashResult = await bkashClient.queryBkashPayment(paymentID);
    } catch (queryErr) {
      console.warn("[payment] bKash query fallback failed:", queryErr);
      await markTransactionFailedIfPending(transaction.id);
      return { redirectUrl: buildPaymentRedirectUrl(platform, "failed", transaction.id) };
    }
  }

  const paidAmount = Number(bkashResult.amount);
  const currencyOk =
    !bkashResult.currency || bkashResult.currency.toUpperCase() === CANDIDATE_PREMIUM_CURRENCY;
  const isVerified =
    bkashResult.transactionStatus === "Completed" &&
    Boolean(bkashResult.trxID) &&
    Number.isFinite(paidAmount) &&
    paidAmount === CANDIDATE_PREMIUM_PRICE_BDT &&
    paidAmount === transaction.amount &&
    currencyOk;

  if (!isVerified) {
    await markTransactionFailedIfPending(transaction.id);
    return { redirectUrl: buildPaymentRedirectUrl(platform, "failed", transaction.id) };
  }

  const parsedDesc = parseTransactionDescription(transaction.description);
  const invoiceNumber =
    context?.merchantInvoiceNumber ||
    parsedDesc.invoiceNumber ||
    bkashResult.merchantInvoiceNumber ||
    resolveInvoiceNumber(parsedDesc, transaction.id);
  const maskedWallet = maskPayerAccount(bkashResult.customerMsisdn);
  const periodStart = bkashResult.paymentExecuteTime
    ? new Date(bkashResult.paymentExecuteTime)
    : new Date();
  const validPeriodStart = Number.isNaN(periodStart.getTime()) ? new Date() : periodStart;
  const periodEnd = new Date(
    validPeriodStart.getTime() + CANDIDATE_PREMIUM_DURATION_DAYS * MS_PER_DAY,
  );
  const updatedDescription = encodeTransactionDescription({
    planLabel: CANDIDATE_PREMIUM_LABEL,
    invoiceNumber,
    payerAccount: maskedWallet,
    periodStart: validPeriodStart,
    periodEnd,
  });

  const candidateId = context?.candidateId || transaction.candidate.id;
  const userId = context?.userId || transaction.candidate.userId;

  const txOutcome = await prisma.$transaction(async (tx) => {
    const claimed = await tx.transaction.updateMany({
      where: { id: transaction.id, status: "PENDING" },
      data: {
        status: "SUCCESS",
        gatewayTransactionId: bkashResult.trxID,
        description: updatedDescription,
      },
    });

    if (claimed.count === 0) {
      return { alreadyProcessed: true };
    }

    const existingSub = await tx.subscription.findFirst({
      where: { candidateId },
      orderBy: { updatedAt: "desc" },
    });

    if (existingSub) {
      await tx.subscription.update({
        where: { id: existingSub.id },
        data: {
          tier: "PREMIUM",
          status: "ACTIVE",
          gateway: "BKASH",
          gatewaySubscriptionId: paymentID,
          currentPeriodStart: validPeriodStart,
          currentPeriodEnd: periodEnd,
          cancelAtPeriodEnd: false,
        },
      });
    } else {
      await tx.subscription.create({
        data: {
          tier: "PREMIUM",
          status: "ACTIVE",
          candidateId,
          gateway: "BKASH",
          gatewaySubscriptionId: paymentID,
          currentPeriodStart: validPeriodStart,
          currentPeriodEnd: periodEnd,
          cancelAtPeriodEnd: false,
        },
      });
    }

    await tx.candidateProfile.update({
      where: { id: candidateId },
      data: { subscriptionTier: "PREMIUM" },
    });

    await tx.notification.create({
      data: {
        userId,
        category: "BILLING",
        title: "Candidate Premium Activated",
        message: `Your ${CANDIDATE_PREMIUM_LABEL} subscription (${CANDIDATE_PREMIUM_CURRENCY} ${CANDIDATE_PREMIUM_PRICE_BDT.toFixed(2)}) is now active via bKash.`,
        targetUrl: "/candidate/subscription",
      },
    });

    return { alreadyProcessed: false };
  });

  if (!txOutcome.alreadyProcessed) {
    const buyerEmail = transaction.candidate.user?.email ?? "";
    const buyerName = transaction.candidate.user?.name || transaction.candidate.name;
    const filename = `TalentGraph-Receipt-${sanitizeFilenamePart(transaction.id)}.pdf`;

    // Strictly outside the DB transaction: best-effort receipt email with generated PDF.
    void generatePaymentReceiptPdf({
      invoiceNumber,
      status: "PAID",
      paidAt: validPeriodStart,
      buyerName,
      buyerEmail,
      planLabel: CANDIDATE_PREMIUM_LABEL,
      periodStart: validPeriodStart,
      periodEnd,
      gateway: "BKASH",
      gatewayTransactionId: bkashResult.trxID,
      payerAccount: maskedWallet,
      amount: transaction.amount,
      currency: transaction.currency,
    })
      .then((pdfBuffer) =>
        sendReceiptEmailBestEffort({
          to: buyerEmail,
          invoiceNumber,
          filename,
          pdfBuffer,
          amount: transaction.amount,
          currency: transaction.currency,
          trxID: bkashResult.trxID,
        }),
      )
      .catch((err) => {
        console.warn("[payment] Failed to generate receipt PDF for email:", err);
      });
  }

  return { redirectUrl: buildPaymentRedirectUrl(platform, "success", transaction.id) };
};

const listTransactions = async (
  requester: IPaymentRequester,
  filters: IListTransactionsFilter,
) => {
  const parsed = PaymentValidation.listTransactionsQueryZodSchema.safeParse(filters);
  if (!parsed.success) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      parsed.error.issues[0]?.message || "Invalid transaction query parameters.",
    );
  }

  const page = parsed.data.page ?? 1;
  const limit = parsed.data.limit ?? 20;
  const skip = (page - 1) * limit;
  const where: Record<string, unknown> = {};

  if (parsed.data.status) where.status = parsed.data.status;
  if (parsed.data.gateway) where.gateway = parsed.data.gateway;

  let subscription = null;

  if (requester.role === "CANDIDATE") {
    const candidate = await prisma.candidateProfile.findUnique({
      where: { userId: requester.userId },
      select: { id: true, subscriptionTier: true },
    });
    if (!candidate) {
      throw new AppError(httpStatus.NOT_FOUND, "Candidate profile not found.");
    }
    where.candidateId = candidate.id;
    subscription = await prisma.subscription.findFirst({
      where: { candidateId: candidate.id },
      orderBy: { updatedAt: "desc" },
    });
  } else if (requester.role === "RECRUITER") {
    const recruiter = await prisma.recruiterProfile.findUnique({
      where: { userId: requester.userId },
      select: { companyId: true },
    });
    if (!recruiter) {
      throw new AppError(httpStatus.NOT_FOUND, "Recruiter profile not found.");
    }
    where.companyId = recruiter.companyId;
    subscription = await prisma.subscription.findFirst({
      where: { companyId: recruiter.companyId },
      orderBy: { updatedAt: "desc" },
    });
  } else if (requester.role === "SYSTEM_ADMIN") {
    if (parsed.data.candidateId) where.candidateId = parsed.data.candidateId;
    if (parsed.data.companyId) where.companyId = parsed.data.companyId;
  } else {
    throw new AppError(httpStatus.FORBIDDEN, "Forbidden: unable to list transactions.");
  }

  const [rows, total] = await Promise.all([
    prisma.transaction.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: "desc" },
    }),
    prisma.transaction.count({ where }),
  ]);

  const transactions = rows.map((row) => {
    const meta = parseTransactionDescription(row.description);
    return {
      ...row,
      invoiceNumber: resolveInvoiceNumber(meta, row.id),
      payerAccount: meta.payerAccount,
    };
  });

  return {
    transactions,
    subscription,
    meta: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};

const generateTransactionReceipt = async (
  requester: IPaymentRequester,
  transactionId: string,
): Promise<{ buffer: Buffer; filename: string }> => {
  const transaction = await prisma.transaction.findUnique({
    where: { id: transactionId },
    include: {
      candidate: {
        include: {
          user: { select: { id: true, name: true, email: true } },
          subscriptions: { orderBy: { updatedAt: "desc" }, take: 1 },
        },
      },
      company: {
        include: {
          recruiters: {
            include: { user: { select: { id: true, name: true, email: true } } },
            take: 1,
          },
          subscriptions: { orderBy: { updatedAt: "desc" }, take: 1 },
        },
      },
    },
  });

  if (!transaction) {
    throw new AppError(httpStatus.NOT_FOUND, "Transaction not found.");
  }

  if (requester.role !== "SYSTEM_ADMIN") {
    if (requester.role === "CANDIDATE") {
      if (transaction.candidate?.userId !== requester.userId) {
        throw new AppError(
          httpStatus.FORBIDDEN,
          "Forbidden: you do not have permission to access this receipt.",
        );
      }
    } else if (requester.role === "RECRUITER") {
      const recruiter = await prisma.recruiterProfile.findUnique({
        where: { userId: requester.userId },
        select: { companyId: true },
      });
      if (!recruiter || recruiter.companyId !== transaction.companyId) {
        throw new AppError(
          httpStatus.FORBIDDEN,
          "Forbidden: you do not have permission to access this receipt.",
        );
      }
    } else {
      throw new AppError(
        httpStatus.FORBIDDEN,
        "Forbidden: you do not have permission to access this receipt.",
      );
    }
  }

  if (transaction.status !== "SUCCESS") {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "Receipts are only available for completed transactions.",
    );
  }

  const meta = parseTransactionDescription(transaction.description);
  const invoiceNumber = resolveInvoiceNumber(meta, transaction.id);
  const latestSub =
    transaction.candidate?.subscriptions?.[0] ??
    transaction.company?.subscriptions?.[0] ??
    null;

  const periodStart = meta.periodStart ?? latestSub?.currentPeriodStart ?? transaction.createdAt;
  const periodEnd =
    meta.periodEnd ??
    latestSub?.currentPeriodEnd ??
    new Date(periodStart.getTime() + CANDIDATE_PREMIUM_DURATION_DAYS * MS_PER_DAY);

  const buyerName =
    transaction.candidate?.user?.name ||
    transaction.candidate?.name ||
    transaction.company?.name ||
    transaction.company?.recruiters?.[0]?.user?.name ||
    "TalentGraph User";
  const buyerEmail =
    transaction.candidate?.user?.email ||
    transaction.company?.recruiters?.[0]?.user?.email ||
    "";

  const buffer = await generatePaymentReceiptPdf({
    invoiceNumber,
    status: "PAID",
    paidAt: transaction.createdAt,
    buyerName,
    buyerEmail,
    planLabel: meta.planLabel,
    periodStart,
    periodEnd,
    gateway: transaction.gateway,
    gatewayTransactionId: transaction.gatewayTransactionId,
    payerAccount: meta.payerAccount,
    amount: transaction.amount,
    currency: transaction.currency,
  });

  const filename = `TalentGraph-Receipt-${sanitizeFilenamePart(transaction.id)}.pdf`;
  return { buffer, filename };
};

export const PaymentService = {
  createBkashCheckout,
  handleBkashCallback,
  listTransactions,
  generateTransactionReceipt,
};
