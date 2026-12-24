import apiClient, { attemptTokenRefresh, getBaseUrl } from "@/lib/apiClient";
import { decodeJwtPayload, getClientAuthToken } from "@/lib/authUtils";
import { extractFilenameFromDisposition } from "@/lib/cvBuilder";
import type {
  ApiResponse,
  CvBootstrapData,
  CvExportFormat,
  CvExportRequestInput,
  CvGenerateRequestInput,
  CvGenerateResponseData,
  CvSaveToProfileInput,
  CvSaveToProfileResponseData,
} from "@/types";

const TOKEN_REFRESH_BUFFER_SECONDS = 30;

interface HttpStatusError extends Error {
  status: number;
  statusCode: number;
  data?: unknown;
}

async function ensureFreshAuthToken(): Promise<string | null> {
  if (typeof window === "undefined") return null;
  const token = getClientAuthToken();
  if (!token) return null;

  const exp = decodeJwtPayload(token)?.exp;
  const nowSeconds = Math.floor(Date.now() / 1000);
  if (
    typeof exp === "number" &&
    exp <= nowSeconds + TOKEN_REFRESH_BUFFER_SECONDS
  ) {
    return (await attemptTokenRefresh()) ?? getClientAuthToken();
  }

  return token;
}

function buildFallbackExportFilename(
  rawName: string | undefined,
  format: CvExportFormat,
): string {
  const defaultName = `talentgraph-cv.${format}`;
  const trimmed = rawName?.trim();
  if (!trimmed) return defaultName;

  const normalized = trimmed.toLowerCase().endsWith(`.${format}`)
    ? trimmed
    : `${trimmed}.${format}`;
  return normalized;
}

function createHttpStatusError(
  message: string,
  status: number,
  data?: unknown,
): HttpStatusError {
  const error = new Error(message) as HttpStatusError;
  error.status = status;
  error.statusCode = status;
  if (data !== undefined) {
    error.data = data;
  }
  return error;
}

export const getCvBuilderBootstrap = async (): Promise<
  ApiResponse<CvBootstrapData>
> => {
  return apiClient("/candidate/cv-builder/bootstrap", {
    method: "GET",
  });
};

export const generateCvDraft = async (
  payload: CvGenerateRequestInput,
): Promise<ApiResponse<CvGenerateResponseData>> => {
  await ensureFreshAuthToken();
  return apiClient("/candidate/cv-builder/generate", {
    method: "POST",
    body: payload,
  });
};

export const saveGeneratedCvToProfile = async (
  payload: CvSaveToProfileInput,
): Promise<ApiResponse<CvSaveToProfileResponseData>> => {
  await ensureFreshAuthToken();
  return apiClient("/candidate/cv-builder/save-to-profile", {
    method: "POST",
    body: payload,
  });
};

export const exportCvFile = async (
  payload: CvExportRequestInput,
  format: CvExportFormat,
): Promise<{ blob: Blob; fileName: string }> => {
  const token = await ensureFreshAuthToken();
  const url = `${getBaseUrl()}/candidate/cv-builder/export/${format}`;
  const body = JSON.stringify(payload);

  const sendRequest = (bearerToken: string | null) => {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (bearerToken) {
      headers.Authorization = `Bearer ${bearerToken}`;
    }

    return fetch(url, {
      method: "POST",
      credentials: "include",
      headers,
      body,
    });
  };

  let response = await sendRequest(token);

  if (response.status === 401 && typeof window !== "undefined") {
    const refreshedToken = await attemptTokenRefresh();
    if (refreshedToken) {
      response = await sendRequest(refreshedToken);
    }
  }

  if (!response.ok) {
    let message = `Failed to export CV as ${format.toUpperCase()}.`;
    let errorData: unknown;

    try {
      const rawText = await response.text();
      if (rawText) {
        const parsed = JSON.parse(rawText) as { message?: unknown };
        errorData = parsed;
        if (typeof parsed?.message === "string" && parsed.message.trim()) {
          message = parsed.message.trim();
        }
      }
    } catch {
      // Keep default error message when response body is not JSON.
    }

    throw createHttpStatusError(message, response.status, errorData);
  }

  const blob = await response.blob();
  const fallbackName = buildFallbackExportFilename(payload.fileName, format);
  const fileName = extractFilenameFromDisposition(
    response.headers.get("content-disposition"),
    fallbackName,
  );

  return { blob, fileName };
};
