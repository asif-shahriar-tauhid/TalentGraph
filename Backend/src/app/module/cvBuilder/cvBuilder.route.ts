import { Router } from "express";
import { auth } from "../../middleware/checkAuth";
import { validateRequest } from "../../middleware/validateRequest";
import { CvBuilderController } from "./cvBuilder.controller";
import {
  exportCvRequestSchema,
  generateCvRequestSchema,
  saveCvToProfileRequestSchema,
} from "./cvBuilder.validation";

const router = Router();

router.get(
  "/bootstrap",
  auth("CANDIDATE"),
  CvBuilderController.getBootstrapData,
);

router.post(
  "/generate",
  auth("CANDIDATE"),
  validateRequest(generateCvRequestSchema),
  CvBuilderController.generateCvDraft,
);

router.post(
  "/export/pdf",
  auth("CANDIDATE"),
  validateRequest(exportCvRequestSchema),
  CvBuilderController.exportPdf,
);

router.post(
  "/export/docx",
  auth("CANDIDATE"),
  validateRequest(exportCvRequestSchema),
  CvBuilderController.exportDocx,
);

router.post(
  "/save-to-profile",
  auth("CANDIDATE"),
  validateRequest(saveCvToProfileRequestSchema),
  CvBuilderController.saveToProfile,
);

export const CvBuilderRoutes = router;
