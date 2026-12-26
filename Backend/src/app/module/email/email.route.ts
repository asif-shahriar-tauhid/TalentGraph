import { Router } from "express";
import { rateLimit } from "../../lib/rateLimit";
import { auth } from "../../middleware/checkAuth";
import { validateRequest } from "../../middleware/validateRequest";
import { EmailController } from "./email.controller";
import { EmailValidation } from "./email.validation";

const router = Router();

const unsubscribeLimit = rateLimit({
  name: "email-unsubscribe",
  windowSeconds: 15 * 60,
  max: 60,
});

// Public RFC 8058 / signed-token unsubscribe endpoints (must NOT require auth)
router.get("/unsubscribe", unsubscribeLimit, EmailController.getUnsubscribePage);
router.post("/unsubscribe", unsubscribeLimit, EmailController.postUnsubscribe);

// Authenticated user email preference endpoints
router.get("/", auth(), EmailController.getPreferences);
router.patch(
  "/",
  auth(),
  validateRequest(EmailValidation.updateEmailPreferencesZodSchema),
  EmailController.updatePreferences,
);

export const EmailPreferenceRoutes = router;
