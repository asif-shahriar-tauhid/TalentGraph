import type { Request, Response } from "express";
import httpStatus from "http-status";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import { ApplicationService } from "./application.service";

const applyToJob = catchAsync(async (req: Request, res: Response) => {
  const result = await ApplicationService.applyToJob(
    req.user!.userId,
    req.body,
    req.file,
  );

  sendResponse(res, {
    statusCode: httpStatus.CREATED,
    success: true,
    message: "Application submitted successfully.",
    data: result,
  });
});

const getCandidateApplications = catchAsync(async (req: Request, res: Response) => {
  const result = await ApplicationService.getCandidateApplications(
    req.user!.userId,
    req.query,
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Applications retrieved successfully.",
    data: result.applications,
    meta: result.meta,
  });
});

const getCandidateApplicationById = catchAsync(
  async (req: Request, res: Response) => {
    const result = await ApplicationService.getCandidateApplicationById(
      req.user!.userId,
      req.params.id as string,
    );

    sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: "Application details retrieved successfully.",
      data: result,
    });
  },
);

const getApplicationPercentiles = catchAsync(
  async (req: Request, res: Response) => {
    const result = await ApplicationService.getApplicationPercentiles(
      req.user!.userId,
      req.params.id as string,
    );

    sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: "Application skill percentiles retrieved successfully.",
      data: result,
    });
  },
);

const getJobApplicantsForRecruiter = catchAsync(
  async (req: Request, res: Response) => {
    const result = await ApplicationService.getJobApplicantsForRecruiter(
      req.user!.userId,
      req.params.jobId as string,
      req.query,
    );

    sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: "Ranked applicants retrieved successfully.",
      data: {
        job: result.job,
        applicants: result.applicants,
      },
      meta: result.meta,
    });
  },
);

const getRecruiterApplicationById = catchAsync(
  async (req: Request, res: Response) => {
    const result = await ApplicationService.getRecruiterApplicationById(
      req.user!.userId,
      req.params.id as string,
    );

    sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: "Applicant dossier retrieved successfully.",
      data: result,
    });
  },
);

const updateApplicationStatus = catchAsync(
  async (req: Request, res: Response) => {
    const result = await ApplicationService.updateApplicationStatus(
      req.user!.userId,
      req.params.id as string,
      req.body,
    );

    sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: "Application status updated successfully.",
      data: result,
    });
  },
);

export const ApplicationController = {
  applyToJob,
  getCandidateApplications,
  getCandidateApplicationById,
  getApplicationPercentiles,
  getJobApplicantsForRecruiter,
  getRecruiterApplicationById,
  updateApplicationStatus,
};
