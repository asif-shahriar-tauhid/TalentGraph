import type { Request, Response } from "express";
import httpStatus from "http-status";
import config from "../../config";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../utils/AppError";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import { getInvoicePdf, getOrCreateInvoice } from "./payment.invoice";
import { buildAllowedOriginSet, isAllowedFrontendOrigin } from "./payment.plans";
import { PaymentService } from "./payment.service";
import { PaymentValidation } from "./payment.validation";

const appendParams = (baseUrl: string, params: Record<string, string | undefined>): string => {
  const url = new URL(baseUrl);
  for (const [key, value] of Object.entries(params)) {
    if (value) url.searchParams.set(key, value);
  }
  return url.toString();
};

const getPlans = catchAsync(async (_req: Request, res: Response) => {
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Payment plans retrieved successfully.",
    data: PaymentService.getPlans(),
  });
});

const initiate = catchAsync(async (req: Request, res: Response) => {
  const headerOrigin =
    typeof req.headers.origin === "string"
      ? req.headers.origin
      : typeof req.headers.referer === "string"
        ? req.headers.referer
        : undefined;

  const result = await PaymentService.initiatePayment(req.user!, req.body, headerOrigin);
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "bKash checkout session initialized.",
    data: result,
  });
});

const bkashCallbackGet = catchAsync(async (req: Request, res: Response) => {
  const paymentID = typeof req.query.paymentID === "string" ? req.query.paymentID : "";
  const hintStatus = req.query.status;

  const allowedOrigins = buildAllowedOriginSet(config.frontend_url, config.node_env);
  const existing = paymentID
    ? await prisma.transaction.findFirst({
        where: { gatewayPaymentId: paymentID.trim() },
        select: { id: true, clientType: true, returnOrigin: true, planCode: true },
      })
    : null;

  const buildRedirectUrl = (params: { paymentId?: string; status: string; plan?: string; error?: string }) => {
    if (existing?.clientType === "MOBILE") {
      return appendParams(config.mobile_payment_callback_url, params);
    }
    const safeOrigin =
      isAllowedFrontendOrigin(existing?.returnOrigin, allowedOrigins) ??
      config.primary_frontend_url;
    return appendParams(`${safeOrigin}/billing/result`, params);
  };

  try {
    const result = await PaymentService.handleBkashCallback(paymentID, hintStatus);
    res.redirect(
      302,
      buildRedirectUrl({
        paymentId: result.paymentId,
        status: result.status,
        plan: result.planCode,
      }),
    );
  } catch (err) {
    console.warn("[payment] GET callback reconciliation failed:", err);
    res.redirect(
      302,
      buildRedirectUrl({
        paymentId: existing?.id,
        status: "FAILED",
        plan: existing?.planCode,
        error: "reconciliation_failed",
      }),
    );
  }
});

const bkashCallbackPost = catchAsync(async (req: Request, res: Response) => {
  const paymentID =
    typeof req.body?.paymentID === "string"
      ? req.body.paymentID
      : typeof req.query.paymentID === "string"
        ? req.query.paymentID
        : "";
  const hintStatus = req.body?.status ?? req.query.status;

  const result = await PaymentService.handleBkashCallback(paymentID, hintStatus);
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "bKash payment callback reconciled.",
    data: result,
  });
});

const getStatus = catchAsync(async (req: Request, res: Response) => {
  const paymentId = String(req.params.paymentId ?? "");
  const result = await PaymentService.getPaymentStatus(paymentId, req.user!);
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Payment status retrieved successfully.",
    data: result,
  });
});

const getMyPayments = catchAsync(async (req: Request, res: Response) => {
  const parsed = PaymentValidation.listPaymentsQueryZodSchema.safeParse(req.query);
  if (!parsed.success) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      parsed.error.issues[0]?.message || "Invalid query parameters.",
    );
  }
  const result = await PaymentService.getMyPayments(req.user!, parsed.data);
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Payment history retrieved successfully.",
    data: result.transactions,
    meta: result.meta,
  });
});

