import { z } from "zod";

const httpsPushEndpointSchema = z
  .string()
  .trim()
  .min(1, "Push endpoint is required.")
  .max(2048, "Push endpoint is too long.")
  .refine((val) => {
    try {
      const parsed = new URL(val);
      return parsed.protocol === "https:";
    } catch {
      return false;
    }
  }, "Push endpoint must be a valid HTTPS URL.");

const listNotificationsQueryZodSchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  isRead: z.enum(["true", "false"]).optional(),
  category: z.string().trim().min(1).max(60).optional(),
});

const pushSubscribeZodSchema = z.object({
  endpoint: httpsPushEndpointSchema,
  keys: z.object({
    p256dh: z
      .string()
      .trim()
      .min(16, "Invalid push p256dh key.")
      .max(512, "Push p256dh key is too long."),
    auth: z
      .string()
      .trim()
      .min(8, "Invalid push auth key.")
      .max(256, "Push auth key is too long."),
  }),
  userAgent: z.string().trim().max(512).optional(),
});

const pushUnsubscribeZodSchema = z.object({
  endpoint: httpsPushEndpointSchema,
});

const deviceTokenSchema = z
  .string()
  .trim()
  .min(20, "Invalid device token.")
  .max(4096, "Device token is too long.");

const registerDeviceTokenZodSchema = z.object({
  token: deviceTokenSchema,
  platform: z.enum(["ANDROID", "IOS"]),
  deviceId: z.string().trim().max(256).optional(),
});

const unregisterDeviceTokenZodSchema = z.object({
  token: deviceTokenSchema,
});

export const NotificationValidation = {
  listNotificationsQueryZodSchema,
  pushSubscribeZodSchema,
  pushUnsubscribeZodSchema,
  registerDeviceTokenZodSchema,
  unregisterDeviceTokenZodSchema,
};
