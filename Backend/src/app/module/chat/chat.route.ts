import { Router } from "express";
import { optionalAuth } from "../../middleware/checkAuth";
import { validateRequest } from "../../middleware/validateRequest";
import { ChatController } from "./chat.controller";
import { ChatValidation } from "./chat.validation";

const router = Router();

router.get("/status", ChatController.getStatus);

router.post(
  "/",
  optionalAuth(),
  validateRequest(ChatValidation.sendMessageSchema),
  ChatController.sendMessage,
);

router.post(
  "/reset",
  optionalAuth(),
  validateRequest(ChatValidation.resetHistorySchema),
  ChatController.resetHistory,
);

export const ChatRoutes = router;
