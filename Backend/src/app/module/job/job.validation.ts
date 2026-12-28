import { z } from "zod";
import { parseClosesAtInput } from "../../shared/policies/jobPolicy";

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

const workArrangementSchema = z.enum(["REMOTE", "HYBRID", "ONSITE"]);
const jobTypeSchema = z.enum(["FULL_TIME", "CONTRACT", "PART_TIME", "INTERNSHIP"]);
const experienceLevelSchema = z.enum(["ENTRY", "MID", "SENIOR", "STAFF"]);
const closesAtSchema = z
  .union([
    z.null(),
    z.date().refine((d) => !Number.isNaN(d.getTime()), "closesAt must be a valid date"),
    z
      .string()
      .trim()
      .min(1, "closesAt cannot be empty")
      .refine((v) => {
        const parsed = parseClosesAtInput(v);
        return parsed !== null && !Number.isNaN(parsed.getTime());
      }, "closesAt must be a valid date"),
  ])
  .optional();

const jobMetadataFields = {
  workArrangement: workArrangementSchema.nullable().optional(),
  location: z
    .string()
    .trim()
    .max(200, "Location cannot exceed 200 characters")
    .nullable()
    .optional(),
  jobType: jobTypeSchema.nullable().optional(),
  experienceLevel: experienceLevelSchema.nullable().optional(),
  responsibilities: z
    .array(
      z
        .string()
        .trim()
        .min(1, "Responsibility item cannot be empty")
        .max(500, "Responsibility item cannot exceed 500 characters"),
    )
    .max(30, "A job can have at most 30 responsibilities")
    .optional(),
  eligibilityNotes: z
    .string()
    .trim()
    .max(5000, "Eligibility notes cannot exceed 5,000 characters")
    .nullable()
    .optional(),
  closesAt: closesAtSchema,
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
  ...jobMetadataFields,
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
    ...jobMetadataFields,
  })
  .refine(
    (data) =>
      data.title !== undefined ||
      data.description !== undefined ||
      data.assessmentId !== undefined ||
      data.status !== undefined ||
      data.workArrangement !== undefined ||
      data.location !== undefined ||
      data.jobType !== undefined ||
      data.experienceLevel !== undefined ||
      data.responsibilities !== undefined ||
      data.eligibilityNotes !== undefined ||
      data.closesAt !== undefined,
    {
      message:
        "At least one field (title, description, assessmentId, status, or job metadata) must be provided.",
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

const jobIdParamZodSchema = z.object({
  jobId: z.string().uuid("jobId must be a valid UUID"),
});

const updateJobAssessmentZodSchema = z.object({
  assessmentId: z.string().uuid("assessmentId must be a valid UUID").nullable(),
});

export const JobValidation = {
  createJobZodSchema,
  updateJobZodSchema,
  jobIdParamZodSchema,
  updateJobAssessmentZodSchema,
  setJobRequirementsZodSchema,
  parseJDZodSchema,
};