const getEntitlements = catchAsync(async (req: Request, res: Response) => {
  const result = await PaymentService.getEntitlements(req.user!);
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Subscription entitlements retrieved successfully.",
    data: result,
  });
});

const wantsPdfInvoice = (req: Pick<Request, "query" | "headers">): boolean => {
  if (req.query?.download === "1") return true;

  const accept = req.headers?.accept;
  if (typeof accept !== "string" || !accept.toLowerCase().includes("application/pdf")) {
    return false;
  }

  let pdf: { q: number; index: number } | null = null;
  let json: { q: number; index: number } | null = null;

  const ranges = accept.split(",");
  for (let i = 0; i < ranges.length; i += 1) {
    const parts = ranges[i]!.split(";").map((part) => part.trim().toLowerCase());
    const mediaType = parts[0];
    if (mediaType !== "application/pdf" && mediaType !== "application/json") continue;

    let q = 1;
    for (let j = 1; j < parts.length; j += 1) {
      const match = parts[j]!.match(/^q=([0-9.]+)$/);
      if (match) {
        const parsed = Number(match[1]);
        if (Number.isFinite(parsed)) q = parsed;
      }
    }

    if (mediaType === "application/pdf") {
      if (!pdf || q > pdf.q) pdf = { q, index: i };
    } else if (!json || q > json.q) {
      json = { q, index: i };
    }
  }

  if (!pdf || pdf.q <= 0) return false;
  if (!json || json.q <= 0) return true;
  return pdf.q > json.q || (pdf.q === json.q && pdf.index < json.index);
};

const getInvoice = catchAsync(async (req: Request, res: Response) => {
  const paymentId = String(req.params.paymentId ?? "");
  if (wantsPdfInvoice(req)) {
    const { filename, pdfBuffer } = await getInvoicePdf(paymentId, req.user!);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.setHeader("Content-Length", String(pdfBuffer.length));
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "no-store");
    res.status(httpStatus.OK).send(pdfBuffer);
    return;
  }

  const result = await getOrCreateInvoice(paymentId, req.user!);
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Payment invoice retrieved successfully.",
    data: result,
  });
});

const adminListTransactions = catchAsync(async (req: Request, res: Response) => {
  const parsed = PaymentValidation.listPaymentsQueryZodSchema.safeParse(req.query);
  if (!parsed.success) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      parsed.error.issues[0]?.message || "Invalid query parameters.",
    );
  }
  const result = await PaymentService.adminListTransactions(parsed.data);
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Admin payment ledger retrieved successfully.",
    data: result.transactions,
    meta: result.meta,
  });
});

const adminGetSummary = catchAsync(async (_req: Request, res: Response) => {
  const result = await PaymentService.adminGetSummary();
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Payment summary retrieved successfully.",
    data: result,
  });
});

const adminReconcile = catchAsync(async (req: Request, res: Response) => {
  const paymentId = String(req.params.paymentId ?? "");
  const result = await PaymentService.adminReconcileTransaction(
    paymentId,
    req.user!.userId,
    req.body.justification,
  );
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Transaction reconciled with bKash.",
    data: result,
  });
});

const adminRefund = catchAsync(async (req: Request, res: Response) => {
  const paymentId = String(req.params.paymentId ?? "");
  const result = await PaymentService.adminRefundTransaction(
    paymentId,
    req.user!.userId,
    req.body.reason,
  );
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Payment refunded and linked entitlement revoked.",
    data: result,
  });
});

export const PaymentController = {
  getPlans,
  initiate,
  bkashCallbackGet,
  bkashCallbackPost,
  getStatus,
  getMyPayments,
  getEntitlements,
  getInvoice,
  adminListTransactions,
  adminGetSummary,
  adminReconcile,
  adminRefund,
};
