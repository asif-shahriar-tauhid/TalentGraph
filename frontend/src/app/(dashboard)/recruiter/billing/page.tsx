"use client";

import {
  Building2,
  Check,
  CreditCard,
  Download,
  FileText,
  Loader2,
  LockKeyhole,
  PlusCircle,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import { type FormEvent, useMemo, useState } from "react";
import {
  useInitiatePayment,
  useMyPayments,
  useOpenPaymentInvoice,
  usePaymentEntitlements,
} from "@/hooks";
import { useAuth } from "@/providers/authProvider";
import type { PaymentPlanCode, PaymentStatus } from "@/types";

type Plan = {
  id: PaymentPlanCode;
  name: string;
  badge: string;
  price: string;
  cadence: string;
  description: string;
  features: string[];
};

type BillingProfile = {
  entityName: string;
  taxId: string;
  billingEmail: string;
  paymentPreference: string;
};

type Dialog = "billing" | "security" | "enterprise" | null;

const plans: Plan[] = [
  {
    id: "RECRUITER_STARTER",
    name: "Recruiter Starter",
    badge: "BASIC",
    price: "৳2,000",
    cadence: "/30 days",
    description: "Foundational hiring tools for small engineering pods.",
    features: [
      "2 active concurrent job openings (soft limit)",
      "Deterministic candidate ranking",
      "Skill weights",
      "Evidence-linked AI explanations",
      "Basic hiring dashboard",
      "One assessment workflow",
      "AI Quiz Generator (up to 20 questions per assessment)",
    ],
  },
  {
    id: "RECRUITER_GROWTH",
    name: "Recruiter Growth",
    badge: "GROWTH",
    price: "৳5,000",
    cadence: "/30 days",
    description: "High-throughput evaluation for scaling technical teams.",
    features: [
      "10 active concurrent job openings (soft limit)",
      "Higher assessment throughput",
      "Advanced candidate comparisons",
      "Detailed SkillGraphs & AST evidence",
      "Enhanced hiring reporting",
      "AI Quiz Generator (up to 20 questions per assessment)",
    ],
  },
  {
    id: "RECRUITER_PAY_PER_JOB",
    name: "Pay Per Job Campaign",
    badge: "ON-DEMAND",
    price: "৳2,500",
    cadence: "/credit",
    description: "One-time hiring burst without replacing a monthly plan.",
    features: [
      "1 job opening campaign credit",
      "60-day active credit window",
      "Stacks alongside active monthly tiers",
      "Advanced candidate comparisons",
      "Detailed SkillGraphs & enhanced reporting",
      "AI Quiz Generator (up to 20 questions per assessment)",
    ],
  },
];

const PLAN_LABELS: Record<string, string> = {
  RECRUITER_STARTER: "Recruiter Starter",
  RECRUITER_GROWTH: "Recruiter Growth",
  RECRUITER_PAY_PER_JOB: "Pay Per Job Campaign",
};

const panelClass =
  "min-w-0 rounded-xl border border-slate-200 bg-white dark:border-white/[0.08] dark:bg-[#121417]";
const monoClass = "font-mono [font-variant-numeric:tabular-nums]";

function formatBdt(amount: number | string) {
  const num = Number(amount);
  if (!Number.isFinite(num)) return `৳${amount}`;
  return `৳${num.toLocaleString("en-BD", {
    maximumFractionDigits: 2,
  })}`;
}

function statusBadgeClass(status: PaymentStatus) {
  switch (status) {
    case "COMPLETED":
      return "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30";
    case "PENDING":
    case "UNPAID":
    case "REFUNDED":
      return "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30";
    default:
      return "bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30";
  }
}

export default function RecruiterBillingPage() {
  const { user } = useAuth();
  const canPurchase = user?.role?.toUpperCase() === "RECRUITER";

  const { data: entitlementsRes } = usePaymentEntitlements(Boolean(user));
  const { data: paymentsRes, isLoading: paymentsLoading } = useMyPayments(
    { limit: 50 },
    Boolean(user),
  );
  const initiateMutation = useInitiatePayment();
  const invoiceMutation = useOpenPaymentInvoice();

  const [query, setQuery] = useState("");
  const [dialog, setDialog] = useState<Dialog>(null);
  const [billingProfile, setBillingProfile] = useState<BillingProfile | null>(
    null,
  );
  const [entityName, setEntityName] = useState("");
  const [taxId, setTaxId] = useState("");
  const [billingEmail, setBillingEmail] = useState("");
  const [paymentPreference, setPaymentPreference] = useState("none");
  const [notice, setNotice] = useState("");

  const entitlements =
    entitlementsRes?.data?.ownerType === "COMPANY"
      ? entitlementsRes.data
      : null;

  const tier = entitlements?.tier ?? "FREE";
  const activeSub = entitlements?.activeSubscription;
  const activeJobsCount = entitlements?.jobSlots.activeJobsCount ?? 0;
  const softLimit = entitlements?.jobSlots.softLimit ?? null;
  const payPerJobCredits = entitlements?.payPerJobCreditsRemaining ?? 0;
  const isPaidAiTier =
    tier === "STARTER" ||
    tier === "GROWTH" ||
    tier === "PAY_PER_JOB" ||
    tier === "PRO" ||
    tier === "TEAM";

  const allPayments = useMemo(() => paymentsRes?.data ?? [], [paymentsRes?.data]);

  const monthInvoicedTotal = useMemo(() => {
    const now = new Date();
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();
    return allPayments.reduce((sum, tx) => {
      if (tx.status !== "COMPLETED") return sum;
      const dt = new Date(tx.completedAt ?? tx.createdAt);
      if (dt.getMonth() === currentMonth && dt.getFullYear() === currentYear) {
        return sum + (Number(tx.amount) || 0);
      }
      return sum;
    }, 0);
  }, [allPayments]);

  const visiblePlans = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    if (!normalizedQuery) return plans;
    return plans.filter((plan) =>
      [plan.name, plan.badge, plan.price, ...plan.features]
        .join(" ")
        .toLowerCase()
        .includes(normalizedQuery),
    );
  }, [query]);

  const filteredPayments = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    if (!normalizedQuery) return allPayments;
    return allPayments.filter((tx) =>
      [
        tx.merchantInvoiceNumber,
        tx.planCode,
        PLAN_LABELS[tx.planCode] ?? "",
        tx.gatewayTransactionId ?? "",
        tx.gateway,
        tx.status,
      ]
        .join(" ")
        .toLowerCase()
        .includes(normalizedQuery),
    );
  }, [allPayments, query]);

  const openBillingDialog = () => {
    setEntityName(billingProfile?.entityName ?? "");
    setTaxId(billingProfile?.taxId ?? "");
    setBillingEmail(billingProfile?.billingEmail ?? "");
    setPaymentPreference(billingProfile?.paymentPreference ?? "none");
    setDialog("billing");
  };

  const saveBillingProfile = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedEntityName = entityName.trim();
    if (!trimmedEntityName) return;
    setBillingProfile({
      entityName: trimmedEntityName,
      taxId: taxId.trim(),
      billingEmail: billingEmail.trim(),
      paymentPreference,
    });
    setDialog(null);
    setNotice("Billing profile notes saved locally for invoicing reference.");
  };

  const startCheckout = (planCode: PaymentPlanCode) => {
    if (!canPurchase) {
      setNotice("Only primary recruiters can initiate company payments.");
      return;
    }
    setNotice("");
    initiateMutation.mutate(planCode);
  };

  const jobSlotPercent =
    softLimit && softLimit > 0
      ? Math.min(100, Math.round((activeJobsCount / softLimit) * 100))
      : 0;

  return (
    <div className="mx-auto w-full min-w-0 max-w-[1440px] space-y-5 overflow-x-clip text-[#090D16] dark:text-white">
      <header className="border-b border-slate-200 pb-4 dark:border-white/[0.08]">
        <div className="flex min-w-0 flex-col justify-between gap-4 xl:flex-row xl:items-center">
          <div className="min-w-0">
            <div
              className={`${monoClass} mb-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs uppercase tracking-wider text-slate-600 dark:text-zinc-400`}
            >
              <span>RECRUITER</span>
              <span>/</span>
              <span>BILLING &amp; PLANS</span>
              <span>/</span>
              <span className="break-words text-[#090D16] dark:text-white">
                SUBSCRIPTION MANAGEMENT
              </span>
            </div>
            <h1 className="break-words text-2xl font-bold tracking-tight text-[#090D16] dark:text-white">
              Billing &amp; Subscription Management
            </h1>
            <p className="mt-1 break-words text-sm leading-relaxed text-slate-600 dark:text-zinc-400">
              Manage operational hiring plans, active job entitlements, campaign
              credits, and server-verified bKash invoice history.
            </p>
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <div className="relative w-full min-w-0 sm:w-auto sm:flex-1 xl:w-64">
              <Search
                aria-hidden="true"
                className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-slate-500 dark:text-zinc-400"
              />
              <input
                className="h-9 w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-xs text-[#090D16] placeholder:text-slate-500 focus:border-[#D4621A] focus:outline-none dark:border-white/[0.12] dark:bg-[#121417] dark:text-white dark:placeholder:text-zinc-400"
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search invoices, plans, refs..."
                type="search"
                value={query}
              />
            </div>
            <button
              aria-label="Payment Security & Reconciliation"
              className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 hover:text-[#090D16] dark:border-white/[0.08] dark:bg-[#121417] dark:text-zinc-400 dark:hover:bg-[#1A1E24] dark:hover:text-white"
              onClick={() => setDialog("security")}
              title="Payment Security & Reconciliation"
              type="button"
            >
              <ShieldCheck aria-hidden="true" className="size-4" />
            </button>
          </div>
        </div>
      </header>

      <div className="min-w-0 space-y-6">
        {!canPurchase && user && (
          <div
            className="flex min-w-0 items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs leading-relaxed text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
            role="status"
          >
            <LockKeyhole
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-300"
            />
            <span>
              Read-only billing view: only primary <strong>RECRUITER</strong>{" "}
              accounts can initiate company bKash payments.
            </span>
          </div>
        )}

        {notice && (
          <div
            className="flex min-w-0 flex-wrap items-start justify-between gap-2 rounded-lg border border-slate-200 bg-[#F8FAFC] p-3 text-xs leading-relaxed text-slate-700 dark:border-white/[0.08] dark:bg-[#121417] dark:text-[#D4D4D8]"
            role="status"
          >
            <span className="min-w-0 break-words">{notice}</span>
            <button
              aria-label="Dismiss message"
              className="shrink-0 rounded p-0.5 text-zinc-600 hover:text-zinc-950 dark:text-[#A1A1AA] dark:hover:text-white"
              onClick={() => setNotice("")}
              type="button"
            >
              <X aria-hidden="true" className="size-4" />
            </button>
          </div>
        )}

        <section
          aria-label="Billing summary"
          className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
        >
          <article className={`${panelClass} flex flex-col justify-between p-4`}>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-zinc-600 dark:text-[#A1A1AA]">
                Active Subscription Tier
              </span>
              <span
                className={`${monoClass} rounded border px-2 py-0.5 text-xs ${
                  tier !== "FREE"
                    ? "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300"
                    : "border-zinc-300 bg-zinc-100 text-zinc-950 dark:border-[#303640] dark:bg-[#1A1E24] dark:text-[#B3B8C2]"
                }`}
              >
                {tier === "FREE" ? "Free" : "Active"}
              </span>
            </div>
            <div>
              <p className="break-words text-xl font-bold tracking-tight text-zinc-950 dark:text-white sm:text-2xl">
                {tier === "FREE" ? "Free Tier" : tier.replaceAll("_", " ")}
              </p>
              <p className="mt-1 text-xs text-slate-600 dark:text-zinc-400">
                {activeSub
                  ? `Expires ${new Date(activeSub.currentPeriodEnd).toLocaleDateString("en-BD", { timeZone: "Asia/Dhaka" })}`
                  : "Select a plan below to activate"}
              </p>
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2.5 text-xs text-zinc-600 dark:border-white/[0.08] dark:text-[#A1A1AA]">
              <span>Prepaid 30-day cycle</span>
              <span className={`${monoClass} text-zinc-950 dark:text-white`}>
                bKash BDT
              </span>
            </div>
          </article>

          <article className={`${panelClass} flex flex-col justify-between p-4`}>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-zinc-600 dark:text-[#A1A1AA]">
                BDT Invoiced This Month
              </span>
              <span
                className={`${monoClass} rounded border border-zinc-300 bg-zinc-100 px-2 py-0.5 text-xs text-zinc-950 dark:border-[#303640] dark:bg-[#1A1E24] dark:text-[#B3B8C2]`}
              >
                {monthInvoicedTotal > 0 ? "Settled" : "No Charges"}
              </span>
            </div>
            <div>
              <p className="text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
                {formatBdt(monthInvoicedTotal)}
              </p>
              <p className="mt-1 text-xs text-slate-600 dark:text-zinc-400">
                Completed transactions this month
              </p>
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2.5 text-xs text-zinc-600 dark:border-white/[0.08] dark:text-[#A1A1AA]">
              <span>Total recorded</span>
              <span className={`${monoClass} text-zinc-950 dark:text-white`}>
                {allPayments.length} txns
              </span>
            </div>
          </article>

          <article className={`${panelClass} flex flex-col justify-between p-4`}>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-zinc-600 dark:text-[#A1A1AA]">
                Active Job Slots
              </span>
              <span
                className={`${monoClass} rounded border border-zinc-300 bg-zinc-100 px-2 py-0.5 text-xs text-zinc-950 dark:border-[#303640] dark:bg-[#1A1E24] dark:text-[#B3B8C2]`}
              >
                Soft Limit
              </span>
            </div>
            <div>
              <p className="break-words text-xl font-bold tracking-tight text-zinc-950 dark:text-white sm:text-2xl">
                {activeJobsCount} / {softLimit ?? "∞"} Active
              </p>
              <p className="mt-1 text-xs text-slate-600 dark:text-zinc-400">
                {softLimit
                  ? `${jobSlotPercent}% of plan soft limit`
                  : "Advisory limits only in this phase"}
              </p>
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2.5 text-xs text-zinc-600 dark:border-white/[0.08] dark:text-[#A1A1AA]">
              <span>Enforcement</span>
              <span
                className={`${monoClass} text-emerald-700 dark:text-[#4ADE80]`}
              >
                Advisory
              </span>
            </div>
          </article>

          <article className={`${panelClass} flex flex-col justify-between p-4`}>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-zinc-600 dark:text-[#A1A1AA]">
                Pay Per Job Credits
              </span>
              <span
                className={`${monoClass} rounded border border-zinc-300 bg-zinc-100 px-2 py-0.5 text-xs text-zinc-950 dark:border-[#303640] dark:bg-[#1A1E24] dark:text-[#B3B8C2]`}
              >
                60d Window
              </span>
            </div>
            <div>
              <p className="break-words text-xl font-bold tracking-tight text-zinc-950 dark:text-white sm:text-2xl">
                {payPerJobCredits} Available
              </p>
              <p className="mt-1 break-words text-xs text-slate-600 dark:text-zinc-400">
                Standalone credits never overwrite monthly tiers
              </p>
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2.5 text-xs text-zinc-600 dark:border-white/[0.08] dark:text-[#A1A1AA]">
              <span>Add-on price</span>
              <span className={`${monoClass} text-zinc-950 dark:text-white`}>
                ৳2,500
              </span>
            </div>
          </article>
        </section>

        <div className="grid min-w-0 grid-cols-1 gap-6 xl:grid-cols-12">
          <div className="min-w-0 space-y-6 xl:col-span-8">
            <section
              className={`${panelClass} p-4 sm:p-5`}
              data-tour="recruiter-billing-plans"
            >
              <div className="flex min-w-0 flex-col gap-3 border-b border-slate-200 pb-4 dark:border-white/[0.08] sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <h2 className="break-words text-base font-bold tracking-tight text-zinc-950 dark:text-white">
                    Operational Hiring Plans &amp; Entitlements
                  </h2>
                  <p className="mt-1 break-words text-xs leading-relaxed text-zinc-600 dark:text-[#A1A1AA]">
                    Prepaid BDT plans processed via bKash Tokenized Checkout.
                    Early renewals extend your active period by 30 days.
                  </p>
                </div>
                <button
                  className="inline-flex min-h-8 max-w-full shrink-0 items-center justify-center gap-1.5 self-start rounded-lg border border-slate-200 bg-zinc-50 px-3 py-1.5 text-xs font-medium text-zinc-950 transition-colors hover:bg-white disabled:cursor-not-allowed disabled:opacity-60 dark:border-white/[0.08] dark:bg-[#121417] dark:text-white dark:hover:bg-[#1A1E24] sm:self-auto"
                  disabled={!canPurchase || initiateMutation.isPending}
                  onClick={() => startCheckout("RECRUITER_PAY_PER_JOB")}
                  type="button"
                >
                  <PlusCircle
                    aria-hidden="true"
                    className="size-4 shrink-0 text-zinc-600 dark:text-[#A1A1AA]"
                  />
                  <span className="break-words">Add-on Job Slot (৳2,500)</span>
                </button>
              </div>

              <div className="mt-4 flex min-w-0 items-start gap-3 rounded-lg border border-slate-200 bg-zinc-100 p-3.5 dark:border-white/[0.08] dark:bg-[#171A1F]">
                <ShieldCheck
                  aria-hidden="true"
                  className="mt-0.5 size-5 shrink-0 text-[#F97316]"
                />
                <div className="min-w-0 text-xs">
                  <span className="mb-0.5 block break-words font-semibold text-zinc-950 dark:text-white">
                    Strict Meritocracy Standard
                  </span>
                  <p className="break-words leading-relaxed text-zinc-600 dark:text-[#A1A1AA]">
                    Plan upgrades expand concurrent job and candidate
                    evaluation capacity. Subscriptions never alter candidate
                    match scores, AST rankings, or integrity reviews.
                  </p>
                </div>
              </div>

              <div className="mt-5 grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2 2xl:grid-cols-3">
                {visiblePlans.map((plan) => {
                  const isGrowthPlan = plan.id === "RECRUITER_GROWTH";
                  const isPendingThis =
                    initiateMutation.isPending &&
                    initiateMutation.variables === plan.id;
                  const isCurrentTier =
                    (plan.id === "RECRUITER_STARTER" && tier === "STARTER") ||
                    (plan.id === "RECRUITER_GROWTH" && tier === "GROWTH");
                  return (
                    <article
                      className={`relative flex min-w-0 flex-col justify-between rounded-lg border bg-white p-4 dark:bg-[#171A1F] ${
                        isGrowthPlan
                          ? "border-2 border-[#F97316]"
                          : "border-slate-200 dark:border-white/[0.08]"
                      }`}
                      key={plan.id}
                    >
                      {isGrowthPlan && (
                        <span
                          className={`${monoClass} absolute -top-3 right-3 rounded bg-[#F97316] px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-[#090D16]`}
                        >
                          Recommended
                        </span>
                      )}
                      <div className="min-w-0">
                        <div className="mb-2 flex min-w-0 flex-wrap items-center justify-between gap-2">
                          <h3 className="min-w-0 break-words text-xs font-semibold text-zinc-950 dark:text-white">
                            {plan.name}
                          </h3>
                          <span
                            className={`${monoClass} shrink-0 rounded border border-zinc-300 bg-zinc-100 px-1.5 py-0.5 text-xs text-zinc-950 dark:border-[#303640] dark:bg-[#242831] dark:text-[#B3B8C2]`}
                          >
                            {plan.badge}
                          </span>
                        </div>
                        <p
                          className={`${monoClass} break-words text-xl font-bold text-zinc-950 dark:text-white`}
                        >
                          {plan.price}
                          <span className="font-sans text-xs font-normal text-slate-600 dark:text-zinc-400">
                            {plan.cadence}
                          </span>
                        </p>
                        <p className="mt-1 break-words text-xs leading-relaxed text-zinc-600 dark:text-[#A1A1AA]">
                          {plan.description}
                        </p>
                        <ul className="mt-4 space-y-2 text-xs text-zinc-700 dark:text-[#D4D4D8]">
                          {plan.features.map((feature) => (
                            <li
                              className="flex min-w-0 items-start gap-2"
                              key={feature}
                            >
                              <Check
                                aria-hidden="true"
                                className="mt-0.5 size-4 shrink-0 text-emerald-700 dark:text-[#4ADE80]"
                              />
                              <span className="min-w-0 break-words">
                                {feature}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                      <div className="mt-5 border-t border-slate-200 pt-3 dark:border-white/[0.08]">
                        <button
                          className="inline-flex min-h-9 w-full items-center justify-center gap-2 rounded-lg bg-[#F97316] px-3 py-2 text-xs font-bold text-[#090D16] transition-colors hover:bg-[#E85D04] disabled:cursor-not-allowed disabled:opacity-60"
                          data-tour={
                            isGrowthPlan
                              ? "recruiter-billing-bkash-btn"
                              : undefined
                          }
                          disabled={!canPurchase || initiateMutation.isPending}
                          onClick={() => startCheckout(plan.id)}
                          type="button"
                        >
                          {isPendingThis && (
                            <Loader2
                              aria-hidden="true"
                              className="size-3.5 animate-spin"
                            />
                          )}
                          {isPendingThis
                            ? "Redirecting…"
                            : isCurrentTier
                              ? "Renew +30d with bKash"
                              : "Pay with bKash"}
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>

              {visiblePlans.length === 0 && (
                <p className="mt-5 rounded-lg border border-slate-200 bg-zinc-100 p-4 text-center text-xs leading-relaxed text-zinc-600 dark:border-white/[0.08] dark:bg-[#171A1F] dark:text-[#A1A1AA]">
                  No plans match “{query}”.
                </p>
              )}
            </section>

            <section className={`${panelClass} overflow-hidden`}>
              <div className="flex min-w-0 flex-col justify-between gap-3 border-b border-slate-200 p-4 dark:border-white/[0.08] sm:flex-row sm:items-center">
                <div className="min-w-0">
                  <h2 className="break-words text-base font-bold tracking-tight text-zinc-950 dark:text-white">
                    Transaction &amp; BDT Invoice History
                  </h2>
                  <p className="mt-1 break-words text-xs leading-relaxed text-zinc-600 dark:text-[#A1A1AA]">
                    Server-verified BDT billing records linked to your company
                    account.
                  </p>
                </div>
                <span
                  className={`${monoClass} break-words text-xs text-slate-600 dark:text-zinc-400`}
                >
                  BST Timezone (UTC+6)
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[740px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-zinc-50 font-medium text-slate-600 dark:border-white/[0.08] dark:bg-[#0F1114] dark:text-zinc-400">
                      <th className="px-4 py-3">Invoice ID</th>
                      <th className="px-4 py-3">Date (BST)</th>
                      <th className="px-4 py-3">Plan</th>
                      <th className="px-4 py-3">Gateway &amp; TrxID</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Amount</th>
                      <th className="px-4 py-3 text-right">PDF</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-white/[0.06]">
                    {paymentsLoading ? (
                      <tr>
                        <td className="px-4 py-8 text-center" colSpan={7}>
                          <Loader2
                            aria-hidden="true"
                            className="mx-auto size-5 animate-spin text-[#F97316]"
                          />
                        </td>
                      </tr>
                    ) : filteredPayments.length === 0 ? (
                      <tr>
                        <td className="px-4 py-8 text-center" colSpan={7}>
                          <div className="mx-auto flex max-w-xl flex-col items-center gap-2">
                            <FileText
                              aria-hidden="true"
                              className="size-5 text-slate-500 dark:text-zinc-400"
                            />
                            <p className="break-words text-xs font-semibold text-zinc-700 dark:text-[#D4D4D8]">
                              No BDT invoices recorded yet.
                            </p>
                            <p className="break-words text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
                              Verified bKash transactions will appear here once
                              a plan or job slot credit is purchased.
                            </p>
                          </div>
                        </td>
                      </tr>
                    ) : (
                      filteredPayments.map((tx) => (
                        <tr key={tx.paymentId}>
                          <td
                            className={`${monoClass} whitespace-nowrap px-4 py-3 font-semibold text-zinc-950 dark:text-white`}
                          >
                            {tx.merchantInvoiceNumber}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-slate-600 dark:text-zinc-400">
                            {new Date(tx.createdAt).toLocaleString("en-BD", {
                              timeZone: "Asia/Dhaka",
                            })}
                          </td>
                          <td className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-200">
                            {PLAN_LABELS[tx.planCode] ?? tx.planCode}
                          </td>
                          <td
                            className={`${monoClass} whitespace-nowrap px-4 py-3 text-slate-600 dark:text-zinc-400`}
                          >
                            {tx.gateway}
                            {tx.gatewayTransactionId
                              ? ` · ${tx.gatewayTransactionId}`
                              : ""}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3">
                            <span
                              className={`inline-flex rounded-full border px-2 py-0.5 font-mono text-[11px] font-semibold ${statusBadgeClass(tx.status)}`}
                            >
                              {tx.status}
                            </span>
                          </td>
                          <td
                            className={`${monoClass} whitespace-nowrap px-4 py-3 text-right font-semibold text-zinc-950 dark:text-white`}
                          >
                            {formatBdt(tx.amount)}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right">
                            {tx.status === "COMPLETED" ? (
                              <button
                                className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-zinc-950 hover:bg-slate-100 disabled:opacity-50 dark:border-white/15 dark:bg-[#1A1E24] dark:text-white dark:hover:bg-[#242A33]"
                                disabled={invoiceMutation.isPending}
                                onClick={() =>
                                  invoiceMutation.mutate(tx.paymentId)
                                }
                                type="button"
                              >
                                <Download
                                  aria-hidden="true"
                                  className="size-3.5"
                                />
                                PDF
                              </button>
                            ) : (
                              <span className="text-slate-400 dark:text-zinc-500">
                                —
                              </span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>

          <aside className="min-w-0 space-y-6 xl:col-span-4">
            <section className={`${panelClass} min-w-0 space-y-4 p-4 sm:p-5`}>
              <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-white/[0.08]">
                <h2 className="break-words text-sm font-bold tracking-tight text-zinc-950 dark:text-white">
                  Corporate Billing Profile
                </h2>
                <span
                  className={`${monoClass} rounded border border-emerald-300 bg-emerald-100 px-2 py-0.5 text-xs text-emerald-700 dark:border-[#1A3D2C] dark:bg-[#13281E] dark:text-[#4ADE80]`}
                >
                  SECURE
                </span>
              </div>
              <div className="rounded-lg border border-slate-200 bg-zinc-100 p-3 dark:border-white/[0.08] dark:bg-[#171A1F]">
                <span
                  className={`${monoClass} block break-words text-xs uppercase tracking-wider text-slate-600 dark:text-zinc-400`}
                >
                  Payer Entity (Local Notes)
                </span>
                <p className="mt-1 break-words text-sm font-semibold text-zinc-950 dark:text-white">
                  {billingProfile?.entityName ?? "Not Configured"}
                </p>
                <p
                  className={`${monoClass} mt-1 break-words text-xs text-zinc-600 dark:text-[#A1A1AA]`}
                >
                  BIN / Tax ID: {billingProfile?.taxId || "Optional"}
                </p>
                {billingProfile?.billingEmail && (
                  <p className="mt-1 break-words text-xs text-zinc-600 dark:text-[#A1A1AA]">
                    Billing email: {billingProfile.billingEmail}
                  </p>
                )}
              </div>
              <div className="min-w-0 space-y-2">
                <span
                  className={`${monoClass} block break-words text-xs uppercase tracking-wider text-slate-600 dark:text-zinc-400`}
                >
                  Active Settlement Rail
                </span>
                <div className="flex min-w-0 items-start gap-3 rounded-lg border border-slate-200 bg-zinc-100 p-3 dark:border-white/[0.08] dark:bg-[#171A1F]">
                  <CreditCard
                    aria-hidden="true"
                    className="mt-0.5 size-5 shrink-0 text-[#F97316]"
                  />
                  <div className="min-w-0 text-xs">
                    <span className="block break-words font-semibold text-[#090D16] dark:text-white">
                      bKash Tokenized Checkout (BDT)
                    </span>
                    <span className="mt-0.5 block break-words text-xs text-slate-600 dark:text-zinc-400">
                      Hosted redirect checkout with server-side execute/query
                      reconciliation
                    </span>
                  </div>
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-zinc-100 p-3 text-xs leading-relaxed text-zinc-600 dark:border-white/[0.08] dark:bg-[#171A1F] dark:text-[#A1A1AA]">
                <div className="mb-1 flex min-w-0 items-center gap-1.5 font-medium text-zinc-950 dark:text-white">
                  <LockKeyhole
                    aria-hidden="true"
                    className="size-4 shrink-0 text-[#F97316]"
                  />
                  <span className="break-words">
                    Server-Authoritative Billing
                  </span>
                </div>
                Payments are validated directly against bKash APIs using exact
                BigInt minor-unit amount and currency checks. Client return URLs
                never confirm payment.
              </div>
              <button
                className="w-full rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-xs font-semibold text-[#090D16] transition-colors hover:bg-slate-200 dark:border-white/[0.08] dark:bg-[#171A1F] dark:text-white dark:hover:bg-[#20242B]"
                onClick={openBillingDialog}
                type="button"
              >
                Update Billing Details
              </button>
            </section>

            <section className={`${panelClass} min-w-0 space-y-4 p-4 sm:p-5`}>
              <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-white/[0.08]">
                <div className="min-w-0">
                  <h2 className="break-words text-sm font-bold tracking-tight text-zinc-950 dark:text-white">
                    Usage &amp; Entitlement Snapshot
                  </h2>
                  <p className="mt-1 break-words text-xs text-slate-600 dark:text-zinc-400">
                    Current server-reported capacity
                  </p>
                </div>
                <span
                  className={`${monoClass} rounded border border-zinc-300 bg-zinc-100 px-2 py-0.5 text-xs text-zinc-950 dark:border-[#303640] dark:bg-[#242831] dark:text-[#B3B8C2]`}
                >
                  {tier}
                </span>
              </div>
              <div className="space-y-4">
                <div className="min-w-0 space-y-1.5">
                  <div className="flex min-w-0 flex-wrap items-center justify-between gap-1 text-xs">
                    <span className="min-w-0 break-words font-medium text-zinc-950 dark:text-white">
                      Active Published Jobs
                    </span>
                    <span
                      className={`${monoClass} text-zinc-950 dark:text-white`}
                    >
                      {activeJobsCount} / {softLimit ?? "∞"}
                    </span>
                  </div>
                  <div
                    aria-label={`Active Published Jobs: ${jobSlotPercent}%`}
                    aria-valuemax={100}
                    aria-valuemin={0}
                    aria-valuenow={jobSlotPercent}
                    className="h-2 w-full overflow-hidden rounded-full border border-slate-200 bg-slate-100 dark:border-white/[0.08] dark:bg-[#1A1E24]"
                    role="progressbar"
                  >
                    <div
                      className="h-full rounded-full bg-[#F97316]"
                      style={{ width: `${jobSlotPercent}%` }}
                    />
                  </div>
                  <p className="text-xs text-slate-600 dark:text-zinc-400">
                    Soft/advisory limit only — publishing is never blocked
                  </p>
                </div>
                <div className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-zinc-100 p-3 dark:border-white/[0.08] dark:bg-[#171A1F]">
                  <Building2
                    aria-hidden="true"
                    className="mt-0.5 size-4 shrink-0 text-slate-600 dark:text-zinc-400"
                  />
                  <div className="text-xs">
                    <p className="font-semibold text-zinc-950 dark:text-white">
                      Pay Per Job Credits: {payPerJobCredits}
                    </p>
                    <p className="mt-0.5 text-slate-600 dark:text-zinc-400">
                      Each credit remains valid for 60 days from purchase.
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-zinc-100 p-3 dark:border-white/[0.08] dark:bg-[#171A1F]">
                  <ShieldCheck
                    aria-hidden="true"
                    className={`mt-0.5 size-4 shrink-0 ${
                      isPaidAiTier
                        ? "text-emerald-700 dark:text-emerald-400"
                        : "text-amber-700 dark:text-amber-400"
                    }`}
                  />
                  <div className="min-w-0 text-xs">
                    <p className="font-semibold text-zinc-950 dark:text-white">
                      AI Quiz Generator
                    </p>
                    <p className="mt-0.5 font-medium text-zinc-800 dark:text-zinc-200">
                      {isPaidAiTier
                        ? "Up to 20 questions per assessment"
                        : "Up to 10 questions per assessment"}
                    </p>
                    {!isPaidAiTier && (
                      <p className="mt-0.5 text-slate-600 dark:text-zinc-400">
                        Free tier includes AI Quiz Generator (up to 10 questions
                        per assessment). Paid plans unlock up to 20.
                      </p>
                    )}
                  </div>
                </div>
              </div>
              <button
                className="w-full rounded-lg bg-[#D4621A] px-3 py-2 text-xs font-semibold text-[#090D16] transition-colors hover:bg-[#B94F0B] dark:hover:bg-[#E47735]"
                onClick={() => setDialog("enterprise")}
                type="button"
              >
                Request Custom Enterprise Quota
              </button>
            </section>
          </aside>
        </div>
      </div>

      <footer className="border-t border-slate-200 px-1 py-4 text-center text-xs leading-relaxed text-slate-600 dark:border-white/[0.08] dark:text-zinc-400 sm:flex sm:flex-wrap sm:items-center sm:justify-between sm:gap-2 sm:text-left">
        <span className="break-words">
          TalentGraph Ground Truth Protocol · Server-verified bKash checkout
        </span>
        <span className={`${monoClass} mt-1 block break-words sm:mt-0`}>
          BDT Pricing · bKash Tokenized Checkout (v1.2.0-beta)
        </span>
      </footer>

      {dialog && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-black/70 p-4"
          onClick={(event) => {
            if (event.target === event.currentTarget) setDialog(null);
          }}
        >
          <section
            aria-labelledby="billing-dialog-title"
            aria-modal="true"
            className="my-auto w-full max-w-lg rounded-xl border border-slate-200 bg-zinc-50 p-5 shadow-2xl dark:border-white/[0.08] dark:bg-[#121417]"
            role="dialog"
          >
            <div className="mb-4 flex min-w-0 items-start justify-between gap-3 border-b border-slate-200 pb-3 dark:border-white/[0.08]">
              <div className="min-w-0">
                <h2
                  className="break-words text-base font-bold text-zinc-950 dark:text-white"
                  id="billing-dialog-title"
                >
                  {dialog === "billing"
                    ? "Billing Details"
                    : dialog === "security"
                      ? "Payment Security & Reconciliation"
                      : "Enterprise Quota Request"}
                </h2>
                <p className="mt-1 break-words text-xs leading-relaxed text-zinc-600 dark:text-[#A1A1AA]">
                  {dialog === "billing"
                    ? "Store local payer notes for your company billing profile."
                    : dialog === "security"
                      ? "Payment status is confirmed exclusively by server-side bKash API verification."
                      : "Custom quota requests require a configured organization contact."}
                </p>
              </div>
              <button
                aria-label="Close dialog"
                className="shrink-0 rounded p-1 text-zinc-600 hover:text-zinc-950 dark:text-[#A1A1AA] dark:hover:text-white"
                onClick={() => setDialog(null)}
                type="button"
              >
                <X aria-hidden="true" className="size-4" />
              </button>
            </div>
            {dialog === "billing" ? (
              <form className="space-y-4" onSubmit={saveBillingProfile}>
                <label className="block space-y-1.5 text-xs font-medium text-zinc-700 dark:text-[#D4D4D8]">
                  <span>Payer entity name</span>
                  <input
                    autoComplete="organization"
                    className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-zinc-950 placeholder:text-slate-500 focus:border-[#F97316] focus:outline-none dark:border-[#303640] dark:bg-[#0B0C0E] dark:text-white"
                    onChange={(event) => setEntityName(event.target.value)}
                    placeholder="Legal company name"
                    required
                    value={entityName}
                  />
                </label>
                <label className="block space-y-1.5 text-xs font-medium text-zinc-700 dark:text-[#D4D4D8]">
                  <span>BIN / Tax ID</span>
                  <input
                    autoComplete="off"
                    className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-zinc-950 placeholder:text-slate-500 focus:border-[#F97316] focus:outline-none dark:border-[#303640] dark:bg-[#0B0C0E] dark:text-white"
                    onChange={(event) => setTaxId(event.target.value)}
                    placeholder="Enter tax identifier"
                    value={taxId}
                  />
                </label>
                <label className="block space-y-1.5 text-xs font-medium text-zinc-700 dark:text-[#D4D4D8]">
                  <span>Billing contact email</span>
                  <input
                    autoComplete="email"
                    className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-zinc-950 placeholder:text-slate-500 focus:border-[#F97316] focus:outline-none dark:border-[#303640] dark:bg-[#0B0C0E] dark:text-white"
                    onChange={(event) => setBillingEmail(event.target.value)}
                    placeholder="name@company.com"
                    type="email"
                    value={billingEmail}
                  />
                </label>
                <label className="block space-y-1.5 text-xs font-medium text-zinc-700 dark:text-[#D4D4D8]">
                  <span>Invoicing preference</span>
                  <select
                    className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-zinc-950 focus:border-[#F97316] focus:outline-none dark:border-[#303640] dark:bg-[#0B0C0E] dark:text-white"
                    onChange={(event) =>
                      setPaymentPreference(event.target.value)
                    }
                    value={paymentPreference}
                  >
                    <option value="none">No preference selected</option>
                    <option value="bKash Tokenized Checkout">
                      bKash Tokenized Checkout (Active)
                    </option>
                    <option value="Corporate Bank Invoice">
                      Corporate bank invoice (contact support)
                    </option>
                  </select>
                </label>
                <div className="flex flex-wrap justify-end gap-2 pt-1">
                  <button
                    className="min-h-9 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-zinc-700 hover:bg-white dark:border-[#303640] dark:text-[#D4D4D8] dark:hover:bg-[#1A1E24]"
                    onClick={() => setDialog(null)}
                    type="button"
                  >
                    Cancel
                  </button>
                  <button
                    className="min-h-9 rounded-lg bg-[#D4621A] px-3 py-2 text-xs font-semibold text-[#090D16] hover:bg-[#B94F0B] dark:hover:bg-[#E47735]"
                    type="submit"
                  >
                    Save Billing Details
                  </button>
                </div>
              </form>
            ) : (
              <div className="space-y-4">
                <div className="flex min-w-0 items-start gap-3 rounded-lg border border-slate-200 bg-zinc-100 p-3 text-xs leading-relaxed text-zinc-700 dark:border-white/[0.08] dark:bg-[#171A1F] dark:text-[#D4D4D8]">
                  <ShieldCheck
                    aria-hidden="true"
                    className="mt-0.5 size-4 shrink-0 text-emerald-700 dark:text-[#4ADE80]"
                  />
                  <p className="min-w-0 break-words">
                    Client return URLs cannot confirm payment. Every bKash
                    callback executes and/or queries bKash directly before
                    updating subscription state or generating a receipt.
                  </p>
                </div>
                {dialog === "enterprise" && (
                  <p className="break-words text-xs leading-relaxed text-zinc-600 dark:text-[#A1A1AA]">
                    {billingProfile?.billingEmail
                      ? `Request contact: ${billingProfile.billingEmail}. Email billing-ops@talentgraph.com for custom enterprise limits.`
                      : "Email billing-ops@talentgraph.com with your company name for custom enterprise limits."}
                  </p>
                )}
                <div className="flex justify-end">
                  <button
                    className="min-h-9 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-zinc-700 hover:bg-white dark:border-[#303640] dark:text-[#D4D4D8] dark:hover:bg-[#1A1E24]"
                    onClick={() => setDialog(null)}
                    type="button"
                  >
                    Close
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
