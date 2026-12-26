"use client";

import {
  Bell,
  BellOff,
  BellRing,
  Check,
  CheckCheck,
  ExternalLink,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  useDeleteNotification,
  useMarkAllNotificationsAsRead,
  useMarkNotificationAsRead,
  useNotifications,
  useUnreadNotificationCount,
} from "@/hooks";
import {
  DESKTOP_ALERTS_CHANGED_EVENT,
  type DesktopAlertStatus,
  disableDesktopAlerts,
  enableDesktopAlerts,
  getDesktopAlertStatus,
} from "@/lib/browserNotifications";
import type { NotificationItem, UserRole } from "@/types";

interface NotificationBellPopoverProps {
  enabled: boolean;
  role?: UserRole | string | null;
  align?: "right" | "left";
}

function formatRelativeTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const diffSec = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (diffSec < 60) return "Just now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86_400) return `${Math.floor(diffSec / 3600)}h ago`;
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function NotificationBellPopover({
  enabled,
  role,
  align = "right",
}: NotificationBellPopoverProps) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [alertStatus, setAlertStatus] =
    useState<DesktopAlertStatus>("unsupported");
  const [alertBusy, setAlertBusy] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const unreadQuery = useUnreadNotificationCount(enabled);
  const listQuery = useNotifications({ limit: 8 }, enabled && isOpen);
  const markReadMutation = useMarkNotificationAsRead();
  const markAllMutation = useMarkAllNotificationsAsRead();
  const deleteMutation = useDeleteNotification();

  const unreadCount = unreadQuery.data?.data?.unreadCount ?? 0;
  const notifications = listQuery.data?.data ?? [];

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    const syncAlertStatus = () => {
      void getDesktopAlertStatus().then((status) => {
        if (active) setAlertStatus(status);
      });
    };
    if (isOpen) {
      syncAlertStatus();
    }
    window.addEventListener(DESKTOP_ALERTS_CHANGED_EVENT, syncAlertStatus);
    return () => {
      active = false;
      window.removeEventListener(DESKTOP_ALERTS_CHANGED_EVENT, syncAlertStatus);
    };
  }, [enabled, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  if (!enabled) return null;

  const badgeText = unreadCount > 99 ? "99+" : String(unreadCount);

  const handleOpenNotification = (item: NotificationItem) => {
    if (!item.isRead) {
      markReadMutation.mutate(item.id);
    }
    const target = item.targetUrl?.trim();
    if (!target) return;
    setIsOpen(false);
    if (target.startsWith("/") && !target.startsWith("//")) {
      router.push(target);
    } else if (/^https?:\/\//i.test(target)) {
      window.open(target, "_blank", "noopener,noreferrer");
    }
  };

  const handleToggleDesktopAlerts = async () => {
    if (alertBusy || alertStatus === "unsupported" || alertStatus === "denied") {
      return;
    }
    setAlertBusy(true);
    try {
      const nextStatus =
        alertStatus === "disabled"
          ? await enableDesktopAlerts()
          : await disableDesktopAlerts();
      setAlertStatus(nextStatus);
    } finally {
      setAlertBusy(false);
    }
  };

  const alertCopy =
    alertStatus === "background"
      ? "Desktop alerts on (even when closed)"
      : alertStatus === "tab-only"
        ? "Tab alerts on (open tab)"
        : alertStatus === "denied"
          ? "Blocked in browser settings"
          : "Get Windows / Linux desktop alerts";

  const alertsActive =
    alertStatus === "background" || alertStatus === "tab-only";

  return (
    <div className="relative" ref={containerRef}>
      <button
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        aria-label={
          unreadCount > 0
            ? `Notifications (${unreadCount} unread)`
            : "Notifications"
        }
        className="relative flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-slate-300 bg-slate-100 text-slate-800 transition-colors hover:bg-slate-200 hover:text-slate-950 dark:border-white/15 dark:bg-white/5 dark:text-zinc-200 dark:hover:bg-white/10 dark:hover:text-white"
        onClick={() => setIsOpen((open) => !open)}
        title="Notifications"
        type="button"
      >
        <Bell aria-hidden="true" className="size-4" />
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#F97316] px-1 font-mono text-[10px] font-bold leading-none text-[#090D16] shadow-xs">
            {badgeText}
          </span>
        )}
      </button>

      {isOpen && (
        <div
          aria-label="Notifications panel"
          className={`fixed right-3 top-16 z-50 w-[min(22rem,calc(100vw-1.5rem))] overflow-hidden rounded-xl border border-slate-200 bg-white text-[#090D16] shadow-2xl dark:border-white/10 dark:bg-[#121417] dark:text-zinc-100 sm:absolute sm:top-full sm:mt-2 ${
            align === "right" ? "sm:right-0" : "sm:left-0"
          }`}
          role="dialog"
        >
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-[#F8FAFC] px-4 py-3 dark:border-white/[0.08] dark:bg-[#0B0C0E]">
            <div className="flex items-center gap-2">
              <h2 className="text-xs font-bold uppercase tracking-wider text-[#090D16] dark:text-white">
                Notifications
              </h2>
              {unreadCount > 0 && (
                <span className="rounded-full bg-orange-100 px-2 py-0.5 font-mono text-[10px] font-bold text-orange-900 dark:bg-orange-500/20 dark:text-orange-300">
                  {unreadCount} unread
                </span>
              )}
            </div>
            <button
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold text-emerald-700 transition-colors hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-50 dark:text-emerald-300 dark:hover:bg-emerald-500/10"
              disabled={unreadCount === 0 || markAllMutation.isPending}
              onClick={() => markAllMutation.mutate()}
              type="button"
            >
              <CheckCheck aria-hidden="true" className="size-3.5" />
              Mark all read
            </button>
          </div>

          {alertStatus !== "unsupported" && (
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2 text-[11px] dark:border-white/[0.06] dark:bg-[#121417]">
              <div className="flex min-w-0 items-center gap-1.5 text-slate-600 dark:text-zinc-300">
                {alertsActive ? (
                  <BellRing
                    aria-hidden="true"
                    className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                  />
                ) : alertStatus === "denied" ? (
                  <BellOff
                    aria-hidden="true"
                    className="size-3.5 shrink-0 text-amber-600 dark:text-amber-400"
                  />
                ) : (
                  <Bell
                    aria-hidden="true"
                    className="size-3.5 shrink-0 text-[#E85D04] dark:text-[#F97316]"
                  />
                )}
                <span className="truncate">{alertCopy}</span>
              </div>
              {alertStatus !== "denied" && (
                <button
                  className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                    alertsActive
                      ? "border border-slate-300 bg-slate-100 text-slate-700 hover:bg-slate-200 dark:border-white/15 dark:bg-white/5 dark:text-zinc-200 dark:hover:bg-white/10"
                      : "bg-[#F97316] text-[#090D16] hover:bg-[#E85D04] hover:text-white"
                  }`}
                  disabled={alertBusy}
                  onClick={() => {
                    void handleToggleDesktopAlerts();
                  }}
                  type="button"
                >
                  {alertBusy ? "..." : alertsActive ? "Turn off" : "Enable"}
                </button>
              )}
            </div>
          )}

          <div className="max-h-96 overflow-y-auto divide-y divide-slate-200 dark:divide-white/[0.06]">
            {listQuery.isLoading ? (
              <div className="space-y-2 p-4">
                {Array.from({ length: 3 }).map((_, idx) => (
                  <div
                    className="h-14 animate-pulse rounded-lg bg-slate-100 dark:bg-white/5"
                    key={idx}
                  />
                ))}
              </div>
            ) : listQuery.isError ? (
              <div className="p-5 text-center text-xs text-rose-700 dark:text-rose-300">
                Could not load notifications right now.
              </div>
            ) : notifications.length === 0 ? (
              <div className="px-4 py-10 text-center">
                <Bell
                  aria-hidden="true"
                  className="mx-auto mb-2 size-5 text-slate-400 dark:text-zinc-500"
                />
                <p className="text-xs font-semibold text-[#090D16] dark:text-white">
                  You&apos;re all caught up
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
                  New updates on applications, verification, and syncs will
                  appear here.
                </p>
              </div>
            ) : (
              notifications.map((item) => {
                const hasLink = Boolean(item.targetUrl?.trim());
                return (
                  <div
                    className={`flex items-start justify-between gap-2 px-4 py-3 text-xs transition-colors ${
                      item.isRead
                        ? "bg-white dark:bg-[#121417]"
                        : "bg-orange-50/60 dark:bg-[#1A1612]"
                    }`}
                    key={item.id}
                  >
                    <button
                      className={`min-w-0 flex-1 text-left ${
                        hasLink ? "cursor-pointer hover:opacity-85" : "cursor-default"
                      }`}
                      onClick={() => handleOpenNotification(item)}
                      type="button"
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        {!item.isRead && (
                          <span
                            aria-label="Unread"
                            className="size-1.5 shrink-0 rounded-full bg-[#F97316]"
                          />
                        )}
                        <span className="rounded border border-slate-200 bg-[#F8FAFC] px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-zinc-300">
                          {item.category}
                        </span>
                        <span className="font-mono text-[10px] text-slate-500 dark:text-zinc-400">
                          {formatRelativeTime(item.createdAt)}
                        </span>
                      </div>
                      <p className="mt-1 font-semibold text-[#090D16] dark:text-white">
                        {item.title}
                      </p>
                      <p className="mt-0.5 line-clamp-2 leading-relaxed text-slate-600 dark:text-zinc-400">
                        {item.message}
                      </p>
                      {hasLink && (
                        <span className="mt-1 inline-flex items-center gap-1 font-medium text-[#D4621A]">
                          Open details
                          <ExternalLink aria-hidden="true" className="size-3" />
                        </span>
                      )}
                    </button>

                    <div className="flex shrink-0 flex-col items-end gap-1">
                      {!item.isRead && (
                        <button
                          aria-label={`Mark "${item.title}" as read`}
                          className="rounded p-1 text-slate-500 transition-colors hover:bg-slate-200 hover:text-emerald-700 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-emerald-300"
                          disabled={markReadMutation.isPending}
                          onClick={() => markReadMutation.mutate(item.id)}
                          title="Mark as read"
                          type="button"
                        >
                          <Check aria-hidden="true" className="size-3.5" />
                        </button>
                      )}
                      <button
                        aria-label={`Delete "${item.title}"`}
                        className="rounded p-1 text-slate-500 transition-colors hover:bg-rose-100 hover:text-rose-700 dark:text-zinc-400 dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
                        disabled={deleteMutation.isPending}
                        onClick={() => deleteMutation.mutate(item.id)}
                        title="Delete notification"
                        type="button"
                      >
                        <Trash2 aria-hidden="true" className="size-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {role === "CANDIDATE" && (
            <div className="border-t border-slate-200 bg-[#F8FAFC] px-4 py-2.5 text-center dark:border-white/[0.08] dark:bg-[#0B0C0E]">
              <Link
                className="text-xs font-semibold text-[#D4621A] hover:underline"
                href="/candidate/notifications"
                onClick={() => setIsOpen(false)}
              >
                View all notifications
              </Link>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
