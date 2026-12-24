import { z } from "zod";

export const ALLOWED_CV_MIME_TYPES = [
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
] as const;

const cvFileSchema = z.object({
  mimetype: z.string().refine(
    (type) => (ALLOWED_CV_MIME_TYPES as readonly string[]).includes(type),
    {
      message:
        "Invalid file format. Only PDF (.pdf) and DOCX (.docx) documents are allowed.",
    },
  ),
  size: z
    .number()
    .max(10 * 1024 * 1024, "CV file size cannot exceed 10MB (10,485,760 bytes)."),
});

export const CANDIDATE_PROFILE_LIMITS = {
  MAX_EDUCATION_ITEMS: 30,
  MAX_EDUCATION_INSTITUTION_LENGTH: 200,
  MAX_EDUCATION_FIELD_LENGTH: 150,
  MAX_PROFILE_LINKS: 20,
} as const;

const educationItemSchema = z.object({
  institution: z
    .string()
    .trim()
    .min(1, "Institution name is required")
    .max(
      CANDIDATE_PROFILE_LIMITS.MAX_EDUCATION_INSTITUTION_LENGTH,
      `Institution name cannot exceed ${CANDIDATE_PROFILE_LIMITS.MAX_EDUCATION_INSTITUTION_LENGTH} characters`,
    ),
  degree: z
    .string()
    .trim()
    .max(CANDIDATE_PROFILE_LIMITS.MAX_EDUCATION_FIELD_LENGTH)
    .optional(),
  fieldOfStudy: z
    .string()
    .trim()
    .max(CANDIDATE_PROFILE_LIMITS.MAX_EDUCATION_FIELD_LENGTH)
    .optional(),
  startDate: z.string().trim().max(50).optional(),
  endDate: z.string().trim().max(50).optional(),
  current: z.boolean().optional(),
  result: z.string().trim().max(100).optional(),
  description: z.string().trim().max(1000).optional(),
});

const isHttpUrl = (value: string): boolean => {
  if (value === "") return true;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
};

const linkValueSchema = z
  .string()
  .trim()
  .max(500, "Link URL cannot exceed 500 characters")
  .refine(isHttpUrl, {
    message: "Link must be a valid http:// or https:// URL.",
  });

const linksRecordSchema = z
  .record(z.string().trim().min(1).max(50), linkValueSchema)
  .refine(
    (record) => Object.keys(record).length <= CANDIDATE_PROFILE_LIMITS.MAX_PROFILE_LINKS,
    {
      message: `At most ${CANDIDATE_PROFILE_LIMITS.MAX_PROFILE_LINKS} profile links are allowed.`,
    },
  )
  .transform((record) =>
    Object.fromEntries(Object.entries(record).filter(([, value]) => value !== "")),
  );

const updateCandidateProfileZodSchema = z
  .object({
    headline: z
      .string()
      .trim()
      .max(250, "Headline cannot exceed 250 characters")
      .optional(),
    education: z
      .array(educationItemSchema)
      .max(
        CANDIDATE_PROFILE_LIMITS.MAX_EDUCATION_ITEMS,
        `At most ${CANDIDATE_PROFILE_LIMITS.MAX_EDUCATION_ITEMS} education entries are allowed.`,
      )
      .optional(),
    links: linksRecordSchema.optional(),
  })
  .refine(
    (data) =>
      data.headline !== undefined ||
      data.education !== undefined ||
      data.links !== undefined,
    {
      message: "At least one field (headline, education, or links) must be provided.",
    },
  );

export const CandidateProfileValidation = {
  ALLOWED_CV_MIME_TYPES,
  cvFileSchema,
  updateCandidateProfileZodSchema,
};
