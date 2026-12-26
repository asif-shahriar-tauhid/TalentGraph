import { Router } from "express";
import { rateLimit } from "../../lib/rateLimit";
import { auth, optionalAuth } from "../../middleware/checkAuth";
import { validateRequest } from "../../middleware/validateRequest";
import { catchAsync } from "../../utils/catchAsync";
import { JobController } from "./job.controller";
import { JobValidation } from "./job.validation";

const jobRouter = Router();
const parseJdRateLimit = rateLimit({
  name: "job-parse-jd",
  windowSeconds: 15 * 60,
  max: 20,
  ipMax: 40,
  identity: (req) => req.user?.userId,
});

// Static routes MUST come before /:id
jobRouter.post(
  "/parse-jd",
  auth("RECRUITER", "SUB_RECRUITER"),
  parseJdRateLimit,
  validateRequest(JobValidation.parseJDZodSchema),
  JobController.parseJobDescription,
);

jobRouter.post(
  "/",
  auth("RECRUITER", "SUB_RECRUITER"),
  validateRequest(JobValidation.createJobZodSchema),
  JobController.createJob,
);

jobRouter.get("/", JobController.getPublicJobs);

jobRouter.get("/:id/requirements", optionalAuth(), JobController.getJobRequirements);

jobRouter.post(
  "/:id/requirements",
  auth("RECRUITER", "SUB_RECRUITER"),
  validateRequest(JobValidation.setJobRequirementsZodSchema),
  JobController.setJobRequirements,
);

jobRouter.get("/:id", JobController.getPublicJobById);

jobRouter.patch(
  "/:id",
  auth("RECRUITER", "SUB_RECRUITER"),
  validateRequest(JobValidation.updateJobZodSchema),
  JobController.updateJob,
);

jobRouter.delete(
  "/:id",
  auth("RECRUITER", "SUB_RECRUITER"),
  JobController.deleteOrArchiveJob,
);

const recruiterJobRouter = Router();

const validateJobIdParam = catchAsync(async (req, _res, next) => {
  const parsed = await JobValidation.jobIdParamZodSchema.safeParseAsync(req.params);
  if (!parsed.success) {
    next(parsed.error);
    return;
  }
  req.params.jobId = parsed.data.jobId;
  next();
});

recruiterJobRouter.get(
  "/",
  auth("RECRUITER", "SUB_RECRUITER"),
  JobController.getRecruiterJobs,
);

recruiterJobRouter.patch(
  "/:jobId/assessment",
  auth("RECRUITER", "SUB_RECRUITER"),
  validateJobIdParam,
  validateRequest(JobValidation.updateJobAssessmentZodSchema),
  JobController.updateJobAssessment,
);

recruiterJobRouter.get(
  "/:id",
  auth("RECRUITER", "SUB_RECRUITER"),
  JobController.getRecruiterJobById,
);

export const JobRoutes = jobRouter;
export const RecruiterJobRoutes = recruiterJobRouter;
