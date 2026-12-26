import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  adminUpdateAssessmentBan,
  getCompanyVerificationDetail,
  getSystemHealth,
  listAdminJobs,
  listBackgroundJobs,
  listCompanyVerifications,
  listIntegrityAudits,
  moderateAdminJob,
  rejectCompany,
  requestCompanyInfo,
  retryBackgroundJob,
  verifyCompany,
} from "@/api/admin.api";
import { gooeyToast } from "@/components/ui/goey-toaster";
import type {
  AdminJobModerationFilter,
  BackgroundJobFilter,
  CompanyVerificationFilter,
  IntegrityAuditFilter,
  ModerateJobPayload,
  RejectCompanyPayload,
  RequestCompanyInfoPayload,
  UpdateAssessmentBanPayload,
  VerifyCompanyPayload,
} from "@/types";
import { getApiErrorMessage } from "./hookUtils";

export const useAdminCompanyVerifications = (
  filters?: CompanyVerificationFilter,
  enabled = true,
) => {
  return useQuery({
    queryKey: ["admin-company-verifications", filters ?? {}],
    queryFn: () => listCompanyVerifications(filters),
    enabled,
  });
};

export const useAdminCompanyVerificationDetail = (
  companyId?: string | null,
  enabled = true,
) => {
  return useQuery({
    queryKey: ["admin-company-verification", companyId],
    queryFn: () => getCompanyVerificationDetail(companyId!),
    enabled: Boolean(companyId) && enabled,
  });
};

export const useVerifyCompany = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      companyId,
      payload,
    }: {
      companyId: string;
      payload?: VerifyCompanyPayload;
    }) => verifyCompany(companyId, payload),
    onSuccess: (response, variables) => {
      queryClient.invalidateQueries({
        queryKey: ["admin-company-verifications"],
      });
      queryClient.invalidateQueries({
        queryKey: ["admin-company-verification", variables.companyId],
      });
      gooeyToast.success("Company Verified", {
        description: response.message || "Company approved for job publishing.",
      });
    },
    onError: (error: unknown) => {
      gooeyToast.error("Verification Failed", {
        description: getApiErrorMessage(error, "Could not verify company."),
      });
    },
  });
};

export const useRejectCompany = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      companyId,
      payload,
    }: {
      companyId: string;
      payload: RejectCompanyPayload;
    }) => rejectCompany(companyId, payload),
    onSuccess: (response, variables) => {
      queryClient.invalidateQueries({
        queryKey: ["admin-company-verifications"],
      });
      queryClient.invalidateQueries({
        queryKey: ["admin-company-verification", variables.companyId],
      });
      gooeyToast.success("Company Rejected", {
        description: response.message || "Company verification rejected.",
      });
    },
    onError: (error: unknown) => {
      gooeyToast.error("Rejection Failed", {
        description: getApiErrorMessage(error, "Could not reject company."),
      });
    },
  });
};

export const useRequestCompanyInfo = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      companyId,
      payload,
    }: {
      companyId: string;
      payload: RequestCompanyInfoPayload;
    }) => requestCompanyInfo(companyId, payload),
    onSuccess: (response, variables) => {
      queryClient.invalidateQueries({
        queryKey: ["admin-company-verifications"],
      });
      queryClient.invalidateQueries({
        queryKey: ["admin-company-verification", variables.companyId],
      });
      gooeyToast.success("Information Requested", {
        description:
          response.message || "Requested additional verification documents.",
      });
    },
    onError: (error: unknown) => {
      gooeyToast.error("Request Failed", {
        description: getApiErrorMessage(
          error,
          "Could not request additional company info.",
        ),
      });
    },
  });
};

export const useAdminIntegrityAudits = (
  filters?: IntegrityAuditFilter,
  enabled = true,
) => {
  return useQuery({
    queryKey: ["admin-integrity-audits", filters ?? {}],
    queryFn: () => listIntegrityAudits(filters),
    enabled,
  });
};

export const useAdminUpdateAssessmentBan = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      userId,
      payload,
    }: {
      userId: string;
      payload: UpdateAssessmentBanPayload;
    }) => adminUpdateAssessmentBan(userId, payload),
    onSuccess: (response) => {
      queryClient.invalidateQueries({ queryKey: ["admin-integrity-audits"] });
      queryClient.invalidateQueries({ queryKey: ["admin-users"] });
      gooeyToast.success("Assessment Standing Updated", {
        description:
          response.message || "Candidate assessment ban status updated.",
      });
    },
    onError: (error: unknown) => {
      gooeyToast.error("Action Failed", {
        description: getApiErrorMessage(
          error,
          "Could not update assessment ban status.",
        ),
      });
    },
  });
};

export const useAdminBackgroundJobs = (
  filters?: BackgroundJobFilter,
  enabled = true,
) => {
  return useQuery({
    queryKey: ["admin-background-jobs", filters ?? {}],
    queryFn: () => listBackgroundJobs(filters),
    enabled,
  });
};

export const useRetryBackgroundJob = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (jobId: string) => retryBackgroundJob(jobId),
    onSuccess: (response) => {
      queryClient.invalidateQueries({ queryKey: ["admin-background-jobs"] });
      gooeyToast.success("Job Re-Queued", {
        description:
          response.message || "Failed background job queued for retry.",
      });
    },
    onError: (error: unknown) => {
      gooeyToast.error("Retry Failed", {
        description: getApiErrorMessage(
          error,
          "Could not retry background job.",
        ),
      });
    },
  });
};

export const useSystemHealth = (enabled = true) => {
  return useQuery({
    queryKey: ["admin-system-health"],
    queryFn: () => getSystemHealth(),
    enabled,
    retry: false,
  });
};

export const useAdminJobs = (
  filters?: AdminJobModerationFilter,
  enabled = true,
) => {
  return useQuery({
    queryKey: ["admin-jobs", filters ?? {}],
    queryFn: () => listAdminJobs(filters),
    enabled,
  });
};

export const useModerateAdminJob = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      jobId,
      payload,
    }: {
      jobId: string;
      payload: ModerateJobPayload;
    }) => moderateAdminJob(jobId, payload),
    onSuccess: (response) => {
      queryClient.invalidateQueries({ queryKey: ["admin-jobs"] });
      queryClient.invalidateQueries({ queryKey: ["jobs"] });
      gooeyToast.success("Moderation Decision Saved", {
        description:
          response.message || "Job status updated and recruiter notified.",
      });
    },
    onError: (error: unknown) => {
      gooeyToast.error("Moderation Failed", {
        description: getApiErrorMessage(
          error,
          "Could not record moderation decision.",
        ),
      });
    },
  });
};
