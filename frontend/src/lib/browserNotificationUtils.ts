export type DesktopAlertStatus =
  | "unsupported"
  | "denied"
  | "disabled"
  | "tab-only"
  | "background";

export function sanitizeNotificationTargetUrl(raw?: string | null): string {
  if (typeof raw !== "string") return "/";
  const trimmed = raw.trim();
  if (!trimmed) return "/";
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.href;
    }
  } catch {
    return "/";
  }
  return "/";
}

export function urlBase64ToUint8Array(
  base64String: string,
): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding)
    .replaceAll("-", "+")
    .replaceAll("_", "/");

  const rawData = atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);

  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function resolveDesktopAlertStatus(params: {
  notificationSupported: boolean;
  permission: string | null;
  prefEnabled: boolean;
  hasActivePushSubscription: boolean;
}): DesktopAlertStatus {
  if (!params.notificationSupported) return "unsupported";
  if (params.permission === "denied") return "denied";
  if (!params.prefEnabled || params.permission !== "granted") {
    return "disabled";
  }
  return params.hasActivePushSubscription ? "background" : "tab-only";
}

export function computeNotificationTag(item: {
  id?: string | null;
  category?: string | null;
  createdAt?: string | null;
}): string {
  const id = item.id?.trim();
  if (id) return id;
  const category = item.category?.trim() || "NOTIFICATION";
  const createdAt = item.createdAt?.trim() || "0";
  return `${category}:${createdAt}`;
}
