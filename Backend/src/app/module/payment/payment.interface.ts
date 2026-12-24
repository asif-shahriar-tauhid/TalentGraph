export const CANDIDATE_PREMIUM_PLAN = "CANDIDATE_PREMIUM" as const;
export const CANDIDATE_PREMIUM_PRICE_BDT = 299;
export const CANDIDATE_PREMIUM_CURRENCY = "BDT" as const;
export const CANDIDATE_PREMIUM_DURATION_DAYS = 30;
export const CANDIDATE_PREMIUM_LABEL = "Candidate Premium — Monthly";

export const BKASH_PAYMENT_CONTEXT_PREFIX = "bkash-payment:";
export const BKASH_PAYMENT_CONTEXT_TTL_SECONDS = 60 * 60;

export type TCheckoutPlatform = "web" | "mobile";

export interface ICreateBkashPaymentPayload {
  plan: typeof CANDIDATE_PREMIUM_PLAN;
  platform: TCheckoutPlatform;
}

export interface IBkashPaymentContext {
  transactionId: string;
  userId: string;
  candidateId: string;
  platform: TCheckoutPlatform;
  merchantInvoiceNumber: string;
}

export interface IPaymentRequester {
  userId: string;
  email: string;
  name: string;
  role: string;
}

export interface IListTransactionsFilter {
  page?: string | number;
  limit?: string | number;
  status?: string;
  gateway?: string;
  candidateId?: string;
  companyId?: string;
}

export interface IParsedTransactionDescription {
  planLabel: string;
  invoiceNumber: string | null;
  payerAccount: string | null;
  periodStart: Date | null;
  periodEnd: Date | null;
}
