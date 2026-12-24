import { useMutation, useQuery } from "@tanstack/react-query";
import {
  createBkashCheckout,
  downloadTransactionReceiptPdf,
  getAdminTransactions,
  getMyTransactions,
} from "@/api/payment.api";
import { gooeyToast } from "@/components/ui/goey-toaster";
import type {
  CreateBkashCheckoutPayload,
  PaymentTransactionsFilter,
} from "@/types";
import { getApiErrorMessage } from "./hookUtils";

export const useCreateBkashCheckout = () => {
  return useMutation({
    mutationFn: (payload: CreateBkashCheckoutPayload) =>
      createBkashCheckout(payload),
    onError: (error: unknown) => {
      gooeyToast.error("Checkout Failed", {
        description: getApiErrorMessage(
          error,
          "Could not start bKash checkout. Please try again.",
        ),
      });
    },
  });
};

export const useMyTransactions = (
  filters?: PaymentTransactionsFilter,
  enabled = true,
) => {
  return useQuery({
    queryKey: ["my-transactions", filters ?? {}],
    queryFn: () => getMyTransactions(filters),
    enabled,
  });
};

export const useAdminTransactions = (
  filters?: PaymentTransactionsFilter,
  enabled = true,
) => {
  return useQuery({
    queryKey: ["admin-transactions", filters ?? {}],
    queryFn: () => getAdminTransactions(filters),
    enabled,
  });
};

export const useDownloadTransactionReceipt = () => {
  return useMutation({
    mutationFn: (transactionId: string) =>
      downloadTransactionReceiptPdf(transactionId),
    onError: (error: unknown) => {
      gooeyToast.error("Receipt Download Failed", {
        description: getApiErrorMessage(
          error,
          "Could not download receipt PDF.",
        ),
      });
    },
  });
};
