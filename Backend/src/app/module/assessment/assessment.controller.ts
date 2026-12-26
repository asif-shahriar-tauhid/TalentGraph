import type { Request, Response } from "express";
import httpStatus from "http-status";
import { AppError } from "../../utils/AppError";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import { AssessmentService } from "./assessment.service";

const getParam = (value: string | string[] | undefined, name: string): string => {
  const resolved = Array.isArray(value) ? value[0] : value;
  if (!resolved) {
    throw new AppError(httpStatus.BAD_REQUEST, `Missing required route parameter: ${name}`);
  }
  return resolved;
};

const parseOptionalInt = (value: unknown): number | undefined => {
  if (value === undefined || value === null || value === "") return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.floor(parsed) : undefined;
};

// ─── Recruiter Templates ──────────────────────────────────────────────────────

const createTemplate = catchAsync(async (req: Request, res: Response) => {
  const result = await AssessmentService.createTemplate(req.user!.userId, req.body);

  sendResponse(res, {
    success: true,
    statusCode: httpStatus.CREATED,
    message: "Assessment template created successfully.",
    data: result,
  });
});

const listCompanyTemplates = catchAsync(async (req: Request, res: Response) => {
  const result = await AssessmentService.listCompanyTemplates(req.user!.userId);

  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Assessment templates fetched successfully.",
    data: result,
  });
});

const getTemplateById = catchAsync(async (req: Request, res: Response) => {
  const templateId = getParam(req.params.templateId, "templateId");
  const result = await AssessmentService.getTemplateById(req.user!.userId, templateId);

  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Assessment template fetched successfully.",
    data: result,
  });
});

const updateTemplate = catchAsync(async (req: Request, res: Response) => {
  const templateId = getParam(req.params.templateId, "templateId");
  const result = await AssessmentService.updateTemplate(req.user!.userId, templateId, req.body);

  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Assessment template updated successfully.",
    data: result,
  });
});

const deleteTemplate = catchAsync(async (req: Request, res: Response) => {
  const templateId = getParam(req.params.templateId, "templateId");
  const result = await AssessmentService.deleteTemplate(req.user!.userId, templateId);

  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Assessment template deleted successfully.",
    data: result,
  });
});

// ─── Candidate Exam & Proctoring ──────────────────────────────────────────────

const startAssessment = catchAsync(async (req: Request, res: Response) => {
  const applicationId = getParam(req.params.applicationId, "applicationId");
  const result = await AssessmentService.startAssessment(req.user!.userId, applicationId);

  sendResponse(res, {
    success: true,
    statusCode: httpStatus.CREATED,
    message: "Assessment started successfully.",
    data: result,
  });
});

const submitAnswer = catchAsync(async (req: Request, res: Response) => {
  const attemptId = getParam(req.params.attemptId, "attemptId");
  const result = await AssessmentService.submitAnswer(req.user!.userId, attemptId, req.body);

  sendResponse(res, {
    success: true,
    statusCode: httpStatus.CREATED,
    message: "Answer recorded successfully.",
    data: result,
  });
});

const uploadCameraSnapshot = catchAsync(async (req: Request, res: Response) => {
  const attemptId = getParam(req.params.attemptId, "attemptId");
  const elapsedSecs = parseOptionalInt(req.body?.elapsedSecs);

  const result = await AssessmentService.uploadCameraSnapshot(
    req.user!.userId,
    attemptId,
    req.file,
    elapsedSecs,
  );

  sendResponse(res, {
    success: true,
    statusCode: httpStatus.CREATED,
    message: "Camera snapshot uploaded successfully.",
    data: result,
  });
});

const uploadAudioSnapshot = catchAsync(async (req: Request, res: Response) => {
  const attemptId = getParam(req.params.attemptId, "attemptId");
  const elapsedSecs = parseOptionalInt(req.body?.elapsedSecs);
  const durationSecs = parseOptionalInt(req.body?.durationSecs);

  const result = await AssessmentService.uploadAudioSnapshot(
    req.user!.userId,
    attemptId,
    req.file,
    elapsedSecs,
    durationSecs,
  );

  sendResponse(res, {
    success: true,
    statusCode: httpStatus.CREATED,
    message: "Audio clip uploaded successfully.",
    data: result,
  });
});

const reportIntegrityFlag = catchAsync(async (req: Request, res: Response) => {
  const attemptId = getParam(req.params.attemptId, "attemptId");
  const result = await AssessmentService.reportIntegrityFlag(
    req.user!.userId,
    attemptId,
    req.body,
  );

  sendResponse(res, {
    success: true,
    statusCode: httpStatus.CREATED,
    message: "Integrity flag recorded.",
    data: result,
  });
});

const submitAssessment = catchAsync(async (req: Request, res: Response) => {
  const attemptId = getParam(req.params.attemptId, "attemptId");
  const result = await AssessmentService.submitAssessment(req.user!.userId, attemptId);

  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Assessment submitted. Your application is now under review.",
    data: result,
  });
});

const exitAssessment = catchAsync(async (req: Request, res: Response) => {
  const attemptId = getParam(req.params.attemptId, "attemptId");
  const result = await AssessmentService.exitAssessment(req.user!.userId, attemptId, req.body);

  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Assessment exited and permanently closed. Your application is now under review.",
    data: result,
  });
});

