import { useEffect, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  getCandidateCVStatus,
  getCandidateParsedCV,
  getCandidateProfile,
  getGithubPublicRepos,
  getGithubSyncStatus,
  selectGithubRepositories,
  syncGithubRepositories,
  updateCandidateProfile,
  uploadCandidateCV,
} from "@/api/candidate.api";
import { gooeyToast } from "@/components/ui/goey-toaster";
import type {
  SelectRepositoriesPayload,
  UpdateCandidateProfilePayload,
} from "@/types";

function captureOriginPath(): string | undefined {
  if (typeof window === "undefined") return undefined;
  return `${window.location.pathname}${window.location.search}`;
}

export const useCandidateProfile = (enabled = true) => {
  return useQuery({
    queryKey: ["candidate-profile"],
    queryFn: () => getCandidateProfile(),
    enabled,
  });
};

export const useUpdateCandidateProfile = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: UpdateCandidateProfilePayload) =>
      updateCandidateProfile(payload),
    onMutate: () => ({ originPath: captureOriginPath() }),
    onSuccess: (response, _variables, context) => {
      if (response?.data) {
        queryClient.setQueryData(["candidate-profile"], response);
      }
      queryClient.invalidateQueries({ queryKey: ["candidate-profile"] });
      queryClient.invalidateQueries({ queryKey: ["candidate-dashboard"] });
      queryClient.invalidateQueries({ queryKey: ["user"] });
      queryClient.invalidateQueries({
        queryKey: ["candidate", "cv-builder", "bootstrap"],
      });
      gooeyToast.success("Profile Updated", {
        originPath: context?.originPath,
        description:
          response.message || "Your candidate profile changes have been saved.",
      });
    },
    onError: (error: unknown, _variables, context) => {
      const err = error as { data?: { message?: string }; message?: string };
      gooeyToast.error("Update Failed", {
        originPath: context?.originPath,
        description:
          err?.data?.message ||
          err?.message ||
          "Could not update candidate profile.",
      });
    },
  });
};

export const useUploadCandidateCV = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (file: File) => uploadCandidateCV(file),
    onMutate: () => ({ originPath: captureOriginPath() }),
    onSuccess: (response, _variables, context) => {
      queryClient.invalidateQueries({ queryKey: ["candidate-profile"] });
      queryClient.invalidateQueries({ queryKey: ["candidate-cv-status"] });
      queryClient.invalidateQueries({ queryKey: ["candidate-cv-parsed"] });
      queryClient.invalidateQueries({ queryKey: ["candidate-dashboard"] });
      queryClient.invalidateQueries({
        queryKey: ["candidate", "cv-builder", "bootstrap"],
      });
      gooeyToast.success("CV Uploaded", {
        originPath: context?.originPath,
        description:
          response.message || "Your CV was uploaded and queued for parsing.",
      });
    },
    onError: (error: unknown, _variables, context) => {
      const err = error as { data?: { message?: string }; message?: string };
      gooeyToast.error("CV Upload Failed", {
        originPath: context?.originPath,
        description:
          err?.data?.message ||
          err?.message ||
          "Only PDF and DOCX files up to 10MB are allowed.",
      });
    },
  });
};

const MAX_CV_STATUS_POLLS = 20;

export const useCandidateCVStatus = (enabled = true) => {
  const queryClient = useQueryClient();
  const pollCountRef = useRef(0);
  const previousJobRef = useRef<{ jobId: string | null; status: string | null }>({
    jobId: null,
    status: null,
  });

  const query = useQuery({
    queryKey: ["candidate-cv-status"],
    queryFn: () => getCandidateCVStatus(),
    enabled,
    retry: false,
    refetchInterval: (q) => {
      const status = q.state.data?.data?.status;
      if (status !== "PENDING" && status !== "PROCESSING") {
        pollCountRef.current = 0;
        return false;
      }
      if (pollCountRef.current >= MAX_CV_STATUS_POLLS) return false;
      pollCountRef.current += 1;
      return 3000;
    },
  });

  const jobId = query.data?.data?.jobId ?? null;
  const status = query.data?.data?.status ?? null;

  useEffect(() => {
    const prev = previousJobRef.current;
    if (prev.jobId !== jobId) {
      pollCountRef.current = 0;
    }
    if (
      status === "COMPLETED" &&
      (prev.status === "PENDING" || prev.status === "PROCESSING")
    ) {
      queryClient.invalidateQueries({ queryKey: ["candidate-cv-parsed"] });
      queryClient.invalidateQueries({ queryKey: ["candidate-profile"] });
      queryClient.invalidateQueries({ queryKey: ["candidate-skillgraph"] });
    }
    previousJobRef.current = { jobId, status };
  }, [jobId, status, queryClient]);

  return query;
};

