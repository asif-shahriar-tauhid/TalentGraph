import { z } from "zod";

const mcqOptionSchema = z.object({
  id: z.string().trim().min(1).max(64).optional(),
  text: z.string().trim().min(1, "Option text is required").max(500),
  marks: z.number().finite().default(0),
});

const questionSchema = z.object({
  text: z.string().trim().min(1, "Question text is required").max(2000),
  timeLimitSecs: z
    .number()
    .int("Time limit must be an integer (seconds)")
    .min(5, "Minimum time limit per question is 5 seconds")
    .max(3600, "Maximum time limit per question is 3600 seconds"),
  options: z
    .array(mcqOptionSchema)
    .min(2, "Each MCQ must have at least 2 options")
    .max(10, "Maximum 10 options allowed per MCQ"),
});

const startsAtSchema = z
  .union([
    z.string().datetime({
      offset: true,
      message: "startsAt must be a valid ISO 8601 datetime string with timezone",
    }),
    z.date().refine((d) => !Number.isNaN(d.getTime()), "startsAt must be a valid Date"),
  ])
  .transform((val) => (val instanceof Date ? val : new Date(val)));

const createTemplateZodSchema = z.object({
  title: z.string().trim().min(2, "Title is required").max(200),
  description: z.string().trim().max(2000).default(""),
  startsAt: startsAtSchema,
  questions: z
    .array(questionSchema)
    .min(1, "Template must contain at least 1 question")
    .max(100, "Maximum 100 questions allowed per template"),
});

const updateTemplateZodSchema = z.object({
  title: z.string().trim().min(2).max(200).optional(),
  description: z.string().trim().max(2000).optional(),
  startsAt: startsAtSchema.optional(),
  questions: z.array(questionSchema).min(1).max(100).optional(),
});

const submitAnswerZodSchema = z.object({
  questionId: z.string().uuid("Invalid questionId"),
  selectedOptionId: z.string().trim().min(1, "selectedOptionId is required"),
  timeTakenSecs: z.number().int().min(0).max(7200),
});

const createIntegrityFlagZodSchema = z.object({
  type: z.string().trim().min(2, "Violation type is required").max(100),
  description: z.string().trim().min(2, "Violation reason/description is required").max(1000),
  audioSnapshotId: z.string().uuid("Invalid audioSnapshotId").optional(),
  timestamp: z.string().datetime().optional(),
});

const createRecruiterIntegrityFlagZodSchema = z.object({
  type: z.string().trim().min(2, "Flag type is required").max(100),
  description: z.string().trim().min(2, "Flag description is required").max(1000),
  snapshotId: z.string().uuid("Invalid snapshotId").optional(),
  audioSnapshotId: z.string().uuid("Invalid audioSnapshotId").optional(),
});

const exitAttemptZodSchema = z.object({
  flagType: z.string().trim().min(2).max(100).optional(),
  reason: z.string().trim().min(2).max(1000).optional(),
});

const reviewAttemptZodSchema = z.object({
  reviewVerdict: z.enum(["NO_VIOLATION", "CONFIRMED_VIOLATION"]),
  reviewReason: z.string().trim().min(2, "Review reason is required").max(1000),
});

const publishScoreZodSchema = z.object({
  publish: z.boolean().default(true),
});

const aiGenerateQuestionsZodSchema = z.object({
  prompt: z
    .string()
    .trim()
    .min(10, "Prompt must be at least 10 characters")
    .max(1500, "Prompt cannot exceed 1500 characters"),
  questionCount: z
    .number()
    .int("questionCount must be an integer")
    .min(1, "Must generate at least 1 question")
    .max(20, "Maximum 20 questions can be generated per request"),
  difficulty: z.enum(["EASY", "MEDIUM", "HARD", "MIXED"]).default("MIXED"),
  marksPerQuestion: z
    .number()
    .finite("marksPerQuestion must be a valid number")
    .min(0.5, "marksPerQuestion must be at least 0.5")
    .max(100, "marksPerQuestion cannot exceed 100")
    .default(1),
  defaultTimeLimitSecs: z
    .number()
    .int("defaultTimeLimitSecs must be an integer")
    .min(15, "Minimum default time limit is 15 seconds")
    .max(600, "Maximum default time limit is 600 seconds")
    .default(60),
  jobId: z.string().uuid("Invalid jobId").optional(),
});

export const AssessmentValidation = {
  createTemplateZodSchema,
  updateTemplateZodSchema,
  submitAnswerZodSchema,
  createIntegrityFlagZodSchema,
  createRecruiterIntegrityFlagZodSchema,
  exitAttemptZodSchema,
  reviewAttemptZodSchema,
  publishScoreZodSchema,
  aiGenerateQuestionsZodSchema,
};