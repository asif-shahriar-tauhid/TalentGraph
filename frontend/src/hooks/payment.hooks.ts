import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";
import {
  adminGetPaymentSummary,
  adminListPaymentTransactions,
  adminReconcilePayment,
  adminRefundPayment,
  getMyPayments,
  getPaymentEntitlements,
  getPaymentInvoice,
  getPaymentPlans,
  getPaymentStatus,
  initiatePayment,
} from "@/api/payment.api";
import { gooeyToast } from "@/components/ui/goey-toaster";
import type { PaymentListFilter, PaymentPlanCode } from "@/types";
import { getApiErrorMessage } from "./hookUtils";

const MAX_PENDING_POLLS = 8;

export const usePaymentPlans = (enabled = true) => {
  return useQuery({
    queryKey: ["payment-plans"],
    queryFn: () => getPaymentPlans(),
    enabled,
    staleTime: 5 * 60_000,
  });
};

export const usePaymentEntitlements = (enabled = true) => {
  return useQuery({
    queryKey: ["payment-entitlements"],
    queryFn: () => getPaymentEntitlements(),
    enabled,
  });
};

export const useMyPayments = (filters?: PaymentListFilter, enabled = true) => {
  return useQuery({
    queryKey: ["my-payments", filters ?? {}],
    queryFn: () => getMyPayments(filters),
    enabled,
  });
};

export const usePaymentStatus = (
  paymentId: string | null,
  options?: { pollWhilePending?: boolean; enabled?: boolean },
) => {
  const pollCountRef = useRef(0);
  const pollWhilePending = options?.pollWhilePending ?? false;

  return useQuery({
    queryKey: ["payment-status", paymentId],
    queryFn: () => getPaymentStatus(paymentId!),
    enabled: Boolean(paymentId) && (options?.enabled ?? true),
    refetchInterval: (query) => {
      if (!pollWhilePending) return false;
      const status = query.state.data?.data?.status;
      if (status !== "PENDING") {
        pollCountRef.current = 0;
        return false;
      }
      if (pollCountRef.current >= MAX_PENDING_POLLS) return false;
      pollCountRef.current += 1;
      return 3000;
    },
  });
};

export const useInitiatePayment = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (planCode: PaymentPlanCode) =>
      initiatePayment({
        planCode,
        clientType: "WEB",
        returnOrigin:
          typeof window !== "undefined" ? window.location.origin : undefined,
      }),
    onSuccess: (response) => {
      const payment = response.data;
      if (payment?.checkoutUrl && typeof window !== "undefined") {
        window.location.assign(payment.checkoutUrl);
        return;
      }
      if (payment?.status === "COMPLETED") {
        queryClient.invalidateQueries({ queryKey: ["payment-entitlements"] });
        queryClient.invalidateQueries({ queryKey: ["my-payments"] });
        queryClient.invalidateQueries({ queryKey: ["candidate-profile"] });
        queryClient.invalidateQueries({ queryKey: ["company"] });
        queryClient.invalidateQueries({ queryKey: ["me"] });
        gooeyToast.success("Payment Already Confirmed", {
          description: "Your plan is active and entitlements are up to date.",
        });
        return;
      }
      gooeyToast.error("Checkout Unavailable", {
        description: "bKash did not return a checkout URL. Please try again.",
      });
    },
    onError: (error: unknown) => {
      gooeyToast.error("Payment Initiation Failed", {
        description: getApiErrorMessage(
          error,
          "Could not start bKash checkout. Please try again.",
        ),
      });
    },
  });
};

export const useOpenPaymentInvoice = () => {
  return useMutation({
    mutationFn: (paymentId: string) => getPaymentInvoice(paymentId),
    onSuccess: (response) => {
      const url = response.data?.invoiceUrl;
      if (!url) {
        gooeyToast.error("Invoice Unavailable", {
          description: "No invoice URL was returned for this transaction.",
        });
        return;
      }
      window.open(url, "_blank", "noopener,noreferrer");
    },
    onError: (error: unknown) => {
      gooeyToast.error("Invoice Failed", {
        description: getApiErrorMessage(
          error,
          "Could not retrieve PDF invoice receipt.",
        ),
      });
    },
  });
};

export const useAdminPaymentTransactions = (
  filters?: PaymentListFilter,
  enabled = true,
) => {
  return useQuery({
    queryKey: ["admin-payment-transactions", filters ?? {}],
    queryFn: () => adminListPaymentTransactions(filters),
    enabled,
  });
};

export const useAdminPaymentSummary = (enabled = true) => {
  return useQuery({
    queryKey: ["admin-payment-summary"],
    queryFn: () => adminGetPaymentSummary(),
    enabled,
  });
};

export const useAdminReconcilePayment = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      paymentId,
      justification,
    }: {
      paymentId: string;
      justification: string;
    }) => adminReconcilePayment(paymentId, justification),
    onSuccess: (response) => {
      queryClient.invalidateQueries({
        queryKey: ["admin-payment-transactions"],
      });
      queryClient.invalidateQueries({ queryKey: ["admin-payment-summary"] });
      gooeyToast.success("Transaction Reconciled", {
        description: `Authoritative status: ${response.data?.status ?? "Updated"}.`,
      });
    },
    onError: (error: unknown) => {
      gooeyToast.error("Reconciliation Failed", {
        description: getApiErrorMessage(
          error,
          "Could not reconcile transaction with bKash.",
        ),
      });
    },
  });
};

export const useAdminRefundPayment = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      paymentId,
      reason,
    }: {
      paymentId: string;
      reason: string;
    }) => adminRefundPayment(paymentId, reason),
    onSuccess: (response) => {
      queryClient.invalidateQueries({
        queryKey: ["admin-payment-transactions"],
      });
      queryClient.invalidateQueries({ queryKey: ["admin-payment-summary"] });
      gooeyToast.success("Refund Processed", {
        description: `Refund trxID: ${response.data?.refundTrxId ?? "Confirmed"}. Linked entitlement revoked.`,
      });
    },
    onError: (error: unknown) => {
      gooeyToast.error("Refund Failed", {
        description: getApiErrorMessage(
          error,
          "Could not issue full bKash refund.",
        ),
      });
    },
  });
};