export const useCandidateParsedCV = (enabled = false) => {
  return useQuery({
    queryKey: ["candidate-cv-parsed"],
    queryFn: () => getCandidateParsedCV(),
    enabled,
    retry: false,
  });
};

export const useGithubPublicRepos = (enabled = true) => {
  return useQuery({
    queryKey: ["github-repos"],
    queryFn: () => getGithubPublicRepos(),
    enabled,
  });
};

export const useSelectGithubRepos = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: SelectRepositoriesPayload) =>
      selectGithubRepositories(payload),
    onMutate: () => ({ originPath: captureOriginPath() }),
    onSuccess: (response, _variables, context) => {
      queryClient.invalidateQueries({ queryKey: ["github-repos"] });
      queryClient.invalidateQueries({ queryKey: ["candidate-profile"] });
      gooeyToast.success("Repositories Updated", {
        originPath: context?.originPath,
        description:
          response.message ||
          "Selected repositories saved for evidence ingestion.",
      });
    },
    onError: (error: unknown, _variables, context) => {
      const err = error as { data?: { message?: string }; message?: string };
      gooeyToast.error("Selection Failed", {
        originPath: context?.originPath,
        description:
          err?.data?.message ||
          err?.message ||
          "Could not save repository selection.",
      });
    },
  });
};

export const useSyncGithubRepos = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => syncGithubRepositories(),
    onMutate: () => ({ originPath: captureOriginPath() }),
    onSuccess: (response, _variables, context) => {
      queryClient.invalidateQueries({ queryKey: ["github-sync-status"] });
      queryClient.invalidateQueries({ queryKey: ["candidate-profile"] });
      queryClient.invalidateQueries({ queryKey: ["github-repos"] });
      gooeyToast.success("GitHub Sync Initiated", {
        originPath: context?.originPath,
        description:
          response?.data?.message ||
          response.message ||
          "Repository evidence extraction queued.",
      });
    },
    onError: (error: unknown, _variables, context) => {
      const err = error as { data?: { message?: string }; message?: string };
      gooeyToast.error("Sync Blocked", {
        originPath: context?.originPath,
        description:
          err?.data?.message ||
          err?.message ||
          "Select at least one repository or check your monthly sync quota.",
      });
    },
  });
};

export const useGithubSyncStatus = (enabled = true) => {
  const queryClient = useQueryClient();
  const previousJobRef = useRef<{ jobId: string | null; status: string | null }>({
    jobId: null,
    status: null,
  });

  const query = useQuery({
    queryKey: ["github-sync-status"],
    queryFn: () => getGithubSyncStatus(),
    enabled,
    refetchInterval: (q) => {
      const status = q.state.data?.data?.activeJob?.status;
      return status === "PENDING" || status === "PROCESSING" ? 3000 : false;
    },
  });

  const activeJob = query.data?.data?.activeJob;
  const activeJobId = activeJob?.jobId ?? null;
  const activeJobStatus = activeJob?.status ?? null;

  useEffect(() => {
    const prev = previousJobRef.current;

    if (
      activeJobStatus === "COMPLETED" &&
      (prev.status === "PENDING" || prev.status === "PROCESSING")
    ) {
      queryClient.invalidateQueries({ queryKey: ["candidate-skillgraph"] });
      queryClient.invalidateQueries({ queryKey: ["candidate-skill-evidence"] });
      queryClient.invalidateQueries({ queryKey: ["candidate-skill-gaps"] });
      queryClient.invalidateQueries({ queryKey: ["candidate-profile"] });
      queryClient.invalidateQueries({ queryKey: ["github-repos"] });
    }

    previousJobRef.current = {
      jobId: activeJobId,
      status: activeJobStatus,
    };
  }, [activeJobId, activeJobStatus, queryClient]);

  return query;
};
