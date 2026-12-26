import { Router } from "express";
import { uploadCV } from "../../lib/multer";
import { rateLimit } from "../../lib/rateLimit";
import { auth } from "../../middleware/checkAuth";
import { validateRequest } from "../../middleware/validateRequest";
import { ApplicationController } from "./application.controller";
import { ApplicationValidation } from "./application.validation";

const applicationRouter = Router();
const recruiterApplicantsRateLimit = rateLimit({
  name: "application-applicants",
  windowSeconds: 15 * 60,
  max: 60,
  ipMax: 100,
  identity: (req) => req.user?.userId,
});
const compareCandidatesRateLimit = rateLimit({
  name: "application-compare",
  windowSeconds: 15 * 60,
  max: 10,
  ipMax: 15,
  identity: (req) => req.user?.userId,
});
const bulkCvZipRateLimit = rateLimit({
  name: "application-bulk-cv-zip",
  windowSeconds: 15 * 60,
  max: 15,
  ipMax: 30,
  identity: (req) => req.user?.userId,
});

applicationRouter.post(
  "/",
  auth("CANDIDATE"),
  uploadCV.single("cv"),
  validateRequest(ApplicationValidation.createApplicationZodSchema),
  ApplicationController.applyToJob,
);

// MobileApp handoff aliases
applicationRouter.get(
  "/",
  auth("CANDIDATE"),
  ApplicationController.getCandidateApplications,
);

applicationRouter.get(
  "/:id/percentiles",
  auth("CANDIDATE"),
  ApplicationController.getApplicationPercentiles,
);

const candidateApplicationRouter = Router();

candidateApplicationRouter.get(
  "/",
  auth("CANDIDATE"),
  ApplicationController.getCandidateApplications,
);

candidateApplicationRouter.get(
  "/:applicationId/cv",
  auth("CANDIDATE"),
  ApplicationController.downloadCandidateApplicationCv,
);

candidateApplicationRouter.get(
  "/:id",
  auth("CANDIDATE"),
  ApplicationController.getCandidateApplicationById,
);

const recruiterApplicationRouter = Router();

recruiterApplicationRouter.get(
  "/dashboard",
  auth("RECRUITER", "SUB_RECRUITER"),
  ApplicationController.getRecruiterDashboard,
);

recruiterApplicationRouter.get(
  "/jobs/:jobId/applicants",
  auth("RECRUITER", "SUB_RECRUITER"),
  recruiterApplicantsRateLimit,
  ApplicationController.getJobApplicantsForRecruiter,
);

recruiterApplicationRouter.get(
  "/jobs/:jobId/cvs/zip",
  auth("RECRUITER", "SUB_RECRUITER"),
  bulkCvZipRateLimit,
  ApplicationController.downloadJobApplicantCvsZip,
);

recruiterApplicationRouter.post(
  "/jobs/:jobId/compare",
  auth("RECRUITER", "SUB_RECRUITER"),
  validateRequest(ApplicationValidation.compareCandidatesZodSchema),
  compareCandidatesRateLimit,
  ApplicationController.compareJobCandidates,
);

recruiterApplicationRouter.get(
  "/applications/:applicationId/cv",
  auth("RECRUITER", "SUB_RECRUITER"),
  ApplicationController.downloadRecruiterApplicationCv,
);

recruiterApplicationRouter.get(
  "/applications/:id",
  auth("RECRUITER", "SUB_RECRUITER"),
  ApplicationController.getRecruiterApplicationById,
);

recruiterApplicationRouter.patch(
  "/applications/:id/status",
  auth("RECRUITER", "SUB_RECRUITER"),
  validateRequest(ApplicationValidation.updateApplicationStatusZodSchema),
  ApplicationController.updateApplicationStatus,
);

export const ApplicationRoutes = applicationRouter;
export const CandidateApplicationRoutes = candidateApplicationRouter;
export const RecruiterApplicationRoutes = recruiterApplicationRouter;
