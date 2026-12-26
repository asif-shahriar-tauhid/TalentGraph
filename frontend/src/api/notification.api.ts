import apiClient from "@/lib/apiClient";
import type {
  ApiResponse,
  EmailPreferencesResponse,
  MarkAllReadResponse,
  NotificationFilter,
  NotificationItem,
  PushSubscriptionPayload,
  UnreadCountResponse,
  VapidPublicKeyResponse,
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

export const getPushVapidPublicKey = async (): Promise<
  ApiResponse<VapidPublicKeyResponse>
> => {
  return apiClient("/notifications/push/vapid-public-key", {
    method: "GET",
  });
};

export const subscribeWebPush = async (
  payload: PushSubscriptionPayload,
): Promise<
  ApiResponse<{ id: string; endpoint: string; createdAt?: string; updatedAt?: string }>
> => {
  return apiClient("/notifications/push/subscribe", {
    method: "POST",
    body: payload,
  });
};

export const unsubscribeWebPush = async (
  endpoint: string,
): Promise<ApiResponse<{ unsubscribed: boolean; deletedCount: number }>> => {
  return apiClient("/notifications/push/unsubscribe", {
    method: "POST",
    body: { endpoint },
  });
};

export const getEmailPreferences = async (): Promise<
  ApiResponse<EmailPreferencesResponse>
> => {
  return apiClient("/email-preferences", {
    method: "GET",
  });
};

export const updateEmailPreferences = async (payload: {
  jobRecommendationEmailsEnabled: boolean;
}): Promise<ApiResponse<EmailPreferencesResponse>> => {
  return apiClient("/email-preferences", {
    method: "PATCH",
    body: payload,
  });
};
