import { z } from "zod";
import { MAX_CV_REPOS } from "./cvBuilder.interface";

const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F]/;

export const isSafeHttpUrl = (value: string): boolean => {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (!trimmed || CONTROL_CHARS_RE.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return (
      (parsed.protocol === "http:" || parsed.protocol === "https:") &&
      parsed.hostname.length > 0
    );
  } catch {
    return false;
  }
};

const safeUrlSchema = z
  .string()
  .trim()
  .min(1, "URL is required")
  .max(500, "URL cannot exceed 500 characters")
  .refine(isSafeHttpUrl, {
    message: "URL must be a valid http:// or https:// URL.",
  });

const optionalSafeUrlSchema = z
  .string()
  .trim()
  .max(500, "URL cannot exceed 500 characters")
  .optional()
  .transform((val) => (val && val.length > 0 ? val : undefined))
  .refine((val) => val === undefined || isSafeHttpUrl(val), {
    message: "URL must be a valid http:// or https:// URL.",
  });

export const cvEducationItemSchema = z.object({
  institution: z.string().trim().min(1, "Institution name is required").max(200),
  degree: z.string().trim().max(150).optional(),
  fieldOfStudy: z.string().trim().max(150).optional(),
  startDate: z.string().trim().max(50).optional(),
  endDate: z.string().trim().max(50).optional(),
  current: z.boolean().optional(),
  result: z.string().trim().max(100).optional(),
  description: z.string().trim().max(1000).optional(),
});

export const cvExperienceItemSchema = z.object({
  company: z.string().trim().min(1, "Company name is required").max(150),
  role: z.string().trim().min(1, "Role title is required").max(150),
  location: z.string().trim().max(120).optional(),
  startDate: z.string().trim().max(50).optional(),
  endDate: z.string().trim().max(50).optional(),
  current: z.boolean().optional(),
  bullets: z.array(z.string().trim().min(1).max(320)).max(10).default([]),
});

export const cvProjectInputSchema = z.object({
  repoUrl: optionalSafeUrlSchema,
  repoName: z.string().trim().min(1, "Project name is required").max(150),
  liveDemoUrl: optionalSafeUrlSchema,
  customNote: z.string().trim().max(500).optional(),
  techStack: z.array(z.string().trim().min(1).max(60)).max(25).optional(),
});

export const cvAchievementSchema = z.object({
  title: z.string().trim().min(1, "Achievement title is required").max(200),
  issuer: z.string().trim().max(150).optional(),
  date: z.string().trim().max(50).optional(),
  description: z.string().trim().max(500).optional(),
  proofUrl: optionalSafeUrlSchema,
});

export const cvExtraLinkSchema = z.object({
  label: z.string().trim().min(1, "Link label is required").max(60),
  url: safeUrlSchema,
});

export const cvLanguageItemSchema = z.object({
  language: z.string().trim().min(1, "Language name is required").max(60),
  proficiency: z
    .string()
    .trim()
    .max(80)
    .optional()
    .transform((val) => (val && val.length > 0 ? val : undefined)),
});

const cvRepoOverrideSchema = z.object({
  liveDemoUrl: optionalSafeUrlSchema,
  customNote: z.string().trim().max(500).optional(),
});

export const cvGenerateRequestSchema = z.object({
  targetRole: z.string().trim().max(150).optional(),
  phone: z.string().trim().max(40).optional(),
  location: z.string().trim().max(120).optional(),
  customSummaryNote: z.string().trim().max(600).optional(),
  selectedRepoUrls: z.array(safeUrlSchema).max(MAX_CV_REPOS).default([]),
  extraProjects: z.array(cvProjectInputSchema).max(20).default([]),
  repoOverrides: z
    .record(z.string().trim().min(1).max(500), cvRepoOverrideSchema)
    .refine((record) => Object.keys(record).length <= MAX_CV_REPOS, {
      message: `At most ${MAX_CV_REPOS} repository overrides are allowed.`,
    })
    .default({}),
  experience: z.array(cvExperienceItemSchema).max(15).default([]),
  educationOverride: z.array(cvEducationItemSchema).max(30).optional(),
  extraSkills: z.array(z.string().trim().min(1).max(60)).max(50).default([]),
  achievements: z.array(cvAchievementSchema).max(20).default([]),
  languages: z.array(cvLanguageItemSchema).max(15).default([]),
  extraLinks: z.array(cvExtraLinkSchema).max(15).default([]),
});

const cvDraftHeaderSchema = z.object({
  fullName: z.string().trim().min(1, "Full name is required").max(150),
  headline: z.string().trim().max(250).optional(),
  email: z.string().trim().email("Valid email is required").max(200),
  phone: z.string().trim().max(40).optional(),
  location: z.string().trim().max(120).optional(),
  links: z.array(cvExtraLinkSchema).max(20).default([]),
});

const cvDraftSkillGroupSchema = z.object({
  category: z.string().trim().min(1).max(80),
  skills: z.array(z.string().trim().min(1).max(60)).max(60).default([]),
});

const cvDraftProjectSchema = z.object({
  name: z.string().trim().min(1).max(150),
  description: z
    .string()
    .trim()
    .max(300)
    .optional()
    .transform((val) => (val && val.length > 0 ? val : undefined)),
  repoUrl: optionalSafeUrlSchema,
  liveDemoUrl: optionalSafeUrlSchema,
  techStack: z.array(z.string().trim().min(1).max(60)).max(30).default([]),
  highlights: z.array(z.string().trim().min(1).max(320)).max(8).default([]),
});

export const cvDraftSchema = z.object({
  header: cvDraftHeaderSchema,
  summary: z.string().trim().max(1200).default(""),
  skillGroups: z.array(cvDraftSkillGroupSchema).max(15).default([]),
  experience: z.array(cvExperienceItemSchema).max(15).default([]),
  projects: z.array(cvDraftProjectSchema).max(MAX_CV_REPOS + 20).default([]),
  education: z.array(cvEducationItemSchema).max(30).default([]),
  achievements: z.array(cvAchievementSchema).max(20).default([]),
  languages: z.array(cvLanguageItemSchema).max(15).default([]),
  extraLinks: z.array(cvExtraLinkSchema).max(15).default([]),
});

export const cvExportRequestSchema = z.object({
  draft: cvDraftSchema,
  fileName: z.string().trim().min(1).max(120).optional(),
});

// Route-compatible aliases (validateRequest parses req.body directly)
export const generateCvRequestSchema = cvGenerateRequestSchema;

export const exportCvRequestSchema = cvExportRequestSchema;

export const saveCvToProfileRequestSchema = cvExportRequestSchema.extend({
  format: z.enum(["pdf", "docx"]).default("pdf"),
});

export const CvBuilderValidation = {
  generateCvRequestSchema,
  exportCvRequestSchema,
  saveCvToProfileRequestSchema,
};
