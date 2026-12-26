import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  applyToJob,
  compareJobCandidates,
  downloadJobApplicantCvsZip,
  getApplicationPercentiles,
  getCandidateApplicationById,
  getCandidateApplications,
  getJobApplicantsForRecruiter,
  getRecruiterApplicationById,
  getRecruiterDashboard,
  updateApplicationStatus,
} from "@/api/application.api";
import { gooeyToast } from "@/components/ui/goey-toaster";
import type {
  CandidateApplicationFilter,
  CompareCandidatesPayload,
  RecruiterApplicantFilter,
  RecruiterPipelineStatus,
} from "@/types";
import { getApiErrorMessage } from "./hookUtils";

export const useCandidateApplications = (
  filters?: CandidateApplicationFilter,
  enabled = true,
) => {
  return useQuery({
    queryKey: ["candidate-applications", filters ?? {}],
    queryFn: () => getCandidateApplications(filters),
    enabled,
  });
};

export const useCandidateApplicationById = (
  applicationId?: string | null,
  enabled = true,
) => {
  return useQuery({
    queryKey: ["candidate-application", applicationId],
    queryFn: () => getCandidateApplicationById(applicationId!),
    enabled: Boolean(applicationId) && enabled,
    retry: false,
  });
};

export const useApplicationPercentiles = (
  applicationId?: string | null,
  enabled = true,
) => {
  return useQuery({
    queryKey: ["application-percentiles", applicationId],
    queryFn: () => getApplicationPercentiles(applicationId!),
    enabled: Boolean(applicationId) && enabled,
    retry: false,
  });
};

export const useApplyToJob = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: { jobId: string; cvFile?: File | null }) =>
      applyToJob(payload),
    onSuccess: (response, variables) => {
      queryClient.invalidateQueries({ queryKey: ["candidate-applications"] });
      queryClient.invalidateQueries({ queryKey: ["public-jobs"] });
      queryClient.invalidateQueries({
        queryKey: ["public-job", variables.jobId],
      });
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
      queryClient.invalidateQueries({
        queryKey: ["notifications-unread-count"],
      });
      gooeyToast.success("Application Submitted", {
        description:
          response.message || "Your application has been submitted.",
      });
    },
    onError: (error: unknown) => {
      gooeyToast.error("Application Failed", {
        description: getApiErrorMessage(
          error,
          "Could not submit your application.",
        ),
      });
    },
  });
};

export const useJobApplicants = (
  jobId?: string | null,
  filters?: RecruiterApplicantFilter,
  enabled = true,
) => {
  return useQuery({
    queryKey: ["job-applicants", jobId, filters ?? {}],
    queryFn: () => getJobApplicantsForRecruiter(jobId!, filters),
    enabled: Boolean(jobId) && enabled,
    retry: false,
  });
};

export const useRecruiterApplicationById = (
  applicationId?: string | null,
  enabled = true,
) => {
  return useQuery({
    queryKey: ["recruiter-application", applicationId],
    queryFn: () => getRecruiterApplicationById(applicationId!),
    enabled: Boolean(applicationId) && enabled,
    retry: false,
  });
};

export const useUpdateApplicationStatus = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      applicationId,
      status,
    }: {
      applicationId: string;
      status: RecruiterPipelineStatus;
    }) => updateApplicationStatus(applicationId, status),
    onSuccess: (response, variables) => {
      queryClient.invalidateQueries({ queryKey: ["job-applicants"] });
      queryClient.invalidateQueries({
        queryKey: ["recruiter-application", variables.applicationId],
      });
      queryClient.invalidateQueries({ queryKey: ["recruiter-dashboard"] });
      gooeyToast.success("Stage Updated", {
        description:
          response.message || "Candidate pipeline stage updated.",
      });
    },
    onError: (error: unknown) => {
      gooeyToast.error("Update Failed", {
        description: getApiErrorMessage(
          error,
          "Could not update application status.",
        ),
      });
    },
  });
};

export const useRecruiterDashboard = (enabled = true) => {
  return useQuery({
    queryKey: ["recruiter-dashboard"],
    queryFn: () => getRecruiterDashboard(),
    enabled,
    retry: false,
  });
};

export const useCompareJobCandidates = () => {
  return useMutation({
    mutationFn: ({
      jobId,
      payload,
    }: {
      jobId: string;
      payload: CompareCandidatesPayload;
    }) => compareJobCandidates(jobId, payload),
    onError: (error: unknown) => {
      gooeyToast.error("Comparison Failed", {
        description: getApiErrorMessage(
          error,
          "Could not compare the selected candidates.",
        ),
      });
    },
  });
};

export const useDownloadJobApplicantCvsZip = () => {
  return useMutation({
    mutationFn: ({
      jobId,
      status,
      fallbackFileName,
    }: {
      jobId: string;
      status?: string;
      fallbackFileName?: string;
    }) =>
      downloadJobApplicantCvsZip(jobId, {
        status,
        fallbackFileName,
      }),
    onSuccess: ({ includedCount, skippedCount }) => {
      const cvLabel = includedCount === 1 ? "CV" : "CVs";
      if (skippedCount > 0) {
        const skippedLabel =
          skippedCount === 1 ? "applicant had" : "applicants had";
        gooeyToast.success(
          `Downloaded ${includedCount} applicant ${cvLabel} (.zip)`,
          {
            description: `${skippedCount} ${skippedLabel} no downloadable CV — see _download_summary.txt inside the archive.`,
          },
        );
        return;
      }

      gooeyToast.success(
        includedCount > 0
          ? `Downloaded ${includedCount} applicant ${cvLabel} (.zip)`
          : "Downloaded applicant CVs (.zip)",
        {
          description:
            "All applicant CVs were packaged into a single ZIP archive.",
        },
      );
    },
    onError: (error: unknown) => {
      gooeyToast.error("CV Download Failed", {
        description: getApiErrorMessage(
          error,
          "Could not download applicant CVs.",
        ),
      });
    },
  });
};
