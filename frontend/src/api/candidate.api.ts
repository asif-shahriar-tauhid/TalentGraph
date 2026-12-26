import apiClient, { attemptTokenRefresh, getBaseUrl } from "@/lib/apiClient";
import { getClientAuthToken } from "@/lib/authUtils";
import type {
  ApiResponse,
  CandidateProfileResponse,
  CVParsedResponse,
  CVStatusResponse,
  CVUploadResponse,
  GitHubRepoItem,
  GitHubSyncResponse,
  GitHubSyncStatusResponse,
  SelectRepositoriesPayload,
  UpdateCandidateProfilePayload,
} from "@/types";

export const getCandidateProfile = async (): Promise<
  ApiResponse<CandidateProfileResponse>
> => {
  return apiClient("/candidate/profile", {
    method: "GET",
  });
};

export const updateCandidateProfile = async (
  payload: UpdateCandidateProfilePayload,
): Promise<ApiResponse<CandidateProfileResponse>> => {
  return apiClient("/candidate/profile", {
    method: "PATCH",
    body: payload,
  });
};

export const uploadCandidateCV = async (
  file: File,
): Promise<ApiResponse<CVUploadResponse>> => {
  const formData = new FormData();
  formData.append("cv", file);
  return apiClient("/candidate/cv/upload", {
    method: "POST",
    body: formData,
  });
};

export const getCandidateCVStatus = async (): Promise<
  ApiResponse<CVStatusResponse>
> => {
  return apiClient("/candidate/cv/status", {
    method: "GET",
  });
};

export const getCandidateParsedCV = async (): Promise<
  ApiResponse<CVParsedResponse>
> => {
  return apiClient("/candidate/cv/parsed", {
    method: "GET",
  });
};

export interface ProfileCvBlobResult {
  blob: Blob;
  filename: string;
  contentType: string;
}

function extractCvFilenameFromDisposition(
  header: string | null,
  contentType: string,
): string {
  const defaultFilename =
    contentType.includes("wordprocessingml") || contentType.includes("msword")
      ? "candidate-cv.docx"
      : "candidate-cv.pdf";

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

function triggerBlobDownload(blob: Blob, filename: string): void {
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
}

export const fetchCandidateProfileCvBlob = async (
  download = false,
): Promise<ProfileCvBlobResult> => {
  const url = `${getBaseUrl()}/candidate/cv/file${download ? "?download=1" : ""}`;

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
  const filename = extractCvFilenameFromDisposition(
    response.headers.get("content-disposition"),
    contentType,
  );
  const blob = await response.blob();

  return { blob, filename, contentType };
};

export const openCandidateProfileCv = async (): Promise<"opened" | "downloaded"> => {
  const previewWindow =
    typeof window !== "undefined" ? window.open("", "_blank") : null;

  try {
    const { blob, filename, contentType } = await fetchCandidateProfileCvBlob(false);
    const isWordDocument =
      contentType.includes("wordprocessingml") ||
      contentType.includes("msword") ||
      /\.docx?$/i.test(filename);

    if (isWordDocument) {
      if (previewWindow && !previewWindow.closed) {
        previewWindow.close();
      }
      triggerBlobDownload(blob, filename);
      return "downloaded";
    }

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
          "Popup blocked by your browser. Please allow popups or use Download.",
        );
      }
    }

    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
    return "opened";
  } catch (error) {
    if (previewWindow && !previewWindow.closed) {
      previewWindow.close();
    }
    throw error;
  }
};

export const downloadCandidateProfileCv = async (): Promise<string> => {
  const { blob, filename } = await fetchCandidateProfileCvBlob(true);
  triggerBlobDownload(blob, filename);
  return filename;
};

export const getGithubPublicRepos = async (): Promise<
  ApiResponse<GitHubRepoItem[]>
> => {
  return apiClient("/candidate/github/repos", {
    method: "GET",
  });
};

export const selectGithubRepositories = async (
  payload: SelectRepositoriesPayload,
): Promise<ApiResponse<GitHubRepoItem[]>> => {
  return apiClient("/candidate/github/repos/select", {
    method: "POST",
    body: payload,
  });
};

export const syncGithubRepositories = async (): Promise<
  ApiResponse<GitHubSyncResponse>
> => {
  return apiClient("/candidate/github/sync", {
    method: "POST",
  });
};

export const getGithubSyncStatus = async (): Promise<
  ApiResponse<GitHubSyncStatusResponse>
> => {
  return apiClient("/candidate/github/sync/status", {
    method: "GET",
  });
};
