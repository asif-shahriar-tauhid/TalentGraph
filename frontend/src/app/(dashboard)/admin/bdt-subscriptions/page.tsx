'use client';

import {
  AlertTriangle,
  ArrowDownToLine,
  BadgeCheck,
  CheckCircle2,
  CircleDollarSign,
  Database,
  FileSearch,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
  Webhook,
  X,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";
import {
  useAdminTransactions,
  useDownloadTransactionReceipt,
} from "@/hooks";
import {
  parseTransactionPlanLabel,
  type PaymentGateway,
  type PaymentStatus,
  type PaymentTransaction as ApiPaymentTransaction,
} from "@/types";

type GatewayFilter = "all" | "bKash" | "SSLCommerz" | "Stripe";
type PlanFilter =
  | "all"
  | "Recruiter Starter"
  | "Recruiter Growth"
  | "Pay Per Job"
  | "Candidate Premium";

interface AdminTransactionRow {
  id: string;
  invoiceNumber: string;
  rawStatus: PaymentStatus;
  gateway: Exclude<GatewayFilter, "all">;
  subscriber: string;
  entity: string;
  plan: string;
  cadence: string;
  amount: number;
  currency: string;
  signature: "valid" | "invalid" | "pending";
  timestamp: string;
  entitlement: "active" | "pending" | "cancelled";
  gatewayRef: string;
  payerAccount: string | null;
  provenance: string;
  subscriberKey: string;
}

const tableHeaders = [
  "Transaction ID & Attempt",
  "Subscriber & Entity",
  "Plan & Cadence",
  "BDT Amount",
  "Verification & Timestamp",
  "Entitlement State",
  "Actions",
];

function mapGateway(gateway: PaymentGateway): Exclude<GatewayFilter, "all"> {
  switch (gateway) {
    case "BKASH":
      return "bKash";
    case "SSLCOMMERZ":
      return "SSLCommerz";
    case "STRIPE":
      return "Stripe";
  }
}

function normalizePlan(description: string): string {
  const rawLabel = parseTransactionPlanLabel(description);
  const lower = rawLabel.toLowerCase();
  if (lower.includes("candidate premium")) return "Candidate Premium";
  if (lower.includes("recruiter starter")) return "Recruiter Starter";
  if (lower.includes("recruiter growth")) return "Recruiter Growth";
  if (lower.includes("pay per job")) return "Pay Per Job";
  return rawLabel;
}

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function mapTransaction(tx: ApiPaymentTransaction): AdminTransactionRow {
  const gateway = mapGateway(tx.gateway);
  const plan = normalizePlan(tx.description);
  const subscriber = tx.candidateId
    ? `Candidate #${tx.candidateId.slice(0, 8)}`
    : tx.companyId
      ? `Company #${tx.companyId.slice(0, 8)}`
      : "Unknown Subscriber";
  const entity = tx.candidateId
    ? tx.payerAccount
      ? `Wallet ${tx.payerAccount}`
      : "Individual Candidate"
    : tx.companyId
      ? "Company Account"
      : "—";

  const signature: AdminTransactionRow["signature"] =
    tx.status === "SUCCESS"
      ? "valid"
      : tx.status === "PENDING"
        ? "pending"
        : "invalid";

  const entitlement: AdminTransactionRow["entitlement"] =
    tx.status === "SUCCESS"
      ? "active"
      : tx.status === "PENDING"
        ? "pending"
        : "cancelled";

  return {
    id: tx.id,
    invoiceNumber: tx.invoiceNumber,
    rawStatus: tx.status,
    gateway,
    subscriber,
    entity,
    plan,
    cadence: plan === "Pay Per Job" ? "One-time (2 months)" : "Monthly (30 days)",
    amount: tx.amount,
    currency: tx.currency,
    signature,
    timestamp: formatTimestamp(tx.createdAt),
    entitlement,
    gatewayRef: tx.gatewayTransactionId,
    payerAccount: tx.payerAccount,
    provenance: tx.description,
    subscriberKey: tx.candidateId ?? tx.companyId ?? tx.id,
  };
}

function signatureLabel(row: AdminTransactionRow) {
  switch (row.rawStatus) {
    case "SUCCESS":
      return "Server Verified";
    case "PENDING":
      return "Verification Pending";
    case "FAILED":
      return "Payment Failed";
    case "REFUNDED":
      return "Refunded";
  }
}

function entitlementLabel(row: AdminTransactionRow) {
  switch (row.rawStatus) {
    case "SUCCESS":
      return "Active Entitlement";
    case "PENDING":
      return "Pending Settlement";
    case "FAILED":
      return "Not Activated";
    case "REFUNDED":
      return "Refunded";
  }
}

function entitlementBadgeClass(status: PaymentStatus) {
  switch (status) {
    case "SUCCESS":
      return "border-emerald-300 bg-emerald-100 text-emerald-700 dark:border-[#1A3D2C] dark:bg-[#13281E] dark:text-[#4ADE80]";
    case "PENDING":
      return "border-amber-300 bg-amber-50 text-amber-800 dark:border-[#44301B] dark:bg-[#2C2114] dark:text-[#E5933A]";
    case "FAILED":
      return "border-rose-300 bg-rose-50 text-rose-800 dark:border-[#482026] dark:bg-[#2E181D] dark:text-[#F87171]";
    case "REFUNDED":
      return "border-slate-300 bg-slate-100 text-slate-700 dark:border-white/15 dark:bg-white/5 dark:text-slate-300";
  }
}

export default function BdtSubscriptionsPage() {
  const {
    data: transactionsRes,
    isLoading,
    isFetching,
    isError,
    refetch,
  } = useAdminTransactions({ limit: 100 });
  const downloadReceipt = useDownloadTransactionReceipt();

  const [selectedTransactionId, setSelectedTransactionId] = useState<
    string | null
  >(null);
  const [planFilter, setPlanFilter] = useState<PlanFilter>("all");
  const [gateway, setGateway] = useState<GatewayFilter>("all");
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [justification, setJustification] = useState("");
  const searchInputRef = useRef<HTMLInputElement>(null);

  const transactions = useMemo(
    () => (transactionsRes?.data?.transactions ?? []).map(mapTransaction),
    [transactionsRes],
  );

  const selectedTransaction = useMemo(
    () =>
      selectedTransactionId
        ? (transactions.find((tx) => tx.id === selectedTransactionId) ?? null)
        : null,
    [transactions, selectedTransactionId],
  );

  const kpis = useMemo(() => {
    const succeeded = transactions.filter((tx) => tx.rawStatus === "SUCCESS");
    const pending = transactions.filter((tx) => tx.rawStatus === "PENDING");
    const failed = transactions.filter((tx) => tx.rawStatus === "FAILED");
    const refunded = transactions.filter((tx) => tx.rawStatus === "REFUNDED");
    const totalRevenue = succeeded.reduce((sum, tx) => sum + tx.amount, 0);
    const activePaidSubscribers = new Set(
      succeeded.map((tx) => tx.subscriberKey),
    ).size;
    const bkashSuccessCount = succeeded.filter(
      (tx) => tx.gateway === "bKash",
    ).length;

    return {
      totalRevenue,
      settledCount: succeeded.length,
      activePaidSubscribers,
      bkashSuccessCount,
      pendingCount: pending.length,
      failedCount: failed.length,
      refundedCount: refunded.length,
    };
  }, [transactions]);

  const filteredTransactions = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    return transactions.filter((transaction) => {
      const matchesPlan =
        planFilter === "all" || transaction.plan === planFilter;
      const matchesGateway =
        gateway === "all" || transaction.gateway === gateway;
      const matchesSearch =
        query.length === 0 ||
        `${transaction.id} ${transaction.invoiceNumber} ${transaction.gatewayRef} ${transaction.subscriber} ${transaction.entity} ${transaction.plan} ${transaction.gateway}`
          .toLowerCase()
          .includes(query);
      return matchesPlan && matchesGateway && matchesSearch;
    });
  }, [transactions, gateway, planFilter, searchTerm]);

  const exportTransactions = () => {
    const csvHeaders = [
      "Transaction ID",
      "Invoice Number",
      "Gateway Ref",
      "Subscriber",
      "Entity",
      "Plan",
      "Cadence",
      "Amount (BDT)",
      "Gateway",
      "Status",
      "Timestamp",
      "Entitlement",
    ];
    const rows = [
      csvHeaders,
      ...filteredTransactions.map((transaction) => [
        transaction.id,
        transaction.invoiceNumber,
        transaction.gatewayRef,
        transaction.subscriber,
        transaction.entity,
        transaction.plan,
        transaction.cadence,
        String(transaction.amount),
        transaction.gateway,
        signatureLabel(transaction),
        transaction.timestamp,
        entitlementLabel(transaction),
      ]),
    ];
    const csv = rows
      .map((row) =>
        row.map((value) => `"${value.replaceAll('"', '""')}"`).join(","),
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

  const hasJustification = justification.trim().length > 0;
  const totalCount = transactionsRes?.meta?.total ?? transactions.length;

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
              aria-label="Governance policy enforced"
              className="text-emerald-700 dark:text-[#4ADE80]"
            >
              ●
            </span>
            <span className="rounded border border-emerald-300 bg-emerald-50 px-1.5 py-0.5 text-[9px] font-medium tracking-normal text-emerald-800 dark:border-[#1A3D2C] dark:bg-[#13281E] dark:text-[#4ADE80]">
              Policy enforced
            </span>
          </div>
          <h1 className="text-lg font-bold tracking-tight text-[#090D16] dark:text-white sm:text-2xl">
            Subscriptions &amp; Payment Webhooks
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
                placeholder="Search transactions"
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
            className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 hover:text-[#090D16] disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/[0.08] dark:bg-[#161619] dark:text-[#A1A1AA] dark:hover:bg-[#202024] dark:hover:text-white"
            disabled={filteredTransactions.length === 0}
            onClick={exportTransactions}
            title="Export payment audit report"
            type="button"
          >
            <ArrowDownToLine aria-hidden="true" className="size-4" />
          </button>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-[1600px] min-w-0 flex-1 flex-col gap-5">
        <section
          aria-label="Subscription and payment metrics"
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
        >
          <article className="flex min-h-32 flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 dark:border-white/[0.08] dark:bg-[#121417]">
            <div className="flex items-start justify-between gap-3">
              <p className="text-xs font-medium text-zinc-600 dark:text-[#A1A1AA]">
                Total Verified BDT Revenue
              </p>
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-white text-[#D4621A] dark:border-[#2B2B32] dark:bg-[#1F1F24]">
                <CircleDollarSign aria-hidden="true" className="size-4" />
              </span>
            </div>
            <p className="my-2 font-mono text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
              {isLoading ? "…" : `৳${kpis.totalRevenue.toLocaleString("en-BD")}`}
            </p>
            <p className="flex items-center justify-between border-t border-zinc-200 pt-3 text-xs text-[#71717A] dark:border-[#222227]">
              <span>
                {kpis.settledCount > 0
                  ? `${kpis.settledCount} settled payment${kpis.settledCount === 1 ? "" : "s"}`
                  : "No verified revenue recorded"}
              </span>
              <span className="font-mono">BDT</span>
            </p>
          </article>
          <article className="flex min-h-32 flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 dark:border-white/[0.08] dark:bg-[#121417]">
            <div className="flex items-start justify-between gap-3">
              <p className="text-xs font-medium text-zinc-600 dark:text-[#A1A1AA]">
                Active Paid Subscribers
              </p>
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-white text-[#D4621A] dark:border-[#2B2B32] dark:bg-[#1F1F24]">
                <BadgeCheck aria-hidden="true" className="size-4" />
              </span>
            </div>
            <p className="my-2 font-mono text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
              {isLoading ? "…" : kpis.activePaidSubscribers}
            </p>
            <p className="border-t border-zinc-200 pt-3 text-xs text-[#71717A] dark:border-[#222227]">
              {kpis.bkashSuccessCount > 0
                ? `${kpis.bkashSuccessCount} via bKash`
                : "No paid entitlements recorded"}
            </p>
          </article>
          <article className="flex min-h-32 flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 dark:border-white/[0.08] dark:bg-[#121417]">
            <div className="flex items-start justify-between gap-3">
              <p className="text-xs font-medium text-zinc-600 dark:text-[#A1A1AA]">
                Verified Settlements
              </p>
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-white text-[#D4621A] dark:border-[#2B2B32] dark:bg-[#1F1F24]">
                <Webhook aria-hidden="true" className="size-4" />
              </span>
            </div>
            <p className="my-2 font-mono text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
              {isLoading ? "…" : kpis.settledCount}
            </p>
            <p className="border-t border-zinc-200 pt-3 text-xs text-[#71717A] dark:border-[#222227]">
              {kpis.pendingCount > 0
                ? `${kpis.pendingCount} pending verification`
                : "0 pending verification"}
            </p>
          </article>
          <article className="flex min-h-32 flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 dark:border-white/[0.08] dark:bg-[#121417]">
            <div className="flex items-start justify-between gap-3">
              <p className="text-xs font-medium text-zinc-600 dark:text-[#A1A1AA]">
                Failed / Exceptions
              </p>
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-white text-[#D4621A] dark:border-[#2B2B32] dark:bg-[#1F1F24]">
                <AlertTriangle aria-hidden="true" className="size-4" />
              </span>
            </div>
            <p className="my-2 font-mono text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
              {isLoading ? "…" : kpis.failedCount}
            </p>
            <p className="border-t border-zinc-200 pt-3 text-xs text-[#71717A] dark:border-[#222227]">
              {kpis.refundedCount > 0
                ? `${kpis.refundedCount} refunded`
                : kpis.failedCount > 0
                  ? `${kpis.failedCount} failed checkout${kpis.failedCount === 1 ? "" : "s"}`
                  : "No exceptions recorded"}
            </p>
          </article>
        </section>

        <section
          aria-label="Active audit and webhook reconciliation dossier"
          className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/[0.08] dark:bg-[#121417] sm:p-5"
        >
          <div className="flex flex-col gap-3 border-b border-slate-200 pb-4 dark:border-white/[0.08] sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-center gap-2">
              <span className="flex size-7 shrink-0 items-center justify-center rounded border border-zinc-200 bg-white text-[#D4621A] dark:border-[#2B2B32] dark:bg-[#1F1F24]">
                <FileSearch aria-hidden="true" className="size-4" />
              </span>
              <h2 className="text-sm font-semibold text-zinc-950 dark:text-white sm:text-base">
                Active Audit &amp; Payment Reconciliation Dossier
              </h2>
            </div>
            {selectedTransaction && (
              <span className="w-fit rounded border border-slate-200 bg-zinc-100 px-2 py-1 font-mono text-xs text-zinc-600 dark:border-white/[0.08] dark:bg-[#17171B] dark:text-[#A1A1AA]">
                Ref: {selectedTransaction.invoiceNumber}
              </span>
            )}
          </div>

          {selectedTransaction ? (
            <div className="mt-4 grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-3">
              <article className="flex min-w-0 flex-col justify-between rounded-lg border border-slate-200 bg-zinc-100 p-4 dark:border-white/[0.08] dark:bg-[#17171B]">
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-medium uppercase tracking-wider text-[#71717A]">
                      Target Subscriber
                    </h3>
                    <span className="font-mono text-xs text-[#D4621A]">
                      {selectedTransaction.subscriber}
                    </span>
                  </div>
                  <dl className="space-y-2 rounded border border-zinc-200 bg-white p-3 font-mono text-xs dark:border-[#222226] dark:bg-[#121215]">
                    <div className="flex justify-between gap-3">
                      <dt className="text-zinc-600 dark:text-[#A1A1AA]">
                        Gateway Ref:
                      </dt>
                      <dd className="break-all text-right text-zinc-950 dark:text-white">
                        {selectedTransaction.gatewayRef}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-zinc-600 dark:text-[#A1A1AA]">
                        Verification:
                      </dt>
                      <dd
                        className={
                          selectedTransaction.rawStatus === "SUCCESS"
                            ? "text-right text-emerald-700 dark:text-[#4ADE80]"
                            : selectedTransaction.rawStatus === "FAILED"
                              ? "text-right text-rose-700 dark:text-[#F87171]"
                              : "text-right text-amber-800 dark:text-[#E5933A]"
                        }
                      >
                        {signatureLabel(selectedTransaction)}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-zinc-600 dark:text-[#A1A1AA]">
                        Payer Account:
                      </dt>
                      <dd className="max-w-[60%] truncate text-right text-zinc-700 dark:text-[#D4D4D8]">
                        {selectedTransaction.payerAccount ?? "—"}
                      </dd>
                    </div>
                  </dl>
                  <div className="space-y-2 border-l border-zinc-200 pl-4 text-xs dark:border-[#3F3F46]">
                    <p>
                      <span className="font-medium text-zinc-700 dark:text-[#D4D4D8]">
                        Plan:
                      </span>
                      <span className="text-zinc-600 dark:text-[#A1A1AA]">
                        {" "}
                        {selectedTransaction.plan}
                      </span>
                    </p>
                    <p className="break-words">
                      <span className="font-medium text-zinc-700 dark:text-[#D4D4D8]">
                        Record Metadata:
                      </span>
                      <span className="text-zinc-600 dark:text-[#A1A1AA]">
                        {" "}
                        {selectedTransaction.provenance}
                      </span>
                    </p>
                  </div>
                  <p className="rounded border border-slate-200 bg-white p-2.5 text-xs leading-relaxed text-zinc-600 dark:border-white/[0.08] dark:bg-[#121417] dark:text-[#A1A1AA]">
                    <span className="font-semibold text-[#D4621A]">
                      Payment authenticity mandate:
                    </span>{" "}
                    Entitlements are activated exclusively after server-side
                    gateway verification.
                  </p>
                </div>
                <div className="mt-3 flex items-center justify-between border-t border-zinc-200 pt-2 text-xs text-[#71717A] dark:border-[#222226]">
                  <span>Audit state: Server Record</span>
                  <ShieldCheck
                    aria-label="Audited"
                    className="size-4 text-emerald-700 dark:text-[#4ADE80]"
                  />
                </div>
              </article>

              <article className="flex min-w-0 flex-col justify-between rounded-lg border border-slate-200 bg-zinc-100 p-4 dark:border-white/[0.08] dark:bg-[#17171B]">
                <div>
                  <div className="flex items-center justify-between gap-2 border-b border-zinc-200 pb-2 dark:border-[#222226]">
                    <h3 className="text-xs font-medium uppercase tracking-wider text-[#71717A]">
                      Entitlement Allocation Matrix
                    </h3>
                    <span
                      className={`rounded border px-1.5 py-0.5 font-mono text-xs ${entitlementBadgeClass(selectedTransaction.rawStatus)}`}
                    >
                      {entitlementLabel(selectedTransaction)}
                    </span>
                  </div>
                  <dl className="mt-3 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-zinc-200 bg-white p-2 dark:border-[#222226] dark:bg-[#121215]">
                      <dt className="text-zinc-600 dark:text-[#A1A1AA]">
                        Gateway
                      </dt>
                      <dd className="font-mono text-zinc-950 dark:text-white">
                        {selectedTransaction.gateway}
                      </dd>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-zinc-200 bg-white p-2 dark:border-[#222226] dark:bg-[#121215]">
                      <dt className="text-zinc-600 dark:text-[#A1A1AA]">
                        Amount
                      </dt>
                      <dd className="font-mono text-zinc-950 dark:text-white">
                        ৳{selectedTransaction.amount.toLocaleString("en-BD")}
                      </dd>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-zinc-200 bg-white p-2 dark:border-[#222226] dark:bg-[#121215]">
                      <dt className="text-zinc-600 dark:text-[#A1A1AA]">
                        Transaction UUID
                      </dt>
                      <dd className="max-w-[60%] truncate font-mono text-zinc-600 dark:text-[#A1A1AA]">
                        {selectedTransaction.id}
                      </dd>
                    </div>
                  </dl>
                  <div className="mt-3">
                    <p className="font-mono text-xs uppercase text-[#71717A]">
                      Payment Lifecycle Summary
                    </p>
                    <div className="mt-1 rounded border border-zinc-200 bg-white p-2 font-mono text-xs text-zinc-600 dark:border-[#222226] dark:bg-[#121215] dark:text-[#A1A1AA]">
                      <p className="text-emerald-700 dark:text-[#4ADE80]">
                        [PAYMENT:{selectedTransaction.gateway}:recorded]
                      </p>
                      <p>[STATUS] {selectedTransaction.rawStatus}</p>
                      <p>[ENTITLEMENT] {entitlementLabel(selectedTransaction)}</p>
                    </div>
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between border-t border-zinc-200 pt-2 text-xs text-[#71717A] dark:border-[#222226]">
                  <span>{selectedTransaction.timestamp}</span>
                  {selectedTransaction.rawStatus === "SUCCESS" && (
                    <button
                      className="font-semibold text-[#D4621A] hover:underline disabled:opacity-50"
                      disabled={
                        downloadReceipt.isPending &&
                        downloadReceipt.variables === selectedTransaction.id
                      }
                      onClick={() =>
                        downloadReceipt.mutate(selectedTransaction.id)
                      }
                      type="button"
                    >
                      {downloadReceipt.isPending &&
                      downloadReceipt.variables === selectedTransaction.id
                        ? "Downloading…"
                        : "Download PDF"}
                    </button>
                  )}
                </div>
              </article>

              <article className="flex min-w-0 flex-col justify-between rounded-lg border border-slate-200 bg-zinc-100 p-4 dark:border-white/[0.08] dark:bg-[#17171B]">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-medium uppercase tracking-wider text-[#71717A]">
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
                      Mandatory Audit Justification Log
                    </label>
                    <textarea
                      className="w-full rounded-md border border-slate-200 bg-zinc-50 p-2.5 font-mono text-xs text-zinc-950 outline-none placeholder:text-[#71717A] focus:border-[#D4621A] dark:border-white/[0.08] dark:bg-[#161619] dark:text-white"
                      id="audit-justification"
                      onChange={(event) => setJustification(event.target.value)}
                      placeholder="Input administrative justification for entitlement mutation..."
                      rows={3}
                      value={justification}
                    />
                    <p className="text-xs text-[#71717A]">
                      Required for manual override, refund, or IPN redelivery.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
                    <button
                      className="inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-200 bg-zinc-50 px-2.5 py-2 text-xs font-medium text-zinc-600 transition-colors hover:border-zinc-200 hover:text-zinc-950 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/[0.08] dark:bg-[#161619] dark:text-[#A1A1AA] dark:hover:border-[#3F3F46] dark:hover:text-white"
                      disabled={!hasJustification}
                      title="Manual webhook override endpoint is not enabled yet"
                      type="button"
                    >
                      <RefreshCw aria-hidden="true" className="size-3.5" />
                      Resend IPN Webhook
                    </button>
                    <button
                      className="inline-flex items-center justify-center gap-1.5 rounded-md border border-rose-300 bg-rose-50 px-2.5 py-2 text-xs font-medium text-rose-800 transition-colors hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-[#482026] dark:bg-[#2E181D] dark:text-[#F87171] dark:hover:bg-[#3D1E25]"
                      disabled={!hasJustification}
                      title="Manual entitlement cancellation endpoint is not enabled yet"
                      type="button"
                    >
                      <X aria-hidden="true" className="size-3.5" />
                      Cancel Entitlement
                    </button>
                  </div>
                </div>
                <div className="mt-4 border-t border-zinc-200 pt-3 dark:border-[#222226]">
                  <button
                    className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#D4621A] px-3 py-2.5 text-xs font-semibold tracking-wide text-[#18181B] shadow-sm transition-colors hover:bg-[#B94F0B] disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-[#E47735]"
                    disabled={!hasJustification}
                    title="Manual reconciliation endpoint is not enabled yet"
                    type="button"
                  >
                    <CheckCircle2 aria-hidden="true" className="size-4" />
                    Commit Entitlement &amp; Reconcile Webhook
                  </button>
                </div>
              </article>
            </div>
          ) : (
            <div className="mt-4 flex min-h-28 items-center justify-center rounded-lg border border-dashed border-zinc-200 bg-white/60 px-4 py-6 text-center dark:border-[#2B2B32] dark:bg-[#121215]/60">
              <p className="max-w-2xl text-sm leading-6 text-zinc-600 dark:text-[#A1A1AA]">
                Select a payment transaction from the log below to inspect
                gateway details, entitlement status, or download its receipt PDF
              </p>
            </div>
          )}
        </section>

        <section
          aria-label="Transaction and webhook audit log"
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
                  ["Recruiter Starter", "Recruiter Starter"],
                  ["Recruiter Growth", "Recruiter Growth"],
                  ["Pay Per Job", "Pay Per Job"],
                  ["Candidate Premium", "Candidate Premium"],
                ] as const
              ).map(([id, label]) => (
                <button
                  aria-selected={planFilter === id}
                  className={`shrink-0 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    planFilter === id
                      ? "bg-[#D4621A] font-semibold text-[#18181B] shadow-sm"
                      : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-[#090D16] dark:border-white/[0.08] dark:bg-[#161619] dark:text-[#A1A1AA] dark:hover:border-[#3F3F46] dark:hover:text-white"
                  }`}
                  key={id}
                  onClick={() => setPlanFilter(id)}
                  role="tab"
                  type="button"
                >
                  {label}
                  <span className="ml-1.5 font-mono text-xs opacity-75">
                    {
                      transactions.filter(
                        (transaction) =>
                          id === "all" || transaction.plan === id,
                      ).length
                    }
                  </span>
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
                <option value="bKash">bKash</option>
                <option value="SSLCommerz">SSLCommerz</option>
                <option value="Stripe">Stripe</option>
              </select>
              <button
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-zinc-50 px-3 text-xs text-zinc-600 transition-colors hover:border-zinc-200 hover:text-zinc-950 disabled:cursor-not-allowed disabled:opacity-60 dark:border-white/[0.08] dark:bg-[#161619] dark:text-[#A1A1AA] dark:hover:border-[#3F3F46] dark:hover:text-white"
                disabled={isFetching}
                onClick={() => void refetch()}
                title="Refresh payment transactions"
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
            <table className="w-full min-w-[1120px] border-collapse text-left text-xs">
              <thead className="bg-white/80 font-mono text-xs uppercase tracking-wider text-[#71717A] dark:bg-[#121215]/80">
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
                    <td className="px-4 py-16 text-center" colSpan={7}>
                      <span className="inline-flex items-center gap-2 text-sm text-zinc-600 dark:text-[#A1A1AA]">
                        <Loader2 aria-hidden="true" className="size-4 animate-spin" />
                        Loading payment transactions…
                      </span>
                    </td>
                  </tr>
                ) : isError ? (
                  <tr>
                    <td className="px-4 py-16 text-center" colSpan={7}>
                      <p className="text-sm font-semibold text-rose-700 dark:text-[#F87171]">
                        Failed to load payment transactions
                      </p>
                      <button
                        className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-zinc-50 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-slate-100 dark:border-white/[0.08] dark:bg-[#161619] dark:text-[#D4D4D8] dark:hover:bg-[#202024]"
                        onClick={() => void refetch()}
                        type="button"
                      >
                        <RefreshCw aria-hidden="true" className="size-3.5" />
                        Retry
                      </button>
                    </td>
                  </tr>
                ) : filteredTransactions.length === 0 ? (
                  <tr>
                    <td className="px-4 py-16 text-center" colSpan={7}>
                      <div className="mx-auto flex max-w-md flex-col items-center">
                        <span className="mb-3 flex size-11 items-center justify-center rounded-full border border-zinc-200 bg-white text-zinc-600 dark:border-[#2B2B32] dark:bg-[#1F1F24] dark:text-[#A1A1AA]">
                          <Database aria-hidden="true" className="size-5" />
                        </span>
                        <h3 className="text-sm font-semibold text-zinc-950 dark:text-white">
                          No payment transactions match this view
                        </h3>
                        <p className="mt-1 text-xs leading-5 text-slate-600 dark:text-[#71717A]">
                          Verified bKash and gateway transactions will appear
                          here as candidates and companies subscribe.
                        </p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredTransactions.map((transaction) => {
                    const isDownloading =
                      downloadReceipt.isPending &&
                      downloadReceipt.variables === transaction.id;
                    return (
                      <tr
                        aria-selected={
                          selectedTransaction?.id === transaction.id
                        }
                        className={`cursor-pointer transition-colors hover:bg-slate-100 dark:hover:bg-[#1A1A1E] ${
                          selectedTransaction?.id === transaction.id
                            ? "border-l-2 border-l-[#D4621A] bg-orange-50/50 dark:bg-[#1A1A1E]"
                            : ""
                        }`}
                        key={transaction.id}
                        onClick={() => setSelectedTransactionId(transaction.id)}
                      >
                        <td className="whitespace-nowrap px-4 py-3.5 font-mono">
                          <span className="block font-semibold text-zinc-950 dark:text-white">
                            {transaction.invoiceNumber}
                          </span>
                          <span className="text-xs text-[#71717A]">
                            {transaction.gatewayRef} · {transaction.gateway}
                          </span>
                        </td>
                        <td className="px-4 py-3.5">
                          <span className="block font-medium text-zinc-950 dark:text-white">
                            {transaction.subscriber}
                          </span>
                          <span className="text-xs text-zinc-600 dark:text-[#A1A1AA]">
                            {transaction.entity}
                          </span>
                        </td>
                        <td className="px-4 py-3.5">
                          <span className="block font-medium text-zinc-700 dark:text-[#D4D4D8]">
                            {transaction.plan}
                          </span>
                          <span className="text-xs text-[#71717A]">
                            {transaction.cadence}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-right font-mono font-semibold text-zinc-950 dark:text-white">
                          ৳{transaction.amount.toLocaleString("en-BD")}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5">
                          <span
                            className={`flex items-center gap-1.5 font-mono text-xs ${
                              transaction.rawStatus === "SUCCESS"
                                ? "text-emerald-700 dark:text-[#4ADE80]"
                                : transaction.rawStatus === "FAILED"
                                  ? "text-rose-700 dark:text-[#F87171]"
                                  : "text-amber-800 dark:text-[#E5933A]"
                            }`}
                          >
                            {transaction.rawStatus === "SUCCESS" ? (
                              <CheckCircle2
                                aria-hidden="true"
                                className="size-3.5"
                              />
                            ) : (
                              <AlertTriangle
                                aria-hidden="true"
                                className="size-3.5"
                              />
                            )}
                            {signatureLabel(transaction)}
                          </span>
                          <span className="font-mono text-xs text-[#71717A]">
                            {transaction.timestamp}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-center">
                          <span
                            className={`inline-flex items-center gap-1 rounded border px-2.5 py-1 font-mono text-xs ${entitlementBadgeClass(transaction.rawStatus)}`}
                          >
                            {entitlementLabel(transaction)}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-right">
                          <div className="flex justify-end gap-1">
                            <button
                              className="rounded border border-slate-200 bg-zinc-50 px-2 py-1 text-xs text-zinc-600 hover:text-zinc-950 dark:border-white/[0.08] dark:bg-[#161619] dark:text-[#A1A1AA] dark:hover:text-white"
                              onClick={(event) => {
                                event.stopPropagation();
                                setSelectedTransactionId(transaction.id);
                              }}
                              type="button"
                            >
                              Inspect
                            </button>
                            <button
                              className="rounded border border-slate-200 bg-zinc-50 px-2 py-1 text-xs text-zinc-600 hover:text-zinc-950 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/[0.08] dark:bg-[#161619] dark:text-[#A1A1AA] dark:hover:text-white"
                              disabled={
                                transaction.rawStatus !== "SUCCESS" ||
                                isDownloading
                              }
                              onClick={(event) => {
                                event.stopPropagation();
                                downloadReceipt.mutate(transaction.id);
                              }}
                              title={
                                transaction.rawStatus === "SUCCESS"
                                  ? "Download receipt PDF"
                                  : "Receipts are only available for completed transactions"
                              }
                              type="button"
                            >
                              {isDownloading ? "Downloading…" : "Receipt"}
                            </button>
                            <button
                              className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2 py-1 text-xs text-amber-800 hover:bg-amber-100 dark:border-[#44301B] dark:bg-[#2C2114] dark:text-[#E5933A] dark:hover:bg-[#382B1C]"
                              onClick={(event) => {
                                event.stopPropagation();
                                setSelectedTransactionId(transaction.id);
                              }}
                              type="button"
                            >
                              <RefreshCw aria-hidden="true" className="size-3" />
                              Re-check
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          <div className="flex flex-col gap-2 border-t border-slate-200 bg-white px-4 py-3 font-mono text-xs text-[#71717A] dark:border-white/[0.08] dark:bg-[#121215] sm:flex-row sm:items-center sm:justify-between">
            <span>
              Showing {filteredTransactions.length} of {totalCount} recorded
              transactions
            </span>
            <span className="flex items-center gap-1.5">
              <span
                className={`size-1.5 rounded-full ${
                  isError
                    ? "bg-rose-500"
                    : transactions.length > 0
                      ? "bg-emerald-500"
                      : "bg-[#71717A]"
                }`}
              />
              {isError
                ? "Failed to sync payment ledger"
                : transactions.length > 0
                  ? "Live payment ledger connected"
                  : "No transactions recorded yet"}
            </span>
          </div>
        </section>
      </div>

      <footer className="mt-auto flex flex-col gap-2 border-t border-slate-200 pt-4 text-xs text-slate-600 dark:border-white/[0.08] dark:text-[#71717A] md:flex-row md:items-center md:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <span className="size-1.5 rounded-full bg-[#D4621A]" />
          <span>TalentGraph governance shell</span>
          <span aria-hidden="true" className="text-slate-400 dark:text-[#3F3F46]">
            •
          </span>
          <span>
            Financial reconciliations are audited with cryptographic SHA-256
            integrity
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
