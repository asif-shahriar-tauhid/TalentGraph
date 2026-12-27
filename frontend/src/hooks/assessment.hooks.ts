import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createAssessmentTemplate,
  createRecruiterIntegrityFlag,
  deleteAssessmentTemplate,
  deleteRecruiterIntegrityFlag,
  generateAiAssessmentQuestions,
  getAiQuizLimits,
  getAssessmentTemplateById,
  getCandidateAttemptResult,
  getRecruiterAttemptDetail,
  getTemplateAttempts,
  listAssessmentTemplates,
  publishAttemptScore,
  publishTemplateScores,
  reviewAttemptIntegrity,
  updateAssessmentTemplate,
} from "@/api/assessment.api";
import { gooeyToast } from "@/components/ui/goey-toaster";
import type {
  AiGenerateQuestionsPayload,
  CreateAssessmentTemplatePayload,
  CreateRecruiterIntegrityFlagPayload,
  PublishAttemptScorePayload,
  ReviewAttemptIntegrityPayload,
  UpdateAssessmentTemplatePayload,
} from "@/types";
import { getApiErrorMessage } from "./hookUtils";

export const useAssessmentTemplates = (enabled = true) => {
  return useQuery({
    queryKey: ["recruiter-assessment-templates"],
    queryFn: () => listAssessmentTemplates(),
    enabled,
    retry: false,
  });
};

export const useAssessmentTemplateById = (
  templateId?: string | null,
  enabled = true,
) => {
  return useQuery({
    queryKey: ["recruiter-assessment-template", templateId],
    queryFn: () => getAssessmentTemplateById(templateId!),
    enabled: Boolean(templateId) && enabled,
    retry: false,
  });
};

export const useCreateAssessmentTemplate = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: CreateAssessmentTemplatePayload) =>
      createAssessmentTemplate(payload),
    onSuccess: (response) => {
      queryClient.invalidateQueries({
        queryKey: ["recruiter-assessment-templates"],
      });
      gooeyToast.success("Assessment Created", {
        description:
          response.message || "Scheduled assessment template created.",
      });
    },
    onError: (error: unknown) => {
      gooeyToast.error("Creation Failed", {
        description: getApiErrorMessage(
          error,
          "Could not create assessment template.",
        ),
      });
    },
  });
};

export const useUpdateAssessmentTemplate = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      templateId,
      payload,
    }: {
      templateId: string;
      payload: UpdateAssessmentTemplatePayload;
    }) => updateAssessmentTemplate(templateId, payload),
    onSuccess: (response, variables) => {
      queryClient.invalidateQueries({
        queryKey: ["recruiter-assessment-templates"],
      });
      queryClient.invalidateQueries({
        queryKey: ["recruiter-assessment-template", variables.templateId],
      });
      gooeyToast.success("Assessment Updated", {
        description:
          response.message || "Assessment template updated successfully.",
      });
    },
    onError: (error: unknown) => {
      gooeyToast.error("Update Failed", {
        description: getApiErrorMessage(
          error,
          "Could not update assessment template.",
        ),
      });
    },
  });
};

export const useDeleteAssessmentTemplate = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (templateId: string) => deleteAssessmentTemplate(templateId),
    onSuccess: (response, templateId) => {
      queryClient.invalidateQueries({
        queryKey: ["recruiter-assessment-templates"],
      });
      queryClient.invalidateQueries({
        queryKey: ["recruiter-assessment-template", templateId],
      });
      gooeyToast.success("Assessment Deleted", {
        description:
          response.message || "Assessment template deleted successfully.",
      });
    },
    onError: (error: unknown) => {
      gooeyToast.error("Delete Failed", {
        description: getApiErrorMessage(
          error,
          "Could not delete assessment template.",
        ),
      });
    },
  });
};

export const useTemplateAttempts = (
  templateId?: string | null,
  enabled = true,
) => {
  return useQuery({
    queryKey: ["recruiter-assessment-template-attempts", templateId],
    queryFn: () => getTemplateAttempts(templateId!),
    enabled: Boolean(templateId) && enabled,
    retry: false,
  });
};

export const useRecruiterAttemptDetail = (
  attemptId?: string | null,
  enabled = true,
) => {
  return useQuery({
    queryKey: ["recruiter-assessment-attempt", attemptId],
    queryFn: () => getRecruiterAttemptDetail(attemptId!),
    enabled: Boolean(attemptId) && enabled,
    retry: false,
  });
};

export const useCreateRecruiterIntegrityFlag = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      attemptId,
      payload,
    }: {
      attemptId: string;
      payload: CreateRecruiterIntegrityFlagPayload;
    }) => createRecruiterIntegrityFlag(attemptId, payload),
    onSuccess: (response, variables) => {
      queryClient.invalidateQueries({
        queryKey: ["recruiter-assessment-attempt", variables.attemptId],
      });
      queryClient.invalidateQueries({
        queryKey: ["recruiter-assessment-template-attempts"],
      });
      queryClient.invalidateQueries({
        queryKey: ["recruiter-assessment-templates"],
      });
      queryClient.invalidateQueries({ queryKey: ["recruiter-dashboard"] });
      gooeyToast.success("Integrity Flag Added", {
        description:
          response.message || "Integrity flag attached to candidate attempt.",
      });
    },
    onError: (error: unknown) => {
      gooeyToast.error("Flag Creation Failed", {
        description: getApiErrorMessage(
          error,
          "Could not add integrity flag.",
        ),
      });
    },
  });
};

