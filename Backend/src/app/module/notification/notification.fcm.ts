import { cert, getApps, initializeApp, type App } from "firebase-admin/app";
import {
  getMessaging,
  type BatchResponse,
  type MulticastMessage,
} from "firebase-admin/messaging";
import config from "../../config";
import { prisma } from "../../lib/prisma";
import type { IWebPushPayloadInput } from "./notification.push";

export type IFcmPayloadInput = IWebPushPayloadInput;

export interface IFcmSendResult {
  sent: number;
  pruned: number;
  skipped?: boolean;
}

interface IMobilePushTokenRow {
  id: string;
  userId?: string;
  token: string;
}

interface IFirebaseCredentials {
  projectId: string;
  clientEmail: string;
  privateKey: string;
}

const FCM_BATCH_SIZE = 500;
const ANDROID_CHANNEL_ID = "talentgraph_notifications";
const DEAD_TOKEN_CODES = new Set([
  "messaging/registration-token-not-registered",
  "messaging/invalid-registration-token",
]);

let missingConfigWarned = false;

const getFirebaseEnv = (name: keyof NodeJS.ProcessEnv, fallback: string): string =>
  (process.env[name] !== undefined ? process.env[name] ?? "" : fallback).trim();

const parseServiceAccountJson = (raw: string): IFirebaseCredentials | null => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    try {
      parsed = JSON.parse(Buffer.from(raw, "base64").toString("utf8"));
    } catch {
      return null;
    }
  }

  if (!parsed || typeof parsed !== "object") return null;
  const obj = parsed as Record<string, unknown>;
  const projectId = String(obj.project_id ?? obj.projectId ?? "").trim();
  const clientEmail = String(obj.client_email ?? obj.clientEmail ?? "").trim();
  const privateKey = String(obj.private_key ?? obj.privateKey ?? "")
    .trim()
    .replace(/\\n/g, "\n");

  if (!projectId || !clientEmail || !privateKey) return null;
  return { projectId, clientEmail, privateKey };
};

const resolveFirebaseCredentials = (): IFirebaseCredentials | null => {
  const rawJson = getFirebaseEnv(
    "FIREBASE_SERVICE_ACCOUNT_JSON",
    config.firebase_service_account_json,
  );
  if (rawJson) {
    const creds = parseServiceAccountJson(rawJson);
    if (creds) return creds;
    if (!missingConfigWarned) {
      missingConfigWarned = true;
      console.warn(
        "[notification.fcm] Invalid FIREBASE_SERVICE_ACCOUNT_JSON; FCM mobile push delivery is disabled.",
      );
    }
    return null;
  }

  const projectId = getFirebaseEnv("FIREBASE_PROJECT_ID", config.firebase_project_id);
  const clientEmail = getFirebaseEnv(
    "FIREBASE_CLIENT_EMAIL",
    config.firebase_client_email,
  );
  const privateKey = getFirebaseEnv(
    "FIREBASE_PRIVATE_KEY",
    config.firebase_private_key,
  ).replace(/\\n/g, "\n");

  if (projectId && clientEmail && privateKey) {
    return { projectId, clientEmail, privateKey };
  }

  if (!missingConfigWarned) {
    missingConfigWarned = true;
    console.warn(
      "[notification.fcm] Firebase credentials are not configured; FCM mobile push delivery is disabled.",
    );
  }
  return null;
};

const ensureFirebaseApp = (): App => {
  const existing = getApps()[0];
  if (existing) return existing;

  const creds = resolveFirebaseCredentials();
  if (!creds) {
    throw new Error("Firebase credentials are not configured.");
  }

  return initializeApp({ credential: cert(creds) });
};

const buildMulticastMessage = (
  tokens: string[],
  payload: IFcmPayloadInput,
): MulticastMessage => {
  const createdAt =
    payload.createdAt instanceof Date
      ? payload.createdAt.toISOString()
      : (payload.createdAt ?? new Date().toISOString());

  return {
    tokens,
    notification: {
      title: payload.title.slice(0, 120),
      body: payload.message.slice(0, 240),
    },
    data: {
      ...(payload.id ? { id: String(payload.id) } : {}),
      category: String(payload.category),
      targetUrl: String(payload.targetUrl ?? ""),
      createdAt,
    },
    android: {
      priority: "high",
      notification: {
        channelId: ANDROID_CHANNEL_ID,
        sound: "default",
        defaultVibrateTimings: true,
      },
    },
  };
};

