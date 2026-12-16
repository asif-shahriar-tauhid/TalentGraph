import { z } from "zod";

const isOptionalHttpUrl = (value: string): boolean => {
  if (value === "") return true;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
};

const isRequiredHttpUrl = (value: string): boolean => {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
};

const optionalUrlSchema = z
  .string()
  .trim()
  .max(500, "URL cannot exceed 500 characters")
  .refine(isOptionalHttpUrl, {
    message: "URL must be a valid http:// or https:// address.",
  });

const parseJsonIfString = (val: unknown) => {
  if (typeof val !== "string") return val;
  const trimmed = val.trim();
  if (!trimmed) return undefined;
  try {
    return JSON.parse(trimmed);
  } catch {
    return val;
  }
};

const createCompanyZodSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Company name must be at least 2 characters")
    .max(120, "Company name cannot exceed 120 characters"),
  description: z
    .string()
    .trim()
    .max(2000, "Description cannot exceed 2000 characters")
    .optional()
    .default(""),
  website: optionalUrlSchema.optional().default(""),
  logoUrl: optionalUrlSchema.optional().default(""),
});

const updateCompanyZodSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Company name must be at least 2 characters")
      .max(120, "Company name cannot exceed 120 characters")
      .optional(),
    description: z
      .string()
      .trim()
      .max(2000, "Description cannot exceed 2000 characters")
      .optional(),
    website: optionalUrlSchema.optional(),
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.description !== undefined ||
      data.website !== undefined,
    {
      message: "At least one field (name, description, or website) must be provided.",
    },
  );

const verificationDocumentInputSchema = z.object({
  label: z.string().trim().min(1).max(100).optional(),
  url: z
    .string()
    .trim()
    .max(1000)
    .refine(isRequiredHttpUrl, {
      message: "Document URL must be a valid http:// or https:// address.",
    }),
  fileName: z.string().trim().max(255).optional(),
});

const MAX_EMAIL_LENGTH = 254;

const affiliationProofSchema = z
  .object({
    officialEmail: z
      .string()
      .trim()
      .max(MAX_EMAIL_LENGTH, `Official email cannot exceed ${MAX_EMAIL_LENGTH} characters`)
      .email("Invalid official email address")
      .optional(),
    registrationReference: z.string().trim().max(120).optional(),
    affiliationRole: z.string().trim().max(100).optional(),
    notes: z.string().trim().max(1000).optional(),
  })
  .passthrough();

const submitVerificationZodSchema = z.object({
  documents: z
    .preprocess(parseJsonIfString, z.array(verificationDocumentInputSchema).max(5).optional())
    .optional(),
  documentLabels: z
    .preprocess(parseJsonIfString, z.array(z.string().trim().max(100)).max(5).optional())
    .optional(),
  officialEmail: z
    .string()
    .trim()
    .max(MAX_EMAIL_LENGTH, `Official email cannot exceed ${MAX_EMAIL_LENGTH} characters`)
    .email("Invalid official email address")
    .optional(),
  registrationReference: z.string().trim().max(120).optional(),
  affiliationRole: z.string().trim().max(100).optional(),
  notes: z.string().trim().max(1000).optional(),
  recruiterAffiliationProof: z
    .preprocess(parseJsonIfString, affiliationProofSchema.optional())
    .optional(),
});

export const CompanyValidation = {
  createCompanyZodSchema,
  updateCompanyZodSchema,
  submitVerificationZodSchema,
};
