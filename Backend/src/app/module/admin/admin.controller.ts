import type { Request, Response } from "express";
import httpStatus from "http-status";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import { UserService } from "../user/user.service";
import { AdminService } from "./admin.service";

const listCompanyVerifications = catchAsync(async (req: Request, res: Response) => {
  const result = await AdminService.listCompanyVerifications(req.query);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Company verification requests retrieved successfully.",
    data: result.companies,
    meta: result.meta,
  });
});

const getCompanyVerificationDetail = catchAsync(async (req: Request, res: Response) => {
  const result = await AdminService.getCompanyVerificationDetail(
    req.params.id as string,
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Company verification details retrieved successfully.",
    data: result,
  });
});

const verifyCompany = catchAsync(async (req: Request, res: Response) => {
  const result = await AdminService.verifyCompany(req.params.id as string, req.body);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Company verified successfully.",
    data: result,
  });
});

const rejectCompany = catchAsync(async (req: Request, res: Response) => {
  const result = await AdminService.rejectCompany(req.params.id as string, req.body);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Company verification rejected.",
    data: result,
  });
});

const requestCompanyInfo = catchAsync(async (req: Request, res: Response) => {
  const result = await AdminService.requestCompanyInfo(
    req.params.id as string,
    req.body,
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Requested additional verification information from company.",
    data: result,
  });
});

const listIntegrityAudits = catchAsync(async (req: Request, res: Response) => {
  const result = await AdminService.listIntegrityAudits(req.query);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Integrity audit logs retrieved successfully.",
    data: {
      audits: result.audits,
      summary: result.summary,
    },
    meta: result.meta,
  });
});

const updateUserAssessmentBan = catchAsync(async (req: Request, res: Response) => {
  const result = await UserService.updateAssessmentBan(
    req.params.id as string,
    req.body,
    req.user!.userId,
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Candidate assessment ban status updated successfully.",
    data: result,
  });
});

const listBackgroundJobs = catchAsync(async (req: Request, res: Response) => {
  const result = await AdminService.listBackgroundJobs(req.query);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Background jobs retrieved successfully.",
    data: {
      jobs: result.jobs,
      telemetry: result.telemetry,
    },
    meta: result.meta,
  });
});

const retryBackgroundJob = catchAsync(async (req: Request, res: Response) => {
  const result = await AdminService.retryBackgroundJob(req.params.id as string);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Failed background job re-queued successfully.",
    data: result,
  });
});

const getSystemHealth = catchAsync(async (_req: Request, res: Response) => {
  const result = await AdminService.getSystemHealth();

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "System health telemetry retrieved successfully.",
    data: result,
  });
});

const listJobsForModeration = catchAsync(async (req: Request, res: Response) => {
  const result = await AdminService.listJobsForModeration(req.query);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Jobs moderation queue retrieved successfully.",
    data: {
      jobs: result.jobs,
      summary: result.summary,
    },
    meta: result.meta,
  });
});

const moderateJob = catchAsync(async (req: Request, res: Response) => {
  const result = await AdminService.moderateJob(
    req.params.id as string,
    req.body,
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Job moderation decision recorded successfully.",
    data: result,
  });
});

export const AdminController = {
  listCompanyVerifications,
  getCompanyVerificationDetail,
  verifyCompany,
  rejectCompany,
  requestCompanyInfo,
  listIntegrityAudits,
  updateUserAssessmentBan,
  listJobsForModeration,
  moderateJob,
  listBackgroundJobs,
  retryBackgroundJob,
  getSystemHealth,
};