export const _fcmInternals = {
  sendEachForMulticast: async (message: MulticastMessage): Promise<BatchResponse> => {
    const app = ensureFirebaseApp();
    return getMessaging(app).sendEachForMulticast(message);
  },
  resetState: () => {
    missingConfigWarned = false;
  },
};

const deliverGroupsAndPrune = async (
  groups: Array<{ payload: IFcmPayloadInput; rows: IMobilePushTokenRow[] }>,
): Promise<IFcmSendResult> => {
  let sent = 0;
  const staleIds = new Set<string>();

  for (const group of groups) {
    for (let i = 0; i < group.rows.length; i += FCM_BATCH_SIZE) {
      const chunk = group.rows.slice(i, i + FCM_BATCH_SIZE);
      const message = buildMulticastMessage(
        chunk.map((row) => row.token),
        group.payload,
      );

      let response: BatchResponse;
      try {
        response = await _fcmInternals.sendEachForMulticast(message);
      } catch (err) {
        const code = (err as { code?: string })?.code ?? "unknown";
        console.warn(`[notification.fcm] FCM multicast failed (code=${code}).`);
        continue;
      }

      for (let j = 0; j < response.responses.length; j++) {
        const outcome = response.responses[j]!;
        if (outcome.success) {
          sent += 1;
          continue;
        }

        const code = outcome.error?.code;
        if (code && DEAD_TOKEN_CODES.has(code)) {
          staleIds.add(chunk[j]!.id);
        } else {
          console.warn(
            `[notification.fcm] FCM delivery failed (code=${code ?? "unknown"}).`,
          );
        }
      }
    }
  }

  let pruned = 0;
  if (staleIds.size > 0) {
    try {
      const deleted = await prisma.mobilePushToken.deleteMany({
        where: { id: { in: [...staleIds] } },
      });
      pruned = deleted.count ?? staleIds.size;
    } catch (err) {
      const code = (err as { code?: string })?.code ?? "DB_ERROR";
      console.warn(
        `[notification.fcm] Failed to prune stale mobile push tokens (${code}).`,
      );
    }
  }

  return { sent, pruned };
};

/** Sends an FCM notification to all mobile device tokens belonging to a user. */
export const sendFcmToUser = async (
  userId: string,
  payload: IFcmPayloadInput,
): Promise<IFcmSendResult> => {
  if (!resolveFirebaseCredentials()) {
    return { sent: 0, pruned: 0, skipped: true };
  }

  try {
    const rows = await prisma.mobilePushToken.findMany({
      where: { userId },
      select: { id: true, token: true },
    });

    if (rows.length === 0) {
      return { sent: 0, pruned: 0 };
    }

    return await deliverGroupsAndPrune([{ payload, rows }]);
  } catch (err) {
    const code = (err as { code?: string })?.code ?? "unknown";
    console.warn(`[notification.fcm] Unexpected error sending FCM (code=${code}).`);
    return { sent: 0, pruned: 0 };
  }
};

/** Sends a batch of FCM notifications grouped in a single token lookup. */
export const sendFcmBatch = async (
  items: Array<{ userId: string; payload: IFcmPayloadInput }>,
): Promise<IFcmSendResult> => {
  if (items.length === 0) {
    return { sent: 0, pruned: 0 };
  }

  if (!resolveFirebaseCredentials()) {
    return { sent: 0, pruned: 0, skipped: true };
  }

  try {
    const userIds = [...new Set(items.map((item) => item.userId))];
    const rows = await prisma.mobilePushToken.findMany({
      where: { userId: { in: userIds } },
      select: { id: true, userId: true, token: true },
    });

    if (rows.length === 0) {
      return { sent: 0, pruned: 0 };
    }

    const byUser = new Map<string, IMobilePushTokenRow[]>();
    for (const row of rows) {
      const list = byUser.get(row.userId);
      if (list) {
        list.push(row);
      } else {
        byUser.set(row.userId, [row]);
      }
    }

    const groups: Array<{ payload: IFcmPayloadInput; rows: IMobilePushTokenRow[] }> = [];
    for (const item of items) {
      const userRows = byUser.get(item.userId);
      if (!userRows || userRows.length === 0) continue;
      groups.push({ payload: item.payload, rows: userRows });
    }

    return await deliverGroupsAndPrune(groups);
  } catch (err) {
    const code = (err as { code?: string })?.code ?? "unknown";
    console.warn(
      `[notification.fcm] Unexpected error sending FCM batch (code=${code}).`,
    );
    return { sent: 0, pruned: 0 };
  }
};
