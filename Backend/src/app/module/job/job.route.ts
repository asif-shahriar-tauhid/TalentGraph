import { Router } from "express";
import { auth } from "../../middleware/checkAuth";
import { validateRequest } from "../../middleware/validateRequest";
import { JobController } from "./job.controller";
import { JobValidation } from "./job.validation";

const jobRouter = Router();

// Static routes MUST come before /:id
jobRouter.post(
  "/parse-jd",
  auth("RECRUITER", "SUB_RECRUITER"),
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

jobRouter.get("/:id/requirements", JobController.getJobRequirements);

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

recruiterJobRouter.get(
  "/",
  auth("RECRUITER", "SUB_RECRUITER"),
  JobController.getRecruiterJobs,
);

recruiterJobRouter.get(
  "/:id",
  auth("RECRUITER", "SUB_RECRUITER"),
  JobController.getRecruiterJobById,
);

export const JobRoutes = jobRouter;
export const RecruiterJobRoutes = recruiterJobRouter;
