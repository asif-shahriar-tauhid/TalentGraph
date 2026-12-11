import apiClient from "@/lib/apiClient";
import type {
  ApiResponse,
  CompanyProfile,
  CreateCompanyPayload,
  SubmitVerificationPayload,
  UpdateCompanyPayload,
} from "@/types";

export const createCompany = async (
  payload: CreateCompanyPayload,
): Promise<ApiResponse<CompanyProfile>> => {
  return apiClient("/recruiter/company", {
    method: "POST",
    body: payload,
  });
};

export const getMyCompany = async (): Promise<ApiResponse<CompanyProfile>> => {
  return apiClient("/recruiter/company", {
    method: "GET",
  });
};

export const updateMyCompany = async (
  payload: UpdateCompanyPayload,
): Promise<ApiResponse<CompanyProfile>> => {
  return apiClient("/recruiter/company", {
    method: "PATCH",
    body: payload,
  });
};

export const uploadCompanyLogo = async (
  file: File,
): Promise<ApiResponse<CompanyProfile>> => {
  const formData = new FormData();
  formData.append("logo", file);
  return apiClient("/recruiter/company/logo", {
    method: "POST",
    body: formData,
  });
};

export const submitCompanyVerification = async (
  payload: SubmitVerificationPayload,
): Promise<ApiResponse<CompanyProfile>> => {
  const formData = new FormData();
  if (payload.files) {
    for (const file of payload.files) {
      formData.append("documents", file);
    }
  }
  if (payload.documentLabels && payload.documentLabels.length > 0) {
    formData.append("documentLabels", JSON.stringify(payload.documentLabels));
  }
  if (payload.documents && payload.documents.length > 0) {
    formData.append("documents", JSON.stringify(payload.documents));
  }
  if (payload.officialEmail) {
    formData.append("officialEmail", payload.officialEmail);
  }
  if (payload.registrationReference) {
    formData.append("registrationReference", payload.registrationReference);
  }
  if (payload.affiliationRole) {
    formData.append("affiliationRole", payload.affiliationRole);
  }
  if (payload.notes) {
    formData.append("notes", payload.notes);
  }

  return apiClient("/recruiter/company/verification", {
    method: "POST",
    body: formData,
  });
};
