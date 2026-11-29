import { Router } from "express";
import { auth } from "../../middleware/checkAuth";
import { validateRequest } from "../../middleware/validateRequest";
import { UserValidation } from "../user/user.validation";
import { AdminController } from "./admin.controller";
import { AdminValidation } from "./admin.validation";

const router = Router();

router.use(auth("SYSTEM_ADMIN"));

// ─── Company Verification Governance ─────────────────────────────────────────
router.get("/companies/verifications", AdminController.listCompanyVerifications);
router.get("/companies/:id/verification", AdminController.getCompanyVerificationDetail);

router.post(
  "/companies/:id/verify",
  validateRequest(AdminValidation.verifyCompanyZodSchema),
  AdminController.verifyCompany,
);

router.post(
  "/companies/:id/reject",
  validateRequest(AdminValidation.rejectCompanyZodSchema),
  AdminController.rejectCompany,
);

router.post(
  "/companies/:id/request-info",
  validateRequest(AdminValidation.requestCompanyInfoZodSchema),
  AdminController.requestCompanyInfo,
);

// ─── Integrity Audits & Ban Override ─────────────────────────────────────────
router.get("/integrity/audits", AdminController.listIntegrityAudits);

router.post(
  "/users/:id/assessment-ban",
  validateRequest(UserValidation.updateAssessmentBanZodSchema),
  AdminController.updateUserAssessmentBan,
);

// ─── Background Jobs & System Health ─────────────────────────────────────────
router.get("/jobs/background", AdminController.listBackgroundJobs);
router.post("/jobs/background/:id/retry", AdminController.retryBackgroundJob);
router.get("/monitoring/health", AdminController.getSystemHealth);

export const AdminRoutes = router;