export const useDeleteRecruiterIntegrityFlag = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      attemptId,
      flagId,
    }: {
      attemptId: string;
      flagId: string;
    }) => deleteRecruiterIntegrityFlag(attemptId, flagId),
    onSuccess: (response, variables) => {
      queryClient.invalidateQueries({
        queryKey: ["recruiter-assessment-attempt", variables.attemptId],
      });
      queryClient.invalidateQueries({
        queryKey: ["recruiter-assessment-template-attempts"],
      });
      queryClient.invalidateQueries({
        queryKey: ["recruiter-assessment-templates"],
      });
      queryClient.invalidateQueries({ queryKey: ["recruiter-dashboard"] });
      gooeyToast.success("Integrity Flag Removed", {
        description:
          response.message || "Integrity flag removed successfully.",
      });
    },
    onError: (error: unknown) => {
      gooeyToast.error("Delete Failed", {
        description: getApiErrorMessage(
          error,
          "Could not remove integrity flag.",
        ),
      });
    },
  });
};

export const useReviewAttemptIntegrity = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      attemptId,
      payload,
    }: {
      attemptId: string;
      payload: ReviewAttemptIntegrityPayload;
    }) => reviewAttemptIntegrity(attemptId, payload),
    onSuccess: (response, variables) => {
      queryClient.invalidateQueries({
        queryKey: ["recruiter-assessment-attempt", variables.attemptId],
      });
      queryClient.invalidateQueries({
        queryKey: ["recruiter-assessment-template-attempts"],
      });
      queryClient.invalidateQueries({
        queryKey: ["recruiter-assessment-templates"],
      });
      queryClient.invalidateQueries({ queryKey: ["recruiter-dashboard"] });
      gooeyToast.success("Review Submitted", {
        description: response.message || "Integrity review verdict saved.",
      });
    },
    onError: (error: unknown) => {
      gooeyToast.error("Review Failed", {
        description: getApiErrorMessage(
          error,
          "Could not submit integrity review.",
        ),
      });
    },
  });
};

export const usePublishAttemptScore = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      attemptId,
      payload,
    }: {
      attemptId: string;
      payload: PublishAttemptScorePayload;
    }) => publishAttemptScore(attemptId, payload),
    onSuccess: (response, variables) => {
      queryClient.invalidateQueries({
        queryKey: ["recruiter-assessment-attempt", variables.attemptId],
      });
      queryClient.invalidateQueries({
        queryKey: ["recruiter-assessment-template-attempts"],
      });
      queryClient.invalidateQueries({
        queryKey: ["recruiter-assessment-templates"],
      });
      gooeyToast.success(
        variables.payload.publish ? "Score Published" : "Score Hidden",
        {
          description:
            response.message ||
            (variables.payload.publish
              ? "Candidate score is now visible."
              : "Candidate score is now hidden."),
        },
      );
    },
    onError: (error: unknown) => {
      gooeyToast.error("Score Update Failed", {
        description: getApiErrorMessage(
          error,
          "Could not update score visibility.",
        ),
      });
    },
  });
};

export const usePublishTemplateScores = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      templateId,
      payload,
    }: {
      templateId: string;
      payload: PublishAttemptScorePayload;
    }) => publishTemplateScores(templateId, payload),
    onSuccess: (response, variables) => {
      queryClient.invalidateQueries({
        queryKey: ["recruiter-assessment-templates"],
      });
      queryClient.invalidateQueries({
        queryKey: ["recruiter-assessment-template-attempts"],
      });
      queryClient.invalidateQueries({
        queryKey: ["recruiter-assessment-attempt"],
      });
      queryClient.invalidateQueries({
        queryKey: ["recruiter-job-attempts"],
      });
      const updatedCount = response.data?.updatedCount ?? 0;
      gooeyToast.success(
        variables.payload.publish ? "Marks Published" : "Marks Hidden",
        {
          description:
            response.message ||
            (variables.payload.publish
              ? `Published marks for ${updatedCount} completed attempt${updatedCount === 1 ? "" : "s"}.`
              : `Hidden marks for ${updatedCount} attempt${updatedCount === 1 ? "" : "s"}.`),
        },
      );
    },
    onError: (error: unknown) => {
      gooeyToast.error("Bulk Score Update Failed", {
        description: getApiErrorMessage(
          error,
          "Could not update score visibility for this assessment.",
        ),
      });
    },
  });
};

export const useCandidateAttemptResult = (
  attemptId?: string | null,
  enabled = true,
) => {
  return useQuery({
    queryKey: ["candidate-assessment-attempt-result", attemptId],
    queryFn: () => getCandidateAttemptResult(attemptId!),
    enabled: Boolean(attemptId) && enabled,
    retry: false,
  });
};

export const useAiQuizLimits = (enabled = true) => {
  return useQuery({
    queryKey: ["assessment-ai-limits"],
    queryFn: () => getAiQuizLimits(),
    enabled,
    staleTime: 60_000,
    retry: false,
  });
};

export const useGenerateAiAssessmentQuestions = () => {
  return useMutation({
    mutationFn: (payload: AiGenerateQuestionsPayload) =>
      generateAiAssessmentQuestions(payload),
    onSuccess: (response) => {
      const count = response.data?.questions?.length ?? 0;
      gooeyToast.success("Questions Generated", {
        description: `Generated ${count} question${count === 1 ? "" : "s"} — review and edit before saving.`,
      });
    },
    onError: (error: unknown) => {
      gooeyToast.error("AI Generation Failed", {
        description: getApiErrorMessage(
          error,
          "Could not generate AI assessment questions. Please try again.",
        ),
      });
    },
  });
};
