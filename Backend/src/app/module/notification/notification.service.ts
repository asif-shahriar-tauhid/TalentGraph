import httpStatus from "http-status";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../utils/AppError";
import type {
  INotificationFilterRequest,
  IPushSubscriptionInput,
  ISendNotificationPayload,
} from "./notification.interface";
import {
  getVapidPublicKey,
  sendWebPushBatch,
  sendWebPushToUser,
} from "./notification.push";
import { NotificationValidation } from "./notification.validation";

/** Creates a single in-app notification record and triggers best-effort Web Push delivery. */
const send = async (payload: ISendNotificationPayload) => {
  const created = await prisma.notification.create({
    data: {
      userId: payload.userId,
      category: payload.category,
      title: payload.title,
      message: payload.message,
      targetUrl: payload.targetUrl ?? null,
    },
  });

  void sendWebPushToUser(created.userId, {
    id: created.id,
    category: created.category,
    title: created.title,
    message: created.message,
    targetUrl: created.targetUrl,
    createdAt: created.createdAt,
  }).catch((err) => {
    const code = (err as { statusCode?: number; code?: string })?.statusCode ??
      (err as { code?: string })?.code ??
      "unknown";
    console.warn(`[notification.service] Web Push send failed (status=${code}).`);
  });

  return created;
};

/** Batch-creates multiple in-app notifications and triggers best-effort Web Push delivery. */
const sendMany = async (payloads: ISendNotificationPayload[]) => {
  if (payloads.length === 0) return { count: 0 };
  const result = await prisma.notification.createMany({
    data: payloads.map((payload) => ({
      userId: payload.userId,
      category: payload.category,
      title: payload.title,
      message: payload.message,
      targetUrl: payload.targetUrl ?? null,
    })),
  });

  const createdAt = new Date();
  void sendWebPushBatch(
    payloads.map((payload) => ({
      userId: payload.userId,
      payload: {
        category: payload.category,
        title: payload.title,
        message: payload.message,
        targetUrl: payload.targetUrl ?? null,
        createdAt,
      },
    })),
  ).catch((err) => {
    const code = (err as { statusCode?: number; code?: string })?.statusCode ??
      (err as { code?: string })?.code ??
      "unknown";
    console.warn(`[notification.service] Web Push batch failed (status=${code}).`);
  });

  return result;
};

const listNotifications = async (
  userId: string,
  filters: INotificationFilterRequest,
) => {
  const parsed = NotificationValidation.listNotificationsQueryZodSchema.safeParse(filters);
  if (!parsed.success) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      parsed.error.issues[0]?.message || "Invalid notification query parameters.",
    );
  }

  const page = parsed.data.page ?? 1;
  const limit = parsed.data.limit ?? 20;
  const skip = (page - 1) * limit;

  const where: Record<string, unknown> = { userId };

  if (parsed.data.isRead === "true") {
    where.isRead = true;
  } else if (parsed.data.isRead === "false") {
    where.isRead = false;
  }

  if (parsed.data.category) {
    where.category = { equals: parsed.data.category, mode: "insensitive" };
  }

  const [notifications, total] = await Promise.all([
    prisma.notification.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: "desc" },
    }),
    prisma.notification.count({ where }),
  ]);

  return {
    notifications,
    meta: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};

const getUnreadCount = async (userId: string) => {
  const unreadCount = await prisma.notification.count({
    where: { userId, isRead: false },
  });
  return { unreadCount };
};

const markAsRead = async (userId: string, notificationId: string) => {
  const existing = await prisma.notification.findFirst({
    where: { id: notificationId, userId },
  });

  if (!existing) {
    throw new AppError(httpStatus.NOT_FOUND, "Notification not found.");
  }

  if (existing.isRead) {
    return existing;
  }

  return prisma.notification.update({
    where: { id: existing.id },
    data: { isRead: true },
  });
};

const markAllAsRead = async (userId: string) => {
  const result = await prisma.notification.updateMany({
    where: { userId, isRead: false },
    data: { isRead: true },
  });

  return { updatedCount: result.count };
};

const deleteNotification = async (userId: string, notificationId: string) => {
  const existing = await prisma.notification.findFirst({
    where: { id: notificationId, userId },
  });

  if (!existing) {
    throw new AppError(httpStatus.NOT_FOUND, "Notification not found.");
  }

  await prisma.notification.delete({ where: { id: existing.id } });
  return { id: existing.id, deleted: true };
};

const getPushPublicKey = () => {
  const publicKey = getVapidPublicKey();
  return {
    publicKey,
    enabled: Boolean(publicKey),
  };
};

const subscribePush = async (
  userId: string,
  input: IPushSubscriptionInput | unknown,
) => {
  const parsed = NotificationValidation.pushSubscribeZodSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      parsed.error.issues[0]?.message || "Invalid push subscription payload.",
    );
  }

  const { endpoint, keys, userAgent } = parsed.data;
  return prisma.pushSubscription.upsert({
    where: { endpoint },
    create: {
      userId,
      endpoint,
      p256dh: keys.p256dh,
      auth: keys.auth,
      userAgent: userAgent ?? null,
    },
    update: {
      userId,
      p256dh: keys.p256dh,
      auth: keys.auth,
      userAgent: userAgent ?? null,
    },
    select: {
      id: true,
      endpoint: true,
      createdAt: true,
      updatedAt: true,
    },
  });
};

const unsubscribePush = async (userId: string, endpoint: string) => {
  const parsed = NotificationValidation.pushUnsubscribeZodSchema.safeParse({
    endpoint,
  });
  if (!parsed.success) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      parsed.error.issues[0]?.message || "Invalid push endpoint.",
    );
  }

  const result = await prisma.pushSubscription.deleteMany({
    where: {
      userId,
      endpoint: parsed.data.endpoint,
    },
  });

  return {
    unsubscribed: result.count > 0,
    deletedCount: result.count,
  };
};

export const NotificationService = {
  send,
  sendMany,
  listNotifications,
  getUnreadCount,
  markAsRead,
  markAllAsRead,
  deleteNotification,
  getPushPublicKey,
  subscribePush,
  unsubscribePush,
};
