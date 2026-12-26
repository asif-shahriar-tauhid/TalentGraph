import * as webpush from "web-push";
import config from "../../config";
import { prisma } from "../../lib/prisma";

export interface IWebPushPayloadInput {
  id?: string;
  category: string;
  title: string;
  message: string;
  targetUrl?: string | null;
  createdAt?: Date | string;
}

export interface IWebPushSendResult {
  sent: number;
  pruned: number;
  skipped?: boolean;
}

interface IPushSubscriptionRow {
  id: string;
  userId?: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

let configuredFingerprint: string | null = null;
let missingVapidWarned = false;

const getVapidEnv = () => {
  const publicKey = (
    process.env.VAPID_PUBLIC_KEY !== undefined
      ? process.env.VAPID_PUBLIC_KEY
      : config.vapid_public_key
  ).trim();
  const privateKey = (
    process.env.VAPID_PRIVATE_KEY !== undefined
      ? process.env.VAPID_PRIVATE_KEY
      : config.vapid_private_key
  ).trim();
  const subject =
    (process.env.VAPID_SUBJECT !== undefined
      ? process.env.VAPID_SUBJECT
      : config.vapid_subject
    ).trim() || "mailto:admin@talentgraph.app";

  return { publicKey, privateKey, subject };
};

/** Returns the configured VAPID public key when both public and private keys are set. */
export const getVapidPublicKey = (): string | null => {
  const { publicKey, privateKey } = getVapidEnv();
  if (!publicKey || !privateKey) {
    return null;
  }
  return publicKey;
};

const ensureVapidConfigured = (): boolean => {
  const { publicKey, privateKey, subject } = getVapidEnv();
  if (!publicKey || !privateKey) {
    if (!missingVapidWarned) {
      missingVapidWarned = true;
      console.warn(
        "[notification.push] VAPID keys are not configured; Web Push delivery is disabled (falling back to tab-open alerts).",
      );
    }
    return false;
  }

  const fingerprint = `${subject}|${publicKey}|${privateKey}`;
  if (configuredFingerprint === fingerprint) {
    return true;
  }

  try {
    webpush.setVapidDetails(subject, publicKey, privateKey);
    configuredFingerprint = fingerprint;
    return true;
  } catch (err) {
    const code = (err as { code?: string })?.code ?? "CONFIG_ERROR";
    console.warn(`[notification.push] Failed to configure VAPID details (${code}).`);
    return false;
  }
};

const buildCompactPayload = (input: IWebPushPayloadInput): string => {
  const createdAt =
    input.createdAt instanceof Date
      ? input.createdAt.toISOString()
      : (input.createdAt ?? new Date().toISOString());

  return JSON.stringify({
    ...(input.id ? { id: input.id } : {}),
    category: input.category,
    title: input.title.slice(0, 120),
    body: input.message.slice(0, 240),
    targetUrl: input.targetUrl ?? null,
    createdAt,
  });
};

const extractStatusCode = (reason: unknown): number | undefined => {
  const statusCode = (reason as { statusCode?: unknown })?.statusCode;
  return typeof statusCode === "number" ? statusCode : undefined;
};

export const _pushInternals = {
  sendNotification: (
    subscription: webpush.PushSubscription,
    payload?: string | Buffer | null,
    options?: webpush.RequestOptions,
  ) => webpush.sendNotification(subscription, payload, options),
  resetState: () => {
    configuredFingerprint = null;
    missingVapidWarned = false;
  },
};

const deliverAndPrune = async (
  deliveries: Array<{ sub: IPushSubscriptionRow; payload: string }>,
): Promise<IWebPushSendResult> => {
  if (deliveries.length === 0) {
    return { sent: 0, pruned: 0 };
  }

  const results = await Promise.allSettled(
    deliveries.map(({ sub, payload }) =>
      _pushInternals.sendNotification(
        {
          endpoint: sub.endpoint,
          keys: { p256dh: sub.p256dh, auth: sub.auth },
        },
        payload,
        { TTL: 86_400 },
      ),
    ),
  );

  let sent = 0;
  const staleIds = new Set<string>();

  for (let i = 0; i < results.length; i++) {
    const outcome = results[i]!;
    if (outcome.status === "fulfilled") {
      sent += 1;
      continue;
    }

    const statusCode = extractStatusCode(outcome.reason);
    if (statusCode === 404 || statusCode === 410) {
      staleIds.add(deliveries[i]!.sub.id);
    } else {
      console.warn(
        `[notification.push] Push delivery failed (status=${statusCode ?? "unknown"}).`,
      );
    }
  }

  let pruned = 0;
  if (staleIds.size > 0) {
    try {
      const deleted = await prisma.pushSubscription.deleteMany({
        where: { id: { in: [...staleIds] } },
      });
      pruned = deleted.count ?? staleIds.size;
    } catch (err) {
      const code = (err as { code?: string })?.code ?? "DB_ERROR";
      console.warn(
        `[notification.push] Failed to prune stale push subscriptions (${code}).`,
      );
    }
  }

  return { sent, pruned };
};

/** Sends a Web Push notification to all subscriptions belonging to a user. */
export const sendWebPushToUser = async (
  userId: string,
  payload: IWebPushPayloadInput,
): Promise<IWebPushSendResult> => {
  if (!ensureVapidConfigured()) {
    return { sent: 0, pruned: 0, skipped: true };
  }

  try {
    const subscriptions = await prisma.pushSubscription.findMany({
      where: { userId },
      select: { id: true, endpoint: true, p256dh: true, auth: true },
    });

    if (subscriptions.length === 0) {
      return { sent: 0, pruned: 0 };
    }

    const body = buildCompactPayload(payload);
    return await deliverAndPrune(
      subscriptions.map((sub) => ({ sub, payload: body })),
    );
  } catch (err) {
    const code = (err as { statusCode?: number; code?: string })?.statusCode ??
      (err as { code?: string })?.code ??
      "unknown";
    console.warn(
      `[notification.push] Unexpected error sending push (status=${code}).`,
    );
    return { sent: 0, pruned: 0 };
  }
};

/** Sends a batch of Web Push notifications grouped in a single subscription lookup. */
export const sendWebPushBatch = async (
  items: Array<{ userId: string; payload: IWebPushPayloadInput }>,
): Promise<IWebPushSendResult> => {
  if (items.length === 0) {
    return { sent: 0, pruned: 0 };
  }

  if (!ensureVapidConfigured()) {
    return { sent: 0, pruned: 0, skipped: true };
  }

  try {
    const userIds = [...new Set(items.map((item) => item.userId))];
    const subscriptions = await prisma.pushSubscription.findMany({
      where: { userId: { in: userIds } },
      select: {
        id: true,
        userId: true,
        endpoint: true,
        p256dh: true,
        auth: true,
      },
    });

    if (subscriptions.length === 0) {
      return { sent: 0, pruned: 0 };
    }

    const byUser = new Map<string, IPushSubscriptionRow[]>();
    for (const sub of subscriptions) {
      const list = byUser.get(sub.userId);
      if (list) {
        list.push(sub);
      } else {
        byUser.set(sub.userId, [sub]);
      }
    }

    const deliveries: Array<{ sub: IPushSubscriptionRow; payload: string }> = [];
    for (const item of items) {
      const userSubs = byUser.get(item.userId);
      if (!userSubs || userSubs.length === 0) continue;
      const body = buildCompactPayload(item.payload);
      for (const sub of userSubs) {
        deliveries.push({ sub, payload: body });
      }
    }

    return await deliverAndPrune(deliveries);
  } catch (err) {
    const code = (err as { statusCode?: number; code?: string })?.statusCode ??
      (err as { code?: string })?.code ??
      "unknown";
    console.warn(
      `[notification.push] Unexpected error sending push batch (status=${code}).`,
    );
    return { sent: 0, pruned: 0 };
  }
};
