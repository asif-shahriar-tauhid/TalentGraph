import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  createJob,
  deleteOrArchiveJob,
  getJobRequirements,
  getPublicJobById,
  getPublicJobs,
  getRecruiterJobById,
  getRecruiterJobs,
  permanentlyDeleteArchivedJob,
  setJobRequirements,
  updateJob,
  updateJobAssessment,
} from "@/api/job.api";
import { gooeyToast } from "@/components/ui/goey-toaster";
import {
  formatJobQuotaErrorMessage,
  isJobQuotaExceededError,
} from "@/lib/jobQuota";
import type {
  CreateJobPayload,
  PublicJobFilter,
  RecruiterJobFilter,
  SetJobRequirementsPayload,
  UpdateJobAssessmentPayload,
  UpdateJobPayload,
} from "@/types";
import { getApiErrorMessage } from "./hookUtils";

export const usePublicJobs = (filters?: PublicJobFilter, enabled = true) => {
  return useQuery({
    queryKey: ["public-jobs", filters ?? {}],
    queryFn: () => getPublicJobs(filters),
    placeholderData: keepPreviousData,
    enabled,
  });
};

export const usePublicJobById = (jobId?: string | null, enabled = true) => {
  return useQuery({
    queryKey: ["public-job", jobId],
    queryFn: () => getPublicJobById(jobId!),
    enabled: Boolean(jobId) && enabled,
    retry: false,
  });
};

export const useJobRequirements = (jobId?: string | null, enabled = true) => {
  return useQuery({
    queryKey: ["job-requirements", jobId],
    queryFn: () => getJobRequirements(jobId!),
    enabled: Boolean(jobId) && enabled,
    retry: false,
  });
};

export const useRecruiterJobs = (
  filters?: RecruiterJobFilter,
  enabled = true,
) => {
  return useQuery({
    queryKey: ["recruiter-jobs", filters ?? {}],
    queryFn: () => getRecruiterJobs(filters),
    enabled,
    retry: false,
  });
};

export const useRecruiterJobById = (jobId?: string | null, enabled = true) => {
  return useQuery({
    queryKey: ["recruiter-job", jobId],
    queryFn: () => getRecruiterJobById(jobId!),
    enabled: Boolean(jobId) && enabled,
    retry: false,
  });
};

export const useCreateJob = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: CreateJobPayload) => createJob(payload),
    onSuccess: (response) => {
      queryClient.invalidateQueries({ queryKey: ["recruiter-jobs"] });
      queryClient.invalidateQueries({ queryKey: ["public-jobs"] });
      queryClient.invalidateQueries({ queryKey: ["my-company"] });
      queryClient.invalidateQueries({ queryKey: ["recruiter-dashboard"] });
      queryClient.invalidateQueries({ queryKey: ["payment-entitlements"] });
      if (response.data?.status === "ACTIVE") {
        gooeyToast.success("Job Published", {
          description: "Now live for candidates.",
        });
      } else {
        gooeyToast.success("Saved as Draft", {
          description: "Hidden from candidates until published.",
        });
      }
    },
    onError: (error: unknown) => {
      if (isJobQuotaExceededError(error)) {
        gooeyToast.error("Job Posting Quota Reached", {
          description: formatJobQuotaErrorMessage(error),
        });
        return;
      }
      gooeyToast.error("Could Not Save Job", {
        description: getApiErrorMessage(error, "Failed to create job opening."),
      });
    },
  });
};

export const useUpdateJob = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      jobId,
      payload,
    }: {
      jobId: string;
      payload: UpdateJobPayload;
    }) => updateJob(jobId, payload),
    onSuccess: (response, variables) => {
      queryClient.invalidateQueries({ queryKey: ["recruiter-jobs"] });
      queryClient.invalidateQueries({
        queryKey: ["recruiter-job", variables.jobId],
      });
      queryClient.invalidateQueries({ queryKey: ["public-jobs"] });
      queryClient.invalidateQueries({
        queryKey: ["public-job", variables.jobId],
      });
      queryClient.invalidateQueries({ queryKey: ["recruiter-dashboard"] });
      queryClient.invalidateQueries({ queryKey: ["payment-entitlements"] });
      if (
        variables.payload.status === "ACTIVE" &&
        response.data?.status === "ACTIVE"
      ) {
        gooeyToast.success("Job Published", {
          description: "Now live for candidates.",
        });
      } else if (variables.payload.status === "DRAFT") {
        gooeyToast.success("Saved as Draft", {
          description: "Hidden from candidates until published.",
        });
      } else {
        gooeyToast.success("Job Updated", {
          description: response.message || "Job opening updated successfully.",
        });
      }
    },
    onError: (error: unknown) => {
      if (isJobQuotaExceededError(error)) {
        gooeyToast.error("Job Posting Quota Reached", {
          description: formatJobQuotaErrorMessage(error),
        });
        return;
      }
      gooeyToast.error("Update Failed", {
        description: getApiErrorMessage(error, "Could not update job opening."),
      });
    },
  });
};

