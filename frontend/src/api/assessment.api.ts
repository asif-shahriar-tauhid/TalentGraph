import apiClient from "@/lib/apiClient";
import type {
  AiGenerateQuestionsPayload,
  AiGenerateQuestionsResponse,
  AiQuizLimitsResponse,
  ApiResponse,
  AssessmentTemplateItem,
  AssessmentTemplateSummary,
  CandidateAttemptResult,
  CreateAssessmentTemplatePayload,
  CreateRecruiterIntegrityFlagPayload,
  DeleteAssessmentTemplateResponse,
  DeleteRecruiterIntegrityFlagResponse,
  PublishAttemptScorePayload,
  PublishAttemptScoreResponse,
  PublishTemplateScoresResponse,
  RecruiterAttemptDetail,
  RecruiterIntegrityFlagItem,
  RecruiterTemplateAttemptsResponse,
  ReviewAttemptIntegrityPayload,
  ReviewAttemptIntegrityResponse,
  UpdateAssessmentTemplatePayload,
} from "@/types";

export const listAssessmentTemplates = async (): Promise<
  ApiResponse<AssessmentTemplateSummary[]>
> => {
  return apiClient("/recruiter/assessments/templates", {
    method: "GET",
  });
};

export const getAssessmentTemplateById = async (
  templateId: string,
): Promise<ApiResponse<AssessmentTemplateItem>> => {
  return apiClient(
    `/recruiter/assessments/templates/${encodeURIComponent(templateId)}`,
    {
      method: "GET",
    },
  );
};

export const createAssessmentTemplate = async (
  payload: CreateAssessmentTemplatePayload,
): Promise<ApiResponse<AssessmentTemplateItem>> => {
  return apiClient("/recruiter/assessments/templates", {
    method: "POST",
    body: payload,
  });
};

export const updateAssessmentTemplate = async (
  templateId: string,
  payload: UpdateAssessmentTemplatePayload,
): Promise<ApiResponse<AssessmentTemplateItem>> => {
  return apiClient(
    `/recruiter/assessments/templates/${encodeURIComponent(templateId)}`,
    {
      method: "PATCH",
      body: payload,
    },
  );
};

export const deleteAssessmentTemplate = async (
  templateId: string,
): Promise<ApiResponse<DeleteAssessmentTemplateResponse>> => {
  return apiClient(
    `/recruiter/assessments/templates/${encodeURIComponent(templateId)}`,
    {
      method: "DELETE",
    },
  );
};

export const getTemplateAttempts = async (
  templateId: string,
): Promise<ApiResponse<RecruiterTemplateAttemptsResponse>> => {
  return apiClient(
    `/recruiter/assessments/templates/${encodeURIComponent(templateId)}/attempts`,
    {
      method: "GET",
    },
  );
};

export const getRecruiterAttemptDetail = async (
  attemptId: string,
): Promise<ApiResponse<RecruiterAttemptDetail>> => {
  return apiClient(
    `/recruiter/assessments/attempts/${encodeURIComponent(attemptId)}`,
    {
      method: "GET",
    },
  );
};

export const createRecruiterIntegrityFlag = async (
  attemptId: string,
  payload: CreateRecruiterIntegrityFlagPayload,
): Promise<ApiResponse<RecruiterIntegrityFlagItem>> => {
  return apiClient(
    `/recruiter/assessments/attempts/${encodeURIComponent(attemptId)}/flags`,
    {
      method: "POST",
      body: payload,
    },
  );
};

export const deleteRecruiterIntegrityFlag = async (
  attemptId: string,
  flagId: string,
): Promise<ApiResponse<DeleteRecruiterIntegrityFlagResponse>> => {
  return apiClient(
    `/recruiter/assessments/attempts/${encodeURIComponent(attemptId)}/flags/${encodeURIComponent(flagId)}`,
    {
      method: "DELETE",
    },
  );
};

export const reviewAttemptIntegrity = async (
  attemptId: string,
  payload: ReviewAttemptIntegrityPayload,
): Promise<ApiResponse<ReviewAttemptIntegrityResponse>> => {
  return apiClient(
    `/recruiter/assessments/attempts/${encodeURIComponent(attemptId)}/review`,
    {
      method: "PATCH",
      body: payload,
    },
  );
};

export const publishAttemptScore = async (
  attemptId: string,
  payload: PublishAttemptScorePayload,
): Promise<ApiResponse<PublishAttemptScoreResponse>> => {
  return apiClient(
    `/recruiter/assessments/attempts/${encodeURIComponent(attemptId)}/publish-score`,
    {
      method: "PATCH",
      body: payload,
    },
  );
};

export const publishTemplateScores = async (
  templateId: string,
  payload: PublishAttemptScorePayload,
): Promise<ApiResponse<PublishTemplateScoresResponse>> => {
  return apiClient(
    `/recruiter/assessments/templates/${encodeURIComponent(templateId)}/publish-scores`,
    {
      method: "PATCH",
      body: payload,
    },
  );
};

export const getCandidateAttemptResult = async (
  attemptId: string,
): Promise<ApiResponse<CandidateAttemptResult>> => {
  return apiClient(
    `/candidate/assessments/attempts/${encodeURIComponent(attemptId)}`,
    {
      method: "GET",
    },
  );
};

export const getAiQuizLimits = async (): Promise<
  ApiResponse<AiQuizLimitsResponse>
> => {
  return apiClient("/recruiter/assessments/ai-limits", {
    method: "GET",
  });
};

export const generateAiAssessmentQuestions = async (
  payload: AiGenerateQuestionsPayload,
): Promise<ApiResponse<AiGenerateQuestionsResponse>> => {
  return apiClient("/recruiter/assessments/ai-generate-questions", {
    method: "POST",
    body: payload,
  });
};
