import apiClient, { attemptTokenRefresh, getBaseUrl } from "@/lib/apiClient";
import { getClientAuthToken } from "@/lib/authUtils";
import { fetchInvoicePdfBlob } from "@/lib/paymentInvoice";
import type {
  AdminPaymentSummary,
  AdminPaymentView,
  ApiResponse,
  InitiatePaymentPayload,
  PaymentEntitlements,
  PaymentInvoiceResult,
  PaymentListFilter,
  PaymentPlanDefinition,
  PaymentView,
} from "@/types";
import { buildQueryParams } from "./queryUtils";

export const getPaymentPlans = async (): Promise<
  ApiResponse<PaymentPlanDefinition[]>
> => {
  return apiClient("/payments/plans", {
    method: "GET",
  });
};

export const initiatePayment = async (
  payload: InitiatePaymentPayload,
): Promise<ApiResponse<PaymentView>> => {
  return apiClient("/payments/initiate", {
    method: "POST",
    body: {
      ...payload,
      clientType: "WEB",
    },
  });
};

export const getPaymentStatus = async (
  paymentId: string,
): Promise<ApiResponse<PaymentView>> => {
  return apiClient(`/payments/${encodeURIComponent(paymentId)}/status`, {
    method: "GET",
  });
};

export const getMyPayments = async (
  filters?: PaymentListFilter,
): Promise<ApiResponse<PaymentView[]>> => {
  return apiClient("/payments/my-payments", {
    method: "GET",
    query: buildQueryParams(filters),
  });
};

export const getPaymentEntitlements = async (): Promise<
  ApiResponse<PaymentEntitlements>
> => {
  return apiClient("/payments/entitlements", {
    method: "GET",
  });
};

export const getPaymentInvoice = async (
  paymentId: string,
): Promise<ApiResponse<PaymentInvoiceResult>> => {
  return apiClient(`/payments/${encodeURIComponent(paymentId)}/invoice`, {
    method: "GET",
  });
};

export const downloadPaymentInvoicePdf = async (
  paymentId: string,
): Promise<{ blob: Blob; filename: string }> => {
  return fetchInvoicePdfBlob({
    paymentId,
    baseUrl: getBaseUrl(),
    getToken: getClientAuthToken,
    refreshToken:
      typeof window !== "undefined" ? attemptTokenRefresh : undefined,
  });
};

export const adminListPaymentTransactions = async (
  filters?: PaymentListFilter,
): Promise<ApiResponse<AdminPaymentView[]>> => {
  return apiClient("/payments/admin/transactions", {
    method: "GET",
    query: buildQueryParams(filters),
  });
};

export const adminGetPaymentSummary = async (): Promise<
  ApiResponse<AdminPaymentSummary>
> => {
  return apiClient("/payments/admin/summary", {
    method: "GET",
  });
};

export const adminReconcilePayment = async (
  paymentId: string,
  justification: string,
): Promise<ApiResponse<PaymentView>> => {
  return apiClient(
    `/payments/admin/transactions/${encodeURIComponent(paymentId)}/reconcile`,
    {
      method: "POST",
      body: { justification },
    },
  );
};

export const adminRefundPayment = async (
  paymentId: string,
  reason: string,
): Promise<ApiResponse<PaymentView>> => {
  return apiClient(
    `/payments/admin/transactions/${encodeURIComponent(paymentId)}/refund`,
    {
      method: "POST",
      body: { reason },
    },
  );
};
