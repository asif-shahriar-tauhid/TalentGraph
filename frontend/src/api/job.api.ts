import apiClient from "@/lib/apiClient";
import type {
  ApiResponse,
  CreateJobPayload,
  DeleteJobResponse,
  JobItem,
  JobRequirementItem,
  ParseJDPayload,
  ParsedJDResult,
  PublicJobFilter,
  RecruiterJobFilter,
  SetJobRequirementsPayload,
  UpdateJobAssessmentPayload,
  UpdateJobAssessmentResponse,
  UpdateJobPayload,
} from "@/types";
import { buildQueryParams } from "./queryUtils";

export const createJob = async (
  payload: CreateJobPayload,
): Promise<ApiResponse<JobItem>> => {
  return apiClient("/jobs", {
    method: "POST",
    body: payload,
  });
};

export const parseJobDescription = async (
  payload: ParseJDPayload,
): Promise<ApiResponse<ParsedJDResult>> => {
  return apiClient("/jobs/parse-jd", {
    method: "POST",
    body: payload,
  });
};

export const getPublicJobs = async (
  filters?: PublicJobFilter,
): Promise<ApiResponse<JobItem[]>> => {
  return apiClient("/jobs", {
    method: "GET",
    query: buildQueryParams(filters),
  });
};

export const getPublicJobById = async (
  jobId: string,
): Promise<ApiResponse<JobItem>> => {
  return apiClient(`/jobs/${encodeURIComponent(jobId)}`, {
    method: "GET",
  });
};

export const getJobRequirements = async (
  jobId: string,
): Promise<ApiResponse<JobRequirementItem[]>> => {
  return apiClient(`/jobs/${encodeURIComponent(jobId)}/requirements`, {
    method: "GET",
  });
};

export const setJobRequirements = async (
  jobId: string,
  payload: SetJobRequirementsPayload,
): Promise<ApiResponse<JobRequirementItem[]>> => {
  return apiClient(`/jobs/${encodeURIComponent(jobId)}/requirements`, {
    method: "POST",
    body: payload,
  });
};

export const updateJob = async (
  jobId: string,
  payload: UpdateJobPayload,
): Promise<ApiResponse<JobItem>> => {
  return apiClient(`/jobs/${encodeURIComponent(jobId)}`, {
    method: "PATCH",
    body: payload,
  });
};

export const updateJobAssessment = async (
  jobId: string,
  payload: UpdateJobAssessmentPayload,
): Promise<ApiResponse<UpdateJobAssessmentResponse>> => {
  return apiClient(
    `/recruiter/jobs/${encodeURIComponent(jobId)}/assessment`,
    {
      method: "PATCH",
      body: payload,
    },
  );
};

export const deleteOrArchiveJob = async (
  jobId: string,
  options?: { permanent?: boolean },
): Promise<ApiResponse<DeleteJobResponse>> => {
  return apiClient(`/jobs/${encodeURIComponent(jobId)}`, {
    method: "DELETE",
    query: options?.permanent ? { permanent: "true" } : undefined,
  });
};

export const permanentlyDeleteArchivedJob = async (
  jobId: string,
): Promise<ApiResponse<DeleteJobResponse>> => {
  return deleteOrArchiveJob(jobId, { permanent: true });
};

export const getRecruiterJobs = async (
  filters?: RecruiterJobFilter,
): Promise<ApiResponse<JobItem[]>> => {
  return apiClient("/recruiter/jobs", {
    method: "GET",
    query: buildQueryParams(filters),
  });
};

export const getRecruiterJobById = async (
  jobId: string,
): Promise<ApiResponse<JobItem>> => {
  return apiClient(`/recruiter/jobs/${encodeURIComponent(jobId)}`, {
    method: "GET",
  });
};
