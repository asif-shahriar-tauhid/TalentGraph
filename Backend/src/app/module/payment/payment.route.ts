import { Router } from "express";
import { auth } from "../../middleware/checkAuth";
import { validateRequest } from "../../middleware/validateRequest";
import { PaymentController } from "./payment.controller";
import { PaymentValidation } from "./payment.validation";

const router = Router();

// Public plan catalog and single static bKash callback route
router.get("/plans", PaymentController.getPlans);
router.get("/bkash/callback", PaymentController.bkashCallbackGet);
router.post("/bkash/callback", PaymentController.bkashCallbackPost);

// Authenticated customer endpoints
router.post(
  "/initiate",
  auth("CANDIDATE", "RECRUITER"),
  validateRequest(PaymentValidation.initiatePaymentZodSchema),
  PaymentController.initiate,
);
router.get(
  "/my-payments",
  auth("CANDIDATE", "RECRUITER", "SUB_RECRUITER"),
  PaymentController.getMyPayments,
);
router.get(
  "/entitlements",
  auth("CANDIDATE", "RECRUITER", "SUB_RECRUITER"),
  PaymentController.getEntitlements,
);

// System Admin endpoints (placed before /:paymentId param routes)
router.get(
  "/admin/transactions",
  auth("SYSTEM_ADMIN"),
  PaymentController.adminListTransactions,
);
router.get(
  "/admin/summary",
  auth("SYSTEM_ADMIN"),
  PaymentController.adminGetSummary,
);
router.post(
  "/admin/transactions/:paymentId/reconcile",
  auth("SYSTEM_ADMIN"),
  validateRequest(PaymentValidation.adminReconcileZodSchema),
  PaymentController.adminReconcile,
);
router.post(
  "/admin/transactions/:paymentId/refund",
  auth("SYSTEM_ADMIN"),
  validateRequest(PaymentValidation.adminRefundZodSchema),
  PaymentController.adminRefund,
);

// Single payment status & invoice retrieval
router.get(
  "/:paymentId/status",
  auth("CANDIDATE", "RECRUITER", "SUB_RECRUITER", "SYSTEM_ADMIN"),
  PaymentController.getStatus,
);
router.get(
  "/:paymentId/invoice",
  auth("CANDIDATE", "RECRUITER", "SUB_RECRUITER", "SYSTEM_ADMIN"),
  PaymentController.getInvoice,
);

export const PaymentRoutes = router;
