import "../../../../test/setup";
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import * as webpush from "web-push";
import { prisma } from "../../../lib/prisma";
import { AppError } from "../../../utils/AppError";
import {
  _fcmInternals,
  sendFcmBatch,
  sendFcmToUser,
} from "../notification.fcm";
import {
  _pushInternals,
  getVapidPublicKey,
  sendWebPushBatch,
  sendWebPushToUser,
} from "../notification.push";
import { NotificationService } from "../notification.service";

describe("NotificationService", () => {
  const origCreate = prisma.notification.create;
  const origCreateMany = prisma.notification.createMany;
  const origFindMany = prisma.notification.findMany;
  const origFindFirst = prisma.notification.findFirst;
  const origCount = prisma.notification.count;
  const origUpdate = prisma.notification.update;
  const origUpdateMany = prisma.notification.updateMany;
  const origDelete = prisma.notification.delete;

  const origPushFindMany = prisma.pushSubscription.findMany;
  const origPushUpsert = prisma.pushSubscription.upsert;
  const origPushDeleteMany = prisma.pushSubscription.deleteMany;
  const origSendNotification = _pushInternals.sendNotification;
  const origVapidPublic = process.env.VAPID_PUBLIC_KEY;
  const origVapidPrivate = process.env.VAPID_PRIVATE_KEY;
  const origVapidSubject = process.env.VAPID_SUBJECT;

  const origMobileFindMany = prisma.mobilePushToken.findMany;
  const origMobileUpsert = prisma.mobilePushToken.upsert;
  const origMobileDeleteMany = prisma.mobilePushToken.deleteMany;
  const origSendMulticast = _fcmInternals.sendEachForMulticast;
  const origFcmJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  const origFcmProject = process.env.FIREBASE_PROJECT_ID;
  const origFcmEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const origFcmKey = process.env.FIREBASE_PRIVATE_KEY;

  afterEach(() => {
    (prisma.notification as any).create = origCreate;
    (prisma.notification as any).createMany = origCreateMany;
    (prisma.notification as any).findMany = origFindMany;
    (prisma.notification as any).findFirst = origFindFirst;
    (prisma.notification as any).count = origCount;
    (prisma.notification as any).update = origUpdate;
    (prisma.notification as any).updateMany = origUpdateMany;
    (prisma.notification as any).delete = origDelete;

    (prisma.pushSubscription as any).findMany = origPushFindMany;
    (prisma.pushSubscription as any).upsert = origPushUpsert;
    (prisma.pushSubscription as any).deleteMany = origPushDeleteMany;
    _pushInternals.sendNotification = origSendNotification;
    _pushInternals.resetState();

    (prisma.mobilePushToken as any).findMany = origMobileFindMany;
    (prisma.mobilePushToken as any).upsert = origMobileUpsert;
    (prisma.mobilePushToken as any).deleteMany = origMobileDeleteMany;
    _fcmInternals.sendEachForMulticast = origSendMulticast;
    _fcmInternals.resetState();

    if (origVapidPublic === undefined) delete process.env.VAPID_PUBLIC_KEY;
    else process.env.VAPID_PUBLIC_KEY = origVapidPublic;
    if (origVapidPrivate === undefined) delete process.env.VAPID_PRIVATE_KEY;
    else process.env.VAPID_PRIVATE_KEY = origVapidPrivate;
    if (origVapidSubject === undefined) delete process.env.VAPID_SUBJECT;
    else process.env.VAPID_SUBJECT = origVapidSubject;

    if (origFcmJson === undefined) delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    else process.env.FIREBASE_SERVICE_ACCOUNT_JSON = origFcmJson;
    if (origFcmProject === undefined) delete process.env.FIREBASE_PROJECT_ID;
    else process.env.FIREBASE_PROJECT_ID = origFcmProject;
    if (origFcmEmail === undefined) delete process.env.FIREBASE_CLIENT_EMAIL;
    else process.env.FIREBASE_CLIENT_EMAIL = origFcmEmail;
    if (origFcmKey === undefined) delete process.env.FIREBASE_PRIVATE_KEY;
    else process.env.FIREBASE_PRIVATE_KEY = origFcmKey;
  });

  it("sends single and batch notifications (skipping empty batch)", async () => {
    let createdData: any;
    let batchCount = 0;

    (prisma.notification as any).create = async ({ data }: any) => {
      createdData = data;
      return { id: "n1", ...data, isRead: false };
    };
    (prisma.notification as any).createMany = async ({ data }: any) => {
      batchCount = data.length;
      return { count: data.length };
    };

    const single = await NotificationService.send({
      userId: "u1",
      category: "APPLICATION",
      title: "Applied",
      message: "Your application was submitted.",
      targetUrl: "/candidate/applications",
    });
    assert.equal(single.id, "n1");
    assert.equal(createdData.targetUrl, "/candidate/applications");

    const empty = await NotificationService.sendMany([]);
    assert.equal(empty.count, 0);
    assert.equal(batchCount, 0);

    const batch = await NotificationService.sendMany([
      { userId: "u1", category: "INFO", title: "T1", message: "M1" },
      { userId: "u2", category: "INFO", title: "T2", message: "M2" },
    ]);
    assert.equal(batch.count, 2);
    assert.equal(batchCount, 2);
  });

  it("lists paginated notifications and fetches unread count", async () => {
    (prisma.notification as any).findMany = async () => [
      { id: "n1", userId: "u1", title: "Update", isRead: false },
    ];
    (prisma.notification as any).count = async () => 5;

    const list = await NotificationService.listNotifications("u1", {
      page: "1",
      limit: "10",
      isRead: "false",
    });
    assert.equal(list.notifications.length, 1);
    assert.equal(list.meta.total, 5);

    const unread = await NotificationService.getUnreadCount("u1");
    assert.equal(unread.unreadCount, 5);
  });

  it("enforces ownership on markAsRead and deleteNotification (404 for non-owner)", async () => {
    (prisma.notification as any).findFirst = async () => null;

    await assert.rejects(
      NotificationService.markAsRead("u1", "other-notif"),
      (e: AppError) => e.statusCode === 404,
    );

    await assert.rejects(
      NotificationService.deleteNotification("u1", "other-notif"),
      (e: AppError) => e.statusCode === 404,
    );
  });

  it("marks single and all notifications as read and deletes owned notification", async () => {
    (prisma.notification as any).findFirst = async () => ({
      id: "n1",
      userId: "u1",
      isRead: false,
    });
    (prisma.notification as any).update = async ({ data }: any) => ({
      id: "n1",
      userId: "u1",
      isRead: data.isRead,
    });
    (prisma.notification as any).updateMany = async () => ({ count: 3 });
    (prisma.notification as any).delete = async () => ({ id: "n1" });

    const single = await NotificationService.markAsRead("u1", "n1");
    assert.equal(single.isRead, true);

    const all = await NotificationService.markAllAsRead("u1");
    assert.equal(all.updatedCount, 3);

    const del = await NotificationService.deleteNotification("u1", "n1");
    assert.equal(del.deleted, true);
  });

  it("skips Web Push gracefully when VAPID keys are missing", async () => {
    process.env.VAPID_PUBLIC_KEY = "";
    process.env.VAPID_PRIVATE_KEY = "";
    _pushInternals.resetState();

    assert.equal(getVapidPublicKey(), null);
    assert.deepEqual(NotificationService.getPushPublicKey(), {
      publicKey: null,
      enabled: false,
    });

    const single = await sendWebPushToUser("u1", {
      id: "n1",
      category: "INFO",
      title: "Hello",
      message: "World",
    });
    assert.deepEqual(single, { sent: 0, pruned: 0, skipped: true });

    const batch = await sendWebPushBatch([
      {
        userId: "u1",
        payload: { category: "INFO", title: "Hello", message: "World" },
      },
    ]);
    assert.deepEqual(batch, { sent: 0, pruned: 0, skipped: true });
  });

  it("rejects non-HTTPS or invalid push endpoints with 400", async () => {
    await assert.rejects(
      NotificationService.subscribePush("u1", {
        endpoint: "http://push.example.com/sub/1",
        keys: {
          p256dh: "B".repeat(32),
          auth: "A".repeat(16),
        },
      }),
      (e: AppError) => e.statusCode === 400,
    );

    await assert.rejects(
      NotificationService.subscribePush("u1", {
        endpoint: "not-a-url",
        keys: {
          p256dh: "B".repeat(32),
          auth: "A".repeat(16),
        },
      }),
      (e: AppError) => e.statusCode === 400,
    );

    await assert.rejects(
      NotificationService.unsubscribePush("u1", "http://push.example.com/sub/1"),
      (e: AppError) => e.statusCode === 400,
    );
  });

  it("upserts valid HTTPS push subscription keyed by endpoint with current userId", async () => {
    let upsertArgs: any;
    (prisma.pushSubscription as any).upsert = async (args: any) => {
      upsertArgs = args;
      return {
        id: "ps1",
        endpoint: args.where.endpoint,
        createdAt: new Date("2026-12-26T00:00:00.000Z"),
        updatedAt: new Date("2026-12-26T00:00:00.000Z"),
      };
    };

    const endpoint = "https://fcm.googleapis.com/fcm/send/abc123";
    const result = await NotificationService.subscribePush("u-new", {
      endpoint,
      keys: {
        p256dh: "p256dh_key_1234567890abcdef",
        auth: "auth_key_1234",
      },
      userAgent: "Chrome/130",
    });

    assert.equal(result.id, "ps1");
    assert.deepEqual(upsertArgs.where, { endpoint });
    assert.equal(upsertArgs.create.userId, "u-new");
    assert.equal(upsertArgs.update.userId, "u-new");
    assert.equal(upsertArgs.update.p256dh, "p256dh_key_1234567890abcdef");
    assert.equal(upsertArgs.update.auth, "auth_key_1234");
    assert.equal(upsertArgs.update.userAgent, "Chrome/130");
  });

  it("scopes unsubscribePush deletion strictly to { userId, endpoint }", async () => {
    let deleteWhere: any;
    (prisma.pushSubscription as any).deleteMany = async ({ where }: any) => {
      deleteWhere = where;
      return { count: 1 };
    };

    const endpoint = "https://updates.push.services.mozilla.com/wpush/v2/xyz";
    const res = await NotificationService.unsubscribePush("u1", endpoint);
    assert.deepEqual(deleteWhere, { userId: "u1", endpoint });
    assert.deepEqual(res, { unsubscribed: true, deletedCount: 1 });
  });

  it("prunes 404/410 stale subscriptions and preserves 500 errors without throwing", async () => {
    const keys = webpush.generateVAPIDKeys();
    process.env.VAPID_PUBLIC_KEY = keys.publicKey;
    process.env.VAPID_PRIVATE_KEY = keys.privateKey;
    process.env.VAPID_SUBJECT = "mailto:test@talentgraph.app";
    _pushInternals.resetState();

    (prisma.pushSubscription as any).findMany = async () => [
      {
        id: "sub-ok",
        userId: "u1",
        endpoint: "https://push.example.com/ok",
        p256dh: "p256dh-ok",
        auth: "auth-ok",
      },
      {
        id: "sub-404",
        userId: "u1",
        endpoint: "https://push.example.com/404",
        p256dh: "p256dh-404",
        auth: "auth-404",
      },
      {
        id: "sub-410",
        userId: "u1",
        endpoint: "https://push.example.com/410",
        p256dh: "p256dh-410",
        auth: "auth-410",
      },
      {
        id: "sub-500",
        userId: "u1",
        endpoint: "https://push.example.com/500",
        p256dh: "p256dh-500",
        auth: "auth-500",
      },
    ];

    const sentPayloads: any[] = [];
    _pushInternals.sendNotification = async (sub: any, payload: any, opts: any) => {
      assert.equal(opts?.TTL, 86_400);
      sentPayloads.push(JSON.parse(String(payload)));
      if (sub.endpoint.endsWith("/404")) {
        throw Object.assign(new Error("not found"), { statusCode: 404 });
      }
      if (sub.endpoint.endsWith("/410")) {
        throw Object.assign(new Error("gone"), { statusCode: 410 });
      }
      if (sub.endpoint.endsWith("/500")) {
        throw Object.assign(new Error("server error"), { statusCode: 500 });
      }
      return { statusCode: 201, body: "", headers: {} } as any;
    };

    let deletedIds: string[] = [];
    (prisma.pushSubscription as any).deleteMany = async ({ where }: any) => {
      deletedIds = [...where.id.in].sort();
      return { count: deletedIds.length };
    };

    const result = await sendWebPushToUser("u1", {
      id: "notif-1",
      category: "ASSESSMENT_INVITE",
      title: "A".repeat(160),
      message: "B".repeat(300),
      targetUrl: "/candidate/applications",
      createdAt: new Date("2026-12-26T10:00:00.000Z"),
    });

    assert.deepEqual(result, { sent: 1, pruned: 2 });
    assert.deepEqual(deletedIds, ["sub-404", "sub-410"]);
    assert.equal(sentPayloads[0].title.length, 120);
    assert.equal(sentPayloads[0].body.length, 240);
    assert.equal(sentPayloads[0].id, "notif-1");
    assert.equal(sentPayloads[0].targetUrl, "/candidate/applications");

    // Batch delivery path
    deletedIds = [];
    const batchResult = await sendWebPushBatch([
      {
        userId: "u1",
        payload: {
          category: "INFO",
          title: "Batch",
          message: "Batch body",
          targetUrl: "/candidate/notifications",
        },
      },
    ]);
    assert.deepEqual(batchResult, { sent: 1, pruned: 2 });
    assert.deepEqual(deletedIds, ["sub-404", "sub-410"]);
  });

  it("validates, upserts, and unregisters mobile device tokens scoped by userId", async () => {
    await assert.rejects(
      NotificationService.registerDeviceToken("u1", {
        token: "too-short",
        platform: "ANDROID",
      }),
      (e: AppError) => e.statusCode === 400,
    );

    await assert.rejects(
      NotificationService.registerDeviceToken("u1", {
        token: "t".repeat(40),
        platform: "WEB",
      }),
      (e: AppError) => e.statusCode === 400,
    );

    await assert.rejects(
      NotificationService.unregisterDeviceToken("u1", "short"),
      (e: AppError) => e.statusCode === 400,
    );

    let upsertArgs: any;
    (prisma.mobilePushToken as any).upsert = async (args: any) => {
      upsertArgs = args;
      return {
        id: "m1",
        token: args.where.token,
        platform: args.create.platform,
        deviceId: args.create.deviceId,
        createdAt: new Date("2026-12-28T00:00:00.000Z"),
        updatedAt: new Date("2026-12-28T00:00:00.000Z"),
      };
    };

    const token = "fcm_valid_token_1234567890abcdef";
    const reg = await NotificationService.registerDeviceToken("u-new", {
      token,
      platform: "ANDROID",
      deviceId: "rmx5313",
    });
    assert.equal(reg.id, "m1");
    assert.deepEqual(upsertArgs.where, { token });
    assert.equal(upsertArgs.create.userId, "u-new");
    assert.equal(upsertArgs.update.userId, "u-new");
    assert.equal(upsertArgs.update.platform, "ANDROID");
    assert.equal(upsertArgs.update.deviceId, "rmx5313");

    let deleteWhere: any;
    (prisma.mobilePushToken as any).deleteMany = async ({ where }: any) => {
      deleteWhere = where;
      return { count: 1 };
    };

    const unreg = await NotificationService.unregisterDeviceToken("u-new", token);
    assert.deepEqual(deleteWhere, { userId: "u-new", token });
    assert.deepEqual(unreg, { unregistered: true, deletedCount: 1 });
  });

  it("skips FCM gracefully when Firebase credentials are unset", async () => {
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON = "";
    process.env.FIREBASE_PROJECT_ID = "";
    process.env.FIREBASE_CLIENT_EMAIL = "";
    process.env.FIREBASE_PRIVATE_KEY = "";
    _fcmInternals.resetState();

    const single = await sendFcmToUser("u1", {
      id: "n1",
      category: "INFO",
      title: "Hello",
      message: "World",
    });
    assert.deepEqual(single, { sent: 0, pruned: 0, skipped: true });

    const batch = await sendFcmBatch([
      { userId: "u1", payload: { category: "INFO", title: "Hello", message: "World" } },
    ]);
    assert.deepEqual(batch, { sent: 0, pruned: 0, skipped: true });
  });

  it("sends FCM multicast (including base64 service account JSON), prunes dead tokens, and fans out from NotificationService", async () => {
    const serviceAccount = {
      project_id: "talentgraph-test",
      client_email: "firebase-adminsdk@talentgraph-test.iam.gserviceaccount.com",
      private_key: "-----BEGIN PRIVATE KEY-----\\nTEST\\n-----END PRIVATE KEY-----\\n",
    };
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON = Buffer.from(
      JSON.stringify(serviceAccount),
    ).toString("base64");
    _fcmInternals.resetState();

    (prisma.mobilePushToken as any).findMany = async () => [
      { id: "tok-ok", userId: "u1", token: "token_ok_" + "a".repeat(20) },
      { id: "tok-gone", userId: "u1", token: "token_gone_" + "b".repeat(20) },
      { id: "tok-bad", userId: "u1", token: "token_bad_" + "c".repeat(20) },
      { id: "tok-err", userId: "u1", token: "token_err_" + "d".repeat(20) },
    ];

    const messages: any[] = [];
    _fcmInternals.sendEachForMulticast = async (msg: any) => {
      messages.push(msg);
      return {
        successCount: 1,
        failureCount: 3,
        responses: [
          { success: true, messageId: "mid-1" },
          {
            success: false,
            error: { code: "messaging/registration-token-not-registered" },
          },
          {
            success: false,
            error: { code: "messaging/invalid-registration-token" },
          },
          { success: false, error: { code: "messaging/internal-error" } },
        ],
      } as any;
    };

    let deletedIds: string[] = [];
    (prisma.mobilePushToken as any).deleteMany = async ({ where }: any) => {
      deletedIds = [...where.id.in].sort();
      return { count: deletedIds.length };
    };

    const single = await sendFcmToUser("u1", {
      id: "notif-fcm-1",
      category: "ASSESSMENT_INVITE",
      title: "T".repeat(160),
      message: "M".repeat(300),
      targetUrl: "/candidate/applications",
      createdAt: new Date("2026-12-28T10:00:00.000Z"),
    });
    assert.deepEqual(single, { sent: 1, pruned: 2 });
    assert.deepEqual(deletedIds, ["tok-bad", "tok-gone"]);
    assert.equal(messages[0].notification.title.length, 120);
    assert.equal(messages[0].notification.body.length, 240);
    assert.equal(messages[0].data.id, "notif-fcm-1");
    assert.equal(messages[0].data.category, "ASSESSMENT_INVITE");
    assert.equal(messages[0].data.targetUrl, "/candidate/applications");
    assert.equal(messages[0].android.priority, "high");
    assert.equal(
      messages[0].android.notification.channelId,
      "talentgraph_notifications",
    );

    // NotificationService.send & sendMany fan out to FCM alongside Web Push
    deletedIds = [];
    const preFanoutCount = messages.length;
    (prisma.notification as any).create = async ({ data }: any) => ({
      id: "n-fanout",
      ...data,
      createdAt: new Date("2026-12-28T11:00:00.000Z"),
      isRead: false,
    });
    (prisma.notification as any).createMany = async ({ data }: any) => ({
      count: data.length,
    });

    await NotificationService.send({
      userId: "u1",
      category: "INFO",
      title: "Ping",
      message: "Single fanout",
    });
    await NotificationService.sendMany([
      { userId: "u1", category: "INFO", title: "Batch Ping", message: "Batch fanout" },
    ]);
    await new Promise((r) => setImmediate(r));
    assert.equal(messages.length, preFanoutCount + 2);
  });

  it("sendTestNotification creates a notification with defaults and returns FCM delivery status", async () => {
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON = "";
    process.env.FIREBASE_PROJECT_ID = "";
    process.env.FIREBASE_CLIENT_EMAIL = "";
    process.env.FIREBASE_PRIVATE_KEY = "";
    _fcmInternals.resetState();

    let createdData: any;
    (prisma.notification as any).create = async ({ data }: any) => {
      createdData = data;
      return {
        id: "n-test-1",
        ...data,
        createdAt: new Date("2026-12-28T12:00:00.000Z"),
        isRead: false,
      };
    };

    const res = await NotificationService.sendTestNotification("u1");
    assert.equal(res.notification.id, "n-test-1");
    assert.equal(createdData.userId, "u1");
    assert.equal(createdData.category, "INFO");
    assert.equal(createdData.title, "Test Notification");
    assert.equal(createdData.targetUrl, "/notifications");
    assert.deepEqual(res.fcm, { sent: 0, pruned: 0, skipped: true });
  });
});
