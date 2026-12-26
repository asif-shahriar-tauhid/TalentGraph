import { z } from "zod";

const verifyCompanyZodSchema = z.object({
  notes: z.string().trim().max(1000).optional(),
});

const rejectCompanyZodSchema = z.object({
  rejectionReason: z
    .string()
    .trim()
    .min(5, "Rejection reason must be at least 5 characters")
    .max(1000, "Rejection reason cannot exceed 1000 characters"),
});

const requestCompanyInfoZodSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(5, "Details of requested information must be at least 5 characters")
    .max(1000, "Requested information details cannot exceed 1000 characters"),
});

const moderateJobZodSchema = z.object({
  action: z.enum(["APPROVE", "REQUEST_REVISION", "SUSPEND"]),
  reason: z
    .string()
    .trim()
    .min(5, "Moderation justification must be at least 5 characters")
    .max(1000, "Moderation justification cannot exceed 1000 characters"),
});

export const AdminValidation = {
  verifyCompanyZodSchema,
  rejectCompanyZodSchema,
  requestCompanyInfoZodSchema,
  moderateJobZodSchema,
};
