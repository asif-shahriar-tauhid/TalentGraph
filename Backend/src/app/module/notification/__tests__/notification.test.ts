import "../../../../test/setup";
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { prisma } from "../../../lib/prisma";
import { AppError } from "../../../utils/AppError";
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

  afterEach(() => {
    (prisma.notification as any).create = origCreate;
    (prisma.notification as any).createMany = origCreateMany;
    (prisma.notification as any).findMany = origFindMany;
    (prisma.notification as any).findFirst = origFindFirst;
    (prisma.notification as any).count = origCount;
    (prisma.notification as any).update = origUpdate;
    (prisma.notification as any).updateMany = origUpdateMany;
    (prisma.notification as any).delete = origDelete;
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
});
