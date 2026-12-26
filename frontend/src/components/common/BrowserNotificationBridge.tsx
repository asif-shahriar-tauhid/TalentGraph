"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { listNotifications } from "@/api/notification.api";
import {
  computeNotificationTag,
  DESKTOP_ALERTS_CHANGED_EVENT,
  getActivePushSubscription,
  isDesktopAlertsPrefEnabled,
  isNotificationSupported,
  registerNotificationSW,
  sanitizeNotificationTargetUrl,
} from "@/lib/browserNotifications";
import { useAuth } from "@/providers/authProvider";

const POLL_INTERVAL_MS = 15_000;

export function BrowserNotificationBridge() {
  const { user, isAuthenticated } = useAuth();
  const queryClient = useQueryClient();
  const router = useRouter();

  const seenIdsRef = useRef<Set<string>>(new Set());
  const seededForUserRef = useRef<string | null>(null);
  const hasActivePushRef = useRef<boolean>(false);
  const inFlightRef = useRef<boolean>(false);

  const userId = isAuthenticated ? (user?.id ?? null) : null;

  useEffect(() => {
    if (!userId) {
      seenIdsRef.current = new Set();
      seededForUserRef.current = null;
      hasActivePushRef.current = false;
      return;
    }

    if (seededForUserRef.current !== userId) {
      seenIdsRef.current = new Set();
      seededForUserRef.current = null;
    }

    let cancelled = false;

    const refreshPushStatus = async () => {
      const sub = await getActivePushSubscription();
      if (!cancelled) {
        hasActivePushRef.current = Boolean(sub);
      }
    };

    void registerNotificationSW().then(() => refreshPushStatus());

    const handleAlertsChanged = () => {
      void refreshPushStatus();
    };
    window.addEventListener(DESKTOP_ALERTS_CHANGED_EVENT, handleAlertsChanged);

    const handleSwMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; id?: string | null } | null;
      if (data?.type !== "TG_NOTIFICATION_PUSH") return;
      if (data.id) {
        seenIdsRef.current.add(data.id);
      }
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
      queryClient.invalidateQueries({
        queryKey: ["notifications-unread-count"],
      });
    };

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.addEventListener("message", handleSwMessage);
    }

    const pollUnread = async () => {
      if (cancelled || inFlightRef.current) return;
      if (document.visibilityState !== "visible") return;

      inFlightRef.current = true;
      try {
        const res = await listNotifications({ limit: 10, isRead: "false" });
        if (cancelled) return;
        const items = Array.isArray(res?.data) ? res.data : [];

        if (seededForUserRef.current !== userId) {
          for (const item of items) {
            if (item.id) seenIdsRef.current.add(item.id);
          }
          seededForUserRef.current = userId;
          return;
        }

        const freshItems = items.filter(
          (item) => item.id && !seenIdsRef.current.has(item.id),
        );
        if (freshItems.length === 0) return;

        for (const item of freshItems) {
          seenIdsRef.current.add(item.id);
        }

        queryClient.invalidateQueries({ queryKey: ["notifications"] });
        queryClient.invalidateQueries({
          queryKey: ["notifications-unread-count"],
        });

        const canNotify =
          isNotificationSupported() &&
          Notification.permission === "granted" &&
          isDesktopAlertsPrefEnabled();
        if (!canNotify) return;

        // Dynamically verify no active Web Push subscription exists so Option A
        // never duplicates Option B alerts.
        const activeSub = await getActivePushSubscription();
        hasActivePushRef.current = Boolean(activeSub);
        if (cancelled || activeSub) return;

        for (const item of freshItems) {
          try {
            const alert = new Notification(item.title, {
              body: item.message,
              icon: "/icon-192.png",
              badge: "/badge-96.png",
              tag: computeNotificationTag(item),
            });
            const safeUrl = sanitizeNotificationTargetUrl(item.targetUrl);
            alert.onclick = () => {
              try {
                window.focus();
                alert.close();
                if (safeUrl.startsWith("/") && !safeUrl.startsWith("//")) {
                  router.push(safeUrl);
                } else if (/^https?:\/\//i.test(safeUrl)) {
                  window.open(safeUrl, "_blank", "noopener,noreferrer");
                }
              } catch {
                // Ignore navigation failures from closed/unfocused windows.
              }
            };
          } catch {
            // Some browsers disallow direct new Notification() calls.
          }
        }
      } catch {
        // Silent retry on next interval.
      } finally {
        inFlightRef.current = false;
      }
    };

    void pollUnread();
    const timerId = window.setInterval(() => {
      void pollUnread();
    }, POLL_INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void pollUnread();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      cancelled = true;
      window.clearInterval(timerId);
      window.removeEventListener(
        DESKTOP_ALERTS_CHANGED_EVENT,
        handleAlertsChanged,
      );
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.removeEventListener("message", handleSwMessage);
      }
    };
  }, [userId, queryClient, router]);

  return null;
}
