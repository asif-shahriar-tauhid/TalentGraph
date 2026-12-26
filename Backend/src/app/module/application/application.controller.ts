import type { Request, Response } from "express";
import httpStatus from "http-status";
import type { DownloadedFileResult } from "../../lib/cloudinary";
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

const streamCvResponse = (req: Request, res: Response, file: DownloadedFileResult) => {
  const downloadParam = req.query.download;
  const isAttachment = downloadParam === "1" || downloadParam === "true";

  res.setHeader("Content-Type", file.contentType);
  res.setHeader(
    "Content-Disposition",
    `${isAttachment ? "attachment" : "inline"}; filename="${file.filename}"`,
  );
  res.setHeader("Cache-Control", "private, max-age=60");
  res.setHeader("Content-Length", String(file.buffer.length));
  res.status(httpStatus.OK).send(file.buffer);
};

const downloadRecruiterApplicationCv = catchAsync(
  async (req: Request, res: Response) => {
    const file = await ApplicationService.getRecruiterApplicationCv(
      req.user!.userId,
      req.params.applicationId as string,
    );
    streamCvResponse(req, res, file);
  },
);

const downloadCandidateApplicationCv = catchAsync(
  async (req: Request, res: Response) => {
    const file = await ApplicationService.getCandidateApplicationCv(
      req.user!.userId,
      req.params.applicationId as string,
    );
    streamCvResponse(req, res, file);
  },
);

const downloadJobApplicantCvsZip = catchAsync(
  async (req: Request, res: Response) => {
    const statusParam =
      typeof req.query.status === "string" && req.query.status.trim().length > 0
        ? req.query.status.trim()
        : undefined;

    const result = await ApplicationService.downloadJobApplicantCvsZip(
      req.user!.userId,
      req.params.jobId as string,
      { status: statusParam },
    );

    res.setHeader("Content-Type", "application/zip");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${result.filename}"`,
    );
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-CV-Included-Count", String(result.includedCount));
    res.setHeader("X-CV-Skipped-Count", String(result.skippedCount));
    res.setHeader("Content-Length", String(result.buffer.length));
    res.status(httpStatus.OK).send(result.buffer);
  },
);

const compareJobCandidates = catchAsync(
  async (req: Request, res: Response) => {
    const result = await ApplicationService.compareJobCandidates(
      req.user!.userId,
      req.params.jobId as string,
      req.body,
    );

    sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: "Candidate comparison retrieved successfully.",
      data: result,
    });
  },
);

const getRecruiterDashboard = catchAsync(
  async (req: Request, res: Response) => {
    const result = await ApplicationService.getRecruiterDashboard(
      req.user!.userId,
    );

    sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: "Recruiter dashboard metrics retrieved successfully.",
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
  downloadRecruiterApplicationCv,
  downloadCandidateApplicationCv,
  downloadJobApplicantCvsZip,
  compareJobCandidates,
  getRecruiterDashboard,
};
