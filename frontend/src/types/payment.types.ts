import type { SubscriptionTier } from "./auth.types";

export type PaymentGateway = "BKASH" | "SSLCOMMERZ" | "STRIPE";

export type PaymentStatus = "PENDING" | "SUCCESS" | "FAILED" | "REFUNDED";

export type CheckoutPlatform = "web" | "mobile";

export type CheckoutPlan = "CANDIDATE_PREMIUM";

export type SubscriptionStatus =
  | "ACTIVE"
  | "PAST_DUE"
  | "CANCELLED"
  | "EXPIRED";

export interface CreateBkashCheckoutPayload {
  plan: CheckoutPlan;
  platform?: CheckoutPlatform;
}

export interface CreateBkashCheckoutResponse {
  paymentID: string;
  bkashURL: string;
  transactionId: string;
}

export interface PaymentTransaction {
  id: string;
  amount: number;
  currency: string;
  companyId: string | null;
  candidateId: string | null;
  gateway: PaymentGateway;
  gatewayTransactionId: string;
  status: PaymentStatus;
  description: string;
  createdAt: string;
  invoiceNumber: string;
  payerAccount: string | null;
}

export interface SubscriptionRecord {
  id: string;
  tier: SubscriptionTier;
  status: SubscriptionStatus;
  companyId: string | null;
  candidateId: string | null;
  gateway: PaymentGateway;
  gatewaySubscriptionId: string;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  cancelAtPeriodEnd: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentTransactionsData {
  transactions: PaymentTransaction[];
  subscription: SubscriptionRecord | null;
}

export interface PaymentTransactionsFilter {
  page?: number;
  limit?: number;
  status?: PaymentStatus;
  gateway?: PaymentGateway;
  candidateId?: string;
  companyId?: string;
}

export function parseTransactionPlanLabel(description: string): string {
  const firstSegment = description.split("|")[0]?.trim();
  return firstSegment || "Candidate Premium — Monthly";
}
