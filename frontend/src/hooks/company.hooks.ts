import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createCompany,
  getMyCompany,
  submitCompanyVerification,
  updateMyCompany,
  uploadCompanyLogo,
} from "@/api/company.api";
import { gooeyToast } from "@/components/ui/goey-toaster";
import type {
  CreateCompanyPayload,
  SubmitVerificationPayload,
  UpdateCompanyPayload,
} from "@/types";
import { getApiErrorMessage } from "./hookUtils";

export const useMyCompany = (enabled = true) => {
  return useQuery({
    queryKey: ["my-company"],
    queryFn: () => getMyCompany(),
    enabled,
    retry: false,
  });
};

export const useCreateCompany = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: CreateCompanyPayload) => createCompany(payload),
    onSuccess: (response) => {
      queryClient.invalidateQueries({ queryKey: ["my-company"] });
      queryClient.invalidateQueries({ queryKey: ["user"] });
      gooeyToast.success("Company Created", {
        description:
          response.message || "Your company profile has been created.",
      });
    },
    onError: (error: unknown) => {
      gooeyToast.error("Creation Failed", {
        description: getApiErrorMessage(
          error,
          "Could not create company profile.",
        ),
      });
    },
  });
};

export const useUpdateMyCompany = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: UpdateCompanyPayload) => updateMyCompany(payload),
    onSuccess: (response) => {
      queryClient.invalidateQueries({ queryKey: ["my-company"] });
      queryClient.invalidateQueries({ queryKey: ["user"] });
      gooeyToast.success("Company Updated", {
        description: response.message || "Company profile changes saved.",
      });
    },
    onError: (error: unknown) => {
      gooeyToast.error("Update Failed", {
        description: getApiErrorMessage(
          error,
          "Could not update company profile.",
        ),
      });
    },
  });
};

export const useUploadCompanyLogo = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (file: File) => uploadCompanyLogo(file),
    onSuccess: (response) => {
      queryClient.invalidateQueries({ queryKey: ["my-company"] });
      queryClient.invalidateQueries({ queryKey: ["user"] });
      gooeyToast.success("Logo Updated", {
        description: response.message || "Company logo uploaded successfully.",
      });
    },
    onError: (error: unknown) => {
      gooeyToast.error("Logo Upload Failed", {
        description: getApiErrorMessage(
          error,
          "Could not upload company logo.",
        ),
      });
    },
  });
};

export const useSubmitCompanyVerification = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: SubmitVerificationPayload) =>
      submitCompanyVerification(payload),
    onSuccess: (response) => {
      queryClient.invalidateQueries({ queryKey: ["my-company"] });
      queryClient.invalidateQueries({ queryKey: ["user"] });
      gooeyToast.success("Verification Submitted", {
        description:
          response.message || "Company verification sent for admin review.",
      });
    },
    onError: (error: unknown) => {
      gooeyToast.error("Verification Failed", {
        description: getApiErrorMessage(
          error,
          "Could not submit company verification.",
        ),
      });
    },
  });
};
