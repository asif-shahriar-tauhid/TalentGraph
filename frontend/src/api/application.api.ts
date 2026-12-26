import apiClient, { attemptTokenRefresh, getBaseUrl } from "@/lib/apiClient";
import { getClientAuthToken } from "@/lib/authUtils";
import type {
  ApiResponse,
  ApplicationPercentilesResponse,
  CandidateApplicationDetail,
  CandidateApplicationFilter,
  CandidateApplicationItem,
  CandidateComparisonResponse,
  CompareCandidatesPayload,
  RecruiterApplicantFilter,
  RecruiterApplicationDetail,
  RecruiterDashboardSummaryResponse,
  RecruiterJobApplicantsResponse,
  RecruiterPipelineStatus,
} from "@/types";
import { buildQueryParams } from "./queryUtils";

export type ApplicationCvRole = "recruiter" | "candidate";

export interface ApplicationCvBlobResult {
  blob: Blob;
  filename: string;
  contentType: string;
}

export interface DownloadJobApplicantCvsZipOptions {
  status?: string;
  fallbackFileName?: string;
}

export interface JobApplicantCvsZipResult {
  fileName: string;
  includedCount: number;
  skippedCount: number;
}

function extractFilenameFromContentDisposition(
  header: string | null,
  contentType: string,
  fallbackFilename?: string,
): string {
  const defaultFilename =
    fallbackFilename?.trim() ||
    (contentType.includes("wordprocessingml") || contentType.includes("msword")
      ? "candidate-cv.docx"
      : "candidate-cv.pdf");

  if (!header) return defaultFilename;

  const utf8Match = header.match(/filename\*\s*=\s*(?:UTF-8''|utf-8'')([^;]+)/i);
  let rawName = "";

  if (utf8Match?.[1]) {
    const candidate = utf8Match[1].trim().replace(/^["']|["']$/g, "");
    try {
      rawName = decodeURIComponent(candidate);
    } catch {
      rawName = candidate;
    }
  } else {
    const quotedMatch = header.match(/filename\s*=\s*"([^"]+)"/i);
    const plainMatch = header.match(/filename\s*=\s*([^;]+)/i);
    rawName = (quotedMatch?.[1] ?? plainMatch?.[1] ?? "")
      .trim()
      .replace(/^["']|["']$/g, "");
  }

  const sanitized = rawName.replace(/[/\\]/g, "").trim();
  return sanitized || defaultFilename;
}

export const fetchApplicationCvBlob = async (
  role: ApplicationCvRole,
  applicationId: string,
  download = false,
): Promise<ApplicationCvBlobResult> => {
  const baseUrl = getBaseUrl();
  const encodedId = encodeURIComponent(applicationId);
  const path =
    role === "recruiter"
      ? `/recruiter/applications/${encodedId}/cv`
      : `/candidate/applications/${encodedId}/cv`;
  const url = `${baseUrl}${path}${download ? "?download=1" : ""}`;

  const doFetch = async (tokenOverride?: string | null) => {
    const headers = new Headers();
    const token = tokenOverride ?? getClientAuthToken();
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }
    return fetch(url, {
      method: "GET",
      credentials: "include",
      headers,
    });
  };

  let response = await doFetch();

  if (response.status === 401 && typeof window !== "undefined") {
    const newAccessToken = await attemptTokenRefresh();
    if (newAccessToken) {
      response = await doFetch(newAccessToken);
    }
  }

  if (!response.ok) {
    let message = "";
    try {
      const parsed = (await response.json()) as { message?: string };
      if (parsed?.message) message = parsed.message;
    } catch {
      // Ignore non-JSON error responses
    }
    throw new Error(message || `Failed to load CV (HTTP ${response.status})`);
  }

  const contentType =
    response.headers.get("content-type") || "application/pdf";
  const filename = extractFilenameFromContentDisposition(
    response.headers.get("content-disposition"),
    contentType,
  );
  const blob = await response.blob();

  return { blob, filename, contentType };
};

export const openApplicationCv = async (
  role: ApplicationCvRole,
  applicationId: string,
): Promise<void> => {
  const previewWindow =
    typeof window !== "undefined" ? window.open("", "_blank") : null;

  try {
    const { blob } = await fetchApplicationCvBlob(role, applicationId, false);
    const objectUrl = URL.createObjectURL(blob);

    if (previewWindow) {
      previewWindow.opener = null;
      previewWindow.location.href = objectUrl;
    } else {
      const fallbackWindow = window.open(
        objectUrl,
        "_blank",
        "noopener,noreferrer",
      );
      if (!fallbackWindow) {
        URL.revokeObjectURL(objectUrl);
        throw new Error(
          "Popup blocked by your browser. Please allow popups or use Download CV.",
        );
      }
    }

    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
  } catch (error) {
    if (previewWindow && !previewWindow.closed) {
      previewWindow.close();
    }
    throw error;
  }
};

export const downloadApplicationCv = async (
  role: ApplicationCvRole,
  applicationId: string,
): Promise<void> => {
  const { blob, filename } = await fetchApplicationCvBlob(
    role,
    applicationId,
    true,
  );
  const objectUrl = URL.createObjectURL(blob);

  try {
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = filename;
    anchor.rel = "noopener noreferrer";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1_000);
  }
};

function parseCountHeader(header: string | null): number {
  if (!header) return 0;
  const parsed = Number.parseInt(header, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

export const downloadJobApplicantCvsZip = async (
  jobId: string,
  options?: DownloadJobApplicantCvsZipOptions,
): Promise<JobApplicantCvsZipResult> => {
  const baseUrl = getBaseUrl();
  const encodedId = encodeURIComponent(jobId);
  const query = new URLSearchParams();
  if (options?.status?.trim()) {
    query.set("status", options.status.trim());
  }
  const querySuffix = query.toString() ? `?${query.toString()}` : "";
  const url = `${baseUrl}/recruiter/jobs/${encodedId}/cvs/zip${querySuffix}`;

  const doFetch = async (tokenOverride?: string | null) => {
    const headers = new Headers();
    const token = tokenOverride ?? getClientAuthToken();
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }
    return fetch(url, {
      method: "GET",
      credentials: "include",
      headers,
    });
  };

  let response = await doFetch();

  if (response.status === 401 && typeof window !== "undefined") {
    const newAccessToken = await attemptTokenRefresh();
    if (newAccessToken) {
      response = await doFetch(newAccessToken);
    }
  }

  if (!response.ok) {
    let message = "";
    try {
      const parsed = (await response.json()) as { message?: string };
      if (parsed?.message) message = parsed.message;
    } catch {
      // Ignore non-JSON error responses
    }
    throw new Error(
      message || `Failed to download applicant CVs (HTTP ${response.status})`,
    );
  }

  const contentType =
    response.headers.get("content-type") || "application/zip";
  const fileName = extractFilenameFromContentDisposition(
    response.headers.get("content-disposition"),
    contentType,
    options?.fallbackFileName || "applicant-cvs.zip",
  );
  const includedCount = parseCountHeader(
    response.headers.get("x-cv-included-count"),
  );
  const skippedCount = parseCountHeader(
    response.headers.get("x-cv-skipped-count"),
  );
  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);

  try {
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = fileName;
    anchor.rel = "noopener noreferrer";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1_000);
  }

  return { fileName, includedCount, skippedCount };
};

