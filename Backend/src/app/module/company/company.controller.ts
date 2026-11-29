import type { Request, Response } from "express";
import httpStatus from "http-status";
import { AppError } from "../../utils/AppError";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import { CompanyService } from "./company.service";

const createCompany = catchAsync(async (req: Request, res: Response) => {
  const result = await CompanyService.createCompany(req.user!.userId, req.body);

  sendResponse(res, {
    statusCode: httpStatus.CREATED,
    success: true,
    message: "Company profile created successfully.",
    data: result,
  });
});

const getMyCompany = catchAsync(async (req: Request, res: Response) => {
  const result = await CompanyService.getMyCompany(req.user!.userId);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Company profile retrieved successfully.",
    data: result,
  });
});

const updateMyCompany = catchAsync(async (req: Request, res: Response) => {
  const result = await CompanyService.updateMyCompany(req.user!.userId, req.body);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Company profile updated successfully.",
    data: result,
  });
});

const uploadCompanyLogo = catchAsync(async (req: Request, res: Response) => {
  if (!req.file) {
    throw new AppError(httpStatus.BAD_REQUEST, "Please select a logo image to upload.");
  }

  const result = await CompanyService.uploadCompanyLogo(req.user!.userId, req.file);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Company logo uploaded successfully.",
    data: result,
  });
});

const submitVerification = catchAsync(async (req: Request, res: Response) => {
  const files = Array.isArray(req.files) ? req.files : [];
  const result = await CompanyService.submitVerification(
    req.user!.userId,
    req.body,
    files,
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Company verification submitted for admin review.",
    data: result,
  });
});

export const CompanyController = {
  createCompany,
  getMyCompany,
  updateMyCompany,
  uploadCompanyLogo,
  submitVerification,
};
