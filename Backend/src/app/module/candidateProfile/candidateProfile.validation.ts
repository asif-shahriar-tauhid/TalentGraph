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

const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F]/;
const WHITESPACE_RE = /\s/;
const FORBIDDEN_LINK_KEYS = new Set(["__proto__", "constructor", "prototype"]);

const normalizeLinkKey = (rawKey: string): string =>
  rawKey.trim().replace(/\s+/g, " ");

const isHttpUrl = (value: string): boolean => {
  if (value === "") return true;
  if (CONTROL_CHARS_RE.test(value) || WHITESPACE_RE.test(value)) return false;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return false;
    }
    const hostname = parsed.hostname.toLowerCase();
    return Boolean(
      hostname && (hostname === "localhost" || hostname.includes(".")),
    );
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
  .unknown()
  .superRefine((raw, ctx) => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return;
    for (const rawKey of Object.keys(raw as Record<string, unknown>)) {
      const key = normalizeLinkKey(rawKey);
      if (FORBIDDEN_LINK_KEYS.has(key.toLowerCase())) {
        ctx.addIssue({
          code: "custom",
          message: `Platform name "${key}" is not allowed.`,
        });
      }
    }
  })
  .pipe(
    z
      .record(z.string(), linkValueSchema)
      .superRefine((record, ctx) => {
        const entries = Object.entries(record);
        if (entries.length > CANDIDATE_PROFILE_LIMITS.MAX_PROFILE_LINKS) {
          ctx.addIssue({
            code: "custom",
            message: `At most ${CANDIDATE_PROFILE_LIMITS.MAX_PROFILE_LINKS} profile links are allowed.`,
          });
        }

        const seenKeys = new Set<string>();
        for (const [rawKey, value] of entries) {
          const key = normalizeLinkKey(rawKey);
          if (key.length < 1 || key.length > 50) {
            ctx.addIssue({
              code: "custom",
              message: "Platform name must be between 1 and 50 characters.",
            });
            continue;
          }
          if (CONTROL_CHARS_RE.test(key)) {
            ctx.addIssue({
              code: "custom",
              message: "Platform name contains invalid control characters.",
            });
            continue;
          }
          if (FORBIDDEN_LINK_KEYS.has(key.toLowerCase())) {
            ctx.addIssue({
              code: "custom",
              message: `Platform name "${key}" is not allowed.`,
            });
            continue;
          }

          if (value !== "") {
            const lowerKey = key.toLowerCase();
            if (seenKeys.has(lowerKey)) {
              ctx.addIssue({
                code: "custom",
                message: `Duplicate platform link "${key}". Each platform can only be added once.`,
              });
              continue;
            }
            seenKeys.add(lowerKey);
          }
        }
      })
      .transform((record) => {
        const clean: Record<string, string> = {};
        for (const [rawKey, value] of Object.entries(record)) {
          if (value === "") continue;
          const key = normalizeLinkKey(rawKey);
          if (!key || FORBIDDEN_LINK_KEYS.has(key.toLowerCase())) continue;
          clean[key] = value;
        }
        return clean;
      }),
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
