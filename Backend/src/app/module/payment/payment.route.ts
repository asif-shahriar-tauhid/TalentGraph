import { Router } from "express";
import { auth } from "../../middleware/checkAuth";
import { validateRequest } from "../../middleware/validateRequest";
import { PaymentController } from "./payment.controller";
import { PaymentValidation } from "./payment.validation";

const router = Router();

router.post(
  "/bkash/create",
  auth("CANDIDATE"),
  validateRequest(PaymentValidation.createBkashPaymentZodSchema),
  PaymentController.createBkashPayment,
);

router.get("/bkash/callback", PaymentController.bkashCallback);

router.get(
  "/transactions",
  auth("CANDIDATE", "RECRUITER", "SYSTEM_ADMIN"),
  PaymentController.listTransactions,
);

router.get(
  "/transactions/:id/receipt.pdf",
  auth("CANDIDATE", "RECRUITER", "SYSTEM_ADMIN"),
  PaymentController.downloadReceipt,
);

export const PaymentRoutes = router;
