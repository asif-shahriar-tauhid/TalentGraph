import apiClient from "@/lib/apiClient";
import type {
  ApiResponse,
  ApplicationPercentilesResponse,
  CandidateApplicationDetail,
  CandidateApplicationFilter,
  CandidateApplicationItem,
  RecruiterApplicantFilter,
  RecruiterApplicationDetail,
  RecruiterJobApplicantsResponse,
  RecruiterPipelineStatus,
} from "@/types";
import { buildQueryParams } from "./queryUtils";

export const applyToJob = async (payload: {
  jobId: string;
  cvFile?: File | null;
}): Promise<ApiResponse<CandidateApplicationItem>> => {
  const formData = new FormData();
  formData.append("jobId", payload.jobId);
  if (payload.cvFile) {
    formData.append("cv", payload.cvFile);
  }
  return apiClient("/applications", {
    method: "POST",
    body: formData,
  });
};

export const getCandidateApplications = async (
  filters?: CandidateApplicationFilter,
): Promise<ApiResponse<CandidateApplicationItem[]>> => {
  return apiClient("/candidate/applications", {
    method: "GET",
    query: buildQueryParams(filters),
  });
};

export const getCandidateApplicationById = async (
  applicationId: string,
): Promise<ApiResponse<CandidateApplicationDetail>> => {
  return apiClient(`/candidate/applications/${encodeURIComponent(applicationId)}`, {
    method: "GET",
  });
};

export const getApplicationPercentiles = async (
  applicationId: string,
): Promise<ApiResponse<ApplicationPercentilesResponse>> => {
  return apiClient(`/applications/${encodeURIComponent(applicationId)}/percentiles`, {
    method: "GET",
  });
};

export const getJobApplicantsForRecruiter = async (
  jobId: string,
  filters?: RecruiterApplicantFilter,
): Promise<ApiResponse<RecruiterJobApplicantsResponse>> => {
  return apiClient(`/recruiter/jobs/${encodeURIComponent(jobId)}/applicants`, {
    method: "GET",
    query: buildQueryParams(filters),
  });
};

export const getRecruiterApplicationById = async (
  applicationId: string,
): Promise<ApiResponse<RecruiterApplicationDetail>> => {
  return apiClient(`/recruiter/applications/${encodeURIComponent(applicationId)}`, {
    method: "GET",
  });
};

export const updateApplicationStatus = async (
  applicationId: string,
  status: RecruiterPipelineStatus,
): Promise<ApiResponse<CandidateApplicationItem>> => {
  return apiClient(
    `/recruiter/applications/${encodeURIComponent(applicationId)}/status`,
    {
      method: "PATCH",
      body: { status },
    },
  );
};
