import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createAssessmentTemplate,
  deleteAssessmentTemplate,
  getAssessmentTemplateById,
  listAssessmentTemplates,
  updateAssessmentTemplate,
} from "@/api/assessment.api";
import { gooeyToast } from "@/components/ui/goey-toaster";
import type {
  CreateAssessmentTemplatePayload,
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
