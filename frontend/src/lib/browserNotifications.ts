import {
  getPushVapidPublicKey,
  subscribeWebPush,
  unsubscribeWebPush,
} from "@/api/notification.api";
import {
  computeNotificationTag,
  type DesktopAlertStatus,
  resolveDesktopAlertStatus,
  sanitizeNotificationTargetUrl,
  urlBase64ToUint8Array,
} from "./browserNotificationUtils";

export {
  computeNotificationTag,
  type DesktopAlertStatus,
  resolveDesktopAlertStatus,
  sanitizeNotificationTargetUrl,
  urlBase64ToUint8Array,
};

export const DESKTOP_ALERTS_PREF_KEY = "tg-desktop-alerts-enabled";
export const DESKTOP_ALERTS_CHANGED_EVENT = "tg:desktop-alerts-changed";

function notifyStatusChanged(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(DESKTOP_ALERTS_CHANGED_EVENT));
}

export function isNotificationSupported(): boolean {
  return typeof window !== "undefined" && "Notification" in window;
}

export function isPushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window
  );
}

export function isDesktopAlertsPrefEnabled(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(DESKTOP_ALERTS_PREF_KEY) === "true";
  } catch {
    return false;
  }
}

function setDesktopAlertsPref(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    if (enabled) {
      window.localStorage.setItem(DESKTOP_ALERTS_PREF_KEY, "true");
    } else {
      window.localStorage.removeItem(DESKTOP_ALERTS_PREF_KEY);
    }
  } catch {
    // Ignore storage quota or privacy-mode errors.
  }
}

export async function registerNotificationSW(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
    return null;
  }
  try {
    return await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  } catch {
    return null;
  }
}

async function getExistingRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
    return null;
  }
  try {
    const scoped = await navigator.serviceWorker.getRegistration("/");
    if (scoped) return scoped;
    return (await navigator.serviceWorker.getRegistration()) ?? null;
  } catch {
    return null;
  }
}

export async function getActivePushSubscription(): Promise<PushSubscription | null> {
  if (!isPushSupported()) return null;
  const registration = await getExistingRegistration();
  if (!registration) return null;
  try {
    return await registration.pushManager.getSubscription();
  } catch {
    return null;
  }
}

export async function getDesktopAlertStatus(): Promise<DesktopAlertStatus> {
  const notificationSupported = isNotificationSupported();
  if (!notificationSupported) {
    return "unsupported";
  }
  const permission = Notification.permission;
  const prefEnabled = isDesktopAlertsPrefEnabled();
  const hasActivePushSubscription =
    permission === "granted" && prefEnabled
      ? Boolean(await getActivePushSubscription())
      : false;

  return resolveDesktopAlertStatus({
    notificationSupported,
    permission,
    prefEnabled,
    hasActivePushSubscription,
  });
}

async function waitForReadyRegistration(
  timeoutMs = 5_000,
): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
    return null;
  }
  const timeoutPromise = new Promise<null>((resolve) => {
    window.setTimeout(() => resolve(null), timeoutMs);
  });
  try {
    return await Promise.race([navigator.serviceWorker.ready, timeoutPromise]);
  } catch {
    return null;
  }
}

/**
 * Enables OS desktop alerts. MUST be invoked from a direct user click handler.
 * Upgrades to Option B (Web Push via Service Worker) when supported and configured;
 * falls back cleanly to Option A (tab-open Notification API).
 */
export async function enableDesktopAlerts(): Promise<DesktopAlertStatus> {
  if (!isNotificationSupported()) return "unsupported";

  let permission: NotificationPermission;
  try {
    permission =
      Notification.permission === "granted"
        ? "granted"
        : await Notification.requestPermission();
  } catch {
    return getDesktopAlertStatus();
  }

  if (permission === "denied") {
    setDesktopAlertsPref(false);
    notifyStatusChanged();
    return "denied";
  }

  if (permission !== "granted") {
    notifyStatusChanged();
    return "disabled";
  }

  setDesktopAlertsPref(true);

  if (isPushSupported()) {
    try {
      const vapidRes = await getPushVapidPublicKey();
      const publicKey = vapidRes?.data?.publicKey;
      const pushEnabled = Boolean(vapidRes?.data?.enabled && publicKey);

      if (pushEnabled && publicKey) {
        const registered = await registerNotificationSW();
        const readyReg = (await waitForReadyRegistration(5_000)) ?? registered;

        if (readyReg?.pushManager) {
          const existing = await readyReg.pushManager.getSubscription();
          const subscription =
            existing ??
            (await readyReg.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: urlBase64ToUint8Array(publicKey),
            }));

          const json = subscription.toJSON();
          const p256dh = json.keys?.p256dh;
          const auth = json.keys?.auth;
          if (json.endpoint && p256dh && auth) {
            await subscribeWebPush({
              endpoint: json.endpoint,
              keys: { p256dh, auth },
              userAgent: navigator.userAgent.slice(0, 512),
            });
            notifyStatusChanged();
            return "background";
          }
        }
      }
    } catch {
      // Fall back cleanly to tab-only alerts (Option A).
    }
  }

  notifyStatusChanged();
  return "tab-only";
}

export async function disableDesktopAlerts(): Promise<DesktopAlertStatus> {
  setDesktopAlertsPref(false);

  try {
    const subscription = await getActivePushSubscription();
    if (subscription) {
      const endpoint = subscription.endpoint;
      if (endpoint) {
        await unsubscribeWebPush(endpoint).catch(() => undefined);
      }
      await subscription.unsubscribe().catch(() => undefined);
    }
  } catch {
    // Best-effort cleanup; never block caller (e.g. logout).
  }

  notifyStatusChanged();
  return getDesktopAlertStatus();
}
