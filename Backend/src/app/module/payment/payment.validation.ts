import { z } from "zod";
import { CANDIDATE_PREMIUM_PLAN } from "./payment.interface";

const createBkashPaymentZodSchema = z.object({
  plan: z.literal(CANDIDATE_PREMIUM_PLAN),
  platform: z.enum(["web", "mobile"]).default("web"),
});

const listTransactionsQueryZodSchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  status: z.enum(["PENDING", "SUCCESS", "FAILED", "REFUNDED"]).optional(),
  gateway: z.enum(["STRIPE", "SSLCOMMERZ", "BKASH"]).optional(),
  candidateId: z.string().min(1).optional(),
  companyId: z.string().min(1).optional(),
});

export const PaymentValidation = {
  createBkashPaymentZodSchema,
  listTransactionsQueryZodSchema,
};
