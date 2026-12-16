import { z } from "zod";

const createApplicationZodSchema = z.object({
  jobId: z.string().uuid("jobId must be a valid UUID"),
});

const updateApplicationStatusZodSchema = z.object({
  status: z.enum(["UNDER_REVIEW", "SHORTLISTED", "INTERVIEW", "REJECTED"]),
});

const compareCandidatesZodSchema = z
  .object({
    candidateAId: z.string().uuid("candidateAId must be a valid UUID"),
    candidateBId: z.string().uuid("candidateBId must be a valid UUID"),
  })
  .refine((d) => d.candidateAId !== d.candidateBId, {
    message: "Select two distinct candidates to compare.",
    path: ["candidateBId"],
  });

export const ApplicationValidation = {
  createApplicationZodSchema,
  updateApplicationStatusZodSchema,
  compareCandidatesZodSchema,
};
