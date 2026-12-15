'use client';

import {
  AlertTriangle,
  ArrowDownToLine,
  BadgeCheck,
  CheckCircle2,
  CircleDollarSign,
  Database,
  FileSearch,
  RefreshCw,
  Search,
  ShieldCheck,
  Webhook,
  X,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";

type Gateway = "all" | "bKash" | "SSLCommerz" | "Stripe";
type PlanFilter =
  | "all"
  | "Recruiter Starter"
  | "Recruiter Growth"
  | "Pay Per Job"
  | "Candidate Premium";

interface PaymentTransaction {
  id: string;
  attempt: string;
  gateway: Exclude<Gateway, "all">;
  subscriber: string;
  entity: string;
  plan: string;
  cadence: string;
  amount: number;
  signature: "valid" | "invalid" | "pending";
  timestamp: string;
  entitlement: "active" | "pending" | "cancelled";
  gatewayRef: string;
  ipnNonce: string;
  provenance: string;
}

const transactions: PaymentTransaction[] = [];

const tableHeaders = [
  "Transaction ID & Attempt",
  "Subscriber & Entity",
  "Plan & Cadence",
  "BDT Amount",
  "Webhook Signature & Timestamp",
  "Entitlement State",
  "Actions",
];

function signatureLabel(signature: PaymentTransaction["signature"]) {
  switch (signature) {
    case "valid":
      return "HMAC-SHA256 Valid";
    case "invalid":
      return "HMAC-SHA256 Invalid";
    case "pending":
      return "Verification Pending";
  }
}

function entitlementLabel(entitlement: PaymentTransaction["entitlement"]) {
  switch (entitlement) {
    case "active":
      return "Active Entitlement";
    case "pending":
      return "Pending Re-verification";
    case "cancelled":
      return "Cancelled";
  }
}

export default function BdtSubscriptionsPage() {
  const [selectedTransaction, setSelectedTransaction] =
    useState<PaymentTransaction | null>(null);
  const [planFilter, setPlanFilter] = useState<PlanFilter>("all");
  const [gateway, setGateway] = useState<Gateway>("all");
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [justification, setJustification] = useState("");
  const searchInputRef = useRef<HTMLInputElement>(null);

  const filteredTransactions = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    return transactions.filter((transaction) => {
      const matchesPlan =
        planFilter === "all" || transaction.plan === planFilter;
      const matchesGateway =
        gateway === "all" || transaction.gateway === gateway;
      const matchesSearch =
        query.length === 0 ||
        `${transaction.id} ${transaction.subscriber} ${transaction.entity} ${transaction.plan} ${transaction.gateway}`
          .toLowerCase()
          .includes(query);
      return matchesPlan && matchesGateway && matchesSearch;
    });
  }, [gateway, planFilter, searchTerm]);

  const exportTransactions = () => {
    const csvHeaders = [
      "Transaction ID",
      "Subscriber",
      "Entity",
      "Plan",
      "Cadence",
      "Amount (BDT)",
      "Gateway",
      "Signature",
      "Timestamp",
      "Entitlement",
    ];
    const rows = [
      csvHeaders,
      ...filteredTransactions.map((transaction) => [
        transaction.id,
        transaction.subscriber,
        transaction.entity,
        transaction.plan,
        transaction.cadence,
        String(transaction.amount),
        transaction.gateway,
        signatureLabel(transaction.signature),
        transaction.timestamp,
        entitlementLabel(transaction.entitlement),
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

  return (
    <div className="min-w-0 w-full space-y-6 overflow-x-clip text-[#090D16] dark:text-[#D4D4D8]">
      <header className="flex flex-col gap-3 border-b border-slate-200 pb-5 dark:border-white/[0.08] lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <div className="mb-1 flex flex-wrap items-center gap-2 font-mono text-xs uppercase tracking-wider text-slate-500 dark:text-[#71717A]">
            <span>Admin</span>
            <span aria-hidden="true">/</span>
            <span className="font-semibold text-[#D4621A]">
              Subscriptions &amp; Payments
            </span>
            <span aria-label="Governance policy enforced" className="text-emerald-700 dark:text-[#4ADE80]">
              ●
            </span>
            <span className="rounded border border-emerald-300 bg-emerald-50 px-1.5 py-0.5 text-[9px] font-medium tracking-normal text-emerald-800 dark:border-emerald-300 dark:border-[#1A3D2C] dark:bg-[#13281E] dark:text-[#4ADE80]">
              Policy enforced
            </span>
          </div>
          <h1 className="text-lg font-bold tracking-tight text-[#090D16] dark:text-white sm:text-2xl">
            Subscriptions &amp; Payment Webhooks
          </h1>
        </div>
        <div className="flex items-center gap-2">
          {searchOpen && (
            <label className="relative min-w-0 flex-1 lg:w-56 lg:flex-none">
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
            className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 hover:text-[#090D16] dark:border-white/[0.08] dark:bg-[#161619] dark:text-[#A1A1AA] dark:hover:bg-[#202024] dark:hover:text-white"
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
            <article className="flex min-h-32 flex-col justify-between rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#121417] p-4">
              <div className="flex items-start justify-between gap-3">
                <p className="text-xs font-medium text-zinc-600 dark:text-[#A1A1AA]">
                  Monthly Verified Revenue
                </p>
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-zinc-200 dark:border-[#2B2B32] bg-white dark:bg-[#1F1F24] text-[#D4621A]">
                  <CircleDollarSign aria-hidden="true" className="size-4" />
                </span>
              </div>
              <p className="my-2 font-mono text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
                ৳0
              </p>
              <p className="flex items-center justify-between border-t border-zinc-200 dark:border-[#222227] pt-3 text-xs text-[#71717A]">
                <span>No verified revenue recorded</span>
                <span className="font-mono">--</span>
              </p>
            </article>
            <article className="flex min-h-32 flex-col justify-between rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#121417] p-4">
              <div className="flex items-start justify-between gap-3">
                <p className="text-xs font-medium text-zinc-600 dark:text-[#A1A1AA]">
                  Active Paid Entitlements
                </p>
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-zinc-200 dark:border-[#2B2B32] bg-white dark:bg-[#1F1F24] text-[#D4621A]">
                  <BadgeCheck aria-hidden="true" className="size-4" />
                </span>
              </div>
              <p className="my-2 font-mono text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
                0
              </p>
              <p className="border-t border-zinc-200 dark:border-[#222227] pt-3 text-xs text-[#71717A]">
                No paid entitlements recorded
              </p>
            </article>
            <article className="flex min-h-32 flex-col justify-between rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#121417] p-4">
              <div className="flex items-start justify-between gap-3">
                <p className="text-xs font-medium text-zinc-600 dark:text-[#A1A1AA]">
                  Webhook Reconciliations
                </p>
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-zinc-200 dark:border-[#2B2B32] bg-white dark:bg-[#1F1F24] text-[#D4621A]">
                  <Webhook aria-hidden="true" className="size-4" />
                </span>
              </div>
              <p className="my-2 font-mono text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
                0
              </p>
              <p className="border-t border-zinc-200 dark:border-[#222227] pt-3 text-xs text-[#71717A]">
                No webhook events reconciled
              </p>
            </article>
            <article className="flex min-h-32 flex-col justify-between rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#121417] p-4">
              <div className="flex items-start justify-between gap-3">
                <p className="text-xs font-medium text-zinc-600 dark:text-[#A1A1AA]">
                  Webhook Exceptions
                </p>
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-zinc-200 dark:border-[#2B2B32] bg-white dark:bg-[#1F1F24] text-[#D4621A]">
                  <AlertTriangle aria-hidden="true" className="size-4" />
                </span>
              </div>
              <p className="my-2 font-mono text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
                0
              </p>
              <p className="border-t border-zinc-200 dark:border-[#222227] pt-3 text-xs text-[#71717A]">
                No webhook exceptions recorded
              </p>
            </article>
          </section>

          <section
            aria-label="Active audit and webhook reconciliation dossier"
            className="min-w-0 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#121417] p-4 shadow-sm sm:p-5"
          >
            <div className="flex flex-col gap-3 border-b border-slate-200 dark:border-white/[0.08] pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-center gap-2">
                <span className="flex size-7 shrink-0 items-center justify-center rounded border border-zinc-200 dark:border-[#2B2B32] bg-white dark:bg-[#1F1F24] text-[#D4621A]">
                  <FileSearch aria-hidden="true" className="size-4" />
                </span>
                <h2 className="text-sm font-semibold text-zinc-950 dark:text-white sm:text-base">
                  Active Audit &amp; Webhook Reconciliation Dossier
                </h2>
              </div>
              {selectedTransaction && (
                <span className="w-fit rounded border border-slate-200 dark:border-white/[0.08] bg-zinc-100 dark:bg-[#17171B] px-2 py-1 font-mono text-xs text-zinc-600 dark:text-[#A1A1AA]">
                  Ref: #{selectedTransaction.id}
                </span>
              )}
            </div>

            {selectedTransaction ? (
              <div className="mt-4 grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-3">
                <article className="flex min-w-0 flex-col justify-between rounded-lg border border-slate-200 dark:border-white/[0.08] bg-zinc-100 dark:bg-[#17171B] p-4">
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-xs font-medium uppercase tracking-wider text-[#71717A]">
                        Target Subscriber
                      </h3>
                      <span className="text-xs font-mono text-[#D4621A]">
                        {selectedTransaction.subscriber}
                      </span>
                    </div>
                    <dl className="space-y-2 rounded border border-zinc-200 dark:border-[#222226] bg-white dark:bg-[#121215] p-3 font-mono text-xs">
                      <div className="flex justify-between gap-3">
                        <dt className="text-zinc-600 dark:text-[#A1A1AA]">Gateway Ref:</dt>
                        <dd className="text-right text-zinc-950 dark:text-white">
                          {selectedTransaction.gatewayRef}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-3">
                        <dt className="text-zinc-600 dark:text-[#A1A1AA]">Verification:</dt>
                        <dd
                          className={
                            selectedTransaction.signature === "valid"
                              ? "text-right text-emerald-700 dark:text-[#4ADE80]"
                              : "text-right text-amber-800 dark:text-[#E5933A]"
                          }
                        >
                          {signatureLabel(selectedTransaction.signature)}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-3">
                        <dt className="text-zinc-600 dark:text-[#A1A1AA]">IPN Nonce:</dt>
                        <dd className="max-w-[60%] truncate text-right text-zinc-700 dark:text-[#D4D4D8]">
                          {selectedTransaction.ipnNonce}
                        </dd>
                      </div>
                    </dl>
                    <div className="space-y-2 border-l border-zinc-200 dark:border-[#3F3F46] pl-4 text-xs">
                      <p>
                        <span className="font-medium text-zinc-700 dark:text-[#D4D4D8]">Plan:</span>
                        <span className="text-zinc-600 dark:text-[#A1A1AA]">
                          {" "}{selectedTransaction.plan}
                        </span>
                      </p>
                      <p>
                        <span className="font-medium text-zinc-700 dark:text-[#D4D4D8]">
                          Stem Provenance:
                        </span>
                        <span className="text-zinc-600 dark:text-[#A1A1AA]">
                          {" "}{selectedTransaction.provenance}
                        </span>
                      </p>
                    </div>
                    <p className="rounded border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#121417] p-2.5 text-xs leading-relaxed text-zinc-600 dark:text-[#A1A1AA]">
                      <span className="font-semibold text-[#D4621A]">
                        Payment authenticity mandate:
                      </span>{" "}
                      Entitlements are activated exclusively by verified,
                      idempotent payment webhooks.
                    </p>
                  </div>
                  <div className="mt-3 flex items-center justify-between border-t border-zinc-200 dark:border-[#222226] pt-2 text-xs text-[#71717A]">
                    <span>Audit state: Ground Truth</span>
                    <ShieldCheck aria-label="Audited" className="size-4 text-emerald-700 dark:text-[#4ADE80]" />
                  </div>
                </article>

                <article className="flex min-w-0 flex-col justify-between rounded-lg border border-slate-200 dark:border-white/[0.08] bg-zinc-100 dark:bg-[#17171B] p-4">
                  <div>
                    <div className="flex items-center justify-between gap-2 border-b border-zinc-200 dark:border-[#222226] pb-2">
                      <h3 className="text-xs font-medium uppercase tracking-wider text-[#71717A]">
                        Entitlement Allocation Matrix
                      </h3>
                      <span className="rounded border border-emerald-300 dark:border-[#1A3D2C] bg-emerald-100 dark:bg-[#13281E] px-1.5 py-0.5 font-mono text-xs text-emerald-700 dark:text-[#4ADE80]">
                        {entitlementLabel(selectedTransaction.entitlement)}
                      </span>
                    </div>
                    <dl className="mt-3 space-y-2 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-zinc-200 dark:border-[#222226] bg-white dark:bg-[#121215] p-2">
                        <dt className="text-zinc-600 dark:text-[#A1A1AA]">Active Job Postings quota</dt>
                        <dd className="font-mono text-zinc-950 dark:text-white">Not recorded</dd>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-zinc-200 dark:border-[#222226] bg-white dark:bg-[#121215] p-2">
                        <dt className="text-zinc-600 dark:text-[#A1A1AA]">Code Assessment Access</dt>
                        <dd className="font-mono text-zinc-600 dark:text-[#A1A1AA]">Not recorded</dd>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-zinc-200 dark:border-[#222226] bg-white dark:bg-[#121215] p-2">
                        <dt className="text-zinc-600 dark:text-[#A1A1AA]">Company Credential Badge</dt>
                        <dd className="font-mono text-zinc-600 dark:text-[#A1A1AA]">Not recorded</dd>
                      </div>
                    </dl>
                    <div className="mt-3">
                      <p className="font-mono text-xs uppercase text-[#71717A]">
                        BullMQ Webhook Event Log
                      </p>
                      <div className="mt-1 rounded border border-zinc-200 dark:border-[#222226] bg-white dark:bg-[#121215] p-2 font-mono text-xs text-zinc-600 dark:text-[#A1A1AA]">
                        <p className="text-emerald-700 dark:text-[#4ADE80]">
                          [PAYMENT:{selectedTransaction.gateway}:received]
                        </p>
                        <p>[AUTH:hmac] {signatureLabel(selectedTransaction.signature)}</p>
                        <p>[ENTITLEMENT] Awaiting reconciliation</p>
                      </div>
                    </div>
                  </div>
                  <div className="mt-3 border-t border-zinc-200 dark:border-[#222226] pt-2 text-xs text-[#71717A]">
                    Entitlement details are pending verified plan metadata.
                  </div>
                </article>

                <article className="flex min-w-0 flex-col justify-between rounded-lg border border-slate-200 dark:border-white/[0.08] bg-zinc-100 dark:bg-[#17171B] p-4">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-xs font-medium uppercase tracking-wider text-[#71717A]">
                        Forensic Operations
                      </h3>
                      <span className="rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 font-mono text-[9px] text-amber-800 dark:border-[#44301B] dark:bg-[#2C2114] dark:text-amber-800 dark:text-[#E5933A]">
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
                        className="w-full rounded-md border border-slate-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#161619] p-2.5 font-mono text-xs text-zinc-950 dark:text-white outline-none placeholder:text-[#71717A] focus:border-[#D4621A]"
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
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-1 2xl:grid-cols-2">
                      <button
                        className="inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#161619] px-2.5 py-2 text-xs font-medium text-zinc-600 dark:text-[#A1A1AA] transition-colors hover:border-zinc-200 dark:hover:border-[#3F3F46] hover:text-zinc-950 dark:hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                        disabled={!hasJustification}
                        title="Enter an audit justification to enable"
                        type="button"
                      >
                        <RefreshCw aria-hidden="true" className="size-3.5" />
                        Resend IPN Webhook
                      </button>
                      <button
                        className="inline-flex items-center justify-center gap-1.5 rounded-md border border-rose-300 bg-rose-50 px-2.5 py-2 text-xs font-medium text-rose-800 transition-colors hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-[#482026] dark:bg-[#2E181D] dark:text-[#F87171] dark:hover:bg-[#3D1E25]"
                        disabled={!hasJustification}
                        title="Enter an audit justification to enable"
                        type="button"
                      >
                        <X aria-hidden="true" className="size-3.5" />
                        Cancel Entitlement
                      </button>
                    </div>
                  </div>
                  <div className="mt-4 border-t border-zinc-200 dark:border-[#222226] pt-3">
                    <button
                      className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#D4621A] px-3 py-2.5 text-xs font-semibold tracking-wide text-[#18181B] shadow-sm transition-colors hover:bg-[#B94F0B] disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-[#E47735]"
                      disabled={!hasJustification}
                      title="Enter an audit justification to enable"
                      type="button"
                    >
                      <CheckCircle2 aria-hidden="true" className="size-4" />
                      Commit Entitlement &amp; Reconcile Webhook
                    </button>
                  </div>
                </article>
              </div>
            ) : (
              <div className="mt-4 flex min-h-28 items-center justify-center rounded-lg border border-dashed border-zinc-200 dark:border-[#2B2B32] bg-white/60 dark:bg-[#121215]/60 px-4 py-6 text-center">
                <p className="max-w-2xl text-sm leading-6 text-zinc-600 dark:text-[#A1A1AA]">
                  Select a payment transaction from the log below to view
                  entitlement matrix and trigger manual webhook reconciliation
                </p>
              </div>
            )}
          </section>

          <section
            aria-label="Transaction and webhook audit log"
            className="min-w-0 overflow-hidden rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#121417] shadow-sm"
          >
            <div className="flex flex-col gap-4 border-b border-slate-200 dark:border-white/[0.08] p-3 sm:p-4 xl:flex-row xl:items-center xl:justify-between">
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
                      {transactions.filter(
                        (transaction) =>
                          id === "all" || transaction.plan === id,
                      ).length}
                    </span>
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="sr-only" htmlFor="gateway-filter">
                  Filter by payment gateway
                </label>
                <select
                  className="h-9 min-w-0 flex-1 cursor-pointer rounded-lg border border-slate-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#161619] px-3 text-xs text-zinc-700 dark:text-[#D4D4D8] outline-none focus:border-[#D4621A] sm:flex-none"
                  id="gateway-filter"
                  onChange={(event) => setGateway(event.target.value as Gateway)}
                  value={gateway}
                >
                  <option value="all">All Gateways</option>
                  <option value="bKash">bKash</option>
                  <option value="SSLCommerz">SSLCommerz</option>
                  <option value="Stripe">Stripe</option>
                </select>
                <button
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#161619] px-3 text-xs text-zinc-600 dark:text-[#A1A1AA] transition-colors hover:border-zinc-200 dark:hover:border-[#3F3F46] hover:text-zinc-950 dark:hover:text-white disabled:cursor-not-allowed disabled:opacity-60"
                  disabled
                  title="Unavailable until a payment event source is connected"
                  type="button"
                >
                  <RefreshCw aria-hidden="true" className="size-3.5" />
                  Sync
                </button>
              </div>
            </div>

            <div className="overflow-x-auto w-full">
              <table className="w-full min-w-[1120px] border-collapse text-left text-xs">
                <thead className="bg-white/80 dark:bg-[#121215]/80 font-mono text-xs uppercase tracking-wider text-[#71717A]">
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
                  {filteredTransactions.length === 0 ? (
                    <tr>
                      <td className="px-4 py-16 text-center" colSpan={7}>
                        <div className="mx-auto flex max-w-md flex-col items-center">
                          <span className="mb-3 flex size-11 items-center justify-center rounded-full border border-zinc-200 dark:border-[#2B2B32] bg-white dark:bg-[#1F1F24] text-zinc-600 dark:text-[#A1A1AA]">
                            <Database aria-hidden="true" className="size-5" />
                          </span>
                          <h3 className="text-sm font-semibold text-zinc-950 dark:text-white">
                            No payment transactions or webhook events logged
                          </h3>
                          <p className="mt-1 text-xs leading-5 text-slate-600 dark:text-[#71717A]">
                            Signed payment webhooks (provider TBD: bKash, SSLCommerz, or Stripe) will stream here
                          </p>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    filteredTransactions.map((transaction) => (
                      <tr
                        aria-selected={selectedTransaction?.id === transaction.id}
                        className={`cursor-pointer transition-colors hover:bg-slate-100 dark:hover:bg-[#1A1A1E] ${
                          selectedTransaction?.id === transaction.id
                            ? "border-l-2 border-l-[#D4621A] bg-orange-50/50 dark:bg-[#1A1A1E]"
                            : ""
                        }`}
                        key={transaction.id}
                        onClick={() => setSelectedTransaction(transaction)}
                      >
                        <td className="whitespace-nowrap px-4 py-3.5 font-mono">
                          <span className="block font-semibold text-zinc-950 dark:text-white">
                            {transaction.id}
                          </span>
                          <span className="text-xs text-[#71717A]">
                            Attempt {transaction.attempt} · {transaction.gateway}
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
                              transaction.signature === "valid"
                                ? "text-emerald-700 dark:text-[#4ADE80]"
                                : "text-amber-800 dark:text-[#E5933A]"
                            }`}
                          >
                            {transaction.signature === "valid" ? (
                              <CheckCircle2 aria-hidden="true" className="size-3.5" />
                            ) : (
                              <AlertTriangle aria-hidden="true" className="size-3.5" />
                            )}
                            {signatureLabel(transaction.signature)}
                          </span>
                          <span className="font-mono text-xs text-[#71717A]">
                            {transaction.timestamp}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-center">
                          <span className="inline-flex items-center gap-1 rounded border border-emerald-300 dark:border-[#1A3D2C] bg-emerald-100 dark:bg-[#13281E] px-2.5 py-1 font-mono text-xs text-emerald-700 dark:text-[#4ADE80]">
                            {entitlementLabel(transaction.entitlement)}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-right">
                          <div className="flex justify-end gap-1">
                            <button
                              className="rounded border border-slate-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#161619] px-2 py-1 text-xs text-zinc-600 dark:text-[#A1A1AA] hover:text-zinc-950 dark:hover:text-white"
                              onClick={(event) => {
                                event.stopPropagation();
                                setSelectedTransaction(transaction);
                              }}
                              type="button"
                            >
                              Inspect
                            </button>
                            <button
                              className="rounded border border-slate-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#161619] px-2 py-1 text-xs text-zinc-600 dark:text-[#A1A1AA] hover:text-zinc-950 dark:hover:text-white"
                              onClick={(event) => event.stopPropagation()}
                              type="button"
                            >
                              Receipt
                            </button>
                            <button
                              className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2 py-1 text-xs text-amber-800 hover:bg-amber-100 dark:border-[#44301B] dark:bg-[#2C2114] dark:text-amber-800 dark:text-[#E5933A] dark:hover:bg-[#382B1C]"
                              onClick={(event) => {
                                event.stopPropagation();
                                setSelectedTransaction(transaction);
                              }}
                              type="button"
                            >
                              <RefreshCw aria-hidden="true" className="size-3" />
                              Re-check Webhook
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <div className="flex flex-col gap-2 border-t border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#121215] px-4 py-3 font-mono text-xs text-[#71717A] sm:flex-row sm:items-center sm:justify-between">
              <span>
                Showing {filteredTransactions.length} of {transactions.length} recorded transactions
              </span>
              <span className="flex items-center gap-1.5">
                <span className="size-1.5 rounded-full bg-[#71717A]" />
                Webhook stream awaiting events
              </span>
            </div>
          </section>
      </div>

      <footer className="mt-auto flex flex-col gap-2 border-t border-slate-200 pt-4 text-xs text-slate-600 dark:border-white/[0.08] dark:text-[#71717A] md:flex-row md:items-center md:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <span className="size-1.5 rounded-full bg-[#D4621A]" />
          <span>TalentGraph governance shell</span>
          <span aria-hidden="true" className="text-slate-400 dark:text-[#3F3F46]">•</span>
          <span>
            Financial reconciliations are audited with cryptographic
            SHA-256 integrity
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