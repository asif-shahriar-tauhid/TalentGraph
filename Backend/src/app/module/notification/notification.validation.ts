import { z } from "zod";

const listNotificationsQueryZodSchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  isRead: z.enum(["true", "false"]).optional(),
  category: z.string().trim().min(1).max(60).optional(),
});

export const NotificationValidation = {
  listNotificationsQueryZodSchema,
};
