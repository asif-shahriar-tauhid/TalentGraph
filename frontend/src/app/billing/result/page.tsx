"use client";

import { useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Download,
  Loader2,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef } from "react";
import {
  useInitiatePayment,
  useOpenPaymentInvoice,
  usePaymentStatus,
} from "@/hooks";
import { useAuth } from "@/providers/authProvider";
import type { PaymentPlanCode } from "@/types";

const PLAN_LABELS: Record<string, string> = {
  CANDIDATE_PREMIUM: "Candidate Premium",
  RECRUITER_STARTER: "Recruiter Starter",
  RECRUITER_GROWTH: "Recruiter Growth",
  RECRUITER_PAY_PER_JOB: "Pay Per Job Campaign",
};

const VALID_PLAN_CODES = new Set<PaymentPlanCode>([
  "CANDIDATE_PREMIUM",
  "RECRUITER_STARTER",
  "RECRUITER_GROWTH",
  "RECRUITER_PAY_PER_JOB",
]);

function formatBdt(amount: string) {
  const num = Number(amount);
  if (!Number.isFinite(num)) return `৳${amount}`;
  return `৳${num.toLocaleString("en-BD", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function BillingResultContent() {
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { user, isLoading: authLoading } = useAuth();
  const invalidatedRef = useRef<string | null>(null);

  const paymentId = searchParams.get("paymentId")?.trim() || null;
  const planHint = searchParams.get("plan")?.trim() || "";

  const {
    data: statusRes,
    isLoading,
    isError,
    error,
    refetch,
  } = usePaymentStatus(paymentId, {
    pollWhilePending: true,
    enabled: Boolean(paymentId) && !authLoading,
  });

  const initiateMutation = useInitiatePayment();
  const invoiceMutation = useOpenPaymentInvoice();

  const payment = statusRes?.data;
  const errStatus = (error as { status?: number; statusCode?: number } | null);
  const httpStatus = errStatus?.status ?? errStatus?.statusCode;
  const isUnauthorized = httpStatus === 401;

  useEffect(() => {
    if (
      payment?.status === "COMPLETED" &&
      invalidatedRef.current !== payment.paymentId
    ) {
      invalidatedRef.current = payment.paymentId;
      queryClient.invalidateQueries({ queryKey: ["payment-entitlements"] });
      queryClient.invalidateQueries({ queryKey: ["my-payments"] });
      queryClient.invalidateQueries({ queryKey: ["candidate-profile"] });
      queryClient.invalidateQueries({ queryKey: ["company"] });
      queryClient.invalidateQueries({ queryKey: ["me"] });
    }
  }, [payment?.paymentId, payment?.status, queryClient]);

  const role = user?.role?.toUpperCase();
  const resolvedPlanCode = (payment?.planCode || planHint) as PaymentPlanCode;
  const backHref =
    role === "RECRUITER" ||
    role === "SUB_RECRUITER" ||
    resolvedPlanCode.startsWith("RECRUITER_")
      ? "/recruiter/billing"
      : "/candidate/subscription";

  const canRetry =
    Boolean(user) &&
    role !== "SUB_RECRUITER" &&
    VALID_PLAN_CODES.has(resolvedPlanCode);

  const currentUrl = `/billing/result${searchParams.toString() ? `?${searchParams.toString()}` : ""}`;

  if (!paymentId) {
    return (
      <main className="flex min-h-[calc(100svh-4rem)] min-w-0 items-center justify-center overflow-x-clip bg-[#F8FAFC] px-4 py-10 text-[#090D16] dark:bg-[#0B0C0E] dark:text-slate-100">
        <section className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm dark:border-white/10 dark:bg-[#121417]">
          <AlertCircle
            aria-hidden="true"
            className="mx-auto size-10 text-amber-600 dark:text-amber-400"
          />
          <h1 className="mt-4 text-xl font-bold">Missing Payment Reference</h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            No payment ID was provided in the callback URL. Return to your
            billing page to check your latest transactions.
          </p>
          <Link
            className="mt-6 inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-[#F97316] px-4 py-2 text-sm font-semibold text-[#090D16] transition-colors hover:bg-[#E85D04]"
            href={backHref}
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
            Back to Billing
          </Link>
        </section>
      </main>
    );
  }

  if (isLoading || authLoading) {
    return (
      <main className="flex min-h-[calc(100svh-4rem)] min-w-0 items-center justify-center overflow-x-clip bg-[#F8FAFC] px-4 py-10 text-[#090D16] dark:bg-[#0B0C0E] dark:text-slate-100">
        <section className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm dark:border-white/10 dark:bg-[#121417]">
          <Loader2
            aria-hidden="true"
            className="mx-auto size-10 animate-spin text-[#F97316]"
          />
          <h1 className="mt-4 text-xl font-bold">
            Verifying Payment with Server
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            Checking authoritative transaction state from bKash reconciliation…
          </p>
        </section>
      </main>
    );
  }

  if (isUnauthorized) {
    return (
      <main className="flex min-h-[calc(100svh-4rem)] min-w-0 items-center justify-center overflow-x-clip bg-[#F8FAFC] px-4 py-10 text-[#090D16] dark:bg-[#0B0C0E] dark:text-slate-100">
        <section className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm dark:border-white/10 dark:bg-[#121417]">
          <ShieldCheck
            aria-hidden="true"
            className="mx-auto size-10 text-amber-600 dark:text-amber-400"
          />
          <h1 className="mt-4 text-xl font-bold">Sign In to Verify Payment</h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            Your session expired while returning from bKash. Sign in to view the
            server-verified receipt for this transaction.
          </p>
          <Link
            className="mt-6 inline-flex min-h-10 items-center justify-center rounded-lg bg-[#F97316] px-5 py-2 text-sm font-semibold text-[#090D16] transition-colors hover:bg-[#E85D04]"
            href={`/login?redirect=${encodeURIComponent(currentUrl)}`}
          >
            Sign In to Continue
          </Link>
        </section>
      </main>
    );
  }

  if (isError || !payment) {
    return (
      <main className="flex min-h-[calc(100svh-4rem)] min-w-0 items-center justify-center overflow-x-clip bg-[#F8FAFC] px-4 py-10 text-[#090D16] dark:bg-[#0B0C0E] dark:text-slate-100">
        <section className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm dark:border-white/10 dark:bg-[#121417]">
          <XCircle
            aria-hidden="true"
            className="mx-auto size-10 text-rose-600 dark:text-rose-400"
          />
          <h1 className="mt-4 text-xl font-bold">Could Not Load Receipt</h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            We could not verify this payment reference right now. URL parameters
            alone never confirm payment.
          </p>
          <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
            <button
              className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-[#090D16] hover:bg-slate-100 dark:border-white/15 dark:bg-[#1A1E24] dark:text-white dark:hover:bg-[#232830]"
              onClick={() => void refetch()}
              type="button"
            >
              <RefreshCw aria-hidden="true" className="size-4" />
              Retry Check
            </button>
            <Link
              className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-[#F97316] px-4 py-2 text-sm font-semibold text-[#090D16] hover:bg-[#E85D04]"
              href={backHref}
            >
              <ArrowLeft aria-hidden="true" className="size-4" />
              Back to Billing
            </Link>
          </div>
        </section>
      </main>
    );
  }

  const isCompleted = payment.status === "COMPLETED";
  const isPending = payment.status === "PENDING" || payment.status === "UNPAID";
  const isRefunded = payment.status === "REFUNDED";
  const planName = PLAN_LABELS[payment.planCode] ?? payment.planCode;

  return (
    <main className="flex min-h-[calc(100svh-4rem)] min-w-0 items-center justify-center overflow-x-clip bg-[#F8FAFC] px-4 py-10 text-[#090D16] dark:bg-[#0B0C0E] dark:text-slate-100">
      <section className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-white/10 dark:bg-[#121417] sm:p-8">
        <div className="text-center">
          {isCompleted ? (
            <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
              <CheckCircle2 aria-hidden="true" className="size-8" />
            </span>
          ) : isPending ? (
            <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
              <Loader2 aria-hidden="true" className="size-8 animate-spin" />
            </span>
          ) : isRefunded ? (
            <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
              <AlertCircle aria-hidden="true" className="size-8" />
            </span>
          ) : (
            <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
              <XCircle aria-hidden="true" className="size-8" />
            </span>
          )}

          <h1 className="mt-4 text-2xl font-bold tracking-tight">
            {isCompleted
              ? "Payment Confirmed"
              : isPending
                ? "Payment Still Verifying"
                : isRefunded
                  ? "Payment Refunded"
                  : payment.status === "CANCELLED"
                    ? "Payment Cancelled"
                    : "Payment Failed"}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            {isCompleted
              ? `${planName} has been activated using server-verified bKash reconciliation.`
              : isPending
                ? "We are confirming the final transaction status with bKash. You can refresh below in a few seconds."
                : isRefunded
                  ? "This payment has been refunded and its linked entitlement was revoked."
                  : "No active entitlement was granted for this payment attempt."}
          </p>
        </div>

        <dl className="mt-6 space-y-3 rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 text-xs dark:border-white/10 dark:bg-[#0B0C0E]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <dt className="text-slate-600 dark:text-slate-400">Plan</dt>
            <dd className="font-semibold text-[#090D16] dark:text-white">
              {planName}
            </dd>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <dt className="text-slate-600 dark:text-slate-400">Amount</dt>
            <dd className="font-mono font-semibold text-[#090D16] dark:text-white">
              {formatBdt(payment.amount)} ({payment.currency})
            </dd>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <dt className="text-slate-600 dark:text-slate-400">Invoice #</dt>
            <dd className="font-mono font-medium text-[#090D16] dark:text-slate-200">
              {payment.merchantInvoiceNumber}
            </dd>
          </div>
          {payment.gatewayTransactionId && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <dt className="text-slate-600 dark:text-slate-400">
                bKash TrxID
              </dt>
              <dd className="font-mono font-medium text-emerald-700 dark:text-emerald-300">
                {payment.gatewayTransactionId}
              </dd>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <dt className="text-slate-600 dark:text-slate-400">Status</dt>
            <dd
              className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold ${
                isCompleted
                  ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300"
                  : isPending || isRefunded
                    ? "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300"
                    : "bg-rose-100 text-rose-800 dark:bg-rose-500/15 dark:text-rose-300"
              }`}
            >
              {payment.status}
            </dd>
          </div>
          {payment.completedAt && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <dt className="text-slate-600 dark:text-slate-400">
                Verified At
              </dt>
              <dd className="font-mono text-slate-700 dark:text-slate-300">
                {new Date(payment.completedAt).toLocaleString("en-BD", {
                  timeZone: "Asia/Dhaka",
                })}{" "}
                BST
              </dd>
            </div>
          )}
        </dl>

        <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:justify-center">
          {isCompleted && (
            <button
              className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-[#F97316] px-4 py-2 text-sm font-semibold text-[#090D16] transition-colors hover:bg-[#E85D04] disabled:cursor-not-allowed disabled:opacity-60"
              disabled={invoiceMutation.isPending}
              onClick={() => invoiceMutation.mutate(payment.paymentId)}
              type="button"
            >
              {invoiceMutation.isPending ? (
                <Loader2 aria-hidden="true" className="size-4 animate-spin" />
              ) : (
                <Download aria-hidden="true" className="size-4" />
              )}
              Download PDF Invoice
            </button>
          )}
          {isPending && (
            <button
              className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-[#F97316] px-4 py-2 text-sm font-semibold text-[#090D16] transition-colors hover:bg-[#E85D04]"
              onClick={() => void refetch()}
              type="button"
            >
              <RefreshCw aria-hidden="true" className="size-4" />
              Refresh Status
            </button>
          )}
          {!isCompleted && !isPending && canRetry && (
            <button
              className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-[#F97316] px-4 py-2 text-sm font-semibold text-[#090D16] transition-colors hover:bg-[#E85D04] disabled:cursor-not-allowed disabled:opacity-60"
              disabled={initiateMutation.isPending}
              onClick={() => initiateMutation.mutate(resolvedPlanCode)}
              type="button"
            >
              {initiateMutation.isPending ? (
                <Loader2 aria-hidden="true" className="size-4 animate-spin" />
              ) : (
                <RefreshCw aria-hidden="true" className="size-4" />
              )}
              Retry with bKash
            </button>
          )}
          <Link
            className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-[#090D16] transition-colors hover:bg-slate-100 dark:border-white/15 dark:bg-[#1A1E24] dark:text-white dark:hover:bg-[#232830]"
            href={backHref}
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
            Back to {backHref.includes("recruiter") ? "Billing" : "Subscription"}
          </Link>
        </div>

        <p className="mt-5 flex items-center justify-center gap-1.5 text-center text-[11px] text-slate-600 dark:text-slate-400">
          <ShieldCheck
            aria-hidden="true"
            className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
          />
          Authoritative status confirmed directly from TalentGraph server
        </p>
      </section>
    </main>
  );
}

export default function BillingResultPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-[calc(100svh-4rem)] items-center justify-center bg-[#F8FAFC] px-4 py-10 text-[#090D16] dark:bg-[#0B0C0E] dark:text-slate-100">
          <Loader2
            aria-hidden="true"
            className="size-8 animate-spin text-[#F97316]"
          />
        </main>
      }
    >
      <BillingResultContent />
    </Suspense>
  );
}
