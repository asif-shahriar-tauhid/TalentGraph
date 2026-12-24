import apiClient, { attemptTokenRefresh, getBaseUrl } from "@/lib/apiClient";
import { getClientAuthToken } from "@/lib/authUtils";
import type {
  ApiResponse,
  CreateBkashCheckoutPayload,
  CreateBkashCheckoutResponse,
  PaymentTransactionsData,
  PaymentTransactionsFilter,
} from "@/types";
import { buildQueryParams } from "./queryUtils";

export interface PaymentReceiptBlobResult {
  blob: Blob;
  filename: string;
  contentType: string;
}

function extractReceiptFilename(
  header: string | null,
  transactionId: string,
): string {
  const sanitizedFallbackId = transactionId.replace(/[^a-zA-Z0-9_-]/g, "");
  const defaultFilename = `TalentGraph-Receipt-${sanitizedFallbackId || "payment"}.pdf`;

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

export const createBkashCheckout = async (
  payload: CreateBkashCheckoutPayload = {
    plan: "CANDIDATE_PREMIUM",
    platform: "web",
  },
): Promise<ApiResponse<CreateBkashCheckoutResponse>> => {
  return apiClient("/payments/bkash/create", {
    method: "POST",
    body: {
      plan: payload.plan,
      platform: payload.platform ?? "web",
    },
  });
};

export const getMyTransactions = async (
  filters?: PaymentTransactionsFilter,
): Promise<ApiResponse<PaymentTransactionsData>> => {
  return apiClient("/payments/transactions", {
    method: "GET",
    query: buildQueryParams(filters),
  });
};

export const getAdminTransactions = async (
  filters?: PaymentTransactionsFilter,
): Promise<ApiResponse<PaymentTransactionsData>> => {
  return apiClient("/payments/transactions", {
    method: "GET",
    query: buildQueryParams(filters),
  });
};

export const fetchTransactionReceiptPdfBlob = async (
  transactionId: string,
): Promise<PaymentReceiptBlobResult> => {
  const baseUrl = getBaseUrl();
  const encodedId = encodeURIComponent(transactionId);
  const url = `${baseUrl}/payments/transactions/${encodedId}/receipt.pdf`;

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
      message || `Failed to download receipt (HTTP ${response.status})`,
    );
  }

  const contentType =
    response.headers.get("content-type") || "application/pdf";
  const filename = extractReceiptFilename(
    response.headers.get("content-disposition"),
    transactionId,
  );
  const blob = await response.blob();

  return { blob, filename, contentType };
};

export const downloadTransactionReceiptPdf = async (
  transactionId: string,
): Promise<void> => {
  const { blob, filename } = await fetchTransactionReceiptPdfBlob(transactionId);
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
