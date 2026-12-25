import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  exportCvFile,
  generateCvDraft,
  getCvBuilderBootstrap,
  saveGeneratedCvToProfile,
} from "@/api/cvBuilder.api";
import { gooeyToast } from "@/components/ui/goey-toaster";
import { triggerBrowserFileDownload } from "@/lib/cvBuilder";
import type {
  ApiResponse,
  CandidateProfileResponse,
  CVStatusResponse,
  CvBootstrapData,
  CvExportFormat,
  CvExportRequestInput,
  CvGenerateRequestInput,
  CvSaveToProfileInput,
} from "@/types";

export const CV_BUILDER_QUERY_KEYS = {
  bootstrap: ["candidate", "cv-builder", "bootstrap"] as const,
};

export interface ExportCvFileVariables extends CvExportRequestInput {
  format: CvExportFormat;
}

function captureOriginPath(): string | undefined {
  if (typeof window === "undefined") return undefined;
  return `${window.location.pathname}${window.location.search}`;
}

function extractErrorDetails(error: unknown): {
  status?: number;
  message?: string;
} {
  const err = error as {
    status?: number;
    statusCode?: number;
    response?: { status?: number };
    data?: { message?: string };
    message?: string;
  };
  return {
    status: err?.status ?? err?.statusCode ?? err?.response?.status,
    message: err?.data?.message || err?.message,
  };
}

export const useCvBuilderBootstrap = (enabled = true) => {
  return useQuery({
    queryKey: CV_BUILDER_QUERY_KEYS.bootstrap,
    queryFn: () => getCvBuilderBootstrap(),
    enabled,
  });
};

export const useGenerateCvDraft = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: CvGenerateRequestInput) => generateCvDraft(payload),
    onMutate: () => ({ originPath: captureOriginPath() }),
    onSuccess: (response, _variables, context) => {
      const generated = response?.data;
      if (generated) {
        queryClient.setQueryData<ApiResponse<CvBootstrapData>>(
          CV_BUILDER_QUERY_KEYS.bootstrap,
          (previous) => {
            if (!previous?.data) return previous;
            return {
              ...previous,
              data: {
                ...previous.data,
                quota: generated.quota,
                latestDraft: generated.draft,
              },
            };
          },
        );
      }

      queryClient.invalidateQueries({
        queryKey: CV_BUILDER_QUERY_KEYS.bootstrap,
      });

      if (generated?.usedFallback) {
        gooeyToast.warning("CV Draft Ready (Fallback Template)", {
          originPath: context?.originPath,
          description:
            "AI polishing was temporarily unavailable, so we generated a clean ATS draft from your profile and synced repos.",
        });
        return;
      }

      gooeyToast.success("CV Draft Generated", {
        originPath: context?.originPath,
        description:
          response.message || "Your ATS-ready CV draft is ready to review.",
      });
    },
    onError: (error: unknown, _variables, context) => {
      const { status, message } = extractErrorDetails(error);

      if (status === 429) {
        queryClient.invalidateQueries({
          queryKey: CV_BUILDER_QUERY_KEYS.bootstrap,
        });
        gooeyToast.error("Monthly CV Limit Reached", {
          originPath: context?.originPath,
          description:
            message ||
            "You have used all CV generations for this month. Try again after your quota resets or upgrade your plan.",
        });
        return;
      }

      gooeyToast.error("CV Generation Failed", {
        originPath: context?.originPath,
        description:
          message || "Could not generate your CV draft. Please try again.",
      });
    },
  });
};

export const useExportCvFile = () => {
  return useMutation({
    mutationFn: async ({ format, ...payload }: ExportCvFileVariables) => {
      const result = await exportCvFile(payload, format);
      triggerBrowserFileDownload(result.blob, result.fileName);
      return { ...result, format };
    },
    onMutate: () => ({ originPath: captureOriginPath() }),
    onSuccess: (result, _variables, context) => {
      gooeyToast.success(`${result.format.toUpperCase()} Downloaded`, {
        originPath: context?.originPath,
        description: `Saved ${result.fileName} to your device.`,
      });
    },
    onError: (error: unknown, variables, context) => {
      const { message } = extractErrorDetails(error);
      gooeyToast.error(`${variables.format.toUpperCase()} Export Failed`, {
        originPath: context?.originPath,
        description:
          message ||
          `Could not export your CV as ${variables.format.toUpperCase()}.`,
      });
    },
  });
};

export const useSaveGeneratedCvToProfile = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: CvSaveToProfileInput) =>
      saveGeneratedCvToProfile(payload),
    onMutate: () => ({ originPath: captureOriginPath() }),
    onSuccess: (response, _variables, context) => {
      const savedCvUrl = response?.data?.cvUrl;
      if (savedCvUrl) {
        queryClient.setQueryData<ApiResponse<CandidateProfileResponse>>(
          ["candidate-profile"],
          (previous) => {
            if (!previous?.data) return previous;
            return {
              ...previous,
              data: {
                ...previous.data,
                cvUrl: savedCvUrl,
              },
            };
          },
        );
        queryClient.setQueryData<ApiResponse<CVStatusResponse>>(
          ["candidate-cv-status"],
          (previous) => ({
            success: previous?.success ?? true,
            statusCode: previous?.statusCode ?? 200,
            message: previous?.message ?? "CV status updated.",
            data: {
              jobId: null,
              status: "NOT_UPLOADED",
              cvUrl: savedCvUrl,
              errorSummary: null,
              createdAt: null,
              updatedAt: null,
            },
          }),
        );
      }

      queryClient.invalidateQueries({ queryKey: ["candidate-profile"] });
      queryClient.invalidateQueries({ queryKey: ["candidate-cv-status"] });
      queryClient.invalidateQueries({ queryKey: ["candidate-cv-parsed"] });
      queryClient.invalidateQueries({ queryKey: ["candidate-dashboard"] });
      queryClient.invalidateQueries({
        queryKey: CV_BUILDER_QUERY_KEYS.bootstrap,
      });

      gooeyToast.success("CV Saved to Profile", {
        originPath: context?.originPath,
        description:
          response.message ||
          "Your generated CV is now active on your TalentGraph profile.",
      });
    },
    onError: (error: unknown, _variables, context) => {
      const { message } = extractErrorDetails(error);
      gooeyToast.error("Save to Profile Failed", {
        originPath: context?.originPath,
        description:
          message || "Could not save your generated CV to your profile.",
      });
    },
  });
};
