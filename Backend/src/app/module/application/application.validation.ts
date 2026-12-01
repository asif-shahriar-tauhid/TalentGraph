import { z } from "zod";

const createApplicationZodSchema = z.object({
  jobId: z.string().uuid("jobId must be a valid UUID"),
});

const updateApplicationStatusZodSchema = z.object({
  status: z.enum(["UNDER_REVIEW", "SHORTLISTED", "INTERVIEW", "REJECTED"]),
});

export const ApplicationValidation = {
  createApplicationZodSchema,
  updateApplicationStatusZodSchema,
};
