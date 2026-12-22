import type { SubscriptionTier } from "./auth.types";

export type PaymentPlanCode =
  | "CANDIDATE_PREMIUM"
  | "RECRUITER_STARTER"
  | "RECRUITER_GROWTH"
  | "RECRUITER_PAY_PER_JOB";

export type PaymentStatus =
  | "UNPAID"
  | "PENDING"
  | "COMPLETED"
  | "FAILED"
  | "CANCELLED"
  | "REFUNDED";

export type PaymentGateway = "BKASH" | "STRIPE" | "SSLCOMMERZ";

export type PaymentClientType = "WEB" | "MOBILE";

export interface PaymentPlanDefinition {
  planCode: PaymentPlanCode;
  name: string;
  description: string;
  targetTier: SubscriptionTier;
  ownerRole: "CANDIDATE" | "RECRUITER";
  amountBdt: number;
  currency: "BDT";
  durationDays: number;
  isOneTimeCredit: boolean;
  jobSlotCredits: number;
  softActiveJobLimit: number | null;
  monthlySyncLimit: number | null;
  allowedClients: PaymentClientType[];
}

export interface PaymentView {
  paymentId: string;
  planCode: PaymentPlanCode | string;
  targetTier: SubscriptionTier;
  amount: string;
  currency: string;
  gateway: PaymentGateway | string;
  status: PaymentStatus;
  merchantInvoiceNumber: string;
  gatewayPaymentId: string | null;
  gatewayTransactionId: string | null;
  checkoutUrl: string | null;
  clientType: PaymentClientType;
  returnOrigin: string | null;
  invoiceUrl: string | null;
  refundTrxId: string | null;
  refundAmount: string | null;
  refundReason: string | null;
  refundedAt: string | null;
  expiresAt: string | null;
  initiatedAt: string | null;
  completedAt: string | null;
  failedAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
  candidateId: string | null;
  companyId: string | null;
  subscriptionId: string | null;
}

export interface AdminPaymentView extends PaymentView {
  candidate: {
    id: string;
    name: string;
    user: { name: string; email: string };
  } | null;
  company: {
    id: string;
    name: string;
  } | null;
}

export interface SubscriptionSummary {
  id: string;
  tier: SubscriptionTier;
  status: "ACTIVE" | "CANCELED" | "PAST_DUE" | "INCOMPLETE";
  companyId: string | null;
  candidateId: string | null;
  gateway: PaymentGateway | string;
  gatewaySubscriptionId: string | null;
  jobSlotCreditsRemaining: number;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  cancelAtPeriodEnd: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CandidateEntitlements {
  ownerType: "CANDIDATE";
  tier: SubscriptionTier;
  activeSubscription: SubscriptionSummary | null;
  payPerJobCreditsRemaining: number;
  syncQuota: {
    total: number;
    used: number;
    remaining: number;
    resetAt: string | null;
  };
}

export interface CompanyEntitlements {
  ownerType: "COMPANY";
  tier: SubscriptionTier;
  activeSubscription: SubscriptionSummary | null;
  payPerJobCreditsRemaining: number;
  jobSlots: {
    activeJobsCount: number;
    softLimit: number | null;
    payPerJobCreditsRemaining: number;
    isSoftLimitOnly: boolean;
  };
}

export type PaymentEntitlements = CandidateEntitlements | CompanyEntitlements;

export interface PaymentInvoiceResult {
  paymentId: string;
  invoiceUrl: string;
  invoicePublicId: string | null;
}

export interface AdminPaymentSummary {
  currency: string;
  monthlyVerifiedRevenue: string;
  activePaidSubscriptions: number;
  completedTransactions: number;
  exceptions: number;
  periodStartUtc: string;
}

export interface PaymentListFilter {
  page?: number;
  limit?: number;
  status?: PaymentStatus;
  gateway?: PaymentGateway;
  planCode?: PaymentPlanCode;
  search?: string;
  sortBy?: "createdAt" | "amount" | "status" | "completedAt";
  sortOrder?: "asc" | "desc";
}

export interface InitiatePaymentPayload {
  planCode: PaymentPlanCode;
  clientType?: "WEB";
  returnOrigin?: string;
}
