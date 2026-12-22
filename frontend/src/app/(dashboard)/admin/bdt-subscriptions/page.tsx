"use client";

import {
  AlertTriangle,
  ArrowDownToLine,
  BadgeCheck,
  CheckCircle2,
  CircleDollarSign,
  Database,
  Download,
  FileSearch,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Webhook,
  X,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";
import {
  useAdminPaymentSummary,
  useAdminPaymentTransactions,
  useAdminReconcilePayment,
  useAdminRefundPayment,
  useOpenPaymentInvoice,
} from "@/hooks";
import type {
  AdminPaymentView,
  PaymentGateway,
  PaymentPlanCode,
  PaymentStatus,
} from "@/types";

type GatewayFilter = "all" | PaymentGateway;
type PlanFilter = "all" | PaymentPlanCode;

const PLAN_LABELS: Record<string, string> = {
  CANDIDATE_PREMIUM: "Candidate Premium",
  RECRUITER_STARTER: "Recruiter Starter",
  RECRUITER_GROWTH: "Recruiter Growth",
  RECRUITER_PAY_PER_JOB: "Pay Per Job Campaign",
};

const tableHeaders = [
  "Invoice & Gateway",
  "Subscriber & Entity",
  "Plan & Tier",
  "BDT Amount",
  "TrxID & Timestamp",
  "Status",
  "Actions",
];

function statusBadgeClasses(status: PaymentStatus) {
  switch (status) {
    case "COMPLETED":
      return "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-[#1A3D2C] dark:bg-[#13281E] dark:text-[#4ADE80]";
    case "PENDING":
    case "UNPAID":
    case "REFUNDED":
      return "border-amber-300 bg-amber-50 text-amber-800 dark:border-[#44301B] dark:bg-[#2C2114] dark:text-[#FBBF24]";
    default:
      return "border-rose-300 bg-rose-50 text-rose-800 dark:border-[#482026] dark:bg-[#2E181D] dark:text-[#F87171]";
  }
}

function formatBdt(amount: string | number) {
  const num = Number(amount);
  if (!Number.isFinite(num)) return `৳${amount}`;
  return `৳${num.toLocaleString("en-BD", {
    maximumFractionDigits: 2,
  })}`;
}

function subscriberLabel(tx: AdminPaymentView) {
  if (tx.candidate) {
    return {
      name: tx.candidate.user.name || tx.candidate.name,
      sub: tx.candidate.user.email,
    };
  }
  if (tx.company) {
    return {
      name: tx.company.name,
      sub: "Company account",
    };
  }
  return { name: "Unknown", sub: "Unlinked payer" };
}

export default function BdtSubscriptionsPage() {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [planFilter, setPlanFilter] = useState<PlanFilter>("all");
  const [gateway, setGateway] = useState<GatewayFilter>("all");
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [justification, setJustification] = useState("");
  const searchInputRef = useRef<HTMLInputElement>(null);

  const queryFilters = useMemo(
    () => ({
      limit: 50,
      ...(planFilter !== "all" ? { planCode: planFilter } : {}),
      ...(gateway !== "all" ? { gateway } : {}),
      ...(searchTerm.trim() ? { search: searchTerm.trim() } : {}),
    }),
    [gateway, planFilter, searchTerm],
  );

  const { data: summaryRes, refetch: refetchSummary } = useAdminPaymentSummary();
  const {
    data: txRes,
    isLoading,
    isFetching,
    refetch: refetchTx,
  } = useAdminPaymentTransactions(queryFilters);

  const reconcileMutation = useAdminReconcilePayment();
  const refundMutation = useAdminRefundPayment();
  const invoiceMutation = useOpenPaymentInvoice();

  const summary = summaryRes?.data;
  const transactions = useMemo(() => txRes?.data ?? [], [txRes?.data]);
  const selectedTransaction = useMemo(
    () => transactions.find((tx) => tx.paymentId === selectedId) ?? null,
    [selectedId, transactions],
  );

  const hasValidJustification = justification.trim().length >= 5;

  const exportTransactions = () => {
    const csvHeaders = [
      "Invoice Number",
      "Payment ID",
      "Gateway",
      "bKash Payment ID",
      "bKash TrxID",
      "Subscriber",
      "Entity",
      "Plan",
      "Amount (BDT)",
      "Status",
      "Created At (BST)",
    ];
    const rows = [
      csvHeaders,
      ...transactions.map((tx) => {
        const who = subscriberLabel(tx);
        return [
          tx.merchantInvoiceNumber,
          tx.paymentId,
          tx.gateway,
          tx.gatewayPaymentId ?? "",
          tx.gatewayTransactionId ?? "",
          who.name,
          who.sub,
          PLAN_LABELS[tx.planCode] ?? tx.planCode,
          tx.amount,
          tx.status,
          new Date(tx.createdAt).toLocaleString("en-BD", {
            timeZone: "Asia/Dhaka",
          }),
        ];
      }),
    ];
    const csv = rows
      .map((row) =>
        row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(","),
      )
      .join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "talentgraph-payment-transactions.csv";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  const focusSearch = () => {
    setSearchOpen(true);
    window.requestAnimationFrame(() => searchInputRef.current?.focus());
  };

  const handleRefresh = () => {
    void refetchSummary();
    void refetchTx();
  };

  const handleReconcile = () => {
    if (!selectedTransaction || !hasValidJustification) return;
    reconcileMutation.mutate(
      {
        paymentId: selectedTransaction.paymentId,
        justification: justification.trim(),
      },
      { onSuccess: () => setJustification("") },
    );
  };

  const handleRefund = () => {
    if (!selectedTransaction || !hasValidJustification) return;
    const confirmed = window.confirm(
      `Issue a FULL bKash refund of ${formatBdt(selectedTransaction.amount)} for ${selectedTransaction.merchantInvoiceNumber}? This will immediately revoke the linked subscription or job credit.`,
    );
    if (!confirmed) return;
    refundMutation.mutate(
      {
        paymentId: selectedTransaction.paymentId,
        reason: justification.trim(),
      },
      { onSuccess: () => setJustification("") },
    );
  };

  const canReconcile =
    Boolean(selectedTransaction?.gatewayPaymentId) &&
    selectedTransaction?.status !== "COMPLETED" &&
    selectedTransaction?.status !== "REFUNDED";

  const canRefund =
    selectedTransaction?.status === "COMPLETED" &&
    Boolean(selectedTransaction?.gatewayPaymentId) &&
    Boolean(selectedTransaction?.gatewayTransactionId);

  return (
    <div className="min-w-0 w-full space-y-6 overflow-x-clip text-[#090D16] dark:text-[#D4D4D8]">
      <header className="flex flex-col gap-3 border-b border-slate-200 pb-5 dark:border-white/[0.08] xl:flex-row xl:items-center xl:justify-between">
        <div className="min-w-0">
          <div className="mb-1 flex flex-wrap items-center gap-2 font-mono text-xs uppercase tracking-wider text-slate-500 dark:text-[#71717A]">
            <span>Admin</span>
            <span aria-hidden="true">/</span>
            <span className="font-semibold text-[#D4621A]">
              Subscriptions &amp; Payments
            </span>
            <span
              aria-label="bKash reconciliation active"
              className="text-emerald-700 dark:text-[#4ADE80]"
            >
              ●
            </span>
            <span className="rounded border border-emerald-300 bg-emerald-50 px-1.5 py-0.5 text-[9px] font-medium tracking-normal text-emerald-800 dark:border-[#1A3D2C] dark:bg-[#13281E] dark:text-[#4ADE80]">
              Server-verified
            </span>
          </div>
          <h1 className="text-lg font-bold tracking-tight text-[#090D16] dark:text-white sm:text-2xl">
            Subscriptions &amp; bKash Ledger
          </h1>
        </div>
        <div className="flex items-center gap-2">
          {searchOpen && (
            <label className="relative min-w-0 flex-1 xl:w-56 xl:flex-none">
              <span className="sr-only">Search payment transactions</span>
              <Search
                aria-hidden="true"
                className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-slate-500 dark:text-[#71717A]"
              />
              <input
                className="h-9 w-full rounded-lg border border-slate-200 bg-white py-2 pl-8 pr-8 text-xs text-[#090D16] outline-none placeholder:text-slate-500 focus:border-[#D4621A] dark:border-white/[0.08] dark:bg-[#161619] dark:text-white dark:placeholder:text-[#71717A]"
                onChange={(event) => setSearchTerm(event.target.value)}
                placeholder="Search invoice, trxID..."
                ref={searchInputRef}
                type="search"
                value={searchTerm}
              />
              <button
                aria-label="Close search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-[#090D16] dark:text-[#71717A] dark:hover:text-white"
                onClick={() => {
                  setSearchOpen(false);
                  setSearchTerm("");
                }}
                type="button"
              >
                <X aria-hidden="true" className="size-3.5" />
              </button>
            </label>
          )}
          <button
            aria-label="Search records"
            className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 hover:text-[#090D16] dark:border-white/[0.08] dark:bg-[#161619] dark:text-[#A1A1AA] dark:hover:bg-[#202024] dark:hover:text-white"
            onClick={focusSearch}
            title="Search records"
            type="button"
          >
            <Search aria-hidden="true" className="size-4" />
          </button>
          <button
            aria-label="Export payment audit report"
            className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 hover:text-[#090D16] disabled:opacity-50 dark:border-white/[0.08] dark:bg-[#161619] dark:text-[#A1A1AA] dark:hover:bg-[#202024] dark:hover:text-white"
            disabled={transactions.length === 0}
            onClick={exportTransactions}
            title="Export payment audit report"
            type="button"
          >
            <ArrowDownToLine aria-hidden="true" className="size-4" />
          </button>
        </div>
      </header>

      <div className="mx-auto flex w-full min-w-0 max-w-[1600px] flex-1 flex-col gap-5">
        <section
          aria-label="Subscription and payment metrics"
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
        >
          <article className="flex min-h-32 flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 dark:border-white/[0.08] dark:bg-[#121417]">
            <div className="flex items-start justify-between gap-3">
              <p className="text-xs font-medium text-zinc-600 dark:text-[#A1A1AA]">
                Monthly Verified Revenue
              </p>
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-white text-[#D4621A] dark:border-[#2B2B32] dark:bg-[#1F1F24]">
                <CircleDollarSign aria-hidden="true" className="size-4" />
              </span>
            </div>
            <p className="my-2 font-mono text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
              {formatBdt(summary?.monthlyVerifiedRevenue ?? "0")}
            </p>
            <p className="flex items-center justify-between border-t border-zinc-200 pt-3 text-xs text-slate-600 dark:border-[#222227] dark:text-[#71717A]">
              <span>Current Dhaka month</span>
              <span className="font-mono">{summary?.currency ?? "BDT"}</span>
            </p>
          </article>
          <article className="flex min-h-32 flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 dark:border-white/[0.08] dark:bg-[#121417]">
            <div className="flex items-start justify-between gap-3">
              <p className="text-xs font-medium text-zinc-600 dark:text-[#A1A1AA]">
                Active Paid Entitlements
              </p>
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-white text-[#D4621A] dark:border-[#2B2B32] dark:bg-[#1F1F24]">
                <BadgeCheck aria-hidden="true" className="size-4" />
              </span>
            </div>
            <p className="my-2 font-mono text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
              {summary?.activePaidSubscriptions ?? 0}
            </p>
            <p className="border-t border-zinc-200 pt-3 text-xs text-slate-600 dark:border-[#222227] dark:text-[#71717A]">
              Unexpired active subscriptions
            </p>
          </article>
          <article className="flex min-h-32 flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 dark:border-white/[0.08] dark:bg-[#121417]">
            <div className="flex items-start justify-between gap-3">
              <p className="text-xs font-medium text-zinc-600 dark:text-[#A1A1AA]">
                Completed Transactions
              </p>
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-white text-[#D4621A] dark:border-[#2B2B32] dark:bg-[#1F1F24]">
                <Webhook aria-hidden="true" className="size-4" />
              </span>
            </div>
            <p className="my-2 font-mono text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
              {summary?.completedTransactions ?? 0}
            </p>
            <p className="border-t border-zinc-200 pt-3 text-xs text-slate-600 dark:border-[#222227] dark:text-[#71717A]">
              Server-reconciled settlements
            </p>
          </article>
          <article className="flex min-h-32 flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 dark:border-white/[0.08] dark:bg-[#121417]">
            <div className="flex items-start justify-between gap-3">
              <p className="text-xs font-medium text-zinc-600 dark:text-[#A1A1AA]">
                Exceptions (Failed / Cancelled)
              </p>
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-white text-[#D4621A] dark:border-[#2B2B32] dark:bg-[#1F1F24]">
                <AlertTriangle aria-hidden="true" className="size-4" />
              </span>
            </div>
            <p className="my-2 font-mono text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
              {summary?.exceptions ?? 0}
            </p>
            <p className="border-t border-zinc-200 pt-3 text-xs text-slate-600 dark:border-[#222227] dark:text-[#71717A]">
              Failed or cancelled attempts
            </p>
          </article>
        </section>

        <section
          aria-label="Active audit and reconciliation dossier"
          className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/[0.08] dark:bg-[#121417] sm:p-5"
        >
          <div className="flex flex-col gap-3 border-b border-slate-200 pb-4 dark:border-white/[0.08] sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-center gap-2">
              <span className="flex size-7 shrink-0 items-center justify-center rounded border border-zinc-200 bg-white text-[#D4621A] dark:border-[#2B2B32] dark:bg-[#1F1F24]">
                <FileSearch aria-hidden="true" className="size-4" />
              </span>
              <h2 className="text-sm font-semibold text-zinc-950 dark:text-white sm:text-base">
                Active Audit &amp; Forensic Operations
              </h2>
            </div>
            {selectedTransaction && (
              <span className="w-fit rounded border border-slate-200 bg-zinc-100 px-2 py-1 font-mono text-xs text-zinc-600 dark:border-white/[0.08] dark:bg-[#17171B] dark:text-[#A1A1AA]">
                {selectedTransaction.merchantInvoiceNumber}
              </span>
            )}
          </div>

          {selectedTransaction ? (
            <div className="mt-4 grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-3">
              <article className="flex min-w-0 flex-col justify-between rounded-lg border border-slate-200 bg-zinc-100 p-4 dark:border-white/[0.08] dark:bg-[#17171B]">
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-medium uppercase tracking-wider text-slate-600 dark:text-zinc-400">
                      Target Subscriber
                    </h3>
                    <span className="text-xs font-mono text-[#D4621A]">
                      {selectedTransaction.clientType}
                    </span>
                  </div>
                  <dl className="space-y-2 rounded border border-zinc-200 bg-white p-3 font-mono text-xs dark:border-[#222226] dark:bg-[#121215]">
                    <div className="flex justify-between gap-3">
                      <dt className="text-zinc-600 dark:text-[#A1A1AA]">
                        Subscriber:
                      </dt>
                      <dd className="text-right text-zinc-950 dark:text-white">
                        {subscriberLabel(selectedTransaction).name}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-zinc-600 dark:text-[#A1A1AA]">
                        Plan:
                      </dt>
                      <dd className="text-right text-zinc-950 dark:text-white">
                        {PLAN_LABELS[selectedTransaction.planCode] ??
                          selectedTransaction.planCode}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-zinc-600 dark:text-[#A1A1AA]">
                        bKash PID:
                      </dt>
                      <dd className="max-w-[60%] truncate text-right text-zinc-700 dark:text-[#D4D4D8]">
                        {selectedTransaction.gatewayPaymentId ?? "—"}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-zinc-600 dark:text-[#A1A1AA]">
                        bKash TrxID:
                      </dt>
                      <dd className="max-w-[60%] truncate text-right text-emerald-700 dark:text-[#4ADE80]">
                        {selectedTransaction.gatewayTransactionId ?? "—"}
                      </dd>
                    </div>
                  </dl>
                </div>
                <div className="mt-3 flex items-center justify-between border-t border-zinc-200 pt-2 text-xs text-slate-600 dark:border-[#222226] dark:text-[#71717A]">
                  <span>Amount: {formatBdt(selectedTransaction.amount)}</span>
                  <ShieldCheck
                    aria-label="Server verified"
                    className="size-4 text-emerald-700 dark:text-[#4ADE80]"
                  />
                </div>
              </article>

              <article className="flex min-w-0 flex-col justify-between rounded-lg border border-slate-200 bg-zinc-100 p-4 dark:border-white/[0.08] dark:bg-[#17171B]">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 border-b border-zinc-200 pb-2 dark:border-[#222226]">
                    <h3 className="text-xs font-medium uppercase tracking-wider text-slate-600 dark:text-zinc-400">
                      State &amp; Receipt
                    </h3>
                    <span
                      className={`rounded border px-1.5 py-0.5 font-mono text-xs ${statusBadgeClasses(selectedTransaction.status)}`}
                    >
                      {selectedTransaction.status}
                    </span>
                  </div>
                  <dl className="space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-zinc-200 bg-white p-2 dark:border-[#222226] dark:bg-[#121215]">
                      <dt className="text-zinc-600 dark:text-[#A1A1AA]">
                        Target Tier
                      </dt>
                      <dd className="font-mono text-zinc-950 dark:text-white">
                        {selectedTransaction.targetTier}
                      </dd>
                    </div>
                    {selectedTransaction.refundTrxId && (
                      <div className="rounded border border-amber-300 bg-amber-50 p-2 text-amber-950 dark:border-[#44301B] dark:bg-[#2C2114] dark:text-amber-200">
                        <p className="font-mono font-semibold">
                          Refund TrxID: {selectedTransaction.refundTrxId}
                        </p>
                        {selectedTransaction.refundReason && (
                          <p className="mt-1">
                            Reason: {selectedTransaction.refundReason}
                          </p>
                        )}
                      </div>
                    )}
                  </dl>
                  {selectedTransaction.status === "COMPLETED" && (
                    <button
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-zinc-950 hover:bg-slate-100 disabled:opacity-50 dark:border-white/15 dark:bg-[#121215] dark:text-white dark:hover:bg-[#1F242D]"
                      disabled={invoiceMutation.isPending}
                      onClick={() =>
                        invoiceMutation.mutate(selectedTransaction.paymentId)
                      }
                      type="button"
                    >
                      <Download aria-hidden="true" className="size-3.5" />
                      Open Invoice PDF
                    </button>
                  )}
                </div>
                <div className="mt-3 border-t border-zinc-200 pt-2 text-xs text-slate-600 dark:border-[#222226] dark:text-[#71717A]">
                  Subscription ID: {selectedTransaction.subscriptionId ?? "—"}
                </div>
              </article>

              <article className="flex min-w-0 flex-col justify-between rounded-lg border border-slate-200 bg-zinc-100 p-4 dark:border-white/[0.08] dark:bg-[#17171B]">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-medium uppercase tracking-wider text-slate-600 dark:text-zinc-400">
                      Forensic Operations
                    </h3>
                    <span className="rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 font-mono text-[9px] text-amber-800 dark:border-[#44301B] dark:bg-[#2C2114] dark:text-[#E5933A]">
                      AUDIT LOGGED
                    </span>
                  </div>
                  <div className="space-y-1">
                    <label
                      className="text-xs text-zinc-600 dark:text-[#A1A1AA]"
                      htmlFor="audit-justification"
                    >
                      Mandatory Justification (min 5 chars)
                    </label>
                    <textarea
                      className="w-full rounded-md border border-slate-200 bg-white p-2.5 font-mono text-xs text-zinc-950 outline-none placeholder:text-slate-500 focus:border-[#D4621A] dark:border-white/[0.08] dark:bg-[#161619] dark:text-white dark:placeholder:text-[#71717A]"
                      id="audit-justification"
                      onChange={(event) => setJustification(event.target.value)}
                      placeholder="Reason for manual bKash reconcile or full refund..."
                      rows={3}
                      value={justification}
                    />
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
                    <button
                      className="inline-flex items-center justify-center gap-1.5 rounded-md bg-[#D4621A] px-2.5 py-2 text-xs font-semibold text-[#090D16] transition-colors hover:bg-[#B94F0B] disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-[#E47735]"
                      disabled={
                        !canReconcile ||
                        !hasValidJustification ||
                        reconcileMutation.isPending
                      }
                      onClick={handleReconcile}
                      type="button"
                    >
                      {reconcileMutation.isPending ? (
                        <Loader2
                          aria-hidden="true"
                          className="size-3.5 animate-spin"
                        />
                      ) : (
                        <CheckCircle2 aria-hidden="true" className="size-3.5" />
                      )}
                      Reconcile with bKash
                    </button>
                    <button
                      className="inline-flex items-center justify-center gap-1.5 rounded-md border border-rose-300 bg-rose-50 px-2.5 py-2 text-xs font-semibold text-rose-800 transition-colors hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-[#482026] dark:bg-[#2E181D] dark:text-[#F87171] dark:hover:bg-[#3D1E25]"
                      disabled={
                        !canRefund ||
                        !hasValidJustification ||
                        refundMutation.isPending
                      }
                      onClick={handleRefund}
                      type="button"
                    >
                      {refundMutation.isPending ? (
                        <Loader2
                          aria-hidden="true"
                          className="size-3.5 animate-spin"
                        />
                      ) : (
                        <RotateCcw aria-hidden="true" className="size-3.5" />
                      )}
                      Issue Full Refund
                    </button>
                  </div>
                </div>
                <p className="mt-3 border-t border-zinc-200 pt-2 text-[11px] text-slate-600 dark:border-[#222226] dark:text-[#71717A]">
                  Full refunds revoke linked subscriptions and downgrade to FREE
                  if no other active plan covers the account.
                </p>
              </article>
            </div>
          ) : (
            <div className="mt-4 flex min-h-24 items-center justify-center rounded-lg border border-dashed border-zinc-200 bg-white/60 px-4 py-6 text-center dark:border-[#2B2B32] dark:bg-[#121215]/60">
              <p className="max-w-2xl text-sm leading-6 text-zinc-600 dark:text-[#A1A1AA]">
                Select a payment transaction from the ledger below to inspect
                details, open its PDF receipt, reconcile with bKash, or issue a
                full refund.
              </p>
            </div>
          )}
        </section>

        <section
          aria-label="Transaction audit log"
          className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-white/[0.08] dark:bg-[#121417]"
        >
          <div className="flex flex-col gap-4 border-b border-slate-200 p-3 dark:border-white/[0.08] sm:p-4 xl:flex-row xl:items-center xl:justify-between">
            <div
              aria-label="Filter payment transactions"
              className="flex min-w-0 gap-1 overflow-x-auto pb-1"
              role="tablist"
            >
              {(
                [
                  ["all", "All Transactions"],
                  ["RECRUITER_STARTER", "Recruiter Starter"],
                  ["RECRUITER_GROWTH", "Recruiter Growth"],
                  ["RECRUITER_PAY_PER_JOB", "Pay Per Job"],
                  ["CANDIDATE_PREMIUM", "Candidate Premium"],
                ] as const
              ).map(([id, label]) => (
                <button
                  aria-selected={planFilter === id}
                  className={`shrink-0 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    planFilter === id
                      ? "bg-[#D4621A] font-semibold text-[#090D16] shadow-sm"
                      : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-[#090D16] dark:border-white/[0.08] dark:bg-[#161619] dark:text-[#A1A1AA] dark:hover:border-[#3F3F46] dark:hover:text-white"
                  }`}
                  key={id}
                  onClick={() => setPlanFilter(id)}
                  role="tab"
                  type="button"
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="sr-only" htmlFor="gateway-filter">
                Filter by payment gateway
              </label>
              <select
                className="h-9 min-w-0 flex-1 cursor-pointer rounded-lg border border-slate-200 bg-zinc-50 px-3 text-xs text-zinc-700 outline-none focus:border-[#D4621A] dark:border-white/[0.08] dark:bg-[#161619] dark:text-[#D4D4D8] sm:flex-none"
                id="gateway-filter"
                onChange={(event) =>
                  setGateway(event.target.value as GatewayFilter)
                }
                value={gateway}
              >
                <option value="all">All Gateways</option>
                <option value="BKASH">bKash</option>
                <option value="SSLCOMMERZ">SSLCommerz</option>
                <option value="STRIPE">Stripe</option>
              </select>
              <button
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-zinc-50 px-3 text-xs text-zinc-700 transition-colors hover:text-zinc-950 disabled:opacity-60 dark:border-white/[0.08] dark:bg-[#161619] dark:text-[#A1A1AA] dark:hover:border-[#3F3F46] dark:hover:text-white"
                disabled={isFetching}
                onClick={handleRefresh}
                type="button"
              >
                <RefreshCw
                  aria-hidden="true"
                  className={`size-3.5 ${isFetching ? "animate-spin" : ""}`}
                />
                Sync
              </button>
            </div>
          </div>

          <div className="w-full overflow-x-auto">
            <table className="w-full min-w-[1040px] border-collapse text-left text-xs">
              <thead className="bg-white/80 font-mono text-xs uppercase tracking-wider text-slate-600 dark:bg-[#121215]/80 dark:text-[#71717A]">
                <tr className="border-b border-slate-200 dark:border-white/[0.08]">
                  {tableHeaders.map((header, index) => (
                    <th
                      className={`px-4 py-3 font-medium ${
                        index === 3 || index === 6 ? "text-right" : ""
                      } ${index === 5 ? "text-center" : ""}`}
                      key={header}
                      scope="col"
                    >
                      {header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-[#222226]">
                {isLoading ? (
                  <tr>
                    <td className="px-4 py-12 text-center" colSpan={7}>
                      <Loader2
                        aria-hidden="true"
                        className="mx-auto size-6 animate-spin text-[#F97316]"
                      />
                    </td>
                  </tr>
                ) : transactions.length === 0 ? (
                  <tr>
                    <td className="px-4 py-16 text-center" colSpan={7}>
                      <div className="mx-auto flex max-w-md flex-col items-center">
                        <span className="mb-3 flex size-11 items-center justify-center rounded-full border border-zinc-200 bg-white text-zinc-600 dark:border-[#2B2B32] dark:bg-[#1F1F24] dark:text-[#A1A1AA]">
                          <Database aria-hidden="true" className="size-5" />
                        </span>
                        <h3 className="text-sm font-semibold text-zinc-950 dark:text-white">
                          No matching payment transactions
                        </h3>
                        <p className="mt-1 text-xs leading-5 text-slate-600 dark:text-[#71717A]">
                          Transactions initiated through bKash will appear here
                          automatically.
                        </p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  transactions.map((tx) => {
                    const who = subscriberLabel(tx);
                    const isSelected = selectedTransaction?.paymentId === tx.paymentId;
                    return (
                      <tr
                        aria-selected={isSelected}
                        className={`cursor-pointer transition-colors hover:bg-slate-100 dark:hover:bg-[#1A1A1E] ${
                          isSelected
                            ? "border-l-2 border-l-[#D4621A] bg-orange-50/50 dark:bg-[#1A1A1E]"
                            : ""
                        }`}
                        key={tx.paymentId}
                        onClick={() => setSelectedId(tx.paymentId)}
                      >
                        <td className="whitespace-nowrap px-4 py-3.5 font-mono">
                          <span className="block font-semibold text-zinc-950 dark:text-white">
                            {tx.merchantInvoiceNumber}
                          </span>
                          <span className="text-xs text-slate-600 dark:text-[#71717A]">
                            {tx.gateway} · {tx.clientType}
                          </span>
                        </td>
                        <td className="px-4 py-3.5">
                          <span className="block font-medium text-zinc-950 dark:text-white">
                            {who.name}
                          </span>
                          <span className="text-xs text-zinc-600 dark:text-[#A1A1AA]">
                            {who.sub}
                          </span>
                        </td>
                        <td className="px-4 py-3.5">
                          <span className="block font-medium text-zinc-800 dark:text-[#D4D4D8]">
                            {PLAN_LABELS[tx.planCode] ?? tx.planCode}
                          </span>
                          <span className="text-xs font-mono text-slate-600 dark:text-[#71717A]">
                            {tx.targetTier}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-right font-mono font-semibold text-zinc-950 dark:text-white">
                          {formatBdt(tx.amount)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 font-mono">
                          <span className="block text-xs text-zinc-800 dark:text-zinc-200">
                            {tx.gatewayTransactionId ?? tx.gatewayPaymentId ?? "—"}
                          </span>
                          <span className="text-xs text-slate-600 dark:text-[#71717A]">
                            {new Date(tx.createdAt).toLocaleString("en-BD", {
                              timeZone: "Asia/Dhaka",
                            })}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-center">
                          <span
                            className={`inline-flex items-center rounded border px-2.5 py-1 font-mono text-xs ${statusBadgeClasses(tx.status)}`}
                          >
                            {tx.status}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-right">
                          <button
                            className="rounded border border-slate-200 bg-zinc-50 px-2.5 py-1 text-xs font-medium text-zinc-700 hover:text-zinc-950 dark:border-white/[0.08] dark:bg-[#161619] dark:text-[#A1A1AA] dark:hover:text-white"
                            onClick={(event) => {
                              event.stopPropagation();
                              setSelectedId(tx.paymentId);
                            }}
                            type="button"
                          >
                            Inspect
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          <div className="flex flex-col gap-2 border-t border-slate-200 bg-white px-4 py-3 font-mono text-xs text-slate-600 dark:border-white/[0.08] dark:bg-[#121215] dark:text-[#71717A] sm:flex-row sm:items-center sm:justify-between">
            <span>
              Showing {transactions.length} recorded transaction(s)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="size-1.5 rounded-full bg-emerald-500" />
              Live bKash payment ledger
            </span>
          </div>
        </section>
      </div>

      <footer className="mt-auto flex flex-col gap-2 border-t border-slate-200 pt-4 text-xs text-slate-600 dark:border-white/[0.08] dark:text-[#71717A] md:flex-row md:items-center md:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <span className="size-1.5 rounded-full bg-[#D4621A]" />
          <span>TalentGraph governance shell</span>
          <span
            aria-hidden="true"
            className="text-slate-400 dark:text-[#3F3F46]"
          >
            •
          </span>
          <span>
            Financial reconciliations verified directly with bKash APIs
          </span>
        </div>
        <div>
          Need payment gateway diagnostic support?
          <a
            className="ml-1 font-medium text-[#B94F0B] hover:underline dark:text-[#FB923C]"
            href="mailto:billing-ops@talentgraph.com"
          >
            Contact platform billing ops
          </a>
        </div>
      </footer>
    </div>
  );
}
