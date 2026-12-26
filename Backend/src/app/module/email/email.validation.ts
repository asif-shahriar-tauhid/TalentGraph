import { z } from "zod";

const updateEmailPreferencesZodSchema = z.object({
  jobRecommendationEmailsEnabled: z.boolean(),
});

export const EmailValidation = {
  updateEmailPreferencesZodSchema,
};
