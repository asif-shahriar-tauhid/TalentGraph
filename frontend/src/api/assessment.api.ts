import apiClient from "@/lib/apiClient";
import type {
  ApiResponse,
  AssessmentTemplateItem,
  AssessmentTemplateSummary,
  CreateAssessmentTemplatePayload,
  DeleteAssessmentTemplateResponse,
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
