import { Router } from "express";
import config from "../../config";
import { auth } from "../../middleware/checkAuth";
import { NotificationController } from "./notification.controller";

const router = Router();

router.use(auth());

// Static routes MUST be registered before /:id
router.get("/", NotificationController.listNotifications);
router.get("/unread-count", NotificationController.getUnreadCount);

router.get("/push/vapid-public-key", NotificationController.getPushPublicKey);
router.post("/push/subscribe", NotificationController.subscribePush);
router.post("/push/unsubscribe", NotificationController.unsubscribePush);

router.post("/devices", NotificationController.registerDeviceToken);
router.delete("/devices", NotificationController.unregisterDeviceToken);
router.post("/devices/unregister", NotificationController.unregisterDeviceToken);

if (config.node_env !== "production") {
  router.post("/test", NotificationController.sendTestNotification);
}

router.patch("/read-all", NotificationController.markAllAsRead);
router.post("/read-all", NotificationController.markAllAsRead);

router.patch("/:id/read", NotificationController.markAsRead);
router.post("/:id/read", NotificationController.markAsRead);

router.delete("/:id", NotificationController.deleteNotification);

export const NotificationRoutes = router;