export const useUpdateJobAssessment = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      jobId,
      payload,
    }: {
      jobId: string;
      payload: UpdateJobAssessmentPayload;
    }) => updateJobAssessment(jobId, payload),
    onSuccess: (response, variables) => {
      queryClient.invalidateQueries({ queryKey: ["recruiter-jobs"] });
      queryClient.invalidateQueries({
        queryKey: ["recruiter-job", variables.jobId],
      });
      queryClient.invalidateQueries({ queryKey: ["public-jobs"] });
      queryClient.invalidateQueries({
        queryKey: ["public-job", variables.jobId],
      });
      queryClient.invalidateQueries({ queryKey: ["job-applicants"] });
      queryClient.invalidateQueries({
        queryKey: ["recruiter-assessment-templates"],
      });
      queryClient.invalidateQueries({
        queryKey: ["recruiter-assessment-template"],
      });
      queryClient.invalidateQueries({
        queryKey: ["recruiter-assessment-template-attempts"],
      });
      queryClient.invalidateQueries({ queryKey: ["recruiter-dashboard"] });

      if (variables.payload.assessmentId === null) {
        const revertedCount = response.data?.revertedApplicantCount ?? 0;
        gooeyToast.success("Assessment Detached", {
          description:
            revertedCount > 0
              ? `Assessment detached. Reverted ${revertedCount} pending applicant${revertedCount === 1 ? "" : "s"} to APPLIED.`
              : response.message || "Assessment detached from job.",
        });
        return;
      }

      const notifiedCount = response.data?.notifiedApplicantCount ?? 0;
      const attachedTitle = response.data?.assessment?.title;
      const description =
        notifiedCount > 0
          ? `Assessment attached. Notified ${notifiedCount} applicant${notifiedCount === 1 ? "" : "s"}.`
          : attachedTitle
            ? `"${attachedTitle}" attached to this job.`
            : response.message || "Job assessment updated successfully.";

      gooeyToast.success("Assessment Attached", { description });
    },
    onError: (error: unknown) => {
      gooeyToast.error("Assessment Update Failed", {
        description: getApiErrorMessage(
          error,
          "Could not update job assessment.",
        ),
      });
    },
  });
};

export const useSetJobRequirements = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      jobId,
      payload,
    }: {
      jobId: string;
      payload: SetJobRequirementsPayload;
    }) => setJobRequirements(jobId, payload),
    onSuccess: (response, variables) => {
      queryClient.invalidateQueries({ queryKey: ["recruiter-jobs"] });
      queryClient.invalidateQueries({
        queryKey: ["recruiter-job", variables.jobId],
      });
      queryClient.invalidateQueries({
        queryKey: ["job-requirements", variables.jobId],
      });
      gooeyToast.success("Requirements Saved", {
        description: response.message || "Skill weights saved.",
      });
    },
    onError: (error: unknown) => {
      gooeyToast.error("Save Failed", {
        description: getApiErrorMessage(
          error,
          "Could not update job skill requirements.",
        ),
      });
    },
  });
};

export const useDeleteOrArchiveJob = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (jobId: string) => deleteOrArchiveJob(jobId),
    onSuccess: (response, jobId) => {
      queryClient.invalidateQueries({ queryKey: ["recruiter-jobs"] });
      queryClient.invalidateQueries({ queryKey: ["recruiter-job", jobId] });
      queryClient.invalidateQueries({ queryKey: ["public-jobs"] });
      queryClient.invalidateQueries({ queryKey: ["my-company"] });
      queryClient.invalidateQueries({ queryKey: ["recruiter-dashboard"] });
      queryClient.invalidateQueries({ queryKey: ["payment-entitlements"] });
      queryClient.invalidateQueries({
        queryKey: ["recruiter-assessment-templates"],
      });
      gooeyToast.success(
        response?.data?.deleted ? "Draft Deleted" : "Job Archived",
        {
          description: response.message || "Job updated.",
        },
      );
    },
    onError: (error: unknown) => {
      gooeyToast.error("Action Failed", {
        description: getApiErrorMessage(
          error,
          "Could not delete or archive job.",
        ),
      });
    },
  });
};

export const usePermanentDeleteJob = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (jobId: string) => permanentlyDeleteArchivedJob(jobId),
    onSuccess: (response, jobId) => {
      queryClient.invalidateQueries({ queryKey: ["recruiter-jobs"] });
      queryClient.invalidateQueries({ queryKey: ["recruiter-job", jobId] });
      queryClient.invalidateQueries({ queryKey: ["public-jobs"] });
      queryClient.invalidateQueries({ queryKey: ["my-company"] });
      queryClient.invalidateQueries({ queryKey: ["recruiter-dashboard"] });
      queryClient.invalidateQueries({ queryKey: ["payment-entitlements"] });
      queryClient.invalidateQueries({
        queryKey: ["recruiter-assessment-templates"],
      });
      gooeyToast.success("Archived Job Deleted", {
        description: response.message || "Job permanently deleted.",
      });
    },
    onError: (error: unknown) => {
      gooeyToast.error("Could Not Delete Job", {
        description: getApiErrorMessage(
          error,
          "Could not permanently delete archived job.",
        ),
      });
    },
  });
};
