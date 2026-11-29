import { Router } from "express";
import { uploadImage, uploadVerificationDocs } from "../../lib/multer";
import { auth } from "../../middleware/checkAuth";
import { validateRequest } from "../../middleware/validateRequest";
import { CompanyController } from "./company.controller";
import { CompanyValidation } from "./company.validation";

const router = Router();

router.post(
  "/",
  auth("RECRUITER"),
  validateRequest(CompanyValidation.createCompanyZodSchema),
  CompanyController.createCompany,
);

router.get(
  "/",
  auth("RECRUITER", "SUB_RECRUITER"),
  CompanyController.getMyCompany,
);

router.patch(
  "/",
  auth("RECRUITER"),
  validateRequest(CompanyValidation.updateCompanyZodSchema),
  CompanyController.updateMyCompany,
);

router.post(
  "/logo",
  auth("RECRUITER"),
  uploadImage.single("logo"),
  CompanyController.uploadCompanyLogo,
);

router.post(
  "/verification",
  auth("RECRUITER"),
  uploadVerificationDocs.array("documents", 5),
  validateRequest(CompanyValidation.submitVerificationZodSchema),
  CompanyController.submitVerification,
);

export const CompanyRoutes = router;
