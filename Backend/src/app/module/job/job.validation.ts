import { z } from "zod";

const skillRequirementItemSchema = z.object({
  skillId: z.string().uuid("skillId must be a valid UUID"),
  weight: z
    .number()
    .positive("Skill weight must be greater than 0")
    .max(100, "Skill weight cannot exceed 100"),
  minThreshold: z
    .number()
    .min(0, "Minimum threshold cannot be negative")
    .max(100, "Minimum threshold cannot exceed 100"),
  isPreferred: z.boolean().optional().default(false),
});

const uniqueSkillListRefine = (items: Array<{ skillId: string }>) => {
  const seen = new Set(items.map((item) => item.skillId));
  return seen.size === items.length;
};

const createJobZodSchema = z.object({
  title: z
    .string()
    .trim()
    .min(3, "Job title must be at least 3 characters")
    .max(150, "Job title cannot exceed 150 characters"),
  description: z
    .string()
    .trim()
    .min(20, "Job description must be at least 20 characters")
    .max(15000, "Job description cannot exceed 15,000 characters"),
  assessmentId: z.string().uuid("assessmentId must be a valid UUID").nullable().optional(),
  status: z.enum(["DRAFT", "ACTIVE"]).optional().default("DRAFT"),
  requirements: z
    .array(skillRequirementItemSchema)
    .max(30, "A job can have at most 30 skill requirements")
    .refine(uniqueSkillListRefine, {
      message: "Duplicate skillId entries are not allowed.",
    })
    .optional(),
});

const updateJobZodSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(3, "Job title must be at least 3 characters")
      .max(150, "Job title cannot exceed 150 characters")
      .optional(),
    description: z
      .string()
      .trim()
      .min(20, "Job description must be at least 20 characters")
      .max(15000, "Job description cannot exceed 15,000 characters")
      .optional(),
    assessmentId: z.string().uuid("assessmentId must be a valid UUID").nullable().optional(),
    status: z.enum(["DRAFT", "ACTIVE", "CLOSED", "ARCHIVED"]).optional(),
  })
  .refine(
    (data) =>
      data.title !== undefined ||
      data.description !== undefined ||
      data.assessmentId !== undefined ||
      data.status !== undefined,
    {
      message: "At least one field (title, description, assessmentId, or status) must be provided.",
    },
  );

const setJobRequirementsZodSchema = z.object({
  requirements: z
    .array(skillRequirementItemSchema)
    .min(1, "At least one skill requirement must be provided")
    .max(30, "A job can have at most 30 skill requirements")
    .refine(uniqueSkillListRefine, {
      message: "Duplicate skillId entries are not allowed.",
    }),
});

const parseJDZodSchema = z.object({
  title: z.string().trim().max(150).optional(),
  description: z
    .string()
    .trim()
    .min(20, "Job description must be at least 20 characters to parse")
    .max(15000, "Job description cannot exceed 15,000 characters"),
});

export const JobValidation = {
  createJobZodSchema,
  updateJobZodSchema,
  setJobRequirementsZodSchema,
  parseJDZodSchema,
};
