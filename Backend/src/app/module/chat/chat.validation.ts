import { z } from "zod";

const CONTROL_CHAR_PATTERN = /[\r\n\t]/;

const currentPathSchema = z
  .string()
  .refine((val) => !CONTROL_CHAR_PATTERN.test(val), {
    message: "currentPath must not contain control characters.",
  })
  .transform((val) => val.trim())
  .pipe(
    z
      .string()
      .max(200, "currentPath must be at most 200 characters.")
      .refine((val) => val.startsWith("/"), {
        message: "currentPath must start with '/'.",
      }),
  );

const contextSchema = z
  .object({
    jobId: z.string().uuid("Invalid jobId.").optional(),
    candidateId: z.string().uuid("Invalid candidateId.").optional(),
    assessmentId: z.string().uuid("Invalid assessmentId.").optional(),
  })
  .optional();

const sendMessageSchema = z.object({
  message: z
    .string()
    .trim()
    .min(1, "Message is required.")
    .max(1000, "Message must be at most 1000 characters."),
  sessionId: z.string().uuid("Invalid sessionId.").optional(),
  currentPath: currentPathSchema.optional(),
  context: contextSchema,
});

const resetHistorySchema = z.object({
  sessionId: z.string().uuid("Invalid sessionId.").optional(),
});

export const ChatValidation = {
  sendMessageSchema,
  resetHistorySchema,
};
