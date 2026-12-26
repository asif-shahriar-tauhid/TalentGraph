function sanitizeTargetUrl(raw) {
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

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let payload = {};
  if (event.data) {
    try {
      payload = event.data.json() || {};
    } catch {
      const text = event.data.text();
      payload = {
        title: "TalentGraph",
        body: text,
      };
    }
  }

  const title =
    typeof payload.title === "string" && payload.title.trim()
      ? payload.title.trim()
      : "TalentGraph";
  const body =
    typeof payload.body === "string"
      ? payload.body
      : typeof payload.message === "string"
        ? payload.message
        : "";
  const category =
    typeof payload.category === "string" && payload.category.trim()
      ? payload.category.trim()
      : "NOTIFICATION";
  const createdAt =
    typeof payload.createdAt === "string" && payload.createdAt.trim()
      ? payload.createdAt.trim()
      : String(Date.now());
  const id =
    typeof payload.id === "string" && payload.id.trim()
      ? payload.id.trim()
      : null;
  const targetUrl = sanitizeTargetUrl(payload.targetUrl);
  const tag = id || `${category}:${createdAt}`;

  event.waitUntil(
    (async () => {
      await self.registration.showNotification(title, {
        body,
        icon: "/icon-192.png",
        badge: "/badge-96.png",
        tag,
        renotify: false,
        data: { targetUrl, id },
      });

      const windowClients = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      for (const client of windowClients) {
        client.postMessage({
          type: "TG_NOTIFICATION_PUSH",
          id,
        });
      }
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = sanitizeTargetUrl(event.notification?.data?.targetUrl);
  const fullUrl = new URL(targetUrl, self.location.origin).href;

  event.waitUntil(
    (async () => {
      const windowClients = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });

      const sameOriginClient = windowClients.find((client) => {
        try {
          return new URL(client.url).origin === self.location.origin;
        } catch {
          return false;
        }
      });

      if (sameOriginClient) {
        await sameOriginClient.focus();
        const isSameOriginTarget =
          new URL(fullUrl).origin === self.location.origin;
        if (isSameOriginTarget && sameOriginClient.url !== fullUrl) {
          if (typeof sameOriginClient.navigate === "function") {
            await sameOriginClient.navigate(fullUrl);
            return;
          }
        } else {
          return;
        }
      }

      if (typeof self.clients.openWindow === "function") {
        await self.clients.openWindow(fullUrl);
      }
    })(),
  );
});
