import httpStatus from "http-status";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../utils/AppError";
import type {
  INotificationFilterRequest,
  ISendNotificationPayload,
} from "./notification.interface";
import { NotificationValidation } from "./notification.validation";

/** Creates a single in-app notification record. */
const send = async (payload: ISendNotificationPayload) => {
  return prisma.notification.create({
    data: {
      userId: payload.userId,
      category: payload.category,
      title: payload.title,
      message: payload.message,
      targetUrl: payload.targetUrl ?? null,
    },
  });
};

/** Batch-creates multiple in-app notifications; no-op when empty. */
const sendMany = async (payloads: ISendNotificationPayload[]) => {
  if (payloads.length === 0) return { count: 0 };
  return prisma.notification.createMany({
    data: payloads.map((payload) => ({
      userId: payload.userId,
      category: payload.category,
      title: payload.title,
      message: payload.message,
      targetUrl: payload.targetUrl ?? null,
    })),
  });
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

export const NotificationService = {
  send,
  sendMany,
  listNotifications,
  getUnreadCount,
  markAsRead,
  markAllAsRead,
  deleteNotification,
};
