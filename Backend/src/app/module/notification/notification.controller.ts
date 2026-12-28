import type { Request, Response } from "express";
import httpStatus from "http-status";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import { NotificationService } from "./notification.service";

const listNotifications = catchAsync(async (req: Request, res: Response) => {
  const result = await NotificationService.listNotifications(
    req.user!.userId,
    req.query,
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Notifications retrieved successfully.",
    data: result.notifications,
    meta: result.meta,
  });
});

const getUnreadCount = catchAsync(async (req: Request, res: Response) => {
  const result = await NotificationService.getUnreadCount(req.user!.userId);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Unread notification count retrieved successfully.",
    data: result,
  });
});

const markAsRead = catchAsync(async (req: Request, res: Response) => {
  const result = await NotificationService.markAsRead(
    req.user!.userId,
    req.params.id as string,
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Notification marked as read.",
    data: result,
  });
});

const markAllAsRead = catchAsync(async (req: Request, res: Response) => {
  const result = await NotificationService.markAllAsRead(req.user!.userId);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "All notifications marked as read.",
    data: result,
  });
});

const deleteNotification = catchAsync(async (req: Request, res: Response) => {
  const result = await NotificationService.deleteNotification(
    req.user!.userId,
    req.params.id as string,
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Notification deleted successfully.",
    data: result,
  });
});

const getPushPublicKey = catchAsync(async (_req: Request, res: Response) => {
  const result = NotificationService.getPushPublicKey();

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "VAPID public key retrieved successfully.",
    data: result,
  });
});

const subscribePush = catchAsync(async (req: Request, res: Response) => {
  const body =
    req.body && typeof req.body === "object"
      ? {
          ...req.body,
          userAgent:
            req.body.userAgent ?? req.get("user-agent")?.slice(0, 512),
        }
      : req.body;

  const result = await NotificationService.subscribePush(req.user!.userId, body);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Push subscription saved successfully.",
    data: result,
  });
});

const unsubscribePush = catchAsync(async (req: Request, res: Response) => {
  const result = await NotificationService.unsubscribePush(
    req.user!.userId,
    req.body?.endpoint,
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Push subscription removed successfully.",
    data: result,
  });
});

const registerDeviceToken = catchAsync(async (req: Request, res: Response) => {
  const result = await NotificationService.registerDeviceToken(
    req.user!.userId,
    req.body,
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Device push token registered successfully.",
    data: result,
  });
});

const unregisterDeviceToken = catchAsync(async (req: Request, res: Response) => {
  const result = await NotificationService.unregisterDeviceToken(
    req.user!.userId,
    req.body?.token,
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Device push token removed successfully.",
    data: result,
  });
});

const sendTestNotification = catchAsync(async (req: Request, res: Response) => {
  const result = await NotificationService.sendTestNotification(
    req.user!.userId,
    req.body,
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Test notification triggered.",
    data: result,
  });
});

export const NotificationController = {
  listNotifications,
  getUnreadCount,
  markAsRead,
  markAllAsRead,
  deleteNotification,
  getPushPublicKey,
  subscribePush,
  unsubscribePush,
  registerDeviceToken,
  unregisterDeviceToken,
  sendTestNotification,
};
