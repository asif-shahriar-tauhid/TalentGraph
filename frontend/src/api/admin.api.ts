import apiClient from "@/lib/apiClient";
import type {
  AdminCompanyVerificationDetail,
  AdminCompanyVerificationItem,
  AdminJobModerationFilter,
  AdminJobModerationListResponse,
  ApiResponse,
  BackgroundJobFilter,
  BackgroundJobItem,
  BackgroundJobListResponse,
  CompanyVerificationFilter,
  IntegrityAuditFilter,
  IntegrityAuditListResponse,
  ModerateJobPayload,
  RejectCompanyPayload,
  RequestCompanyInfoPayload,
  SystemHealthResponse,
  UpdateAssessmentBanPayload,
  User,
  VerifyCompanyPayload,
} from "@/types";
import { buildQueryParams } from "./queryUtils";

export const listCompanyVerifications = async (
  filters?: CompanyVerificationFilter,
): Promise<ApiResponse<AdminCompanyVerificationItem[]>> => {
  return apiClient("/admin/companies/verifications", {
    method: "GET",
    query: buildQueryParams(filters),
  });
};

export const getCompanyVerificationDetail = async (
  companyId: string,
): Promise<ApiResponse<AdminCompanyVerificationDetail>> => {
  return apiClient(`/admin/companies/${encodeURIComponent(companyId)}/verification`, {
    method: "GET",
  });
};

export const verifyCompany = async (
  companyId: string,
  payload?: VerifyCompanyPayload,
): Promise<ApiResponse<AdminCompanyVerificationItem>> => {
  return apiClient(`/admin/companies/${encodeURIComponent(companyId)}/verify`, {
    method: "POST",
    body: payload ?? {},
  });
};

export const rejectCompany = async (
  companyId: string,
  payload: RejectCompanyPayload,
): Promise<ApiResponse<AdminCompanyVerificationItem>> => {
  return apiClient(`/admin/companies/${encodeURIComponent(companyId)}/reject`, {
    method: "POST",
    body: payload,
  });
};

export const requestCompanyInfo = async (
  companyId: string,
  payload: RequestCompanyInfoPayload,
): Promise<ApiResponse<AdminCompanyVerificationItem>> => {
  return apiClient(`/admin/companies/${encodeURIComponent(companyId)}/request-info`, {
    method: "POST",
    body: payload,
  });
};

export const listIntegrityAudits = async (
  filters?: IntegrityAuditFilter,
): Promise<ApiResponse<IntegrityAuditListResponse>> => {
  return apiClient("/admin/integrity/audits", {
    method: "GET",
    query: buildQueryParams(filters),
  });
};

export const adminUpdateAssessmentBan = async (
  userId: string,
  payload: UpdateAssessmentBanPayload,
): Promise<ApiResponse<User>> => {
  return apiClient(`/admin/users/${encodeURIComponent(userId)}/assessment-ban`, {
    method: "POST",
    body: payload,
  });
};

export const listBackgroundJobs = async (
  filters?: BackgroundJobFilter,
): Promise<ApiResponse<BackgroundJobListResponse>> => {
  return apiClient("/admin/jobs/background", {
    method: "GET",
    query: buildQueryParams(filters),
  });
};

export const retryBackgroundJob = async (
  jobId: string,
): Promise<ApiResponse<BackgroundJobItem>> => {
  return apiClient(`/admin/jobs/background/${encodeURIComponent(jobId)}/retry`, {
    method: "POST",
  });
};

export const getSystemHealth = async (): Promise<
  ApiResponse<SystemHealthResponse>
> => {
  return apiClient("/admin/monitoring/health", {
    method: "GET",
  });
};

export const listAdminJobs = async (
  filters?: AdminJobModerationFilter,
): Promise<ApiResponse<AdminJobModerationListResponse>> => {
  return apiClient("/admin/jobs", {
    method: "GET",
    query: buildQueryParams(filters),
  });
};

export const moderateAdminJob = async (
  jobId: string,
  payload: ModerateJobPayload,
): Promise<
  ApiResponse<{
    job: { id: string; title: string; status: string; updatedAt: string };
    action: ModerateJobPayload["action"];
    notifiedRecruiters: number;
  }>
> => {
  return apiClient(`/admin/jobs/${encodeURIComponent(jobId)}/moderate`, {
    method: "PATCH",
    body: payload,
  });
};
