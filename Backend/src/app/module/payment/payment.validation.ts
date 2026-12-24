import { z } from "zod";
import { PAYMENT_PLAN_CODES } from "./payment.plans";

const planCodeEnum = z.enum(
  PAYMENT_PLAN_CODES as [
    "CANDIDATE_PREMIUM",
    "RECRUITER_STARTER",
    "RECRUITER_GROWTH",
    "RECRUITER_PAY_PER_JOB",
  ],
);

const initiatePaymentZodSchema = z.object({
  planCode: planCodeEnum,
  clientType: z.enum(["WEB", "MOBILE"]).optional().default("WEB"),
  returnOrigin: z.string().url().optional(),
});

const listPaymentsQueryZodSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z
    .enum(["UNPAID", "PENDING", "COMPLETED", "FAILED", "CANCELLED", "REFUNDED"])
    .optional(),
  gateway: z.enum(["BKASH", "STRIPE", "SSLCOMMERZ"]).optional(),
  planCode: planCodeEnum.optional(),
  search: z.string().trim().max(120).optional(),
  sortBy: z.enum(["createdAt", "amount", "status", "completedAt"]).default("createdAt"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});

const adminReconcileZodSchema = z.object({
  justification: z
    .string()
    .trim()
    .min(5, "Justification must be at least 5 characters.")
    .max(500),
});

const adminRefundZodSchema = z.object({
  reason: z.string().trim().min(5, "Refund reason must be at least 5 characters.").max(500),
});

export const PaymentValidation = {
  initiatePaymentZodSchema,
  listPaymentsQueryZodSchema,
  adminReconcileZodSchema,
  adminRefundZodSchema,
};
