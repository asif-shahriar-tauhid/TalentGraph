import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  deleteNotification,
  getUnreadNotificationCount,
  listNotifications,
  markAllNotificationsAsRead,
  markNotificationAsRead,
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
    refetchInterval: enabled ? 60_000 : false,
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
