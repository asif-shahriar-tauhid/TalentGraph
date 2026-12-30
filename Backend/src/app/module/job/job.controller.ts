import type { Request, Response } from "express";
import httpStatus from "http-status";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import type { IPublicJobFilter } from "./job.interface";
import { JobService } from "./job.service";

const normalizeQueryString = (value: unknown): string | undefined => {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) {
    const parts = value.filter((item): item is string => typeof item === "string");
    return parts.length > 0 ? parts.join(",") : undefined;
  }
  return undefined;
};

const createJob = catchAsync(async (req: Request, res: Response) => {
  const result = await JobService.createJob(req.user!.userId, req.body);

  sendResponse(res, {
    statusCode: httpStatus.CREATED,
    success: true,
    message: "Job opening created successfully.",
    data: result,
  });
});

const parseJobDescription = catchAsync(async (req: Request, res: Response) => {
  const result = await JobService.parseJobDescription(req.body);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Job description parsed successfully.",
    data: result,
  });
});

const getPublicJobs = catchAsync(async (req: Request, res: Response) => {
  const filters: IPublicJobFilter = {
    ...(req.query as Record<string, unknown>),
    workArrangement: normalizeQueryString(req.query.workArrangement),
    jobType: normalizeQueryString(req.query.jobType),
    experienceLevel: normalizeQueryString(req.query.experienceLevel),
    sortBy: normalizeQueryString(req.query.sortBy),
    timeRange: normalizeQueryString(req.query.timeRange),
  };
  // RAG hook-in: pass `viewerUserId: req.user?.userId` here when `sortBy === "best"` personalization is ready.
  const result = await JobService.getPublicJobs(filters);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Job openings retrieved successfully.",
    data: result.jobs,
    meta: result.meta,
  });
});

const getPublicJobById = catchAsync(async (req: Request, res: Response) => {
  const result = await JobService.getPublicJobById(req.params.id as string);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Job opening retrieved successfully.",
    data: result,
  });
});

const getRecruiterJobs = catchAsync(async (req: Request, res: Response) => {
  const result = await JobService.getRecruiterJobs(req.user!.userId, req.query);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Company job openings retrieved successfully.",
    data: result.jobs,
    meta: result.meta,
  });
});

const getRecruiterJobById = catchAsync(async (req: Request, res: Response) => {
  const result = await JobService.getRecruiterJobById(
    req.user!.userId,
    req.params.id as string,
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Company job opening retrieved successfully.",
    data: result,
  });
});

const updateJob = catchAsync(async (req: Request, res: Response) => {
  const result = await JobService.updateJob(
    req.user!.userId,
    req.params.id as string,
    req.body,
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Job opening updated successfully.",
    data: result,
  });
});

const updateJobAssessment = catchAsync(async (req: Request, res: Response) => {
  const result = await JobService.updateJobAssessment(
    req.user!.userId,
    req.params.jobId as string,
    req.body,
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message:
      result.assessmentId === null
        ? "Assessment detached from job successfully."
        : "Job assessment updated successfully.",
    data: result,
  });
});

const deleteOrArchiveJob = catchAsync(async (req: Request, res: Response) => {
  const permanent =
    req.query.permanent === "true" || req.query.permanent === "1";
  const result = await JobService.deleteOrArchiveJob(
    req.user!.userId,
    req.params.id as string,
    { permanent },
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: result.deleted
      ? permanent
        ? "Archived job opening permanently deleted."
        : "Draft job opening deleted successfully."
      : "Job opening archived successfully.",
    data: result,
  });
});

const setJobRequirements = catchAsync(async (req: Request, res: Response) => {
  const result = await JobService.setJobRequirements(
    req.user!.userId,
    req.params.id as string,
    req.body,
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Job skill requirements saved successfully.",
    data: result,
  });
});

const getJobRequirements = catchAsync(async (req: Request, res: Response) => {
  const viewerUserId = req.user?.userId;
  const result = await JobService.getJobRequirements(
    req.params.id as string,
    viewerUserId,
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Job skill requirements retrieved successfully.",
    data: result,
  });
});

export const JobController = {
  createJob,
  parseJobDescription,
  getPublicJobs,
  getPublicJobById,
  getRecruiterJobs,
  getRecruiterJobById,
  updateJob,
  updateJobAssessment,
  deleteOrArchiveJob,
  setJobRequirements,
  getJobRequirements,
};
