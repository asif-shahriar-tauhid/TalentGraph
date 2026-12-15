import { z } from "zod";

const searchSkillsQueryZodSchema = z.object({
  searchTerm: z.string().trim().max(100).optional(),
  q: z.string().trim().max(100).optional(),
  category: z.string().trim().max(60).optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
});

export const SkillValidation = {
  searchSkillsQueryZodSchema,
};
