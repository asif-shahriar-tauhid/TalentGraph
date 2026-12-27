import { Router } from "express";
import { uploadAudio, uploadImage } from "../../lib/multer";
import { rateLimit } from "../../lib/rateLimit";
import { auth } from "../../middleware/checkAuth";
import { validateRequest } from "../../middleware/validateRequest";
import { AssessmentController } from "./assessment.controller";
import { AssessmentValidation } from "./assessment.validation";

// ─── Recruiter Routes (/api/v1/recruiter/assessments) ─────────────────────────
const recruiterRouter = Router();
const aiGenerateQuestionsRateLimit = rateLimit({
  name: "assessment-ai-generate",
  windowSeconds: 15 * 60,
  max: 15,
  ipMax: 30,
  identity: (req) => req.user?.userId,
});

recruiterRouter.use(auth("RECRUITER", "SUB_RECRUITER"));

recruiterRouter.get("/ai-limits", AssessmentController.getAiQuestionLimits);
recruiterRouter.post(
  "/ai-generate-questions",
  validateRequest(AssessmentValidation.aiGenerateQuestionsZodSchema),
  aiGenerateQuestionsRateLimit,
  AssessmentController.generateAiQuestions,
);

recruiterRouter.post(
  "/templates",
  validateRequest(AssessmentValidation.createTemplateZodSchema),
  AssessmentController.createTemplate,
);
recruiterRouter.get("/templates", AssessmentController.listCompanyTemplates);
recruiterRouter.get(
  "/templates/:templateId/attempts",
  AssessmentController.listTemplateAttempts,
);
recruiterRouter.patch(
  "/templates/:templateId/publish-scores",
  validateRequest(AssessmentValidation.publishScoreZodSchema),
  AssessmentController.publishTemplateScores,
);
recruiterRouter.get("/templates/:templateId", AssessmentController.getTemplateById);
recruiterRouter.patch(
  "/templates/:templateId",
  validateRequest(AssessmentValidation.updateTemplateZodSchema),
  AssessmentController.updateTemplate,
);
recruiterRouter.delete("/templates/:templateId", AssessmentController.deleteTemplate);

recruiterRouter.get("/jobs/:jobId/attempts", AssessmentController.listJobAttempts);
recruiterRouter.patch(
  "/jobs/:jobId/publish-scores",
  validateRequest(AssessmentValidation.publishScoreZodSchema),
  AssessmentController.publishJobScores,
);

recruiterRouter.get("/attempts/:attemptId", AssessmentController.getRecruiterAttemptDetail);
recruiterRouter.post(
  "/attempts/:attemptId/flags",
  validateRequest(AssessmentValidation.createRecruiterIntegrityFlagZodSchema),
  AssessmentController.createRecruiterIntegrityFlag,
);
recruiterRouter.delete(
  "/attempts/:attemptId/flags/:flagId",
  AssessmentController.deleteRecruiterIntegrityFlag,
);
recruiterRouter.patch(
  "/attempts/:attemptId/review",
  validateRequest(AssessmentValidation.reviewAttemptZodSchema),
  AssessmentController.reviewAttemptIntegrity,
);
recruiterRouter.patch(
  "/attempts/:attemptId/publish-score",
  validateRequest(AssessmentValidation.publishScoreZodSchema),
  AssessmentController.publishAttemptScore,
);

// ─── Candidate Routes (/api/v1/candidate/assessments) ─────────────────────────
const candidateRouter = Router();

candidateRouter.use(auth("CANDIDATE"));

candidateRouter.post(
  "/applications/:applicationId/start",
  AssessmentController.startAssessment,
);
candidateRouter.post(
  "/attempts/:attemptId/answers",
  validateRequest(AssessmentValidation.submitAnswerZodSchema),
  AssessmentController.submitAnswer,
);
candidateRouter.post(
  "/attempts/:attemptId/snapshots",
  uploadImage.single("snapshot"),
  AssessmentController.uploadCameraSnapshot,
);
candidateRouter.post(
  "/attempts/:attemptId/audio-snapshots",
  uploadAudio.single("audio"),
  AssessmentController.uploadAudioSnapshot,
);
candidateRouter.post(
  "/attempts/:attemptId/flags",
  validateRequest(AssessmentValidation.createIntegrityFlagZodSchema),
  AssessmentController.reportIntegrityFlag,
);
candidateRouter.post("/attempts/:attemptId/submit", AssessmentController.submitAssessment);
candidateRouter.post(
  "/attempts/:attemptId/exit",
  validateRequest(AssessmentValidation.exitAttemptZodSchema),
  AssessmentController.exitAssessment,
);
candidateRouter.get("/attempts/:attemptId", AssessmentController.getCandidateAttemptResult);

export const RecruiterAssessmentRoutes = recruiterRouter;
export const CandidateAssessmentRoutes = candidateRouter;