export const applyToJob = async (payload: {
  jobId: string;
  cvFile?: File | null;
}): Promise<ApiResponse<CandidateApplicationItem>> => {
  const formData = new FormData();
  formData.append("jobId", payload.jobId);
  if (payload.cvFile) {
    formData.append("cv", payload.cvFile);
  }
  return apiClient("/applications", {
    method: "POST",
    body: formData,
  });
};

export const getCandidateApplications = async (
  filters?: CandidateApplicationFilter,
): Promise<ApiResponse<CandidateApplicationItem[]>> => {
  return apiClient("/candidate/applications", {
    method: "GET",
    query: buildQueryParams(filters),
  });
};

export const getCandidateApplicationById = async (
  applicationId: string,
): Promise<ApiResponse<CandidateApplicationDetail>> => {
  return apiClient(`/candidate/applications/${encodeURIComponent(applicationId)}`, {
    method: "GET",
  });
};

export const getApplicationPercentiles = async (
  applicationId: string,
): Promise<ApiResponse<ApplicationPercentilesResponse>> => {
  return apiClient(`/applications/${encodeURIComponent(applicationId)}/percentiles`, {
    method: "GET",
  });
};

export const getJobApplicantsForRecruiter = async (
  jobId: string,
  filters?: RecruiterApplicantFilter,
): Promise<ApiResponse<RecruiterJobApplicantsResponse>> => {
  return apiClient(`/recruiter/jobs/${encodeURIComponent(jobId)}/applicants`, {
    method: "GET",
    query: buildQueryParams(filters),
  });
};

export const getRecruiterApplicationById = async (
  applicationId: string,
): Promise<ApiResponse<RecruiterApplicationDetail>> => {
  return apiClient(`/recruiter/applications/${encodeURIComponent(applicationId)}`, {
    method: "GET",
  });
};

export const updateApplicationStatus = async (
  applicationId: string,
  status: RecruiterPipelineStatus,
): Promise<ApiResponse<CandidateApplicationItem>> => {
  return apiClient(
    `/recruiter/applications/${encodeURIComponent(applicationId)}/status`,
    {
      method: "PATCH",
      body: { status },
    },
  );
};

export const compareJobCandidates = async (
  jobId: string,
  payload: CompareCandidatesPayload,
): Promise<ApiResponse<CandidateComparisonResponse>> => {
  return apiClient(`/recruiter/jobs/${encodeURIComponent(jobId)}/compare`, {
    method: "POST",
    body: payload,
  });
};

export const getRecruiterDashboard = async (): Promise<
  ApiResponse<RecruiterDashboardSummaryResponse>
> => {
  return apiClient("/recruiter/dashboard", {
    method: "GET",
  });
};