const getCandidateAttemptResult = catchAsync(async (req: Request, res: Response) => {
  const attemptId = getParam(req.params.attemptId, "attemptId");
  const result = await AssessmentService.getCandidateAttemptResult(req.user!.userId, attemptId);

  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Assessment attempt fetched successfully.",
    data: result,
  });
});

// ─── Recruiter Review & Publishing ────────────────────────────────────────────

const listTemplateAttempts = catchAsync(async (req: Request, res: Response) => {
  const templateId = getParam(req.params.templateId, "templateId");
  const result = await AssessmentService.listTemplateAttempts(req.user!.userId, templateId);

  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Template assessment attempts fetched successfully.",
    data: result,
  });
});

const listJobAttempts = catchAsync(async (req: Request, res: Response) => {
  const jobId = getParam(req.params.jobId, "jobId");
  const result = await AssessmentService.listJobAttempts(req.user!.userId, jobId);

  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Job assessment attempts fetched successfully.",
    data: result,
  });
});

const getRecruiterAttemptDetail = catchAsync(async (req: Request, res: Response) => {
  const attemptId = getParam(req.params.attemptId, "attemptId");
  const result = await AssessmentService.getRecruiterAttemptDetail(req.user!.userId, attemptId);

  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Assessment attempt details fetched successfully.",
    data: result,
  });
});

const createRecruiterIntegrityFlag = catchAsync(async (req: Request, res: Response) => {
  const attemptId = getParam(req.params.attemptId, "attemptId");
  const result = await AssessmentService.createRecruiterIntegrityFlag(
    req.user!.userId,
    attemptId,
    req.body,
  );

  sendResponse(res, {
    success: true,
    statusCode: httpStatus.CREATED,
    message: "Evidence-linked integrity flag created successfully.",
    data: result,
  });
});

const deleteRecruiterIntegrityFlag = catchAsync(async (req: Request, res: Response) => {
  const attemptId = getParam(req.params.attemptId, "attemptId");
  const flagId = getParam(req.params.flagId, "flagId");
  const result = await AssessmentService.deleteRecruiterIntegrityFlag(
    req.user!.userId,
    attemptId,
    flagId,
  );

  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Recruiter integrity flag deleted successfully.",
    data: result,
  });
});

const reviewAttemptIntegrity = catchAsync(async (req: Request, res: Response) => {
  const attemptId = getParam(req.params.attemptId, "attemptId");
  const result = await AssessmentService.reviewAttemptIntegrity(
    req.user!.userId,
    attemptId,
    req.body,
  );

  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Integrity review saved successfully.",
    data: result,
  });
});

const publishAttemptScore = catchAsync(async (req: Request, res: Response) => {
  const attemptId = getParam(req.params.attemptId, "attemptId");
  const result = await AssessmentService.publishAttemptScore(
    req.user!.userId,
    attemptId,
    req.body,
  );

  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: result.isScorePublished
      ? "Assessment score published to candidate."
      : "Assessment score unpublished.",
    data: result,
  });
});

const publishJobScores = catchAsync(async (req: Request, res: Response) => {
  const jobId = getParam(req.params.jobId, "jobId");
  const result = await AssessmentService.publishJobScores(req.user!.userId, jobId, req.body);

  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: result.published
      ? "Published scores for completed attempts of this job."
      : "Unpublished scores for this job.",
    data: result,
  });
});

const publishTemplateScores = catchAsync(async (req: Request, res: Response) => {
  const templateId = getParam(req.params.templateId, "templateId");
  const result = await AssessmentService.publishTemplateScores(
    req.user!.userId,
    templateId,
    req.body,
  );

  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: result.published
      ? "Published scores for completed attempts of this assessment."
      : "Unpublished scores for this assessment.",
    data: result,
  });
});

// ─── AI Quiz Generator ────────────────────────────────────────────────────────

const getAiQuestionLimits = catchAsync(async (req: Request, res: Response) => {
  const result = await AssessmentService.getAiQuestionLimits(req.user!.userId);

  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "AI question generation limits fetched successfully.",
    data: result,
  });
});

const generateAiQuestions = catchAsync(async (req: Request, res: Response) => {
  const result = await AssessmentService.generateAiQuestions(req.user!.userId, req.body);

  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "AI assessment questions generated successfully.",
    data: result,
  });
});

export const AssessmentController = {
  createTemplate,
  listCompanyTemplates,
  getTemplateById,
  updateTemplate,
  deleteTemplate,
  getAiQuestionLimits,
  generateAiQuestions,
  startAssessment,
  submitAnswer,
  uploadCameraSnapshot,
  uploadAudioSnapshot,
  reportIntegrityFlag,
  submitAssessment,
  exitAssessment,
  getCandidateAttemptResult,
  listTemplateAttempts,
  listJobAttempts,
  getRecruiterAttemptDetail,
  createRecruiterIntegrityFlag,
  deleteRecruiterIntegrityFlag,
  reviewAttemptIntegrity,
  publishAttemptScore,
  publishJobScores,
  publishTemplateScores,
};