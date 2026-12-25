import { Router } from "express";
import { uploadCV } from "../../lib/multer";
import { rateLimit } from "../../lib/rateLimit";
import { auth } from "../../middleware/checkAuth";
import { validateRequest } from "../../middleware/validateRequest";
import { CandidateProfileController } from "./candidateProfile.controller";
import { CandidateProfileValidation } from "./candidateProfile.validation";

const router = Router();
const cvUploadRateLimit = rateLimit({
  name: "cv-upload",
  windowSeconds: 60 * 60,
  max: 5,
  ipMax: 15,
  identity: (req) => req.user?.userId,
});

router.get(
  "/profile",
  auth("CANDIDATE"),
  CandidateProfileController.getCandidateProfile,
);

router.patch(
  "/profile",
  auth("CANDIDATE"),
  validateRequest(CandidateProfileValidation.updateCandidateProfileZodSchema),
  CandidateProfileController.updateCandidateProfile,
);

router.post(
  "/cv/upload",
  auth("CANDIDATE"),
  cvUploadRateLimit,
  uploadCV.single("cv"),
  CandidateProfileController.uploadCV,
);

router.get(
  "/cv/status",
  auth("CANDIDATE"),
  CandidateProfileController.getCVStatus,
);

router.get(
  "/cv/file",
  auth("CANDIDATE"),
  CandidateProfileController.downloadProfileCV,
);

router.get(
  "/cv/parsed",
  auth("CANDIDATE"),
  CandidateProfileController.getParsedCV,
);

export const CandidateProfileRoutes = router;
