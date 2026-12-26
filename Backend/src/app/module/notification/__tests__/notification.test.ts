import "../../../../test/setup";
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import * as webpush from "web-push";
import { prisma } from "../../../lib/prisma";
import { AppError } from "../../../utils/AppError";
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

    if (origVapidPublic === undefined) delete process.env.VAPID_PUBLIC_KEY;
    else process.env.VAPID_PUBLIC_KEY = origVapidPublic;
    if (origVapidPrivate === undefined) delete process.env.VAPID_PRIVATE_KEY;
    else process.env.VAPID_PRIVATE_KEY = origVapidPrivate;
    if (origVapidSubject === undefined) delete process.env.VAPID_SUBJECT;
    else process.env.VAPID_SUBJECT = origVapidSubject;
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
});
