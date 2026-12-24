import type { Request, Response } from "express";
import httpStatus from "http-status";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import { buildPaymentRedirectUrl, PaymentService } from "./payment.service";

const createBkashPayment = catchAsync(async (req: Request, res: Response) => {
  const result = await PaymentService.createBkashCheckout(req.user!.userId, req.body);

  sendResponse(res, {
    statusCode: httpStatus.CREATED,
    success: true,
    message: "bKash checkout session created.",
    data: result,
  });
});

const bkashCallback = async (req: Request, res: Response) => {
  try {
    const result = await PaymentService.handleBkashCallback({
      paymentID: typeof req.query.paymentID === "string" ? req.query.paymentID : undefined,
      status: typeof req.query.status === "string" ? req.query.status : undefined,
    });
    res.redirect(result.redirectUrl);
  } catch (err) {
    console.error("[payment] bKash callback failed unexpectedly:", err);
    res.redirect(buildPaymentRedirectUrl("web", "failed"));
  }
};

const listTransactions = catchAsync(async (req: Request, res: Response) => {
  const result = await PaymentService.listTransactions(req.user!, req.query);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Transactions retrieved successfully.",
    data: {
      transactions: result.transactions,
      subscription: result.subscription,
    },
    meta: result.meta,
  });
});

const downloadReceipt = catchAsync(async (req: Request, res: Response) => {
  const { buffer, filename } = await PaymentService.generateTransactionReceipt(
    req.user!,
    req.params.id as string,
  );

  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("Content-Length", String(buffer.length));
  res.status(httpStatus.OK).send(buffer);
});

export const PaymentController = {
  createBkashPayment,
  bkashCallback,
  listTransactions,
  downloadReceipt,
};
