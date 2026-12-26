import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  deleteNotification,
  getEmailPreferences,
  getUnreadNotificationCount,
  listNotifications,
  markAllNotificationsAsRead,
  markNotificationAsRead,
  updateEmailPreferences,
} from "@/api/notification.api";
import { gooeyToast } from "@/components/ui/goey-toaster";
import type { NotificationFilter } from "@/types";
import { getApiErrorMessage } from "./hookUtils";

export const useNotifications = (
  filters?: NotificationFilter,
  enabled = true,
) => {
  return useQuery({
    queryKey: ["notifications", filters ?? {}],
    queryFn: () => listNotifications(filters),
    enabled,
  });
};

export const useUnreadNotificationCount = (enabled = true) => {
  return useQuery({
    queryKey: ["notifications-unread-count"],
    queryFn: () => getUnreadNotificationCount(),
    enabled,
    refetchInterval: enabled ? 15_000 : false,
  });
};

export const useMarkNotificationAsRead = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (notificationId: string) =>
      markNotificationAsRead(notificationId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
      queryClient.invalidateQueries({
        queryKey: ["notifications-unread-count"],
      });
    },
    onError: (error: unknown) => {
      gooeyToast.error("Action Failed", {
        description: getApiErrorMessage(
          error,
          "Could not mark notification as read.",
        ),
      });
    },
  });
};

export const useMarkAllNotificationsAsRead = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => markAllNotificationsAsRead(),
    onSuccess: (response) => {
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
      queryClient.invalidateQueries({
        queryKey: ["notifications-unread-count"],
      });
      gooeyToast.success("Notifications Cleared", {
        description: response.message || "All notifications marked as read.",
      });
    },
    onError: (error: unknown) => {
      gooeyToast.error("Action Failed", {
        description: getApiErrorMessage(
          error,
          "Could not mark all notifications as read.",
        ),
      });
    },
  });
};

export const useDeleteNotification = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (notificationId: string) => deleteNotification(notificationId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
      queryClient.invalidateQueries({
        queryKey: ["notifications-unread-count"],
      });
    },
    onError: (error: unknown) => {
      gooeyToast.error("Delete Failed", {
        description: getApiErrorMessage(
          error,
          "Could not delete notification.",
        ),
      });
    },
  });
};

export const useEmailPreferences = (enabled = true) => {
  return useQuery({
    queryKey: ["email-preferences"],
    queryFn: () => getEmailPreferences(),
    enabled,
  });
};

export const useUpdateEmailPreferences = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: { jobRecommendationEmailsEnabled: boolean }) =>
      updateEmailPreferences(payload),
    onSuccess: (response) => {
      queryClient.setQueryData(["email-preferences"], response);
      queryClient.invalidateQueries({ queryKey: ["email-preferences"] });
      const optedIn = response.data?.jobRecommendationEmailsEnabled;
      gooeyToast.success(
        optedIn ? "Digest Emails Enabled" : "Digest Emails Disabled",
        {
          description:
            response.message ||
            (optedIn
              ? "You will receive weekly job recommendation digests."
              : "You have unsubscribed from job recommendation digests."),
        },
      );
    },
    onError: (error: unknown) => {
      gooeyToast.error("Update Failed", {
        description: getApiErrorMessage(
          error,
          "Could not update email preferences.",
        ),
      });
    },
  });
};
