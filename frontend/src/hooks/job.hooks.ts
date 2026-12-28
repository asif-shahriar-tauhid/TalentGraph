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
  parseJobDescription,
  setJobRequirements,
  updateJob,
} from "@/api/job.api";
import { gooeyToast } from "@/components/ui/goey-toaster";
import type {
  CreateJobPayload,
  ParseJDPayload,
  PublicJobFilter,
  RecruiterJobFilter,
  SetJobRequirementsPayload,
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

export const useParseJD = () => {
  return useMutation({
    mutationFn: (payload: ParseJDPayload) => parseJobDescription(payload),
    onSuccess: (response) => {
      gooeyToast.success("Job Description Parsed", {
        description:
          response.message || "Suggested skills and weights extracted.",
      });
    },
    onError: (error: unknown) => {
      gooeyToast.error("Parsing Failed", {
        description: getApiErrorMessage(
          error,
          "Could not parse job description.",
        ),
      });
    },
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
      gooeyToast.success("Job Updated", {
        description: response.message || "Job opening updated successfully.",
      });
    },
    onError: (error: unknown) => {
      gooeyToast.error("Update Failed", {
        description: getApiErrorMessage(error, "Could not update job opening."),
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
