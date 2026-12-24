import type { Request, Response } from "express";
import httpStatus from "http-status";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import { CvBuilderService } from "./cvBuilder.service";

export const createCvBuilderController = (
  service: typeof CvBuilderService = CvBuilderService,
) => {
  const getBootstrapData = catchAsync(async (req: Request, res: Response) => {
    const result = await service.getBootstrapData(req.user!.userId);

    sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: "CV builder data retrieved successfully.",
      data: result,
    });
  });

  const generateCvDraft = catchAsync(async (req: Request, res: Response) => {
    const result = await service.generateCvDraft(req.user!.userId, req.body);

    sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: "CV draft generated successfully.",
      data: result,
    });
  });

  const exportPdf = catchAsync(async (req: Request, res: Response) => {
    const { buffer, fileName, contentType } = await service.exportCvBuffer(
      req.body,
      "pdf",
    );

    res.setHeader("Content-Type", contentType);
    res.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "no-store");
    res.status(httpStatus.OK).send(buffer);
  });

  const exportDocx = catchAsync(async (req: Request, res: Response) => {
    const { buffer, fileName, contentType } = await service.exportCvBuffer(
      req.body,
      "docx",
    );

    res.setHeader("Content-Type", contentType);
    res.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "no-store");
    res.status(httpStatus.OK).send(buffer);
  });

  const saveToProfile = catchAsync(async (req: Request, res: Response) => {
    const result = await service.saveGeneratedCvToProfile(
      req.user!.userId,
      req.body,
    );

    sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: "Generated CV saved to profile successfully.",
      data: result,
    });
  });

  return {
    getBootstrapData,
    generateCvDraft,
    exportPdf,
    exportDocx,
    saveToProfile,
  };
};

export const CvBuilderController = createCvBuilderController();
