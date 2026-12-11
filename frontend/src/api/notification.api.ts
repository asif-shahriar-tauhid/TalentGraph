import apiClient from "@/lib/apiClient";
import type {
  ApiResponse,
  MarkAllReadResponse,
  NotificationFilter,
  NotificationItem,
  UnreadCountResponse,
} from "@/types";
import { buildQueryParams } from "./queryUtils";

export const listNotifications = async (
  filters?: NotificationFilter,
): Promise<ApiResponse<NotificationItem[]>> => {
  return apiClient("/notifications", {
    method: "GET",
    query: buildQueryParams(filters),
  });
};

export const getUnreadNotificationCount = async (): Promise<
  ApiResponse<UnreadCountResponse>
> => {
  return apiClient("/notifications/unread-count", {
    method: "GET",
  });
};

export const markNotificationAsRead = async (
  notificationId: string,
): Promise<ApiResponse<NotificationItem>> => {
  return apiClient(`/notifications/${encodeURIComponent(notificationId)}/read`, {
    method: "PATCH",
  });
};

export const markAllNotificationsAsRead = async (): Promise<
  ApiResponse<MarkAllReadResponse>
> => {
  return apiClient("/notifications/read-all", {
    method: "PATCH",
  });
};

export const deleteNotification = async (
  notificationId: string,
): Promise<ApiResponse<{ id: string }>> => {
  return apiClient(`/notifications/${encodeURIComponent(notificationId)}`, {
    method: "DELETE",
  });
};
